// Exporting: the settings every export is made with, the quick bar under the preview, the Export view (output,
// Resolve and Premiere, and the exports list), and Resolve's status, which they use.

import React, { Component, useCallback, useEffect, useRef, useState } from "react";
import { FrameProvider } from "../src/engine";
import { durationInFrames, GRAPHICS, type GraphicType, isOverlay } from "../src/mgm/registry";
import { panelOf } from "../src/mgm/graphicTypes.mjs";
import { api, newId, type Props, storage, useFeatures } from "./api";
import { momentsOf, playhead, previewBeats } from "./Beats";
import { timecodeAfter } from "../src/mgm/timecode.mjs";
import { TimelineCheck } from "./TimelineCheck";
import { exportedAs } from "./identity";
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
    soundReason?: string; // why a clip card's sound isn't on the timeline with it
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
// "Close after exporting", in the Export window.
const CLOSE_KEY = "mgm-export-close";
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
  const [loaded, setLoaded] = useState(false);
  const refresh = useCallback(
    () =>
      api<{ items: Item[]; total?: number }>(showAll ? "/api/items?all=1" : "/api/items").then((r) => {
        setItems(r.items);
        setLoaded(true);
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
  return { items, total, loaded, refresh, showAll: () => setShowAll(true) };
};

const slugPreview = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "graphic";

/** The last part or two of a folder, for the summary under the preview. */
export const shortFolder = (f: string) => f.split("/").filter(Boolean).slice(-2).join(" / ");

/**
 * Everything an export is made with (20 Dec 2026): the folder, format, size, Resolve and Premiere, and the actions.
 * Kept in App so the quick bar under the preview and the Export view share it.
 */
export const useExportSettings = ({
  type,
  props,
  name,
  onFps,
  onNewId,
  items,
  opened,
  recentFolders,
  defaultFolder,
  defaultFormat,
  defaultSize,
  blocked,
  resolve,
  onQueued,
  onSent,
}: {
  type: GraphicType;
  props: Props;
  name: string;
  onFps: (fps: number) => void;
  // It has just been given its id (its first export, or Export as new): what it was sent with.
  onNewId: (sent: Props) => void;
  // The exports list, for this graphic's last export: its name, and where it was timed to.
  items: Item[];
  // Opened from the exports list, Resolve or Team graphics, so an export is most likely a fix to it.
  opened: boolean;
  recentFolders: string[] | undefined;
  defaultFolder?: string;
  defaultFormat?: ExportFormat;
  defaultSize?: ExportSize;
  // Why this can't be exported yet (it's empty, or an untouched example).
  blocked: string;
  resolve: Resolve;
  onQueued: () => void;
  // What an export went into the queue as, and its id there.
  onSent: (type: GraphicType, sent: Props, name: string, id: string) => void;
}) => {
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

  // Once exported, a graphic can be exported again as a new version of itself or as a graphic of its own: a button for each.
  const again = !!props.graphicId;
  const lastExport = again ? items.find((i) => i.props?.graphicId === props.graphicId) : undefined;

  /** Queues the export; true when it went into the queue. `asNew`: as a graphic of its own (when it's been exported). */
  const exportIt = async (asNew: boolean) => {
    setError("");
    setBusy(true);
    try {
      // Which graphic this is, given on its first export and kept with it (23 Nov 2026), so Replace earlier versions
      // only replaces this graphic's own: Export as new, a new slide, Clear, a new type or a template starts another.
      const sent = exportedAs(props, newId(), asNew, lastExport?.props);
      const { id } = await api<{ id: string }>("/api/render", {
        type,
        props: sent,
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
          ? { premiere: { place: wantPremierePlace, at: premiereSpot(sent, pSeq).at, seconds: durationInFrames(props as never) / (props.fps || 30) } }
          : {}),
      });
      // Once it's in the queue: one that failed is still what it was, to try again.
      if (sent.graphicId !== props.graphicId) onNewId(sent);
      onSent(type, sent, name, id);
      setWantMarkers(false);
      const c = await api<{ recentFolders: string[] }>("/api/config");
      setRecent(c.recentFolders);
      onQueued();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  /**
   * One of several going out together (Export all ready), with these same settings. It only goes on a timeline where it
   * has a place of its own there: at the playhead they'd land on top of each other. → what it was sent as.
   */
  const exportOther = async (g: { type: GraphicType; props: Props; name: string; moments?: { at: number; label: string; kind: string }[] }, status = resolve.status) => {
    const tl = status?.timeline;
    const hasPlace = !!tl && g.props.resolveAt?.timeline === tl.id && Number.isFinite(g.props.resolveAt?.frame);
    const sent: Props = { ...exportedAs(g.props, newId(), false, undefined), ...(seqFps ? { fps: seqFps } : {}) };
    const at = premiereSpot(sent, pSeq);
    const { id } = await api<{ id: string }>("/api/render", {
      type: g.type,
      props: sent,
      folder,
      name: g.name,
      size,
      format,
      addToResolve,
      onTimeline: onTimeline && hasPlace,
      replaceEarlier: addToResolve && wantReplace,
      slideFootage: !!panelOf(g.type, sent) && wantSlide,
      moments: g.moments ?? [],
      markers: false,
      ...(addToPremiere
        ? { premiere: { place: wantPremierePlace && at.marked, at: at.at, seconds: durationInFrames(sent as never) / (sent.fps || 30) } }
        : {}),
    });
    return { sent, id, unplaced: onTimeline && !hasPlace };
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

  const remember = (key: string, on: boolean, whenOn: string | null, whenOff: string | null) => storage.set(key, on ? whenOn : whenOff);
  const k4 = size === "4k";
  const overlay = isOverlay(type, props);
  const ext = format === "mp4" ? ".mp4" : ".mov";
  const codec = format === "mp4" ? "H.264 MP4" : overlay ? "ProRes 4444 with alpha" : "ProRes 422 HQ";
  return {
    type,
    props,
    name,
    blocked,
    resolve,
    premiere,
    resolveEnabled,
    premiereEnabled,
    folder,
    setFolder,
    recent,
    chooseFolder,
    format,
    setFormat,
    size,
    setSize,
    onFps,
    panel,
    spot,
    pSeq,
    pSpot,
    wantResolve,
    setWantResolve: (on: boolean) => (setWantResolve(on), remember(RESOLVE_KEY, on, "1", null)),
    wantTimeline,
    setWantTimeline: (on: boolean) => (setWantTimeline(on), remember(TIMELINE_KEY, on, "1", null)),
    wantReplace,
    setWantReplace: (on: boolean) => (setWantReplace(on), remember(REPLACE_KEY, on, null, "0")),
    wantSlide,
    setWantSlide: (on: boolean) => (setWantSlide(on), remember(SLIDE_KEY, on, null, "0")),
    wantMarkers,
    setWantMarkers,
    wantPremiere,
    setWantPremiere: (on: boolean) => (setWantPremiere(on), remember(PREMIERE_KEY, on, "1", null)),
    wantPremierePlace,
    setWantPremierePlace: (on: boolean) => (setWantPremierePlace(on), remember(PREMIERE_PLACE_KEY, on, null, "0")),
    addToResolve,
    onTimeline,
    addToPremiere,
    busy,
    error,
    still,
    exportIt,
    exportOther,
    again,
    lastName: lastExport?.name ?? name,
    replaces: addToResolve && wantReplace,
    opened,
    saveStill,
    overlay,
    codec,
    k4,
    savedAs: `${GRAPHICS[type].fileLabel}_${slugPreview(name)}${k4 ? "_4K" : ""}_v01${ext}`,
    canExport: !busy && !!folder && !blocked,
  };
};
export type ExportSettings = ReturnType<typeof useExportSettings>;

/** Where Resolve will put it, or why it can't, in a sentence. */
const resolveNote = (x: ExportSettings) => {
  const r = x.resolve.status;
  if (!r) return "Checking Resolve…";
  if (!r.ok) return r.reason;
  const { spot } = x;
  return `Into “${r.folder?.name}” in ${r.project?.name}${
    !x.wantTimeline
      ? "."
      : spot
        ? `, and on ${spot.timeline} at ${spot.at} (${spot.marked ? "where its markers start" : "the playhead"}).${
            Math.round(spot.fps * 100) !== Math.round(x.props.fps * 100) ? ` The timeline is ${spot.fps} fps and this is ${x.props.fps}: Resolve will retime it.` : ""
          }`
        : ". No timeline is open, so it can't go on one."
  }`;
};

/** Where Premiere will put it, or why it can't. */
const premiereNote = (x: ExportSettings) => {
  const p = x.premiere;
  if (!p?.connected)
    return "Premiere isn't connected: open Premiere, with the Motion Graphics Maker panel installed (Install the Premiere panel in Settings › Integrations, then reopen Premiere).";
  if (!p.project) return "No project is open in Premiere: open one to add this to it.";
  const { pSeq, pSpot } = x;
  return `Into the Motion Graphics Maker bin in ${p.project?.name ?? "Premiere"}${
    !x.wantPremierePlace
      ? "."
      : pSeq
        ? `, and on ${pSeq.name} ${pSpot.marked ? "at its start marker" : "at the playhead"}.${
            Math.abs(pSeq.fps - x.props.fps) > 0.1 ? ` The sequence is ${pSeq.fps} fps and this is ${x.props.fps}: Premiere will retime it.` : ""
          }`
        : ". No sequence is open, so it goes in the bin only."
  }`;
};

/** The still just saved, with Show in Finder. */
const StillNote: React.FC<{ still: ExportSettings["still"] }> = ({ still }) =>
  still && still !== "saving" ? (
    <span className="hint">
      Saved {still.file.split("/").pop()} (at {still.at.toFixed(1)} s).{" "}
      <button className="link" onClick={() => api("/api/reveal", { file: still.file }).catch(() => {})}>Show in Finder</button>
      {still.at < 0.2 && " That's the very start, before most graphics have come in: pause the preview where it looks right and save again."}
    </span>
  ) : null;

const StillButton: React.FC<{ x: ExportSettings }> = ({ x }) => (
  <button
    className="ef-still"
    disabled={!x.folder || x.still === "saving" || !!x.blocked}
    title="A full-size PNG of the frame the preview is on (pause it where you want). See-through where the graphic is an overlay."
    onClick={x.saveStill}
  >
    {x.still === "saving" ? "Saving…" : "Save still"}
  </button>
);

const shortName = (n: string) => (n.length > 26 ? `${n.slice(0, 25).trim()}…` : n);
/** The button for exporting it again as itself: it only replaces the last one in Resolve, and never the file. */
const againLabel = (x: ExportSettings) => `${x.replaces ? "Replace" : "New version of"} “${shortName(x.lastName)}”`;
const REPLACE_TIP = (x: ExportSettings) =>
  x.replaces ? "Exports a new version, which takes the last one's place in Resolve. The old file stays." : "Exports a new version of this graphic. The old file stays.";
const AS_NEW_TIP = "Exports it as a graphic of its own: nothing is replaced, and it goes at the playhead unless you've timed it again.";

/** Export, or once it's been exported a button for each way to export it again. The likelier one is highlighted. */
const ExportButtons: React.FC<{ x: ExportSettings; onDone?: () => void }> = ({ x, onDone }) => {
  const go = async (asNew: boolean) => {
    if (await x.exportIt(asNew)) onDone?.();
  };
  if (!x.again)
    return (
      <button className="primary" disabled={!x.canExport} title={x.blocked || undefined} onClick={() => void go(false)}>
        {x.busy ? "Queuing…" : "Export"}
      </button>
    );
  return (
    <div className="export-buttons">
      <button className={x.opened ? "primary" : ""} disabled={!x.canExport} title={x.blocked || REPLACE_TIP(x)} onClick={() => void go(false)}>
        {againLabel(x)}
      </button>
      <button className={x.opened ? "" : "primary"} disabled={!x.canExport} title={x.blocked || AS_NEW_TIP} onClick={() => void go(true)}>
        {x.busy ? "Queuing…" : "Export as new"}
      </button>
    </div>
  );
};

/**
 * The quick export under the preview (20 Dec 2026): the name, a line saying where it goes and how, Save still and
 * Export, with the last settings. Everything else is in the Export view.
 */
export const QuickExport: React.FC<{
  x: ExportSettings;
  onSettings: () => void;
  // Where the graphic open now came from, when it was opened (whose, from the shared graphics, and when it was made).
  origin?: { by?: string; at?: string };
  onName: (name: string) => void;
  onReplaceLast: () => void;
}> = ({ x, onSettings, origin, onName, onReplaceLast }) => {
  const r = x.resolve.status;
  const resolveWarn = x.resolveEnabled && x.wantResolve && r && !r.ok;
  const premiereWarn = x.premiereEnabled && x.wantPremiere && !(x.premiere?.connected && x.premiere.project);
  return (
    <section className="export-bar">
      <div className="export-fields">
        <input className="ef-name" id="export-name" aria-label="File name" title="File name" placeholder="File name" value={x.name} onChange={(e) => onName(e.target.value)} />
        <button className="export-summary" title="Change where it goes and how: opens the Export settings" onClick={onSettings}>
          <span className="es-folder">{x.folder ? `→ ${shortFolder(x.folder)}` : "Choose a folder…"}</span>
          <span>{x.format === "mp4" ? "MP4" : x.overlay ? "ProRes 4444" : "ProRes 422 HQ"}</span>
          <span>{x.k4 ? "4K" : "1080p"} · {rateLabel(x.props.fps)}</span>
          {x.addToResolve && <span className="chip">{x.onTimeline ? "Resolve timeline" : "Resolve"}</span>}
          {x.addToPremiere && <span className="chip">{x.wantPremierePlace ? "Premiere sequence" : "Premiere"}</span>}
          {x.addToResolve && x.wantMarkers && <span className="chip warn">Markers, this export only</span>}
        </button>
        <button onClick={onSettings}>Export settings…</button>
        <StillButton x={x} />
        <ExportButtons x={x} />
      </div>
      <div className="export-notes">
        {x.format === "mp4" && x.overlay && <span className="hint warn">MP4 has no transparency: choose ProRes in Export settings to keep it see-through over footage.</span>}
        {resolveWarn && <span className="hint warn">Not going to Resolve: {r.reason}</span>}
        {premiereWarn && <span className="hint warn">{premiereNote(x)}</span>}
        {x.premiereEnabled && x.premiere?.outOfDate && <span className="hint warn">{OUT_OF_DATE}</span>}
        <StillNote still={x.still} />
        {/* Whose it is, when it was opened. A new slide over an exported graphic says it's new, with the way back. */}
        {x.again && origin?.at && (
          <span className="hint">
            {origin.by ? `${origin.by}'s graphic` : "Opened from an export"} ({new Date(origin.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}).
          </span>
        )}
        {!x.again && x.props.lastGraphic && (
          <span className="hint">
            A new graphic.{" "}
            <button className="link" title="Makes this a new version of that one, in its place on the timeline" onClick={onReplaceLast}>
              Replace “{shortName(x.props.lastGraphic.name)}” instead
            </button>
          </span>
        )}
        {x.blocked && <span className="hint">{x.blocked}</span>}
      </div>
      {x.error && <p className="error">{x.error}</p>}
    </section>
  );
};

/** A tick box with its explanation written under it. */
const Opt: React.FC<{ checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; label: string; children?: React.ReactNode }> = ({
  checked,
  disabled,
  onChange,
  label,
  children,
}) => (
  <label className={`ev-opt${disabled ? " off" : ""}`}>
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    <span>
      {label}
      {children && <small>{children}</small>}
    </span>
  </label>
);

/** Draws nothing if the graphic can't be drawn: the still is only a reminder of what's being exported. */
class StillBoundary extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * The graphic at one frame (20 Dec 2026), at the top of the Export view: half a second before its out animation,
 * when everything has come in (as the timeline's check uses). Drawn once, not played; see-through where it's an overlay.
 */
const ExportStill: React.FC<{ type: GraphicType; props: Props }> = ({ type, props }) => {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / 1920);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fps = props.fps || 30;
  const frames = Math.max(1, durationInFrames(props as never));
  const outAt = previewBeats.main.find((b) => b.kind === "out")?.at;
  const frame = Math.max(0, Math.min(frames - 1, Math.round(((outAt ?? frames / fps) - 0.5) * fps)));
  const Graphic = GRAPHICS[type].component as React.ComponentType<Props>;
  return (
    <div ref={box} className={`ev-still stage ${isOverlay(type, props) ? "checker" : "frame"}`} aria-label="The graphic, fully in" role="img">
      {scale > 0 && (
        <div style={{ position: "absolute", top: 0, left: 0, width: 1920, height: 1080, transform: `scale(${scale})`, transformOrigin: "top left", pointerEvents: "none" }}>
          <StillBoundary key={JSON.stringify(props).length}>
            <FrameProvider value={{ frame, fps, durationInFrames: frames, width: 1920, height: 1080, rendering: false }}>
              <Graphic {...props} />
            </FrameProvider>
          </StillBoundary>
        </div>
      )}
    </div>
  );
};

/**
 * The Export view (20 Dec 2026), as Resolve's Deliver page and Premiere's Export mode: the output settings, Resolve
 * and Premiere with each option written out, and the queue and history (the exports list).
 */
export const ExportView: React.FC<{
  x: ExportSettings;
  onName: (name: string) => void;
  onClose: () => void;
  list: React.ReactNode;
}> = ({ x, onName, onClose, list }) => {
  const r = x.resolve.status;
  const where = [x.addToResolve ? (x.onTimeline ? "Resolve's timeline" : "Resolve's media pool") : "", x.addToPremiere ? (x.wantPremierePlace ? "Premiere's sequence" : "Premiere") : ""]
    .filter(Boolean)
    .join(" and ");
  const [closeAfter, setCloseAfter] = useState(() => storage.get(CLOSE_KEY) === "1");
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body export-view" role="dialog" aria-label="Export" onClick={(e) => e.stopPropagation()}>
        <header className="ev-head">
          <h2>Export</h2>
          <span className="hint">{GRAPHICS[x.type].label}{x.name ? ` · ${x.name}` : ""}</span>
          <button className="remove" aria-label="Close" title="Close (Esc)" onClick={onClose}>×</button>
        </header>
        <div className="ev-body">
          <section className="ev-col ev-output">
            <ExportStill type={x.type} props={x.props} />
            <h3>Output</h3>
            <label>
              File name
              <input value={x.name} placeholder="File name" onChange={(e) => onName(e.target.value)} />
            </label>
            <label>
              Folder
              <div className="folder">
                <input id="export-folder" title={x.folder || "Export folder"} value={x.folder} placeholder="Choose a project folder…" onChange={(e) => x.setFolder(e.target.value)} />
                <button onClick={x.chooseFolder}>Choose…</button>
              </div>
            </label>
            {x.recent.length > 1 && (
              <select className="recent" aria-label="Recent folders" value="" onChange={(e) => e.target.value && x.setFolder(e.target.value)}>
                <option value="">Recent folders…</option>
                {x.recent.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            )}
            <div className="ev-field">
              <span>Format</span>
              <div className="seg">
                <button className={x.format === "prores" ? "on" : ""} onClick={() => x.setFormat("prores")}>ProRes</button>
                <button className={x.format === "mp4" ? "on" : ""} onClick={() => x.setFormat("mp4")}>MP4</button>
              </div>
              <span className={`hint${x.format === "mp4" && x.overlay ? " warn" : ""}`}>
                {x.format === "mp4"
                  ? x.overlay
                    ? "H.264 MP4 has no transparency: choose ProRes to keep the background see-through over footage."
                    : "A small H.264 file for the web and review copies."
                  : `${x.overlay ? "ProRes 4444 with alpha, as this graphic goes over footage" : "ProRes 422 HQ"}. Opens natively in Resolve, Premiere Pro, Final Cut Pro and Avid.`}
              </span>
            </div>
            <div className="ev-pair">
              <div className="ev-field">
                <span>Size</span>
                <div className="seg">
                  <button className={x.k4 ? "on" : ""} onClick={() => x.setSize("4k")}>4K</button>
                  <button className={x.k4 ? "" : "on"} onClick={() => x.setSize("1080")}>1080p</button>
                </div>
              </div>
              <label className="ev-field">
                <span>Frame rate</span>
                <select id="export-fps" value={x.props.fps} onChange={(e) => x.onFps(Number(e.target.value))}>
                  {[...new Set([...FRAME_RATES, x.props.fps])].sort((a, b) => a - b).map((f) => (
                    <option key={f} value={f}>{rateLabel(f)}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="hint">4K is the same layout at twice the pixels. Pictures and slides keep the resolution they have.</p>
            <div className="ev-saved" title="The version goes up each time; nothing is overwritten.">
              <span className="hint">Saved as</span>
              <code>{x.savedAs.replace(/_/g, "_\u200b")}</code>
              <span className="hint">
                {x.k4 ? "3840 × 2160" : "1920 × 1080"} · {x.codec} · the version number goes up if it's there already
              </span>
            </div>
          </section>

          {(x.resolveEnabled || x.premiereEnabled) && (
            <section className="ev-col ev-dest">
              <h3>Send it to</h3>
              {x.resolveEnabled && (
                <div className="ev-card">
                  <div className="ev-card-head">
                    <Opt checked={x.addToResolve} disabled={!r?.ok} onChange={x.setWantResolve} label="DaVinci Resolve" />
                    <span className={`ev-status${r?.ok ? " ok" : ""}`}>
                      {!r ? "Checking…" : r.ok ? `${r.project?.name} › ${r.folder?.name}` : "Not available"}
                    </span>
                    <button className="link" disabled={x.resolve.checking} onClick={() => x.resolve.check()}>
                      {x.resolve.checking ? "Checking…" : "Check again"}
                    </button>
                  </div>
                  {(x.wantResolve || !r?.ok) && <p className={`hint${r && !r.ok ? " warn" : ""}`}>{resolveNote(x)}</p>}
                  {x.addToResolve && (
                    <div className="ev-opts">
                      <Opt checked={x.wantTimeline} onChange={x.setWantTimeline} label="On the timeline">
                        {x.spot
                          ? `Also puts it on ${x.spot.timeline} at ${x.spot.at} (${x.spot.marked ? "where its markers start" : "the playhead when you click Export"}), on the lowest free track from V2 up, or a new Graphics track.`
                          : "No timeline is open in Resolve, so it goes in the media pool only."}
                      </Opt>
                      <Opt checked={x.wantMarkers} onChange={x.setWantMarkers} label="Markers on the clip">
                        A Lavender marker on the clip for each moment in the graphic (each bullet, slide, step and its way out), named as on the timeline under the
                        preview, so cuts snap to them. Turns itself off after each export.
                      </Opt>
                      <Opt checked={x.wantReplace} onChange={x.setWantReplace} label="Replace earlier versions">
                        If an earlier version of this file (same name, lower _v number, same folder) is in the media pool, the new one takes its place wherever it's
                        used, and clips that ran to its end are fitted to the new length. Files are never deleted.
                      </Opt>
                      {x.panel ? (
                        <Opt checked={x.wantSlide} disabled={!x.onTimeline} onChange={x.setWantSlide} label="Slide the footage">
                          {x.onTimeline
                            ? "Moves the footage under the panel over by half the panel's width as it slides in, and back as it goes: a copy of just the covered footage on a track between them, with its grade and a Fusion move. Nothing in the edit is cut; delete the copy to undo it."
                            : "Only when it goes on the timeline."}
                        </Opt>
                      ) : null}
                    </div>
                  )}
                </div>
              )}
              {x.premiereEnabled && (
                <div className="ev-card">
                  <div className="ev-card-head">
                    <Opt checked={x.addToPremiere} onChange={x.setWantPremiere} label="Premiere Pro" />
                    <span className={`ev-status${x.premiere?.connected ? " ok" : ""}`}>
                      {x.premiere?.connected ? x.premiere.project?.name ?? "No project open" : "Panel not connected"}
                    </span>
                  </div>
                  {x.premiere?.outOfDate && <p className="hint warn">{OUT_OF_DATE}</p>}
                  {(x.wantPremiere || !x.premiere?.connected) && (
                    <p className={`hint${x.premiere?.connected && x.premiere.project ? "" : " warn"}`}>{premiereNote(x)}</p>
                  )}
                  {x.addToPremiere && (
                    <div className="ev-opts">
                      <Opt checked={x.wantPremierePlace} onChange={x.setWantPremierePlace} label="On the sequence">
                        {x.pSeq ? `Also puts it on ${x.pSeq.name}, on the lowest free track from V2 up.` : "No sequence is open in Premiere, so it goes in the bin only."}
                      </Opt>
                    </div>
                  )}
                </div>
              )}
              <p className="hint">With either ticked, Size and Frame rate follow the open timeline or sequence. Integrations are turned on in Settings.</p>
            </section>
          )}

          <section className="ev-col ev-list">{list}</section>
        </div>
        <footer className="ev-foot">
          <div className="ev-foot-notes">
            {x.blocked ? (
              <span className="hint">{x.blocked}</span>
            ) : (
              <span className="hint">
                {x.folder ? `Goes to ${x.folder}` : "Choose a folder to export to."}
                {x.folder && where ? `, then ${where}` : ""}
                {x.folder ? "." : ""}
                {x.addToResolve && x.wantMarkers ? " Markers are on for this export only." : ""}
              </span>
            )}
            <StillNote still={x.still} />
            {x.error && <span className="error">{x.error}</span>}
          </div>
          <label className="check">
            <input type="checkbox" checked={closeAfter} onChange={(e) => (setCloseAfter(e.target.checked), storage.set(CLOSE_KEY, e.target.checked ? "1" : null))} />
            Close after exporting
          </label>
          <StillButton x={x} />
          <ExportButtons x={x} onDone={closeAfter ? onClose : undefined} />
        </footer>
      </div>
    </div>
  );
};

/** What's exporting and what's been exported: the queue and history in the Export view. It scrolls on its own. */
export const ExportsList: React.FC<{
  items: Item[];
  total: number;
  onShowAll: () => void;
  refresh: () => Promise<void>;
  resolve: Resolve;
  onOpen: (it: Item) => void;
  onSaveTemplate: (it: Item) => void;
  folder: string; // where exports go: the review sheet goes there too
  setFolder: (f: string) => void;
}> = ({ items, total, onShowAll, refresh, resolve, onOpen, onSaveTemplate, folder, setFolder }) => {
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
    <div className="exports-list">
      <div className="list-head">
        <h3>Queue and history</h3>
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
      </div>
      {resolveEnabled && checking && <TimelineCheck onEdit={onOpen} onClose={() => setChecking(false)} folder={folder} setFolder={setFolder} />}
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
                  {it.resolve.soundReason && <div className="hint warn">{it.resolve.soundReason}</div>}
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
    </div>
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
