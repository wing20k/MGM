// Graphics from a script (22 Dec 2026): a lecture's script and deck give the list of graphics each of its videos asks
// for. Once some of it is on Resolve's timeline, each gets the time its words are said, however rough the cut, and Open
// makes it, filled in, timed and ready to go in at its place. Nothing here changes the timeline. With no script, a deck
// or pictures give the list, and where each goes comes from what's said (slideSet.ts), or from the editor.
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { BrandProfile } from "../src/brand";
import { api, deckApi, deckIsAt, isImage, type Props, upload, useFeatures } from "./api";
import { BackgroundPicker } from "./BackgroundPicker";
import { byNumber, startOf, type DeckRead, fileOptions, joinedOptions, NOTHING, optionsFor, picsOf, sameJoined, type ScriptOption, type When } from "./scriptGraphics";
import { type ClipSound, droppedName, filesFor, type Found, isDropped, lookedAgain, plainName, type ScriptFile } from "./scriptFiles";
import { quickNote, quickWords } from "../src/mgm/tooQuick";
import { useTooQuicks } from "./tooQuickCheck";
import { isClip, stillOf, takeClip } from "./clips";
import { type ExportSettings, type Item, shortFolder } from "./Exports";
import { durationInFrames, GRAPHICS, type GraphicType } from "../src/mgm/registry";
import { canGo, checkedAt, exportOf, freshSet, keepingUp, markOf, movedSince, savedAs, type ScriptSet, type SetState, stateOf } from "./scriptSet";
import type { ScriptSets, SetInfo } from "./useScriptSet";
import { FindPlace } from "./FindPlace";
import { NotesChatbot } from "./NotesChatbot";
import { AddRow } from "./AddRow";
import { ownRow, type RowKind } from "./ownRow";
import type { Suggested } from "./notesPrompt";
import { draftIdOf, draftMarks, fetchDrafts, type OnTimeline, putDrafts, readDrafts, shorter, takeDrafts, toCheck } from "./draftMarkers";
import { type MenuAction, PopMenu } from "./PopMenu";
import { type Cue, readScript, type ScriptLine, scriptLines, type ScriptVideo } from "./script";
import { buildsOf, rejoined, BARE, bareSlides, type BarePlace, placesOf, putAt, putNow, videosOf } from "./slideSet";
import { alignWords, coverage, placeCue, quietFrom, saidBy, type Side, spokenOf } from "./scriptAlign";
import { nameFor, ReviewSheet } from "./ReviewSheet";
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
  picture: "Its picture wasn't found",
  clip: "Its clip wasn't found",
};

const NO_FILE: Found = { files: [], like: [] };
const round = (t: number) => (t < 10 ? Math.round(t * 10) / 10 : Math.round(t));

let lastSaid: { set: string; said: Said } | null = null;

/** From when to when a graphic's on screen, on the timeline it's placed on. */
const spanOf = (g: { type: GraphicType; props: Props }, when: When) => {
  const at = g.props.resolveAt;
  if (at?.timeline !== when.timeline) return "";
  const from = at.frame / when.fps;
  const long = durationInFrames({ ...g.props, fps: when.fps } as never) / when.fps;
  return `${clock(from)} to ${clock(from + long)}`;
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
const READS = /\.(?:pptx|pdf)$/i; // the decks whose words can be read
export type OpenedCue = { cue: string; raw: string; options: ScriptOption[]; deck: File | null; when: When | null; look: Props };
const STATES: Record<SetState, string> = { new: "", waiting: "Needs its code", empty: "Nothing in it yet", ready: "Ready", exporting: "Exporting", done: "Exported", changed: "Changed since its export", failed: "Its export failed" };
const day = (at: string) => (at ? new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

const filesNote = (files: ScriptFile[], folder?: string) => {
  const n = (kind: (f: ScriptFile) => boolean, one: string) => { const c = files.filter(kind).length; return c ? [`${c} ${one}${c === 1 ? "" : "s"}`] : []; };
  const has = [...n((f) => f.kind === "picture", "picture"), ...n((f) => f.kind !== "picture", "clip")].join(" and ");
  if (!folder) return has ? `${has} dropped in` : "The pictures and clips the script asks for: choose their folder, or drop them here";
  const name = folder.split("/").filter(Boolean).pop();
  return has ? `${has} in ${name}` : `No pictures or clips in ${name}`;
};

/** The file a cue uses, to see and to click for another; or the ones it might mean, to choose from. */
const FileMenu: React.FC<{ cue: Cue; found: Found; files: ScriptFile[]; chosen?: string[]; onChoose: (names: string[] | null) => void }> = ({ cue, found, files, chosen, onChoose }) => {
  const clip = cue.kind === "clip";
  const all = files.filter((f) => (f.kind !== "picture") === clip);
  const named = (f: ScriptFile) => <option key={f.name} value={f.name}>{isDropped(f) ? f.name.replace(/^.*?\//, "") : f.name}</option>;
  const using = found.files.map((f) => f.name);
  const pick = (
    <select aria-label={clip ? "Clip" : "Picture"} value={chosen ? chosen.join("|") : using.join("|")} onChange={(e) => onChoose(e.target.value ? [e.target.value] : null)}>
      {(chosen || !using.length) && <option value="">{chosen ? "As the script says" : clip ? "Which clip?…" : "Which picture?…"}</option>}
      {using.length > 1 && <option value={using.join("|")}>{found.files.map((f) => plainName(f.name)).join(" and ")}</option>}
      {found.like.length > 0 && <optgroup label="Most like it">{found.like.map(named)}</optgroup>}
      {found.like.length > 0 ? <optgroup label="The rest">{all.filter((f) => !found.like.includes(f)).map(named)}</optgroup> : all.map(named)}
    </select>
  );
  if (!using.length) return pick;
  // The menu lies over the picture, unseen, so a click on the picture opens it.
  const src = found.files.map((f) => f.url ?? f.still).find(Boolean);
  return (
    <span className="script-thumb" title={`${using.join(", ")}\nClick to use another`}>
      {src ? <img src={src} alt="" /> : <span aria-hidden="true">{clip ? "♪" : "…"}</span>}
      {using.length > 1 && <b>{using.length}</b>}
      {pick}
    </span>
  );
};
/** Whether a cue has files to show or to choose from. */
const takesFile = (cue: Cue, found: Found, files: ScriptFile[], inDeck: boolean) => {
  if (inDeck || !["clip", "picture", "slide"].includes(cue.kind)) return false;
  if (cue.file) return false;
  if (cue.kind === "slide" && !found.files.length && !found.like.length) return false;
  return files.some((f) => (f.kind !== "picture") === (cue.kind === "clip"));
};

/** How long a gap a clip needs where it goes, as nothing here moves the edit. */
const ClipNote: React.FC<{ cue: Cue; file?: ScriptFile; at: number | null; made?: { type: GraphicType; props: Props }; words: SaidWord[] }> = ({ cue, file, at, made, words }) => {
  const long = made ? made.props.durationInSeconds : file?.sound ? file.sound.seconds + 1 : null;
  const quiet = at === null ? null : quietFrom(at, words);
  return (
    <>
      {long !== null && (at === null || quiet === null
        ? <span>Needs a {round(long)}s gap</span>
        : quiet >= long
          ? <span>There's room for its {round(long)}s</span>
          : <span className="warn" title={`Open up ${round(long)} seconds at ${clock(at)}: ${quiet < 0.3 ? "there's no pause there now" : `there are only ${round(quiet)} seconds before the next words`}`}>Needs a {round(long)}s gap ({quiet < 0.3 ? "none" : `${round(quiet)}s`} now)</span>)}
      {cue.readOut && <span title="It plays instead of the words after it: if they were read out, cut that part">Replaces the words after it</span>}
    </>
  );
};

export const ScriptWindow: React.FC<{
  sets: ScriptSets;
  // `key`: what to make it as; `afresh`: from the script again, without the changes made to it.
  onOpen: (key: string, from: OpenedCue, afresh?: boolean) => void;
  onClose: () => void;
  brand: BrandProfile;
  look: Props;
  onLook: (was: Props, now: Props) => void;
  onMove: (moves: Record<string, When>) => void;
  onTimed: (timed: Record<string, Props>) => void; // from their markers in Resolve
  onRestart: (cues: string[]) => void;
  onCleared: (set: string) => void; // the list was cleared: its graphics go from the editor too
  onUndoRestart: (was: ScriptSet, cues: string[]) => void;
  onSettle: (whens: Record<string, When & { checked?: boolean }>) => void; // placed by hand since: right where their words are now
  onScreen: string | null; // the cue whose graphic is in the editor
  items: Item[];
  itemsLoaded: boolean;
  x: ExportSettings;
  onExportAll: (cues: string[], say: (text: string) => void) => Promise<string>;
  onExportSettings: () => void;
}> = ({ sets, onOpen, onClose, brand, look: screenLook, onLook, onMove, onTimed, onSettle, onRestart, onCleared, onUndoRestart, onScreen, items, itemsLoaded, x, onExportAll, onExportSettings }) => {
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
  const deckPicker = useRef<HTMLInputElement>(null);
  const change = (patch: Partial<ScriptSet>) => sets.change((s) => ({ ...s, ...patch }));
  const [earlier, setEarlier] = useState<SetInfo[]>([]);
  const [undo, setUndo] = useState<{ was: ScriptSet; video: string; cues: string[] } | null>(null); // the list as it was before starting again
  const [picked, setPicked] = useState<string | null>(null); // the cue last clicked in the list
  const [note, setNote] = useState(""); // how the last Export all went
  const findEarlier = () => api<{ sets: SetInfo[] }>("/api/sets").then((r) => setEarlier(r.sets), () => {});
  useEffect(() => {
    if (!saved && !sets.loading) void findEarlier();
  }, [!saved, sets.loading]);

  const bare = !!saved?.bare;
  const videos = useMemo(() => (saved ? videosOf(saved) : []), [saved?.lines, saved?.splits, saved?.joins, saved?.slides, saved?.bare && saved.files, saved?.added]);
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
  const asRead = mine ? decks[mine.file] : undefined;
  const deck = useMemo(() => (asRead && !bare ? { ...asRead, read: byNumber(asRead.read) } : asRead), [asRead, bare]);
  const isPdf = !!mine && /\.pdf$/i.test(mine.name);
  const takeDeck = async (file: File, name: string) => {
    deckIsAt(file, name);
    const r = await deckApi<DeckRead>(`/api/pptx-deck?name=${encodeURIComponent(file.name)}`, file);
    setDecks((d) => ({ ...d, [name]: { file, read: r } }));
    return r;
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
      const r = await takeDeck(file, name);
      sets.change((s) => ({
        ...s,
        decks: { ...s.decks, [video.id]: { name: file.name, file: name } },
        // A PDF's pages are joined by its own builds: another deck's say nothing about them.
        ...(s.bare && [file.name, mine?.name ?? ""].some((n) => /\.pdf$/i.test(n)) ? { joined: rejoined(s.joined, r) } : {}),
      }));
    });
  };
  // A deck changed for another: its slides are the list.
  useEffect(() => {
    if (!bare || !deck) return;
    const slides = bareSlides(deck.read);
    if (JSON.stringify(slides) !== JSON.stringify(saved?.slides)) change({ slides });
  }, [bare, deck]);
  // The slides' pictures, to tell apart ones with no words.
  const [thumbs, setThumbs] = useState<Record<string, Record<number, string>>>({});
  useEffect(() => {
    if (!bare || !deck || !mine || thumbs[mine.file]) return;
    const name = mine.file;
    if (isPdf) {
      // Its pages are drawn here, with nothing to wait for but that.
      void deckApi<{ slides: { n: number; url: string }[] }>(`/api/deck-images?name=${encodeURIComponent(mine.name)}`, deck.file).then(
        (r) => setThumbs((t) => ({ ...t, [name]: Object.fromEntries(r.slides.map((s) => [s.n, s.url])) })),
        () => {},
      );
      return;
    }
    const have = deck.read.slides.filter((s) => s.realPictures).map((s) => s.n);
    if (!have.length) return;
    let gone = false;
    void deckApi<{ slides: { n: number; pictures: { url: string; decoration?: boolean }[] }[] }>(`/api/pptx-pictures?slides=${have.join(",")}`, deck.file).then(
      (r) => !gone && setThumbs((t) => ({ ...t, [name]: Object.fromEntries(r.slides.flatMap((s) => { const p = s.pictures.find((q) => !q.decoration) ?? s.pictures[0]; return p ? [[s.n, p.url]] : []; })) })),
      () => {}, // the list does without them
    );
    return () => void (gone = true);
  }, [bare, deck, mine?.file]);

  const start = (name: string, lines: ScriptLine[], beside: Pick<ScriptSet, "folder" | "files"> = {}) => {
    const found = readScript(lines);
    if (!found.length) return setError("There are no words in that script.");
    setSaid(null);
    return work("Saving the script…", () => sets.start({ ...freshSet(name, lines), ...beside }));
  };
  // No script: a deck, pictures and clips, in any mix.
  const barePicker = useRef<HTMLInputElement>(null);
  const startBare = (all: File[]) =>
    void work("Reading them…", async () => {
      const found = all.filter((f) => READS.test(f.name));
      if (found.length > 1) throw new Error("One deck at a time: each has a list of its own.");
      const pptx = found[0] as File | undefined;
      const media = all.filter((f) => isImage(f) || isClip(f.name));
      if (!pptx && !media.length) throw new Error("Use a PowerPoint (.pptx) or PDF, pictures, or audio and video clips.");
      let from: Partial<ScriptSet> = {};
      if (pptx) {
        const { deck: file } = await api<{ deck: string }>(`/api/deck?name=${encodeURIComponent(pptx.name)}`, undefined, pptx);
        deckIsAt(pptx, file);
        const r = await deckApi<DeckRead>(`/api/pptx-deck?name=${encodeURIComponent(pptx.name)}`, pptx);
        setDecks((d) => ({ ...d, [file]: { file: pptx, read: r } }));
        from = { slides: bareSlides(r), joined: buildsOf(r), decks: { [BARE]: { name: pptx.name, file } } };
      }
      setSaid(null);
      await sets.start({ ...freshSet(pptx?.name ?? (media.length === 1 ? media[0].name : `${media.length} pictures and clips`), []), bare: true, ...from });
      if (media.length) await addFiles(media);
    });
  // From the Mac's own window, which says which folder it's in.
  const pickScript = () =>
    void work("Choose the script in the window that opens…", async () => {
      type Chosen = { name: string; lines?: ScriptLine[]; text?: string; folder: string; files: ScriptFile[] };
      const { script } = await api<{ script: Chosen | null }>("/api/script/choose", {});
      if (script) await start(script.name, script.lines ?? scriptLines(script.text ?? ""), { folder: script.folder, files: script.files });
    });
  const withFolder = (r: { folder: string | null; files?: ScriptFile[] }) => {
    if (r.folder) sets.change((s) => ({ ...s, folder: r.folder!, files: lookedAgain(r.files ?? [], s.files) }));
  };
  const pickFolder = () => void work("Choose the folder in the window that opens…", async () => withFolder(await api("/api/script/choose-folder", { current: saved?.folder })));
  const lookAgain = () => void work("Looking in the folder…", async () => withFolder(await api("/api/script/files", { folder: saved?.folder })));
  const addFiles = async (files: File[]) => {
    const added: ScriptFile[] = [];
    for (const f of files) {
      setBusy(`Adding ${f.name}…`);
      if (isImage(f)) added.push({ name: droppedName(f.name), kind: "picture", path: null, url: (await upload(f)).url });
      else {
        const c = await takeClip(f);
        added.push({ name: droppedName(f.name), kind: c.still ? "video" : "sound", path: null, sound: c.sound, still: c.still, moves: c.moves });
      }
    }
    sets.change((s) => ({ ...s, files: [...(s.files ?? []).filter((f) => !added.some((a) => a.name === f.name)), ...added] }));
  };
  const chooseScript = (file: File, others: File[] = []) =>
    void work(`Reading ${file.name}…`, async () => {
      if (/\.docx$/i.test(file.name)) await start(file.name, (await api<{ lines: ScriptLine[] }>("/api/script", undefined, file)).lines);
      else if (/\.(txt|md)$/i.test(file.name)) await start(file.name, scriptLines(await file.text()));
      else throw new Error("Use a Word document (.docx) or a text file, or paste the words in.");
      if (others.length) await addFiles(others);
    });
  const drop = (e: React.DragEvent) => {
    const all = [...e.dataTransfer.files];
    const media = all.filter((f) => isImage(f) || isClip(f.name));
    const rest = all.filter((f) => !media.includes(f));
    if (media.length && !rest.some((f) => /\.(docx|txt|md)$/i.test(f.name))) {
      if (!saved) return startBare(all);
      void work("Adding them…", () => addFiles(media));
    }
    for (const f of rest) {
      if (READS.test(f.name)) {
        if (saved) chooseDeck(f);
        else if (rest.length === 1) return startBare(all);
        else setError("Add the script first, then its deck.");
      } else return chooseScript(f, media);
    }
  };

  /* Each cue with its time and what it could be. */
  const map = lined.videos[k];
  const places = useMemo(
    () => (bare && said ? placesOf((video?.cues ?? []).filter((c) => !saved?.off[c.id]), deck?.read ?? null, said.words, said.timeline?.id ?? "", saved?.put) : null),
    [bare, said, video, deck, saved?.put, saved?.off],
  );
  const handPlace = (cue: Cue) => {
    const put = saved?.put?.[cue.id];
    const at = put && said ? putNow(put, said.timeline?.id ?? "", said.words) : null;
    return { at, how: at === null ? ("none" as const) : ("hand" as const), side: "after" as const };
  };
  const placeOf = (cue: Cue, side?: Side, own: string[] = [], lines: string[] = []): { at: number | null; how: BarePlace["how"] | "script"; side: Side } | null =>
    !bare && (cue.added || saved?.put?.[cue.id]) ? (said ? handPlace(cue) : null) : bare ? (places?.has(cue.id) ? { ...places.get(cue.id)!, side: "after" } : null) : said && map ? placeCue(cue, map.map, lined.spoken, said.words, own, side, lines) : null;
  const off = (video?.cues ?? []).filter((c) => saved?.off[c.id]);
  const ids = new Set(video?.cues.map((c) => c.id));
  const listed = (video?.cues ?? []).filter((c) => !saved?.off[c.id]);
  // One joined to a cue that's gone from the script (or the list) is by itself.
  const headOf = (c: Cue) => { const h = saved?.joined[c.id]; return h && ids.has(h) && !saved?.off[h] ? h : null; };
  // The files each cue means. A slide the deck has is the deck's.
  const files = saved?.files ?? [];
  const inDeck = (c: Cue) => c.kind === "slide" && !!deck?.read.slides.some((s) => s.n === c.slide);
  const foundFor = (c: Cue): Found => (!files.length || inDeck(c) || (c.kind === "slide" && mine && !deck) ? NO_FILE : filesFor(c, files, saved?.chosen?.[c.id]));
  const finds = new Map((video?.cues ?? []).map((c) => [c.id, foundFor(c)]));
  const isPicture = (c: Cue) => (c.kind === "picture" || c.kind === "slide") && !inDeck(c);
  /** What cues made one graphic can be: all from files, or all slides of the deck. */
  const togetherOptions = (cues: Cue[]) =>
    cues.every((c) => finds.get(c.id)?.files.length) ? fileOptions(cues.flatMap((c, i) => picsOf(c, finds.get(c.id)!.files, i)), true) : cues.every((c) => c.slide) ? joinedOptions(cues.map((c) => c.slide!), deck?.read ?? null) : [];
  const canJoin = (a: Cue, b: Cue) => (inDeck(a) && inDeck(b)) || (isPicture(a) && isPicture(b) && !!finds.get(a.id)?.files.length && !!finds.get(b.id)?.files.length);
  const ownOptions = (cue: Cue) => {
    const near = [video!.cues.filter((c) => c.slide && c.pos <= cue.pos && c !== cue).at(-1), video!.cues.find((c) => c.slide && c.pos > cue.pos)].flatMap((c) => c?.slide ?? []);
    const pictures = [video!.cues.filter((c) => isPicture(c) && c.pos <= cue.pos && c !== cue).at(-1), video!.cues.find((c) => isPicture(c) && c.pos > cue.pos)].flatMap((c) => (c ? finds.get(c.id)!.files : []));
    return optionsFor(cue, deck?.read ?? null, near, { found: finds.get(cue.id) ?? NO_FILE, files, near: pictures });
  };
  // The ones this video asks for are copied in, one at a time.
  const wanted = [...finds.values()].flatMap((f) => f.files).find((f) => !f.url && !f.sound && !f.problem && f.path !== null);
  const taking = useRef(new Set<string>());
  useEffect(() => {
    if (!wanted || !saved?.id || !saved.folder) return;
    const { name, kind } = wanted;
    const [id, folder] = [saved.id, saved.folder];
    const key = `${id}/${name}`;
    if (taking.current.has(key)) return;
    taking.current.add(key);
    void (async () => {
      let got: Partial<ScriptFile>;
      try {
        got = await api<{ url?: string; sound?: ClipSound }>("/api/script/take", { folder, name });
        if (kind === "video") {
          await sets.save();
          const still = await stillOf(`/api/sets/${id}/file?name=${encodeURIComponent(name)}`).catch(() => null);
          if (still) got = { ...got, still: still.url, moves: still.moves };
        }
      } catch (e) {
        got = { problem: (e as Error).message };
      }
      taking.current.delete(key);
      sets.change((s) => (s.id === id ? { ...s, files: s.files?.map((f) => (f.name === name ? { ...f, ...got } : f)) } : s));
    })();
  }, [wanted?.name, saved?.id, saved?.folder]);

  const every = listed.filter((c) => !headOf(c)).map((cue) => {
    const others = listed.filter((c) => headOf(c) === cue.id);
    const own = cue.kind === "words" && cue.words ? [cue.words] : (cue.terms ?? []).map((t) => t.name);
    const slide = cue.kind === "slide" ? deck?.read.slides.find((s) => s.n === cue.slide) : undefined;
    const lines = slide?.boxes.flatMap((b) => b.paras.map((q) => q.text)) ?? [];
    const at = (side?: Side) => placeOf(cue, side, own, lines);
    const [after, before] = [at("after"), at("before")];
    const found = finds.get(cue.id) ?? NO_FILE;
    const options = others.length ? togetherOptions([cue, ...others]) : ownOptions(cue);
    const fromFiles = !!options.length && options.every((o) => o.kind === "files");
    const made = saved?.graphics[cue.id];
    const key = saved?.picks[cue.id] ?? made?.key ?? "";
    const known = options.some((o) => o.key === key) || (!!saved && !!savedAs(saved, cue.id, key));
    return {
      cue,
      found,
      with: others,
      each: others.length && said && map ? [cue, ...others].flatMap((c, i) => { const t = placeOf(c, saved?.sides[c.id])?.at; return t == null ? [] : [{ slide: fromFiles ? i : c.slide!, at: t }]; }) : undefined,
      made,
      key: known ? key : (options[0]?.key ?? made?.key ?? ""),
      place: at(saved?.sides[cue.id]),
      either: after?.at != null && before?.at != null && after.at - before.at > 0.5,
      options,
    };
  });
  // The ones added go in by time, before the first that's later. With no time, they stay at the end.
  const rows = every.filter((r) => !r.cue.added);
  for (const r of every.filter((x) => x.cue.added).sort((a, b) => (a.place?.at ?? Infinity) - (b.place?.at ?? Infinity) || 0)) {
    const next = r.place?.at == null ? -1 : rows.findIndex((x) => (x.place?.at ?? -1) > r.place!.at!);
    rows.splice(next < 0 ? rows.length : next, 0, r);
  }
  const playhead = said ? said.origin / said.fps : null;
  const timed = rows.filter((r) => r.place?.at != null);
  // The one that belongs at the playhead: the nearest, within half a minute.
  const here = playhead === null ? undefined : timed.filter((r) => r.key && r.key !== NOTHING).sort((a, b) => Math.abs(a.place!.at! - playhead) - Math.abs(b.place!.at! - playhead))[0];
  const atPlayhead = here && Math.abs(here.place!.at! - playhead!) < 30 ? here.cue.id : null;
  // Marked: the one last clicked, or until then the one at the playhead.
  const hereId = picked && rows.some((r) => r.cue.id === picked) ? picked : atPlayhead;
  const hereRow = useRef<HTMLDivElement>(null);
  useEffect(() => void hereRow.current?.scrollIntoView({ block: "nearest" }), [hereId, video?.id]);

  // Chosen here, or until then as the graphic on screen has it.
  const look: Props = { colour: screenLook.colour, backgroundStyle: screenLook.backgroundStyle, showWatermark: screenLook.showWatermark, ...saved?.look };
  const whenOf = (r: (typeof rows)[number]): When | null => {
    const at = r.place?.at;
    if (!said?.timeline || at == null) return null;
    const next = timed.filter((y) => y.cue.kind !== "note" && y.key !== NOTHING && y.place!.at! > at + 1).map((y) => y.place!.at!);
    // A request goes with a paragraph: on the side it's been put, if that's been changed.
    const p = r.cue.about;
    const end = p && p.side === r.place!.side && map ? saidBy(p.from, p.to, map.map, lined.spoken) : null;
    const till = r.cue.added && r.cue.lasts ? at + r.cue.lasts : null;
    const passage = till ? { text: said.words.filter((w) => w.at >= at - 0.05 && w.at < till).map((w) => w.text).join(" "), end: till } : p && end !== null && end > at ? { text: p.text, end } : null;
    return { timeline: said.timeline.id, fps: said.fps, at, until: next.length ? Math.min(...next) : null, words: said.words, ...(r.each ? { each: r.each } : {}), ...(passage ? { passage } : {}), ...(r.place!.how === "hand" && saved?.put?.[r.cue.id]?.exact ? { exact: true } : {}) };
  };
  /* With no script, one the words can't place is put there by the editor. */
  const [finding, setFinding] = useState<string | null>(null);
  const putHere = (r: (typeof rows)[number], at: number, from: Said, exact = false) => {
    if (!from.timeline) return;
    const { id } = from.timeline;
    sets.change((s) => ({ ...s, put: { ...s.put, [r.cue.id]: putAt(at, id, from.words, exact) } }));
    setFinding(null);
    // One that's been made goes with it.
    if (r.made) {
      const next = timed.filter((y) => y !== r && y.key !== NOTHING && y.place!.at! > at + 1).map((y) => y.place!.at!);
      onMove({ [r.cue.id]: { timeline: id, fps: from.fps, at, until: next.length ? Math.min(...next) : null, words: from.words, ...(exact ? { exact, put: true } : {}) } });
    }
  };
  /** Where the playhead is now, with what's said on the timeline it's on. */
  const findPlayhead = async () => {
    const now = await api<{ timeline: { id: string } | null; fps: number; playhead: number }>("/api/resolve/markers");
    let from = said;
    if (!from?.timeline || now.timeline?.id !== from.timeline.id) setSaid((from = await read()));
    return { at: now.playhead / now.fps, from };
  };
  const putAtPlayhead = (r: (typeof rows)[number]) =>
    void work("Finding the playhead…", async () => {
      const { at, from } = await findPlayhead();
      putHere(r, at, from, true);
    });
  const unput = (r: (typeof rows)[number]) => sets.change((s) => ({ ...s, put: Object.fromEntries(Object.entries(s.put ?? {}).filter(([c]) => c !== r.cue.id)) }));
  /* Graphics suggested by a chatbot, from notes. */
  const [asking, setAsking] = useState(false);
  const startNotes = (ask: boolean) =>
    void work("Starting a list…", async () => {
      const now = resolveEnabled ? await api<{ timeline?: { name: string } }>("/api/resolve").catch(() => null) : null;
      setSaid(null);
      await sets.start({ ...freshSet(now?.timeline?.name ?? (ask ? "Graphics from notes" : "Graphics"), []), bare: true });
      setAsking(ask);
    });
  /* One nobody wrote down. It's on the list even if Resolve can't say where the playhead is. */
  const addOwn = (kind: RowKind, text: string) => {
    if (!video) return;
    const cue = ownRow(kind, text);
    const { id } = video;
    void work("Adding it…", async () => {
      const got = resolveEnabled ? await findPlayhead().catch(() => null) : null;
      const line = got?.from.timeline;
      sets.change((s) => ({
        ...s,
        added: { ...s.added, [id]: [...(s.added?.[id] ?? []), cue] },
        ...(line ? { put: { ...s.put, [cue.id]: putAt(got!.at, line.id, got!.from.words, true) } } : {}),
      }));
      setPlacedOnly(false);
      setPicked(cue.id);
      setNote(resolveEnabled && !line ? "Added, with no place: Resolve didn't say where the playhead is." : "");
    });
  };
  const addSuggested = (picked: Suggested[]) => {
    if (!video) return;
    const cues = picked.flatMap((s) => s.cue ?? []);
    const put = Object.fromEntries(picked.flatMap((s) => (s.at === null || !said?.timeline ? [] : [[s.puts ?? s.cue!.id, putAt(s.at, said.timeline.id, said.words)]])));
    sets.change((s) => ({ ...s, put: { ...s.put, ...put }, ...(cues.length ? { added: { ...s.added, [video.id]: [...(s.added?.[video.id] ?? []), ...cues] } } : {}) }));
    setNote(`${picked.length} added to the list.`);
  };
  const toAsk = useMemo(
    () => asking && saved && video
      ? {
          name: bare ? saved.name.replace(/\.[a-z]\w{1,4}$/i, "") : video.name,
          words: said?.words ?? [],
          script: video.spoken.join(" "),
          deck: deck?.read ?? null,
          files: files.filter((f) => !f.problem),
          listed: every.map((r) => ({ cue: r.cue, at: r.place?.at ?? null })),
        }
      : null,
    [asking, saved?.lines, saved?.added, saved?.put, said, deck, video],
  );
  const [placedOnly, setPlacedOnly] = useState(false);
  const unplaced = bare && said ? rows.filter((r) => r.place?.at == null).length : 0;
  const likely = rows.filter((r) => r.place?.how === "likely").length;

  const open = (r: (typeof rows)[number], afresh = false) => {
    if (!r.key || r.key === NOTHING || !saved) return;
    const when = whenOf(r);
    const o = r.options.find((x) => x.key === r.key);
    if (o?.kind === "footage") {
      if (!when) return setError("It has no place on the timeline yet. Read the timeline again once its words are there.");
      return void work("Putting the clip on the timeline…", async () => {
        await sets.save();
        const at = Math.round(when.at * when.fps);
        const done = await api<{ track: number; warning?: string }>("/api/resolve/clip", { set: saved.id, name: o.file.name, timeline: when.timeline, frame: at });
        setNote(`${plainName(o.file.name)} is on the timeline at ${clock(when.at)}, on V${done.track}.${done.warning ? ` ${done.warning}` : ""}`);
      });
    }
    if (when) void api("/api/resolve/playhead", { timeline: when.timeline, frame: Math.round(startOf(when.at, when.exact) * when.fps) }).catch(() => {});
    onOpen(r.key, { cue: r.cue.id, raw: r.cue.raw, options: r.options, deck: deck?.file ?? null, when, look }, afresh);
  };

  // One the app wasn't sure of, or couldn't place, that's been timed or exported since: it's where the editor has it.
  const checked = rows.flatMap((r) => {
    if (!bare || !said?.timeline || !r.made || (r.place?.at != null && r.place.how !== "likely")) return [];
    const at = checkedAt(r.made, r.place?.at ?? null, said.timeline.id, said.fps);
    return at === null ? [] : [{ cue: r.cue.id, at, exact: !!markOf(r.made.props)?.exact }];
  });
  useEffect(() => {
    if (!checked.length || !said?.timeline) return;
    const { timeline, fps, words } = said;
    sets.change((s) => ({ ...s, put: { ...s.put, ...Object.fromEntries(checked.map((c) => [c.cue, putAt(c.at, timeline.id, words, c.exact)])) } }));
    onSettle(Object.fromEntries(checked.map((c) => [c.cue, { timeline: timeline.id, fps, at: c.at, until: null, words, ...(c.exact ? { exact: true } : {}), checked: true }])));
  });
  useEffect(() => {
    const whens = Object.fromEntries(rows.flatMap((r) => {
      if (checked.some((c) => c.cue === r.cue.id)) return [];
      const when = r.made && markOf(r.made.props)?.at === null ? whenOf(r) : null;
      return when ? [[r.cue.id, when]] : [];
    }));
    if (Object.keys(whens).length) onSettle(whens);
  });

  /* Where each graphic is up to, and the ones to send. */
  const states = rows.map((r) => {
    // Set to be made another way, it's not what's there now until it's opened.
    const state = r.made && r.made.key !== r.key ? "new" : stateOf(r.made, items, itemsLoaded);
    const when = r.made && (canGo(state) || state === "done" || state === "waiting" || state === "empty") ? whenOf(r) : null;
    const moved = r.made && when ? movedSince(r.made, when) : null;
    return { state, when, moved: state === "done" && moved === "unplaced" ? null : moved };
  });
  const quick = useTooQuicks(rows.flatMap((r) => (r.made && r.made.key === r.key ? [{ id: r.cue.id, type: r.made.type, props: r.made.props }] : [])));
  const goes = rows.filter((r, i) => canGo(states[i].state) && !saved?.leaveOut[r.cue.id]);
  const exporting = states.filter((s) => s.state === "exporting").length;
  // An exported one's clip may have moved with the cut, so only the ones still to go are moved together.
  const moves = Object.fromEntries(rows.flatMap((r, i) => (states[i].moved && goes.includes(r) && states[i].when ? [[r.cue.id, states[i].when!]] : [])));
  /** Moves them, and says which moments of a chatbot's graphic need looking at: their words have gone. */
  const move = (list: Record<string, When>) => {
    const left = rows.flatMap((r) => (r.made && list[r.cue.id] ? keepingUp(r.made, list[r.cue.id])?.left ?? [] : []));
    onMove(list);
    setNote(left.length ? `Check ${left.map((l) => `“${l}”`).join(", ")}: the words ${left.length === 1 ? "it went" : "they went"} with aren't on the timeline any more, so ${left.length === 1 ? "it's" : "they're"} at the same time as before.` : "");
  };
  /* Graphics' own markers on Resolve's timeline, to drag and read back. */
  const [there, setThere] = useState<OnTimeline | null>(null);
  const findMarkers = () => fetchDrafts().then(setThere, () => setThere(null));
  useEffect(() => {
    if (said?.timeline && saved?.id) void findMarkers();
  }, [said, saved?.id]);
  type R = (typeof rows)[number];
  const draftsFor = (r: R, from = there) => (r.made ? from?.drafts.filter((d) => d.id === draftIdOf(r.made!.props)) ?? [] : []);
  const marked = rows.filter((r) => draftsFor(r).length);
  const canMark = (r: R, i: number) => !!r.made && r.made.key === r.key && states[i].state !== "waiting" && states[i].state !== "empty" && states[i].state !== "exporting" && !!said?.timeline && r.made.props.resolveAt?.timeline === said.timeline.id;
  const toMark = rows.filter((r, i) => goes.includes(r) && canMark(r, i));
  const nameOf = (r: R) => shorter(r.made?.name || r.cue.raw.replace(/[[\]]/g, "").trim());
  const putMarkers = (list: R[]) =>
    void work("Putting markers on the timeline…", async () => {
      const { id } = said!.timeline!;
      const all = list.flatMap((r) => draftMarks(r.made!.type, r.made!.props, nameOf(r), r.made!.props.resolveAt.frame / said!.fps, false) ?? []);
      const { failed } = await putDrafts(id, said!.fps, all);
      await findMarkers();
      const bad = list.filter((r) => failed.includes(draftIdOf(r.made!.props)!));
      setNote(bad.length ? `Resolve wouldn't take the markers for ${bad.map((r) => `“${nameOf(r)}”`).join(", ")}.` : "");
    });
  const readMarkers = (list: R[]) =>
    void work("Reading the markers…", async () => {
      const now = await fetchDrafts();
      const timed: Record<string, Props> = {};
      const ids: string[] = [];
      const say: string[] = [];
      for (const r of list) {
        const own = draftsFor(r, now);
        const g = r.made!;
        if (!own.length) {
          say.push(`“${nameOf(r)}”: its markers aren't on ${now.timeline.name}.`);
          continue;
        }
        const got = readDrafts(g.type, g.props, own, now.timeline.id, now.fps, false);
        if (got.state === "changed") say.push(`“${nameOf(r)}” has changed since its markers went in: put them in again.`);
        else if (got.state === "open") say.push(`“${nameOf(r)}”: open it, and use its markers from Timings from Resolve.`);
        else {
          ids.push(own[0].id);
          if (got.props !== g.props) timed[r.cue.id] = got.props;
          if (toCheck(got)) say.push(`“${nameOf(r)}”: ${toCheck(got)}`);
        }
      }
      if (Object.keys(timed).length) onTimed(timed);
      const n = Object.keys(timed).length;
      setNote([n ? `${n === 1 ? "One graphic" : `${n} graphics`} timed from ${n === 1 ? "its" : "their"} markers.` : ids.length ? "No markers had moved." : "", ...say].filter(Boolean).join(" "));
      if (ids.length) await takeDrafts(now.timeline.id, ids);
      await findMarkers();
    });
  const takeMarkers = (list: R[]) =>
    void work("Taking the markers away…", async () => {
      await takeDrafts(there!.timeline.id, list.map((r) => draftIdOf(r.made!.props)!));
      setNote("");
      await findMarkers();
    });
  const strays = goes.filter((r) => moves[r.cue.id]).length;
  // The review sheet: every one that's been opened, exported or not, unless it's left out.
  const wants = rows.map((r, i) => ({ r, state: states[i].state })).filter(({ r }) => r.key && r.key !== NOTHING && !r.key.startsWith("footage:") && !saved?.leaveOut[r.cue.id]);
  const onSheet = wants.filter(({ r, state }) => r.made && r.made.key === r.key && state !== "empty" && state !== "waiting").map(({ r }) => r);
  const notYet = wants.length - onSheet.length;
  const forSheet = () =>
    onSheet.map((r) => {
      const { type, props, name } = r.made!;
      const at = said?.timeline && props.resolveAt?.timeline === said.timeline.id ? props.resolveAt.frame / said.fps : null;
      const long = said ? durationInFrames({ ...props, fps: said.fps } as never) / said.fps : 0;
      return { type, props, name: nameFor(type, name), times: at === null ? [] : [{ from: at, to: at + long }] };
    });
  const untimed = onSheet.filter((r) => !said?.timeline || r.made!.props.resolveAt?.timeline !== said.timeline.id).length;
  const sheetLeft = [
    notYet ? `${notYet} ${notYet === 1 ? "graphic isn't" : "graphics aren't"} in it: not opened yet, empty, or waiting for code.` : "",
    untimed ? `${untimed === onSheet.length ? "It has no times" : `${untimed} ${untimed === 1 ? "has" : "have"} no time`}, as ${untimed === 1 ? "it isn't" : "they aren't"} placed on ${resolveEnabled ? "the timeline open in Resolve" : "a timeline"}.` : "",
  ].filter(Boolean).join(" ");
  const sendAll = () => {
    setNote("");
    void work("Sending them to the export queue…", async () => setNote(await onExportAll(goes.map((r) => r.cue.id), setBusy)));
  };
  // Slides as one graphic: kept the way the first was made, if that's one of several already.
  const joinUp = (r: (typeof rows)[number], to: (typeof rows)[number]) => {
    if (!saved) return;
    setPicked(to.cue.id);
    const cues = [to.cue, ...to.with, r.cue, ...r.with];
    const how = sameJoined(to.key, togetherOptions(cues));
    change({ joined: { ...saved.joined, ...Object.fromEntries([r.cue, ...r.with].map((c) => [c.id, to.cue.id])) }, picks: how ? { ...saved.picks, [to.cue.id]: how.key } : saved.picks });
  };
  /** Why a cue can't be joined to the one above it, if it can't. */
  const noJoin = (a: Cue, b: Cue) => {
    if (canJoin(a, b)) return null;
    const pictures = (c: Cue) => c.kind === "slide" || c.kind === "picture";
    if (!pictures(a) || !pictures(b)) return "Only slides or pictures next to each other can join";
    if (a.kind === "slide" && b.kind === "slide" && !deck) return "Choose the deck first";
    return isPicture(a) && isPicture(b) ? "Choose their pictures first" : "One is in the deck and the other isn't";
  };
  const joinVideos = () => saved && video && change({ splits: saved.splits.filter((l) => l !== video.line), joins: [...saved.joins, video.line], video: videos[k - 1].id });
  const separate = (r: (typeof rows)[number]) => {
    if (!saved) return;
    const not = (list: Record<string, string>, gone: string[]) => Object.fromEntries(Object.entries(list).filter(([c]) => !gone.includes(c)));
    // Back to what the first was by itself, if it was made.
    const alone = [r.made, ...Object.values(r.made?.others ?? {})].flatMap((v) => v ?? []).find((v) => !v.key.startsWith("joined:"));
    const picks = not(saved.picks, [r.cue.id]);
    change({ joined: not(saved.joined, r.with.map((c) => c.id)), picks: { ...picks, ...(alone ? { [r.cue.id]: alone.key } : { [r.cue.id]: ownOptions(r.cue)[0]?.key ?? "" }) } });
  };
  const begun = !!saved && !!video?.cues.some((c) => [saved.graphics, saved.picks, saved.sides, saved.leaveOut, saved.off, saved.joined, saved.chosen ?? {}].some((x) => c.id in x));
  const restart = () => {
    if (!saved || !video) return;
    if (!window.confirm(`Start “${video.name}” again? ${bare ? "Its graphics are made from the slides and pictures again, without your changes. Where you've put them and anything you've exported stay." : "Its graphics are made from the script again, without your changes. Other videos, the deck and anything you've exported stay."}`)) return;
    const cues = video.cues.map((c) => c.id);
    setUndo({ was: saved, video: video.id, cues });
    setNote("");
    onRestart(cues);
    if (bare && deck) sets.change((s) => ({ ...s, joined: { ...buildsOf(deck.read), ...s.joined } }));
  };
  // Clear all (25 Dec 2026): a clean window for the next script. This one is kept, to go back to from the list.
  const [cleared, setCleared] = useState("");
  const clear = () =>
    void work("Saving this one…", async () => {
      if (!saved?.id || !(await sets.close())) return;
      onCleared(saved.id);
      setCleared(saved.name);
      setSaid(null);
      setPasting("");
      setNote("");
      setUndo(null);
      setPicked(null);
      setFinding(null);
      setAsking(false);
      setPlacedOnly(false);
      setThere(null);
    });
  const goTo = (t: number) => said?.timeline && void api("/api/resolve/playhead", { timeline: said.timeline.id, frame: Math.round(t * said.fps) }).catch((e) => setError((e as Error).message));

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body script-window takes-drops" onClick={(e) => e.stopPropagation()} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
        <input ref={deckPicker} type="file" accept=".pptx,.pdf" hidden onChange={(e) => (e.target.files?.[0] && chooseDeck(e.target.files[0]), (e.target.value = ""))} />
        <input ref={barePicker} type="file" multiple accept={saved ? "image/*,audio/*,video/*" : ".pptx,.pdf,image/*,audio/*,video/*"} hidden onChange={(e) => { const all = [...(e.target.files ?? [])]; e.target.value = ""; if (all.length) saved ? void work("Adding them…", () => addFiles(all.filter((f) => isImage(f) || isClip(f.name)))) : startBare(all); }} />
        <div className="script-bar">
          <h3>{bare ? (mine || files.length ? "Graphics from slides and pictures" : "Graphics for a video") : "Graphics from a script"}</h3>
          {saved && <span className="hint">{saved.name}</span>}
          <span className="spacer" />
          {saved && <button disabled={!!busy} title="Clears this window, ready for another video. This one is kept under Ones you've worked on, to go back to." onClick={clear}>Clear all</button>}
          <button onClick={onClose}>Close</button>
        </div>
        {(error || sets.error) && <p className="hint warn" role="alert">{error || sets.error}</p>}
        {busy && <p className="hint" role="status">{busy}</p>}
        {!saved ? (
          <>
            {cleared && <p className="hint" role="status">Cleared. “{cleared}” and its graphics are kept under <b>Ones you've worked on</b>.</p>}
            <p className="hint">
              The app finds what a script asks to have on screen, such as <b>[Slide 1]</b> or <b>[Display: “a quotation”]</b>, and lists the graphics each video needs.
              Drop the Word document here, choose it, or paste the words.
            </p>
            <div className="script-bar">
              <button disabled={!!busy} onClick={pickScript}>Choose a script…</button>
              <span className="hint">Pictures and clips in the same folder are found too</span>
            </div>
            <textarea aria-label="The script's words" placeholder="Or paste the script here" value={pasting} onChange={(e) => setPasting(e.target.value)} />
            <div className="script-bar">
              <button disabled={!pasting.trim()} onClick={() => start(`Pasted: ${pasting.trim().replace(/\s+/g, " ").slice(0, 50)}`, scriptLines(pasting))}>Read it</button>
            </div>
            <div className="script-bar script-bare">
              <h4>No script?</h4>
              <button disabled={!!busy} onClick={() => barePicker.current?.click()}>Choose a deck or pictures…</button>
              <button disabled={!!busy} title="An email or notes, and what's said, turned into a list by your own chatbot" onClick={() => startNotes(true)}>Only have notes?</button>
              <button disabled={!!busy} title="An empty list, to add your own graphics to" onClick={() => startNotes(false)}>Start an empty list</button>
              <span className="hint">Or drop them here. {resolveEnabled ? "Slides are placed where their words are said, and you place the rest" : "Each slide and picture is listed, to open"}</span>
            </div>
            {earlier.length > 0 && (
              <div className="script-sets">
                <h4>Ones you've worked on</h4>
                {earlier.map((e) => (
                  <div key={e.id} className="script-set">
                    <span className="raw">{e.name}</span>
                    <span className="hint">{[e.graphics ? `${e.graphics} graphic${e.graphics === 1 ? "" : "s"}` : "No graphics yet", day(e.updatedAt)].filter(Boolean).join(" · ")}</span>
                    <button disabled={!!busy} onClick={() => void work("Opening it…", () => sets.open(e.id))}>Open</button>
                    <button
                      disabled={!!busy}
                      onClick={() => {
                        if (!window.confirm(`Remove “${e.name}” and its graphics from this list? Exported files stay.`)) return;
                        setCleared("");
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
            <div className="script-bar script-video">
              {bare ? (
                <span className="bare-count">{[`${saved.slides?.length ?? 0} slide${saved.slides?.length === 1 ? "" : "s"}`, files.length ? `${files.length} picture${files.length === 1 ? "" : "s"} or clip${files.length === 1 ? "" : "s"}` : ""].filter((t) => t && !t.startsWith("0 ")).join(" · ")}</span>
              ) : (
                <select aria-label="Video" value={video.id} onChange={(e) => change({ video: e.target.value })}>
                  {videos.map((v) => (
                    <option key={v.id} value={v.id}>{`${v.name} (${v.cues.length} cue${v.cues.length === 1 ? "" : "s"})`}</option>
                  ))}
                </select>
              )}
              {mine ? (
                <PopMenu label="Deck ✓" title={mine.name} disabled={!!busy}>
                  {(close) => (
                    <>
                      <p className="hint">{mine.name}</p>
                      <button onClick={() => (close(), deckPicker.current?.click())}>Change deck…</button>
                    </>
                  )}
                </PopMenu>
              ) : (
                <button className={slidesIn(video).length ? "wanted" : ""} disabled={!!busy} title={slidesIn(video).length ? "Its slides need the .pptx or PDF" : "The .pptx or PDF its slides are in"} onClick={() => deckPicker.current?.click()}>{bare ? "Add a deck…" : "Choose its deck…"}</button>
              )}
              {bare ? (
                <button disabled={!!busy} onClick={() => barePicker.current?.click()}>Add pictures…</button>
              ) : saved.folder ? (
                <PopMenu label={files.length ? `Files (${files.length})` : "Files"} title={filesNote(files, saved.folder)} disabled={!!busy}>
                  {(close) => (
                    <>
                      <p className="hint" title={saved.folder}>{filesNote(files, saved.folder)}</p>
                      <button title="If you've added or changed files in it" onClick={() => (close(), lookAgain())}>Look again</button>
                      <button onClick={() => (close(), pickFolder())}>Change folder…</button>
                    </>
                  )}
                </PopMenu>
              ) : (
                <button disabled={!!busy} title={`${filesNote(files)}${files.length ? ". Choose a folder to add more" : ""}`} onClick={pickFolder}>{files.length ? `Files (${files.length})…` : "Choose pictures…"}</button>
              )}
              <PopMenu label={<><i className="look-dot" style={{ background: brand.colours.find((c) => c.id === look.colour)?.hex }} />Background</>} disabled={!!busy}>
                <div className="script-bar"><BackgroundPicker brand={brand} look={look} onChange={(patch) => onLook(look, { ...look, ...patch })} /></div>
                <p className="hint">For every graphic here, unless you've given one its own</p>
              </PopMenu>
              <AddRow disabled={!!busy} atPlayhead={resolveEnabled} onAdd={addOwn} />
              <button disabled={!!busy} title="Graphics from an email or notes, and what's said: copied to your own chatbot, and its answer pasted back" onClick={() => setAsking(true)}>Suggest…</button>
              {undo?.video === video.id && <button onClick={() => (onUndoRestart(undo.was, undo.cues), setUndo(null))}>Undo starting again</button>}
              <button disabled={!!busy || !begun} title={bare ? "Every graphic from its slide or picture again, without your changes" : "Every graphic in this video from the script again, without your changes"} onClick={restart}>Start again…</button>
            </div>
            {resolveEnabled && (
              <div className="script-bar">
                {said && (
                  <span className="hint">
                    {bare
                      ? said.words.length
                        ? `${said.timeline?.name ?? "The timeline"}: ${timed.length - likely} of ${rows.length} placed${likely ? `, ${likely} more probably` : ""}.${unplaced ? " Put the rest where they go, or leave them." : ""}`
                        : `Nothing said on ${said.timeline?.name ?? "the timeline"} has been transcribed yet. You can still put each one at the playhead.`
                      : map && map.script >= 0.05
                      ? `${rows.length && timed.length === rows.length ? "✓ " : ""}${said.timeline?.name ?? "The timeline"}: ${Math.round(map.script * 100)}% of this script is on it.${rows.length ? ` ${timed.length} of ${rows.length} have a time.` : ""}`
                      : `${said.timeline?.name ?? "The timeline"} doesn't have this script's words on it yet, so there are no times.`}
                  </span>
                )}
                <span className="spacer" />
                {unplaced > 0 && <label className="check"><input type="checkbox" checked={placedOnly} onChange={(e) => setPlacedOnly(e.target.checked)} />Hide the {unplaced} not placed</label>}
                {toMark.length > 1 && !marked.length && <button disabled={!!busy} title="Each one's start, what comes in and its end, as markers to drag there and read back" onClick={() => putMarkers(toMark)}>Put their markers in Resolve</button>}
                <button disabled={!!busy} onClick={() => void readTimeline()}>Read the timeline again</button>
              </div>
            )}
            {marked.length > 0 && there && (
              <div className="script-bar own-markers">
                <span className="hint">Markers for {marked.length === 1 ? "one graphic" : `${marked.length} graphics`} are on {there.timeline.name}. Drag them in Resolve, then use them here.</span>
                <span className="spacer" />
                <button className="primary" disabled={!!busy} onClick={() => readMarkers(marked)}>Use where they are now</button>
                <button disabled={!!busy} onClick={() => takeMarkers(marked)}>Take them away</button>
              </div>
            )}
            <Transcribing said={said} any={!!said?.words.length} read={read} show={show} />
            <div className="script-cues">
              {!rows.length && bare && <p className="hint" style={{ padding: 12 }}>Nothing here yet: add a deck or pictures, use <b>Suggest…</b> with your notes, or <b>Add a graphic…</b> of your own.</p>}
              {!rows.length && !bare && <p className="hint" style={{ padding: 12 }}>This script doesn't say where graphics go, so there's nothing to list yet. (It would with cues in square brackets, or lines such as Slide 1.) Use <b>Suggest…</b> to have your own chatbot find some in what's said, or <b>Add a graphic…</b> of your own.</p>}
              {rows.map((r, i) => {
                if (bare && placedOnly && said && r.place?.at == null && r.cue.id !== finding) return null;
                const takes = !r.with.length && takesFile(r.cue, r.found, files, inDeck(r.cue));
                const file = <FileMenu cue={r.cue} found={r.found} files={files} chosen={saved.chosen?.[r.cue.id]} onChoose={(names) => change({ chosen: names ? { ...saved.chosen, [r.cue.id]: names } : Object.fromEntries(Object.entries(saved.chosen ?? {}).filter(([c]) => c !== r.cue.id)) })} />;
                const problem = takes && r.found.files.find((f) => f.problem)?.problem;
                // What's done now and then. What a cue needs seeing to stays in view, on its row.
                const canPut = (bare || !!r.cue.added) && resolveEnabled;
                const thumb = bare ? (r.cue.slide ? mine && thumbs[mine.file]?.[r.cue.slide] : r.found.files.map((f) => f.url ?? f.still).find(Boolean)) : null;
                // One added in between doesn't keep two slides apart.
                const above = rows.slice(0, i).filter((x) => !x.cue.added).at(-1);
                const more: MenuAction[] = [
                  ...(canPut && r.place?.at != null ? [{ label: "Put it at the playhead", about: "Where the playhead is in Resolve now", disabled: !!busy, run: () => putAtPlayhead(r) }] : []),
                  ...(canPut && r.place?.at != null && said?.words.length ? [{ label: "Find it in what's said…", about: "Click the word it comes in on", run: () => setFinding(r.cue.id) }] : []),
                  ...(resolveEnabled && !r.cue.added && saved.put?.[r.cue.id] ? [{ label: "Forget where you put it", about: "Placed by what's said again, if it can be", run: () => unput(r) }] : []),
                  ...(r.either && r.place && !r.cue.spent
                    ? [{
                        label: `Time it from the words ${r.place.side === "after" ? "before" : "after"} it`,
                        about: `Now the words ${r.place.side} it${r.place.how === "own" ? ", where it's read out" : ""}`,
                        run: () => change({ sides: { ...saved.sides, [r.cue.id]: r.place!.side === "after" ? "before" : "after" } }),
                      }]
                    : []),
                  ...(r.cue.added
                    ? []
                    : above
                    ? [{ label: "Join with the one above", about: noJoin(above.cue, r.cue) ?? "Makes the two one graphic", disabled: !!noJoin(above.cue, r.cue), run: () => joinUp(r, above) }]
                    : k > 0
                      ? [{ label: "Join to the video before", about: `These cues are part of “${videos[k - 1].name.slice(0, 40)}”`, run: () => void joinVideos() }]
                      : []),
                  ...(draftsFor(r).length
                    ? [
                        { label: "Use its markers", about: "Timed from where they are in Resolve now", disabled: !!busy, run: () => readMarkers([r]) },
                        { label: "Take its markers away", about: "Its timing stays as it is here", disabled: !!busy, run: () => takeMarkers([r]) },
                      ]
                    : resolveEnabled && canMark(r, i)
                      ? [{ label: "Put its markers in Resolve", about: "To drag there, then read back", disabled: !!busy, run: () => putMarkers([r]) }]
                      : []),
                  ...(r.with.length ? [{ label: "Separate them", about: "Each a graphic of its own again", run: () => separate(r) }] : []),
                  ...(r.made && r.key !== NOTHING && r.options.some((o) => o.key === r.key)
                    ? [{ label: "Start again…", about: r.cue.added ? "As it was when it was added, without your changes" : bare ? "From its slide or picture, without your changes" : "From the script, without your changes", disabled: !!busy, run: () => void (window.confirm(`Make this one ${r.cue.added ? "as it was when it was added" : `from ${bare ? "its slide or picture" : "the script"}`} again? Your changes to it go.`) && open(r, true)) }]
                    : []),
                  ...(above && !bare && !r.cue.added ? [{ label: "New video from here", about: "This cue and the ones after it", run: () => change({ splits: [...saved.splits, r.cue.line], joins: saved.joins.filter((l) => l !== r.cue.line), video: `v${r.cue.line}` }) }] : []),
                  { label: "Leave out", about: "You can put it back from the bottom", run: () => change({ off: { ...saved.off, [r.cue.id]: true } }) },
                ];
                return (
                <React.Fragment key={r.cue.id}>
                <div aria-current={r.cue.id === hereId || undefined} title={r.cue.id === atPlayhead ? "At the playhead" : undefined} onClickCapture={(e) => {
                  // Drawing the row again part-way through a click on a tick box puts the tick back, so that one picks the row itself.
                  if (!(e.target instanceof HTMLInputElement && e.target.type === "checkbox")) setPicked(r.cue.id);
                }} ref={r.cue.id === hereId ? hereRow : undefined} className={`script-cue${bare ? " bare" : ""}${r.cue.id === hereId ? " here" : ""}`}>
                  <div className="tick">
                    {r.made && canGo(states[i].state) && (
                      <input
                        type="checkbox"
                        aria-label="Goes with Export all ready"
                        title="Goes with Export all ready"
                        checked={!saved.leaveOut[r.cue.id]}
                        onChange={(e) => {
                          setPicked(r.cue.id);
                          change({ leaveOut: { ...saved.leaveOut, [r.cue.id]: !e.target.checked } });
                        }}
                      />
                    )}
                  </div>
                  <div className="when">
                    {r.place?.at != null ? <button className={`link${r.place.how === "likely" ? " likely" : ""}`} title="Move Resolve's playhead there" onClick={() => goTo(r.place!.at!)}>{r.place.how === "likely" ? "Probably " : ""}{clock(r.place.at)}</button> : <span className="hint">{!said ? "–" : bare ? "Not placed" : "Not yet"}</span>}
                  </div>
                  <div className="said-cue">
                    <div>
                      {[r.cue, ...r.with].map((c) => <p key={c.id} className="raw" title={c.raw}>{c.raw.replace(/^\[([\s\S]*)\]$/, "$1")}</p>)}
                      <div className="hint notes">
                        {r.made && <SetNote state={states[i].state} item={exportOf(r.made, items)} />}
                        {r.made && states[i].when && spanOf(r.made, states[i].when!) && <span title="When it's on screen">{spanOf(r.made, states[i].when!)}</span>}
                        {quick[r.cue.id] && <span className="warn" title={quickWords(quick[r.cue.id])}>{quickNote(quick[r.cue.id])}</span>}
                        {r.cue.id === onScreen && <span>In the editor</span>}
                        {draftsFor(r).length > 0 && <span>Its markers are in Resolve</span>}
                        {canPut && said && r.place?.how === "likely" && <button className="small" title="Keeps it there, with the words it's at" onClick={() => putHere(r, r.place!.at!, said)}>That's right</button>}
                        {canPut && said && r.place?.at == null && (
                          <>
                            <button className="small" disabled={!!busy} title="Where the playhead is in Resolve now" onClick={() => putAtPlayhead(r)}>Put it at the playhead</button>
                            {said.words.length > 0 && <button className="small" onClick={() => setFinding(finding === r.cue.id ? null : r.cue.id)}>Find it in what's said…</button>}
                          </>
                        )}
                        {r.cue.check && !r.made && <span className="warn">{r.cue.check}</span>}
                        {r.cue.why && !r.made && <span title={r.cue.why}>{r.cue.why}</span>}
                        {r.made && r.made.key !== r.key && r.key !== NOTHING && <span>Open it to make it this way</span>}
                        {r.cue.kind === "clip" && r.key !== NOTHING && <ClipNote cue={r.cue} file={r.found.files[0]} at={r.place?.at ?? null} made={r.made && r.made.key === r.key ? r.made : undefined} words={said?.words ?? []} />}
                        {problem ? <span className="warn">{problem}</span> : r.found.files.some((f) => !f.url && !f.sound) && takes && <span>Reading its file…</span>}
                        {r.made && !r.made.sent && (Object.values(r.made.others ?? {}).some((v) => v.sent) || Object.keys(saved.ids?.[r.cue.id] ?? {}).some((t) => t !== r.made!.type)) && <span>It was exported another way before: that clip stays until you delete it</span>}
                        {states[i].moved && (
                          <>
                            <span className="warn">{states[i].state === "done" ? "Its words have moved since: check its clip has too" : states[i].moved === "moved" ? "Its words have moved" : "Its words are on the timeline now"}</span>
                            <button className="small" title={states[i].moved === "moved" ? "Moves where it goes on the timeline to match. Its own timings stay, but a chatbot's graphic has its moments moved with their words." : "Sets where it goes, and times its lines to what's said"} onClick={() => move({ [r.cue.id]: states[i].when! })}>
                              {states[i].state === "done" ? "Export it again there" : states[i].moved === "moved" ? "Move it with them" : "Put it there"}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {takes && r.found.files.length > 0 && file}
                    {thumb && <span className="script-thumb"><img src={thumb} alt="" /></span>}
                  </div>
                  <div className="what">
                    {r.key ? (
                      <select aria-label="Graphic" value={r.key} onChange={(e) => change({ picks: { ...saved.picks, [r.cue.id]: e.target.value } })}>
                        {r.options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                        {r.made && [r.made, ...Object.values(r.made.others ?? {})].filter((v) => !r.options.some((o) => o.key === v.key)).map((v) => (
                          <option key={v.key} value={v.key}>{GRAPHICS[v.type].label} (as you made it)</option>
                        ))}
                      </select>
                    ) : !takes || r.found.files.length ? (
                      <span className="hint">{r.cue.spent ? "Goes with the one after it" : NOTE[r.cue.kind] ?? (r.cue.kind === "slide" ? (deck ? `The deck has no slide ${r.cue.slide}` : "Choose the deck first") : "Its words weren't found: add it by hand")}</span>
                    ) : null}
                    {takes && !r.found.files.length && file}
                  </div>
                  <div>{r.key && r.key !== NOTHING && (r.key.startsWith("footage:") ? resolveEnabled && <button disabled={!!busy || !r.place?.at} title="Puts the video itself on the timeline there, on free tracks" onClick={() => open(r)}>Add</button> : <button disabled={!!busy} className={r.cue.id === hereId ? "on" : ""} onClick={() => open(r)}>Open</button>)}</div>
                  <PopMenu label="⋯" name={`More for ${r.cue.raw.slice(0, 60)}`} className="dots" actions={more} />
                </div>
                {finding === r.cue.id && said && <FindPlace name={r.cue.raw} words={said.words} near={r.place?.at ?? rows.slice(0, i).reduce((t, y) => Math.max(t, y.place?.at ?? 0), 0)} onPick={(at) => putHere(r, at, said)} onClose={() => setFinding(null)} />}
                </React.Fragment>
                );
              })}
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
              <ReviewSheet key={video.id} title={videos.length > 1 ? video.name : saved.name.replace(/\.(docx|txt|md)$/i, "").replace(/_/g, " ")} list={forSheet} left={sheetLeft} folder={x.folder} setFolder={x.setFolder} disabled={!!busy || !onSheet.length} />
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
                  <button className="link" onClick={() => move(moves)}>{strays === 1 ? "Put it there" : "Put them there"}</button>
                </span>
              )}
            </div>
          </>
        ) : null}
      </div>
      {toAsk && <NotesChatbot from={toAsk} notes={saved?.notes ?? ""} onNotes={(notes) => change({ notes })} onAdd={addSuggested} onGoTo={goTo} onClose={() => setAsking(false)} />}
    </div>
  );
};
