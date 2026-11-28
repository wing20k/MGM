// Timeline: full screen, an optional title, then a line that draws along with a
// point on it for each date. Each point (a dot, its date and its label, with
// optional detail) comes in as the line reaches it; an optional note comes in
// after the last. Across the screen (dates above the line, labels below) or down
// it (the line on the left, each date and label beside its dot). Points are
// spaced evenly, whatever the dates. Each point can wait its own time after the
// one before; the line draws from one point to the next over that wait. The
// dots take the chart colours (white, one colour, or one each); text stays white.
// The line can instead stop at each point and hold still until it's time to move
// on, so every wait is a clean frame to cut or freeze on. Its ends can be capped
// with a spot, a bar across it, or (the end) an arrowhead. A second timeline can
// follow the first (stacked when across, side by side when down), drawing once the
// first's line is done; the note comes after the last.
import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, itemBeat, itemLeft, itemUntil, leaving, short, useBeats } from "./beats";
import { type Area, areaTitle, type Layout, LayoutFrame, overFootage, panelOrFull, rise } from "./layouts";
import { type ChartColours, closeTo, itemColour } from "./colours";
import { type Animation, colourById, type CommonProps, EASE_IN_OUT, EASE_OUT, edgeOf, fitText, FONT_SANS, inkA, inkOf, ramp, wrapText, TitleLines } from "./shared";

// `wait`: seconds after the point before (the first: after the line starts); empty uses `stagger`.
export type TimelinePoint = { date: string; label: string; detail?: string; wait?: number | null };

// A timeline after the first: `wait` is seconds after the one before has drawn (empty uses `between`).
export type MoreTimeline = { heading?: string; points: TimelinePoint[]; itemColours?: (string | null)[]; wait?: number | null; at?: number | null }; // its own start, in seconds from the start of the graphic, from a Resolve marker (else the wait)

export type TimelineProps = CommonProps & {
  title?: string;
  heading?: string; // over the first timeline, when there are two
  more?: MoreTimeline[];
  between?: number;
  points?: TimelinePoint[];
  pointsText?: string; // before points had their own rows
  direction?: "across" | "down"; // always down on a side panel
  // Full screen (422 HQ), or on a side panel over footage (4444); older timelines are full screen.
  layout?: Layout;
  side?: "left" | "right";
  panelWidthPct?: number;
  note?: string;
  noteWait?: number | null; // seconds after the last point; empty is 0.3
  stagger?: number; // seconds between points, unless a point has its own wait
  colours?: ChartColours;
  chartColour?: string;
  palette?: string;
  itemColours?: (string | null)[]; // by point
  // "flows": the line keeps moving towards the next point through the wait;
  // "stops": it rests at each point and only moves for `travel` seconds before the next.
  lineMove?: "flows" | "stops";
  travel?: number;
  startCap?: Cap;
  endCap?: Cap;
  animation?: Animation;
};

export type Cap = "none" | "spot" | "bar" | "arrow";

export const MAX_POINTS = 10;
export const MAX_TIMELINES = 2;

// What the timings need from the props.
type Timing = Pick<TimelineProps, "points" | "pointsText" | "stagger" | "noteWait" | "note" | "title" | "heading" | "more" | "between" | "itemColours">;

/** The graphic's timelines: the first from the top-level fields, then any more. */
export const timelinesOf = (p: Timing): MoreTimeline[] => [
  { heading: p.heading, points: timelinePoints(p), itemColours: p.itemColours },
  ...(p.more ?? []).slice(0, MAX_TIMELINES - 1).map((m) => ({ ...m, points: (m.points ?? []).slice(0, MAX_POINTS) })),
];

/**
 * With several timelines: when each one's area starts (its heading comes in, its
 * line starts 0.4 s later, or 0.1 s without a heading), when each line is done,
 * and when the note comes in. `start` is when the content may start.
 */
export const timelinePlan = (p: Timing, start: number) => {
  const list = timelinesOf(p);
  const starts: number[] = [];
  const ends: number[] = [];
  list.forEach((t, i) => {
    const s = i ? (typeof t.at === "number" ? Math.max(starts[i - 1], t.at) : ends[i - 1] + (t.wait ?? p.between ?? 0.8)) : start + (p.title?.trim() ? 0.4 : 0);
    starts.push(s);
    ends.push(s + (t.heading?.trim() ? 0.4 : 0.1) + timelineTimes({ ...p, points: t.points, pointsText: undefined }).lineEnd);
  });
  return { list, starts, ends, note: ends[ends.length - 1] + (p.noteWait ?? 0.3) };
};
const LINE_START = 0.6; // the first point comes this long after the line can start

/** The graphic's points, reading the older one-box form too. */
export const timelinePoints = (p: Pick<TimelineProps, "points" | "pointsText">) => (p.points ?? parsePoints(p.pointsText ?? "")).slice(0, MAX_POINTS);

/** When each point comes in and when the note does, in seconds from when the line starts. */
export const timelineTimes = (p: Pick<TimelineProps, "points" | "pointsText" | "stagger" | "noteWait">) => {
  const stagger = p.stagger ?? 0.9;
  const at: number[] = [];
  timelinePoints(p).forEach((q, i) => at.push((i ? at[i - 1] : LINE_START) + (q.wait ?? (i ? stagger : 0))));
  const last = at.length ? at[at.length - 1] : LINE_START;
  // A safe guess at when the line reaches its end (the template knows exactly): it
  // carries on past the last point at the pace it had, slowing to a stop.
  const lastGap = at.length > 1 ? last - at[at.length - 2] : (p.stagger ?? 0.9);
  const lineEnd = last + Math.min(2.5, Math.max(0.4, 0.9 * lastGap));
  return { at, lineEnd, note: lineEnd + (p.noteWait ?? 0.3) };
};

type Ease = (x: number) => number;
const LINEAR: Ease = (x) => x;
const IN_QUAD: Ease = (x) => x * x;
const OUT_QUAD: Ease = (x) => 1 - (1 - x) * (1 - x);
type Move = { t0: number; t1: number; v0: number; v1: number; ease: Ease };

/**
 * How the line draws, as moves from one place on it to the next (0 is its start,
 * 1 its end; `stops` gives the start, each point and the end, `at` when each
 * point comes in). It picks up speed into the first point and, after the last,
 * carries on at the pace it had and slows to a stop at its end, so its ends are
 * part of one movement. Flowing, it moves steadily from point to point; stopping,
 * it rests at each and moves (eased) only for `travel` before the next, and its
 * last move carries on through the last point to the end.
 */
export const lineMoves = (stops: number[], at: number[], stopping: boolean, travel: number, earliest: number) => {
  const n = at.length;
  const moves: Move[] = [];
  const speed = (d: number, t: number) => d / Math.max(0.05, t);
  const add = (m: Move) => m.t1 > m.t0 && moves.push(m);
  const tail = (from: number, v: number) => {
    const d = 1 - stops[n];
    const len = d > 0 ? Math.min(2.5, Math.max(0.3, (2 * d) / Math.max(0.01, v))) : 0;
    add({ t0: from, t1: from + len, v0: stops[n], v1: 1, ease: OUT_QUAD });
    return from + len;
  };
  if (!stopping) {
    const v = n > 1 ? speed(stops[2] - stops[1], at[1] - at[0]) : speed(stops[1], 0.6);
    const lead = Math.min(2, Math.max(0.3, (2 * stops[1]) / Math.max(0.01, v)));
    add({ t0: Math.max(earliest, at[0] - lead), t1: at[0], v0: 0, v1: stops[1], ease: IN_QUAD });
    for (let i = 1; i < n; i++) add({ t0: at[i - 1], t1: Math.max(at[i - 1] + 0.001, at[i]), v0: stops[i], v1: stops[i + 1], ease: LINEAR });
    const vLast = n > 1 ? speed(stops[n] - stops[n - 1], at[n - 1] - at[n - 2]) : v;
    return { moves, end: tail(at[n - 1], vLast) };
  }
  const eased: Ease = (x) => EASE_IN_OUT(x);
  // Into the first point: eased, unless it's also the last (then it carries on).
  const firstFrom = Math.max(earliest, at[0] - travel);
  add({ t0: firstFrom, t1: at[0], v0: 0, v1: stops[1], ease: n > 1 ? eased : IN_QUAD });
  for (let i = 1; i < n - 1; i++) {
    add({ t0: Math.max(at[i - 1], at[i] - travel), t1: Math.max(at[i - 1] + 0.001, at[i]), v0: stops[i], v1: stops[i + 1], ease: eased });
  }
  if (n > 1) {
    const from = Math.max(at[n - 2], at[n - 1] - travel);
    const t1 = Math.max(from + 0.001, at[n - 1]);
    add({ t0: from, t1, v0: stops[n - 1], v1: stops[n], ease: IN_QUAD });
    return { moves, end: tail(at[n - 1], (2 * (stops[n] - stops[n - 1])) / (t1 - from)) };
  }
  return { moves, end: tail(at[0], (2 * stops[1]) / Math.max(0.05, at[0] - firstFrom)) };
};

/** Where the line has got to at time `t`. */
export const lineAt = (moves: Move[], t: number) => {
  let v = 0;
  for (const m of moves) {
    if (t < m.t0) break;
    v = t >= m.t1 ? m.v1 : m.v0 + (m.v1 - m.v0) * m.ease((t - m.t0) / (m.t1 - m.t0));
  }
  return v;
};

/** Each dot's colour, and whether every dot gets a thin edge (one is close to the background). */
export const timelineInks = (p: Pick<TimelineProps, "colours" | "chartColour" | "palette" | "itemColours" | "colour">, n: number) => {
  const cols = Array.from({ length: n }, (_, i) => itemColour(p, i, "white", inkOf(p.colour)));
  const edged = (p.colours ?? "white") !== "white" && cols.some((c) => closeTo(c, colourById(p.colour).hex));
  return { cols, edged };
};

/**
 * Points from typed lines: "date | label | detail" (or tabs), or "date, label",
 * "date: label" or "date – label" (spaces round the dash, so 1793–94 stays a date).
 */
export const parsePoints = (text: string): TimelinePoint[] =>
  (text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      if (/[\t|]/.test(l)) {
        const [date, label = "", detail = ""] = l.split(/\s*[\t|]\s*/);
        return { date, label, ...(detail ? { detail } : {}) };
      }
      const m = l.match(/^(.+?)(?:,\s+|:\s+|\s+[–—-]\s+)(.+)$/);
      return m ? { date: m[1], label: m[2] } : { date: l, label: "" };
    });

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** A cap on one end of the line at (x, y): a spot, a bar across it, or an arrowhead pointing on. */
const LineCap: React.FC<{ kind?: Cap; x: number; y: number; across: boolean; dot: number; lineW: number; colour: string; show: number }> = ({
  kind,
  x,
  y,
  across,
  dot,
  lineW,
  colour,
  show,
}) => {
  if (!kind || kind === "none" || show <= 0) return null;
  const at = (w: number, h: number): React.CSSProperties => ({ position: "absolute", left: x - w / 2, top: y - h / 2, width: w, height: h, scale: `${show}` });
  if (kind === "spot") {
    const d = Math.round(dot * 0.5);
    return <div style={{ ...at(d, d), borderRadius: "50%", background: colour }} />;
  }
  if (kind === "bar") {
    const len = Math.round(dot * 1.1);
    return <div style={{ ...at(across ? lineW : len, across ? len : lineW), borderRadius: lineW, background: colour }} />;
  }
  // The arrowhead sits just past the end, pointing the way the line runs.
  const size = Math.round(dot * 0.75);
  const box = at(size, size);
  return (
    <svg viewBox="0 0 10 10" style={{ ...box, left: across ? x - size * 0.2 : x - size / 2, top: across ? y - size / 2 : y - size * 0.2, overflow: "visible" }}>
      <polygon points={across ? "0,0 10,5 0,10" : "0,0 10,0 5,10"} fill={colour} />
    </svg>
  );
};

// `sub`: one of several timelines (its title is its heading, smaller; no note); `index` names its beats.
// With several, `slots` spaces the points as if there were that many and `reserve`
// keeps room for a heading it hasn't got, so the timelines line up.
const TimelineContent: React.FC<{ p: TimelineProps; area: Area; sub?: boolean; index?: number; slots?: number; reserve?: boolean }> = ({
  p,
  area,
  sub,
  index = 0,
  slots,
  reserve,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { width: w, height: h, u } = area;
  const points = timelinePoints(p);
  const n = Math.max(1, points.length);
  const spaces = Math.max(n, slots ?? 0);
  const across = (p.direction ?? "across") === "across";
  const s = p.textScale;
  const ink = timelineInks(p, n);

  const title = (p.title ?? "").trim();
  // A timeline on its own takes the graphic's title (sized for a side panel there); one
  // of several has a smaller heading, on one line.
  const top = sub ? null : areaTitle(title, area, s, 50);
  const titleSize = top ? top.size : Math.round(44 * u * s);
  const titleLines = top ? top.lines : title ? wrapText(title, w, titleSize).slice(0, 1) : [];
  const titleH = top ? top.h : titleLines.length || reserve ? Math.max(1, titleLines.length) * titleSize * 1.15 + 24 * u : 0;

  const note = sub ? "" : (p.note ?? "").trim();
  const noteSize = Math.round(34 * u * s);
  const noteLines = note ? wrapText(note, w - 80 * u, noteSize).slice(0, 3) : [];
  const noteH = noteLines.length ? noteLines.length * noteSize * 1.25 + 60 * u : 0;
  const bodyTop = titleH;
  const bodyH = h - titleH - (noteH ? noteH + 40 * u : 0);

  // The line reaches each point as it comes in, drawing steadily between them.
  const start = area.start + (title ? 0.4 : 0.1);
  const times = timelineTimes(p);
  const pointAt = (i: number) => start + (times.at[i] ?? LINE_START);
  // Where the line has got to (0 at its start, 1 at its end), given where each point
  // sits on it (`stops`: the start, each point, the end); and when it reaches its end.
  const stopping = (p.lineMove ?? "flows") === "stops";
  const travel = p.travel ?? 0.6;
  let lineEnd = start + times.lineEnd;
  let lineBegin = start;
  const along = (stops: number[]) => {
    const m = lineMoves(stops, points.map((_, i) => pointAt(i)), stopping, travel, area.start);
    lineEnd = m.end;
    lineBegin = m.moves[0]?.t0 ?? start;
    return lineAt(m.moves, frame / fps);
  };

  const dot = Math.round(34 * u * s);
  const pop = (i: number) => interpolate(frame / fps, [pointAt(i) - 0.05, pointAt(i) + 0.25], [0, 1], { ...clamp, easing: EASE_OUT });
  // A point can go by itself; the line stays.
  const pointKey = (i: number) => `tl:${index ?? 0}:point:${i}`;
  const pointLeft = (i: number) => itemLeft(p.itemTimes, pointKey(i), frame, fps);
  const textIn = (i: number, delay = 0) => leaving(rise(ramp(frame, fps, pointAt(i) + delay, 0.5), u, 14), pointLeft(i));
  const titleKey = sub ? `tl:${index ?? 0}:head` : "title";
  const titleAt = itemAt(p.itemTimes, titleKey, area.start);
  // The line and its caps are solid white (black on White), made see-through together,
  // so they never show a darker overlap.
  const lineColour = inkOf(p.colour);
  const lineOpacity = 0.55;
  // The start cap comes with the line; the end cap pops on as the line reaches it.
  const startShow = (_drawn: number) => interpolate(frame / fps, [lineBegin, lineBegin + 0.25], [0, 1], { ...clamp, easing: EASE_OUT });
  const endShow = () => interpolate(frame / fps, [lineEnd - 0.05, lineEnd + 0.25], [0, 1], { ...clamp, easing: EASE_OUT });
  const dotPaint = (i: number): React.CSSProperties => ({
    background: ink.cols[i],
    opacity: pointLeft(i),
    ...(ink.edged ? { boxShadow: `inset 0 0 0 ${Math.max(2, dot * 0.1)}px ${edgeOf(p.colour)}` } : {}),
  });
  const lineW = Math.max(2, Math.round(6 * u));

  let body: React.ReactNode;
  if (across) {
    // Dates above the line, labels (and detail) below, each centred on its dot.
    const cell = w / spaces;
    const textW = cell - 30 * u;
    const dateSize = Math.min(Math.round(56 * u * s), fitText(points.map((q) => q.date), textW, 200 * u, 56 * u * s, { gapEm: 0 }));
    const below = bodyH * 0.55;
    const labelSize = Math.min(...points.map((q) => fitText([q.label, ...(q.detail ? [q.detail] : [])], textW, below - 40 * u, 36 * u * s, { gapEm: 0.5 })));
    const lineY = bodyTop + bodyH * 0.4;
    const x = (i: number) => cell * (i + 0.5);
    const x0 = Math.max(0, x(0) - cell * 0.45);
    const x1 = Math.min(w, x(n - 1) + cell * 0.45);
    const drawn = along([0, ...points.map((_, i) => (x(i) - x0) / (x1 - x0)), 1]);
    body = (
      <>
        <div style={{ position: "absolute", inset: 0, opacity: lineOpacity }}>
          <div style={{ position: "absolute", left: x0, top: lineY - lineW / 2, height: lineW, width: (x1 - x0) * drawn, background: lineColour, borderRadius: lineW }} />
          <LineCap kind={p.startCap === "arrow" ? "bar" : p.startCap} x={x0} y={lineY} across dot={dot} lineW={lineW} colour={lineColour} show={startShow(drawn)} />
          <LineCap kind={p.endCap} x={x1} y={lineY} across dot={dot} lineW={lineW} colour={lineColour} show={endShow()} />
        </div>
        {points.map((q, i) => (
          <React.Fragment key={i}>
            <div
              style={{ position: "absolute", left: x(i) - textW / 2, width: textW, bottom: h - lineY + dot * 0.9, textAlign: "center", fontSize: dateSize, fontWeight: 700, lineHeight: 1.1, ...textIn(i) }}
            >
              {q.date}
            </div>
            <div style={{ position: "absolute", left: x(i) - dot / 2, top: lineY - dot / 2, width: dot, height: dot, borderRadius: "50%", ...dotPaint(i), scale: `${pop(i)}` }} />
            <div style={{ position: "absolute", left: x(i) - textW / 2, width: textW, top: lineY + dot * 1.1, textAlign: "center", fontSize: labelSize, lineHeight: 1.25, ...textIn(i, 0.15) }}>
              {q.label}
              {q.detail && <div style={{ fontSize: labelSize * 0.8, opacity: 0.8, marginTop: labelSize * 0.5 }}>{q.detail}</div>}
            </div>
          </React.Fragment>
        ))}
      </>
    );
  } else {
    // The line down the left; each date, then its label, beside its dot.
    const row = bodyH / spaces;
    const left = dot * 1.8;
    const textW = w - left;
    const dateSize = Math.min(Math.round(46 * u * s), Math.round(row * 0.42));
    const labelSize = Math.min(
      Math.round(34 * u * s),
      ...points.map((q) => fitText([q.label + (q.detail ? ` ${q.detail}` : "")], textW, Math.max(row - dateSize * 1.3, row * 0.4), 34 * u * s, { gapEm: 0 })),
    );
    const y = (i: number) => bodyTop + row * i + dateSize * 0.6;
    const y0 = y(0) - Math.min(row * 0.3, 30 * u);
    const y1 = y(n - 1) + Math.min(row * 0.5, 60 * u);
    const drawn = along([0, ...points.map((_, i) => (y(i) - y0) / (y1 - y0)), 1]);
    const lineX = dot / 2;
    body = (
      <>
        <div style={{ position: "absolute", inset: 0, opacity: lineOpacity }}>
          <div style={{ position: "absolute", left: lineX - lineW / 2, top: y0, width: lineW, height: (y1 - y0) * drawn, background: lineColour, borderRadius: lineW }} />
          <LineCap kind={p.startCap === "arrow" ? "bar" : p.startCap} x={lineX} y={y0} across={false} dot={dot} lineW={lineW} colour={lineColour} show={startShow(drawn)} />
          <LineCap kind={p.endCap} x={lineX} y={y1} across={false} dot={dot} lineW={lineW} colour={lineColour} show={endShow()} />
        </div>
        {points.map((q, i) => (
          <React.Fragment key={i}>
            <div style={{ position: "absolute", left: lineX - dot / 2, top: y(i) - dot / 2, width: dot, height: dot, borderRadius: "50%", ...dotPaint(i), scale: `${pop(i)}` }} />
            <div style={{ position: "absolute", left, width: textW, top: y(i) - dateSize * 0.6, ...textIn(i) }}>
              <div style={{ fontSize: dateSize, fontWeight: 700, lineHeight: 1.2 }}>{q.date}</div>
              <div style={{ fontSize: labelSize, lineHeight: 1.25, ...textIn(i, 0.15) }}>
                {q.label}
                {q.detail && <span style={{ opacity: 0.8 }}> {q.detail}</span>}
              </div>
            </div>
          </React.Fragment>
        ))}
      </>
    );
  }

  const noteAt = itemAt(p.itemTimes, "note", lineEnd + (p.noteWait ?? 0.3));
  useBeats([
    ...(title ? [{ at: titleAt, label: short(title), kind: "note", ...itemBeat(p.itemTimes, titleKey) } as Beat] : []),
    ...points.map((q, i): Beat => ({
      at: pointAt(i),
      label: short(`${q.date} ${q.label}`),
      kind: "item",
      // A later timeline's first point drags its wait; its other points their own.
      id: !index ? `point${i}` : i === 0 ? `more${index - 1}` : `more${index - 1}point${i}`,
      endKey: pointKey(i),
      until: itemUntil(p.itemTimes, pointKey(i)),
    })),
    ...(noteLines.length ? [{ at: noteAt, label: short(note), kind: "note", ...itemBeat(p.itemTimes, "note") } as Beat] : []),
  ]);
  return (
    <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
      <TitleLines lines={titleLines} size={titleSize} style={{ ...leaving(rise(ramp(frame, fps, titleAt, 0.6), u), itemLeft(p.itemTimes, titleKey, frame, fps)) }} />
      {body}
      {noteLines.length > 0 && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            padding: `${30 * u}px ${40 * u}px`,
            background: inkA(p.colour, 0.12),
            border: `${Math.max(1, 2 * u)}px solid ${inkA(p.colour, 0.5)}`,
            borderRadius: 14 * u,
            fontSize: noteSize,
            fontWeight: 700,
            lineHeight: 1.25,
            textAlign: "center",
            ...leaving(rise(ramp(frame, fps, noteAt, 0.6), u), itemLeft(p.itemTimes, "note", frame, fps)),
          }}
        >
          {noteLines.join(" ")}
        </div>
      )}
    </div>
  );
};

/** Two timelines under the title: stacked when across or on a side panel, side by side when down; the note after the last. */
const Timelines: React.FC<{ p: TimelineProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const plan = timelinePlan(p, area.start);
  const { width: w, height: h, u } = area;
  const across = (p.direction ?? "across") === "across";
  const stack = across || area.layout === "panel";
  const title = (p.title ?? "").trim();
  const { size: titleSize, lines: titleLines, h: titleH } = areaTitle(title, area, p.textScale, 50);
  const note = (p.note ?? "").trim();
  const noteSize = Math.round(34 * u * p.textScale);
  const noteLines = note ? wrapText(note, w - 80 * u, noteSize).slice(0, 3) : [];
  const noteH = noteLines.length ? noteLines.length * noteSize * 1.25 + 60 * u + 40 * u : 0;
  const gap = (across ? 40 : 90) * u;
  const bodyH = h - titleH - noteH;
  const n = plan.list.length;
  const cellW = stack ? w : (w - gap * (n - 1)) / n;
  const cellH = stack ? (bodyH - gap * (n - 1)) / n : bodyH;
  const noteAt = itemAt(p.itemTimes, "note", plan.note);
  useBeats([
    ...(title ? [{ at: itemAt(p.itemTimes, "title", area.start), label: short(title), kind: "note", ...itemBeat(p.itemTimes, "title") } as Beat] : []),
    ...(noteLines.length ? [{ at: noteAt, label: short(note), kind: "note", ...itemBeat(p.itemTimes, "note") } as Beat] : []),
  ]);
  return (
    <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
      <TitleLines lines={titleLines} size={titleSize} style={{ ...leaving(rise(ramp(frame, fps, itemAt(p.itemTimes, "title", area.start), 0.6), u), itemLeft(p.itemTimes, "title", frame, fps)) }} />
      {plan.list.map((t, i) => (
        <div key={i} style={{ position: "absolute", top: titleH + (stack ? i * (cellH + gap) : 0), left: stack ? 0 : i * (cellW + gap), width: cellW, height: cellH }}>
          <TimelineContent
            p={{ ...p, title: t.heading ?? "", points: t.points, pointsText: undefined, itemColours: t.itemColours }}
            area={{ ...area, width: cellW, height: cellH, start: plan.starts[i] }}
            sub
            index={i}
            slots={Math.max(...plan.list.map((x) => x.points.length))}
            reserve={plan.list.some((x) => x.heading?.trim())}
          />
        </div>
      ))}
      {noteLines.length > 0 && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            padding: `${30 * u}px ${40 * u}px`,
            background: inkA(p.colour, 0.12),
            border: `${Math.max(1, 2 * u)}px solid ${inkA(p.colour, 0.5)}`,
            borderRadius: 14 * u,
            fontSize: noteSize,
            fontWeight: 700,
            lineHeight: 1.25,
            textAlign: "center",
            ...leaving(rise(ramp(frame, fps, noteAt, 0.6), u), itemLeft(p.itemTimes, "note", frame, fps)),
          }}
        >
          {noteLines.join(" ")}
        </div>
      )}
    </div>
  );
};

/** On a side panel a timeline always runs down: across has no room. */
export const timelineDirection = (p: Pick<TimelineProps, "direction" | "layout">) => (panelOrFull(p.layout) === "panel" ? "down" : (p.direction ?? "across"));

export const Timeline: React.FC<TimelineProps> = (p) => {
  const q = { ...p, direction: timelineDirection(p) };
  return (
    <LayoutFrame {...q} layout={panelOrFull(p.layout)} footage={overFootage({ ...p, layout: panelOrFull(p.layout) })}>
      {(area) => (timelinesOf(q).length > 1 ? <Timelines p={q} area={area} /> : <TimelineContent p={q} area={area} />)}
    </LayoutFrame>
  );
};

/** How long the timeline takes to draw and settle, so the graphic can be long enough to hold it. */
export const timelineSeconds = (p: Timing) => {
  if ((p.more ?? []).length) {
    // The frame comes in over 0.6 s (content may start at 0.3); then each timeline, then the note.
    const plan = timelinePlan(p, 0.3);
    return (p.note?.trim() ? plan.note + 0.6 : plan.ends[plan.ends.length - 1] + 0.5) + 0.3;
  }
  const t = timelineTimes(p);
  // After the frame comes in (0.6 s) and the title (0.4 s): the last point's text, or the note.
  return 0.6 + (p.title ? 0.4 : 0.1) + (p.note?.trim() ? t.note + 0.6 : t.lineEnd + 0.5);
};
