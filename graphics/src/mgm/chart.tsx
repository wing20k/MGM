// Chart, full screen: up to three charts side by side under an optional title, or
// one after another, each taking the whole space in turn.
// Each is a bar, line or pie chart drawn from typed (or pasted, or .pptx-imported)
// numbers that grows in, or any picture (an image, or a page of a PDF or deck)
// revealed with a wipe, with its own crop, size and slow zoom.
import { lookAt, type PictureLook, shapeShadow, TintFilters, tintFilter, tintHex } from "./pictureLook";
import { MapSlot } from "./map";
import { isMapSrc, mapHasShadow } from "./mapSrc";
import React from "react";
import { Img, interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, itemBeat as beatOf, itemLeft, LEAVES, leaving, listTimes, short, useBeats } from "./beats";
import { type Area, areaStart, areaTitle, type Layout, LayoutFrame, overFootage, panelOrFull, rise } from "./layouts";
import { type ChartColours, closeTo, type FillStyle, itemColour, lighten, paint, withAlpha } from "./colours";
import { type Animation, colourById, type CommonProps, EASE_IN_OUT, EASE_OUT, edgeOf, FONT_SANS, hasOut, inkA, inkOf, ramp, type TextEdge, wrapText, TitleLines, cropView } from "./shared";
import { type StatVisual, StatBlock, statInks, type StatsProps } from "./stats";
import { boxMove, type Crop, kenBurns, type SlideMove, useNaturalSize } from "./templates";
import { cellsOf, numberIn } from "./chartData";
import { AcrossFlat, AcrossLine, minutesText, parseRanges, RangeChart, rangeMiddle } from "./rangeChart";

export type ChartType = "bar" | "line" | "pie" | "picture" | "stat" | "range";
export type ChartReveal = "up" | "down" | "right" | "left" | "fade";
export type PanelWidth = "narrow" | "normal" | "wide";

// One chart. Graphics saved before multiple charts kept these fields at the top
// level; chartSpecs reads them from there.
export type ChartSpec = {
  chartType?: ChartType;
  title?: string; // shown over this chart when there's more than one
  at?: number | null; // a later chart's own start, in seconds, from a Resolve marker or the timeline (else the stagger, or its share of the time in turn)
  panelWidth?: PanelWidth; // its share of the row, when there's more than one
  dataText?: string;
  horizontal?: boolean;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  image?: string;
  reveal?: ChartReveal;
  // A picture's crop and slow zoom spot (fractions of the whole image), its size in
  // its panel (0.25-1 of the most that fits), and its slow zoom and shadow.
  crop?: Crop | null;
  focus?: { x: number; y: number } | null;
  imageScale?: number;
  slowZoom?: "off" | "in" | "out" | "boxes";
  move?: SlideMove | null; // "boxes": the start and end boxes, as on a slide
  noShadow?: boolean;
  imageLook?: PictureLook | null; // a see-through picture (an icon, a cut-out) and its colour; its shadow is noShadow
  // Colours (bar, line, pie): white, one colour, or one per bar or slice from a
  // palette, each of which can be changed (by data line). Pies default to multi.
  colours?: ChartColours;
  chartColour?: string; // not `colour`: that's the background
  palette?: string;
  itemColours?: (string | null)[];
  fillStyle?: FillStyle;
  // Pie
  doughnut?: boolean;
  pieLabels?: "legend" | "beside";
  pieValues?: "percent" | "number";
  // Highlight one (21 Nov 2026): a label (bar, slice, point, range row, or a label's group of bars), in its own colour or
  // `highlightColour`, the rest faded back. From the start, or lit at its own time (itemTimes `chart:<n>:highlight`).
  highlight?: string | null;
  highlightAt?: "start" | "time";
  highlightColour?: string | null;
  // A line across (bars, lines and ranges): a target at a value, or the average of the data, drawn in when it has grown.
  across?: { kind: "target" | "average"; value?: number | null; label?: string } | null;
  // Range (21 Nov 2026, rangeChart.tsx): values shown as numbers or minutes (m:ss), the top of the scale (else
  // automatic; anything past it stops at the edge, and the last number gets a +), and the line under the title.
  valueFormat?: "number" | "minutes" | "short"; // short (22 Nov 2026): 12.4k, 1.2m, 3.1bn
  // Bars with several series (columns): side by side, or one after another (22 Nov 2026), the bars moving from one
  // column's values to the next at each column's time (`itemTimes` `chart:<n>:set:<s>`), its name shown large.
  setsInTurn?: boolean;
  axisMax?: number | null;
  note?: string | null;
  // A stat (uses prefix, suffix and decimals too)
  value?: number;
  label?: string;
  visual?: StatVisual;
  outOf?: number;
};

export type ChartProps = CommonProps & TextEdge & {
  title?: string; // over all the charts
  // Full screen (422 HQ), or on a side panel over footage (4444), the charts one above
  // another; older charts are full screen.
  layout?: Layout;
  side?: "left" | "right";
  panelWidthPct?: number;
  backdrop?: "brand" | "footage"; // full screen straight over footage (4444); brand if unset
  charts?: ChartSpec[];
  // Several charts: together (side by side, or one above another on a side panel), or
  // in turn, each taking the whole space and going as the next comes in. Older ones are together.
  arrange?: "together" | "stacked" | "inTurn"; // stacked: one above another on full screen, as on a side panel
  stagger?: number; // seconds between charts, together
  count?: StatsProps["count"]; // how stats count
  countSeconds?: number;
  chartType?: ChartType;
  // One "label, value" per line (tab-separated from a spreadsheet works too).
  dataText?: string;
  horizontal?: boolean;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  showValues?: boolean;
  grow?: "together" | "oneByOne";
  growSeconds?: number;
  // Picture
  image?: string;
  reveal?: ChartReveal;
  revealDelay?: number;
  revealSeconds?: number;
  animation?: Animation;
  // The first chart's own start times (from Resolve markers): each bar, growing one
  // by one; otherwise when it grows (or the stat or picture comes in).
  revealTimes?: (number | null)[] | null;
};

export type Point = { label: string; value: number };

export type ChartSeries = { names: string[]; rows: { label: string; values: (number | null)[] }[] };

/**
 * Several series (16 Nov 2026): a first line with a name for each, after the labels' column ("Year, Home, Overseas",
 * or a row pasted from a spreadsheet), then a label and a number for each series on each line. A missing number is a
 * gap. Null for anything else, which is one series (`parseChartData`), as charts have always been read.
 */
export const parseChartSeries = (text: string | undefined): ChartSeries | null => {
  const lines = (text ?? "").split("\n").filter((l) => l.trim());
  if (lines.length < 2) return null;
  const tabs = /\t/.test(text ?? "");
  const names = cellsOf(lines[0], tabs).slice(1).map((s) => s.trim());
  while (names.length && !names[names.length - 1]) names.pop();
  if (names.length < 2) return null;
  const rows = lines.slice(1).map((l) => {
    const cells = cellsOf(l, tabs);
    return { label: (cells[0] ?? "").trim(), values: names.map((_, k) => numberIn(cells[k + 1])) };
  });
  const kept = rows.filter((r) => r.values.some((v) => v !== null));
  return kept.length ? { names: names.map((n, k) => n || `Series ${k + 1}`), rows: kept } : null;
};

/**
 * "Label, value" lines: a tab, comma, colon or space before the number at the end;
 * £, % and thousands commas are fine. With several series (parseChartSeries), the first series.
 */
export const parseChartData = (text: string): Point[] => {
  const many = parseChartSeries(text);
  if (many) return many.rows.filter((r) => r.values[0] !== null).map((r) => ({ label: r.label, value: r.values[0]! }));
  return parseOne(text);
};

const parseOne = (text: string): Point[] =>
  (text ?? "")
    .split("\n")
    .map((line) => {
      const m = line.match(/^(.*?)\s*(?:\t|,\s|:\s*|,|\s)\s*[£$€]?\s*(-?[\d,]*\.?\d+)\s*%?\s*$/);
      if (!m) return null;
      const value = Number(m[2].replace(/,/g, ""));
      return Number.isFinite(value) ? { label: m[1].trim(), value } : null;
    })
    .filter((p): p is Point => p !== null);

/** The charts to draw, at most three. */
export const chartSpecs = (p: ChartProps): ChartSpec[] =>
  p.charts?.length
    ? p.charts.slice(0, 3)
    : [{ chartType: p.chartType, dataText: p.dataText, horizontal: p.horizontal, prefix: p.prefix, suffix: p.suffix, decimals: p.decimals, image: p.image, reveal: p.reveal }];

/**
 * Whether a chart's bars (or a range chart's rows) each come in at a time of their own: bars when chosen (they start
 * together), a range chart's rows unless "together" is chosen.
 */
export const rowsOneByOne = (chartType: ChartType | undefined, grow: ChartProps["grow"]) =>
  chartType === "range" ? (grow ?? "oneByOne") === "oneByOne" : (chartType ?? "bar") === "bar" && grow === "oneByOne";

/** A chart's labels, as drawn: a range chart's rows, several series' labels, or each "label, number" line. */
export const chartLabels = (spec: ChartSpec): string[] =>
  spec.chartType === "range"
    ? parseRanges(spec.dataText).map((r) => r.label)
    : (parseChartSeries(spec.dataText)?.rows ?? parseChartData(spec.dataText ?? "")).map((d) => d.label);

/** Several charts taking the whole space in turn. */
export const chartsInTurn = (p: ChartProps) => p.arrange === "inTurn" && chartSpecs(p).length > 1;

/**
 * When each chart's turn starts, in a graphic `seconds` long: the first with the frame, a later
 * one at its own time (never before the one ahead of it), else sharing the time that's left
 * evenly with the charts after it.
 */
export const chartTurns = (p: ChartProps, seconds: number) => {
  const specs = chartSpecs(p);
  const end = seconds - (hasOut(p.animation) ? 0.5 : 0);
  const times: number[] = [];
  specs.forEach((c, i) => {
    const prev = times[i - 1];
    if (!i) times.push(areaStart(panelOrFull(p.layout), p.animation) + ((p.title ?? "").trim() ? 0.3 : 0));
    else times.push(typeof c.at === "number" ? Math.max(prev + 0.1, c.at) : prev + Math.max(0.1, (end - prev) / (specs.length - i + 1)));
  });
  return times;
};

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** A title's lines and the height it takes above what it's over. */
const PANEL_SHARE: Record<PanelWidth, number> = { narrow: 0.75, normal: 1, wide: 2 };

/** Two or three charts in a row: each one's left edge and width, by its share of the row. */
const panelRow = (specs: ChartSpec[], w: number, gap: number) => {
  const shares = specs.map((c) => PANEL_SHARE[c.panelWidth ?? "normal"] ?? 1);
  const each = (w - gap * (specs.length - 1)) / shares.reduce((a, b) => a + b, 0);
  let left = 0;
  return shares.map((share) => {
    const cell = { left, width: each * share };
    left += cell.width + gap;
    return cell;
  });
};

/** A picture's shown size: its cropped shape, as big as fits, then its own scale. */
const pictureSize = (natural: { w: number; h: number }, crop: Crop | null | undefined, room: { width: number; height: number }, scale = 1) => {
  const own = { w: natural.w * (1 - (crop?.l ?? 0) - (crop?.r ?? 0)), h: natural.h * (1 - (crop?.t ?? 0) - (crop?.b ?? 0)) };
  const f = Math.min(room.width / own.w, room.height / own.h) * scale;
  return { width: own.w * f, height: own.h * f, enlarge: f };
};

/** How much each picture panel is enlarged before any slow zoom (null for other kinds of panel). */
export const chartPictureEnlargements = (p: ChartProps, natural: ({ w: number; h: number } | null)[], full: { width: number; height: number; u: number }) => {
  const specs = chartSpecs(p);
  const area = { ...chartArea(p, full), start: 0 };
  const { width: w, height: h } = area;
  const room = (i: number) => {
    if (specs.length === 1) return { width: w, height: h - areaTitle((p.title ?? "").trim(), area, p.textScale, 40).h };
    const top = areaTitle((p.title ?? "").trim(), area, p.textScale, 50).h;
    const cell = chartCells(specs, area, top, chartsInTurn(p), p.arrange === "stacked")[i];
    return { width: cell.width, height: cell.height - areaTitle((specs[i].title ?? "").trim(), { ...area, width: cell.width }, p.textScale, 40, 0.7).h };
  };
  return specs.map((c, i) => {
    const nat = natural[i];
    return c.chartType === "picture" && c.image && nat && nat.w > 0 && nat.h > 0 ? pictureSize(nat, c.crop, room(i), c.imageScale ?? 1).enlarge : null;
  });
};

/**
 * Where each of several charts sits under the title (`top` high): side by side by
 * their widths, or on a side panel (or stacked on full screen) one above another, sharing
 * the height. In turn, each gets all of it.
 */
const chartCells = (specs: ChartSpec[], area: Area, top: number, inTurn = false, stacked = false) => {
  const { width: w, height: h, u } = area;
  if (inTurn) return specs.map(() => ({ left: 0, width: w, top, height: h - top }));
  if (area.layout !== "panel" && !stacked) return panelRow(specs, w, 80 * u).map((c) => ({ ...c, top, height: h - top }));
  const gap = 50 * u;
  const height = (h - top - gap * (specs.length - 1)) / specs.length;
  return specs.map((_, i) => ({ left: 0, width: w, top: top + i * (height + gap), height }));
};

/** The area a chart gets in a 1920 × 1080 frame (`full`: the full-screen area), for working out sizes outside the template. */
const chartArea = (p: ChartProps, full: { width: number; height: number; u: number }): Omit<Area, "start"> => {
  if (panelOrFull(p.layout) !== "panel") return { ...full, layout: "full" };
  // As LayoutFrame's side panel.
  const u = full.u;
  const panelW = Math.round((1920 * u * (p.panelWidthPct ?? 36)) / 100);
  return { width: panelW - 130 * u, height: 1080 * u - 265 * u, u, layout: "panel" };
};

/** A round number at or above `m`, for the top of the scale. */
const niceMax = (m: number) => {
  if (m <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(m));
  for (const f of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m <= f * pow) return f * pow;
  return 10 * pow;
};

/** One chart in its area. `p` is the graphic's props with this chart's spec laid over them. */
const ChartContent: React.FC<{ p: ChartProps & ChartSpec; area: Area; titleScale?: number; uid?: string; keyRows?: number; goneAt?: number }> = ({ p, area, titleScale = 1, uid = "0", keyRows = 0, goneAt }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { width: w, height: h, u } = area;
  const type = p.chartType ?? "bar";
  const title = (p.title ?? "").trim();
  const { size: titleSize, lines: titleLines, h: titleH } = areaTitle(title, area, p.textScale, 40, titleScale);
  const ci = Number(uid) || 0;
  const titleKey = `chart:${ci}:title`;
  const titleAt = itemAt(p.itemTimes, titleKey, area.start);
  const titleIn = ramp(frame, fps, titleAt, 0.6);
  const titleLeft = itemLeft(p.itemTimes, titleKey, frame, fps);
  // Several series (bars and lines): a key naming them under the title.
  const allSeries = type === "bar" || type === "line" ? parseChartSeries(p.dataText) : null;
  // One column after another: drawn as one set of bars whose values move; the key's place shows the column's name.
  const sets = type === "bar" && p.setsInTurn && allSeries && allSeries.names.length > 1 ? allSeries : null;
  const series = sets ? null : allSeries;
  const keySize = Math.max(16 * u, 32 * u * p.textScale);
  const setSize = Math.max(28 * u, 64 * u * p.textScale);
  const keyH = series ? keySize * 1.25 + 26 * u : sets ? setSize * 1.2 + 16 * u : 0;
  const plotTop = titleH + keyH;
  const plotH = h - titleH - keyH;

  // When things start: the title, then the stat, picture or chart; bars growing
  // one by one start one after another.
  // With several series, every label (one whose first series has a gap too), so the labels and series line up.
  const ranges = type === "range" ? parseRanges(p.dataText) : [];
  const data =
    type === "stat" || type === "picture"
      ? []
      : type === "range"
        ? ranges.map((r) => ({ label: r.label, value: rangeMiddle(r) ?? r.values[0] }))
        : series
          ? series.rows.map((r) => ({ label: r.label, value: r.values[0] ?? 0 }))
          : parseChartData(p.dataText ?? "");
  const growSeconds = p.growSeconds ?? 2;
  const g0 = area.start + (title ? 0.4 : 0.1);
  const oneByOne = type === "range" ? rowsOneByOne(type, p.grow) : (p.grow ?? "together") === "oneByOne";
  const bars = oneByOne && (type === "bar" || type === "range");
  const first = type === "stat" ? area.start + (title ? 0.3 : 0) : type === "picture" ? area.start + (p.revealDelay ?? 0.3) : g0;
  const gap = data.length ? growSeconds / data.length : 0;
  // One chart, stat or picture has a time of its own; so does each bar growing one by one.
  const wholeKey = `chart:${ci}`;
  const barKey = (i: number) => `chart:${ci}:bar:${i}`;
  const stepAt = listTimes(p.itemTimes, (i) => (bars ? barKey(i) : wholeKey), bars ? Math.max(1, data.length) : 1, first, gap).at;
  const firstAt = stepAt[0];
  const barAt = (i: number) => (bars ? stepAt[i] : oneByOne ? firstAt + i * gap : firstAt);
  const barLeft = (i: number) => (bars ? itemLeft(p.itemTimes, barKey(i), frame, fps) : 1);
  const statAt = firstAt;
  const pictureAt = firstAt;
  // Goes as one, leaving the title; bars growing one by one go one by one.
  const plotStyle: React.CSSProperties = { position: "absolute", inset: 0, opacity: bars ? 1 : itemLeft(p.itemTimes, wholeKey, frame, fps) };
  // Highlight one: which, and how lit it is (0 → 1), from the start or at its own time once everything is in.
  const lastIn = data.length ? barAt(data.length - 1) + (oneByOne ? Math.max(0.5, (growSeconds / data.length) * 1.5) : growSeconds) : first;
  const hl = p.highlight ? data.findIndex((d) => d.label === p.highlight) : -1;
  const hlKey = `chart:${ci}:highlight`;
  const hlAt = hl >= 0 && p.highlightAt === "time" ? itemAt(p.itemTimes, hlKey, lastIn + 0.5) : null;
  const lit = hl < 0 ? 0 : hlAt === null ? 1 : ramp(frame, fps, hlAt, 0.5);
  const dim = (i: number) => (hl < 0 || i === hl ? 1 : 1 - 0.68 * lit);
  // One column after another: when each column's values arrive (the first as the bars grow), and each bar's value now.
  const setKey = (c: number) => `chart:${ci}:set:${c}`;
  const setAt = sets ? sets.names.map((_, c) => (c ? itemAt(p.itemTimes, setKey(c), lastIn + SET_HOLD + (c - 1) * (SET_MOVE + SET_HOLD)) : firstAt)) : [];
  const setMoved = (c: number) => interpolate(frame, [setAt[c] * fps, (setAt[c] + SET_MOVE) * fps], [0, 1], { ...clamp, easing: EASE_IN_OUT });
  if (sets)
    data.forEach((d, i) => {
      const v = sets.rows[i].values.map((x) => x ?? 0);
      d.value = v.reduce((now, x, c) => (c ? now + (x - v[c - 1]) * setMoved(c) : x), 0);
    });
  // A line across: a target, or the average of what's drawn (each label's first number, or a range's middle).
  const acrossValue = !p.across || !["bar", "line", "range"].includes(type) || !data.length ? null : p.across.kind === "average" ? data.reduce((a, d) => a + d.value, 0) / data.length : typeof p.across.value === "number" ? p.across.value : null;
  const acrossAt = lastIn + 0.2;
  // Its row's name on the timeline: not the title, which has a row of its own (two rows cut off
  // to the same words couldn't be told apart: review, 12 Nov 2026).
  // After the first, its card's name in the form ("Chart 2"), so two pies or pictures don't share a row name.
  const nth = ci ? ` ${ci + 1}` : "";
  const name = type === "stat" ? p.label?.trim() || `Stat${nth}` : type === "picture" ? `Picture${nth}` : ci ? `Chart${nth}` : type === "pie" ? "The pie" : type === "line" ? "The line" : "The chart";
  // In turn, everything of this chart's is gone by the next one's turn (`goneAt`).
  const itemBeat = (times: ChartProps["itemTimes"], key: string) => {
    const b = beatOf(times, key);
    return goneAt === undefined ? b : { ...b, until: Math.min(b.until ?? Infinity, goneAt) };
  };
  useBeats([
    ...(title ? [{ at: titleAt, label: short(title), kind: "note", ...itemBeat(p.itemTimes, titleKey) } as Beat] : []),
    ...(type === "stat"
      ? [{ at: statAt, label: short(name), kind: "item", ...itemBeat(p.itemTimes, wholeKey) } as Beat]
      : type === "picture"
        ? p.image ? [{ at: pictureAt, label: name, kind: "item", ...itemBeat(p.itemTimes, wholeKey) } as Beat] : []
        : bars
          ? data.map((d, i): Beat => ({
              at: barAt(i),
              label: short(d.label || `${type === "range" ? "Row" : "Bar"} ${i + 1}`),
              kind: "item",
              ...itemBeat(p.itemTimes, barKey(i)),
            }))
          : data.length ? [{ at: firstAt, label: short(`${name} grows`), kind: "item", ...itemBeat(p.itemTimes, wholeKey) } as Beat] : []),
    ...(hlAt !== null ? [{ at: hlAt, label: short(`Highlight: ${data[hl].label}`), kind: "item", ...itemBeat(p.itemTimes, hlKey) } as Beat] : []),
    ...(sets ? sets.names.slice(1).map((nm, c): Beat => ({ at: setAt[c + 1], label: short(nm || `Column ${c + 2}`), kind: "item", lane: `Columns${nth}`, key: setKey(c + 1) })) : []),
  ]);

  const titleEl = <TitleLines lines={titleLines} size={titleSize} style={{ position: "absolute", left: 0, right: 0, top: 0, ...leaving(rise(titleIn, u), titleLeft) }} />;

  if (type === "stat") {
    return (
      <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
        {titleEl}
        <div style={plotStyle}>
        <div style={{ position: "absolute", left: 0, top: plotTop }}>
          <StatBlock
            s={{ value: p.value ?? 0, prefix: p.prefix, suffix: p.suffix, decimals: p.decimals, label: p.label ?? "", visual: p.visual ?? "ring", outOf: p.outOf }}
            count={p.count}
            countSeconds={p.countSeconds}
            start={statAt}
            width={w}
            height={plotH}
            u={u}
            textScale={p.textScale}
            ink={statInks(p, 1)[0]}
          />
        </div>
        </div>
      </div>
    );
  }

  if (type === "picture") {
    return (
      <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
        {titleEl}
        <div style={plotStyle}>
        <div style={{ position: "absolute", left: 0, right: 0, top: plotTop, height: plotH, display: "flex", alignItems: "center", justifyContent: "center" }}>
          {p.image ? <Picture p={p} area={{ ...area, height: plotH }} start={pictureAt} /> : <div style={{ fontSize: 40 * u, opacity: 0.7 }}>Add a picture</div>}
        </div>
        </div>
      </div>
    );
  }

  if (!data.length) {
    return (
      <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
        {titleEl}
        <div style={plotStyle}>
        <div style={{ position: "absolute", left: 0, right: 0, top: plotTop, height: plotH, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 36 * u, opacity: 0.7 }}>
          Add the chart's numbers
        </div>
        </div>
      </div>
    );
  }
  const n = data.length;
  const k = series?.names.length ?? 1;
  // Each label's numbers: one, or one per series (null where there's a gap).
  const valuesOf = (i: number): (number | null)[] => (series ? series.rows[i].values : [data[i].value]);
  // One column after another, the scale fits every column's values, so it stays put as the bars move.
  const max = niceMax(Math.max(0, acrossValue ?? 0, ...data.map((_, i) => Math.max(0, ...(sets ? sets.rows[i].values : valuesOf(i)).map((v) => v ?? 0)))));
  const d = Math.max(0, Math.min(3, p.decimals ?? 0));
  const plain = (v: number) => (p.valueFormat === "short" ? shortNumber(v) : v.toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const fmt = (v: number) => (type === "range" && p.valueFormat === "minutes" ? minutesText(v) : `${p.prefix ?? ""}${plain(v)}${p.suffix ?? ""}`);
  const acrossText = acrossValue === null ? "" : `${p.across?.label?.trim() || (p.across?.kind === "average" ? "Average" : "Target")} ${fmt(acrossValue)}`;
  const showValues = p.showValues ?? true;
  const bg = colourById(p.colour).hex;
  // With several series, a colour each (multicolour unless chosen otherwise), not one per label.
  const own = (i: number) => itemColour(series ? { ...p, colours: "multi" } : p, i, type === "pie" || type === "range" ? "multi" : "white", inkOf(p.colour));
  // The highlighted one turns to its highlight colour as it's lit.
  const col = (i: number) => (p.highlightColour && i === hl && lit > 0 ? (lit >= 1 ? p.highlightColour : `color-mix(in srgb, ${p.highlightColour} ${Math.round(lit * 100)}%, ${own(i)})`) : own(i));
  const sCol = (s: number, i: number) => (series ? (p.highlightColour && i === hl && lit > 0 ? col(hl) : col(s)) : col(i));
  // If any colour is close to the background, every bar or slice gets a white (or black)
  // edge: edging only some looks like gaps in the outline.
  const edged = (series ? series.names : data).some((_, i) => closeTo(own(i), bg));
  const keyEl = sets ? (
    // The column being shown, large; each fades over to the next as the bars move.
    <div style={{ position: "absolute", left: 0, right: 0, top: titleH, height: keyH, fontSize: setSize, fontWeight: 700, opacity: ramp(frame, fps, area.start, 0.5) }}>
      {sets.names.map((nm, c) => {
        const on = (c ? ramp(frame, fps, setAt[c] + SET_MOVE * 0.3, SET_MOVE * 0.4) : 1) * (c < sets.names.length - 1 ? 1 - ramp(frame, fps, setAt[c + 1] + SET_MOVE * 0.3, SET_MOVE * 0.4) : 1);
        return (
          <div key={c} style={{ position: "absolute", left: 0, right: 0, top: 0, textAlign: "center", lineHeight: 1.2, opacity: on, translate: `0 ${(1 - on) * 10 * u}px` }}>
            {nm}
          </div>
        );
      })}
    </div>
  ) : series ? (
    <div style={{ position: "absolute", left: 0, right: 0, top: titleH, height: keyH, display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: `${8 * u}px ${34 * u}px`, fontSize: keySize, fontWeight: 600, opacity: ramp(frame, fps, area.start, 0.5) }}>
      {series.names.map((name, s) => (
        <span key={s} style={{ display: "inline-flex", alignItems: "center", gap: 12 * u, whiteSpace: "nowrap" }}>
          <span style={{ width: keySize * 0.8, height: keySize * 0.8, borderRadius: 4 * u, ...paint(col(s), p.fillStyle, edged, u, edgeOf(p.colour)) }} />
          {name}
        </span>
      ))}
    </div>
  ) : null;

  // How far each bar (or the line) has grown.
  const grown = (i: number) => {
    const s = barAt(i);
    const len = oneByOne ? Math.max(0.5, (growSeconds / n) * 1.5) : growSeconds;
    return interpolate(frame, [s * fps, (s + len) * fps], [0, 1], { ...clamp, easing: EASE_OUT });
  };
  const axisIn = ramp(frame, fps, area.start, 0.5);
  if (type === "range")
    return (
      <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
        {titleEl}
        <div style={plotStyle}>
          <RangeChart
            rows={ranges}
            area={area}
            colour={p.colour}
            textScale={p.textScale}
            plotTop={plotTop}
            plotH={plotH}
            note={typeof p.note === "string" && p.note.trim() ? p.note.trim() : null}
            axisMax={p.axisMax}
            fmt={fmt}
            tick={(v) => (p.valueFormat === "minutes" ? String(Math.round(v * 100) / 100) : `${p.prefix ?? ""}${plain(v)}${p.suffix ?? ""}`)}
            showValues={showValues}
            col={col}
            rowAt={barAt}
            growSeconds={oneByOne ? Math.max(0.6, (growSeconds / data.length) * 1.5) : growSeconds}
            rowLeft={barLeft}
            dim={dim}
            line={acrossValue === null ? null : { value: acrossValue, text: acrossText, at: acrossAt }}
          />
        </div>
      </div>
    );
  if (type === "pie") return <Pie p={p} data={data} area={area} titleEl={titleEl} plotStyle={plotStyle} plotTop={plotTop} plotH={plotH} g={grown(0)} labelsIn={axisIn} fmt={fmt} col={col} bg={bg} edged={edged} keyRows={keyRows} dim={dim} lifted={hl >= 0 ? { i: hl, by: lit } : null} />;
  // Scale lines at round numbers: split the top of the scale into 4, 5, 2 or 3
  // steps, whichever gives whole numbers (at the chosen decimals).
  const steps = [4, 5, 2, 3].find((k) => Math.abs(((max / k) * 10 ** d) % 1) < 1e-9) ?? 4;
  const ticks = Array.from({ length: steps + 1 }, (_, k) => k / steps);
  const axisSize = 26 * u * p.textScale;
  const maxLabel = Math.max(1, ...data.map((x) => x.label.length));

  if (type === "bar" && p.horizontal) {
    // Labels sit beside the bars; on a narrow chart (one of several) they go above
    // each bar instead, so the bars get the whole width.
    const slot = (plotH - axisSize * 1.8) / n;
    const above = w < 800 * u;
    const labelSize = Math.max(16 * u, Math.min(38 * u * p.textScale, slot * (above ? 0.26 : 0.42)));
    const labelW = above ? 0 : Math.min(w * 0.34, maxLabel * labelSize * 0.52 + 24 * u);
    const valueSize = series ? Math.min(labelSize * 0.95, (slot / k) * 0.55) : labelSize * 0.95;
    const plotW = w - labelW - (showValues ? fmt(max).length * valueSize * 0.56 + 20 * u : 20 * u);
    const labelBand = above ? labelSize * 1.35 : 0;
    const thick = Math.min((slot - labelBand) * (above ? 0.62 : 0.6), 110 * u);
    const barTop = (y: number) => y + labelBand + (slot - labelBand - thick) / 2;
    // Scale numbers only where they fit side by side.
    const tickW = Math.max(...ticks.map((t) => fmt(t * max).length)) * axisSize * 0.55 + 12 * u;
    const every = Math.max(1, Math.ceil(tickW / (plotW / steps)));
    return (
      <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
        {titleEl}
        <div style={plotStyle}>
        {keyEl}
        <div style={{ position: "absolute", left: labelW, top: plotTop, width: plotW, height: plotH, opacity: axisIn }}>
          {ticks.map((t) => (
            <React.Fragment key={t}>
              <div style={{ position: "absolute", left: t * plotW, top: 0, height: plotH - axisSize * 1.8, width: 2 * u, background: inkA(p.colour, 0.18) }} />
              {Math.round(t * steps) % every === 0 && (
                <div data-words="figure" style={{ position: "absolute", left: t * plotW, bottom: 0, translate: "-50% 0", fontSize: axisSize, opacity: 0.75, whiteSpace: "nowrap" }}>{fmt(t * max)}</div>
              )}
            </React.Fragment>
          ))}
        </div>
        {data.map((pt, i) => {
          const g = grown(i);
          const barW = (Math.max(0, pt.value) / max) * plotW * g;
          const y = plotTop + i * slot;
          return (
            <React.Fragment key={i}>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  width: above ? w : labelW - 24 * u,
                  top: above ? barTop(y) - labelSize * 1.3 : y,
                  height: above ? labelSize * 1.2 : slot,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: above ? "flex-start" : "flex-end",
                  textAlign: above ? "left" : "right",
                  whiteSpace: above ? "nowrap" : undefined,
                  fontSize: labelSize,
                  fontWeight: 600,
                  lineHeight: 1.1,
                  opacity: axisIn * dim(i),
                }}
              >
                {pt.label}
              </div>
              {series &&
                valuesOf(i).map((v, s) => {
                  // A label's bars one under another, sharing its bar's thickness.
                  if (v === null) return null;
                  const t = thick / k;
                  const bw = (Math.max(0, v) / max) * plotW * g;
                  const top = barTop(y) + s * t;
                  return (
                    <React.Fragment key={s}>
                      <div style={{ position: "absolute", left: labelW, top: top + t * 0.06, height: t * 0.88, width: bw, opacity: barLeft(i) * dim(i), ...paint(sCol(s, i), p.fillStyle, edged, u, edgeOf(p.colour)), borderRadius: `0 ${5 * u}px ${5 * u}px 0` }} />
                      {showValues && (
                        <div data-words="figure" data-says={fmt(v)} style={{ position: "absolute", left: labelW + bw + 12 * u, top, height: t, display: "flex", alignItems: "center", fontSize: valueSize, fontWeight: 700, opacity: Math.min(1, g * 3) * barLeft(i) * dim(i), whiteSpace: "nowrap" }}>{fmt(v * g)}</div>
                      )}
                    </React.Fragment>
                  );
                })}
              {!series && <div style={{ position: "absolute", left: labelW, top: barTop(y), height: thick, width: barW, opacity: barLeft(i) * dim(i), ...paint(col(i), p.fillStyle, edged, u, edgeOf(p.colour)), borderRadius: `0 ${6 * u}px ${6 * u}px 0` }} />}
              {showValues && !series && (
                <div data-words="figure" data-says={fmt(pt.value)}
                  style={{
                    position: "absolute",
                    left: labelW + barW + 16 * u,
                    top: barTop(y),
                    height: thick,
                    display: "flex",
                    alignItems: "center",
                    fontSize: valueSize,
                    fontWeight: 700,
                    opacity: Math.min(1, g * 3) * barLeft(i) * dim(i),
                    whiteSpace: "nowrap",
                  }}
                >
                  {fmt(pt.value * g)}
                </div>
              )}
            </React.Fragment>
          );
        })}
        {acrossValue !== null && (
          <AcrossLine x={labelW + (Math.max(0, acrossValue) / max) * plotW} top={plotTop} height={plotH - axisSize * 1.8} text={acrossText} at={acrossAt} colour={p.colour} u={u} size={axisSize * 1.05} />
        )}
        </div>
      </div>
    );
  }

  // Vertical bars and the line share a frame: scale on the left, labels underneath.
  const axisW = Math.max(...ticks.map((t) => fmt(t * max).length)) * axisSize * 0.55 + 24 * u;
  const plotW = w - axisW;
  const slotW = plotW / n;
  const labelSize = Math.max(16 * u, Math.min(34 * u * p.textScale, (slotW * 0.92) / (Math.min(maxLabel, 14) * 0.5)));
  const labelH = labelSize * 1.15 * 2 + 16 * u;
  // Several series share a label's slot: a group of bars, each with its value above it.
  const groupW = Math.min(slotW * (series ? 0.82 : 0.62), (series ? k * 130 : 220) * u);
  const subW = groupW / k;
  const valueSize = Math.max(16 * u, Math.min(42 * u * p.textScale, ((series && type === "bar" ? subW : slotW) * 0.9) / (fmt(max).length * 0.58)));
  const top = plotTop + (showValues ? valueSize * 1.5 : 10 * u);
  const ph = h - labelH - top;
  const yOf = (v: number) => top + ph - (Math.max(0, v) / max) * ph;

  const frameEl = (
    <>
      {ticks.map((t) => (
        <React.Fragment key={t}>
          <div style={{ position: "absolute", left: axisW, width: plotW, top: yOf(t * max), height: 2 * u, background: inkA(p.colour, t === 0 ? 0.5 : 0.18), opacity: axisIn }} />
          <div data-words="figure" style={{ position: "absolute", right: w - axisW + 16 * u, top: yOf(t * max), translate: "0 -50%", fontSize: axisSize, opacity: 0.75 * axisIn, whiteSpace: "nowrap" }}>
            {fmt(t * max)}
          </div>
        </React.Fragment>
      ))}
      {data.map((pt, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: axisW + i * slotW,
            width: slotW,
            top: top + ph + 12 * u,
            textAlign: "center",
            fontSize: labelSize,
            fontWeight: 600,
            lineHeight: 1.15,
            opacity: axisIn * dim(i),
          }}
        >
          {wrapText(pt.label, slotW * 0.95, labelSize)
            .slice(0, 2)
            .map((l, j) => (
              <div key={j}>{l}</div>
            ))}
        </div>
      ))}
    </>
  );

  const acrossEl =
    acrossValue === null ? null : <AcrossFlat y={yOf(acrossValue)} left={axisW} width={plotW} text={acrossText} at={acrossAt} colour={p.colour} u={u} size={axisSize * 1.05} />;

  if (type === "line" && series) {
    // A line for each series, drawing together from left to right, each point (and its value) appearing as its line
    // reaches it. A gap in a series is stepped over. No shading under them: overlapping, it would muddy.
    const g = grown(0);
    const stroke = 7 * u;
    const dot = 12 * u;
    const lines = series.names.map((_, s) => {
      const pts = series.rows.flatMap((r, i) => (r.values[s] === null ? [] : [{ x: axisW + (i + 0.5) * slotW, y: yOf(r.values[s]!), v: r.values[s]!, i }]));
      const seg = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y));
      const total = seg.reduce((a, b) => a + b, 0) || 1;
      const reach = pts.map((_, i) => seg.slice(0, i).reduce((a, b) => a + b, 0) / total);
      return { pts, total, reach, path: pts.map((q, i) => `${i ? "L" : "M"}${q.x},${q.y}`).join(" "), c: col(s) };
    });
    return (
      <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
        {titleEl}
        <div style={plotStyle}>
        {keyEl}
        {frameEl}
        <svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
          {lines.map((l, s) => (
            <g key={s}>
              {closeTo(l.c, bg) && <path d={l.path} fill="none" stroke={edgeOf(p.colour)} strokeWidth={stroke + 6 * u} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={l.total} strokeDashoffset={l.total * (1 - g)} />}
              <path d={l.path} fill="none" stroke={l.c} strokeWidth={stroke} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={l.total} strokeDashoffset={l.total * (1 - g)} />
              {l.pts.map((q, i) => {
                const on = interpolate(g, [l.reach[i] - 0.04, l.reach[i]], [0, 1], clamp);
                return <circle key={i} cx={q.x} cy={q.y} r={dot * on * (q.i === hl ? 1 + 0.5 * lit : 1)} fill={l.c} opacity={dim(q.i)} stroke={closeTo(l.c, bg) ? edgeOf(p.colour) : "none"} strokeWidth={3 * u} />;
              })}
            </g>
          ))}
        </svg>
        {acrossEl}
        {showValues &&
          lines.flatMap((l, s) =>
            l.pts.map((q, i) => {
              const on = interpolate(g, [l.reach[i] - 0.04, Math.min(1, l.reach[i] + 0.02)], [0, 1], clamp);
              return (
                <div key={`${s}-${i}`} style={{ position: "absolute", left: q.x, top: q.y - dot - 8 * u, translate: "-50% -100%", fontSize: valueSize * 0.8, fontWeight: 700, whiteSpace: "nowrap", opacity: dim(q.i) }}>
                  <div data-words="figure" style={rise(on, u, 10)}>{fmt(q.v)}</div>
                </div>
              );
            }),
          )}
        </div>
      </div>
    );
  }

  if (type === "line") {
    // The line draws from left to right; each point (and its value) appears as the line reaches it.
    const g = grown(0);
    const pts = data.map((pt, i) => ({ x: axisW + (i + 0.5) * slotW, y: yOf(pt.value) }));
    const seg = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y));
    const total = seg.reduce((a, b) => a + b, 0) || 1;
    const reach = pts.map((_, i) => seg.slice(0, i).reduce((a, b) => a + b, 0) / total);
    const path = pts.map((q, i) => `${i ? "L" : "M"}${q.x},${q.y}`).join(" ");
    // Where the line has got to, so the shading under it keeps pace.
    let headX = pts[0]?.x ?? 0;
    for (let i = 1; i < pts.length; i++) {
      if (g >= reach[i]) headX = pts[i].x;
      else {
        const f = (g - reach[i - 1]) / Math.max(1e-6, reach[i] - reach[i - 1]);
        headX = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * Math.max(0, f);
        break;
      }
    }
    const area0 = pts.length ? `${path} L${pts[pts.length - 1].x},${top + ph} L${pts[0].x},${top + ph} Z` : "";
    const stroke = 7 * u;
    const dot = 13 * u;
    const lc = col(0);
    return (
      <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
        {titleEl}
        <div style={plotStyle}>
        {frameEl}
        <svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
          <clipPath id={`drawn-${uid}`}>
            <rect x={0} y={0} width={headX} height={h} />
          </clipPath>
          <path d={area0} fill={withAlpha(lc, 0.14)} clipPath={`url(#drawn-${uid})`} />
          {/* A colour close to the background gets an edge under it (white, or black on White). */}
          {closeTo(lc, bg) && (
            <path d={path} fill="none" stroke={edgeOf(p.colour)} strokeWidth={stroke + 6 * u} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={total} strokeDashoffset={total * (1 - g)} />
          )}
          <path d={path} fill="none" stroke={lc} strokeWidth={stroke} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={total} strokeDashoffset={total * (1 - g)} />
          {pts.map((q, i) => {
            // Each point pops in as the line reaches it.
            const on = interpolate(g, [reach[i] - 0.04, reach[i]], [0, 1], clamp);
            return <circle key={i} cx={q.x} cy={q.y} r={dot * on * (i === hl ? 1 + 0.5 * lit : 1)} fill={i === hl ? col(i) : lc} opacity={dim(i)} stroke={closeTo(lc, bg) ? edgeOf(p.colour) : "none"} strokeWidth={3 * u} />;
          })}
        </svg>
        {acrossEl}
        {showValues &&
          data.map((pt, i) => {
            // Done by the end of the line, or the last value would stay part faded.
            const on = interpolate(g, [reach[i] - 0.04, Math.min(1, reach[i] + 0.02)], [0, 1], clamp);
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: pts[i].x,
                  top: pts[i].y - dot - 10 * u,
                  translate: "-50% -100%",
                  fontSize: valueSize,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  opacity: dim(i),
                }}
              >
                <div data-words="figure" style={rise(on, u, 10)}>{fmt(pt.value)}</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Vertical bars, counting up as they grow.
  const barW = groupW;
  if (series)
    return (
      <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
        {titleEl}
        <div style={plotStyle}>
        {keyEl}
        {frameEl}
        {data.map((_, i) => {
          const g = grown(i);
          const left = axisW + (i + 0.5) * slotW - groupW / 2;
          return valuesOf(i).map((v, s) => {
            if (v === null) return null;
            const y = yOf(v * g);
            const cx = left + (s + 0.5) * subW;
            return (
              <React.Fragment key={`${i}-${s}`}>
                <div style={{ position: "absolute", left: cx - subW * 0.44, width: subW * 0.88, top: y, height: top + ph - y, opacity: barLeft(i) * dim(i), ...paint(sCol(s, i), p.fillStyle, edged, u, edgeOf(p.colour)), borderRadius: `${5 * u}px ${5 * u}px 0 0` }} />
                {showValues && (
                  <div data-words="figure" data-says={fmt(v)} style={{ position: "absolute", left: cx, top: y - 8 * u, translate: "-50% -100%", fontSize: valueSize, fontWeight: 700, whiteSpace: "nowrap", opacity: Math.min(1, g * 3) * barLeft(i) * dim(i) }}>{fmt(v * g)}</div>
                )}
              </React.Fragment>
            );
          });
        })}
        {acrossEl}
        </div>
      </div>
    );
  return (
    <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
      {titleEl}
      <div style={plotStyle}>
      {keyEl}
      {frameEl}
      {data.map((pt, i) => {
        const g = grown(i);
        const y = yOf(pt.value * g);
        const cx = axisW + (i + 0.5) * slotW;
        return (
          <React.Fragment key={i}>
            <div style={{ position: "absolute", left: cx - barW / 2, width: barW, top: y, height: top + ph - y, opacity: barLeft(i) * dim(i), ...paint(col(i), p.fillStyle, edged, u, edgeOf(p.colour)), borderRadius: `${6 * u}px ${6 * u}px 0 0` }} />
            {showValues && (
              <div data-words="figure" data-says={fmt(pt.value)}
                style={{
                  position: "absolute",
                  left: cx,
                  top: y - 10 * u,
                  translate: "-50% -100%",
                  fontSize: valueSize,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  opacity: Math.min(1, g * 3) * barLeft(i) * dim(i),
                }}
              >
                {fmt(pt.value * g)}
              </div>
            )}
          </React.Fragment>
        );
      })}
      {acrossEl}
      </div>
    </div>
  );
};

/** The path of a pie slice (or doughnut segment) from angle a0 to a1, clockwise from 12 o'clock. */
const slicePath = (cx: number, cy: number, r: number, r0: number, a0: number, a1: number) => {
  const end = Math.min(a1, a0 + Math.PI * 2 - 1e-4); // a whole circle can't be one arc
  const pt = (a: number, rr: number) => `${cx + rr * Math.sin(a)},${cy - rr * Math.cos(a)}`;
  const big = end - a0 > Math.PI ? 1 : 0;
  if (r0 <= 0) return `M${cx},${cy} L${pt(a0, r)} A${r},${r} 0 ${big} 1 ${pt(end, r)} Z`;
  return `M${pt(a0, r)} A${r},${r} 0 ${big} 1 ${pt(end, r)} L${pt(end, r0)} A${r0},${r0} 0 ${big} 0 ${pt(a0, r0)} Z`;
};

/**
 * Pie or doughnut: the slices sweep round clockwise from the top, each name (in
 * a legend, or beside its slice) coming in as its slice starts. White pies use
 * shades of white so the slices still differ.
 */
/**
 * Whether a pie's numbers are percentages of one whole: After is "%" and they add up to 100 or less. Then each slice
 * is that much of the circle and the rest is a faint slice; otherwise slices are shares of their total.
 */
export const pieAsPercent = (spec: Pick<ChartSpec, "suffix" | "dataText">) => {
  if ((spec.suffix ?? "").trim() !== "%") return false;
  const sum = parseChartData(spec.dataText ?? "").reduce((a, d) => a + Math.max(0, d.value), 0);
  return sum > 0 && sum <= 100.0001;
};

const Pie: React.FC<{
  p: ChartProps & ChartSpec;
  data: Point[];
  area: Area;
  titleEl: React.ReactNode;
  plotStyle: React.CSSProperties;
  plotTop: number;
  plotH: number;
  g: number;
  labelsIn: number;
  fmt: (v: number) => string;
  col: (i: number) => string;
  bg: string;
  edged: boolean;
  keyRows: number; // the most rows any key in the row has
  dim: (i: number) => number; // 1, or less for slices faded back by a highlight
  lifted: { i: number; by: number } | null; // the highlighted slice, pulled out a little as it's lit
}> = ({ p, data, area, titleEl, plotStyle, plotTop, plotH, g, labelsIn, fmt, col, bg, edged, keyRows, dim, lifted }) => {
  const { width: w, u } = area;
  const values = data.map((d) => Math.max(0, d.value));
  const sum = values.reduce((a, b) => a + b, 0);
  // Percentages are parts of 100, shown as typed; anything else is a share of the total.
  const asPercent = pieAsPercent(p);
  const total = asPercent ? 100 : sum || 1;
  const starts = values.map((_, i) => values.slice(0, i).reduce((a, b) => a + b, 0) / total);
  const showValues = p.showValues ?? true;
  const dp = Math.max(0, Math.min(3, p.decimals ?? 0));
  const valueText = (i: number) =>
    !asPercent && (p.pieValues ?? "percent") === "percent"
      ? `${((values[i] / total) * 100).toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp })}%`
      : fmt(data[i].value);
  const white = (p.colours ?? "multi") === "white";
  const fillOf = (i: number) => (white ? inkA(p.colour, [1, 0.72, 0.5, 0.34, 0.22][i % 5]) : col(i));
  const outline = p.fillStyle === "outline";
  const beside = p.pieLabels === "beside";
  const longest = Math.max(...data.map((d, i) => (d.label + (showValues ? `  ${valueText(i)}` : "")).length));
  // Small enough for the longest name and its swatch to fit a narrow panel.
  const textSize = Math.max(18 * u, Math.min(40 * u * p.textScale, (plotH * 0.8) / Math.max(4, data.length) / 1.5, w / (longest * 0.55 + 1.6)));
  const textW = longest * textSize * 0.55;

  // Legend to the right of the pie when there's room, else underneath.
  let cx: number, cy: number, r: number, legend: { left: number; top: number } | null = null;
  const rowH = textSize * 1.55;
  if (beside) {
    r = Math.max(60 * u, Math.min(plotH * 0.4, (w - 2 * (textW + 40 * u)) / 2));
    cx = w / 2;
    cy = plotTop + plotH / 2;
  } else if (w - textW - 60 * u > plotH * 0.85) {
    r = Math.min(plotH * 0.44, (w - textW - 100 * u) / 2);
    const block = 2 * r + 90 * u + textW;
    cx = (w - block) / 2 + r;
    cy = plotTop + plotH / 2;
    legend = { left: cx + r + 90 * u, top: cy - (data.length * rowH) / 2 };
  } else {
    // The pie and its key are centred as one block, with room for the row's longest
    // key at full text size, so every pie in the row has its middle at the same height.
    const rows = Math.max(data.length, keyRows);
    const keyH = rows * 1.55 * Math.max(18 * u, Math.min(40 * u * p.textScale, (plotH * 0.8) / Math.max(4, rows) / 1.5));
    r = Math.max(60 * u, Math.min(w * 0.45, (plotH - keyH - 50 * u) / 2));
    const top = plotTop + Math.max(0, (plotH - (2 * r + 50 * u + keyH)) / 2);
    cx = w / 2;
    cy = top + r;
    legend = { left: Math.max(0, (w - textW - textSize * 1.6) / 2), top: top + 2 * r + 50 * u };
  }
  const r0 = p.doughnut ? r * 0.55 : 0;
  const sweep = g * Math.PI * 2;
  const slices = data.flatMap((_, i) => {
    const a0 = starts[i] * Math.PI * 2;
    const a1 = Math.min(sweep, (starts[i] + values[i] / total) * Math.PI * 2);
    if (a1 <= a0) return [];
    const c = fillOf(i);
    // The highlighted slice moves out from the middle, along its own middle.
    const mid = (a0 + a1) / 2;
    const out = lifted?.i === i ? r * 0.06 * lifted.by : 0;
    return [{ i, c, d: slicePath(cx + out * Math.sin(mid), cy - out * Math.cos(mid), r, r0, a0, a1), edge: !white && edged }];
  });
  // The rest of the circle, when percentages add up to less than 100: faint, with no name.
  const restFrom = (sum / total) * Math.PI * 2;
  const rest = asPercent && sum < 99.9999 && sweep > restFrom ? slicePath(cx, cy, r, r0, restFrom, Math.min(sweep, Math.PI * 2)) : null;
  // How far into its own slice the sweep is, for fading each name in. The fade ends
  // by the end of the sweep, or a small last slice's name would stay part faded.
  const reached = (i: number) => {
    const end = Math.min(1, starts[i] + 0.06);
    return end > starts[i] ? interpolate(g, [starts[i], end], [0, 1], clamp) : g >= 1 ? 1 : 0;
  };

  return (
    <div style={{ position: "relative", width: w, height: area.height, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
      {titleEl}
      <div style={plotStyle}>
      <svg width={w} height={area.height} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        {/* Slices first, parted by a line in the background colour. Then the edges:
            white round a colour close to the background, brighter round see-through
            ones. They go on top, so the next slice's parting line can't cover them. */}
        {rest && <path d={rest} fill={inkA(p.colour, 0.14)} stroke={bg} strokeWidth={5 * u} strokeLinejoin="round" />}
        {slices.map((sl) => (
          <path key={sl.i} d={sl.d} fill={outline && !white ? withAlpha(sl.c, 0.7) : sl.c} stroke={bg} strokeWidth={5 * u} strokeLinejoin="round" opacity={dim(sl.i)} />
        ))}
        {slices.map(
          (sl) =>
            (sl.edge || (outline && !white)) && (
              <path key={`e${sl.i}`} d={sl.d} fill="none" stroke={sl.edge ? edgeOf(p.colour) : lighten(sl.c, 0.35)} strokeWidth={4 * u} strokeLinejoin="round" />
            ),
        )}
      </svg>
      {beside &&
        data.map((d, i) => {
          const mid = (starts[i] + values[i] / total / 2) * Math.PI * 2;
          const x = cx + (r + 28 * u) * Math.sin(mid);
          const y = cy - (r + 28 * u) * Math.cos(mid);
          const right = Math.sin(mid) >= 0;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: x,
                top: y,
                translate: `${right ? "0" : "-100%"} -50%`,
                textAlign: right ? "left" : "right",
                fontSize: textSize,
                fontWeight: 600,
                lineHeight: 1.15,
                whiteSpace: "nowrap",
                opacity: reached(i) * labelsIn * dim(i),
              }}
            >
              {d.label}
              {showValues && <span style={{ fontWeight: 700 }}>{`  ${valueText(i)}`}</span>}
            </div>
          );
        })}
      {legend &&
        data.map((d, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: legend!.left,
              top: legend!.top + i * rowH,
              height: rowH,
              display: "flex",
              alignItems: "center",
              gap: textSize * 0.5,
              fontSize: textSize,
              fontWeight: 600,
              whiteSpace: "nowrap",
              ...rise(reached(i) * labelsIn, u, 10),
              opacity: reached(i) * labelsIn * dim(i),
            }}
          >
            <div style={{ width: textSize * 0.9, height: textSize * 0.9, borderRadius: 4 * u, flex: "none", ...(white ? { background: fillOf(i), boxShadow: `inset 0 0 0 ${2 * u}px ${inkA(p.colour, 0.9)}` } : paint(fillOf(i), p.fillStyle, edged, u, edgeOf(p.colour))) }} />
            <span>{d.label}</span>
            {showValues && <span style={{ fontWeight: 700 }}>{valueText(i)}</span>}
          </div>
        ))}
      </div>
    </div>
  );
};

/** The picture, cropped and sized, uncovered by a wipe, with any slow zoom inside its edges. */
const Picture: React.FC<{ p: ChartProps & ChartSpec; area: Area; start: number }> = ({ p, area, start: s0 }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { width: w, height: h, u } = area;
  const url = `${p.assetBase}${p.image}`;
  const natural = useNaturalSize(url);
  const scale = p.imageScale ?? 1;
  let size: React.CSSProperties = { maxWidth: w * scale, maxHeight: h * scale };
  if (natural && natural.w > 0 && natural.h > 0) {
    const fit = pictureSize(natural, p.crop, area, scale);
    size = { width: fit.width, height: fit.height };
  }
  const r = interpolate(frame, [s0 * fps, (s0 + (p.revealSeconds ?? 1.5)) * fps], [0, 1], { ...clamp, easing: EASE_IN_OUT });
  const cut = (1 - r) * 100;
  const reveal = p.reveal ?? "up";
  const clip =
    reveal === "up" ? `inset(${cut}% 0 0 0)` :
    reveal === "down" ? `inset(0 0 ${cut}% 0)` :
    reveal === "right" ? `inset(0 ${cut}% 0 0)` :
    reveal === "left" ? `inset(0 0 0 ${cut}%)` :
    undefined;
  const k = p.crop ?? { t: 0, r: 0, b: 0, l: 0 };
  // The slow zoom runs from the picture's start to the end of the graphic, about its
  // spot in the cropped view. The frame clips it, so it never shows past the edges.
  const isMap = isMapSrc(p.image);
  const zoom = !isMap && p.slowZoom && p.slowZoom !== "off" && p.slowZoom !== "boxes" ? p.slowZoom : null;
  const boxes = !isMap && p.slowZoom === "boxes" && p.move ? p.move : null;
  const zoomFor = Math.max(0.1, durationInFrames / fps - s0);
  const origin = p.focus
    ? `${Math.min(1, Math.max(0, (p.focus.x - k.l) / (1 - k.l - k.r))) * 100}% ${Math.min(1, Math.max(0, (p.focus.y - k.t) / (1 - k.t - k.b))) * 100}%`
    : undefined;
  // A see-through picture has no box to shadow: its shadow follows its shape (in a wipe, what's uncovered).
  const look = isMap ? {} : lookAt([p.imageLook], 0, p.image!);
  const shape = look.cutout && !p.noShadow ? shapeShadow({ ...look, shadow: true }, u) : undefined;
  // The shadow comes in with the picture, so there's no empty card before the wipe.
  return (
    <div style={{ position: "relative", lineHeight: 0, filter: shape, boxShadow: p.noShadow || look.cutout || (isMap && !mapHasShadow(p.image!)) ? undefined : `0 ${18 * u}px ${60 * u}px rgba(0,0,0,${0.45 * r})` }}>
      <TintFilters hexes={[tintHex(look, p.colour)]} />
      <div style={{ overflow: "hidden", clipPath: clip, opacity: reveal === "fade" ? r : 1 }}>
        <div
          style={
            boxes
              ? { transform: boxMove(boxes, p.crop ?? undefined, frame / fps - s0, zoomFor), transformOrigin: "0 0" }
              : zoom
                ? { transform: `scale(${kenBurns(zoom, frame / fps - s0, zoomFor, 0)})`, transformOrigin: origin }
                : undefined
          }
        >
          {isMap ? (
            <MapSlot src={p.image!} assetBase={p.assetBase} seconds={frame / fps - s0} width={Number(size.width) || w * scale} height={Number(size.height) || h * scale} u={u} />
          ) : (
          <Img
            src={url}
            style={{
              display: "block",
              ...size,
              filter: tintFilter(look, p.colour),
              ...(p.crop ? cropView(k) : {}),
            }}
          />
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * One chart fills the area. Two or three sit side by side under the title (one above another on
 * a side panel), each coming in after the one before; or, in turn, each takes the whole space
 * and fades out as the next one's turn starts.
 */
const Charts: React.FC<{ p: ChartProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const specs = chartSpecs(p);
  const turns = chartsInTurn(p) ? chartTurns(p, durationInFrames / fps) : null;
  // Their turns share a row of the timeline: drag where one changes to the next.
  useBeats(
    (turns ?? []).map((at, i): Beat => ({ at, label: short(specs[i].title?.trim() || `Chart ${i + 1}`, 24), kind: "slide", id: `chartAt${i}`, lane: "Charts", until: turns?.[i + 1] })),
  );
  if (specs.length === 1) return <ChartContent p={{ ...p, ...specs[0], title: p.title }} area={area} />;

  const { width: w, height: h, u } = area;
  const title = (p.title ?? "").trim();
  const { size: titleSize, lines: titleLines, h: titleH } = areaTitle(title, area, p.textScale, 50);
  const cells = chartCells(specs, area, titleH, !!turns, p.arrange === "stacked");
  // Side by side, pies keep room for the longest key, so they match. In turn, each keeps its own.
  const keyRows = turns ? 0 : Math.max(0, ...specs.filter((c) => c.chartType === "pie" && c.pieLabels !== "beside").map((c) => parseChartData(c.dataText ?? "").length));
  const stagger = p.stagger ?? 0.6;
  // In turn: nothing of a chart shows before its turn, and it's gone as the next one's starts.
  const turnOpacity = (i: number) => {
    if (!turns) return undefined;
    const next = turns[i + 1];
    return (i && frame < Math.round(turns[i] * fps) ? 0 : 1) * (next === undefined ? 1 : 1 - ramp(frame, fps, next - LEAVES, LEAVES));
  };
  return (
    <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
      <TitleLines lines={titleLines} size={titleSize} style={{ position: "absolute", left: 0, right: 0, top: 0, ...rise(ramp(frame, fps, area.start, 0.6), u) }} />
      {specs.map((spec, i) => (
        <div key={i} style={{ position: "absolute", top: cells[i].top, left: cells[i].left, width: cells[i].width, height: cells[i].height, opacity: turnOpacity(i) }}>
          <ChartContent
            p={{ ...p, ...spec, title: spec.title ?? "" }}
            area={{ ...area, width: cells[i].width, height: cells[i].height, start: turns ? turns[i] : i && typeof spec.at === "number" ? spec.at : area.start + (title ? 0.3 : 0) + i * stagger }}
            titleScale={0.7}
            uid={String(i)}
            keyRows={keyRows}
            goneAt={turns?.[i + 1]}
          />
        </div>
      ))}
    </div>
  );
};

export const Chart: React.FC<ChartProps> = (p) => (
  <LayoutFrame {...p} layout={panelOrFull(p.layout)} footage={overFootage({ ...p, layout: panelOrFull(p.layout) })}>
    {(area) => <Charts p={p} area={area} />}
  </LayoutFrame>
);

/** A number in short (22 Nov 2026): 950, 12.4k, 1.2m, 3.1bn; a decimal only where it says something (12k, not 12.0k). */
export const shortNumber = (v: number): string => {
  const a = Math.abs(v);
  const [by, unit] = a >= 1e9 ? [1e9, "bn"] : a >= 1e6 ? [1e6, "m"] : a >= 1e3 ? [1e3, "k"] : [1, ""];
  const x = v / by;
  // 1,000k is 1m: a value that rounds up to the next unit takes it.
  if (unit !== "bn" && Math.abs(Math.round(x * 10) / 10) >= 1000) return shortNumber(Math.sign(v) * 1000 * by);
  return `${(Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 10) / 10).toLocaleString("en-GB", { maximumFractionDigits: 1 })}${unit}`;
};

// One column after another (setsInTurn): how long the bars take to move, and how long each column holds before the next.
const SET_MOVE = 0.8;
const SET_HOLD = 1.5;
