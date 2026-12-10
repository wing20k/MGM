// The timeline under a preview: a row for each beat the graphic reports (when a bullet,
// slide, callout, row or point starts, and when it goes), a playhead that follows the
// Player, and click to jump. Beats that start during the out animation or after the end
// are flagged, since they'd be cut short or never seen.
import React, { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PlayerRef } from "../src/engine/Player";
import { type Beat, type ItemTimes, markedAt, setMarks } from "../src/mgm/beats";
import { carouselPlan, type CarouselProps } from "../src/mgm/carousel";
import { type ChartProps, chartSpecs } from "../src/mgm/chart";
import type { Callout } from "../src/mgm/callouts";
import type { Extra } from "../src/mgm/extras";
import type { Era } from "../src/mgm/eras";
import { type FullSlideProps, panelImageKey, remadeTimes, sidePanelImageTimes, slidePlan, type SlideText } from "../src/mgm/templates";
import { lineDuration, MOVES, type RebuiltProps, type Step } from "../src/mgm/rebuilt";
import { timelinePlan, timelinePoints, type TimelineProps } from "../src/mgm/timeline";
import { quotesInTurn, quoteTurns, type QuoteProps } from "../src/mgm/quote";
import type { Props } from "./api";
import { storage } from "./api";
import { type TlBar, type TlHandle, type TlRow, TimelineView } from "./Timeline";

/** A later statement's wait (what follows moves with it), or the graphic's length from the out animation. */
const shiftBeat = (props: Props, id: string, dt: number): Props | null => {
  const r = (v: number) => Math.round(v * 100) / 100;
  const more = id.match(/^more(\d+)$/);
  if (more) {
    const i = Number(more[1]);
    const list: { wait?: number | null; at?: number | null }[] = props.more ?? [];
    if (!list[i]) return null;
    // A start of its own (from a Resolve marker) moves; otherwise its wait does.
    const own = list[i].at;
    // Quotes one after another: the drag moves when its turn starts, which becomes its own.
    if (props.arrange === "inTurn" && "quote" in list[i] && quotesInTurn(props as QuoteProps)) {
      const turn = quoteTurns(props as QuoteProps, props.durationInSeconds)[i + 1];
      return { more: list.map((m, k) => (k === i ? { ...m, at: r(Math.max(0, turn + dt)) } : m)) };
    }
    if (typeof own === "number" && !Array.isArray((list[i] as { points?: unknown }).points)) return { more: list.map((m, k) => (k === i ? { ...m, at: r(Math.max(0, own + dt)) } : m)) };
    const wait = list[i].wait ?? props.between ?? 1;
    return { more: list.map((m, k) => (k === i ? { ...m, wait: r(Math.max(0, wait + dt)) } : m)) };
  }
  // The full-screen slide's and carousel's length comes from their slides and images.
  if (id === "out") {
    if (Array.isArray(props.slides) || Array.isArray(props.images)) return null;
    return { durationInSeconds: r(Math.max(1, (props.durationInSeconds ?? 8) + dt)) };
  }
  return null;
};

/** Which part of a beat's bar is being dragged: its start marker, its end marker, or inside it. */
export type BeatPart = "start" | "end" | "move";

// The least gap kept between one thing and the next, and a thing's shortest time on screen.
const NEAREST = 0.03;
const SHORTEST = 0.1;

/**
 * Moves a point on a timeline, or an era or event, by `dt`. They're worked out from waits, so the
 * next one's wait takes up the difference and everything after stays where it is.
 */
const shiftWait = (props: Props, id: string, dt: number, moved: (d: number) => void): Props | null => {
  const r = (v: number) => Math.round(v * 100) / 100;
  const stagger = props.stagger;
  const point = id.match(/^point(\d+)$/);
  const morePoint = id.match(/^more(\d+)point(\d+)$/);
  const moreFirst = id.match(/^more(\d+)$/);
  if (point || morePoint || (moreFirst && Array.isArray(props.more?.[Number(moreFirst[1])]?.points))) {
    const second = !point;
    const k = morePoint ? Number(morePoint[1]) : moreFirst ? Number(moreFirst[1]) : 0;
    const i = morePoint ? Number(morePoint[2]) : moreFirst ? 0 : Number(point![1]);
    const list: TimelineProps["more"] = props.more ?? [];
    const points = second ? (list?.[k]?.points ?? []) : timelinePoints(props as TimelineProps);
    if (!points[i]) return null;
    const dflt = stagger ?? 0.9;
    const wait = second && i === 0 ? (list![k].wait ?? props.between ?? 0.8) : (points[i].wait ?? (i ? dflt : 0));
    const next = points[i + 1];
    const nextWait = next ? (next.wait ?? dflt) : null;
    const d = Math.min(nextWait === null ? Infinity : nextWait - NEAREST, Math.max(-wait, dt));
    moved(d);
    const changed = points.map((q, n) => (n === i && !(second && i === 0) ? { ...q, wait: r(wait + d) } : n === i + 1 ? { ...q, wait: r(nextWait! - d) } : q));
    if (!second) {
      const moved = { ...props, points: changed, pointsText: undefined };
      // A second timeline with a start of its own stays where it is anyway.
      if (!list?.[0] || typeof list[0].at === "number") return { points: changed, pointsText: undefined };
      // The second timeline starts after the first has drawn, so its wait keeps it where it is.
      const was = timelinePlan(props as TimelineProps, 0).starts[1];
      const now = timelinePlan(moved as TimelineProps, 0).starts[1];
      return { points: changed, pointsText: undefined, more: list.map((m, n) => (n ? m : { ...m, wait: r(Math.max(0, (m.wait ?? props.between ?? 0.8) + was - now)) })) };
    }
    const ownAt = list![k].at;
    return { more: list!.map((m, n) => (n === k ? { ...m, points: changed, ...(i === 0 ? (typeof ownAt === "number" ? { at: r(Math.max(0, ownAt + d)) } : { wait: r(wait + d) }) : {}) } : m)) };
  }
  const step = id.match(/^step(\d+)$/);
  if (step) {
    const i = Number(step[1]);
    const steps: { wait?: number | null; text?: string; note?: string }[] = props.steps ?? [];
    if (!steps[i]) return null;
    const dflt = stagger ?? 1.2;
    const wait = steps[i].wait ?? (i ? dflt : 0);
    // Empty steps aren't drawn, so the next one shown takes up the difference.
    const shown = (q: (typeof steps)[number]) => !!((q.text ?? "").trim() || (q.note ?? "").trim());
    let j = i + 1;
    while (steps[j] && !shown(steps[j])) j++;
    const next = steps[j];
    const nextWait = next ? (next.wait ?? dflt) : null;
    const d = Math.min(nextWait === null ? Infinity : nextWait - NEAREST, Math.max(-wait, dt));
    moved(d);
    return { steps: steps.map((q, n) => (n === i ? { ...q, wait: r(wait + d) } : n === j ? { ...q, wait: r(nextWait! - d) } : q)) };
  }
  const era = id.match(/^era(\d+)(?:event(\d+))?$/);
  if (era) {
    const k = Number(era[1]);
    const eras: Era[] = props.eras ?? [];
    if (!eras[k]) return null;
    const between = props.between ?? 0.8;
    const every = stagger ?? 0.6;
    const nextEra = eras[k + 1];
    const eraWait = (n: number) => eras[n].wait ?? (n ? between : 0);
    const evWait = (n: number, j: number) => eras[n].events[j].wait ?? every;
    if (era[2] === undefined) {
      // An era's marker: its events go by waits from it, so the first takes up the difference.
      const first = eras[k].events[0];
      const room = first ? evWait(k, 0) : nextEra ? eraWait(k + 1) : Infinity;
      const d = Math.min(room - NEAREST, Math.max(-eraWait(k), dt));
      moved(d);
      return {
        eras: eras.map((e, n) => {
          if (n === k) return { ...e, wait: r(eraWait(k) + d), events: first ? e.events.map((x, j) => (j ? x : { ...x, wait: r(evWait(k, 0) - d) })) : e.events };
          return n === k + 1 && !first ? { ...e, wait: r(eraWait(n) - d) } : e;
        }),
      };
    }
    const j = Number(era[2]);
    if (!eras[k].events[j]) return null;
    const hasNext = j + 1 < eras[k].events.length;
    const room = hasNext ? evWait(k, j + 1) : nextEra ? eraWait(k + 1) : Infinity;
    const d = Math.min(room - NEAREST, Math.max(-evWait(k, j), dt));
    moved(d);
    return {
      eras: eras.map((e, n) => {
        if (n === k) return { ...e, events: e.events.map((x, m) => (m === j ? { ...x, wait: r(evWait(k, j) + d) } : m === j + 1 ? { ...x, wait: r(evWait(k, j + 1) - d) } : x)) };
        return n === k + 1 && !hasNext ? { ...e, wait: r(eraWait(n) - d) } : e;
      }),
    };
  }
  return null;
};

/**
 * The change to `props` from dragging a part of beat `b` by `dt` seconds (null if that part
 * can't be dragged). `beats` are all the graphic's beats and `total` its length. A start or end
 * marker changes that end and leaves the other where it is; dragging inside moves the whole
 * thing, keeping its length. Moving one thing never changes when the others happen, and it
 * stops at the thing before or after it in its list.
 */
export const editBeat = (props: Props, b: Beat, part: BeatPart, dt: number, beats: Beat[], total: number): Props | null => {
  const id = b.id ?? "";
  const r = (v: number) => Math.round(v * 100) / 100;
  if (id.startsWith("callout:")) {
    const c = (props.callouts ?? []).find((x: Callout) => x.id === id.slice(8)) as Callout | undefined;
    if (!c) return null;
    const stays = !!c.untilEnd && c.kind !== "reveal";
    const change = (patch: Partial<Callout>) => ({ callouts: props.callouts.map((x: Callout) => (x.id === c.id ? { ...x, ...patch } : x)) });
    if (part === "end") return stays ? null : change({ length: r(Math.max(0.5, c.length + dt)) });
    if (part === "move" || stays) return change({ start: r(Math.max(0, c.start + dt)) });
    const start = r(Math.min(c.start + c.length - 0.5, Math.max(0, c.start + dt)));
    return change({ start, length: r(c.start + c.length - start) });
  }
  // An extra pinned to a slide: its times are from when the slide comes in, so a drag shifts them.
  if (id.startsWith("pinned:")) {
    const list: Extra[] = props.extras ?? [];
    const e = list.find((x) => x.id === id.slice(7));
    if (!e) return null;
    const at = e.at ?? 0.5;
    // Going with its slide, its end is that change; dragging it gives it an end of its own.
    const until = typeof e.until === "number" ? e.until : typeof b.until === "number" ? at + (b.until - b.at) : null;
    const change = (patch: Partial<Extra>) => ({ extras: list.map((x) => (x.id === e.id ? { ...x, ...patch } : x)) });
    if (part === "end") return until === null ? null : change({ until: r(Math.max(at + 0.2, until + dt)) });
    if (part === "move") return change({ at: r(Math.max(0, at + dt)), ...(typeof e.until === "number" ? { until: r(Math.max(0.2, e.until + dt)) } : {}) });
    return change({ at: r(Math.max(0, Math.min((until ?? Infinity) - 0.2, at + dt))) });
  }
  // A bullet on a slide remade from its words: its time is from when the slide comes in, so a drag shifts it.
  const remade = id.match(/^stext:(\d+):(\d+)$/);
  if (remade) {
    if (part === "end") return null;
    const [i, k] = [Number(remade[1]), Number(remade[2])];
    const list: (SlideText | null)[] = (props.slides ?? []).map((_: string, n: number) => props.slideText?.[n] ?? null);
    const st = list[i];
    if (!st?.on) return null;
    const times = remadeTimes(st);
    if (k >= times.length) return null;
    // Those before it keep their places, so it can't go before the one ahead of it.
    const at = times.map((t, n) => (n < k ? r(t) : (st.at?.[n] ?? null)));
    at[k] = r(Math.max(k ? times[k - 1] : 0, times[k] + dt));
    return { slideText: list.map((x, n) => (n === i ? { ...st, at } : x)) };
  }
  // A rebuilt slide's step: its end sets how long it takes; its start moves only the start. One
  // going line by line has a beat for each line: a later line's start is its own (as in a list).
  const step = b.key?.startsWith("step:") ? (props.steps as Step[] | undefined)?.find((s) => b.key === `step:${s.id}` || b.key!.startsWith(`step:${s.id}:`)) : undefined;
  const lineBeat = !!step && b.key !== `step:${step.id}`;
  if (step && lineBeat && part === "end") {
    const instant = MOVES[step.move]?.seconds === 0 && !["fall", "drop-in", "fall-out"].includes(step.move);
    const len = lineDuration(props as RebuiltProps, step);
    return instant ? null : { steps: (props.steps as Step[]).map((s) => (s.id === step.id ? { ...s, seconds: r(Math.max(0.1, len + dt)) } : s)) };
  }
  if (step && !lineBeat) {
    const len = lineDuration(props as RebuiltProps, step);
    const instant = MOVES[step.move]?.seconds === 0 && !["fall", "drop-in", "fall-out"].includes(step.move);
    const withSeconds = (seconds: number) => (props.steps as Step[]).map((s) => (s.id === step.id ? { ...s, seconds: r(seconds) } : s));
    const times = (at: number): ItemTimes => ({ ...((props.itemTimes ?? {}) as ItemTimes), [b.key!]: { at: r(at) } });
    if (part === "end") return instant ? null : { steps: withSeconds(Math.max(0.1, len + dt)) };
    if (part === "start" && !instant) {
      const at = Math.min(b.at + len - 0.1, Math.max(0, b.at + dt));
      return { itemTimes: times(at), steps: withSeconds(b.at + len - at) };
    }
    return { itemTimes: times(Math.max(0, b.at + dt)) };
  }
  const slide = id.match(/^slide(\d+)$/);
  if (slide) {
    const k = Number(slide[1]);
    const held = slidePlan(props as FullSlideProps).times;
    const times: (number | null)[] = (props.slides ?? []).map((_: string, i: number) => props.slideTimes?.[i] ?? null);
    if (part === "end") {
      if (k !== held.length - 1) return null;
      times[k] = r(Math.max(0.5, held[k] + dt));
    } else if (k < 1) return null;
    else if (part === "move") times[k - 1] = r(Math.max(0.5, held[k - 1] + dt));
    else {
      // The cut between two slides: one gets longer as the other gets shorter.
      const d = Math.min(held[k] - 0.5, Math.max(0.5 - held[k - 1], dt));
      times[k - 1] = r(held[k - 1] + d);
      times[k] = r(held[k] - d);
    }
    return { slideTimes: times };
  }
  const stop = id.match(/^stop(\d+)$/);
  if (stop) {
    const s = Number(stop[1]);
    const plan = carouselPlan(props as CarouselProps);
    const times: (number | null)[] = (props.images ?? []).map((_: string, i: number) => props.imageTimes?.[i] ?? null);
    const i = plan.stops[s];
    const before = plan.stops[s - 1];
    // Turning back to the first image isn't a time of its own.
    const again = s > 0 && i === plan.stops[0];
    if (part === "end") {
      if (again) return null;
      times[i] = r(Math.max(0.5, plan.hold(i) + dt));
    } else if (s < 1) return null;
    else if (part === "move" || again) times[before] = r(Math.max(0.5, plan.hold(before) + dt));
    else {
      const d = Math.min(plan.hold(i) - 0.5, Math.max(0.5 - plan.hold(before), dt));
      times[before] = r(plan.hold(before) + d);
      times[i] = r(plan.hold(i) - d);
    }
    return { imageTimes: times };
  }
  const image = id.match(/^itime(\d+)$/);
  if (image) {
    const i = Number(image[1]);
    const images: string[] = props.panelImages ?? [];
    if (i >= images.length || part === "end") return null;
    const at = sidePanelImageTimes(props);
    const times: (number | null)[] = images.map((_, k) => markedAt(props.itemTimes, panelImageKey(k)) ?? null);
    const lowest = i ? at[i - 1] + 0.1 : 0;
    if (part === "start") {
      // Its start only: the next image stays where it is.
      const top = i + 1 < images.length ? at[i + 1] - 0.1 : Infinity;
      times[i] = r(Math.min(top, Math.max(lowest, at[i] + dt)));
      if (i + 1 < images.length) times[i + 1] = at[i + 1];
    } else {
      // The whole image: those after it with their own times go too.
      const d = Math.max(lowest - at[i], dt);
      times[i] = r(at[i] + d);
      for (let k = i + 1; k < images.length; k++) if (times[k] !== null) times[k] = r((times[k] as number) + d);
    }
    return { itemTimes: setMarks(props.itemTimes, panelImageKey, times, "image:") };
  }
  // Charts in turn: where one changes to the next. The first starts with the graphic.
  const turn = id.match(/^chartAt(\d+)$/);
  if (turn) {
    const i = Number(turn[1]);
    const specs = chartSpecs(props as ChartProps);
    const at = beats.filter((x) => /^chartAt\d+$/.test(x.id ?? "")).sort((x, y) => Number(x.id!.slice(7)) - Number(y.id!.slice(7))).map((x) => x.at);
    if (i < 1 || i >= specs.length || at.length !== specs.length || part === "end") return null;
    const last = (beats.find((x) => x.kind === "out")?.at ?? total) - 0.5;
    const lowest = at[i - 1] + 0.5;
    const own = (k: number) => typeof specs[k].at === "number";
    let next: (k: number) => number | null;
    if (part === "start") {
      // The change itself: the chart after stays where it is.
      const mine = r(Math.max(lowest, Math.min(i + 1 < at.length ? at[i + 1] - 0.5 : last, at[i] + dt)));
      next = (k) => (k === i ? mine : k === i + 1 ? r(at[k]) : null);
    } else {
      // The whole turn, keeping its length: the charts after it with their own times go too.
      const d = Math.max(lowest - at[i], Math.min(last - at[at.length - 1], dt));
      next = (k) => (k === i || k === i + 1 || (k > i && own(k)) ? r(at[k] + d) : null);
    }
    return { charts: specs.map((c, k) => (next(k) === null ? c : { ...c, at: next(k) })) };
  }
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const items: ItemTimes = props.itemTimes ?? {};
  // Nothing left to say about a thing: it goes from the list, so it's as if never dragged.
  const setItem = (key: string, patch: ItemTimes[string]) => {
    const next = { ...items[key], ...patch };
    const { [key]: _gone, ...others } = items;
    const list = next.at == null && next.until == null ? others : { ...others, [key]: next };
    return { itemTimes: Object.keys(list).length ? list : null };
  };
  const endKey = b.endKey ?? b.key;
  if (part === "end") {
    if (!endKey) return null;
    const gone = beats.find((x) => x.kind === "out")?.at ?? total;
    const until = r2(Math.max(b.at + SHORTEST, (b.until ?? gone) + dt));
    // Back to the end: it stays until the graphic goes.
    return setItem(endKey, { until: until >= gone - 0.005 ? null : until });
  }
  // Its own end, carried along when the whole thing moves; a start marker can't pass it.
  const ownEnd = endKey ? items[endKey]?.until : null;
  const carry = (d: number) => (part === "move" && endKey && typeof ownEnd === "number" ? { until: r2(ownEnd + d) } : {});
  const top = part === "start" && typeof ownEnd === "number" ? ownEnd - SHORTEST : Infinity;
  // What's before and after it in its list, if it's in one.
  const inList = (x: Beat) => !!b.key && !!x.key && x.key.replace(/\d+$/, "") === b.key.replace(/\d+$/, "") && /:\d+$/.test(x.key);
  const list = beats.filter(inList);
  const where = list.findIndex((x) => (b.key ? x.key === b.key : x.id === b.id));
  const low = where > 0 ? list[where - 1].at + NEAREST : 0;
  const high = where >= 0 && where + 1 < list.length ? list[where + 1].at - NEAREST : Infinity;
  const clamped = r2(Math.min(top, high, Math.max(low, b.at + dt)));
  // A marker time stays one (those after it follow it); any other start is the thing's alone.
  // `start` (a quote's, statement's or Text's) is always followed: everything comes after it.
  if (b.key) {
    const follows = b.key === "start" || !!items[b.key]?.follows;
    const at = { at: clamped, ...(follows ? { follows: true } : {}) };
    if (endKey === b.key) return setItem(b.key, { ...at, ...carry(clamped - b.at) });
    const started = setItem(b.key, at).itemTimes ?? {};
    const ended = endKey && typeof ownEnd === "number" && part === "move" ? { [endKey]: { ...started[endKey], ...carry(clamped - b.at) } } : {};
    const next = { ...started, ...ended };
    return { itemTimes: Object.keys(next).length ? next : null };
  }
  // Its start stops short of its own end; its own end moves as far as it actually did.
  let moved = dt;
  const waited = shiftWait(props, id, part === "start" && typeof ownEnd === "number" ? Math.min(dt, ownEnd - SHORTEST - b.at) : dt, (d) => (moved = d));
  if (waited) return endKey && typeof ownEnd === "number" && part === "move" ? { ...waited, ...setItem(endKey, carry(moved)) } : waited;
  return shiftBeat(props, id, dt);
};

/** The page's preview's beats, as last reported: what an export's moments come from (25 Nov 2026). */
export const previewBeats: { main: Beat[] } = { main: [] };

/** A graphic's moments, for markers on its clip in Resolve: every beat but notes (a chart's title), in time order,
 * named as on the timeline under the preview. */
export const momentsOf = (beats: Beat[]) =>
  beats
    .filter((b) => b.kind !== "note" && Number.isFinite(b.at) && b.at >= 0)
    .map((b) => ({ at: Math.round(b.at * 1000) / 1000, label: b.label, kind: b.kind }))
    .sort((a, b) => a.at - b.at);

/** Collects the beats a Player's graphic reports (pass `report` to BeatsContext). */
export const useBeatCollector = () => {
  const [parts, setParts] = useState<Record<string, Beat[]>>({});
  const report = useCallback(
    (key: string, beats: Beat[]) =>
      setParts((prev) => {
        if (beats.length) return { ...prev, [key]: beats };
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      }),
    [],
  );
  const beats = useMemo(() => Object.values(parts).flat().sort((a, b) => a.at - b.at), [parts]);
  return { report, beats };
};

/**
 * Where each preview's playhead is, in seconds ("main" for the page's preview,
 * "editor" for the callout editor's), for the Set from playhead buttons.
 */
export const playhead: Record<string, number> = {};
/** The beats each preview last showed, for the same buttons. */
const latestBeats: Record<string, Beat[]> = {};
/** The beats a preview last showed ("main" for the page's preview). */
export const beatsOf = (preview: string) => latestBeats[preview] ?? [];
/** Each preview's way to pause at a time, for jumping there from a form. */
const seekers: Record<string, (t: number) => void> = {};
/** Pauses preview `preview` `after` seconds into beat `id` (a slide's, say); false if it has no such beat. */
export const showBeat = (preview: string, id: string, after = 0) => {
  const b = latestBeats[preview]?.find((x) => x.id === id || x.key === id);
  if (!b || !seekers[preview]) return false;
  seekers[preview](b.at + after);
  return true;
};

/**
 * Sets a time from where the preview is paused: moves `value` by the gap between
 * the playhead and the beat it controls, so a wait, a delay, a start or a slide's
 * time all work the same way. Shows the old value for a few seconds, to type back.
 */
export const FromPlayhead: React.FC<{
  preview: string; // which preview's playhead
  beat: string; // the beat's id
  value: number;
  since?: boolean; // the time from the beat to the playhead (a slide's time), not a shift
  min?: number;
  onSet: (v: number) => void;
}> = ({ preview, beat, value, since, min = 0, onSet }) => {
  const [note, setNote] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = (text: string) => {
    setNote(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(""), 5000);
  };
  return (
    <span className="from-playhead">
      <button
        title="Set from where the preview is paused"
        onClick={(e) => {
          e.preventDefault(); // inside a label, don't focus its input
          const t = playhead[preview];
          const b = latestBeats[preview]?.find((x) => x.id === beat || x.key === beat);
          if (t === undefined || !b) return show("Play or click the preview first");
          const v = Math.max(min, Math.round(((since ? 0 : value) + t - b.at) * 100) / 100);
          onSet(v);
          show(`was ${Math.round(value * 100) / 100} s`);
        }}
      >
        ⌖
      </button>
      {note && <span className="muted">{note}</span>}
    </span>
  );
};

const secs = (t: number) => `${(Math.round(t * 10) / 10).toFixed(1)} s`;

// Whether the timeline is open, remembered on this Mac.
const TIMELINE_KEY = "mgm-timeline-folded";

const KIND_COLOUR: Record<Beat["kind"], string> = { slide: "#2f9e8f", item: "#2f9e8f", callout: "#d9b02f", note: "#4fa8d6", out: "#7d8493" };
// How long a thing's solid part lasts when it has no time of its own: the look of it coming in.
const COMES_IN = 0.4;

export const BeatTimeline: React.FC<{
  id: string;
  beats: Beat[];
  player: RefObject<PlayerRef | null>;
  frames: number;
  fps: number;
  mountKey: string; // changes when the Player is remounted
  // Starts a drag of a part of a beat: how to change it by `dt` seconds from when it began.
  edit: (beat: Beat, part: BeatPart) => ((dt: number) => void) | null;
  // Whether that part can be dragged (shows its marker), without starting anything.
  canEdit: (beat: Beat, part: BeatPart) => boolean;
  // Which beats get a row, if not all.
  only?: (b: Beat) => boolean;
  // Where the notes go, if not straight under it.
  notesIn?: HTMLElement | null;
  foldable?: boolean;
}> = ({ id, beats, player, frames, fps, mountKey, edit, canEdit, only, notesIn, foldable = true }) => {
  const [frame, setFrame] = useState(0);
  const [note, setNote] = useState("");
  const [folded, setFolded] = useState(() => foldable && storage.get(TIMELINE_KEY) === "1");
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(noteTimer.current), []);
  latestBeats[id] = beats;
  // Rows start in time order and keep their places as times change, so a row doesn't jump
  // away after a drag. A new order only when things are added or removed.
  const rowOrder = useRef<{ names: string; rank: Map<string, number> }>({ names: "", rank: new Map() });
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    playhead[id] = p.getCurrentFrame() / fps;
    // The player tells us each frame from inside its own update; setting our state there too, frame after frame,
    // chained React's updates until it warned "Maximum update depth exceeded" on slow-drawing slides such as maps
    // So the playhead is redrawn on the next animation frame, once for however many frames came.
    let pending: number | null = null;
    let raf = 0;
    const onFrame = (e: { detail: { frame: number } }) => {
      playhead[id] = e.detail.frame / fps;
      pending = e.detail.frame;
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (pending !== null) setFrame(pending);
        });
    };
    p.addEventListener("frameupdate", onFrame);
    p.addEventListener("seeked", onFrame);
    return () => {
      cancelAnimationFrame(raf);
      p.removeEventListener("frameupdate", onFrame);
      p.removeEventListener("seeked", onFrame);
    };
  }, [player, mountKey, id, fps]);

  const total = frames / fps;
  const outAt = beats.find((b) => b.kind === "out")?.at;
  const gone = outAt ?? total;
  const problem = (b: Beat) =>
    b.kind === "out" ? "" : b.at >= (frames - 1) / fps ? "starts after the end" : outAt !== undefined && b.at >= outAt ? "starts during the out animation" : "";
  const late = beats.filter((b) => problem(b));
  const seek = (t: number) => player.current?.seekTo(Math.min(frames - 1, Math.max(0, Math.round(t * fps))));
  seekers[id] = (t: number) => {
    player.current?.pause();
    seek(t);
  };
  const begin = (b: Beat, part: BeatPart) => () => edit(b, part);
  const can = (b: Beat, part: BeatPart) => canEdit(b, part);
  const nameOf = (b: Beat) => b.key ?? b.id ?? b.endKey ?? `${b.kind}:${b.label}`;

  const startMarker = (b: Beat, what: string): TlHandle[] =>
    can(b, "start") ? [{ key: `${nameOf(b)}:start`, name: b.label, at: b.at, title: `${secs(b.at)} · ${what}. Drag to change when it starts; its end stays where it is`, begin: begin(b, "start") }] : [];
  const endMarker = (b: Beat, at: number, what: string): TlHandle[] =>
    can(b, "end") ? [{ key: `${nameOf(b)}:end`, name: b.label, at, title: `${secs(at)} · ${what}. Drag to change when it ends; its start stays where it is`, begin: begin(b, "end") }] : [];
  const inside = (b: Beat): Pick<TlBar, "begin" | "title" | "name"> => ({
    name: b.label,
    begin: can(b, "move") ? begin(b, "move") : undefined,
    title: `${b.label}${can(b, "move") ? ". Drag to move it, keeping its length" : ""}`,
  });

  // Only when something changes: playing, the only thing moving is the playhead.
  const rows = useMemo(() => {
    const shown = only ? beats.filter(only) : beats;
    const lanes = new Map<string, Beat[]>();
    const single: Beat[] = [];
    for (const b of shown) {
      if (b.lane) lanes.set(b.lane, [...(lanes.get(b.lane) ?? []), b]);
      else single.push(b);
    }
    const out: TlRow[] = [];
    // A lane: one bar after another on one row (the slides of a full-screen slide).
    for (const [name, list] of lanes) {
      out.push({
        key: `lane:${name}`,
        name,
        late: list.some((b) => problem(b)),
        bars: list.map((b, i) => ({
          key: nameOf(b),
          from: b.at,
          to: b.until ?? gone,
          colour: i % 2 ? "#267f73" : "#2f9e8f",
          label: b.label,
          ...inside(b),
        })),
        handles: list.flatMap((b) => [...startMarker(b, b.label), ...endMarker(b, b.until ?? gone, b.label)]),
      });
    }
    // Everything else gets a row: its time on screen, solid while it's in its own time.
    const rest = single.filter((b) => b.kind !== "out").sort((a, b) => a.at - b.at);
    const names = rest.map(nameOf).sort().join("\n");
    if (rowOrder.current.names !== names) rowOrder.current = { names, rank: new Map(rest.map((b, i) => [nameOf(b), i])) };
    const { rank } = rowOrder.current;
    rest.sort((a, b) => (rank.get(nameOf(a)) ?? 0) - (rank.get(nameOf(b)) ?? 0));
    for (const b of rest) {
      const to = b.until ?? gone;
      const own = b.doneAt ?? b.until;
      const solid = Math.min(to, own ?? b.at + COMES_IN);
      const bars: TlBar[] = [{ key: "stays", from: b.at, to, colour: KIND_COLOUR[b.kind], opacity: own === to ? 1 : 0.35, ...inside(b) }];
      if (solid < to) bars.push({ key: "in", from: b.at, to: solid, colour: KIND_COLOUR[b.kind] });
      const why = problem(b);
      out.push({
        key: nameOf(b),
        name: b.label,
        title: `${b.label}${why ? ` (${why})` : ""}`,
        late: !!why,
        bars,
        handles: [...startMarker(b, b.label), ...endMarker(b, own ?? to, b.label)],
      });
    }
    for (const b of single.filter((x) => x.kind === "out")) {
      out.push({
        key: "out",
        name: b.label,
        bars: [{ key: "out", from: b.at, to: total, colour: KIND_COLOUR.out, ...inside(b) }],
        handles: startMarker(b, b.label),
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beats, total, canEdit, edit, only]);

  const notes = (
    <>
      {note && <p className="beats-note">{note}</p>}
      {late.length > 0 && (
        <p className="beats-warn">
          {late.length === 1 ? "1 thing" : `${late.length} things`} won't be seen in full:{" "}
          {late.map((b) => `${b.label} (${secs(b.at)}, ${problem(b)})`).join("; ")}. Lengthen the graphic or start {late.length === 1 ? "it" : "them"} earlier.
        </p>
      )}
    </>
  );

  return (
    <div className="beats-wrap">
      <TimelineView
        rows={rows}
        span={total}
        seconds={frame / fps}
        snap={1 / fps}
        onSeek={seek}
        folded={folded}
        marks={(only ? beats.filter(only) : beats).map((b, i) => ({ key: `${nameOf(b)}:${i}`, at: b.at, title: `${secs(b.at)} · ${b.label}`, late: !!problem(b) }))}
        head={
          foldable ? (
            <button
              className="tl-fold"
              aria-expanded={!folded}
              title={folded ? "Show the timeline" : "Fold the timeline, to make the preview larger"}
              onClick={() => {
                storage.set(TIMELINE_KEY, folded ? null : "1");
                setFolded(!folded);
              }}
            >
              <span className="caret">{folded ? "▸" : "▾"}</span> Timeline
            </button>
          ) : undefined
        }
        onMoved={(label, from) => {
          setNote(`${label}: moved from ${secs(from)}. Undo puts it back.`);
          clearTimeout(noteTimer.current);
          noteTimer.current = setTimeout(() => setNote(""), 6000);
        }}
      />
      {notesIn ? createPortal(notes, notesIn) : notes}
    </div>
  );
};
