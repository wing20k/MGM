// Beats: when each thing in a graphic starts (a bullet, a slide, a callout, a
// table row, a timeline point…), in seconds from the start of the graphic.
// Templates report the very times they animate with, so the preview's markers
// can't drift from the export. Nothing listens during an export.
import React, { useContext, useEffect, useId } from "react";
import { hasOut, ramp, type Animation } from "./shared";

export type BeatKind = "slide" | "item" | "callout" | "note" | "out";
// `id` names a beat a time box can be set from, or whose own setting a drag changes
// ("bullet0", "slide1", "point2", "callout:<id>", "out").
export type Beat = {
  at: number;
  label: string;
  kind: BeatKind;
  id?: string;
  // When it's gone, if that's before the end of the graphic (a callout's end, the next slide).
  until?: number;
  // When it's done coming in, if that's its own setting and not its whole time on screen (a reveal).
  doneAt?: number;
  // Beats in the same lane share a row of the timeline, one after another (slides, images).
  lane?: string;
  // Its place in `itemTimes`: dragging its start or end sets its own time there.
  key?: string;
  // When it would be without a time of its own, where something needs to work from that.
  naturalAt?: number;
  // Where its own end goes, if its start is moved some other way (a wait, say).
  endKey?: string;
};

/**
 * Every thing's own times, by key ("bullet:2", "stat:1", "quote:0:attr"): when it starts and when
 * it's gone, in seconds from the start of the graphic. A start set on the timeline is its alone:
 * moving it leaves the rest where they are. A start from Resolve markers `follows`: the things
 * after it in its list without a time of their own follow on from it, at the list's gap. (Before
 * 12 Nov 2026 marker times were lists of their own, bulletTimes, revealTimes and panelImageTimes:
 * `upgradeTimes` in registry.ts moves them here.)
 */
export type ItemTime = { at?: number | null; until?: number | null; follows?: boolean };
export type ItemTimes = Record<string, ItemTime>;

/** A thing's start: its own time if it has one, else the time worked out for it. */
export const itemAt = (times: ItemTimes | null | undefined, key: string, t: number) => {
  const at = times?.[key]?.at;
  return typeof at === "number" ? at : t;
};

/** A start from Resolve markers, if the thing has one. */
export const markedAt = (times: ItemTimes | null | undefined, key: string) => {
  const t = times?.[key];
  return t?.follows && typeof t.at === "number" ? t.at : undefined;
};

/**
 * When each of `count` things in a list starts (`key` names each): `chain` is where each would
 * be without a timeline time (a marker time, else a `gap` after the one before, the first at
 * `first`); `at` adds the times set on the timeline.
 */
export const listTimes = (times: ItemTimes | null | undefined, key: (i: number) => string, count: number, first: number, gap: number) => {
  const chain: number[] = [];
  for (let i = 0; i < count; i++) chain.push(markedAt(times, key(i)) ?? (i ? chain[i - 1] + gap : first));
  return { chain, at: chain.map((t, i) => itemAt(times, key(i), t)) };
};

/** When a quote's, statement's or Text's content starts, from a Resolve marker (`start`), if it has one. */
export const markedStart = (times: ItemTimes | null | undefined) => markedAt(times, "start");

/** Whether any thing in a list has a start from Resolve markers. */
export const hasMarks = (times: ItemTimes | null | undefined, prefix: string) =>
  Object.entries(times ?? {}).some(([k, t]) => k.startsWith(prefix) && t.follows && typeof t.at === "number");

/** Marker times by position (an older graphic's list) moved into `times`, keyed by `key`. */
export const withMarks = (times: ItemTimes | null | undefined, list: (number | null | undefined)[] | null | undefined, key: (i: number) => string): ItemTimes | null | undefined => {
  if (!list?.some((t) => typeof t === "number")) return times;
  const out: ItemTimes = { ...times };
  list.forEach((t, i) => {
    if (typeof t === "number") out[key(i)] = { ...out[key(i)], at: t, follows: true };
  });
  return out;
};

/**
 * `times` with a list's marker times replaced by `ats` (null: none for that one), as the
 * markers dialog sets them. Times set on the timeline for things that get a marker give way.
 */
export const setMarks = (times: ItemTimes | null | undefined, key: (i: number) => string, ats: (number | null | undefined)[], prefix: string): ItemTimes | null => {
  const out: ItemTimes = {};
  for (const [k, t] of Object.entries(times ?? {})) {
    if (k.startsWith(prefix) && t.follows) {
      const { at: _a, follows: _f, ...rest } = t;
      if (rest.until != null) out[k] = rest;
    } else out[k] = t;
  }
  ats.forEach((t, i) => {
    if (typeof t === "number") out[key(i)] = { ...out[key(i)], at: t, follows: true };
  });
  return Object.keys(out).length ? out : null;
};

/** Only the marker times: what Clear times set on the timeline leaves. */
export const onlyMarks = (times: ItemTimes | null | undefined): ItemTimes | null => {
  const out = Object.fromEntries(Object.entries(times ?? {}).flatMap(([k, t]) => (t.follows && typeof t.at === "number" ? [[k, { at: t.at, follows: true }]] : [])));
  return Object.keys(out).length ? out : null;
};

/** Whether anything was set on the timeline (a start that isn't a marker's, or an end). */
export const hasTimelineTimes = (times: ItemTimes | null | undefined) =>
  Object.values(times ?? {}).some((t) => t.until != null || (t.at != null && !t.follows));

/** When a thing's own end is, if it has one. */
export const itemUntil = (times: ItemTimes | null | undefined, key: string) => {
  const until = times?.[key]?.until;
  return typeof until === "number" ? until : undefined;
};

export const LEAVES = 0.3;

/** 1 until a thing leaves, fading to 0 by its own end. It stays in its place, so nothing else moves. */
export const itemLeft = (times: ItemTimes | null | undefined, key: string, frame: number, fps: number) => {
  const until = itemUntil(times, key);
  return until === undefined ? 1 : 1 - ramp(frame, fps, until - LEAVES, LEAVES);
};

/** Whether a list of two or more is shown one after another, each taking the whole space in turn. */
export const inTurn = (p: { arrange?: string }, count: number) => p.arrange === "inTurn" && count > 1;

/**
 * When each thing shown one after another (stats, quotes) starts its turn. Without times of their own
 * they share the time from `first` to `end` evenly; a start from Resolve markers or the timeline
 * starts that one's turn, and later ones without a time follow on at the even gap. A turn never
 * starts before the one ahead of it.
 */
export const turnTimes = (times: ItemTimes | null | undefined, key: (i: number) => string, count: number, first: number, end: number) => {
  const gap = turnGap(count, first, end);
  const { at } = listTimes(times, key, count, first, gap);
  for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + 0.1);
  return at;
};

/** The even gap between turns, for things without a time of their own. */
export const turnGap = (count: number, first: number, end: number) => Math.max(0.1, (end - first) / Math.max(1, count));

/** How much of the `i`th thing shown in turn shows: none before its turn, fading out as the next one's turn starts. */
export const turnShown = (frame: number, fps: number, turns: number[], i: number) => {
  const next = turns[i + 1];
  return (i && frame < Math.round(turns[i] * fps) ? 0 : 1) * (next === undefined ? 1 : 1 - ramp(frame, fps, next - LEAVES, LEAVES));
};

/** A style with a thing's leaving added to its opacity. */
export const leaving = <T extends { opacity?: unknown }>(style: T, left: number): T =>
  left === 1 ? style : { ...style, opacity: (typeof style.opacity === "number" ? style.opacity : 1) * left };

/** What a beat needs for its bar: its key, and its own end if it has one. */
export const itemBeat = (times: ItemTimes | null | undefined, key: string): Pick<Beat, "key" | "until"> => ({ key, until: itemUntil(times, key) });

/** After things in a list move or go: `to` gives each one's new number, or null if it's gone. */
export const renumberItems = (times: ItemTimes | null | undefined, prefix: string, to: (n: number) => number | null): ItemTimes | null | undefined => {
  if (!times) return times;
  const out: ItemTimes = {};
  for (const [key, value] of Object.entries(times)) {
    const m = key.startsWith(`${prefix}:`) ? key.slice(prefix.length + 1).match(/^(\d+)(.*)$/) : null;
    if (!m) {
      out[key] = value;
      continue;
    }
    const n = to(Number(m[1]));
    if (n !== null) out[`${prefix}:${n}${m[2]}`] = value;
  }
  return out;
};

/** Set by the preview: gets each reporting part's beats, keyed by the part. */
export const BeatsContext = React.createContext<((key: string, beats: Beat[]) => void) | null>(null);

/** Reports this part's beats to the preview, if one is listening. */
export const useBeats = (beats: Beat[]) => {
  const report = useContext(BeatsContext);
  const key = useId();
  // Only when the beats change, not on every frame.
  const sig = report ? JSON.stringify(beats) : "";
  useEffect(() => {
    if (!report) return;
    report(key, JSON.parse(sig));
    return () => report(key, []);
  }, [report, key, sig]);
};

/** When the out animation starts (the exit ramps end on the last frame). */
export const outBeat = (durationInFrames: number, fps: number, animation: Animation | undefined, len = 0.5): Beat[] =>
  hasOut(animation) ? [{ at: (durationInFrames - 1) / fps - len, label: "Out animation", kind: "out", id: "out" }] : [];

/** A short label from some words. */
export const short = (text: string, max = 40) => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};
