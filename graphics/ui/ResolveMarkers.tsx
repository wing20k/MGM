// Timings from Resolve markers: the editor plays the video in Resolve and presses M
// where each thing should appear, parks the playhead where the graphic starts, and
// this reads the markers from there on and gives them to the graphic's things in
// order. The last marker can be where it ends, and on graphics whose first thing is
// there from the start (carousel, full-screen slide), the first marker can be where
// it starts. Afterwards it offers to remove the markers it used.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { durationInFrames, GRAPHICS, type GraphicType, hasContent, markKeys } from "../src/mgm/registry";
import { bulletKey, type FullSlideProps, panelImageKey, remadeAt, remadeBullets, remadeTimes, sidePanelBullets, sidePanelImageTimes, sidePanelTimes, slidePlan, type SlideText } from "../src/mgm/templates";
import { carouselPlan, type CarouselProps } from "../src/mgm/carousel";
import { timelinePoints, type TimelineProps, timelinesOf, timelineTimes } from "../src/mgm/timeline";
import { quotesOf, type QuoteProps } from "../src/mgm/quote";
import { isKineticStyle } from "../src/mgm/framed";
import { hasIn } from "../src/mgm/shared";
import { type Era, MAX_ERAS } from "../src/mgm/eras";
import { type Extra, extraName, extraTimes, PINNABLE } from "../src/mgm/extras";
import { inTurn, listTimes, markedAt, setMarks, short, turnGap } from "../src/mgm/beats";
import { areaStart } from "../src/mgm/layouts";
import { formatStat, type Stat, statsEnd } from "../src/mgm/stats";
import { maxPictures } from "../src/mgm/pictures";
import { lineDuration, lineTimes, MOVES, type RebuiltProps, type Step, stepAt, stepDuration, stepLabel, stepLines, wordLines } from "../src/mgm/rebuilt";
import { parseTable, tablesOf, type TableProps } from "../src/mgm/table";
import { chartLabels, type ChartProps, type ChartSpec, chartSpecs, chartsInTurn, chartTurns, parseChartSeries, rowsOneByOne } from "../src/mgm/chart";
import { beatsOf, FromPlayhead } from "./Beats";
import { Segmented, Slider } from "./controls";
import { api, type Props, storage, useFeatures } from "./api";
import { SaidTranscript } from "./SaidTranscript";
import { SAID_HOLD } from "./stays";
import { cleanSaid, endOf, type MatchHow, matchSaid, readLines, sentenceStart, type SaidWord, SLIDE_MATCH, slideKeys } from "./transcriptMatch";
import { type CanTranscribe, Transcribing } from "./Transcribe";
import { decodeMarkers, FILE_FPS, guessFps, readMarkersFile } from "./markersFile";
import { usePremiere } from "./premiere";
import { OwnMarkers } from "./OwnMarkers";

// `seconds`: where it is on Premiere's sequence (6 Dec 2026), for placing there and removing it.
export type Marker = { at: number; frame: number; colour: string; name: string; seconds?: number };
type Read = { timeline: { id: string; name: string } | null; project: { name: string } | null; markers: Marker[]; playhead: number };

// One line of the list: a thing, the marker it gets (if any) and where it ends up.
// `first`: the thing that's there from the start, which takes no marker; `follows`: one that
// starts as the thing before it ends, so moves with it and takes no marker either.
// `said`: the words to find in what's said, when they aren't the label (a slide's own words), and `how` loosely; a row
// outside the first list is timed from what's said only when it has `said` (a line revealed on a slide).
export type Row = { label: string; marker: Marker | null; at: number; group?: string; first?: boolean; follows?: boolean; said?: string; how?: MatchHow };
type Plan = { rows: Row[]; patch: Props };
export type Target = {
  hint: string; // "each bullet should appear"
  per: string; // how many markers it takes: "one for each bullet"
  first?: string; // the thing there from the start ("Image 1"), if there is one
  // The kinds of thing markers can time, each from its own colour; the first takes
  // all the other markers unless it's given one colour.
  groups: { key: string; label: string }[];
  noOut?: string; // why the last marker can't be where it ends
  // From what's said: whether a row that isn't found keeps its own time after the one before (a slide's length) rather
  // than the graphic's gap.
  ownGaps?: boolean;
  plan: (marks: Marker[][], out: Marker | null) => Plan;
};

const secs = (t: number) => `${t.toFixed(2)} s`;
/** A time on the timeline. */
const clock = (t: number) => `${Math.floor(t / 60)}:${(Math.floor((t % 60) * 10) / 10).toFixed(1).padStart(4, "0")}`;
const SAID_HOLD_KEY = "mgm.saidHold"; // a new name (27 Dec 2026), as the old one kept the 1.5 s everyone started with
/** From what's said, the graphic starts this long before the first thing found. */
const SAID_LEAD = 1;
const SAID_EARLY = 0.3;
const r2 = (v: number) => Math.round(v * 100) / 100;
export const lengthOf = (props: Props) => durationInFrames(props as never) / (props.fps ?? 30);

/** How long the out animation lasts: from its start to the graphic's end (0 without one). */
const afterOut = (props: Props) => {
  const out = beatsOf("main").find((b) => b.id === "out");
  return out ? lengthOf(props) - out.at : 0;
};

/**
 * For graphics with a length of their own: ends it on `out`, its out animation done by then
 * (22 Dec 2026: until then the out animation started there), or else makes it long enough for the last thing to be seen (in, two
 * seconds, then out).
 */
const fitLength = (props: Props, patch: Props, lastAt: number | undefined, out: Marker | null): Props => {
  if (out) return { ...patch, durationInSeconds: r2(out.at) };
  const need = lastAt === undefined ? 0 : Math.ceil((lastAt + 3) * 10) / 10;
  return need > (props.durationInSeconds ?? 10) ? { ...patch, durationInSeconds: need } : patch;
};

/**
 * A run where each thing comes a wait after the one before (timeline points, eras
 * and their events): the waits that put each marked thing on its marker (or as
 * close as a wait of nothing allows). Things after the markers keep their waits.
 */
const chain = (waits: number[], at: number[], marks: Marker[]) => {
  let shift = 0;
  return waits.map((w, i) => {
    if (!marks[i]) return { wait: w, at: at[i] + shift, own: false };
    const wait = r2(Math.max(0, w + marks[i].at - (at[i] + shift)));
    shift += wait - w;
    return { wait, at: at[i] + shift, own: true };
  });
};

/**
 * The things with times of their own (`revealTimes`) in the types that have them,
 * in order: stats, pop-up box lines, the first table's rows or columns, the first
 * chart's bars (or when it grows), and the start of a quote or kinetic text.
 */
export const revealLabels = (type: GraphicType, props: Props): string[] => {
  if (type === "stats") return (props.stats ?? []).slice(0, 3).map((s: Stat) => `${formatStat(s, s.value)} ${s.label}`.trim());
  if (type === "popupBox") return (props.text ?? "").split("\n").filter((l: string) => l.trim());
  if (type === "quote") return ["The quote starts"];
  if (type === "pictures") {
    const pics = (props.pictures ?? []).slice(0, maxPictures(props));
    if (!pics.length) return [];
    if (props.comeIn !== "turn") return ["The pictures"];
    return pics.map((_: string, i: number) => `Picture ${i + 1}${(props.captions?.[i] ?? "").trim() ? `: ${props.captions[i].trim()}` : ""}`);
  }
  if (type === "framed") return ["The text starts"];
  if (type === "table") {
    const p = props as TableProps;
    const rows = parseTable(tablesOf(p)[0].dataText);
    const reveal = p.reveal ?? "rows";
    if (reveal === "all") return rows.length ? ["The table"] : [];
    if (reveal === "rows") return rows.map((r) => r.join(" · "));
    const cols = Math.max(0, ...rows.map((r) => r.length));
    const headsFirst = (p.header ?? true) && (p.headerFirst ?? false);
    return [...(headsFirst ? ["The headings"] : []), ...Array.from({ length: cols }, (_, c) => rows[0]?.[c] || `Column ${c + 1}`)];
  }
  if (type === "chart") {
    const spec = { ...props, ...chartSpecs(props as ChartProps)[0] } as ChartProps;
    const kind = spec.chartType ?? "bar";
    if (kind === "stat") return [spec.title || "The stat"];
    if (kind === "picture") return spec.image ? ["The picture"] : [];
    // With several series, every label, as the chart draws them (bars one by one go a label's group at a time);
    // a range chart's rows.
    const labels = chartLabels(spec);
    if (!labels.length) return [];
    if (rowsOneByOne(kind, spec.grow)) return labels.map((l, i) => l || `${kind === "range" ? "Row" : "Bar"} ${i + 1}`);
    return [`${spec.title || "The chart"} grows`];
  }
  return [];
};

/** The gap after a thing with a time of its own, for the ones after it without one. */
const revealGap = (type: GraphicType, props: Props) => {
  if (type === "stats") {
    // One after another, the ones after a marker without one share the time evenly, as in the graphic.
    const n = Math.min(3, (props.stats ?? []).length);
    return inTurn(props, n) ? turnGap(n, areaStart(props.layout ?? "full", props.animation), statsEnd(props, props.durationInSeconds)) : (props.stagger ?? 0.8);
  }
  if (type === "popupBox") return props.stagger ?? 0;
  if (type === "table") return props.stagger ?? 0.6;
  if (type === "pictures") return props.comeIn === "turn" ? (props.between ?? 0.8) : 0;
  if (type === "chart") {
    const n = revealLabels(type, props).length;
    return n ? (props.growSeconds ?? 2) / n : 0;
  }
  return 0;
};


/**
 * The things added with Add another (a second table, timeline or chart, more quotes or
 * statements): after the first one's markers, a marker each gives it a start of its own
 * (`at`), which stays put whatever happens before it. `noun` names them in the hint.
 */
const extrasOf = (type: GraphicType, props: Props): { noun: string; verb?: string; labels: string[]; said?: string[]; at: number[]; patch: (marks: Marker[]) => Props } | null => {
  const beats = beatsOf("main");
  const beatAt = (j: number, own?: number | null) => (typeof own === "number" ? own : (beats.find((b) => b.id === `more${j}`)?.at ?? 0));
  const more: { at?: number | null }[] = props.more ?? [];
  // `lead`: how long after its start the thing a marker shows comes in (a timeline's first point).
  const toMore = (count: number, lead: (j: number) => number = () => 0) => (marks: Marker[]) =>
    marks.some(Boolean) ? { more: more.map((m, j) => (j < count && marks[j] ? { ...m, at: r2(Math.max(0, marks[j].at - lead(j))) } : m)) } : {};
  if (type === "table") {
    const extra = tablesOf(props as TableProps).slice(1);
    return extra.length ? { noun: "other table", labels: extra.map((t, j) => `Table ${j + 2}${t.heading?.trim() ? `: ${short(t.heading, 40)}` : ""}`), at: extra.map((t, j) => beatAt(j, t.at)), patch: toMore(extra.length) } : null;
  }
  if (type === "quote") {
    const extra = quotesOf(props as QuoteProps).slice(1);
    return extra.length ? { noun: "other quote", labels: extra.map((q, j) => `Quote ${j + 2}: ${short(q.quote, 40)}`), said: extra.map((q) => q.quote), at: extra.map((_, j) => beatAt(j, more[j]?.at)), patch: toMore(extra.length) } : null;
  }
  if (type === "timeline") {
    // A marker is where its first point comes in: its heading's gap and the line's start after its start.
    const extra = timelinesOf(props as TimelineProps).slice(1);
    const lead = (j: number) => (extra[j].heading?.trim() ? 0.4 : 0.1) + (timelineTimes({ ...props, points: extra[j].points, pointsText: undefined }).at[0] ?? 0);
    return extra.length
      ? {
          noun: "other timeline",
          verb: "'s first point should come in",
          labels: extra.map((t, j) => `Timeline ${j + 2}: ${short(t.points[0] ? `${t.points[0].date} ${t.points[0].label}` : (t.heading ?? ""), 40)}`),
          at: extra.map((_, j) => beatAt(j)),
          patch: toMore(extra.length, lead),
        }
      : null;
  }
  if (type === "framed" || type === "kinetic") {
    // Statements: only a statement has more than one (Kinetic's styles are statements).
    // Lines after the first, all of the graphic's kind (one with no kind, from before, only on a statement).
    const kind = type === "kinetic" || isKineticStyle(props.style) ? "statement" : (props.kind ?? "statement");
    const name = ({ statement: "Statement", keyTerm: "Term", question: "Question", section: "Title" } as Record<string, string>)[kind] ?? "Statement";
    const list = more
      .map((m, j) => ({ m: m as { text?: string; at?: number | null; kind?: string }, j }))
      .filter((x) => x.m.text?.trim() && (x.m.kind || kind === "statement"));
    if (!list.length) return null;
    return {
      noun: `other ${name.toLowerCase()}`,
      labels: list.map((x) => `${name} ${x.j + 2}: ${short(x.m.text ?? "", 40)}`),
      said: list.map((x) => x.m.text ?? ""),
      at: list.map((x) => beatAt(x.j, x.m.at)),
      patch: (marks) => (marks.some(Boolean) ? { more: more.map((m, j) => { const k = list.findIndex((x) => x.j === j); return k >= 0 && marks[k] ? { ...m, at: r2(marks[k].at) } : m; }) } : {}),
    };
  }
  if (type === "chart") {
    const specs = chartSpecs(props as ChartProps);
    if (specs.length < 2) return null;
    const start = (hasIn(props.animation) ? 0.3 : 0) + (props.title?.trim() ? 0.3 : 0);
    // In turn, each starts when the one before goes.
    const turns = chartsInTurn(props as ChartProps) ? chartTurns(props as ChartProps, props.durationInSeconds) : null;
    // A marker is where it shows: its bars start growing (or its stat or picture comes in), a moment after its start.
    const lead = (c: ChartSpec) => {
      const kind = c.chartType ?? "bar";
      const titled = !!c.title?.trim();
      return kind === "stat" ? (titled ? 0.3 : 0) : kind === "picture" ? (props.revealDelay ?? 0.3) : titled ? 0.4 : 0.1;
    };
    return {
      noun: "other chart",
      labels: specs.slice(1).map((c, j) => `Chart ${j + 2}${c.title?.trim() ? `: ${short(c.title, 40)}` : ""}`),
      at: specs.slice(1).map((c, j) => (turns ? turns[j + 1] : typeof c.at === "number" ? c.at : start + (j + 1) * (props.stagger ?? 0.6)) + lead(c)),
      patch: (marks) => (marks.some(Boolean) ? { charts: specs.map((c, i) => (i && marks[i - 1] ? { ...c, at: r2(Math.max(0, marks[i - 1].at - lead(c))) } : c)) } : {}),
    };
  }
  return null;
};

/** Adds the extras' rows and times to a plan, from the markers after the first one's. */
const withExtras = (type: GraphicType, props: Props, base: Plan, marks: Marker[], out: Marker | null): Plan => {
  const ex = extrasOf(type, props);
  if (!ex) return base;
  const rows: Row[] = ex.labels.map((label, j) => ({ label, marker: marks[j] ?? null, at: marks[j] ? r2(marks[j].at) : ex.at[j], ...(ex.said ? { said: ex.said[j] } : {}) }));
  const all = [...base.rows, ...rows];
  return { rows: all, patch: fitLength(props, { ...base.patch, ...ex.patch(marks) }, Math.max(...all.map((r) => r.at)), out) };
};
/** The hint's words for them: ", then where each other table should start". */
const extrasHint = (type: GraphicType, props: Props) => {
  const ex = extrasOf(type, props);
  return ex ? { hint: `, then where ${ex.labels.length === 1 ? `the ${ex.noun}` : `each ${ex.noun}`}${ex.verb ?? " should start"}`, per: `, then one for ${ex.labels.length === 1 ? `the ${ex.noun}` : `each ${ex.noun}`}` } : { hint: "", per: "" };
};

/**
 * Extras on the frame, in the order they come in, each started on its marker and keeping its length: their rows, and
 * `itemTimes` (from `times`) with their new starts. Ends: when each now goes (2 s after it comes in, if it stays).
 */
const timeExtras = (props: Props, list: Extra[], marks: Marker[], times: Props["itemTimes"], group?: string) => {
  const seconds = props.durationInSeconds ?? 8;
  const timed = list.map((e) => ({ e, ...extraTimes(e, props.itemTimes, seconds, props.animation) })).sort((a, b) => a.at - b.at);
  const at = timed.map((x, i) => (marks[i] ? r2(marks[i].at) : x.at));
  const rows: Row[] = timed.map((x, i) => ({ label: short(extraName(x.e), 50), marker: marks[i] ?? null, at: at[i], ...(group ? { group } : {}) }));
  const itemTimes = { ...(times ?? {}) };
  timed.forEach((x, i) => {
    if (!marks[i]) return;
    const own = props.itemTimes?.[x.key]?.until;
    itemTimes[x.key] = { at: at[i], ...(typeof own === "number" ? { until: r2(own + at[i] - x.at) } : {}) };
  });
  const ends = timed.map((x, i) => (typeof props.itemTimes?.[x.key]?.until === "number" ? props.itemTimes[x.key].until + at[i] - x.at : at[i] + 2));
  return { rows, itemTimes, ends, used: marks.slice(0, timed.length).some(Boolean) };
};

/** The extras a graphic draws on its frame (not those pinned to a slide or image). */
const frameExtras = (type: GraphicType, props: Props): Extra[] =>
  (Array.isArray(props.extras) ? (props.extras as Extra[]) : []).filter((e) => !(PINNABLE.has(type) && typeof e.slide === "number"));

/** The lines a graphic has on screen that could be read out: it stays until the last of them has been. */
export const linesOf = (type: GraphicType, props: Props): string[] => {
  const rows = (t: unknown) => String(t ?? "").split("\n");
  const lines =
    type === "framed" || type === "kinetic" ? [props.text, ...(props.more ?? []).map((m: Props) => m.text)]
    : type === "quote" ? quotesOf(props as QuoteProps).map((q) => q.quote)
    : type === "sidePanel" ? [props.heading, ...(props.bullets ?? [])]
    : type === "popupBox" ? rows(props.text)
    : type === "rebuilt" ? (props.pieces ?? []).flatMap((q: Props) => (q.kind === "text" ? rows(q.text) : []))
    : type === "fullSlide" ? (props.slideWords ?? []).flatMap(rows)
    : [];
  return lines.filter((l: unknown): l is string => typeof l === "string" && !!l.trim()).map((l: string) => l.replace(/[*]/g, "").replace(/\s+/g, " "));
};
/** Its way out, after it's stayed `SAID_HOLD` once the last word's been said. */
export const SAID_OUT = 0.6;
/** `patch`, long enough for `end` (when the last word's been said). Text that's read out goes then too, if it was longer. */
export const readFully = (type: GraphicType, props: Props, patch: Props, end: number | null, lastAt = 0, hold = SAID_HOLD): Props => {
  if (end === null || type === "fullSlide" || type === "carousel") return patch;
  const need = Math.ceil((end + hold + SAID_OUT) * 10) / 10;
  const own = type === "quote" || type === "framed" || type === "kinetic";
  const now = patch.durationInSeconds ?? props.durationInSeconds ?? 8;
  return own ? { ...patch, durationInSeconds: Math.max(need, r2(lastAt + 2)) } : need > now ? { ...patch, durationInSeconds: need } : patch;
};

/**
 * What markers can time in a graphic, and how. Null: nothing in this type (yet). Extras on the frame (16 Nov 2026) are a
 * group of their own, in a colour of their own, on every graphic; on one with nothing else to time, they take all the
 * markers. The Callout graphic times its extras itself.
 */
/**
 * From what's said (21 Nov 2026, the start from 23 Nov): a time for each row of the first list, and each of another
 * list's that has words of its own, in time order, up to the last found. A row not found follows on (`ownGaps`: by its
 * own time; else the graphic's gap), and one before the first found comes that much before it. The graphic starts
 * `SAID_LEAD` before the earliest, wherever the playhead was: `shift` is how far after the playhead, already taken off
 * the times. `list` is the row's list, `row` its place among the plan's rows. `pins`: words chosen for a row by hand (by its
 * place in `times`). `startAt`: where the graphic starts, when that was chosen too; anything said before it is there as it starts. `end`: when the last line that's read out has been, or null. `read`: the lines that are, and when each has been.
 */
export const saidTimes = (type: GraphicType, props: Props, target: Target, words: SaidWord[], pins: Record<number, [number, number]> = {}, startAt: number | null = null) => {
  const base = target.plan(target.groups.map(() => []), null);
  const listOf = (r: Row) => (target.groups.length < 2 ? 0 : Math.max(0, target.groups.findIndex((g) => g.label === r.group)));
  const rows = base.rows
    .filter((r) => !r.first && !r.follows && (listOf(r) === 0 || r.said))
    .map((r, i) => ({ r, i }))
    .sort((a, b) => a.r.at - b.r.at || a.i - b.i)
    .map((x) => x.r);
  const opening = base.rows.find((r) => r.first);
  const found = matchSaid(rows.map((r, i) => ({ text: (r.said ?? r.label).replace(/[*]/g, ""), how: r.how, pin: pins[i] })), words, { before: opening?.said ?? opening?.label });
  const last = found.reduce((k, m, i) => (m ? i : k), -1);
  const firstFound = found.findIndex(Boolean);
  const gap = Math.max(0.5, revealGap(type, props));
  // How far after the one before a row comes when it isn't found.
  const after = (i: number) => (target.ownGaps ? rows[i].at - (i ? rows[i - 1].at : 0) : i ? gap : 0);
  const times: { at: number; phrase: string | null; list: number }[] = [];
  let prev = 0;
  for (let i = 0; i <= last; i++) {
    const m = found[i];
    let back = 0;
    for (let k = i + 1; k <= firstFound; k++) back += after(k);
    const at = m ? m.at : i < firstFound ? Math.max(0, found[firstFound]!.at - back) : prev + after(i);
    prev = at;
    times.push({ at, phrase: m?.phrase ?? null, list: listOf(rows[i]) });
  }
  const shift = startAt !== null ? r2(startAt) : times.length ? r2(Math.max(0, Math.min(...times.map((t) => t.at)) - SAID_LEAD)) : 0;
  const first = found.find(Boolean);
  // Looked for from a second before the first thing found, wherever the graphic starts: a line is only read out if it's said near the one before.
  const near = first ? first.at - SAID_LEAD : 0;
  const read = first
    ? readLines(linesOf(type, props), words.filter((w) => w.at >= first.at - 0.05).map((w) => ({ ...w, at: w.at - near, end: endOf(w) - near })))
        .map((l) => ({ ...l, until: l.until + near - shift }))
        .filter((l) => l.until > 0)
    : [];
  const ends = [...found.flatMap((m) => (m?.end !== undefined ? [m.end - shift] : [])), ...read.map((l) => l.until)].filter((t) => t > 0);
  // Text takes a moment to draw on, so it starts that much before its first word.
  const early = type === "framed" || type === "quote" ? SAID_EARLY : 0;
  return {
    shift,
    end: ends.length ? r2(Math.max(...ends)) : null,
    read,
    rows: rows.map((r) => ({ label: r.label, said: r.said, row: base.rows.indexOf(r) })),
    found: found.map((m, i) => (m ? { ...m, list: listOf(rows[i]) } : null)),
    times: times.map((t) => ({ ...t, at: r2(Math.max(0, t.at - shift - early)) })),
  };
};

/**
 * The plan from what's said: `lists` as markers, and `out`, where it's gone by when the word it goes after was chosen
 * (26 Dec 2026). Without one, it stays until what's read out has been (`read`, and `hold` more). With nothing timed, only
 * its length changes, so times set by hand stay.
 */
export const saidPlan = (type: GraphicType, props: Props, target: Target, lists: Marker[][], read: number | null, out: Marker | null, hold = SAID_HOLD): Plan => {
  const slides = type === "fullSlide" || type === "carousel"; // as long as their slides or images
  const planned = target.plan(lists, out);
  if (!slides && !lists.some((l) => l.length)) return { rows: planned.rows, patch: out ? { durationInSeconds: out.at } : {} };
  // Its extras or callouts have ends of their own, but the graphic still goes where it's told.
  if (out) return slides ? planned : { ...planned, patch: { ...planned.patch, durationInSeconds: out.at } };
  return target.noOut ? planned : { ...planned, patch: readFully(type, props, planned.patch, read, Math.max(0, ...planned.rows.map((r) => r.at)), hold) };
};

/** For what's said: a graphic of pictures or callouts has nothing to listen for, so each waits for its word to be chosen. */
export const saidTarget = (type: GraphicType, target: Target | null): Target | null =>
  target && NO_WORDS.has(type)
    ? { ...target, ownGaps: true, plan: (marks, out) => { const p = target.plan(marks, out); return { ...p, rows: p.rows.map((r) => ({ ...r, said: r.said ?? "" })) }; } }
    : target;

export const markerTargets = (type: GraphicType, props: Props): Target | null => {
  const own = ownTargets(type, props);
  const base = type === "chart" && own ? chartGroups(props, own) : own;
  const extras = type === "callout" ? [] : frameExtras(type, props);
  if (!extras.length) return base;
  // Graphics whose length is their slides' or images' times aren't lengthened for an extra.
  const ownLength = type !== "fullSlide" && type !== "carousel";
  const lengthen = (patch: Props, ends: number[], out: Marker | null) => (ownLength ? fitLength({ ...props, ...patch }, patch, Math.max(...ends) - 3, out) : patch);
  if (!base)
    return {
      hint: "each extra should come in",
      per: "one for each extra",
      noOut: "Each extra has its own end, so a last marker isn't needed.",
      groups: [{ key: "main", label: "Extras" }],
      plan: ([m]) => {
        const x = timeExtras(props, extras, m, props.itemTimes);
        return { rows: x.rows, patch: x.used ? lengthen({ itemTimes: x.itemTimes }, x.ends, null) : {} };
      },
    };
  const first = base.groups[0].label;
  return {
    ...base,
    hint: `${base.hint} (and, in another colour, each extra should come in)`,
    groups: [...base.groups, { key: "extras", label: "Extras" }],
    plan: (lists, out) => {
      const own = base.plan(lists.slice(0, base.groups.length), out);
      const x = timeExtras(props, extras, lists[base.groups.length] ?? [], own.patch.itemTimes ?? props.itemTimes, "Extras");
      // With a group of their own now, the graphic's rows say whose they are.
      const rows = [...own.rows.map((r) => (r.group ? r : { ...r, group: first })), ...x.rows];
      return { rows, patch: x.used ? lengthen({ ...own.patch, itemTimes: x.itemTimes }, x.ends, out) : own.patch };
    },
  };
};

/**
 * A chart's highlights and its columns' changes (one after another), each from markers of their own colour (22 Nov
 * 2026): a highlight's time is `chart:<n>:highlight` (and it's then lit at its own time), a column's `chart:<n>:set:<s>`.
 * Added as groups after the chart's own, so the bars' times are untouched.
 */
const chartGroups = (props: Props, base: Target): Target => {
  const specs = chartSpecs(props as ChartProps);
  const lit = specs.flatMap((s, n) => (s.highlight || (n === 0 && !props.charts?.length && props.highlight) ? [{ n, label: String(s.highlight ?? props.highlight) }] : []));
  const changes = specs.flatMap((s, n) => {
    const set = (s.setsInTurn ?? (n === 0 && !props.charts?.length ? props.setsInTurn : false)) && (s.chartType ?? props.chartType ?? "bar") === "bar" ? parseChartSeries(s.dataText ?? props.dataText) : null;
    return set && set.names.length > 1 ? set.names.slice(1).map((name, c) => ({ n, c: c + 1, name })) : [];
  });
  if (!lit.length && !changes.length) return base;
  const groups = [...base.groups, ...(lit.length ? [{ key: "highlight", label: "Highlight" }] : []), ...(changes.length ? [{ key: "columns", label: "Column changes" }] : [])];
  const several = specs.length > 1;
  // Without a marker, each keeps the time it has (as the preview's timeline shows it).
  const beats = beatsOf("main");
  const nowAt = (key: string) => beats.find((b) => b.key === key)?.at ?? 0;
  return {
    ...base,
    hint: `${base.hint}, and, in ${lit.length && changes.length ? "other colours" : "another colour"}, ${[lit.length ? "when the highlight comes on" : "", changes.length ? "when the bars move to each next column" : ""].filter(Boolean).join(" and ")}`,
    groups,
    plan: (lists, out) => {
      const own = base.plan(lists.slice(0, base.groups.length), out);
      const hMarks = lit.length ? (lists[base.groups.length] ?? []) : [];
      const cMarks = changes.length ? (lists[base.groups.length + (lit.length ? 1 : 0)] ?? []) : [];
      let itemTimes: Props["itemTimes"] = { ...((own.patch.itemTimes ?? props.itemTimes) || {}) };
      const rows: Row[] = own.rows.map((r) => (r.group ? r : { ...r, group: base.groups[0].label }));
      const timed = new Set<number>();
      lit.forEach((h, i) => {
        const m = hMarks[i];
        if (m) {
          itemTimes = { ...itemTimes, [`chart:${h.n}:highlight`]: { at: r2(m.at) } };
          timed.add(h.n);
        }
        rows.push({ label: `Highlight: ${short(h.label, 30)}${several ? ` (chart ${h.n + 1})` : ""}`, marker: m ?? null, at: m ? r2(m.at) : nowAt(`chart:${h.n}:highlight`), group: "Highlight" });
      });
      changes.forEach((c, i) => {
        const m = cMarks[i];
        if (m) itemTimes = { ...itemTimes, [`chart:${c.n}:set:${c.c}`]: { at: r2(m.at) } };
        rows.push({ label: `Column: ${short(c.name, 30)}${several ? ` (chart ${c.n + 1})` : ""}`, marker: m ?? null, at: m ? r2(m.at) : nowAt(`chart:${c.n}:set:${c.c}`), group: "Column changes" });
      });
      if (!timed.size && !cMarks.length) return { rows, patch: own.patch };
      // A highlight timed by a marker comes on at its own time.
      const charts = props.charts?.length ? { charts: props.charts.map((s: Props, n: number) => (timed.has(n) ? { ...s, highlightAt: "time" } : s)) } : timed.has(0) ? { highlightAt: "time" } : {};
      const ends = rows.map((r) => r.at);
      return { rows, patch: fitLength(props, { ...own.patch, ...charts, itemTimes }, ends.length ? Math.max(...ends) : undefined, out) };
    },
  };
};

/** What markers time in each graphic itself, before its extras. */
const ownTargets = (type: GraphicType, props: Props): Target | null => {
  const beats = beatsOf("main");
  const beatAt = (id: string) => beats.find((b) => b.id === id)?.at;

  if (type === "sidePanel") {
    const bullets = sidePanelBullets(props as never);
    const images: string[] = props.panelImages ?? [];
    const main = images.length ? "Text and images" : "Bullets";
    return {
      hint: images.length ? "each line of text and then each image should appear (or mark the images in a colour of their own)" : "each bullet should appear",
      per: images.length ? "one for each line of text and each image" : "one for each bullet",
      groups: [{ key: "main", label: main }, ...(images.length ? [{ key: "images", label: "Images" }] : [])],
      plan: ([m, own = []], out) => {
        // In one colour they go down the panel: the text, then the images.
        const imageMarks = own.length ? own : m.slice(bullets.length);
        const times = m.slice(0, bullets.length).map((x) => r2(x.at));
        const imageTimes = images.map((_, i) => (imageMarks[i] ? r2(imageMarks[i].at) : (markedAt(props.itemTimes, panelImageKey(i)) ?? null)));
        let itemTimes = times.length ? setMarks(props.itemTimes, bulletKey, times, "bullet:") : props.itemTimes;
        if (images.length) itemTimes = setMarks(itemTimes, panelImageKey, imageTimes, "image:");
        const all = sidePanelTimes(bullets.length, { ...props, itemTimes } as never).at;
        const imageAt = sidePanelImageTimes({ ...props, itemTimes } as never);
        const rows: Row[] = [
          ...bullets.map((b, i): Row => ({ label: short(b, 50), marker: m[i] ?? null, at: all[i], group: main, said: b })),
          ...images.map((_, i): Row => ({ label: `Image ${i + 1}`, marker: imageMarks[i] ?? null, at: imageAt[i], group: own.length ? "Images" : main })),
        ];
        const patch: Props = times.length || images.length ? { itemTimes } : {};
        return { rows, patch: fitLength(props, patch, rows.length ? Math.max(...rows.map((r) => r.at)) : undefined, out) };
      },
    };
  }

  if (type === "fullSlide") {
    const plan0 = slidePlan(props as FullSlideProps);
    const n = plan0.slides.length;
    // The extras pinned to slides (callouts until 15 Nov 2026), each starting on a marker of its own colour. A slide
    // remade from its words (25 Nov 2026) has its bullets there instead of its picture's reveals.
    const pinned: Extra[] = (props.extras ?? []).filter((e: Extra) => typeof e.slide === "number" && e.slide < n && !(e.kind === "reveal" && remadeAt(props, e.slide)));
    type OnSlide = { e: Extra; at: number } | { bullet: number; text: string; at: number };
    const onSlide = (s: number): OnSlide[] => {
      const st = remadeAt(props, s);
      const times = remadeTimes(st);
      return [
        ...pinned.filter((e) => e.slide === s).map((e) => ({ e, at: e.at ?? 0.5 })),
        ...remadeBullets(st).map((text, k) => ({ bullet: k, text, at: times[k] })),
      ].sort((a, b) => a.at - b.at);
    };
    const anyOnSlides = plan0.slides.some((_, s) => onSlide(s).length);
    // Each slide's own words (from a .pptx), for what's said, and its first line to name it by.
    const texts: (string | null | undefined)[] = props.slideWords ?? [];
    const keys = slideKeys(plan0.slides.map((_, k) => texts[k]));
    const linesOf = (k: number) => (texts[k] ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
    const named = (k: number) => `Slide ${k + 1}${linesOf(k)[0] ? `: ${short(linesOf(k)[0], 40)}` : ""}`;
    // A slide's text reveals, top to bottom, are its paragraphs: all of them, or all but the title. Each is timed to
    // where its own line is said (23 Nov 2026). When the numbers don't fit, the reveals keep their times.
    const revealWords = new Map<string, string>();
    for (let k = 0; k < n; k++) {
      const all = pinned.filter((e) => e.slide === k && e.kind === "reveal").sort((a, b) => a.y - b.y);
      // One made a line at a time knows its own words.
      for (const e of all) if (e.says?.length) revealWords.set(e.id, e.says.join(" "));
      const reveals = all.some((e) => e.says?.length) ? [] : all;
      const lines = linesOf(k);
      const body = lines.length === reveals.length ? lines : lines.length === reveals.length + 1 ? lines.slice(1) : null;
      if (reveals.length && body) reveals.forEach((e, j) => revealWords.set(e.id, body[j]));
    }
    return {
      ownGaps: true,
      hint: anyOnSlides ? "each slide should change (and, in another colour, each extra or bullet on a slide should come in)" : "each slide should change",
      per: "one for each slide change",
      first: "Slide 1",
      groups: [{ key: "main", label: "Slide changes" }, ...(anyOnSlides ? [{ key: "callouts", label: "Extras on slides" }] : [])],
      plan: ([cuts, cms = []], out) => {
        // A slide's time runs from its start to the next slide's marker.
        const own: (number | null)[] = plan0.slides.map((_, i) => props.slideTimes?.[i] ?? null);
        const times = [...plan0.times];
        const startOf = (k: number) => times.slice(0, k).reduce((a, b) => a + b, 0);
        const rows: Row[] = [{ label: named(0), marker: null, at: 0, group: "Slide changes", first: true, said: keys[0], how: SLIDE_MATCH }];
        for (let k = 1; k < n; k++) {
          const mark = cuts[k - 1];
          if (mark) times[k - 1] = own[k - 1] = r2(Math.max(0.5, mark.at - startOf(k - 1)));
          rows.push({ label: named(k), marker: mark ?? null, at: startOf(k), group: "Slide changes", said: keys[k], how: SLIDE_MATCH });
        }
        if (out) times[n - 1] = own[n - 1] = r2(Math.max(0.5, out.at - startOf(n - 1)));
        // Extras' markers go to the slide they fall in, in order of when its extras come in.
        const starts = Array.from({ length: n }, (_, k) => startOf(k));
        const slideAt = (t: number) => Math.max(0, starts.filter((s) => s <= t + 1e-6).length - 1);
        const bySlide = new Map<number, Marker[]>();
        for (const m of cms) bySlide.set(slideAt(m.at), [...(bySlide.get(slideAt(m.at)) ?? []), m]);
        const moved = new Map<string, number>();
        // A remade slide's bullets moved by markers, by slide: each one's new time (null: kept).
        const bulletsMoved = new Map<number, (number | null)[]>();
        for (let s = 0; s < n; s++) {
          onSlide(s).forEach((x, j) => {
            const mark = bySlide.get(s)?.[j];
            const to = mark ? r2(Math.max(0, mark.at - starts[s])) : null;
            if ("bullet" in x) {
              if (to !== null) bulletsMoved.set(s, Object.assign(bulletsMoved.get(s) ?? [], { [x.bullet]: to }));
              rows.push({ label: `Slide ${s + 1}: “${short(x.text, 40)}”`, marker: mark ?? null, at: starts[s] + (to ?? x.at), group: "Extras on slides", said: x.text });
              return;
            }
            const e = x.e;
            if (to !== null) moved.set(e.id, to);
            const line = revealWords.get(e.id);
            rows.push({
              label: `Slide ${s + 1}: ${line ? `“${short(line, 40)}”` : extraName(e)}`,
              marker: mark ?? null,
              at: starts[s] + (moved.get(e.id) ?? e.at ?? 0.5),
              group: "Extras on slides",
              said: line,
            });
          });
        }
        // A bullet's time, marked or kept, for those marked on its slide (one before a marked one keeps its place).
        const slideText: (SlideText | null)[] | null = bulletsMoved.size
          ? plan0.slides.map((_, s) => {
              const st: SlideText | null = props.slideText?.[s] ?? null;
              const to = bulletsMoved.get(s);
              if (!st || !to) return st;
              const times = remadeTimes(st);
              return { ...st, at: times.map((t, k) => (typeof to[k] === "number" ? to[k] : r2(t))) };
            })
          : null;
        // With its extras marked, the last slide stays on for the last to come in and three seconds more, or the usual
        // slide time if that's longer (unless the last marker says where it ends): one after its end would never be seen,
        // and a length from an earlier timing would leave it on long after.
        if (!out && (moved.size || bulletsMoved.has(n - 1))) {
          const lastIn = [
            ...pinned.filter((e) => e.slide === n - 1 && moved.has(e.id)).map((e) => moved.get(e.id)! + (e.drawSeconds ?? 0.5) + 3),
            ...(bulletsMoved.get(n - 1) ?? []).filter((t): t is number => typeof t === "number").map((t) => t + 0.45 + 3),
          ];
          if (lastIn.length) times[n - 1] = own[n - 1] = r2(Math.max(...lastIn, props.slideSeconds ?? 8));
        }
        return {
          rows,
          patch: {
            slideTimes: own,
            ...(slideText ? { slideText } : {}),
            // An end of its own keeps its length.
            ...(moved.size
              ? {
                  extras: (props.extras as Extra[]).map((e) => {
                    if (!moved.has(e.id)) return e;
                    const at = moved.get(e.id)!;
                    return { ...e, at, ...(typeof e.until === "number" ? { until: r2(e.until + at - (e.at ?? 0.5)) } : {}) };
                  }),
                }
              : {}),
          },
        };
      },
    };
  }

  if (type === "timeline") {
    const points = timelinePoints(props as TimelineProps);
    const at = points.map((_, i) => beatAt(`point${i}`));
    if (at.some((t) => t === undefined)) return null;
    const stagger = props.stagger ?? 0.9;
    const noteAt = props.more?.length ? undefined : beats.find((b) => b.id?.startsWith("delay:noteWait"))?.at;
    const ex = extrasHint(type, props);
    return {
      hint: (noteAt === undefined ? "each point should come in" : "each point should come in, then the note") + ex.hint,
      per: (noteAt === undefined ? "one for each point" : "one for each point, then one for the note") + ex.per,
      groups: [{ key: "main", label: "Points" }],
      plan: ([m], out) => {
        const c = chain(points.map((q, i) => q.wait ?? (i ? stagger : 0)), at as number[], m);
        const next = points.map((q, i) => (c[i].own ? { ...q, wait: c[i].wait } : q));
        const rows: Row[] = points.map((q, i) => ({ label: short(`${q.date} ${q.label}`, 50), marker: m[i] ?? null, at: c[i].at }));
        let patch: Props = { points: next, pointsText: undefined };
        if (noteAt !== undefined) {
          // The note follows the line's end, which moves with the last points.
          const moved = noteAt + timelineTimes({ ...props, points: next, pointsText: undefined }).note - timelineTimes(props as TimelineProps).note;
          const mark = m[points.length];
          const wait = mark ? r2(Math.max(0, (props.noteWait ?? 0.3) + mark.at - moved)) : (props.noteWait ?? 0.3);
          if (mark) patch = { ...patch, noteWait: wait };
          rows.push({ label: `Note: ${short(props.note ?? "", 40)}`, marker: mark ?? null, at: moved + wait - (props.noteWait ?? 0.3) });
        }
        return withExtras(type, props, { rows, patch: fitLength(props, patch, rows[rows.length - 1]?.at, out) }, m.slice(points.length), out);
      },
    };
  }

  if (type === "flowchart") {
    // Each step comes (or is lit) a wait after the one before, like timeline points.
    const steps: { text?: string; note?: string; wait?: number | null }[] = props.steps ?? [];
    const at = steps.map((_, i) => beatAt(`step${i}`));
    if (!steps.length || at.some((t) => t === undefined)) return null;
    const stagger = props.stagger ?? 1.2;
    const ex = extrasHint(type, props);
    return {
      hint: ((props.play ?? "build") === "build" ? "each step should come in" : "each step should be lit") + ex.hint,
      per: "one for each step" + ex.per,
      groups: [{ key: "main", label: "Steps" }],
      plan: ([m], out) => {
        const c = chain(steps.map((q, i) => q.wait ?? (i ? stagger : 0)), at as number[], m);
        const next = steps.map((q, i) => (c[i].own ? { ...q, wait: c[i].wait } : q));
        const rows: Row[] = steps.map((q, i) => ({ label: short(q.text || q.note || `Step ${i + 1}`, 50), marker: m[i] ?? null, at: c[i].at }));
        return withExtras(type, props, { rows, patch: fitLength(props, { steps: next }, rows[rows.length - 1]?.at, out) }, m.slice(steps.length), out);
      },
    };
  }

  if (type === "eras") {
    const eras: Era[] = (props.eras ?? []).slice(0, MAX_ERAS);
    const stagger = props.stagger ?? 0.6;
    const seq = eras.flatMap((era, k) => [
      { k, j: -1, id: `era${k}`, label: short(`${era.range} ${era.name}`, 50), wait: era.wait ?? (k ? (props.between ?? 0.8) : 0) },
      ...era.events.map((e, j) => ({ k, j, id: `era${k}event${j}`, label: `   ${short(`${e.date} ${e.label}`, 46)}`, wait: e.wait ?? stagger })),
    ]);
    const at = seq.map((s) => beatAt(s.id));
    if (at.some((t) => t === undefined)) return null;
    return {
      hint: "each era and each of its events should come in",
      per: "one for each era and each event",
      groups: [{ key: "main", label: "Eras and events" }],
      plan: ([m], out) => {
        const c = chain(
          seq.map((s) => s.wait),
          at as number[],
          m,
        );
        const next = eras.map((era, k) => {
          const own = (j: number) => c[seq.findIndex((s) => s.k === k && s.j === j)];
          return {
            ...era,
            ...(own(-1).own ? { wait: own(-1).wait } : {}),
            events: era.events.map((e, j) => (own(j).own ? { ...e, wait: own(j).wait } : e)),
          };
        });
        const rows = seq.map((s, i) => ({ label: s.label, marker: m[i] ?? null, at: c[i].at }));
        return { rows, patch: fitLength(props, { eras: [...next, ...(props.eras ?? []).slice(MAX_ERAS)] }, rows[rows.length - 1]?.at, out) };
      },
    };
  }

  if (type === "carousel") {
    const p = props as CarouselProps;
    const plan0 = carouselPlan(p);
    const round = plan0.stops.length > 1 && plan0.stops[plan0.stops.length - 1] === plan0.stops[0];
    // Extras pinned to images (16 Nov 2026), as on a full-screen slide: each on a marker of its own colour.
    const pinned: Extra[] = (props.extras ?? []).filter((e: Extra) => typeof e.slide === "number" && e.slide < plan0.n);
    return {
      hint: pinned.length ? "each image after the first should arrive in the centre (and, in another colour, each extra on an image should come in)" : "each image after the first should arrive in the centre",
      per: "one for each image after the first",
      first: plan0.stops.length ? `Image ${plan0.stops[0] + 1}` : undefined,
      groups: [{ key: "main", label: "Images" }, ...(pinned.length ? [{ key: "callouts", label: "Extras on images" }] : [])],
      noOut: round ? "Going back round to the first image, the length follows the first image's time." : undefined,
      plan: ([m, pinnedMarks = []], out) => {
        // An image's arrival sets how long the image before it is held.
        const times: (number | null)[] = (p.images ?? []).map((_, i) => p.imageTimes?.[i] ?? null);
        const now = () => carouselPlan({ ...p, imageTimes: times as number[] });
        const last = plan0.stops.length - 1;
        for (let k = 1; k <= last; k++) {
          const mark = m[k - 1];
          if (!mark) continue;
          const q = now();
          times[plan0.stops[k - 1]] = r2(Math.max(0.5, mark.at - q.arrive[k - 1] - q.turn));
        }
        if (out && !round && last >= 0) times[plan0.stops[last]] = r2(Math.max(0.5, out.at - now().arrive[last]));
        const q = now();
        const rows: Row[] = plan0.stops.map((i, s) =>
          s === 0
            ? { label: `Image ${i + 1}`, marker: null, at: q.arrive[0], first: true, ...(pinned.length ? { group: "Images" } : {}) }
            : { label: `Image ${i + 1}${s === last && round ? " again" : ""}`, marker: m[s - 1] ?? null, at: q.arrive[s], ...(pinned.length ? { group: "Images" } : {}) },
        );
        // An extra's marker goes to the image in the centre then (its first time there), in order of when its extras
        // come in; its time counts from that image's arrival, as the carousel draws it.
        const firstStop = (i: number) => q.stops.indexOf(i);
        const stopAt = (t: number) => {
          let s = -1;
          q.arrive.forEach((a, k) => a <= t + 1e-6 && q.stops.indexOf(q.stops[k]) === k && (s = k));
          return s;
        };
        const byImage = new Map<number, Marker[]>();
        for (const mk of pinnedMarks) {
          const s = stopAt(mk.at);
          if (s >= 0) byImage.set(q.stops[s], [...(byImage.get(q.stops[s]) ?? []), mk]);
        }
        const moved = new Map<string, number>();
        for (let i = 0; i < plan0.n; i++) {
          const s = firstStop(i);
          if (s < 0) continue;
          pinned
            .filter((e) => e.slide === i)
            .sort((a, b) => (a.at ?? 0.5) - (b.at ?? 0.5))
            .forEach((e, j) => {
              const mark = byImage.get(i)?.[j];
              if (mark) moved.set(e.id, r2(Math.max(0, mark.at - q.arrive[s])));
              rows.push({ label: `Image ${i + 1}: ${extraName(e)}`, marker: mark ?? null, at: q.arrive[s] + (moved.get(e.id) ?? e.at ?? 0.5), group: "Extras on images" });
            });
        }
        const extras = moved.size
          ? (props.extras as Extra[]).map((e) => {
              if (!moved.has(e.id)) return e;
              const at = moved.get(e.id)!;
              return { ...e, at, ...(typeof e.until === "number" ? { until: r2(e.until + at - (e.at ?? 0.5)) } : {}) };
            })
          : null;
        return { rows, patch: { imageTimes: times, ...(extras ? { extras } : {}) } };
      },
    };
  }

  if (type === "popupBox") {
    // The heading's marker is when the text appears; the lines', their own times.
    const heading = (props.heading ?? "").trim();
    const lines = revealLabels(type, props);
    return {
      hint: heading ? "the heading should appear, then each line" : "each line should appear",
      per: heading ? "one for the heading, then one for each line" : "one for each line",
      groups: [{ key: "main", label: "Lines" }],
      plan: ([all], out) => {
        const head = heading ? all[0] : undefined;
        const m = heading ? all.slice(1) : all;
        const textDelay = head ? r2(head.at) : (props.textDelay ?? 0.45);
        const times = m.slice(0, lines.length).map((x) => r2(x.at));
        const key = (i: number) => `line:${i}`;
        const itemTimes = times.length ? setMarks(props.itemTimes, key, times, "line:") : props.itemTimes;
        const at = listTimes(itemTimes, key, lines.length, textDelay + (heading ? 0.25 : 0), revealGap(type, props)).at;
        const rows: Row[] = [
          ...(heading ? [{ label: short(heading, 50), marker: head ?? null, at: textDelay }] : []),
          ...lines.map((l, i) => ({ label: short(l, 50), marker: m[i] ?? null, at: at[i], said: l })),
        ];
        const patch: Props = { ...(head ? { textDelay } : {}), ...(times.length ? { itemTimes } : {}) };
        return { rows, patch: fitLength(props, patch, rows[rows.length - 1]?.at, out) };
      },
    };
  }

  if (type === "quote") {
    // The start, then the attribution (its delay after the quote is in, which every quote shares).
    const name = (props.attribution ?? "").trim();
    // Where they'd be without dragging, as markers replace any dragged times.
    const first = beats.find((b) => b.kind === "item");
    const start = first?.naturalAt ?? first?.at;
    const named = beats.find((b) => b.key === "quote:0:attr");
    const attr = named?.naturalAt ?? named?.at;
    if (start === undefined) return null;
    const delay = props.attributionDelay ?? 0.4;
    const ex = extrasHint(type, props);
    return {
      hint: (name ? "the quote should start, then where the attribution should come in" : "the quote should start") + ex.hint,
      per: (name ? "one for the start, then one for the attribution" : "one for the start") + ex.per,
      ownGaps: true,
      groups: [{ key: "main", label: "Quote" }],
      plan: ([m], out) => {
        const s = m[0] ? r2(m[0].at) : start;
        const rows: Row[] = [{ label: "The quote starts", marker: m[0] ?? null, at: s, said: String(props.quote ?? "") }];
        let patch: Props = m[0] ? { itemTimes: setMarks(props.itemTimes, () => "start", [s], "start") } : {};
        if (name && attr !== undefined) {
          const quoteIn = attr - delay + (s - start);
          const wait = m[1] ? r2(Math.max(0, m[1].at - quoteIn)) : delay;
          if (m[1]) patch = { ...patch, attributionDelay: wait };
          rows.push({ label: `Attribution: ${short(name, 40)}`, marker: m[1] ?? null, at: quoteIn + wait, said: "" }); // who said it is rarely said after it
        }
        return withExtras(type, props, { rows, patch: fitLength(props, patch, rows[rows.length - 1].at, out) }, m.slice(name && attr !== undefined ? 2 : 1), out);
      },
    };
  }

  if (type === "rebuilt") {
    // A marker for each moment something starts: steps that start together share one. A step
    // that starts as another ends (PowerPoint's After previous) follows it and takes none, so
    // markers go to the clicks. Moments past the last marker keep their gaps. A step that goes
    // line by line has a moment for each line, as PowerPoint has a click for each paragraph.
    const p = props as RebuiltProps;
    const pieces = p.pieces ?? [];
    const steps = (p.steps ?? []).filter((s) => pieces.some((q) => q.id === s.piece));
    if (!steps.length) return null;
    const NEAR = 0.02;
    const timed = steps
      .flatMap((s) => {
        const n = stepLines(s, pieces);
        if (!n) return [{ s, line: -1, key: s.id, at: stepAt(s, p.itemTimes), len: stepDuration(p, s) }];
        const len = lineDuration(p, s);
        return lineTimes(s, p.itemTimes, n).at.map((at, line) => ({ s, line, key: `${s.id}:${line}`, at, len }));
      })
      .sort((a, b) => a.at - b.at);
    type Moment = { at: number; list: typeof timed; after: (typeof timed)[number] | null };
    const moments: Moment[] = [];
    for (const x of timed) {
      const last = moments[moments.length - 1];
      if (last && Math.abs(last.at - x.at) <= NEAR) last.list.push(x);
      else moments.push({ at: x.at, list: [x], after: timed.find((y) => y.at < x.at - NEAR && Math.abs(y.at + y.len - x.at) <= NEAR) ?? null });
    }
    const leads = moments.filter((m) => !m.after);
    // The words that come in at a moment, for what's said and to name it by: not a bullet's own mark, which comes in
    // with its line. Nothing to listen for when a picture comes in, or words go or move.
    const wordsAt = (m: Moment) =>
      m.list
        .filter((x) => MOVES[x.s.move]?.kind === "in")
        .map((x) => {
          const q = pieces.find((y) => y.id === x.s.piece);
          return String(x.line < 0 ? (q?.text ?? "") : (q?.text?.split("\n")[wordLines(q)[x.line]] ?? "")).replace(/\s+/g, " ").trim();
        })
        .filter((t) => /[\p{L}\p{N}]/u.test(t))
        .join(" ");
    const name = (m: Moment) => (wordsAt(m) ? `“${short(wordsAt(m), 46)}”` : names(m));
    const names = (m: Moment) => short(m.list.map((x) => stepLabel(x.s, pieces, x.line < 0 ? undefined : x.line)).join(", "), 50);
    return {
      hint: "each step should start (steps that start together share a marker, and a step that starts as another ends follows it)",
      per: `one for each moment a step starts (${leads.length})`,
      ownGaps: true,
      groups: [{ key: "main", label: "Steps" }],
      plan: ([m], out) => {
        const moved = new Map<string, number>(); // a step's (or a line's) key → its new start
        let shift = 0;
        let k = 0;
        const rows: Row[] = [];
        for (const mo of moments) {
          let at: number;
          let marker: Marker | null = null;
          if (mo.after) at = (moved.get(mo.after.key) ?? mo.after.at) + mo.after.len;
          else {
            marker = m[k++] ?? null;
            if (marker) shift = marker.at - mo.at;
            at = Math.max(0, mo.at + shift);
          }
          at = r2(at);
          for (const x of mo.list) moved.set(x.key, at);
          rows.push({ label: mo.after ? `   then ${name(mo)}` : name(mo), marker, at, follows: !!mo.after, said: wordsAt(mo) });
        }
        const next = (p.steps ?? []).map((s: Step) => {
          if (moved.has(s.id)) return { ...s, at: moved.get(s.id)! };
          const n = stepLines(s, pieces);
          if (!n || !moved.has(`${s.id}:0`)) return s;
          return { ...s, at: moved.get(`${s.id}:0`)!, lineAts: Array.from({ length: n }, (_, i) => (i ? moved.get(`${s.id}:${i}`)! : null)) };
        });
        const end = Math.max(...timed.map((x) => moved.get(x.key)! + x.len));
        // The steps' times are their own now (Use clears the dragged ones), long enough to see the last end.
        const patch: Props = { steps: next };
        if (out) return { rows, patch: { ...patch, durationInSeconds: r2(out.at) } };
        const need = Math.ceil((end + 1.5) * 10) / 10;
        return { rows, patch: need > (props.durationInSeconds ?? 8) ? { ...patch, durationInSeconds: need } : patch };
      },
    };
  }

  if (type === "callout") {
    // Each extra (callouts until 15 Nov 2026), in the order they come in, starts on its marker and keeps its length.
    const seconds = props.durationInSeconds ?? 8;
    const timed = (props.extras ?? []).map((e: Extra) => ({ e, ...extraTimes(e, props.itemTimes, seconds, props.animation) }));
    const list = [...timed].sort((a, b) => a.at - b.at);
    if (!list.length) return null;
    return {
      hint: "each callout should come in",
      per: "one for each callout",
      noOut: "Each callout has its own end, so a last marker isn't needed.",
      groups: [{ key: "main", label: "Markers" }],
      plan: ([m], out) => {
        const at = list.map((x, i) => (m[i] ? r2(m[i].at) : x.at));
        const rows = list.map((x, i) => ({ label: short(extraName(x.e), 50), marker: m[i] ?? null, at: at[i] }));
        const itemTimes = { ...(props.itemTimes ?? {}) };
        list.forEach((x, i) => {
          const own = props.itemTimes?.[x.key]?.until;
          itemTimes[x.key] = { at: at[i], ...(typeof own === "number" ? { until: r2(own + at[i] - x.at) } : {}) };
        });
        const ends = list.map((x, i) => (typeof props.itemTimes?.[x.key]?.until === "number" ? props.itemTimes[x.key].until + at[i] - x.at : at[i] + 2));
        return { rows, patch: fitLength(props, { itemTimes }, Math.max(...ends) - 3, out) };
      },
    };
  }
  const labels = revealLabels(type, props);
  if (labels.length) {
    const what: Partial<Record<GraphicType, [string, string]>> = {
      stats: ["each stat should come in", "one for each stat"],
      pictures: labels.length === 1 ? ["the pictures should come in", "one for them"] : ["each picture should come in", "one for each picture"],
      framed: ["the text should start", "one for the start"],
      table: [labels.length === 1 ? "the table should come in" : `each ${props.reveal === "columns" ? "column" : "row"} should come in`, `one for each ${props.reveal === "columns" ? "column" : "row"}`],
      chart: [labels.length === 1 ? "the chart should come in" : "each bar should start growing", labels.length === 1 ? "one for the chart" : "one for each bar"],
    };
    const [hint, per] = what[type] ?? ["each thing should come in", "one for each"];
    const ex = extrasHint(type, props);
    const several = type === "table" || type === "chart" ? ex.hint && ` (first ${type})` : "";
    return {
      hint: `${hint}${several}${ex.hint}`,
      per: `${per}${ex.per}`,
      groups: [{ key: "main", label: "Markers" }],
      plan: ([m], out) => {
        const times = m.slice(0, labels.length).map((x) => r2(x.at));
        const keys = markKeys(type, props)!;
        const itemTimes = times.length ? setMarks(props.itemTimes, keys.key, times, keys.prefix) : props.itemTimes;
        const at = listTimes(itemTimes, keys.key, labels.length, times[0] ?? 0, revealGap(type, props)).chain;
        const rows = labels.map((l, i) => ({ label: short(l, 50), marker: m[i] ?? null, at: at[i], said: type === "framed" ? String(props.text ?? "") : l }));
        return withExtras(type, props, { rows, patch: fitLength(props, times.length ? { itemTimes } : {}, at[at.length - 1], out) }, m.slice(labels.length), out);
      },
    };
  }
  return null;
};

/**
 * The Timing section's markers button, and once markers have set times of their
 * own, a list of them to edit (each with ⌖) and the way back to even spacing.
 */
export const MarkerTimes: React.FC<{ type: GraphicType; props: Props; set: (p: Props) => void }> = ({ type, props, set }) => {
  const labels = revealLabels(type, props);
  const keys = markKeys(type, props);
  const times = labels.map((_, i) => (keys ? (markedAt(props.itemTimes, keys.key(i)) ?? null) : null));
  while (times.length && times[times.length - 1] === null) times.pop();
  const setAt = (i: number, v: number) => keys && set({ itemTimes: { ...props.itemTimes, [keys.key(i)]: { ...props.itemTimes?.[keys.key(i)], at: v, follows: true } } });
  const extra = labels.length - times.length;
  return (
    <>
      <MarkersButton type={type} props={props} set={set} />
      {times.length > 0 && (
        <>
          <label>{type === "quote" || type === "framed" ? "Starts at" : "Times of their own"}</label>
          <div className="bullet-times">
            {times.slice(0, labels.length).map((t, i) =>
              typeof t === "number" ? (
                <label key={i} className="bullet-time">
                  <span className="muted">{labels[i]}</span>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    value={t}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 0) setAt(i, v);
                    }}
                  />
                  <FromPlayhead preview="main" beat={keys!.key(i)} value={t} onSet={(v) => setAt(i, v)} />
                </label>
              ) : null,
            )}
          </div>
          {extra > 0 && <p className="hint">The other {extra === 1 ? "one follows" : `${extra} follow`} on with the time between, below.</p>}
          <button onClick={() => keys && set({ itemTimes: setMarks(props.itemTimes, keys.key, [], keys.prefix) })}>{type === "quote" || type === "framed" ? "Start when it's in" : "Back to even spacing"}</button>
        </>
      )}
    </>
  );
};

/**
 * What Use sets: times from markers replace any set by dragging. A plan that times things in `itemTimes` (one place for
 * times, 12 Nov 2026) gives them there, replacing the marked things' dragged times; one that doesn't clears them.
 * (Clearing them after the plan's own, as it did from 12 to 16 Nov, threw the markers' times away.)
 */
export const markedProps = (patch: Props): Props => ({ itemTimes: null, ...patch });

/**
 * The markers Use takes: the start, each row's, and the last (where it goes). None (Use greyed out) if they'd change
 * nothing. A start or a last marker counts on its own (10 Dec 2026): a single slide or image has only its first row, so
 * its two markers are where it starts and where it goes.
 */
export const markersUsed = (plan: { rows: Row[] } | null, start: Marker | null, out: Marker | null): Marker[] =>
  plan ? [...(start ? [start] : []), ...plan.rows.flatMap((r) => (r.marker ? [r.marker] : [])), ...(out ? [out] : [])] : [];

/** The button for a form's Timing section, and its dialog. */
export const MarkersButton: React.FC<{ type: GraphicType; props: Props; set: (p: Props) => void }> = ({ type, props, set }) => {
  const { resolveEnabled, premiereEnabled } = useFeatures();
  // Each editor ticked in Settings › Integrations has a button of its own (Premiere's reads its markers file).
  const [open, setOpen] = useState<Editor | "said" | null>(null);
  if (!resolveEnabled && !premiereEnabled) return null;
  return (
    <>
      {resolveEnabled && (
        <button className="from-resolve" onClick={() => setOpen("resolve")}>
          Timings from Resolve…
        </button>
      )}
      {resolveEnabled && (
        <button className="from-resolve" title="Times each thing to where its words are said, and starts and ends the graphic on words you choose, from Resolve's transcript: no markers needed" onClick={() => setOpen("said")}>
          Time from what's said…
        </button>
      )}
      {premiereEnabled && (
        <button className="from-resolve" onClick={() => setOpen("premiere")}>
          Timings from Premiere…
        </button>
      )}
      {open && <ResolveMarkers editor={open === "said" ? "resolve" : open} said={open === "said"} type={type} props={props} set={set} onClose={() => setOpen(null)} />}
    </>
  );
};

// Graphics with nothing to listen for: what comes in is pictures or callouts, each put on a word by hand.
const NO_WORDS = new Set<GraphicType>(["carousel", "pictures", "callout"]);

// Premiere's markers or a markers file, remembered on this Mac. (Resolve's markers and what's said have a button each.)
const PREMIERE_SOURCE_KEY = "mgm.premiereTimingSource";

const colourKey = (group: string) => (group === "main" ? "mgm.markerColour" : `mgm.markerColour.${group}`);

type Editor = "resolve" | "premiere";

export const ResolveMarkers: React.FC<{ editor?: Editor; said?: boolean; type: GraphicType; props: Props; set: (p: Props) => void; onClose: () => void }> = ({
  editor = "resolve",
  said: openSaid = false,
  type,
  props,
  set,
  onClose,
}) => {
  // Worked out once, from the graphic as it was when the dialog opened.
  const [plain] = useState(() => markerTargets(type, props));
  const [read, setRead] = useState<Read | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [colours, setColours] = useState<Record<string, string>>(() =>
    Object.fromEntries((plain?.groups ?? []).map((g) => [g.key, storage.get(colourKey(g.key)) ?? (g.key === "main" ? "all" : "none")])),
  );
  const [goes, setGoes] = useState(false);
  const [fromStart, setFromStart] = useState(false);
  // Once applied: the markers used, for the offer to remove them, and the new length.
  const [done, setDone] = useState<{ used: Marker[]; length: number | null } | null>(null);
  const [removed, setRemoved] = useState("");
  const [readBack, setReadBack] = useState(""); // timed from its own markers, and what to check
  const [playhead, setPlayhead] = useState("");
  // Markers, or what's said (21 Nov 2026): the transcript's words, each thing timed to where its words are spoken.
  // From Premiere: the open sequence's markers, read by its panel (6 Dec 2026), or a markers file (4 Dec 2026).
  type Source = "markers" | "said" | "file";
  const pr = editor === "premiere";
  const ed = pr ? "Premiere" : "Resolve";
  const [source, setSource] = useState<Source>(() =>
    pr ? (storage.get(PREMIERE_SOURCE_KEY) === "file" ? "file" : "markers") : openSaid ? "said" : "markers",
  );
  // What Premiere's panel said: the sequence and where its playhead was (seconds), for where the graphic goes.
  const [pRead, setPRead] = useState<{ sequence: string; playhead: number } | null>(null);
  const said = source === "said";
  const target = useMemo(() => (said ? saidTarget(type, plain) : plain), [said, plain]);
  const fromFile = source === "file";
  // The file as read, the sequence's frame rate (a guess until changed) and which of its markers is the start.
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [fileFps, setFileFps] = useState<number | null>(null);
  const [startAt, setStartAt] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  // With the panel connected, the open sequence's frame rate is known; Premiere names the file after the sequence.
  const premiere = usePremiere();
  const takeFile = async (f: File | undefined) => {
    if (!f) return;
    setError("");
    const text = decodeMarkers(new Uint8Array(await f.arrayBuffer()));
    const parsed = readMarkersFile(text, 30);
    if (!parsed) {
      setError(`“${f.name}” has no markers in it that can be read. Export them from Premiere with File › Export › Markers…, as a CSV.`);
      return;
    }
    setFile({ name: f.name, text });
    const seq = premiere?.sequence;
    setFileFps(seq && f.name.replace(/\.(csv|txt)$/i, "") === seq.name ? seq.fps : guessFps(parsed, props.fps ?? 30));
    setStartAt(0);
  };
  const fps = fileFps ?? props.fps ?? 30;
  const parsedFile = fromFile && file ? readMarkersFile(file.text, fps) : null;
  const fileStart = parsedFile?.markers[Math.min(startAt, parsedFile.markers.length - 1)];
  // The start marker is where the graphic starts, as the playhead is in Resolve: the ones after it are timed from it.
  const fileRead: Read | null =
    parsedFile && fileStart
      ? {
          timeline: null,
          project: null,
          playhead: 0,
          markers: parsedFile.markers
            .filter((m, i) => i > startAt && m.seconds > fileStart.seconds - 1e-6)
            .map((m) => ({ at: r2(m.seconds - fileStart.seconds), frame: Math.round(m.seconds * fps), colour: "Marker", name: m.name || m.tc })),
        }
      : null;
  type Said = CanTranscribe & { words: SaidWord[]; fps: number; clips: number };
  const [words, setWords] = useState<(Read & Said) | null>(null);

  // The whole timeline's, so words before the playhead can be used too; its times count from the timeline's start.
  const readSaid = () => api<Read & Said>("/api/resolve/transcript?whole=1");
  const showSaid = (r: Read & Said) => {
    const from = r.playhead / r.fps;
    setWords({ ...r, words: cleanSaid(r.words).map((w) => ({ ...w, at: w.at + from, ...(w.end === undefined ? {} : { end: w.end + from }) })) });
    setRead({ timeline: r.timeline, project: r.project, markers: [], playhead: 0 });
    setPins({});
    setLookFrom(null);
    setStartsOn(null);
    setEndsOn(null);
    setPicking(null);
  };
  // The words the graphic starts on and goes after, when they're chosen (26 Dec 2026).
  const [startsOn, setStartsOn] = useState<number | null>(null);
  const [endsOn, setEndsOn] = useState<number | null>(null);
  // Words chosen by hand for a thing (first and last), and the word it starts looking from.
  const [pins, setPins] = useState<Record<number, [number, number]>>({});
  const [lookFrom, setLookFrom] = useState<number | null>(null);
  const [picking, setPicking] = useState<number | "from" | "start" | "end" | null>(null);
  const [hold, setHold] = useState(() => Number(storage.get(SAID_HOLD_KEY) ?? SAID_HOLD));

  const load = async (from = source) => {
    if (from === "file") return;
    setBusy(true);
    setError("");
    try {
      if (pr) {
        type PMarkers = { project?: string; sequence: string; fps: number; playhead: number; markers: { seconds: number; name: string; colour: string }[] };
        const r = await api<PMarkers>("/api/premiere/markers", {});
        setPRead({ sequence: r.sequence, playhead: r.playhead });
        setRead({
          timeline: { id: `premiere:${r.sequence}`, name: r.sequence },
          project: { name: (r.project ?? premiere?.project?.name ?? "Premiere").replace(/\.prproj$/i, "") },
          playhead: Math.round(r.playhead * r.fps),
          markers: r.markers
            .filter((m) => m.seconds >= r.playhead - 1e-6)
            .map((m) => ({ at: r2(m.seconds - r.playhead), frame: Math.round(m.seconds * r.fps), colour: m.colour, name: m.name, seconds: m.seconds })),
        });
      } else if (from === "said") {
        showSaid(await readSaid());
      } else setRead(await api<Read>("/api/resolve/markers"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const switchSource = (v: Source) => {
    setSource(v);
    if (pr) storage.set(PREMIERE_SOURCE_KEY, v === "file" ? "file" : null);
    setRead(null);
    setWords(null);
    void load(v);
  };

  // From what's said: each row of the first list that takes a marker gets one where its words are spoken, as if a
  // marker were there. Ones after the last that's found are left to time themselves (images, say); one in between
  // that isn't found follows on after the one before.
  // It looks from the start of the sentence at the playhead. If some of it isn't said after that, the playhead may be
  // past it, so it tries further back, and keeps the nearest that finds the most.
  const from = (look: number, own = pins) => {
    const start = Math.min(look, ...Object.values(own).map((p) => p[0]));
    return { look: start, ...saidTimes(type, props, target!, words!.words.slice(start), Object.fromEntries(Object.entries(own).map(([k, [a, b]]) => [k, [a - start, b - start]])), startsOn === null ? null : words!.words[startsOn].at) };
  };
  const auto = useMemo(() => {
    if (!words?.words.length || !target) return 0;
    const at = words.playhead / words.fps;
    const looks = [at, at - 15, at - 60].map((t) => sentenceStart(words.words, t));
    const found = looks.map((l) => from(l, {}).found.filter(Boolean).length);
    return looks[found.indexOf(Math.max(...found))];
  }, [words]);
  const look = lookFrom ?? auto;
  const fromSaid = said && words && target && read ? from(look) : null;
  const saidMarks: Marker[] = (fromSaid?.times ?? []).map((t) => ({
    at: t.at,
    frame: read!.playhead + Math.round((t.at + fromSaid!.shift) * words!.fps),
    colour: "Said",
    name: t.phrase ? `“${t.phrase}”` : "not found in what's said: follows on",
  }));
  const saidLists: Marker[][] = (target?.groups ?? []).map((_, g) => saidMarks.filter((_, i) => fromSaid!.times[i].list === g));
  // With nothing found and no word chosen, it starts where it is on this timeline, or at the playhead.
  const placed = !!read?.timeline && props.resolveAt?.timeline === read.timeline.id && Number.isFinite(props.resolveAt?.frame);
  const saidShift = !fromSaid ? 0 : startsOn !== null || fromSaid.times.length ? fromSaid.shift : (placed ? props.resolveAt.frame : words!.playhead) / words!.fps;
  // It starts to go once the word it goes after has been said.
  const canEndOn = !(type === "carousel" && target?.noOut);
  const saidStays = fromSaid && endsOn !== null && canEndOn ? r2(endOf(words!.words[endsOn]) - saidShift) : null;
  const saidOut: Marker | null = saidStays === null ? null : { at: r2(saidStays + afterOut(props)), frame: 0, colour: "Said", name: "" };

  const shown = fromFile ? fileRead : read;
  const all = said ? saidMarks : shown?.markers ?? [];
  const present = [...new Set(all.map((m) => m.colour))];
  // Each group's colour, if there are markers of it; a later group can't share the first's.
  const groups = target?.groups ?? [];
  const chosen: Record<string, string> = {};
  for (const g of groups) {
    const c = colours[g.key];
    chosen[g.key] = g.key === "main" ? (c !== "all" && !present.includes(c) ? "all" : c) : present.includes(c) && c !== chosen.main ? c : "none";
  }
  const others = groups.slice(1).map((g) => chosen[g.key]).filter((c) => c !== "none");
  const marksFor = (key: string) =>
    all.filter((m) => (key === "main" ? (chosen.main === "all" ? !others.includes(m.colour) : m.colour === chosen.main) : m.colour === chosen[key]));
  let lists = said ? saidLists : groups.map((g) => marksFor(g.key));
  const picked = lists.flat();
  // The first marker as the start: the others are timed from it, not the playhead
  // (frames stay as they are, for removing them). Ones before it can't be used.
  const start = !said && !fromFile && fromStart && target?.first && lists[0]?.length ? lists[0][0] : null;
  if (start) lists = lists.map((l, i) => (i === 0 ? l.slice(1) : l).map((m) => ({ ...m, at: r2(m.at - start.at) })).filter((m) => m.at >= 0));
  const canGo = !target?.noOut && lists[0]?.length > 0;
  const out = !said && goes && canGo ? lists[0][lists[0].length - 1] : null;
  if (out) lists[0] = lists[0].slice(0, -1);
  const plan = !target || !shown ? null : fromSaid ? saidPlan(type, props, target, lists, fromSaid.end, saidOut, hold) : target.plan(lists, out);
  const used = markersUsed(plan, start, out);
  const unused = picked.filter((m) => !used.some((u) => u.frame === m.frame && u.colour === m.colour));
  // How many markers the main list takes, to explain spare ones.
  const mainRows = plan?.rows.filter((r) => !r.first && !r.follows && (groups.length < 2 || r.group === groups[0].label)) ?? [];
  const needed = mainRows.length + (start ? 1 : 0) + (out ? 1 : 0);
  // With too few markers, things without one can come after it goes.
  const late = out ? mainRows.filter((r) => !r.marker && r.at > out.at + 0.01).map((r) => r.label.trim()) : [];
  // Ones that come in as (or after) the out animation starts, which ends on the last marker.
  const goesFrom = out ? out.at - afterOut(props) : 0;
  const tight = out ? mainRows.filter((r) => r.at > goesFrom - 0.01 && !late.includes(r.label.trim())).map((r) => r.label.trim()) : [];
  // From what's said: things its last word leaves no time for, and ones said before its first.
  const unseen = saidStays === null ? [] : (plan?.rows ?? []).filter((r) => !r.first && r.at > saidStays - 0.01).map((r) => r.label.trim());
  const early = startsOn === null ? [] : (fromSaid?.rows ?? []).filter((_, i) => fromSaid!.found[i] && fromSaid!.found[i]!.at < saidShift - 0.01).map((r) => r.label.trim());
  const backwards = saidStays !== null && saidStays < 0.1;
  const usable = said ? !backwards && (used.length > 0 || startsOn !== null || saidOut !== null) : used.length > 0;
  const at = (m: Marker) => (start ? r2(m.at - start.at) : m.at);
  const before = lengthOf(props);
  const after = plan ? lengthOf({ ...props, ...plan.patch }) : before;

  const pick = (key: string, v: string) => {
    setColours((c) => ({ ...c, [key]: v }));
    storage.set(colourKey(key), v);
  };
  const apply = () => {
    if (!plan || !usable) return;
    if (said) storage.set(SAID_HOLD_KEY, String(hold));
    // Where it starts on that timeline (frames from its start), so On the timeline puts it there.
    const fps = words?.fps ?? props.fps ?? 30;
    const resolveAt = !pr && !fromFile && read?.timeline ? { timeline: read.timeline.id, frame: start ? start.frame : read.playhead + Math.round(saidShift * fps), timed: Date.now() } : undefined;
    // From Premiere's file: where it starts on that sequence (named as the file), so Add to Premiere puts it there.
    const premiereAt =
      fromFile && file && fileStart
        ? { sequence: file.name.replace(/\.(csv|txt)$/i, ""), seconds: fileStart.seconds, timed: Date.now() }
        : pr && pRead
          ? { sequence: pRead.sequence, seconds: start?.seconds ?? pRead.playhead, timed: Date.now() }
          : undefined;
    // Only its start or end chosen: the times things have stay as they are.
    const times = said && !used.length ? plan.patch : { ...markedProps(plan.patch), readOut: fromSaid?.read.length ? fromSaid.read : undefined };
    set({ ...times, ...(resolveAt ? { resolveAt } : {}), ...(premiereAt ? { premiereAt } : {}) });
    setDone({ used, length: Math.abs(after - before) > 0.01 ? after : null });
    // Resolve's playhead goes to where it starts, so it's plain where it'll go (and On the timeline puts it there).
    if (resolveAt && (said ? saidShift > 0 : !!start)) {
      api("/api/resolve/playhead", resolveAt).then(
        () => setPlayhead("Resolve's playhead is now where it starts."),
        (e) => setPlayhead(`Resolve's playhead couldn't be moved to where it starts: ${(e as Error).message}`),
      );
    }
  };
  const remove = async () => {
    if (!done || !read?.timeline) return;
    setBusy(true);
    setError("");
    try {
      const r = pr
        ? await api<{ removed: number }>("/api/premiere/markers/remove", { sequence: pRead?.sequence, markers: done.used.map((m) => ({ seconds: m.seconds, colour: m.colour })) })
        : await api<{ removed: number }>("/api/resolve/markers/remove", { timeline: read.timeline.id, markers: done.used });
      const n = done.used.length;
      setRemoved(r.removed === n ? `Removed ${r.removed} marker${r.removed === 1 ? "" : "s"} from ${ed}.` : `Removed ${r.removed} of ${n} markers: the others had moved or changed colour in ${ed}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // The transcript's row for one of the plan's, by its marker or (not heard) its place.
  const saidRow = (row: Row, i: number) => {
    if (!fromSaid) return -1;
    const k = row.marker ? saidMarks.indexOf(row.marker) : -1;
    return k >= 0 ? k : fromSaid.rows.findIndex((r) => r.row === i);
  };
  // Words are chosen for the first thing that wasn't heard, until another is clicked.
  const missing = fromSaid?.rows.findIndex((r, i) => !fromSaid.found[i] && r.said !== "") ?? -1;
  const chosenFor = picking ?? (fromSaid?.rows.length ? Math.max(0, missing) : "start");
  const pickWords = ([a, b]: [number, number]) => {
    if (chosenFor === "from") {
      setLookFrom(a);
      setPins((p) => Object.fromEntries(Object.entries(p).filter(([, x]) => x[0] >= a)));
      setPicking(null);
    } else if (chosenFor === "start" || chosenFor === "end") {
      setPicking(chosenFor);
      if (chosenFor === "start") setStartsOn(a);
      else setEndsOn(b);
    } else {
      setPicking(chosenFor);
      setPins((p) => ({ ...p, [chosenFor]: [a, b] }));
    }
  };
  const toHear = fromSaid?.rows.filter((r) => r.said !== "") ?? [];
  const wordAt = (i: number) => `“${words!.words[i].text.trim()}”`;
  /** The list's row for where the graphic starts or ends: click it, then its word. */
  const edgeRow = (which: "start" | "end", word: number | null, chosen: string, auto: string, clear: () => void) => (
    <tr className={`pick${chosenFor === which ? " on" : ""}`} onClick={() => setPicking(which)}>
      <td><button className="link">{which === "start" ? "Starts" : "Ends"}</button></td>
      <td className={word === null ? "muted" : ""}>
        {word === null ? auto : chosen}
        {word !== null && <> <button className="link" title="Let the app choose again" onClick={(e) => (e.stopPropagation(), clear())}>Undo</button></>}
      </td>
    </tr>
  );
  const nameOf = (r: { label: string; said?: string }) => (r.said ? `“${short(r.said.trim().replace(/^[“"]|[”"]$/g, ""), 60)}”` : r.label);

  let lastGroup: string | undefined;
  return (
    <div className="modal" onClick={onClose}>
      <div className={`modal-body${said ? " wide" : ""}`} onClick={(e) => e.stopPropagation()}>
        <h3>Timings from {ed}</h3>
        {!target ? (
          <>
            <p className="hint">
              {!hasContent(type, props)
                ? "There's nothing in this graphic to time yet. Add what it shows first, then mark where each part should come in."
                : "This graphic can't be timed from markers yet."}
            </p>
            <div className="deck-actions">
              <button onClick={onClose}>Close</button>
            </div>
          </>
        ) : readBack ? (
          <>
            <p>{readBack}</p>
            <div className="deck-actions">
              <button className="primary" onClick={onClose}>Done</button>
            </div>
          </>
        ) : done && (said || fromFile) ? (
          <>
            <p>
              {said ? "Timed from what's said" : `Timed from ${done.used.length} marker${done.used.length === 1 ? "" : "s"} in ${file?.name}`}
              {done.length ? `, and the graphic is now ${done.length.toFixed(1)} s long` : ""}. Drag the markers under the preview to fine-tune.
            </p>
            {playhead && <p className="hint">{playhead}</p>}
            <div className="deck-actions">
              <button className="primary" onClick={onClose}>Done</button>
            </div>
          </>
        ) : done ? (
          <>
            <p>
              Timed from {done.used.length} marker{done.used.length === 1 ? "" : "s"}
              {done.length ? `, and the graphic is now ${done.length.toFixed(1)} s long` : ""}. Drag the markers under the preview to fine-tune.
            </p>
            {playhead && <p className="hint">{playhead}</p>}
            {removed ? (
              <p className="hint">{removed}</p>
            ) : (
              <p>Remove the {done.used.length === 1 ? "marker" : `${done.used.length} markers`} you used from the {pr ? "Premiere sequence" : "Resolve timeline"}?</p>
            )}
            {error && <p className="error">{error}</p>}
            <div className="deck-actions">
              {!removed && (
                <button className="primary" disabled={busy} onClick={remove}>
                  Remove from {ed}
                </button>
              )}
              <button onClick={onClose}>{removed ? "Done" : "Keep them"}</button>
            </div>
          </>
        ) : (
          <>
            <Segmented
              value={source}
              options={
                pr
                  ? [["markers", "Markers"], ["file", "Markers file"]]
                  : [["markers", "Markers"], ["said", "What's said"]]
              }
              onChange={(v) => switchSource(v as Source)}
            />
            <input
              ref={picker}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              hidden
              onChange={(e) => {
                void takeFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {fromFile ? (
              <>
                <p className="hint">
                  In Premiere, play the sequence and press M where the graphic starts, then where {target.hint}. Then File › Export › Markers…, as a
                  CSV, and import the file here. Times are from the start marker. Premiere's markers file has no colours, so every marker is one
                  kind.
                </p>
                <div
                  className={`drop markers-drop${file ? " has-file" : ""}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void takeFile(e.dataTransfer.files[0]);
                  }}
                  onClick={() => picker.current?.click()}
                >
                  {file
                    ? `${file.name}: ${parsedFile?.markers.length ?? 0} markers. Drop another, or click to choose.`
                    : "Import a Premiere markers file: drop it here, or click to choose it"}
                </div>
                {parsedFile && (
                  <>
                    <label>The graphic starts at</label>
                    <select value={startAt} onChange={(e) => setStartAt(Number(e.target.value))}>
                      {parsedFile.markers.map((m, i) => (
                        <option key={i} value={i}>
                          {m.tc}
                          {m.name ? ` · ${short(m.name, 40)}` : ""}
                        </option>
                      ))}
                    </select>
                    <label>Sequence frame rate</label>
                    <select value={fps} onChange={(e) => setFileFps(Number(e.target.value))}>
                      {[...new Set([...FILE_FPS, fps])].sort((a, b) => a - b).map((f) => (
                        <option key={f} value={f}>
                          {f} fps
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </>
            ) : said ? (
              <>
                <p className="hint">
                  {NO_WORDS.has(type)
                    ? "There are no words here to listen for. Click a thing below,"
                    : "Each of the things below is timed to where its words are said, starting near Resolve's playhead. If one is wrong or wasn't heard, click it,"}{" "}
                   then click its first word in the transcript, or drag across all its words. <b>Starts</b> and <b>Ends</b> can be put on a word the same way.
                  {type === "fullSlide" && props.slideWords?.some(Boolean)
                    ? " Each slide is matched on its own words from the deck; one without words (a picture) keeps its own time."
                    : ""}
                </p>
                {type === "fullSlide" && !props.slideWords?.some(Boolean) && (
                  <p className="hint warn">
                    These slides have no words to match: slides keep their words only when they're picked from a .pptx. Add them from the deck
                    again, or use markers.
                  </p>
                )}
              </>
            ) : (
            <p className="hint">
              {start
                ? `In ${ed}, play the video and press M where the graphic starts, then where ${target.hint}. Put the playhead anywhere before the first marker, and read the markers from there on. Times are from the first marker.`
                : `In ${ed}, play the video and press M where ${target.hint}. Then put the playhead where the graphic starts, and read the markers from there on. They go to the list below in order.`}
            </p>
            )}
            {!pr && !said && read && <OwnMarkers type={type} name={GRAPHICS[type].label} props={props} playhead={read.playhead} set={set} onDone={setReadBack} />}
            {error && <p className="error">{error}</p>}
            {shown && plan && (
              <>
                <p className="hint">
                  {fromFile
                    ? `${all.length} marker${all.length === 1 ? "" : "s"} after the start.`
                    : said
                    ? `${shown.project?.name} › ${shown.timeline?.name}: ${words?.clips ?? 0} transcribed clip${words?.clips === 1 ? "" : "s"}.${toHear.length ? ` ${toHear.filter((r) => fromSaid!.found[fromSaid!.rows.indexOf(r)]).length} of ${toHear.length} found.` : ""}`
                    : `${shown.project?.name} › ${shown.timeline?.name}: ${all.length} marker${all.length === 1 ? "" : "s"} after the playhead.`}
                </p>
                {said && <Transcribing said={words} any={!!words?.words.length} read={readSaid} show={showSaid} />}
                {said && words && !words.words.length && !words.untranscribed?.length && (
                  <p className="hint warn">Nothing is said on this timeline in a transcribed clip.</p>
                )}
                {fromSaid && words && words.words.length > 0 && (
                  <>
                    <p className="hint">
                      {chosenFor === "from" ? "Click the word to look from, or type it:" : chosenFor === "start" ? <>Choose the word the graphic <b>starts</b> on:</> : chosenFor === "end" ? <>Choose the last word it stays up for. It starts to go once that's been said:</> : <>Choose the words for <b>{nameOf(fromSaid.rows[chosenFor] ?? fromSaid.rows[0])}</b>:</>}
                    </p>
                    <SaidTranscript
                      words={words.words}
                      look={fromSaid.look}
                      playhead={words.playhead / words.fps}
                      found={fromSaid.found.map((m) => (m ? { at: m.at, end: m.end ?? m.at } : null))}
                      active={typeof chosenFor === "number" ? chosenFor : null}
                      single={typeof chosenFor !== "number"}
                      starts={startsOn}
                      ends={saidStays === null ? null : endsOn}
                      typing={chosenFor === "from"}
                      onPick={pickWords}
                    />
                    <div className="said-look">
                      <span className="hint">
                        Looks from {clock(words.words[fromSaid.look]?.at ?? 0)}
                        {lookFrom !== null ? "" : (words.words[fromSaid.look]?.at ?? 0) < words.playhead / words.fps - 12 ? ", as not everything was found after the playhead" : ", near the playhead"}.
                      </span>
                      <button className={chosenFor === "from" ? "on" : ""} onClick={() => setPicking(chosenFor === "from" ? null : "from")}>Look from another word…</button>
                      {(lookFrom !== null || Object.keys(pins).length > 0) && (
                        <button onClick={() => (setLookFrom(null), setPins({}), setPicking(null))}>Find them again</button>
                      )}
                    </div>
                  </>
                )}
                {!said && groups.map((g, i) =>
                  (groups.length > 1 ? present.length > 0 : present.length > 1) ? (
                    <React.Fragment key={g.key}>
                      <label>{groups.length > 1 ? g.label : "Which markers"}</label>
                      <Segmented
                        value={chosen[g.key]}
                        options={[
                          i === 0 ? ["all", groups.length > 1 && others.length ? "All the others" : "All markers"] : ["none", "Not used"],
                          ...present
                            .filter((c) => i === 0 || c !== chosen.main)
                            .map((c): [string, string] => [c, `${c} (${all.filter((m) => m.colour === c).length})`]),
                        ]}
                        onChange={(v) => pick(g.key, v)}
                      />
                    </React.Fragment>
                  ) : null,
                )}
                {!said && !fromFile && target.first && (
                  <label className="check">
                    <input type="checkbox" checked={fromStart} onChange={(e) => setFromStart(e.target.checked)} />
                    The first marker is where the graphic starts
                    <span className="muted"> ({target.first} comes in there, and the clip goes on that marker)</span>
                  </label>
                )}
                {!said && (
                <label className="check" title={target.noOut}>
                  <input type="checkbox" checked={goes && canGo} disabled={!canGo} onChange={(e) => setGoes(e.target.checked)} />
                  The last marker is where the graphic ends
                  <span className="muted">
                    {target.noOut ? ` (${target.noOut})` : afterOut(props) > 0 ? " (its out animation has finished by then)" : ""}
                  </span>
                </label>
                )}
                {(said ? !!words?.words.length : plan.rows.length > 0 && all.length > 0) && (
                  <table className="marker-list">
                    <tbody>
                      {fromSaid && edgeRow(
                        "start",
                        startsOn,
                        startsOn === null ? "" : `${clock(saidShift)} (chosen) · ${wordAt(startsOn)}`,
                        `${clock(saidShift)} · ${fromSaid.times.length ? "a second before the first thing" : placed ? "where it is on the timeline now" : "at Resolve's playhead"}`,
                        () => setStartsOn(null),
                      )}
                      {plan.rows.map((row, i) => {
                        const head = groups.length > 1 && row.group !== lastGroup ? row.group : undefined;
                        lastGroup = row.group;
                        const k = saidRow(row, i);
                        const heard = k >= 0 ? fromSaid?.found[k] : null;
                        return (
                          <React.Fragment key={i}>
                            {head && (
                              <tr>
                                <th colSpan={2}>{head}</th>
                              </tr>
                            )}
                            <tr className={k >= 0 ? `pick${chosenFor === k ? " on" : ""}` : undefined} onClick={k >= 0 ? () => setPicking(k) : undefined}>
                              <td>{k >= 0 ? <button className="link">{nameOf(fromSaid!.rows[k])}</button> : row.label}</td>
                              <td className={row.marker || (row.first && start) ? "" : "muted"}>
                                {heard
                                  ? `${clock(heard.at)}${pins[k] ? " (chosen)" : ""} · “${heard.phrase}”`
                                  : k >= 0 && fromSaid!.rows[k].said === ""
                                  ? NO_WORDS.has(type) ? `no word chosen: ${secs(row.at)}` : `comes in after it: ${secs(row.at)}`
                                  : row.follows
                                  ? `follows on: ${secs(row.at)}`
                                  : row.first
                                  ? start
                                    ? `start${start.name ? ` · ${start.name}` : ""}`
                                    : "there from the start: no marker"
                                  : row.marker
                                  ? `${secs(row.at)}${Math.abs(row.at - row.marker.at) > 0.02 ? ` (marker ${secs(row.marker.at)})` : ""}${row.marker.name ? ` · ${row.marker.name}` : ""}`
                                  : `${said ? "not heard" : "no marker"}: ${secs(row.at)}`}
                              </td>
                            </tr>
                          </React.Fragment>
                        );
                      })}
                      {fromSaid && canEndOn && edgeRow(
                        "end",
                        saidStays === null ? null : endsOn,
                        endsOn === null ? "" : `${clock(endOf(words!.words[endsOn]))} (chosen) · once ${wordAt(endsOn)} has been said`,
                        `${clock(saidShift + after)} · ${fromSaid.end !== null && plan.patch.durationInSeconds ? "once it's been read" : "its usual length"}`,
                        () => setEndsOn(null),
                      )}
                      {out && (
                        <tr>
                          <td>Ends</td>
                          <td>{secs(out.at)}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}
                {backwards && <p className="hint warn">It ends before it starts. Choose a later word for its end, or an earlier one for its start.</p>}
                {!backwards && unseen.length > 0 && (
                  <p className="hint warn">It goes before {unseen.join(", ")} can be seen. Choose a later word for its end.</p>
                )}
                {early.length > 0 && <p className="hint">Said before it starts, so there from the start: {early.join(", ")}.</p>}
                {!said && plan.rows.length === 0 && <p className="hint">There's nothing in this graphic for markers to time yet.</p>}
                {!said && plan.rows.length > 0 && all.length === 0 && (
                  <p className="hint">{fromFile ? "No markers after the start." : "No markers after the playhead. Is the playhead before them?"}</p>
                )}
                {said && words && words.words.length > 0 && all.length === 0 && toHear.length > 0 && !(words.mac?.state === "ready" && words.untranscribed?.some((c) => c.heard)) && (
                  <p className="hint warn">None of these were found. Choose their words in the transcript, or look from another word.</p>
                )}
                {!said && unused.length > 0 && plan.rows.length > 0 && (
                  <p className="hint">
                    Not used: {unused.map((m) => `${m.name || m.colour} (${secs(at(m))})`).join(", ")}.{" "}
                    {needed === 1 ? "1 marker is" : `${needed} markers are`} needed here: {start ? "one for the start, then " : ""}
                    {target.per}
                    {target.first && !start ? ` (${target.first} is there from the start)` : ""}
                    {out ? ", and one for where it ends" : ""}.
                  </p>
                )}
                {plan.rows.some((r) => r.marker && Math.abs(r.at - r.marker.at) > 0.02) && (
                  <p className="hint warn">Some things can't come in as early as their markers: the times show where they'll be.</p>
                )}
                {late.length > 0 && (
                  <p className="hint warn">
                    Not enough markers for it to end at {secs(out!.at)}: {late.join(", ")} {late.length === 1 ? "has" : "have"} none, so it ends after{" "}
                    {late.length === 1 ? "that" : "them"}.
                  </p>
                )}
                {tight.length > 0 && (
                  <p className="hint warn">
                    The last marker is too soon after {tight.join(", ")}: the out animation takes {secs(afterOut(props))}, so it starts at{" "}
                    {secs(Math.max(0, goesFrom))}. Move the last marker later in {ed}, or it will go before it's been seen.
                  </p>
                )}
                {fromSaid && fromSaid.end !== null && !saidOut && !target.noOut && type !== "fullSlide" && type !== "carousel" && (
                  <Slider label="Stays after it's been read" value={hold} min={0} max={5} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={setHold} />
                )}
                {!backwards && Math.abs(after - before) > 0.01 && (
                  <p className="hint">
                    The graphic will be {after.toFixed(1)} s long (now {before.toFixed(1)} s).
                  </p>
                )}
              </>
            )}
            <div className="deck-actions">
              <button className="primary" disabled={!usable || busy} onClick={apply}>
                {said ? "Use these times" : `Use ${used.length || ""} marker${used.length === 1 ? "" : "s"}`}
              </button>
              {fromFile ? (
                <button onClick={() => picker.current?.click()}>Import a markers file…</button>
              ) : (
                <button disabled={busy} onClick={() => load()}>
                  {busy ? "Reading…" : "Read again"}
                </button>
              )}
              <button onClick={onClose}>Cancel</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
