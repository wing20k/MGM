// A script's saved set (22 Dec 2026): the script, its decks, and each cue's graphic as it's been changed, kept in the data
// folder (lib/sets.mjs). A graphic open in the editor carries `fromScript`, saying which cue it is, and is written back to
// its set as it changes. Everything here is a plain function on the set, so it can be tested.
import { GRAPHICS, type GraphicType, hasContent } from "../src/mgm/registry";
import type { Props } from "./api";
import type { Cue, ScriptLine } from "./script";
import type { ScriptFile } from "./scriptFiles";
import type { Side } from "./scriptAlign";
import { LEAD, startOf, timedAt, type When } from "./scriptGraphics";
import { retimed } from "./retime";
import { type BareSlide, type Put, videosOf } from "./slideSet";

/** Which cue a graphic is, what it was made as, and when the cue's words were said when it was last placed (null: it's
 * been placed by hand since, so it's right where the words are when the list next looks). */
export type Mark = { set: string; cue: string; key: string; at?: number | null; exact?: boolean }; // `exact`: it was put on that frame, with no lead
export type Moment = { at: number; label: string; kind: string };
/** One way a cue's graphic has been made. `sent`: its last export, and what it was then. */
export type Version = { key: string; type: GraphicType; props: Props; name?: string; moments?: Moment[]; sent?: { id: string; sig: string; done?: boolean } };
/** A cue's graphic, with the other ways it's been made, for changing back. */
export type SetGraphic = Version & { others?: Record<string, Version> };
export type ScriptSet = {
  id?: string;
  name: string;
  lines: ScriptLine[];
  splits: number[];
  joins: number[];
  video?: string;
  decks: Record<string, { name: string; file: string }>;
  sides: Record<string, Side>;
  picks: Record<string, string>;
  look?: Props; // the colour and background every graphic opened from it has
  graphics: Record<string, SetGraphic>;
  leaveOut: Record<string, boolean>; // not to go with Export all ready
  off: Record<string, boolean>; // taken off the list
  joined: Record<string, string>; // slides made one graphic with an earlier one: the cue it's listed under
  folder?: string; // where its pictures and clips are
  files?: ScriptFile[];
  chosen?: Record<string, string[]>; // the files the editor chose for a cue, by name
  bare?: boolean; // there's no script: it's a deck's slides, and any pictures and clips
  slides?: BareSlide[]; // that deck's
  put?: Record<string, Put>; // where the editor put ones what's said couldn't place
  added?: Record<string, Cue[]>; // graphics put on the list as well as the script's or the deck's, by video
  notes?: string; // what the editor has been told about it, for a chatbot
  ids?: Record<string, Partial<Record<GraphicType, string>>>; // which graphics cues had before starting again, so exports replace them
};
export const freshSet = (name: string, lines: ScriptLine[]): ScriptSet => ({ name, lines, splits: [], joins: [], decks: {}, sides: {}, picks: {}, graphics: {}, leaveOut: {}, off: {}, joined: {} });

export const markOf = (p: Props): Mark | null => {
  const m = p.fromScript;
  return m && typeof m === "object" && typeof m.set === "string" && typeof m.cue === "string" ? m : null;
};

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const versionOf = ({ others: _o, ...v }: SetGraphic): Version => v;

/** The set with a cue's graphic as it is now. Made as something else, the one before is kept with it. */
export const putGraphic = (s: ScriptSet, mark: Mark, now: Pick<Version, "type" | "props" | "name">): ScriptSet => {
  const was = s.graphics[mark.cue];
  if (was?.key === mark.key) {
    if (was.type === now.type && was.name === now.name && (was.props === now.props || same(was.props, now.props))) return s;
    return { ...s, graphics: { ...s.graphics, [mark.cue]: { ...was, ...now } } };
  }
  const { [mark.key]: back, ...others } = was?.others ?? {};
  if (was) others[was.key] = versionOf(was);
  const next: SetGraphic = { ...back, key: mark.key, ...now, ...(Object.keys(others).length ? { others } : {}) };
  return { ...s, picks: { ...s.picks, [mark.cue]: mark.key }, graphics: { ...s.graphics, [mark.cue]: next } };
};

/** What a cue was made as with `key`, if it has been. */
export const savedAs = (s: ScriptSet, cue: string, key: string): Version | undefined => {
  const g = s.graphics[cue];
  return g?.key === key ? versionOf(g) : g?.others?.[key];
};

// The frame rate follows the timeline that's open, so it isn't a change of theirs.
const NOT_ITS_LOOK = new Set(["fps", "graphicId", "lastGraphic", "fromScript", "madeFrom", "assetBase", "premiereAt", "deckWords", "heard", "draftId", "readOut"]);
const tidy = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(tidy);
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== null).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, tidy(x)]));
};
/** What a graphic looks like and where it goes, to tell whether it's changed since it was exported. */
export const signature = (type: GraphicType, props: Props, name = ""): string => {
  const starts = GRAPHICS[type].defaults as Props;
  const own = Object.fromEntries(Object.entries(props).filter(([k, v]) => !NOT_ITS_LOOK.has(k) && !same(v, starts[k])));
  if (own.resolveAt) own.resolveAt = { timeline: own.resolveAt.timeline, frame: own.resolveAt.frame };
  const text = JSON.stringify([type, name, tidy(own)]);
  let [a, b] = [0x811c9dc5, 0x1000193];
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
    b = Math.imul(b + text.charCodeAt(i), 0x85ebca6b) ^ (b >>> 13);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${text.length.toString(36)}`;
};

type Export = { id: string; status: string; error?: string; progress?: number; props?: Props };
const BUSY = ["queued", "rendering", "copying", "adding"];
/** Its export in the list: the one it was sent as, or a retry of it. */
export const exportOf = <E extends Export>(g: Version, items: E[]): E | undefined =>
  g.sent && (items.find((i) => i.id === g.sent!.id) ?? items.find((i) => !!g.props.graphicId && i.props?.graphicId === g.props.graphicId));

export type SetState = "new" | "waiting" | "empty" | "ready" | "exporting" | "done" | "changed" | "failed";
/** `loaded`: the exports list has come in, so an export that isn't in it isn't on its way (the app was closed on it). */
export const stateOf = (g: Version | undefined, items: Export[], loaded: boolean): SetState => {
  if (!g) return "new";
  // A chatbot's, before its code has been pasted in.
  if (g.type === "custom" && !String(g.props.code ?? "").trim()) return "waiting";
  if (!hasContent(g.type, { ...GRAPHICS[g.type].defaults, ...g.props })) return "empty";
  if (!g.sent) return "ready";
  const e = exportOf(g, items);
  if (e && BUSY.includes(e.status)) return "exporting";
  if (signature(g.type, g.props, g.name) !== g.sent.sig) return "changed";
  if (e?.status === "failed") return "failed";
  if (g.sent.done || e?.status === "done") return "done";
  return loaded ? "ready" : "exporting";
};
export const canGo = (s: SetState) => s === "ready" || s === "changed" || s === "failed";

/** Whether a cue's words have moved on the timeline since its graphic was placed ("placed": it never had a time). */
export const movedSince = (g: Version, when: When | null): "moved" | "unplaced" | null => {
  if (!when) return null;
  const at = markOf(g.props)?.at;
  if (at === null && g.props.resolveAt?.timeline === when.timeline) return null;
  if (at == null || !g.props.resolveAt) return "unplaced";
  if (g.props.resolveAt.timeline !== when.timeline || Math.abs(at - when.at) > 0.5) return "moved";
  // Its first word may be where it was, with a pause or a line gone from after it.
  return keepingUp(g, when) ? "moved" : null;
};
/** Where it starts once it's moved with its words. One put at the playhead just now starts there, whatever it was before. */
const startNow = (g: Version, at: number, when: When & { put?: boolean }) =>
  Math.round(when.put ? startOf(when.at, when.exact) * when.fps : Math.max(0, g.props.resolveAt.frame + (startOf(when.at, when.exact) - startOf(at, markOf(g.props)?.exact)) * when.fps));
/** What moving it would do to the moments in a chatbot's graphic. */
export const keepingUp = (g: Version, when: When & { put?: boolean }) => {
  const at = markOf(g.props)?.at;
  return g.type === "custom" && at != null && g.props.resolveAt ? retimed(g.props, when, startNow(g, at, when)) : null;
};
/** Put where its words are now, keeping how far from them it was set; one never placed has its lines timed too. */
export const movedTo = <V extends Version>(g: V, when: When & { put?: boolean }): V => {
  const mark = markOf(g.props);
  const at = g.props.resolveAt;
  // A chatbot's that has no code yet: its prompt needs what's said now.
  const asking = g.type === "custom" && !String(g.props.code ?? "").trim();
  let props: Props;
  if (!at || mark?.at == null || asking) props = timedAt(g.type, g.props, when);
  else {
    const frame = startNow(g, mark.at, when);
    const own = keepingUp(g, when)?.props ?? g.props;
    props = { ...own, resolveAt: { timeline: when.timeline, frame, timed: Date.now() } };
    // What's said from here on is what's said now.
    if (g.type === "custom" && when.passage && own.heard) props = { ...props, heard: timedAt("custom", own, when).heard };
  }
  // Its lines timed again, the moments kept from before are out of date.
  return { ...g, ...(props.resolveAt && !at ? { moments: undefined } : {}), props: { ...props, ...(mark ? { fromScript: { ...mark, at: when.at, exact: when.exact } } : {}) } };
};

/**
 * Where a graphic the app wasn't sure of (`place`) belongs, now the editor has settled it: timed again, or exported.
 * Null if they haven't, or its words have moved since.
 */
export const checkedAt = (g: Version, place: number | null, timeline: string, fps: number): number | null => {
  const mark = markOf(g.props);
  const at = g.props.resolveAt;
  if (!mark || at?.timeline !== timeline) return null;
  const lead = mark.exact || g.type === "clip" ? 0 : LEAD;
  if (mark.at !== null) {
    if (mark.at === undefined || place === null || Math.abs(mark.at - place) > 0.5) return null;
    const asPlaced = Math.abs(at.frame - Math.max(0, mark.at - lead) * fps) <= 1;
    if (asPlaced && !g.sent) return null;
  }
  return at.frame / fps + lead;
};
/** One placed by hand: from here on it moves with its words as they are now. `checked`: so is one the editor has settled (`checkedAt`). */
export const settled = <V extends Version>(g: V, when: When & { checked?: boolean }): V => {
  const mark = markOf(g.props);
  return mark && (mark.at === null || when.checked) && g.props.resolveAt?.timeline === when.timeline ? { ...g, props: { ...g.props, fromScript: { ...mark, at: when.at, exact: when.exact } } } : g;
};

/** The script's background changed: a graphic takes it unless it had been given one of its own. */
export const followLook = <V extends Version>(g: V, was: Props, now: Props): V => {
  const patch = Object.fromEntries(Object.keys(now).filter((k) => !same(was[k], now[k]) && same(g.props[k], was[k])).map((k) => [k, now[k]]));
  return Object.keys(patch).length ? { ...g, props: { ...g.props, ...patch } } : g;
};

/** Every cue's graphic through `fn`, the other ways it's been made too if `all`. */
export const eachGraphic = (s: ScriptSet, fn: <V extends Version>(g: V, cue: string) => V, all = false): ScriptSet => ({
  ...s,
  graphics: Object.fromEntries(
    Object.entries(s.graphics).map(([cue, g]) => {
      const next = fn(g, cue);
      return [cue, all && next.others ? { ...next, others: Object.fromEntries(Object.entries(next.others).map(([k, v]) => [k, fn(v, cue)])) } : next];
    }),
  ),
});

const PER_CUE = ["graphics", "picks", "sides", "leaveOut", "off", "joined", "chosen"] as const;
/** These cues as the script has them, with nothing made or chosen for them yet. */
export const restarted = (s: ScriptSet, cues: string[]): ScriptSet => {
  const gone = new Set(cues);
  const ids = { ...s.ids };
  for (const c of cues) {
    const g = s.graphics[c];
    if (!g) continue;
    const had = [...Object.values(g.others ?? {}), g].flatMap((v) => (v.props.graphicId ? [[v.type, v.props.graphicId]] : []));
    if (had.length) ids[c] = { ...ids[c], ...Object.fromEntries(had) };
  }
  const without = Object.fromEntries(PER_CUE.map((k) => [k, Object.fromEntries(Object.entries(s[k] ?? {}).filter(([c]) => !gone.has(c)))]));
  return { ...s, ...without, ids };
};
/** Those cues as they were in `was`, after all. */
export const putBackCues = (s: ScriptSet, was: ScriptSet, cues: string[]): ScriptSet => {
  const own = (from: Record<string, unknown>) => Object.fromEntries(Object.entries(from).filter(([c]) => cues.includes(c)));
  const now = restarted(s, cues);
  return { ...now, ...Object.fromEntries(PER_CUE.map((k) => [k, { ...now[k], ...own(was[k] ?? {}) }])), ids: was.ids };
};

/** Names for graphics going out together: two of a kind with one name would be versions of each other. */
export const ownNames = (list: { type: GraphicType; name: string }[], taken: { type: GraphicType; name: string }[] = []): string[] => {
  const key = (t: GraphicType, n: string) => `${t}:${n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40)}`; // as lib/versions.mjs names files
  const used = new Set(taken.map((x) => key(x.type, x.name)));
  return list.map(({ type, name }) => {
    let own = name;
    // The number goes in front of a long name's end, which the file's name leaves off.
    for (let i = 2; used.has(key(type, own)); i++) own = `${name.slice(0, 34).trim()} ${i}`;
    used.add(key(type, own));
    return own;
  });
};

/** What the script says for a cue, or which slide or file it is. */
export const cueWords = (s: ScriptSet, cue: string): string => videosOf(s).flatMap((v) => v.cues).find((c) => c.id === cue)?.raw ?? "";
