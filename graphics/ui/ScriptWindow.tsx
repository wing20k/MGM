// Graphics from a script (22 Dec 2026): a lecture's script and deck give the list of graphics each of its videos asks
// for. Once some of it is on Resolve's timeline, each gets the time its words are said, however rough the cut, and Open
// makes it, filled in, timed and ready to go in at its place. Nothing here changes the timeline.
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { BrandProfile } from "../src/brand";
import { api, deckApi, deckIsAt, type Props, useFeatures } from "./api";
import { BackgroundPicker } from "./BackgroundPicker";
import { type DeckRead, joinedOptions, optionsFor, sameJoined, type ScriptOption, type When } from "./scriptGraphics";
import { type ExportSettings, type Item, shortFolder } from "./Exports";
import { durationInFrames, GRAPHICS, type GraphicType } from "../src/mgm/registry";
import { canGo, exportOf, freshSet, markOf, movedSince, savedAs, type ScriptSet, type SetState, stateOf } from "./scriptSet";
import type { ScriptSets, SetInfo } from "./useScriptSet";
import { type Cue, readScript, type ScriptLine, scriptLines, type ScriptVideo } from "./script";
import { alignWords, coverage, placeCue, type Side, spokenOf } from "./scriptAlign";
import { type CanTranscribe, Transcribing } from "./Transcribe";
import { cleanSaid, type SaidWord } from "./transcriptMatch";

type Said = CanTranscribe & { words: SaidWord[]; fps: number; origin: number; timeline: { id: string; name: string } | null };
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const slidesIn = (v: ScriptVideo) => v.cues.flatMap((c) => (c.slide ? [c.slide] : []));

/** A video's deck: its own, or the one before's if the slide numbers carry on from it. */
const deckOf = (videos: ScriptVideo[], k: number, decks: ScriptSet["decks"]): ScriptSet["decks"][string] | null => {
  if (k < 0) return null;
  const own = decks[videos[k].id];
  if (own) return own;
  const before = slidesIn(videos[k - 1] ?? videos[k]);
  const first = Math.min(...slidesIn(videos[k]));
  return k > 0 && first > Math.max(0, ...before) ? deckOf(videos, k - 1, decks) : null;
};

const NOTE: Partial<Record<Cue["kind"], string>> = {
  note: "A note for you",
  off: "Something goes here",
  picture: "A picture to add by hand",
};

let lastSaid: { set: string; said: Said } | null = null;

/** From when to when a graphic's on screen, on the timeline it's placed on. */
const spanOf = (g: { type: GraphicType; props: Props }, when: When) => {
  const at = g.props.resolveAt;
  if (at?.timeline !== when.timeline) return "";
  const from = at.frame / when.fps;
  const long = durationInFrames({ ...g.props, fps: when.fps } as never) / when.fps;
  return `On screen ${clock(from)} to ${clock(from + long)}. `;
};

/** Where a cue's graphic is up to. */
const SetNote: React.FC<{ state: SetState; item?: Item }> = ({ state, item }) =>
  state === "new" ? null : (
    <span className={`set-state ${state}`} title={state === "failed" ? item?.error : undefined}>
      {STATES[state]}
      {state === "exporting" && item?.status === "rendering" ? ` ${Math.round((item.progress ?? 0) * 100)}%` : ""}
      {state === "failed" && item?.error ? `: ${item.error}` : ""}
    </span>
  );

/** A cue as it was opened: what it can be made as, and what's needed to make it again another way. */
export type OpenedCue = { cue: string; raw: string; options: ScriptOption[]; deck: File | null; when: When | null; look: Props };
const STATES: Record<SetState, string> = { new: "", ready: "Ready to export", exporting: "Exporting", done: "Exported", changed: "Changed since its export", failed: "Its export failed" };
const day = (at: string) => (at ? new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

export const ScriptWindow: React.FC<{
  sets: ScriptSets;
  // `key`: what to make it as; `afresh`: from the script again, without the changes made to it.
  onOpen: (key: string, from: OpenedCue, afresh?: boolean) => void;
  onClose: () => void;
  brand: BrandProfile;
  look: Props;
  onLook: (was: Props, now: Props) => void;
  onMove: (moves: Record<string, When>) => void;
  onRestart: (cues: string[]) => void;
  onUndoRestart: (was: ScriptSet, cues: string[]) => void;
  onSettle: (whens: Record<string, When>) => void; // placed by hand since: right where their words are now
  onScreen: string | null; // the cue whose graphic is in the editor
  items: Item[];
  itemsLoaded: boolean;
  x: ExportSettings;
  onExportAll: (cues: string[], say: (text: string) => void) => Promise<string>;
  onExportSettings: () => void;
}> = ({ sets, onOpen, onClose, brand, look: screenLook, onLook, onMove, onSettle, onRestart, onUndoRestart, onScreen, items, itemsLoaded, x, onExportAll, onExportSettings }) => {
  const { resolveEnabled } = useFeatures();
  const saved = sets.set;
  const [pasting, setPasting] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  // As last read while the list was open before, until it has read it again.
  const [said, setSaidNow] = useState<Said | null>(() => (lastSaid && lastSaid.set === saved?.id ? lastSaid.said : null));
  const setSaid = (r: Said | null) => {
    lastSaid = r && saved?.id ? { set: saved.id, said: r } : null;
    setSaidNow(r);
  };
  const [decks, setDecks] = useState<Record<string, { file: File; read: DeckRead }>>({}); // by the server's name for it
  const scriptPicker = useRef<HTMLInputElement>(null);
  const deckPicker = useRef<HTMLInputElement>(null);
  const change = (patch: Partial<ScriptSet>) => sets.change((s) => ({ ...s, ...patch }));
  const [earlier, setEarlier] = useState<SetInfo[]>([]);
  const [undo, setUndo] = useState<{ was: ScriptSet; video: string; cues: string[] } | null>(null); // the list as it was before starting again
  const [note, setNote] = useState(""); // how the last Export all went
  const findEarlier = () => api<{ sets: SetInfo[] }>("/api/sets").then((r) => setEarlier(r.sets), () => {});
  useEffect(() => {
    if (!saved && !sets.loading) void findEarlier();
  }, [!saved, sets.loading]);

  const videos = useMemo(() => (saved ? readScript(saved.lines, saved) : []), [saved?.lines, saved?.splits, saved?.joins]);
  const k = Math.max(0, videos.findIndex((v) => v.id === saved?.video));
  const video = videos[k] as ScriptVideo | undefined;

  const work = async (what: string, run: () => Promise<void>) => {
    setBusy(what);
    setError("");
    try {
      await run();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  /* What's said, from the whole timeline. Its times count from the timeline's start here. */
  const read = async (): Promise<Said> => {
    const r = await api<Said>("/api/resolve/transcript?whole=1");
    const from = r.origin / r.fps;
    return { ...r, words: cleanSaid(r.words).map((w) => ({ ...w, at: w.at + from, ...(w.end === undefined ? {} : { end: w.end + from }) })) };
  };
  const lined = useMemo(() => {
    const spoken = spokenOf(said?.words ?? []);
    return { spoken, videos: videos.map((v) => alignWords(v.spoken, spoken.words)).map((map) => ({ map, ...coverage(map, spoken.words.length) })) };
  }, [said, videos]);
  // The timeline says which video it is.
  const show = (r: Said) => {
    setSaid(r);
    const words = spokenOf(r.words).words;
    const score = videos.map((v) => coverage(alignWords(v.spoken, words), words.length).said);
    const best = score.indexOf(Math.max(...score));
    if (score[best] > 0.2 && score[best] > 2 * (score[k] ?? 0)) change({ video: videos[best].id });
  };
  const readTimeline = () => work("Reading the timeline…", async () => show(await read()));
  const has = !!videos.length;
  useEffect(() => {
    if (has && resolveEnabled) void readTimeline();
  }, [has, saved?.id]);

  /* The deck for this video. */
  const mine = saved ? deckOf(videos, k, saved.decks) : null;
  const deck = mine ? decks[mine.file] : undefined;
  const takeDeck = async (file: File, name: string) => {
    deckIsAt(file, name);
    const r = await deckApi<DeckRead>(`/api/pptx-deck?name=${encodeURIComponent(file.name)}`, file);
    setDecks((d) => ({ ...d, [name]: { file, read: r } }));
  };
  useEffect(() => {
    if (!mine || deck) return;
    void work(`Reading ${mine.name}…`, async () => {
      const r = await fetch(`/decks/${encodeURIComponent(mine.file)}`);
      if (!r.ok) throw new Error(`The app's copy of ${mine.name} has gone. Choose the deck again.`);
      await takeDeck(new File([await r.blob()], mine.name), mine.file);
    });
  }, [mine?.file]);
  const chooseDeck = (file: File) => {
    if (!video || !saved) return;
    void work(`Reading ${file.name}…`, async () => {
      const { deck: name } = await api<{ deck: string }>(`/api/deck?name=${encodeURIComponent(file.name)}`, undefined, file);
      await takeDeck(file, name);
      change({ decks: { ...saved.decks, [video.id]: { name: file.name, file: name } } });
    });
  };

  const start = (name: string, lines: ScriptLine[]) => {
    const found = readScript(lines);
    if (!found.length) return setError("There are no words in that script.");
    setSaid(null);
    void work("Saving the script…", () => sets.start(freshSet(name, lines)));
  };
  const chooseScript = (file: File) =>
    void work(`Reading ${file.name}…`, async () => {
      if (/\.docx$/i.test(file.name)) start(file.name, (await api<{ lines: ScriptLine[] }>("/api/script", undefined, file)).lines);
      else if (/\.(txt|md)$/i.test(file.name)) start(file.name, scriptLines(await file.text()));
      else throw new Error("Use a Word document (.docx) or a text file, or paste the words in.");
    });
  const drop = (e: React.DragEvent) => {
    for (const f of [...e.dataTransfer.files]) {
      if (/\.pptx$/i.test(f.name)) saved ? chooseDeck(f) : setError("Add the script first, then its deck.");
      else return chooseScript(f);
    }
  };

  /* Each cue with its time and what it could be. */
  const map = lined.videos[k];
  const off = (video?.cues ?? []).filter((c) => saved?.off[c.id]);
  const ids = new Set(video?.cues.map((c) => c.id));
  const listed = (video?.cues ?? []).filter((c) => !saved?.off[c.id]);
  // One joined to a cue that's gone from the script (or the list) is by itself.
  const headOf = (c: Cue) => { const h = saved?.joined[c.id]; return h && ids.has(h) && !saved?.off[h] ? h : null; };
  const rows = listed.filter((c) => !headOf(c)).map((cue) => {
    const others = listed.filter((c) => headOf(c) === cue.id);
    const own = cue.kind === "words" && cue.words ? [cue.words] : [];
    const slide = cue.kind === "slide" ? deck?.read.slides.find((s) => s.n === cue.slide) : undefined;
    const lines = slide?.boxes.flatMap((b) => b.paras.map((q) => q.text)) ?? [];
    const at = (side?: Side) => (said && map ? placeCue(cue, map.map, lined.spoken, said.words, own, side, lines) : null);
    const [after, before] = [at("after"), at("before")];
    // The slides asked for before and after it.
    const near = [video!.cues.filter((c) => c.slide && c.pos <= cue.pos && c !== cue).at(-1), video!.cues.find((c) => c.slide && c.pos > cue.pos)].flatMap((c) => c?.slide ?? []);
    const options = others.length ? joinedOptions([cue, ...others].map((c) => c.slide!), deck?.read ?? null) : optionsFor(cue, deck?.read ?? null, near);
    const made = saved?.graphics[cue.id];
    const key = saved?.picks[cue.id] ?? made?.key ?? "";
    const known = options.some((o) => o.key === key) || (!!saved && !!savedAs(saved, cue.id, key));
    return {
      cue,
      with: others,
      each: others.length && said && map ? [cue, ...others].flatMap((c) => { const t = placeCue(c, map.map, lined.spoken, said.words, [], saved?.sides[c.id]).at; return t == null ? [] : [{ slide: c.slide!, at: t }]; }) : undefined,
      made,
      key: known ? key : (options[0]?.key ?? made?.key ?? ""),
      place: at(saved?.sides[cue.id]),
      either: after?.at != null && before?.at != null && after.at - before.at > 0.5,
      options,
    };
  });
  const playhead = said ? said.origin / said.fps : null;
  const timed = rows.filter((r) => r.place?.at != null);
  // The one that belongs at the playhead: the nearest, within half a minute.
  const here = playhead === null ? undefined : timed.filter((r) => r.key).sort((a, b) => Math.abs(a.place!.at! - playhead) - Math.abs(b.place!.at! - playhead))[0];
  const hereId = here && Math.abs(here.place!.at! - playhead!) < 30 ? here.cue.id : null;
  const hereRow = useRef<HTMLDivElement>(null);
  useEffect(() => void hereRow.current?.scrollIntoView({ block: "nearest" }), [hereId, video?.id]);

  // Chosen here, or until then as the graphic on screen has it.
  const look: Props = { colour: screenLook.colour, backgroundStyle: screenLook.backgroundStyle, showWatermark: screenLook.showWatermark, ...saved?.look };
  const whenOf = (r: (typeof rows)[number]): When | null => {
    const at = r.place?.at;
    if (!said?.timeline || at == null) return null;
    const next = timed.filter((y) => y.cue.kind !== "note" && y.place!.at! > at + 1).map((y) => y.place!.at!);
    return { timeline: said.timeline.id, fps: said.fps, at, until: next.length ? Math.min(...next) : null, words: said.words, ...(r.each ? { each: r.each } : {}) };
  };
  const open = (r: (typeof rows)[number], afresh = false) => {
    if (!r.key || !saved) return;
    const when = whenOf(r);
    if (when) void api("/api/resolve/playhead", { timeline: when.timeline, frame: Math.round(Math.max(0, when.at - 0.5) * when.fps) }).catch(() => {});
    onOpen(r.key, { cue: r.cue.id, raw: r.cue.raw, options: r.options, deck: deck?.file ?? null, when, look }, afresh);
  };

  useEffect(() => {
    const whens = Object.fromEntries(rows.flatMap((r) => {
      const when = r.made && markOf(r.made.props)?.at === null ? whenOf(r) : null;
      return when ? [[r.cue.id, when]] : [];
    }));
    if (Object.keys(whens).length) onSettle(whens);
  });

  /* Where each graphic is up to, and the ones to send. */
  const states = rows.map((r) => {
    // Set to be made another way, it's not what's there now until it's opened.
    const state = r.made && r.made.key !== r.key ? "new" : stateOf(r.made, items, itemsLoaded);
    const when = r.made && (canGo(state) || state === "done") ? whenOf(r) : null;
    const moved = r.made && when ? movedSince(r.made, when) : null;
    return { state, when, moved: state === "done" && moved === "unplaced" ? null : moved };
  });
  const goes = rows.filter((r, i) => canGo(states[i].state) && !saved?.leaveOut[r.cue.id]);
  const exporting = states.filter((s) => s.state === "exporting").length;
  // An exported one's clip may have moved with the cut, so only the ones still to go are moved together.
  const moves = Object.fromEntries(rows.flatMap((r, i) => (states[i].moved && goes.includes(r) && states[i].when ? [[r.cue.id, states[i].when!]] : [])));
  const strays = goes.filter((r) => moves[r.cue.id]).length;
  const sendAll = () => {
    setNote("");
    void work("Sending them to the export queue…", async () => setNote(await onExportAll(goes.map((r) => r.cue.id), setBusy)));
  };
  // Slides as one graphic: kept the way the first was made, if that's one of several already.
  const joinUp = (r: (typeof rows)[number], to: (typeof rows)[number]) => {
    if (!saved) return;
    const cues = [to.cue, ...to.with, r.cue, ...r.with];
    const how = sameJoined(to.key, joinedOptions(cues.map((c) => c.slide!), deck?.read ?? null));
    change({ joined: { ...saved.joined, ...Object.fromEntries([r.cue, ...r.with].map((c) => [c.id, to.cue.id])) }, picks: how ? { ...saved.picks, [to.cue.id]: how.key } : saved.picks });
  };
  const separate = (r: (typeof rows)[number]) => {
    if (!saved) return;
    const not = (list: Record<string, string>, gone: string[]) => Object.fromEntries(Object.entries(list).filter(([c]) => !gone.includes(c)));
    // Back to what the first was by itself, if it was made.
    const alone = [r.made, ...Object.values(r.made?.others ?? {})].flatMap((v) => v ?? []).find((v) => !v.key.startsWith("joined:"));
    const picks = not(saved.picks, [r.cue.id]);
    change({ joined: not(saved.joined, r.with.map((c) => c.id)), picks: { ...picks, ...(alone ? { [r.cue.id]: alone.key } : { [r.cue.id]: optionsFor(r.cue, deck?.read ?? null)[0]?.key ?? "" }) } });
  };
  const begun = !!saved && !!video?.cues.some((c) => [saved.graphics, saved.picks, saved.sides, saved.leaveOut, saved.off, saved.joined].some((x) => c.id in x));
  const restart = () => {
    if (!saved || !video) return;
    if (!window.confirm(`Start “${video.name}” again? Its graphics are made from the script again, without your changes. Other videos, the deck and anything you've exported stay.`)) return;
    const cues = video.cues.map((c) => c.id);
    setUndo({ was: saved, video: video.id, cues });
    setNote("");
    onRestart(cues);
  };
  const goTo = (t: number) => said?.timeline && void api("/api/resolve/playhead", { timeline: said.timeline.id, frame: Math.round(t * said.fps) }).catch((e) => setError((e as Error).message));

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body script-window takes-drops" onClick={(e) => e.stopPropagation()} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
        <input ref={scriptPicker} type="file" accept=".docx,.txt,.md" hidden onChange={(e) => (e.target.files?.[0] && chooseScript(e.target.files[0]), (e.target.value = ""))} />
        <input ref={deckPicker} type="file" accept=".pptx" hidden onChange={(e) => (e.target.files?.[0] && chooseDeck(e.target.files[0]), (e.target.value = ""))} />
        <div className="script-bar">
          <h3>Graphics from a script</h3>
          {saved && <span className="hint">{saved.name}</span>}
          <span className="spacer" />
          {saved && <button disabled={!!busy} title="This one is kept: go back to it from the list" onClick={() => (sets.close(), setSaid(null), setPasting(""), setNote(""))}>Another script…</button>}
          <button onClick={onClose}>Close</button>
        </div>
        {(error || sets.error) && <p className="hint warn" role="alert">{error || sets.error}</p>}
        {busy && <p className="hint" role="status">{busy}</p>}
        {!saved ? (
          <>
            <p className="hint">
              The app finds what a script asks to have on screen, such as <b>[Slide 1]</b> or <b>[Display: “a quotation”]</b>, and lists the graphics each video needs.
              Drop the Word document here, choose it, or paste the words.
            </p>
            <div className="script-bar">
              <button onClick={() => scriptPicker.current?.click()}>Choose a script…</button>
            </div>
            <textarea aria-label="The script's words" placeholder="Or paste the script here" value={pasting} onChange={(e) => setPasting(e.target.value)} />
            <div className="script-bar">
              <button disabled={!pasting.trim()} onClick={() => start(`Pasted: ${pasting.trim().replace(/\s+/g, " ").slice(0, 50)}`, scriptLines(pasting))}>Read it</button>
            </div>
            {earlier.length > 0 && (
              <div className="script-sets">
                <h4>Scripts you've worked on</h4>
                {earlier.map((e) => (
                  <div key={e.id} className="script-set">
                    <span className="raw">{e.name}</span>
                    <span className="hint">{[e.graphics ? `${e.graphics} graphic${e.graphics === 1 ? "" : "s"}` : "No graphics yet", day(e.updatedAt)].filter(Boolean).join(" · ")}</span>
                    <button disabled={!!busy} onClick={() => void work("Opening it…", () => sets.open(e.id))}>Open</button>
                    <button
                      disabled={!!busy}
                      onClick={() => {
                        if (!window.confirm(`Remove “${e.name}” and its graphics from this list? Exported files stay.`)) return;
                        void work("Removing it…", async () => (await sets.remove(e.id), await findEarlier()));
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : video ? (
          <>
            <div className="script-bar">
              <select aria-label="Video" value={video.id} onChange={(e) => change({ video: e.target.value })}>
                {videos.map((v) => (
                  <option key={v.id} value={v.id}>{`${v.name} (${v.cues.length} cue${v.cues.length === 1 ? "" : "s"})`}</option>
                ))}
              </select>
              {k > 0 && (
                <button title="These cues are part of the same video as the ones before" onClick={() => change({ splits: saved.splits.filter((l) => l !== video.line), joins: [...saved.joins, video.line], video: videos[k - 1].id })}>
                  Join to the one before
                </button>
              )}
              <button onClick={() => deckPicker.current?.click()}>{mine ? "Change deck…" : "Choose its deck…"}</button>
              <span className="hint">{mine ? mine.name : slidesIn(video).length ? "Its slides need the .pptx" : ""}</span>
              <span className="spacer" />
              {undo?.video === video.id && <button onClick={() => (onUndoRestart(undo.was, undo.cues), setUndo(null))}>Undo starting again</button>}
              <button disabled={!!busy || !begun} title="Every graphic in this video from the script again, without your changes" onClick={restart}>Start this video again…</button>
            </div>
            <div className="script-bar">
              <span className="slider-name">Background</span>
              <BackgroundPicker brand={brand} look={look} onChange={(patch) => onLook(look, { ...look, ...patch })} />
              <span className="hint">For every graphic here, unless you've given one its own</span>
            </div>
            {resolveEnabled && (
              <div className="script-bar">
                <button disabled={!!busy} onClick={() => void readTimeline()}>Read the timeline again</button>
                {said && (
                  <span className="hint">
                    {map && map.script >= 0.05
                      ? `${said.timeline?.name ?? "The timeline"}: ${Math.round(map.script * 100)}% of this script is on it. ${timed.length} of ${rows.length} have a time.`
                      : `${said.timeline?.name ?? "The timeline"} doesn't have this script's words on it yet, so there are no times.`}
                  </span>
                )}
              </div>
            )}
            <Transcribing said={said} any={!!said?.words.length} read={read} show={show} />
            <div className="script-cues">
              {!rows.length && <p className="hint" style={{ padding: 12 }}>There are no cues in this one. Cues are in square brackets, or a line such as Slide 1.</p>}
              {rows.map((r, i) => (
                <div key={r.cue.id} ref={r.cue.id === hereId ? hereRow : undefined} className={`script-cue${r.cue.id === hereId ? " here" : ""}`}>
                  <div className="tick">
                    {r.made && canGo(states[i].state) && (
                      <input
                        type="checkbox"
                        aria-label="Goes with Export all ready"
                        title="Goes with Export all ready"
                        checked={!saved.leaveOut[r.cue.id]}
                        onChange={(e) => change({ leaveOut: { ...saved.leaveOut, [r.cue.id]: !e.target.checked } })}
                      />
                    )}
                  </div>
                  <div className="when">
                    {r.place?.at != null ? <button className="link" title="Move Resolve's playhead there" onClick={() => goTo(r.place!.at!)}>{clock(r.place.at)}</button> : <span className="hint">{said ? "Not yet" : "–"}</span>}
                  </div>
                  <div>
                    {[r.cue, ...r.with].map((c) => <p key={c.id} className="raw" title={c.raw}>{c.raw}</p>)}
                    <p className="hint">
                      {r.made && <SetNote state={states[i].state} item={exportOf(r.made, items)} />}
                      {r.made && !r.made.sent && (Object.values(r.made.others ?? {}).some((v) => v.sent) || Object.keys(saved.ids?.[r.cue.id] ?? {}).some((t) => t !== r.made!.type)) && "It was exported another way before: that clip stays until you delete it. "}
                      {r.made && r.made.key !== r.key && "Open it to make it this way. "}
                      {r.made && states[i].when && spanOf(r.made, states[i].when!)}
                      {r.cue.id === onScreen && "In the editor. "}
                      {r.cue.id === hereId && "At the playhead. "}
                      {states[i].moved && (
                        <>
                          {states[i].state === "done" ? "Its words have moved since: check its clip has too." : states[i].moved === "moved" ? "Its words have moved." : "Its words are on the timeline now."}{" "}
                          <button className="link" title={states[i].moved === "moved" ? "Moves where it goes on the timeline to match. Its own timings stay." : "Sets where it goes, and times its lines to what's said"} onClick={() => onMove({ [r.cue.id]: states[i].when! })}>
                            {states[i].state === "done" ? "Or export it again there" : states[i].moved === "moved" ? "Move it with them" : "Put it there"}
                          </button>{" "}
                        </>
                      )}
                      {r.made && r.options.some((o) => o.key === r.key) && (
                        <button className="link" title="Makes it from the script again, without your changes" onClick={() => window.confirm("Make this one from the script again? Your changes to it go.") && open(r, true)}>Start again</button>
                      )}{" "}
                      {r.either && r.place && !r.cue.spent && (
                        <>
                          Goes with the words {r.place.side} it{r.place.how === "own" ? ", where it's read out" : ""}.{" "}
                          <button className="link" onClick={() => change({ sides: { ...saved.sides, [r.cue.id]: r.place!.side === "after" ? "before" : "after" } })}>
                            Use the words {r.place.side === "after" ? "before" : "after"}
                          </button>{" "}
                        </>
                      )}
                      {i > 0 && (
                        <button className="link" title="This cue and the ones after it are another video" onClick={() => change({ splits: [...saved.splits, r.cue.line], joins: saved.joins.filter((l) => l !== r.cue.line), video: `v${r.cue.line}` })}>
                          New video from here
                        </button>
                      )}{" "}
                      {r.with.length > 0 && <button className="link" title="Each slide a graphic of its own again" onClick={() => separate(r)}>Separate them</button>}{" "}
                      {i > 0 && deck && r.cue.kind === "slide" && rows[i - 1].cue.kind === "slide" && (
                        <button className="link" title="One graphic with both slides' pictures: one at a time, side by side, a grid or a carousel" onClick={() => joinUp(r, rows[i - 1])}>Join with the one above</button>
                      )}{" "}
                      <button className="link" title="Takes it off the list. You can put it back from the bottom." onClick={() => change({ off: { ...saved.off, [r.cue.id]: true } })}>Leave out</button>
                    </p>
                  </div>
                  <div>
                    {r.key ? (
                      <select aria-label="Graphic" value={r.key} onChange={(e) => change({ picks: { ...saved.picks, [r.cue.id]: e.target.value } })}>
                        {r.options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                        {r.made && [r.made, ...Object.values(r.made.others ?? {})].filter((v) => !r.options.some((o) => o.key === v.key)).map((v) => (
                          <option key={v.key} value={v.key}>{GRAPHICS[v.type].label} (as you made it)</option>
                        ))}
                      </select>
                    ) : (
                      <span className="hint">{r.cue.spent ? "Goes with the one after it" : NOTE[r.cue.kind] ?? (r.cue.kind === "slide" ? (deck ? `The deck has no slide ${r.cue.slide}` : "Choose the deck first") : "Its words weren't found: add it by hand")}</span>
                    )}
                  </div>
                  <div>{r.key && <button disabled={!!busy} className={r.cue.id === hereId ? "on" : ""} onClick={() => open(r)}>Open</button>}</div>
                </div>
              ))}
            </div>
            {off.length > 0 && (
              <details className="script-off hint">
                <summary>{off.length} left out</summary>
                {off.map((c) => (
                  <div key={c.id}>
                    <span className="raw">{c.raw}</span>
                    <button className="link" onClick={() => change({ off: Object.fromEntries(Object.entries(saved.off).filter(([id]) => id !== c.id)) })}>Put back</button>
                  </div>
                ))}
              </details>
            )}
            <div className="script-bar script-export">
              <button className="primary" disabled={!!busy || !goes.length || !x.folder} onClick={sendAll}>
                {goes.length ? `Export all ready (${goes.length})` : "Export all ready"}
              </button>
              <button title="Where they go and how: opens the Export settings" onClick={onExportSettings}>Export settings…</button>
              <span className="hint">
                {exporting > 0 && `${exporting} exporting… `}
                {note ||
                  (exporting > 0
                    ? ""
                    : !x.folder
                    ? "Choose a folder in Export settings first."
                    : goes.length
                      ? [`→ ${shortFolder(x.folder)}`, x.format === "mp4" ? "MP4" : "ProRes", x.k4 ? "4K" : "1080p", x.addToResolve && (x.onTimeline ? "Resolve timeline" : "Resolve"), x.addToPremiere && "Premiere"].filter(Boolean).join(" · ")
                      : "Open a graphic to check it: it's then ready to export with the rest.")}
              </span>
              {strays > 0 && (
                <span className="hint warn">
                  {strays === 1 ? "One of these isn't" : `${strays} of these aren't`} at {strays === 1 ? "its" : "their"} words on the timeline.{" "}
                  <button className="link" onClick={() => onMove(moves)}>{strays === 1 ? "Put it there" : "Put them there"}</button>
                </span>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};
