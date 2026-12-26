// The range chart (21 Nov 2026): a row for each label, showing where its numbers fall on one
// scale. How many numbers a row has sets what's drawn: 1 a mark; 2 a bar from low to high;
// 3 a line from low to high with a mark at the middle; 4 a line with a bar over the middle
// two; 5 (say the 10th, 25th, 50th, 75th and 90th percentiles) the line, the bar over the
// middle half and a mark at the median. A cell after the label that isn't a number is a note
// under it ("1,736 videos"). Numbers can be shown as minutes and seconds.
import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import type { Area } from "./layouts";
import { closeTo, withAlpha } from "./colours";
import { cellsOf, numberOrTimeIn } from "./chartData";
import { colourById, edgeOf, FONT_SANS, inkA, inkOf, wrapText } from "./shared";

export type RangeRow = { label: string; note: string; values: number[] };

/** One row per line: a label, an optional note, then one to five numbers (more are left out), low to high. */
export const parseRanges = (text: string | undefined): RangeRow[] => {
  const lines = (text ?? "").split("\n").filter((l) => l.trim());
  const tabs = /\t/.test(text ?? "");
  return lines.flatMap((line) => {
    const cells = cellsOf(line, tabs).map((c) => c.trim());
    const label = cells[0] ?? "";
    let rest = cells.slice(1);
    const note = rest.length && numberOrTimeIn(rest[0]) === null ? rest[0] : "";
    if (note) rest = rest.slice(1);
    const values = rest.map(numberOrTimeIn).filter((v): v is number => v !== null).slice(0, 5).sort((a, b) => a - b);
    return values.length ? [{ label, note, values }] : [];
  });
};

/** A row's middle (its mark), if it has one: the middle of 1, 3 or 5 numbers. */
export const rangeMiddle = (r: RangeRow) => (r.values.length % 2 ? r.values[(r.values.length - 1) / 2] : null);

/** The note to start from, for the numbers there are. */
export const rangeNoteFor = (rows: RangeRow[]) => {
  const n = Math.max(0, ...rows.map((r) => r.values.length));
  if (n >= 5) return "The bar shows the middle half, the mark is the middle value, and the lines reach the lowest and highest.";
  if (n === 4) return "The bar shows the middle half, and the lines reach the lowest and highest.";
  if (n === 3) return "The mark is the middle value, and the line runs from the lowest to the highest.";
  if (n === 2) return "Each bar runs from the lowest to the highest.";
  return "";
};

/** Minutes as m:ss, or h:mm:ss from an hour. */
export const minutesText = (v: number) => {
  const all = Math.round(Math.max(0, v) * 60);
  const h = Math.floor(all / 3600);
  const m = Math.floor(all / 60) % 60;
  const s = String(all % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};

/** Round steps for a scale from `lo` to `hi`: 3 to 6 of them, each 1, 2, 2.5 or 5 times a power of ten. */
export const rangeTicks = (lo: number, hi: number) => {
  const span = hi - lo || 1;
  for (const k of [6, 5, 4, 3]) {
    const step = span / k;
    const pow = 10 ** Math.floor(Math.log10(step));
    if ([1, 2, 2.5, 5, 10].some((f) => Math.abs(step - f * pow) < 1e-9 * span)) return Array.from({ length: k + 1 }, (_, i) => lo + i * step);
  }
  return [lo, hi];
};

/** The top of a range chart's scale: a round number at or above the highest value. */
const niceTop = (m: number) => {
  if (m <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(m));
  for (const f of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m <= f * pow + 1e-9) return f * pow;
  return 10 * pow;
};

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const RangeChart: React.FC<{
  rows: RangeRow[];
  area: Area;
  colour: string; // the background's id
  textScale: number;
  plotTop: number;
  plotH: number;
  note: string | null; // the line under the title, if on
  axisMax?: number | null;
  fmt: (v: number) => string; // a value as shown (with Before and After, or as m:ss)
  tick: (v: number) => string; // a scale number
  showValues: boolean;
  col: (i: number) => string;
  rowAt: (i: number) => number; // when each row starts coming in, in seconds
  growSeconds: number; // how long a row takes to come in
  rowLeft: (i: number) => number; // 1 → 0 as a row goes
  dim: (i: number) => number; // 1, or less for rows faded back by a highlight
  line: { value: number; text: string; at: number } | null; // a line across (a target or the average)
}> = ({ rows, area, colour, textScale, plotTop, plotH, note, axisMax, fmt, tick, showValues, col, rowAt, growSeconds, rowLeft, dim, line }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { width: w, u } = area;
  const ink = inkOf(colour);
  const bg = colourById(colour).hex;
  const all = rows.flatMap((r) => r.values).concat(line ? [line.value] : []);
  const lo = Math.min(0, ...all) < 0 ? -niceTop(-Math.min(...all)) : 0;
  const hi = axisMax && axisMax > lo ? axisMax : niceTop(Math.max(...all, lo + 1));
  const over = all.some((v) => v > hi + 1e-9);
  const ticks = rangeTicks(lo, hi);
  const n = rows.length;

  const axisSize = 26 * u * textScale;
  const noteSize = Math.max(18 * u, 28 * u * textScale);
  const noteLines = note ? wrapText(note, w, noteSize).slice(0, 3) : [];
  const noteH = noteLines.length ? noteLines.length * noteSize * 1.3 + 24 * u : 0;
  const rowsTop = plotTop + noteH;
  const slot = (plotH - noteH - axisSize * 2.2) / Math.max(1, n);
  const labelSize = Math.max(18 * u, Math.min(40 * u * textScale, slot * 0.34));
  const noteRowSize = labelSize * 0.78;
  const longest = Math.max(1, ...rows.map((r) => Math.max(r.label.length, r.note.length * 0.8)));
  const labelW = Math.min(w * 0.36, longest * labelSize * 0.52 + 30 * u);
  const valueSize = Math.max(16 * u, Math.min(36 * u * textScale, slot * 0.3));
  // Room on the right for a value beside the highest mark, and the scale's last number.
  const plotL = labelW;
  const plotW = w - labelW - 30 * u;
  const xOf = (v: number) => plotL + ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * plotW;
  const boxH = Math.min(slot * 0.38, 64 * u);
  const thick = Math.max(4 * u, boxH * 0.14);
  const markW = Math.max(7 * u, boxH * 0.16);
  const axisIn = interpolate(frame, [rowAt(0) * fps - 0.4 * fps, rowAt(0) * fps + 0.1 * fps], [0, 1], clamp);
  const ease = (x: number) => 1 - (1 - x) ** 3;
  const stage = (g: number, a: number, b: number) => ease(interpolate(g, [a, b], [0, 1], clamp));

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: FONT_SANS, color: ink }}>
      {noteLines.length > 0 && (
        <div style={{ position: "absolute", left: 0, right: 0, top: plotTop, fontSize: noteSize, lineHeight: 1.3, opacity: 0.75 * axisIn }}>
          {noteLines.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
      {/* The scale: faint lines up through the rows, numbers along the bottom. */}
      {ticks.map((t, k) => (
        <React.Fragment key={k}>
          <div style={{ position: "absolute", left: xOf(t), top: rowsTop, height: slot * n, width: 2 * u, background: inkA(colour, t === 0 ? 0.3 : 0.12), opacity: axisIn }} />
          <div data-words="figure" style={{ position: "absolute", left: xOf(t), top: rowsTop + slot * n + axisSize * 0.5, translate: "-50% 0", fontSize: axisSize, opacity: 0.75 * axisIn, whiteSpace: "nowrap" }}>
            {tick(t)}
            {over && k === ticks.length - 1 ? "+" : ""}
          </div>
        </React.Fragment>
      ))}
      {rows.map((r, i) => {
        const len = Math.max(0.6, growSeconds);
        const g = interpolate(frame, [rowAt(i) * fps, (rowAt(i) + len) * fps], [0, 1], clamp);
        const shown = interpolate(g, [0, 0.12], [0, 1], clamp) * rowLeft(i) * dim(i);
        const c = col(i);
        // A colour close to the background gets an edge, as bars do.
        const edge = closeTo(c, bg) ? edgeOf(colour) : undefined;
        const y = rowsTop + i * slot;
        const mid = y + slot / 2;
        const v = r.values;
        const m = rangeMiddle(r);
        // The bar: the middle two of 4 or 5, all of 2.
        const box = v.length === 2 ? [v[0], v[1]] : v.length >= 4 ? [v[1], v[v.length - 2]] : null;
        // Everything grows out from the middle (the mark, or the bar's middle).
        const centre = m ?? (box ? (box[0] + box[1]) / 2 : v[0]);
        const markIn = stage(g, 0, 0.3);
        const boxIn = stage(g, m === null ? 0 : 0.15, 0.65);
        const linesIn = stage(g, box ? 0.45 : 0.15, 1);
        const along = (from: number, to: number, f: number) => from + (to - from) * f;
        const lineEnds = v.length >= 3 ? [v[0], v[v.length - 1]] : null;
        const valueText = m !== null ? fmt(m * stage(g, 0, 0.9)) : box ? `${fmt(box[0])} – ${fmt(box[1])}` : "";
        const valueX = m !== null ? xOf(m) + markW / 2 + 12 * u : box ? xOf(box[1]) + 14 * u : xOf(v[0]) + 14 * u;
        return (
          <React.Fragment key={i}>
            <div style={{ position: "absolute", left: 0, top: y, width: labelW - 24 * u, height: slot, display: "flex", flexDirection: "column", justifyContent: "center", opacity: shown }}>
              <div style={{ fontSize: labelSize, fontWeight: 600, lineHeight: 1.1 }}>{r.label}</div>
              {r.note && <div style={{ fontSize: noteRowSize, opacity: 0.7, lineHeight: 1.2, marginTop: 4 * u }}>{r.note}</div>}
            </div>
            {/* A faint line under each row, as a table's. */}
            <div style={{ position: "absolute", left: plotL, width: plotW, top: y + slot - 1 * u, height: 2 * u, background: inkA(colour, 0.1), opacity: axisIn }} />
            <div style={{ position: "absolute", inset: 0, opacity: shown }}>
              {lineEnds && (
                <div
                  style={{
                    position: "absolute",
                    left: xOf(along(centre, lineEnds[0], linesIn)),
                    width: xOf(along(centre, lineEnds[1], linesIn)) - xOf(along(centre, lineEnds[0], linesIn)),
                    top: mid - thick / 2,
                    height: thick,
                    borderRadius: thick / 2,
                    background: withAlpha(c, 0.85),
                  }}
                />
              )}
              {box && (
                <div
                  style={{
                    position: "absolute",
                    left: xOf(along(centre, box[0], boxIn)),
                    width: xOf(along(centre, box[1], boxIn)) - xOf(along(centre, box[0], boxIn)),
                    top: mid - boxH / 2,
                    height: boxH,
                    borderRadius: 8 * u,
                    background: v.length === 2 ? withAlpha(c, 0.85) : withAlpha(c, 0.45),
                    boxShadow: edge ? `inset 0 0 0 ${3 * u}px ${edge}` : undefined,
                  }}
                />
              )}
              {m !== null && (
                <div
                  style={{
                    position: "absolute",
                    left: xOf(m) - markW / 2,
                    width: markW,
                    top: mid - (boxH * 1.5) / 2,
                    height: boxH * 1.5,
                    borderRadius: markW / 2,
                    background: c,
                    boxShadow: edge ? `0 0 0 ${3 * u}px ${edge}` : undefined,
                    scale: `1 ${markIn}`,
                  }}
                />
              )}
              {showValues && valueText && (
                <div data-words="figure" data-says={m !== null ? fmt(m) : valueText}
                  style={{
                    position: "absolute",
                    left: valueX,
                    top: (box || m !== null ? mid - boxH / 2 : mid) - valueSize * 0.15,
                    translate: "0 -100%",
                    fontSize: valueSize,
                    fontWeight: 700,
                    color: c,
                    whiteSpace: "nowrap",
                    opacity: stage(g, 0.1, 0.4),
                  }}
                >
                  {valueText}
                </div>
              )}
            </div>
          </React.Fragment>
        );
      })}
      {line && (
        <AcrossLine x={xOf(line.value)} top={rowsTop - 10 * u} height={slot * n + 20 * u} text={line.text} at={line.at} colour={colour} u={u} size={axisSize * 1.05} />
      )}
    </div>
  );
};

/** A line across a sideways chart (up through its rows), drawing upwards with its words at the top. */
export const AcrossLine: React.FC<{ x: number; top: number; height: number; text: string; at: number; colour: string; u: number; size: number }> = ({ x, top, height, text, at, colour, u, size }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const g = interpolate(frame, [at * fps, (at + 0.8) * fps], [0, 1], { ...clamp, easing: (t) => 1 - (1 - t) ** 3 });
  const ink = inkOf(colour);
  return (
    <>
      <div
        style={{
          position: "absolute",
          left: x - 2 * u,
          top: top + height * (1 - g),
          height: height * g,
          width: 4 * u,
          backgroundImage: `repeating-linear-gradient(to bottom, ${ink} 0 ${14 * u}px, transparent ${14 * u}px ${24 * u}px)`,
        }}
      />
      {text && (
        <div style={{ position: "absolute", left: x, top: top - 8 * u, translate: "-50% -100%", fontSize: size, fontWeight: 700, whiteSpace: "nowrap", opacity: interpolate(g, [0.6, 1], [0, 1], clamp) }}>{text}</div>
      )}
    </>
  );
};

/** A line across an upright chart, drawing from left to right with its words above its right end. */
export const AcrossFlat: React.FC<{ y: number; left: number; width: number; text: string; at: number; colour: string; u: number; size: number }> = ({ y, left, width, text, at, colour, u, size }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const g = interpolate(frame, [at * fps, (at + 0.8) * fps], [0, 1], { ...clamp, easing: (t) => 1 - (1 - t) ** 3 });
  const ink = inkOf(colour);
  return (
    <>
      <div
        style={{
          position: "absolute",
          left,
          top: y - 2 * u,
          width: width * g,
          height: 4 * u,
          backgroundImage: `repeating-linear-gradient(to right, ${ink} 0 ${14 * u}px, transparent ${14 * u}px ${24 * u}px)`,
        }}
      />
      {text && (
        <div style={{ position: "absolute", left: left + width, top: y - 10 * u, translate: "-100% -100%", fontSize: size, fontWeight: 700, whiteSpace: "nowrap", opacity: interpolate(g, [0.6, 1], [0, 1], clamp) }}>{text}</div>
      )}
    </>
  );
};

