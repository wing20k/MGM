// Draft markers (23 Dec 2026): a graphic's start, each thing that comes in, and its end, put on Resolve's timeline as
// markers to drag and read back. Each marker's hidden data says whose it is, which part, the time it stands for and the
// frame it was put on (lib/resolve.mjs), so one that's moved, by hand or with the cut, says by how much, and nothing has
// to be remembered here. Plain functions, so they can be tested.
import type { GraphicType } from "../src/mgm/registry";
import { api, newId, type Props } from "./api";
import { lengthOf, type Marker, markedProps, markerTargets, type Row, type Target } from "./ResolveMarkers";
import { markOf } from "./scriptSet";

export type Draft = { id: string; part: string; check: string; at: number; put: number; frame: number; name: string };
type Part = { part: string; label: string; at: number }; // `at`: seconds from the graphic's start
export type DraftMarks = { id: string; check: string; marks: { part: string; at: number; name: string }[] };

const r2 = (v: number) => Math.round(v * 100) / 100;
const START = "s";
const END = "e";

// These work out their times from the graphic on screen, so from the list only their start and end can go in.
const ON_SCREEN = new Set<GraphicType>(["quote", "timeline", "flowchart", "eras", "chart"]);

/** Whose markers they are: a script cue's, or the graphic's own (`draftId`, given to it when they're first put in). */
export const draftIdOf = (props: Props): string | null => {
  const m = markOf(props);
  return m ? `c:${m.set}/${m.cue}` : typeof props.draftId === "string" ? props.draftId : null;
};
export const withDraftId = (props: Props): Props => (draftIdOf(props) ? props : { ...props, draftId: `g:${newId()}` });

/** Which list of the plan's a row is in, or -1 if it takes no marker (as saidTimes has it). */
const listOf = (target: Target, r: Row) => (r.first || r.follows ? -1 : target.groups.length < 2 ? 0 : Math.max(0, target.groups.findIndex((g) => g.label === r.group)));

const planned = (type: GraphicType, props: Props, onScreen: boolean) => {
  const target = ON_SCREEN.has(type) && !onScreen ? null : markerTargets(type, props);
  const rows = target ? target.plan(target.groups.map(() => []), null).rows.flatMap((r) => (listOf(target, r) < 0 ? [] : [{ ...r, list: listOf(target, r) }])) : [];
  // A clip lasts as long as its clip, and some graphics have an end that follows from the rest.
  const ends = type !== "clip" && !target?.noOut;
  return { target, rows, ends };
};

const hash = (t: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};

/** What a graphic's markers are for: its start, each thing that comes in, and its end. `check` changes with what's in it. */
export const partsOf = (type: GraphicType, props: Props, onScreen: boolean): { parts: Part[]; check: string } => {
  const { rows, ends } = planned(type, props, onScreen);
  const parts: Part[] = [
    { part: START, label: "Starts", at: 0 },
    ...rows.map((r, i) => ({ part: `r${i}`, label: r.label.trim(), at: r.at })),
    ...(ends ? [{ part: END, label: "Ends", at: lengthOf(props) }] : []),
  ];
  return { parts, check: hash(JSON.stringify([type, rows.map((r) => r.label)])) };
};

/** A label that's a quotation, without the marks round it. */
const bareQuote = (t: string) => t.replace(/^“([\s\S]*)”$/, "$1").replace(/^[“"](?=[^”"]*$)/, "");
export const shorter = (t: string) => (t.length <= 32 ? t : `${t.slice(0, 32).replace(/\s+\S*$/, "").replace(/[\s:,;“"]+$/, "")}…`);
/** A graphic's markers, `start` seconds into the timeline. */
export const draftMarks = (type: GraphicType, props: Props, name: string, start: number, onScreen: boolean): DraftMarks | null => {
  const id = draftIdOf(props);
  if (!id) return null;
  const { parts, check } = partsOf(type, props, onScreen);
  return { id, check, marks: parts.map((p) => ({ part: p.part, at: Math.max(0, r2(start + p.at)), name: `${bareQuote(p.label)} · ${shorter(name)}` })) };
};

export type ReadBack =
  | { state: "changed" } // it isn't the graphic they were put in for: its words, or what it's made as
  | { state: "open" } // it has to be on screen to be timed
  | { state: "ok"; props: Props; moved: number; gone: string[]; late: string[] };

/**
 * The graphic timed from where its markers are now (`drafts`: its own, off the open timeline). A part whose marker hasn't
 * moved keeps the time it has now. One whose marker has gone moves with the graphic, and is named (`gone`). `late`: what
 * comes in after it's ended.
 */
export const readDrafts = (type: GraphicType, props: Props, drafts: Draft[], timeline: string, fps: number, onScreen: boolean): ReadBack => {
  if (!onScreen && ON_SCREEN.has(type) && drafts.some((d) => d.part.startsWith("r"))) return { state: "open" };
  // Put in from the list, one of these has only its start and end, whatever is on screen now.
  const whole = onScreen && !(ON_SCREEN.has(type) && !drafts.some((d) => d.part.startsWith("r")));
  const { parts, check } = partsOf(type, props, whole);
  if (!drafts.length || drafts.some((d) => d.check !== check)) return { state: "changed" };

  const mine = new Map(drafts.map((d) => [d.part, d]));
  const shiftOf = (d: Draft) => (d.frame - d.put) / fps;
  const first = mine.get(START);
  const here = props.resolveAt?.timeline === timeline ? props.resolveAt.frame / fps : null;
  // Where it is now, or where its markers say it was put.
  const from = here ?? (first ? first.at : Math.min(...drafts.map((d) => d.at - (parts.find((p) => p.part === d.part)?.at ?? 0))));
  // One that's gone goes with the start, or with the rest if they've all moved together.
  const shifts = drafts.map(shiftOf);
  const all = first ? shiftOf(first) : shifts.every((s) => Math.abs(s - shifts[0]) < 0.5 / fps) ? shifts[0] : 0;
  const now = parts.map((p) => {
    const d = mine.get(p.part);
    if (!d) return { ...p, abs: from + p.at + all };
    return { ...p, abs: d.frame === d.put ? from + p.at : d.at + shiftOf(d) };
  });
  const start = Math.max(0, now[0].abs);
  const moved = drafts.filter((d) => d.frame !== d.put).length;
  const gone = parts.filter((p) => !mine.has(p.part)).map((p) => p.label);
  if (!moved) return { state: "ok", props, moved, gone, late: [] };

  const placed: Props = { ...props, resolveAt: { timeline, frame: Math.round(start * fps), timed: Date.now() } };
  const at = now.map((p) => Math.max(0, p.abs - start));
  // All moved together: its own timings are as they were.
  if (parts.every((p, i) => Math.abs(at[i] - p.at) < 0.5 / fps)) return { state: "ok", props: placed, moved, gone, late: [] };

  // It starts at another time in what's said, so its words have been read out that much sooner or later.
  if (placed.readOut) placed.readOut = (placed.readOut as { text: string; until: number }[]).map((l) => ({ ...l, until: r2(l.until + from - start) }));
  const { target, rows, ends } = planned(type, props, whole);
  const marker = (t: number): Marker => ({ at: r2(t), frame: Math.round((start + t) * fps), colour: "Mint", name: "" });
  const end = ends ? Math.max(0.5, at[at.length - 1]) : null;
  const late = end === null ? [] : rows.flatMap((r, i) => (at[i + 1] >= end ? [r.label.trim()] : []));
  if (!target) return { state: "ok", props: end === null ? placed : { ...placed, durationInSeconds: r2(end) }, moved, gone, late };
  const lists = target.groups.map((_, g) => rows.flatMap((r, i) => (r.list === g ? [marker(at[i + 1])] : [])));
  return { state: "ok", props: { ...placed, ...markedProps(target.plan(lists, end === null ? null : marker(end)).patch) }, moved, gone, late };
};

export type OnTimeline = { timeline: { id: string; name: string }; fps: number; drafts: Draft[] };
export const fetchDrafts = () => api<OnTimeline>("/api/resolve/drafts");
export const putDrafts = (timeline: string, fps: number, graphics: DraftMarks[]) => api<{ put: number; failed: string[] }>("/api/resolve/drafts", { timeline, fps, graphics });
export const takeDrafts = (timeline: string, ids: string[]) => api<{ removed: number }>("/api/resolve/drafts/remove", { timeline, ids });

/** What needs a look after reading one back, if anything. */
export const toCheck = (r: Extract<ReadBack, { state: "ok" }>): string => {
  const names = (l: string[]) => l.map((x) => (x === "Starts" ? "its start" : x === "Ends" ? "its end" : `“${bareQuote(x)}”`)).join(", ");
  return [
    r.gone.length ? `The marker for ${names(r.gone)} had gone (one dragged onto another deletes it), so check when ${r.gone.length === 1 ? "that is" : "those are"}.` : "",
    r.late.length ? `${names(r.late)} would come in after it's ended.` : "",
  ].filter(Boolean).join(" ");
};
