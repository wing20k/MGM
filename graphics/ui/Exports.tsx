// Exporting: the Export bar (name, folder, frame rate, Resolve), the exports list, and
// Resolve's status, which both use.

import React, { useCallback, useEffect, useState } from "react";
import { durationInFrames, GRAPHICS, type GraphicType, isOverlay } from "../src/mgm/registry";
import { panelOf } from "../src/mgm/graphicTypes.mjs";
import { api, newId, type Props, storage, useFeatures } from "./api";
import { momentsOf, playhead, previewBeats } from "./Beats";
import { timecodeAfter } from "../src/mgm/timecode.mjs";
import { TimelineCheck } from "./TimelineCheck";
import { fpsForSequence, OUT_OF_DATE, premiereSpot, sizeForSequence, usePremiere } from "./premiere";
import { FRAME_RATES, rateLabel } from "./frameRates";

// One row of the exports list: a queued, running or failed export, or a
// finished one from the saved library.
/** A podcast video in the list, rather than a graphic. */
const isPodcast = (it: Pick<Item, "type">) => (it.type as string) === "podcast";

export type Item = {
  id: string;
  type: GraphicType;
  name: string;
  props: Props;
  status: "queued" | "rendering" | "copying" | "adding" | "done" | "failed";
  wasCancelled?: boolean; // failed because Cancel was pressed
  progress?: number;
  file?: string;
  error?: string;
  renderSeconds?: number;
  size?: ExportSize; // missing on 1080p exports
  createdAt: string;
  // A podcast video (18 Dec 2026): the step it's on, what to look at, and the files saved beside it.
  step?: string;
  notes?: string[];
  files?: { captions?: string | null; chapters?: string | null; thumbnail?: string | null };
  // Added to (or not added to) a Resolve media pool after exporting.
  // On the timeline too, if asked: where it went (`placed`), or why it didn't (`placeReason`).
  // Sent to Premiere's panel (4 Dec 2026): waiting for it, or what it did.
  premiere?: { waiting?: boolean; added?: boolean; placed?: boolean; track?: number; sequence?: string; scaled?: boolean; reason?: string };
  resolve?: {
    added: boolean;
    reason?: string;
    project?: string;
    folder?: string;
    placed?: { timeline: string; track: string; at: string };
    placeReason?: string;
    // An earlier version it replaced in the media pool: how many clips, their uses on timelines, and how many of
    // those couldn't grow to the new length (something after them on the track).
    replaced?: { count: number; uses: number; cut: number; was: string };
    // The footage under a side panel slid with it: how many copies were made (or remade), or why not.
    slid?: number;
    slideReason?: string;
    // How many clips on timelines got the graphic's moments as markers (25 Nov 2026).
    marked?: number;
  };
};
// Whether exports can go into Resolve now, and where (lib/resolve.mjs): the media pool
// folder, and the open timeline (the playhead in frames from its start).
type ResolveStatus = {
  ok: boolean;
  reason: string;
  project: { name: string } | null;
  folder: { name: string } | null;
  timeline?: { id: string; name: string; fps: number; start: string; playhead: number | null; width?: number; height?: number };
};

// 4K (the same layout at twice the pixels) or 1080p. Chosen for each export: it starts
// at 4K, as the team works in 4K, and isn't remembered.
export type ExportSize = "1080" | "4k";
export type ExportFormat = "prores" | "mp4";

// Whether "Add to Resolve" and "On the timeline" are ticked, remembered on this Mac.
const RESOLVE_KEY = "mgm-add-to-resolve";
// The same for Premiere's.
const PREMIERE_KEY = "mgm-add-to-premiere";
const PREMIERE_PLACE_KEY = "mgm-premiere-timeline";
const TIMELINE_KEY = "mgm-on-timeline";
// "Replace earlier versions": on unless it's been unticked.
const REPLACE_KEY = "mgm-replace-earlier";
const replacing = () => storage.get(REPLACE_KEY) !== "0";
// "Slide the footage" with a side panel: on unless it's been unticked (the team does it by hand on every panel).
const SLIDE_KEY = "mgm-slide-footage";
const sliding = () => storage.get(SLIDE_KEY) !== "0";

/**
 * Where on Resolve's open timeline the graphic would go, as the server works it out
 * (`placeOn` in server.mjs): where it was timed from markers on that timeline, or the playhead.
 */
const timelineSpot = (props: Props, status: ResolveStatus | null) => {
  const tl = status?.timeline;
  if (!tl) return null;
  const marked = props.resolveAt?.timeline === tl.id && Number.isFinite(props.resolveAt?.frame);
  const at = marked ? props.resolveAt.frame : tl.playhead;
  if (at == null) return null;
  return { timeline: tl.name, at: timecodeAfter(tl.start, at, tl.fps), marked, fps: tl.fps };
};

/** Resolve's status. Checked when the page opens, when its window comes back into
 * focus (e.g. from Resolve), on "Check again" and before exporting: never on a timer. */
export const useResolve = (enabled = true) => {
  const [status, setStatus] = useState<ResolveStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const check = useCallback(async () => {
    if (!enabled) {
      setStatus(null);
      return null;
    }
    setChecking(true);
    try {
      const r = await api<ResolveStatus>("/api/resolve");
      setStatus(r);
      return r;
    } catch {
      return null;
    } finally {
      setChecking(false);
    }
  }, [enabled]);
  useEffect(() => {
    if (!enabled) {
      setStatus(null);
      return;
    }
    check();
    const onFocus = () => check();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [check, enabled]);
  return { status, checking, check };
};
export type Resolve = ReturnType<typeof useResolve>;

/** The exports list, polled quickly while something is exporting. The newest 100, or all of them after Show all. */
export const useExportItems = () => {
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const refresh = useCallback(
    () =>
      api<{ items: Item[]; total?: number }>(showAll ? "/api/items?all=1" : "/api/items").then((r) => {
        setItems(r.items);
        setTotal(r.total ?? r.items.length);
      }),
    [showAll],
  );
  const active = items.some((i) => ["queued", "rendering", "copying", "adding"].includes(i.status));
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, active ? 700 : 4000);
    return () => clearInterval(id);
  }, [active, refresh]);
  return { items, total, refresh, showAll: () => setShowAll(true) };
};

const slugPreview = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "graphic";

/** The Export bar under the preview: file name, folder, frame rate, Resolve, and the button. */
export const ExportSection: React.FC<{
  type: GraphicType;
  props: Props;
  name: string;
  onName: (name: string) => void;
  onFps: (fps: number) => void;
  recentFolders: string[] | undefined;
  defaultFolder?: string;
  defaultFormat?: ExportFormat;
  defaultSize?: ExportSize;
  // Why this can't be exported yet (it's empty, or an untouched example).
  blocked: string;
  resolve: Resolve;
  onQueued: () => void;
  onGraphicId: (id: string) => void;
  // Where the graphic open now came from, when it was opened (whose, from the shared graphics, and when it was made).
  origin?: { by?: string; at?: string };
  onNewGraphic: () => void;
}> = ({ type, props, name, onName, onFps, onGraphicId, origin, onNewGraphic, recentFolders, defaultFolder, defaultFormat, defaultSize, blocked, resolve, onQueued }) => {
  const { resolveEnabled, premiereEnabled } = useFeatures();
  const premiere = usePremiere();
  const [wantPremiere, setWantPremiere] = useState(() => storage.get(PREMIERE_KEY) === "1");
  const [wantPremierePlace, setWantPremierePlace] = useState(() => storage.get(PREMIERE_PLACE_KEY) !== "0");
  const [folder, setFolder] = useState("");
  const [size, setSize] = useState<ExportSize>(defaultSize ?? "4k");
  const [format, setFormat] = useState<ExportFormat>(defaultFormat ?? "prores");
  const [recent, setRecent] = useState<string[]>([]);
  const [wantResolve, setWantResolve] = useState(() => storage.get(RESOLVE_KEY) === "1");
  const [wantTimeline, setWantTimeline] = useState(() => storage.get(TIMELINE_KEY) === "1");
  const [wantReplace, setWantReplace] = useState(replacing);
  const [wantSlide, setWantSlide] = useState(sliding);
  const [wantMarkers, setWantMarkers] = useState(false);
  const panel = panelOf(type, props);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [still, setStill] = useState<"saving" | { file: string; at: number } | null>(null);
  const addToResolve = resolveEnabled && wantResolve && !!resolve.status?.ok;
  const spot = resolveEnabled ? timelineSpot(props, resolve.status) : null;
  const onTimeline = addToResolve && wantTimeline;
  // Ticked, it's sent even when the panel isn't connected, so Export says why rather than leaving Premiere out quietly.
  const addToPremiere = premiereEnabled && wantPremiere;
  const pSeq = premiere?.sequence ?? null;
  const pSpot = premiereSpot(props, pSeq);

  // With Add to Resolve or Add to Premiere ticked, Size and Frame rate follow the open timeline or sequence (6 Dec
  // 2026), so the graphic matches it; Resolve's when both are ticked.
  const editorSeq = addToResolve && resolve.status?.timeline ? resolve.status.timeline : addToPremiere ? pSeq : null;
  const seqSize = sizeForSequence(editorSeq);
  useEffect(() => {
    if (seqSize) setSize(seqSize);
  }, [seqSize]);
  const seqFps = fpsForSequence(editorSeq);
  useEffect(() => {
    if (seqFps && seqFps !== props.fps) onFps(seqFps);
  }, [seqFps]);

  useEffect(() => {
    if (defaultFormat) setFormat(defaultFormat);
  }, [defaultFormat]);

  useEffect(() => {
    if (defaultSize) setSize(defaultSize);
  }, [defaultSize]);

  // The last folder used (or default export folder), once the config has come in.
  useEffect(() => {
    if (!recentFolders) return;
    setRecent(recentFolders);
    setFolder((cur) => cur || recentFolders[0] || defaultFolder || "");
  }, [recentFolders, defaultFolder]);

  const chooseFolder = async () => {
    const r = await api<{ folder: string | null }>("/api/choose-folder", { current: folder });
    if (r.folder) setFolder(r.folder);
  };

  const exportIt = async () => {
    setError("");
    setBusy(true);
    try {
      // Which graphic this is, given on its first export and kept with it (23 Nov 2026), so Replace earlier versions
      // only replaces this graphic's own: Clear, a new type or a template starts another.
      const graphicId: string = props.graphicId ?? newId();
      if (!props.graphicId) onGraphicId(graphicId);
      await api("/api/render", {
        type,
        props: { ...props, graphicId },
        folder,
        name,
        size,
        format,
        addToResolve,
        onTimeline,
        replaceEarlier: addToResolve && wantReplace,
        slideFootage: !!panel && wantSlide,
        // Every export keeps its moments, so markers can be added later (the timeline check).
        moments: momentsOf(previewBeats.main),
        markers: addToResolve && wantMarkers,
        ...(addToPremiere
          ? { premiere: { place: wantPremierePlace, at: pSpot.at, seconds: durationInFrames(props as never) / (props.fps || 30) } }
          : {}),
      });
      setWantMarkers(false);
      const c = await api<{ recentFolders: string[] }>("/api/config");
      setRecent(c.recentFolders);
      onQueued();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // The frame the preview is paused (or playing) on, as a full-size PNG.
  const saveStill = async () => {
    setError("");
    setStill("saving");
    try {
      const at = playhead.main ?? 0;
      const r = await api<{ file: string }>("/api/still", { type, props, folder, name, size, frame: Math.round(at * props.fps) });
      setStill({ file: r.file, at });
    } catch (e) {
      setStill(null);
      setError((e as Error).message);
    }
  };

  const r = resolve.status;
  const k4 = size === "4k";
  const overlay = isOverlay(type, props);
  const ext = format === "mp4" ? ".mp4" : ".mov";
  const codecDesc = format === "mp4" ? "H.264 MP4" : overlay ? "ProRes 4444 with alpha" : "ProRes 422 HQ";
  const savedAs = `${GRAPHICS[type].fileLabel}_${slugPreview(name)}${k4 ? "_4K" : ""}_v01${ext} · ${k4 ? "3840 × 2160" : "1920 × 1080"} · ${codecDesc}`;
  return (
    <section className="export-bar">
      <div className="export-fields">
        <input className="ef-name" id="export-name" aria-label="File name" title="File name" placeholder="File name" value={name} onChange={(e) => onName(e.target.value)} />
        <div className="folder">
          <input id="export-folder" aria-label="Export folder" title={folder || "Export folder"} value={folder} placeholder="Choose a project folder…" onChange={(e) => setFolder(e.target.value)} />
          {recent.length > 1 && (
            <select className="recent" title="Recent folders" value="" onChange={(e) => e.target.value && setFolder(e.target.value)}>
              <option value="">Recent</option>
              {recent.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          )}
          <button onClick={chooseFolder}>Choose…</button>
        </div>
        <select className="ef-format" id="export-format" aria-label="Format" title="ProRes (.mov) supports transparency (4444 alpha) and works natively in Resolve, Premiere Pro, Final Cut Pro and Avid. H.264 (.mp4) makes small web/review files without alpha." value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)}>
          <option value="prores">ProRes</option>
          <option value="mp4">MP4</option>
        </select>
        <select className="ef-fps" id="export-fps" aria-label="Frame rate" title="Frame rate" value={props.fps} onChange={(e) => onFps(Number(e.target.value))}>
          {[...new Set([...FRAME_RATES, props.fps])].sort((a, b) => a - b).map((f) => (
            <option key={f} value={f}>{rateLabel(f)}</option>
          ))}
        </select>
        <select className="ef-size" id="export-size" aria-label="Size" title="Size: 4K is the same layout at twice the pixels. Pictures and slides keep the resolution they have." value={size} onChange={(e) => setSize(e.target.value as ExportSize)}>
          <option value="4k">4K</option>
          <option value="1080">1080p</option>
        </select>
        {resolveEnabled && (
        <div className="export-resolve">
        <label className="check" title={r?.ok ? `Adds the finished export to “${r.folder?.name}” in ${r.project?.name}, in Resolve's media pool` : r ? `${r.reason} Coming back to this window checks again.` : "Checking Resolve…"}>
          <input
            type="checkbox"
            checked={addToResolve}
            disabled={!r?.ok}
            onChange={(e) => {
              setWantResolve(e.target.checked);
              storage.set(RESOLVE_KEY, e.target.checked ? "1" : null);
            }}
          />{" "}
          Add to Resolve
        </label>
        {addToResolve && (
          <label
            className="check"
            title={
              spot
                ? `Also puts it on ${spot.timeline} at ${spot.at} (${spot.marked ? "where its markers start" : "the playhead when you click Export"}), on the lowest free track from V2 up, or a new Graphics track`
                : "No timeline is open in Resolve"
            }
          >
            <input
              type="checkbox"
              checked={wantTimeline}
              onChange={(e) => {
                setWantTimeline(e.target.checked);
                storage.set(TIMELINE_KEY, e.target.checked ? "1" : null);
              }}
            />{" "}
            On the timeline
          </label>
        )}
        {addToResolve && (
          <label
            className="check"
            title="Puts a Lavender marker on the clip for each moment in the graphic (each bullet, slide, step and its way out), named as on the timeline under the preview, so cuts snap to them. Off again after each export. A new version of a clip with them gets its own."
          >
            <input type="checkbox" checked={wantMarkers} onChange={(e) => setWantMarkers(e.target.checked)} /> Markers on the clip
          </label>
        )}
        {addToResolve && (
          <label
            className="check"
            title="If an earlier version of this file (same name, lower _v number, same folder) is in the project's media pool, the new one replaces it there, so it changes wherever it's used, and isn't added again. Clips that ran to the end of the old one are fitted to the new length, up to the next clip on their track. Files are never deleted."
          >
            <input
              type="checkbox"
              checked={wantReplace}
              onChange={(e) => {
                setWantReplace(e.target.checked);
                storage.set(REPLACE_KEY, e.target.checked ? null : "0");
              }}
            />{" "}
            Replace earlier versions
          </label>
        )}
        {onTimeline && panel && (
          <label
            className="check"
            title="Moves the footage under the panel over by half the panel's width as it slides in, and back as it goes, as you'd do with position keyframes: a copy of just the covered footage on a track between them, with its grade and a Fusion move. Nothing in the edit is cut; delete the copy to undo it."
          >
            <input
              type="checkbox"
              checked={wantSlide}
              onChange={(e) => {
                setWantSlide(e.target.checked);
                storage.set(SLIDE_KEY, e.target.checked ? null : "0");
              }}
            />{" "}
            Slide the footage
          </label>
        )}
        </div>
        )}
        {premiereEnabled && (
          <div className="export-resolve">
            <label
              className="check"
              title={
                premiere?.connected
                  ? "Adds the finished export to a Motion Graphics Maker bin in the project open in Premiere"
                  : "Premiere's panel isn't connected: open Premiere (the panel is installed from Settings › Integrations)"
              }
            >
              <input
                type="checkbox"
                checked={addToPremiere}
                onChange={(e) => {
                  setWantPremiere(e.target.checked);
                  storage.set(PREMIERE_KEY, e.target.checked ? "1" : null);
                }}
              />{" "}
              Add to Premiere
            </label>
            {addToPremiere && (
              <label className="check" title={pSeq ? `Also puts it on ${pSeq.name}, on the lowest free track from V2 up` : "No sequence is open in Premiere"}>
                <input
                  type="checkbox"
                  checked={wantPremierePlace}
                  onChange={(e) => {
                    setWantPremierePlace(e.target.checked);
                    storage.set(PREMIERE_PLACE_KEY, e.target.checked ? null : "0");
                  }}
                />{" "}
                On the sequence
              </label>
            )}
          </div>
        )}
        <button
          className="ef-still"
          disabled={!folder || still === "saving" || !!blocked}
          title="A full-size PNG of the frame the preview is on (pause it where you want). See-through where the graphic is an overlay."
          onClick={saveStill}
        >
          {still === "saving" ? "Saving…" : "Save still"}
        </button>
        <button className="primary" disabled={busy || !folder || !!blocked} title={blocked || undefined} onClick={exportIt}>
          {busy ? "Queuing…" : "Export"}
        </button>
      </div>
      <div className="export-notes">
        {format === "mp4" && overlay && (
          <span className="hint warn">H.264 MP4 has no transparency — choose ProRes to keep the transparent background over footage.</span>
        )}
        {resolveEnabled && wantResolve && (
          <span className={`hint${r && !r.ok ? " warn" : ""}`}>
            {!r
              ? "Checking Resolve…"
              : r.ok
                ? `Into “${r.folder?.name}” in ${r.project?.name}${
                    !wantTimeline
                      ? "."
                      : spot
                        ? `, and on ${spot.timeline} at ${spot.at} (${spot.marked ? "where its markers start" : "the playhead"}).${
                            Math.round(spot.fps * 100) !== Math.round(props.fps * 100) ? ` The timeline is ${spot.fps} fps and this is ${props.fps}: Resolve will retime it.` : ""
                          }`
                        : ". No timeline is open, so it can't go on one."
                  }${panel && wantSlide ? " The footage under it slides with the panel." : ""}${wantReplace ? " A new version replaces the one before." : ""}`
                : r.reason}{" "}
            <button className="link" disabled={resolve.checking} onClick={() => resolve.check()}>
              {resolve.checking ? "Checking…" : "Check again"}
            </button>
          </span>
        )}
        {premiereEnabled && premiere?.outOfDate && <span className="hint warn">{OUT_OF_DATE}</span>}
        {premiereEnabled && wantPremiere && (
          <span className={`hint${premiere?.connected && premiere.project ? "" : " warn"}`}>
            {!premiere?.connected
              ? "Premiere isn't connected: open Premiere, with the Motion Graphics Maker panel installed (Install the Premiere panel in Settings › Integrations, then reopen Premiere)."
              : !premiere.project
                ? "No project is open in Premiere: open one to add this to it."
                : `Into the Motion Graphics Maker bin in ${premiere.project?.name ?? "Premiere"}${
                  !wantPremierePlace
                    ? "."
                    : pSeq
                      ? `, and on ${pSeq.name} ${pSpot.marked ? "at its start marker" : "at the playhead"}.${
                          Math.abs(pSeq.fps - props.fps) > 0.1 ? ` The sequence is ${pSeq.fps} fps and this is ${props.fps}: Premiere will retime it.` : ""
                        }`
                      : ". No sequence is open, so it goes in the bin only."
                }`}
          </span>
        )}
        {still && still !== "saving" && (
          <span className="hint">
            Saved {still.file.split("/").pop()} (at {still.at.toFixed(1)} s).{" "}
            <button className="link" onClick={() => api("/api/reveal", { file: still.file }).catch(() => {})}>Show in Finder</button>
            {still.at < 0.2 && " That's the very start, before most graphics have come in: pause the preview where it looks right and save again."}
          </span>
        )}
        {/* A graphic that's been exported (or opened) is that graphic: an export is a new version of it, and replaces it
            with Replace earlier versions. Make it a new graphic for a starting point that replaces nothing. */}
        {props.graphicId && (
          <span className="hint">
            {origin?.by ? `${origin.by}'s graphic` : "This graphic"}
            {origin?.at ? ` (${new Date(origin.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })})` : ""}: an export is a new version of
            it.{" "}
            <button className="link" title="Starts a new graphic from this one: its exports won't replace the other's" onClick={onNewGraphic}>
              Make it a new graphic
            </button>
          </span>
        )}
        {blocked && <span className="hint">{blocked}</span>}
        <span className="hint saved-as" title="The version goes up each time; nothing is overwritten.">
          {savedAs}
        </span>
      </div>
      {error && <p className="error">{error}</p>}
    </section>
  );
};

/** The column beside the preview: what's exporting and what's been exported. It scrolls on its own. */
export const ExportsList: React.FC<{
  items: Item[];
  total: number;
  onShowAll: () => void;
  refresh: () => Promise<void>;
  resolve: Resolve;
  onOpen: (it: Item) => void;
  onClose: () => void;
  onSaveTemplate: (it: Item) => void;
}> = ({ items, total, onShowAll, refresh, resolve, onOpen, onClose, onSaveTemplate }) => {
  const { resolveEnabled } = useFeatures();
  const [listError, setListError] = useState("");
  const [adding, setAdding] = useState("");
  const [checking, setChecking] = useState(false);

  const itemAction = async (url: string, body?: unknown) => {
    setListError("");
    try {
      await api(url, body ?? {});
    } catch (e) {
      setListError((e as Error).message);
    }
    refresh();
  };

  const clearList = () => {
    if (window.confirm("Clear the exports list? The exported files themselves are not deleted.")) itemAction("/api/items/clear");
  };

  const addItemToResolve = async (it: Item) => {
    setListError("");
    setAdding(it.id);
    try {
      await api("/api/resolve/add", { id: it.id, onTimeline: storage.get(TIMELINE_KEY) === "1", replaceEarlier: replacing(), slideFootage: sliding() });
      await refresh();
    } catch (e) {
      setListError((e as Error).message);
      resolve.check();
    } finally {
      setAdding("");
    }
  };

  const r = resolve.status;
  return (
    <section className="panel exports-column">
      <div className="list-head">
        <h2>Exports</h2>
        {resolveEnabled && (
          <button
            className="link"
            title="The app's graphics on the timeline open in Resolve, and what to look at"
            onClick={() => setChecking(true)}
          >
            Timeline check…
          </button>
        )}
        {items.length > 0 && <button className="link" onClick={clearList}>Clear list</button>}
        <button className="remove" title="Close the list" onClick={onClose}>×</button>
      </div>
      {resolveEnabled && checking && <TimelineCheck onEdit={onOpen} onClose={() => setChecking(false)} />}
      <p className="hint">{items.length ? "Open one to tweak it and export a new version. Removing an item never deletes the file." : "Nothing exported yet. Exports show here as they run."}</p>
      {listError && <p className="error">{listError}</p>}
      {items.map((it) => {
        const busy = it.status === "rendering" || it.status === "copying" || it.status === "adding";
        return (
          <div key={it.id} className={`job ${it.wasCancelled ? "cancelled" : it.status}`}>
            <div className="job-main">
              <strong>{isPodcast(it) ? ((it.props as { shortId?: string })?.shortId ? "Podcast short" : (it.props as { reel?: boolean })?.reel ? "Quote reel" : "Podcast video") : GRAPHICS[it.type]?.label ?? it.type}</strong> · {it.name}
              {it.size === "4k" && <span className="tag">4K</span>}
              <span className="status">
                {it.status === "rendering"
                  ? `${it.step ? it.step.toLowerCase() : "rendering"} ${Math.round((it.progress ?? 0) * 100)}%`
                  : it.status === "adding"
                    ? "adding to Resolve"
                  : it.status === "done"
                    ? new Date(it.createdAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })
                    : it.wasCancelled
                      ? "cancelled"
                      : it.status}
              </span>
              {!busy && (
                <button className="remove" title="Remove from list" onClick={() => itemAction("/api/items/remove", { id: it.id })}>×</button>
              )}
            </div>
            {it.status === "rendering" && (
              <div className="job-progress">
                <div className="bar"><div style={{ width: `${(it.progress ?? 0) * 100}%` }} /></div>
                <button className="link" title="Stops this export. Nothing is saved." onClick={() => itemAction("/api/items/cancel", { id: it.id })}>Cancel</button>
              </div>
            )}
            {it.file && <div className="file">{it.file}</div>}
            {isPodcast(it) && it.status === "done" && (
              <div className="hint">
                {[it.files?.captions && "captions (.srt) for YouTube", it.files?.chapters && "chapters for the description", it.files?.thumbnail && "a thumbnail"].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase())}
                {it.files?.captions || it.files?.chapters || it.files?.thumbnail ? " beside it." : ""}
              </div>
            )}
            {it.notes?.map((n) => (
              <div key={n} className="hint warn">{n}</div>
            ))}
            {it.resolve &&
              (it.resolve.added ? (
                <>
                  {!it.resolve.replaced && <div className="hint">Added to Resolve › {it.resolve.folder} ({it.resolve.project})</div>}
                  {it.resolve.placed && (
                    <div className="hint">On {it.resolve.placed.timeline}, {it.resolve.placed.track}, at {it.resolve.placed.at}</div>
                  )}
                  {it.resolve.placeReason && <div className="hint warn">Not put on the timeline: {it.resolve.placeReason}</div>}
                  {!!it.resolve.marked && (
                    <div className="hint">Its moments are markers on the clip{it.resolve.marked > 1 ? ` (${it.resolve.marked} clips)` : ""}</div>
                  )}
                  {!!it.resolve.slid && <div className="hint">The footage under it slides with the panel{it.resolve.slid > 1 ? ` (${it.resolve.slid} places)` : ""}</div>}
                  {it.resolve.slideReason && <div className="hint warn">Footage not slid: {it.resolve.slideReason}</div>}
                  {it.resolve.replaced && (
                    <div className={`hint${it.resolve.replaced.cut ? " warn" : ""}`}>
                      In Resolve › {it.resolve.folder} ({it.resolve.project}), in place of {it.resolve.replaced.was}
                      {it.resolve.replaced.uses
                        ? `, where it's used (${it.resolve.replaced.uses} clip${it.resolve.replaced.uses === 1 ? "" : "s"} on timelines)`
                        : " (it wasn't on a timeline)"}
                      {it.resolve.replaced.cut ? `. ${it.resolve.replaced.cut === 1 ? "One is" : `${it.resolve.replaced.cut} are`} shorter than the new version: something comes straight after it on the track.` : ""}
                    </div>
                  )}
                </>
              ) : (
                <div className="hint warn">Not added to Resolve: {it.resolve.reason}</div>
              ))}
            {it.premiere && (
              <div className={`hint${it.premiere.added === false ? " warn" : ""}`}>
                {it.premiere.waiting
                  ? "Waiting for Premiere's panel…"
                  : it.premiere.added
                    ? `In Premiere's Motion Graphics Maker bin${it.premiere.placed ? `, and on ${it.premiere.sequence ?? "the sequence"} on V${(it.premiere.track ?? 0) + 1}` : ""}${it.premiere.scaled ? ", scaled to the sequence's size" : ""}${it.premiere.reason ? `. ${it.premiere.reason}` : ""}`
                    : `Not added to Premiere: ${it.premiere.reason}`}
              </div>
            )}
            {it.error && <div className={it.wasCancelled ? "hint" : "error"}>{it.error}</div>}
            {(it.status === "done" || it.status === "failed") && (
              <div className="actions">
                {it.status === "failed" && <button onClick={() => itemAction("/api/items/retry", { id: it.id })}>Retry</button>}
                <button onClick={() => onOpen(it)}>Open</button>
                {it.status === "done" && !isPodcast(it) && <button onClick={() => onSaveTemplate(it)}>Save as template…</button>}
                {resolveEnabled && it.status === "done" && it.file && !isPodcast(it) && (
                  <button
                    disabled={!r?.ok || adding === it.id}
                    title={
                      r?.ok
                        ? `Adds it to “${r.folder?.name}”, the folder selected in Resolve now${storage.get(TIMELINE_KEY) === "1" ? ", and puts it on the open timeline (where its markers start, or the playhead)" : ""}`
                        : r?.reason
                    }
                    onClick={() => addItemToResolve(it)}
                  >
                    {adding === it.id ? "Adding…" : "Add to Resolve"}
                  </button>
                )}
                {it.file && <button onClick={() => itemAction("/api/reveal", { file: it.file })}>Show in Finder</button>}
              </div>
            )}
          </div>
        );
      })}
      {total > items.length && (
        <p className="hint">
          Showing the newest {items.length} of {total}.{" "}
          <button className="linkish" onClick={onShowAll}>Show all</button>
        </p>
      )}
      <Usage done={items.filter((i) => i.status === "done").length} />
    </section>
  );
};

type Usage = { since: string; byType: Record<string, { exports: number; last: string }> };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** How many of each graphic this Mac has exported (kept when the list is cleared; it stays on this Mac). */
const Usage: React.FC<{ done: number }> = ({ done }) => {
  const [u, setU] = useState<Usage | null>(null);
  useEffect(() => {
    api<Usage>("/api/usage").then(setU, () => setU(null));
  }, [done]);
  const rows = Object.entries(u?.byType ?? {}).sort((a, b) => b[1].exports - a[1].exports);
  if (!u || !rows.length) return null;
  return (
    <details className="usage">
      <summary>Exports on this Mac since {day(u.since)}</summary>
      <table>
        <tbody>
          {rows.map(([t, r]) => (
            <tr key={t}>
              <td>{GRAPHICS[t as GraphicType]?.label ?? (t === "podcast" ? "Podcast video" : t === "podcastShort" ? "Podcast short" : t === "podcastReel" ? "Quote reel" : t)}</td>
              <td>{r.exports}</td>
              <td className="hint">last {day(r.last)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Kept when the list is cleared. It stays on this Mac.</p>
    </details>
  );
};
