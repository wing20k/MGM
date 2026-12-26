// Stat counter: one to three figures that count up, each with a label and an
// optional visual (ring, tiles, people or rising columns) that fills as it counts.
// Full screen they sit side by side; on a side panel they stack, and in a pop-up
// box they sit in a row, each with its visual beside the figure. Or one after
// another (`arrange: "inTurn"`): each takes the whole space in turn, at one size.
// Stacked (full screen): rows as on the side panel, as a block in the middle.
import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type ChartColours, closeTo, itemColour } from "./colours";
import { type Beat, inTurn, itemBeat, itemLeft, leaving, listTimes, turnShown, turnTimes, useBeats } from "./beats";
import { type Area, LayoutFrame, type LayoutProps, overFootage, rise } from "./layouts";
import { colourById, type CommonProps, EASE_OUT, EASE_POP, edgeOf, FONT_SANS, hasOut, inkA, inkOf, ramp, wrapText } from "./shared";

export type StatVisual = "none" | "ring" | "tiles" | "people" | "columns";
export type Stat = {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  commas?: boolean; // thousands commas (1,500); off for years (16 Nov 2026). Default on.
  label: string;
  visual?: StatVisual;
  outOf?: number; // what a full ring or all the tiles stand for, or how many people are drawn (up to 100); default 100
  // From an old value to the new (22 Nov 2026): the count starts here, the visual fills from it, and an arrow says
  // which way it went once it's there (`arrow: false` leaves it off).
  from?: number | null;
  arrow?: boolean;
};

/** A stat's figure part way through its count (0 to 1): from its old value if it has one, else from nothing. */
export const statAt = (s: Stat, progress: number) => (typeof s.from === "number" ? s.from + (s.value - s.from) * progress : s.value * progress);

export type StatsProps = CommonProps &
  LayoutProps & {
    stats: Stat[];
    count?: "up" | "roll" | "pop";
    countSeconds?: number;
    stagger?: number; // seconds between stats
    arrange?: "together" | "stacked" | "inTurn"; // together (older ones), stacked one above another (full screen), or one after another, each taking the whole space
    revealTimes?: (number | null)[] | null; // before 12 Nov 2026: stats' marker times; now `itemTimes` `stat:<n>`
    // Colours of the visuals, as on charts: white, one colour, or one per stat
    // from a palette (each can be changed, by stat). The figures stay white.
    colours?: ChartColours;
    chartColour?: string;
    palette?: string;
    itemColours?: (string | null)[];
  };

/** When stats shown one after another stop sharing time: the out animation's start. */
export const statsEnd = (p: Pick<StatsProps, "animation">, seconds: number) => seconds - (hasOut(p.animation) ? 0.5 : 0);

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const formatStat = (s: Stat, v: number) => {
  const d = Math.max(0, Math.min(3, s.decimals ?? 0));
  const n = (v ?? 0).toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: s.commas ?? true });
  return `${s.prefix ?? ""}${n}${s.suffix ?? ""}`;
};

/** How full a ring or tile grid is: the value out of `outOf`. */
const fullness = (s: Stat) => Math.max(0, Math.min(1, (s.value ?? 0) / (s.outOf || 100)));

/* ---------------- visuals, white or coloured on the brand colour ---------------- */

// How a visual is painted: its colour, whether it gets a thin edge (every visual does
// when any colour is close to the background, as on charts), and the graphic's colour
// (`on`), which the figures, tracks and edges are drawn for: white, or black on White.
type Ink = { colour: string; edged: boolean; on: string };
const WHITE: Ink = { colour: "#FFFFFF", edged: false, on: "" };

/** Each stat's ink. One stat can't be multicolour, so it has one colour (as the form shows). */
export const statInks = (p: Pick<StatsProps, "colours" | "chartColour" | "palette" | "itemColours" | "colour">, n: number): Ink[] => {
  const one = { ...p, colours: n === 1 && p.colours === "multi" ? "one" : p.colours } as const;
  const cols = Array.from({ length: n }, (_, i) => itemColour(one, i, "white", inkOf(p.colour)));
  const bg = colourById(p.colour).hex;
  const edged = (p.colours ?? "white") !== "white" && cols.some((c) => closeTo(c, bg));
  return cols.map((colour) => ({ colour, edged, on: p.colour }));
};

const Ring: React.FC<{ size: number; progress: number; fraction: number; ink: Ink }> = ({ size, progress, fraction, ink }) => {
  const stroke = size * 0.085;
  const edge = ink.edged ? size * 0.012 : 0;
  const r = (size - stroke - 2 * edge) / 2;
  const c = 2 * Math.PI * r;
  const arc = (colour: string, width: number) => (
    <circle
      cx={size / 2}
      cy={size / 2}
      r={r}
      fill="none"
      stroke={colour}
      strokeWidth={width}
      strokeLinecap="round"
      strokeDasharray={`${c * fraction * progress} ${c}`}
      transform={`rotate(-90 ${size / 2} ${size / 2})`}
    />
  );
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={inkA(ink.on, 0.22)} strokeWidth={stroke} />
      {/* The edge is a wider arc under the coloured one. */}
      {edge > 0 && fraction * progress > 0 && arc(edgeOf(ink.on), stroke + 2 * edge)}
      {arc(ink.colour, stroke)}
    </svg>
  );
};

const Tiles: React.FC<{ size: number; progress: number; fraction: number; ink: Ink }> = ({ size, progress, fraction, ink }) => {
  const cols = 10;
  const rows = 5;
  const gap = size * 0.025;
  const tw = (size - gap * (cols - 1)) / cols;
  const lit = fraction * cols * rows * progress;
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${tw}px)`, gap }}>
      {Array.from({ length: cols * rows }).map((_, i) => {
        const on = interpolate(lit - i, [0, 1], [0, 1], clamp);
        return (
          <div
            key={i}
            style={{
              width: tw,
              height: tw * 1.3,
              borderRadius: tw * 0.15,
              background: on > 0 ? ink.colour : inkA(ink.on, 0.2),
              boxShadow: on > 0 && ink.edged ? `inset 0 0 0 ${size * 0.006}px ${edgeOf(ink.on)}` : undefined,
              scale: `${on > 0 ? 0.7 + 0.3 * on : 1}`,
            }}
          />
        );
      })}
    </div>
  );
};

/**
 * People (21 Nov 2026): a person for each of `outOf` (up to 100; more, and ten stand for it), as many coloured in as
 * the number says ("3 in 10"), filling one after another as it counts, a part person for a part. In a row of up to
 * ten, then rows of ten.
 */
export const peopleCount = (s: Pick<Stat, "outOf">) => {
  const n = Math.round(s.outOf || 100);
  return n >= 1 && n <= 100 && Math.abs((s.outOf || 100) - n) < 1e-9 ? n : 10;
};
// A person's height for its width, and the gap between them (fractions of a person's width).
const PERSON_H = 1.9;
const PERSON_GAP = 0.28;
/**
 * How big each person is: as big as fits `size` high (the height a ring gets) and `room` wide (people can spread wider
 * than a ring where there's room above the figure), and never bigger than a few people would be.
 */
const peopleLayout = (s: Pick<Stat, "outOf">, size: number, room = size) => {
  const n = peopleCount(s);
  const fit = (cols: number) => {
    const rows = Math.ceil(n / cols);
    const w = Math.min(room / (cols + PERSON_GAP * (cols - 1)), size / (rows * PERSON_H + (rows - 1) * PERSON_GAP), size * 0.3);
    return { n, cols, rows, w, height: rows * w * PERSON_H + (rows - 1) * w * PERSON_GAP };
  };
  // Rows of ten, unless rows of five make them much bigger (in a narrow space, beside the figure).
  const ten = fit(Math.min(10, n));
  const five = fit(Math.min(5, n));
  return five.w > ten.w * 1.5 ? five : ten;
};
const Person: React.FC<{ w: number; fill: number; colour: string; empty: string; edge?: string }> = ({ w, fill, colour, empty, edge }) => {
  const h = w * PERSON_H;
  const shape = (c: string) => (
    <>
      <circle cx={w / 2} cy={w * 0.36} r={w * 0.34} fill={c} />
      <path d={`M0 ${h} V${w * 1.18} Q0 ${w * 0.84} ${w * 0.34} ${w * 0.84} H${w * 0.66} Q${w} ${w * 0.84} ${w} ${w * 1.18} V${h} Z`} fill={c} />
    </>
  );
  // A colour close to the background gets a thin edge, as the other visuals do.
  const shapeEdge = (c: string) => (
    <>
      <circle cx={w / 2} cy={w * 0.36} r={w * 0.34} fill="none" stroke={c} strokeWidth={w * 0.05} />
      <path d={`M0 ${h} V${w * 1.18} Q0 ${w * 0.84} ${w * 0.34} ${w * 0.84} H${w * 0.66} Q${w} ${w * 0.84} ${w} ${w * 1.18} V${h} Z`} fill="none" stroke={c} strokeWidth={w * 0.05} />
    </>
  );
  const id = React.useId().replace(/:/g, "");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ overflow: "visible" }}>
      <clipPath id={`p${id}`}>
        <rect x={0} y={0} width={w * fill} height={h} />
      </clipPath>
      {shape(empty)}
      {fill > 0 && <g clipPath={`url(#p${id})`}>{shape(colour)}</g>}
      {fill > 0 && edge && <g clipPath={`url(#p${id})`} opacity={0.9}>{shapeEdge(edge)}</g>}
    </svg>
  );
};
const People: React.FC<{ s: Stat; size: number; room?: number; progress: number; ink: Ink }> = ({ s, size, room, progress, ink }) => {
  const { n, cols, w } = peopleLayout(s, size, room);
  const lit = fullness(s) * n * progress;
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${w}px)`, gap: w * PERSON_GAP }}>
      {Array.from({ length: n }).map((_, i) => (
        <Person key={i} w={w} fill={Math.max(0, Math.min(1, lit - i))} colour={ink.colour} empty={inkA(ink.on, 0.2)} edge={ink.edged ? edgeOf(ink.on) : undefined} />
      ))}
    </div>
  );
};

const Columns: React.FC<{ size: number; progress: number; ink: Ink }> = ({ size, progress, ink }) => (
  <div style={{ display: "flex", alignItems: "flex-end", gap: size * 0.08, height: size * 0.8 }}>
    {[0.35, 0.55, 0.75, 1].map((hgt, i) => {
      const g = interpolate(progress * 4 - i, [0, 1], [0, 1], { ...clamp, easing: EASE_OUT });
      return <div key={i} style={{ width: size * 0.16, height: size * 0.8 * hgt * g, borderRadius: size * 0.03, background: ink.colour, boxShadow: ink.edged ? `inset 0 0 0 ${size * 0.012}px ${edgeOf(ink.on)}` : undefined }} />;
    })}
  </div>
);

const Visual: React.FC<{ s: Stat; size: number; room?: number; progress: number; ink?: Ink }> = ({ s, size, room, progress: counted, ink = WHITE }) => {
  // From an old value, the ring, tiles or people fill from its share to the new one's.
  const progress = typeof s.from === "number" && s.value ? statAt(s, counted) / s.value : counted;
  if (s.visual === "ring") return <Ring size={size} progress={progress} fraction={fullness(s)} ink={ink} />;
  if (s.visual === "tiles") return <Tiles size={size} progress={progress} fraction={fullness(s)} ink={ink} />;
  if (s.visual === "people") return <People s={s} size={size} room={room} progress={progress} ink={ink} />;
  if (s.visual === "columns") return <Columns size={size} progress={progress} ink={ink} />;
  return null;
};

/** Visual height for a given width (tiles are wider than tall; people depend on how many rows). */
const visualHeight = (v: StatVisual | undefined, size: number, s?: Pick<Stat, "outOf">, room?: number) =>
  v === "tiles" ? size * 0.66 : v === "people" ? peopleLayout(s ?? {}, size, room).height : v === "columns" ? size * 0.8 : v === "ring" ? size : 0;

/* ---------------- the figure ---------------- */

/** Rolling digits: each digit spins on a drum, the lower ones faster. */
const Odometer: React.FC<{ s: Stat; v: number }> = ({ s, v }) => {
  const text = formatStat(s, s.value);
  const d = Math.max(0, Math.min(3, s.decimals ?? 0));
  const n = Math.round(v * 10 ** d * 1e6) / 1e6;
  // Place value of each digit, counting from the right.
  let place = 0;
  const places = [...text].reverse().map((ch) => (/\d/.test(ch) ? place++ : -1)).reverse();
  return (
    <span style={{ display: "inline-flex" }}>
      {[...text].map((ch, i) => {
        const pl = places[i];
        if (pl < 0) return <span key={i}>{ch}</span>;
        // The units spin smoothly; each higher digit turns on as the one below
        // rolls from 9 to 0, as on a real counter.
        const step = 10 ** pl;
        const whole = Math.floor(n / step);
        const carry = pl === 0 ? n - whole : Math.max(0, Math.min(1, n - whole * step - (step - 1)));
        const pos = (whole % 10) + carry;
        // Leading digits fade in as the count reaches them.
        const seen = pl === 0 || pl <= d ? 1 : Math.min(1, n / 10 ** pl);
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              height: "1em",
              overflow: "hidden",
              opacity: seen,
              // Soft edges, so a turning digit reads as a drum.
              maskImage: "linear-gradient(transparent, #000 18%, #000 82%, transparent)",
            }}
          >
            <span style={{ display: "block", translate: `0 ${-pos}em` }}>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((digit, j) => (
                <span key={j} style={{ display: "block", height: "1em", lineHeight: 1 }}>
                  {digit}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
};

const Figure: React.FC<{ s: Stat; count: StatsProps["count"]; progress: number; t: number; size: number }> = ({ s, count, progress, t, size }) => {
  const style: React.CSSProperties = {
    fontSize: size,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  };
  if (count === "pop") {
    const k = interpolate(t, [0, 1], [0.4, 1], { ...clamp, easing: EASE_POP });
    return <div style={{ ...style, opacity: Math.min(1, t * 2), scale: `${k}` }}>{formatStat(s, s.value)}</div>;
  }
  if (count === "roll") {
    return (
      <Room s={s} style={style}>
        <Odometer s={s} v={statAt(s, progress)} />
        <Arrow s={s} progress={progress} />
      </Room>
    );
  }
  return (
    <Room s={s} style={style}>
      {formatStat(s, statAt(s, progress))}
      <Arrow s={s} progress={progress} />
    </Room>
  );
};

/**
 * Holds a counting figure's room at its widest from the first frame (5 Dec 2026): an unseen copy of the old and new
 * values sits under it, so a figure growing as it counts doesn't widen its row and move what's lined up or centred.
 */
const Room: React.FC<{ s: Stat; style: React.CSSProperties; children: React.ReactNode }> = ({ s, style, children }) => {
  const ends = typeof s.from === "number" ? [s.from, s.value] : [s.value];
  return (
    <div data-says={formatStat(s, s.value)} style={{ ...style, display: "grid" }}>
      {ends.map((v, i) => (
        <span key={i} aria-hidden style={{ gridArea: "1 / 1", visibility: "hidden" }}>
          {formatStat(s, v)}
          <Arrow s={s} progress={1} />
        </span>
      ))}
      <span style={{ gridArea: "1 / 1" }}>{children}</span>
    </div>
  );
};

/** Which way a stat went from its old value: up or down, coming in as the count lands. */
const Arrow: React.FC<{ s: Stat; progress: number }> = ({ s, progress }) => {
  if (typeof s.from !== "number" || s.from === s.value || s.arrow === false) return null;
  const t = interpolate(progress, [0.85, 1], [0, 1], clamp);
  const up = s.value > s.from;
  return (
    <span style={{ display: "inline-block", marginLeft: "0.14em", fontSize: "0.42em", verticalAlign: up ? "0.75em" : "0.1em", opacity: t, translate: `0 ${(1 - t) * (up ? 0.4 : -0.4)}em` }}>
      {up ? "▲" : "▼"}
    </span>
  );
};

/* ---------------- layouts ---------------- */

// Figure width estimate per character, as a fraction of its size.
const DIGIT_EM = 0.58;

const StatsContent: React.FC<{ p: StatsProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { width: w, height: h, u, layout } = area;
  // A new stat has no number yet.
  const stats = p.stats.slice(0, 3).map((s) => ({ ...s, value: s.value ?? 0 }));
  // One after another, each has the whole space, as one stat on its own would: `n` is how many share it.
  const turns = inTurn(p, stats.length);
  const stacked = p.arrange === "stacked" && layout === "full" && stats.length > 1;
  const n = turns ? 1 : Math.max(1, stats.length);
  const countSeconds = p.countSeconds ?? 2;
  const stagger = p.stagger ?? 0.8;
  const scale = p.textScale;
  const inks = statInks(p, stats.length);

  // Each stat's timing: it arrives, then counts. Its own time if it has one.
  // One after another, they share the time up to the out animation, each fading as the next comes in.
  const times = turns
    ? turnTimes(p.itemTimes, (i) => `stat:${i}`, stats.length, area.start, statsEnd(p, durationInFrames / fps))
    : listTimes(p.itemTimes, (i) => `stat:${i}`, stats.length, area.start, stagger).at;
  const statAt = (i: number) => times[i];
  const left = (i: number) => itemLeft(p.itemTimes, `stat:${i}`, frame, fps) * (turns ? turnShown(frame, fps, times, i) : 1);
  useBeats(
    stats.map((s, i): Beat => {
      const own = itemBeat(p.itemTimes, `stat:${i}`);
      return {
        at: statAt(i),
        label: `${formatStat(s, s.value)} ${s.label}`.trim(),
        kind: "item",
        ...own,
        until: turns && i < stats.length - 1 ? Math.min(own.until ?? Infinity, times[i + 1]) : own.until,
      };
    }),
  );
  const timing = stats.map((_, i) => {
    const s0 = statAt(i);
    return {
      enter: ramp(frame, fps, s0, 0.6),
      progress: interpolate(frame, [(s0 + 0.2) * fps, (s0 + 0.2 + countSeconds) * fps], [0, 1], {
        ...clamp,
        easing: EASE_OUT,
      }),
      pop: interpolate(frame, [(s0 + 0.1) * fps, (s0 + 0.6) * fps], [0, 1], clamp),
    };
  });
  const figureChars = (s: Stat) => formatStat(s, s.value).length;

  if (layout === "full" && !stacked) {
    // Side by side; one stat gets the whole width.
    const cellW = w / n;
    const gap = 40 * u;
    // One figure size and one visual height for all, so the figures line up.
    const vSize = Math.min(cellW * 0.6, h * (n === 1 ? 0.42 : 0.36));
    const vBox = Math.max(0, ...stats.map((s) => (s.visual && s.visual !== "none" ? visualHeight(s.visual, vSize, s, cellW * 0.9) : 0)));
    const figMax = (n === 1 ? 230 : 150) * u * scale;
    const fig = Math.min(figMax, ...stats.map((s) => (cellW - gap) / (figureChars(s) * DIGIT_EM)));
    const labelSize = Math.min(48 * u * scale, fig * 0.36);
    return (
      <div style={{ position: "relative", width: w, height: h, display: "flex", alignItems: "center", fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
        {stats.map((s, i) => {
          const hasVisual = s.visual && s.visual !== "none";
          return (
            <div
              key={i}
              style={{
                // One after another, each sits in the same place, in the middle.
                ...(turns ? { position: "absolute", left: 0, top: 0, height: h, justifyContent: "center" } : {}),
                width: cellW,
                padding: `0 ${gap / 2}px`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: 22 * u,
                ...leaving(rise(timing[i].enter, u, 50), left(i)),
              }}
            >
              {vBox > 0 && (
                <div style={{ height: vBox, display: "flex", alignItems: "flex-end" }}>
                  {hasVisual && <Visual s={s} size={vSize} room={cellW * 0.9} progress={timing[i].progress} ink={inks[i]} />}
                </div>
              )}
              <Figure s={s} count={p.count} progress={timing[i].progress} t={timing[i].pop} size={fig} />
              <div style={{ fontSize: labelSize, fontWeight: 600, lineHeight: 1.2, opacity: 0.9, maxWidth: cellW * 0.9, minHeight: labelSize * 1.2 * 2 }}>
                {wrapText(s.label, cellW * 0.9, labelSize).map((l, j) => (
                  <div key={j}>{l}</div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  // Panel (and stacked on full screen): rows. Box: a row of cells. Each cell has its visual beside the figure.
  const vertical = layout === "panel" || stacked;
  const cellW = stacked ? Math.min(w, 1000 * u) : vertical ? w : w / n;
  const cellH = vertical ? h / n : h;
  const place: React.CSSProperties = turns ? { position: "absolute", left: 0, top: 0 } : {};
  // Figures are sized for the longest, so they match.
  const longest = Math.max(...stats.map(figureChars));
  return (
    <div
      style={{
        position: "relative",
        width: w,
        height: h,
        display: "flex",
        flexDirection: vertical ? "column" : "row",
        justifyContent: "center",
        alignItems: stacked ? "center" : undefined,
        fontFamily: FONT_SANS,
        color: inkOf(p.colour),
      }}
    >
      {/* Stacked: the rows as a block as wide as the widest, in the middle, their left edges lined up. */}
      <div style={stacked ? { display: "flex", flexDirection: "column", alignItems: "flex-start" } : { display: "contents" }}>
      {stats.map((s, i) => {
        // Tiles and columns need more room than a box row has.
        const visual = s.visual && s.visual !== "none" && (vertical || s.visual === "ring") ? s.visual : "none";
        const vSize = visual === "none" ? 0 : Math.min(cellH * (vertical ? 0.62 : 0.9), cellW * 0.32);
        const textW = cellW - (visual === "none" ? 0 : vSize + 28 * u) - 24 * u;
        const fig = Math.min(cellH * (vertical ? 0.36 : 0.58), (stacked ? 140 : vertical ? 120 : 96) * u * scale, textW / (longest * DIGIT_EM));
        const labelSize = Math.max(16 * u, Math.min(fig * 0.4, 40 * u * scale));
        const label = wrapText(s.label, textW, labelSize).slice(0, vertical ? 3 : 2);
        return (
          <div
            key={i}
            style={{
              ...place,
              width: stacked ? undefined : cellW,
              height: cellH,
              display: "flex",
              alignItems: "center",
              justifyContent: vertical ? "flex-start" : "center",
              gap: 28 * u,
              ...leaving(rise(timing[i].enter, u, vertical ? 30 : 20), left(i)),
            }}
          >
            {visual !== "none" && (
              <div style={{ flex: "none", width: vSize, display: "flex", justifyContent: "center" }}>
                <Visual s={{ ...s, visual }} size={vSize} progress={timing[i].progress} ink={inks[i]} />
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 * u, minWidth: 0 }}>
              <Figure s={s} count={p.count} progress={timing[i].progress} t={timing[i].pop} size={fig} />
              <div style={{ fontSize: labelSize, fontWeight: 600, lineHeight: 1.15, opacity: 0.9 }}>
                {label.map((l, j) => (
                  <div key={j}>{l}</div>
                ))}
              </div>
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
};

/**
 * One stat on its own in a box: its visual above the figure and label, arriving
 * at `start` and counting over `countSeconds`. The chart graphic uses this for a
 * stat beside its charts.
 */
export const StatBlock: React.FC<{
  s: Stat;
  count?: StatsProps["count"];
  countSeconds?: number;
  start: number;
  width: number;
  height: number;
  u: number;
  textScale: number;
  ink?: Ink;
}> = ({ s, count, countSeconds = 2, start, width: w, height: h, u, textScale, ink }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = ramp(frame, fps, start, 0.6);
  const progress = interpolate(frame, [(start + 0.2) * fps, (start + 0.2 + countSeconds) * fps], [0, 1], {
    ...clamp,
    easing: EASE_OUT,
  });
  const pop = interpolate(frame, [(start + 0.1) * fps, (start + 0.6) * fps], [0, 1], clamp);
  const hasVisual = s.visual && s.visual !== "none";
  const vSize = Math.min(w * 0.6, h * 0.42);
  const fig = Math.min(170 * u * textScale, h * 0.24, (w * 0.92) / (formatStat(s, s.value).length * DIGIT_EM));
  const labelSize = Math.min(44 * u * textScale, fig * 0.36);
  return (
    <div
      style={{
        width: w,
        height: h,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        gap: 22 * u,
        fontFamily: FONT_SANS,
        color: inkOf(ink?.on ?? ""),
        ...rise(enter, u, 40),
      }}
    >
      {hasVisual && (
        <div style={{ height: visualHeight(s.visual, vSize, s, w * 0.9), display: "flex", alignItems: "flex-end" }}>
          <Visual s={s} size={vSize} room={w * 0.9} progress={progress} ink={ink} />
        </div>
      )}
      <Figure s={s} count={count} progress={progress} t={pop} size={fig} />
      <div style={{ fontSize: labelSize, fontWeight: 600, lineHeight: 1.2, opacity: 0.9 }}>
        {wrapText(s.label, w * 0.9, labelSize).map((l, j) => (
          <div key={j}>{l}</div>
        ))}
      </div>
    </div>
  );
};

export const Stats: React.FC<StatsProps> = (p) => (
  <LayoutFrame {...p} footage={overFootage(p)}>{(area) => <StatsContent p={p} area={area} />}</LayoutFrame>
);
