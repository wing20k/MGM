// Callouts drawn over a full-screen slide image. Positions are fractions of
// the slide image (0–1), so they stay put whatever size the slide renders at.
// Times are seconds from the start of that slide.
import React from "react";
import { interpolate } from "../engine/index";
import { EASE_IN, EASE_IN_OUT, EASE_OUT, FONT_SANS } from "./shared";

export type CalloutKind = "box" | "spotlight" | "zoom" | "label" | "reveal";
export type LabelLook = "solid" | "outline" | "glass" | "accent" | "pill";
export type LineEnd = "dot" | "arrow" | "diamond" | "none";
export type RevealStyle = "fade" | "wipe-right" | "wipe-down";

/** Left, centre or right, for words in a box (2 Dec 2026). */
export type TextAlign = "left" | "center" | "right";
/** A flex box's alignment that puts its words to that side. */
export const alignAcross = (a: TextAlign) => (a === "left" ? "flex-start" : a === "right" ? "flex-end" : "center");

export type Callout = {
  id: string;
  slide: number; // index into the slides list
  kind: CalloutKind;
  x: number;
  y: number;
  w: number;
  h: number;
  start: number;
  length: number;
  text?: string; // label, and words inside a box or circle
  textAlign?: TextAlign; // those words: left, centre or right (a label's left, a box's centred, if unset)
  textSize?: number; // label and box: text height in px at 1080p (LABEL_TEXT_SIZE if unset)
  fill?: boolean; // box: solid inside its outline, not see-through
  textColour?: string; // box: its words (white on an outline, readable on its fill, if unset)
  pointer?: { x: number; y: number }; // label: where its line points
  white?: boolean; // box and label: white instead of the brand colour
  shape?: "rect" | "ellipse"; // box and spotlight: an ellipse fills the drawn box (rect if unset)
  outline?: boolean; // label: a thin edge round its box
  // Label: its look (solid if unset), rounded corners (solid and outline), its colour
  // (box, edge or bar; the brand colour, or white with `white`, if unset), the end of
  // its line at the point (a dot if unset), and how it comes in: rising (if unset),
  // "line": a line at its centre that opens out into the box, or "draw": see DrawnCallout.
  // Box: a line to a spot, and "draw", as well.
  look?: LabelLook;
  rounded?: boolean;
  colour?: string;
  lineEnd?: LineEnd;
  enter?: "rise" | "line" | "draw";
  bend?: boolean; // its line has a corner in it: straight out of the box, then 45° to the spot
  lineW?: number; // how thick a drawn box and its line are, relative to normal (1 if unset)
  // Box, spotlight, zoom and label: stay on until the slide changes (going with
  // its transition) instead of going after `length`.
  untilEnd?: boolean;
  // Reveal: the area starts covered in `cover` (sampled from the slide unless
  // set by hand) and is uncovered at `start`, taking `length`; then stays shown.
  cover?: string;
  coverManual?: boolean;
  reveal?: RevealStyle;
};

/**
 * Callouts are placed on the whole image; this maps them into a cropped view so
 * they stay on the same spot whatever the crop.
 */
export const calloutsInCrop = (callouts: Callout[], crop?: { t: number; r: number; b: number; l: number }) => {
  if (!crop) return callouts;
  const cw = 1 - crop.l - crop.r;
  const ch = 1 - crop.t - crop.b;
  return callouts.map((c) => ({
    ...c,
    x: (c.x - crop.l) / cw,
    y: (c.y - crop.t) / ch,
    w: c.w / cw,
    h: c.h / ch,
    pointer: c.pointer && { x: (c.pointer.x - crop.l) / cw, y: (c.pointer.y - crop.t) / ch },
  }));
};

// Where a label's line leaves the label: the midpoint of its edge nearest the
// point. Shared with the callout editor so its line matches the export.
export const labelLineStart = (c: { x: number; y: number; w: number; h: number }, p: { x: number; y: number }) => {
  const cx = c.x + c.w / 2;
  const cy = c.y + c.h / 2;
  const horizontal = Math.abs(p.x - cx) / c.w > Math.abs(p.y - cy) / c.h;
  return horizontal ? { x: p.x > cx ? c.x + c.w : c.x, y: cy } : { x: cx, y: p.y > cy ? c.y + c.h : c.y };
};

export const LABEL_TEXT_SIZE = 34;

type Pt = { x: number; y: number };

/**
 * The line from a box to its spot, as points on the slide. Bent, it comes straight out of the
 * box and turns to reach the spot at 45° as it looks on screen (hence `aspect`).
 */
export const leaderPoints = (c: { x: number; y: number; w: number; h: number; bend?: boolean }, p: Pt, aspect: number): Pt[] => {
  if (!c.bend) return [labelLineStart(c, p), p];
  const from = labelLineStart(c, p);
  const across = Math.abs(from.y - (c.y + c.h / 2)) < 1e-9;
  // On screen: how far it goes out from that side, and how far sideways. It runs at 45° if
  // there's room; if not, it keeps a short straight piece and then angles to the spot.
  const out = across ? Math.abs(p.x - from.x) * aspect : Math.abs(p.y - from.y);
  const side = across ? Math.abs(p.y - from.y) : Math.abs(p.x - from.x) * aspect;
  const stub = out > side ? out - side : out * 0.35;
  const knee = across ? { x: from.x + (Math.sign(p.x - from.x) * stub) / aspect, y: from.y } : { x: from.x, y: from.y + Math.sign(p.y - from.y) * stub };
  return [from, knee, p];
};

/**
 * A callout's time on screen, for the preview's timeline, on a slide or image from
 * `from` to `to`. A reveal stays once it's done; one that stays goes with the slide.
 */
export const calloutSpan = (c: Callout, from: number, to: number) => {
  const ends = from + c.start + c.length;
  if (c.kind === "reveal") return { until: to, doneAt: ends };
  return { until: c.untilEnd ? to : ends };
};

export const LABEL_LOOKS: [LabelLook, string][] = [
  ["solid", "Solid box"],
  ["outline", "Outline only"],
  ["glass", "Dark glass"],
  ["accent", "Accent bar"],
  ["pill", "Pill"],
];

/** A label's own colour: picked, or white, or the brand colour. */
export const labelColour = (c: Callout, hex: string) => c.colour ?? (c.white ? "#FFFFFF" : hex);

const isLight = (hex: string) => {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 165;
};

/** Text on a box of colour `bg`: white on dark, the brand colour (or near-black) on light. */
export const textOn = (bg: string, hex: string) => (isLight(bg) ? (isLight(hex) ? "#1E1E1E" : hex) : "#FFFFFF");

/** The colour of a label's line, dot or arrowhead, and its opening line. */
export const labelInk = (c: Callout, hex: string) => (c.look === "glass" ? "#FFFFFF" : labelColour(c, hex));

/**
 * A label's box and text, without its animation. `u` is pixels per 1080p pixel.
 * Shared with the callout editor, which draws labels at the size they export.
 * Sizes are strings so the editor can also put them straight on an element to
 * measure it. `shadow` is added to any shadow the look uses itself.
 */
export const labelStyle = (c: Callout, hex: string, u: number, shadow?: string): React.CSSProperties => {
  const size = c.textSize ?? LABEL_TEXT_SIZE;
  // Padding grows with the text so the box keeps its proportions.
  const k = size / LABEL_TEXT_SIZE;
  const look = c.look ?? "solid";
  const col = labelColour(c, hex);
  const edge = 3 * k * u;
  const bar = 9 * k * u;
  const round = c.rounded && (look === "solid" || look === "outline") ? 12 * k * u : 0;
  const shadows: string[] = [];
  let style: React.CSSProperties;
  if (look === "outline") {
    // A see-through box with its edge in the colour; inset box-shadow clips cleanly with borderRadius & clipPath.
    style = { background: "rgba(0,0,0,0.3)", color: "#FFFFFF", borderRadius: round };
    shadows.push(`inset 0 0 0 ${edge}px ${col}`);
  } else if (look === "glass") {
    style = { background: "rgba(10,12,14,0.62)", color: "#FFFFFF", borderRadius: 10 * k * u };
  } else if (look === "accent") {
    // A white box with a bar of the colour down its left edge (a shadow, so no layout).
    style = { background: "#FFFFFF", color: "#1E1E1E", paddingLeft: `${20 * k * u + bar}px` };
    shadows.push(`inset ${bar}px 0 0 ${col}`);
  } else {
    style = { background: col, color: textOn(col, hex), borderRadius: look === "pill" ? 999 * u : round };
  }
  // The tick-box outline (the Outline-only look has its own), drawn inside the edge
  // so the box (and Fit box to text) keeps its size.
  if (c.outline && look !== "outline") {
    const ink = look === "glass" ? "#FFFFFF" : look === "accent" ? col : textOn(col, hex);
    shadows.push(`inset 0 0 0 ${edge}px ${ink}`);
  }
  if (shadow) shadows.push(shadow);
  return {
    display: "flex",
    alignItems: "center",
    ...(c.textAlign ? { justifyContent: alignAcross(c.textAlign), textAlign: c.textAlign } : {}),
    // Each side by itself: when the look changes, React clears what's gone, and clearing the
    // accent bar's paddingLeft from beside a `padding` shorthand left no padding on that side.
    paddingTop: `${12 * k * u}px`,
    paddingBottom: `${12 * k * u}px`,
    paddingLeft: `${(look === "pill" ? 28 : 20) * k * u}px`,
    paddingRight: `${(look === "pill" ? 28 : 20) * k * u}px`,
    boxSizing: "border-box",
    fontFamily: FONT_SANS,
    fontWeight: 600,
    fontSize: `${size * u}px`,
    lineHeight: 1.2,
    ...style,
    ...(shadows.length ? { boxShadow: shadows.join(", ") } : {}),
  };
};

export const CALLOUT_KINDS: [CalloutKind, string][] = [
  ["box", "Highlight box"],
  ["spotlight", "Spotlight"],
  ["zoom", "Zoom"],
  ["label", "Label"],
  ["reveal", "Reveal"],
];

export const REVEAL_STYLES: [RevealStyle, string][] = [
  ["fade", "Fade"],
  ["wipe-right", "Wipe across"],
  ["wipe-down", "Wipe down"],
];

const MAX_ZOOM = 4;

/** 0 → 1 → 0: in over `len` from the start, out over `len` before the end. */
const life = (t: number, c: Callout, len: number) => {
  const end = c.start + c.length;
  const opts = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
  const inP = interpolate(t, [c.start, c.start + len], [0, 1], { ...opts, easing: EASE_OUT });
  const outP = interpolate(t, [end - len, end], [0, 1], { ...opts, easing: EASE_IN });
  return { inP, outP, on: Math.min(inP, 1 - outP) };
};

// Smooth zooming in, holding, and zooming back out with the same timing.

/**
 * Style for the slide's inner layer while zoom callouts play. The end framing
 * (region centred and enlarged, never showing past the slide's edges) is worked
 * out once. The layer then scales about the one point that stays still between
 * the start and end framing, so the move is a straight push-in with no sideways
 * drift. Scale grows geometrically so the speed looks even throughout.
 */
export const zoomStyle = (callouts: Callout[], t: number): React.CSSProperties | undefined => {
  let best = { p: 0, c: null as Callout | null };
  for (const c of callouts) {
    if (c.kind !== "zoom") continue;
    const len = Math.min(1.2, c.length / 2.5);
    const end = c.start + c.length;
    const p = interpolate(t, [c.start, c.start + len, end - len, end], [0, 1, 1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: EASE_IN_OUT,
    });
    if (p > best.p) best = { p, c };
  }
  const c = best.c;
  if (!c) return undefined;
  const S = Math.max(1, Math.min(MAX_ZOOM, 1 / (c.w * 1.15), 1 / (c.h * 1.15)));
  if (S === 1) return undefined;
  // End framing as translate (fractions of the slide) after scaling about 0,0.
  const clamp = (v: number) => Math.min(0, Math.max(1 - S, v));
  const tx = clamp(0.5 - S * (c.x + c.w / 2));
  const ty = clamp(0.5 - S * (c.y + c.h / 2));
  // The fixed point f solves f = t + S·f.
  const fx = tx / (1 - S);
  const fy = ty / (1 - S);
  return {
    transformOrigin: `${fx * 100}% ${fy * 100}%`,
    transform: `scale(${Math.pow(S, best.p)})`,
  };
};

const pct = (v: number) => `${v * 100}%`;

/** Covers for reveals: present from the slide's start until their reveal ends. */
const RevealCover: React.FC<{ c: Callout; t: number }> = ({ c, t }) => {
  if (t >= c.start + c.length) return null;
  const p = interpolate(t, [c.start, c.start + c.length], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EASE_IN_OUT,
  });
  const style = c.reveal ?? "fade";
  return (
    <div
      style={{
        position: "absolute",
        left: pct(c.x),
        top: pct(c.y),
        width: pct(c.w),
        height: pct(c.h),
        background: c.cover ?? "#FFFFFF",
        opacity: style === "fade" ? 1 - p : 1,
        clipPath: style === "wipe-right" ? `inset(0 0 0 ${p * 100}%)` : style === "wipe-down" ? `inset(${p * 100}% 0 0 0)` : undefined,
      }}
    />
  );
};

/** The part of a path between two fractions of its length, as it looks on screen. */
const stretch = (pts: Pt[], a: number, b: number, aspect: number) => {
  const lens = pts.slice(1).map((q, i) => Math.hypot((q.x - pts[i].x) * aspect, q.y - pts[i].y));
  const total = lens.reduce((n, l) => n + l, 0) || 1;
  const at = (f: number) => {
    let left = f * total;
    for (let i = 0; i < lens.length; i++) {
      if (left <= lens[i] || i === lens.length - 1) {
        const k = lens[i] ? Math.min(1, left / lens[i]) : 0;
        return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k };
      }
      left -= lens[i];
    }
    return pts[pts.length - 1];
  };
  // The corners in between, so a line turns where it should.
  let run = 0;
  const middle: Pt[] = [];
  lens.forEach((l, i) => {
    run += l;
    if (run / total > a && run / total < b) middle.push(pts[i + 1]);
  });
  return [at(a), ...middle, at(b)].map((q) => `${q.x},${q.y}`).join(" ");
};

/** Two halves of a box or an ellipse, each starting from an opposite side. */
const outlineHalves = (c: { x: number; y: number; w: number; h: number; shape?: "rect" | "ellipse" }): Pt[][] => {
  const { x, y, w, h } = c;
  if (c.shape === "ellipse") {
    const arc = (from: number) =>
      Array.from({ length: 49 }, (_, i) => {
        const a = from + (i / 48) * Math.PI;
        return { x: x + w / 2 + (w / 2) * Math.cos(a), y: y + h / 2 + (h / 2) * Math.sin(a) };
      });
    return [arc(Math.PI * 1.25), arc(Math.PI * 0.25)];
  }
  return [
    [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }],
    [{ x: x + w, y: y + h }, { x, y: y + h }, { x, y }],
  ];
};

/**
 * A callout that draws itself on: a marker at the spot, a line from there to the box, and the
 * box's outline (a square or a circle) from two opposite sides at once, or a label fading in
 * at the end of the line. It all draws off the same way when it goes.
 */
const DrawnCallout: React.FC<{ c: Callout; t: number; hex: string; u: number; aspect: number }> = ({ c, t, hex, u, aspect }) => {
  const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
  const k = Math.min(1, c.length / 2); // a short callout draws faster
  const end = c.start + c.length;
  const inn = (a: number, b: number) => interpolate(t, [c.start + a * k, c.start + b * k], [0, 1], { ...clamp, easing: EASE_IN_OUT });
  const out = (a: number, b: number) => interpolate(t, [end - b * k, end - a * k], [0, 1], { ...clamp, easing: EASE_IN_OUT });
  const isLabel = c.kind === "label";
  const ink = isLabel ? labelInk(c, hex) : c.colour ?? (c.white ? "#FFFFFF" : hex);
  const weight = c.lineW ?? 1;
  const p = c.pointer;
  const leader = p ? leaderPoints(c, p, aspect) : null;
  // From the spot towards the box, on and off.
  const toBox = leader ? [...leader].reverse() : null;
  const stroke = { fill: "none", stroke: ink, vectorEffect: "non-scaling-stroke" as const, strokeLinejoin: "miter" as const };
  const markerOn = inn(0, 0.15) * (1 - out(0, 0.15));
  const marker = 22 * u * Math.sqrt(weight);
  const lineEnd = c.lineEnd ?? "dot";
  // Inside a box or circle: a fill that grows from the centre, and the words.
  const round = c.shape === "ellipse" ? "50%" : 0;
  const grown = c.fill ? inn(0.3, 0.85) * (1 - out(0, 0.5)) : 0;
  const wordsOn = inn(0.6, 0.95) * (1 - out(0.05, 0.3));
  const said = !!c.text?.trim();
  const angle = leader ? (Math.atan2(p!.y - leader[leader.length - 2].y, (p!.x - leader[leader.length - 2].x) * aspect) * 180) / Math.PI : 0;
  return (
    <>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", filter: `drop-shadow(0 ${2 * u}px ${6 * u}px rgba(0,0,0,0.35))` }}>
        {toBox && inn(0, 0.5) > out(0.05, 0.55) && <polyline points={stretch(toBox, out(0.05, 0.55), inn(0, 0.5), aspect)} strokeWidth={3.5 * u * weight} {...stroke} />}
        {/* Nothing at all before it starts and once it's gone: a square end on no length is still a dot. */}
        {!isLabel && inn(0.1, 0.7) > out(0.1, 0.7) && outlineHalves(c).map((half, i) => <polyline key={i} points={stretch(half, out(0.1, 0.7), inn(0.1, 0.7), aspect)} strokeWidth={6 * u * weight} strokeLinecap="square" {...stroke} />)}
      </svg>
      {p && lineEnd === "diamond" && (
        <div style={{ position: "absolute", left: pct(p.x), top: pct(p.y), width: marker, height: marker, marginLeft: -marker / 2, marginTop: -marker / 2, rotate: "45deg", border: `${2.5 * u * weight}px solid ${ink}`, boxSizing: "border-box", opacity: markerOn, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ width: "34%", height: "34%", background: ink }} />
        </div>
      )}
      {p && lineEnd === "dot" && (
        <div style={{ position: "absolute", left: pct(p.x), top: pct(p.y), width: 18 * u, height: 18 * u, marginLeft: -9 * u, marginTop: -9 * u, borderRadius: "50%", background: ink, opacity: markerOn, boxShadow: `0 0 0 ${4 * u}px rgba(255,255,255,0.6)` }} />
      )}
      {p && lineEnd === "arrow" && (
        <svg viewBox="0 0 10 10" style={{ position: "absolute", left: pct(p.x), top: pct(p.y), width: 26 * u, height: 26 * u, marginLeft: -26 * u, marginTop: -13 * u, transformOrigin: "100% 50%", rotate: `${angle}deg`, overflow: "visible", opacity: markerOn }}>
          <polygon points="0,0 10,5 0,10" fill={ink} />
        </svg>
      )}
      {!isLabel && (c.fill || said) && (
        <div style={{ position: "absolute", left: pct(c.x), top: pct(c.y), width: pct(c.w), height: pct(c.h) }}>
          {c.fill && grown > 0 && <div style={{ position: "absolute", inset: 10 * u, background: ink, borderRadius: round, scale: `${grown}` }} />}
          {said && (
            <div
              data-words=""
              style={{
                position: "absolute",
                // A circle's corners have nothing in them.
                inset: c.shape === "ellipse" ? "15%" : 22 * u,
                display: "flex",
                alignItems: "center",
                justifyContent: alignAcross(c.textAlign ?? "center"),
                textAlign: c.textAlign ?? "center",
                whiteSpace: "pre-wrap",
                fontFamily: FONT_SANS,
                fontWeight: 600,
                fontSize: (c.textSize ?? LABEL_TEXT_SIZE) * u,
                lineHeight: 1.2,
                color: c.textColour ?? (c.fill ? textOn(ink, hex) : "#FFFFFF"),
                opacity: wordsOn,
                textShadow: c.fill ? undefined : `0 ${2 * u}px ${8 * u}px rgba(0,0,0,0.6)`,
              }}
            >
              {c.text}
            </div>
          )}
        </div>
      )}
      {isLabel && (() => {
        const size = c.textSize ?? LABEL_TEXT_SIZE;
        const rk = size / LABEL_TEXT_SIZE;
        const look = c.look ?? "solid";
        const col = labelColour(c, hex);
        const edge = 3 * rk * u;
        const radius = look === "pill" ? 999 * u : look === "glass" ? 10 * rk * u : c.rounded && (look === "solid" || look === "outline") ? 12 * rk * u : 0;
        const d0 = p ? 0.25 : 0;
        const baseStyle = labelStyle(c, hex, u, `0 ${6 * u}px ${20 * u}px rgba(0,0,0,0.35)`);
        if (look === "accent") {
          const barW = 9 * rk * u;
          const barDraw = inn(d0, d0 + 0.3) * (1 - out(0.25, 0.55));
          const wipe = inn(d0 + 0.2, d0 + 0.6) * (1 - out(0.05, 0.35));
          const textOn2 = inn(d0 + 0.38, d0 + 0.72) * (1 - out(0.02, 0.25));
          return (
            <div
              data-label=""
              style={{
                position: "absolute",
                left: pct(c.x),
                top: pct(c.y),
                width: pct(c.w),
                height: "auto",
                minHeight: pct(c.h),
                ...baseStyle,
                clipPath: `inset(${(1 - barDraw) * 50}% ${(1 - wipe) * 100}% ${(1 - barDraw) * 50}% 0)`,
              }}
            >
              {wipe < 1 && (
                <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: barW, background: col, transform: `scaleY(${barDraw})`, transformOrigin: "top center" }} />
              )}
              <span style={{ position: "relative", opacity: textOn2 }}>{c.text || "Label"}</span>
            </div>
          );
        }
        // Solid, Outline, Glass, Pill: trace the perimeter stroke first, then fill & text come in.
        const strokeIn = inn(d0, d0 + 0.52);
        const strokeOut = out(0.12, 0.62);
        const strokeVis = strokeIn > strokeOut;
        const fillOn = inn(d0 + 0.28, d0 + 0.62) * (1 - out(0.05, 0.35));
        const textOn2 = inn(d0 + 0.38, d0 + 0.72) * (1 - out(0.02, 0.25));
        const strokeCol = look === "glass" ? "#FFFFFF" : col;
        return (
          <div
            data-label=""
            style={{
              position: "absolute",
              left: pct(c.x),
              top: pct(c.y),
              width: pct(c.w),
              height: "auto",
              minHeight: pct(c.h),
              ...baseStyle,
              background: "transparent",
              boxShadow: "none",
            }}
          >
            {/* Background fill + shadow fades in once the perimeter starts closing */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: baseStyle.background,
                borderRadius: baseStyle.borderRadius,
                boxShadow: look === "outline" ? `0 ${6 * u}px ${20 * u}px rgba(0,0,0,0.35)` : baseStyle.boxShadow,
                opacity: fillOn,
              }}
            />
            {/* Perimeter draw-on stroke */}
            {strokeVis && (
              <svg
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  overflow: "visible",
                  pointerEvents: "none",
                  opacity: look === "glass" && !c.outline ? 1 - fillOn * 0.75 : 1,
                }}
              >
                <rect
                  x={0}
                  y={0}
                  width="100%"
                  height="100%"
                  rx={radius}
                  ry={radius}
                  pathLength={1}
                  fill="none"
                  stroke={strokeCol}
                  strokeWidth={edge * 1.15}
                  strokeDasharray={`${Math.max(0, strokeIn - strokeOut)} 2`}
                  strokeDashoffset={-strokeOut}
                />
              </svg>
            )}
            <span style={{ position: "relative", opacity: textOn2 }}>{c.text || "Label"}</span>
          </div>
        );
      })()}
    </>
  );
};

/** The visible callouts (everything but zoom, which moves the layer itself). */
// `aspect`: the slide's width over its height as shown, to point arrowheads the right way.
export const CalloutLayer: React.FC<{ callouts: Callout[]; t: number; hex: string; u: number; aspect?: number }> = ({ callouts, t, hex, u, aspect = 16 / 9 }) => (
  <>
    {/* Reveal covers sit under the other callouts, so a label can point into a hidden area. */}
    {callouts.filter((c) => c.kind === "reveal").map((c) => <RevealCover key={c.id} c={c} t={t} />)}
    {callouts.map((c) => {
      if (c.kind === "zoom" || c.kind === "reveal" || t < c.start || t > c.start + c.length) return null;
      const box = { position: "absolute", left: pct(c.x), top: pct(c.y), width: pct(c.w), height: pct(c.h) } as const;
      const colour = c.colour ?? (c.white ? "#FFFFFF" : hex);

      // The drawn look, or a highlight box with words/fill/pointer.
      if (c.kind === "box" || c.kind === "label") {
        const drawn = c.enter === "draw" || (c.kind === "box" && (!!c.pointer || !!c.fill || !!c.text?.trim()));
        if (drawn) return <DrawnCallout key={c.id} c={c} t={t} hex={hex} u={u} aspect={aspect} />;
      }

      if (c.kind === "spotlight") {
        const { on } = life(t, c, 0.5);
        return (
          <div key={c.id} style={{ ...box, borderRadius: c.shape === "ellipse" ? "50%" : 10 * u, boxShadow: `0 0 0 9999px rgba(0,0,0,${0.62 * on})` }} />
        );
      }

      if (c.kind === "box") {
        const { inP, outP } = life(t, c, 0.6);
        return (
          <svg key={c.id} style={{ ...box, overflow: "visible", opacity: 1 - outP }}>
            {/* Drawn round from its start, like the rectangle. */}
            {React.createElement(c.shape === "ellipse" ? "ellipse" : "rect", {
              ...(c.shape === "ellipse" ? { cx: "50%", cy: "50%", rx: "50%", ry: "50%" } : { x: 0, y: 0, width: "100%", height: "100%", rx: 10 * u }),
              pathLength: 1,
              fill: "none",
              stroke: colour,
              strokeWidth: 7 * u,
              strokeDasharray: 1,
              strokeDashoffset: 1 - inP,
              style: { filter: `drop-shadow(0 ${2 * u}px ${6 * u}px rgba(0,0,0,0.35))` },
            })}
          </svg>
        );
      }

      // Label: a caption box, with an optional line to a point.
      const { inP, outP } = life(t, c, 0.45);
      const ink = labelInk(c, hex);
      const look = c.look ?? "solid";
      const size = c.textSize ?? LABEL_TEXT_SIZE;
      const rk = size / LABEL_TEXT_SIZE;
      const opening = c.enter === "line";
      const ease = (a: number, b: number) =>
        interpolate(t, [c.start + a, c.start + b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_OUT });
      // Opening: a line grows to the box's height, the box opens out from it, then the text comes in.
      const grow = opening ? ease(0, 0.25) : 1;
      const open = opening ? ease(0.25, 0.7) : 1;
      const textIn = opening ? ease(0.55, 0.85) : 1;
      const weight = c.lineW ?? 1;
      const lineW = (look === "accent" ? 9 * rk : 5) * u;
      const leaderW = 4.5 * u * weight;
      const p = c.pointer;
      let line = null;
      if (p) {
        const leader = leaderPoints(c, p, aspect);
        // The line to the point draws once the box is there.
        const draw = opening ? ease(0.75, 1.2) : ease(0.25, 0.7);
        const lineEnd = c.lineEnd ?? "dot";
        // The arrowhead points along the last segment of the line as it looks on screen.
        const prev = leader[leader.length - 2];
        const angle = (Math.atan2(p.y - prev.y, (p.x - prev.x) * aspect) * 180) / Math.PI;
        const head = 26 * u;
        const marker = 22 * u * Math.sqrt(weight);
        line = (
          <>
            {draw > 0 && (
              <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", opacity: 1 - outP }} viewBox="0 0 1 1" preserveAspectRatio="none">
                <polyline points={stretch(leader, 0, draw, aspect)} fill="none" stroke={ink} strokeWidth={leaderW} strokeLinejoin="miter" vectorEffect="non-scaling-stroke" />
              </svg>
            )}
            {lineEnd === "dot" && (
              <div
                style={{
                  position: "absolute",
                  left: pct(p.x),
                  top: pct(p.y),
                  width: 18 * u,
                  height: 18 * u,
                  marginLeft: -9 * u,
                  marginTop: -9 * u,
                  borderRadius: "50%",
                  background: ink,
                  opacity: draw * (1 - outP),
                  boxShadow: `0 0 0 ${4 * u}px rgba(255,255,255,0.6)`,
                }}
              />
            )}
            {lineEnd === "diamond" && (
              <div
                style={{
                  position: "absolute",
                  left: pct(p.x),
                  top: pct(p.y),
                  width: marker,
                  height: marker,
                  marginLeft: -marker / 2,
                  marginTop: -marker / 2,
                  rotate: "45deg",
                  border: `${2.5 * u * weight}px solid ${ink}`,
                  boxSizing: "border-box",
                  opacity: draw * (1 - outP),
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div style={{ width: "34%", height: "34%", background: ink }} />
              </div>
            )}
            {lineEnd === "arrow" && (
              // Its tip on the point, turned to the line's direction.
              <svg
                viewBox="0 0 10 10"
                style={{
                  position: "absolute",
                  left: pct(p.x),
                  top: pct(p.y),
                  width: head,
                  height: head,
                  marginLeft: -head,
                  marginTop: -head / 2,
                  transformOrigin: "100% 50%",
                  rotate: `${angle}deg`,
                  overflow: "visible",
                  opacity: (draw > 0.9 ? 1 : 0) * (1 - outP),
                }}
              >
                <polygon points="0,0 10,5 0,10" fill={ink} />
              </svg>
            )}
          </>
        );
      }
      // Opening: for accent bar, opens from its left bar; for other looks, opens symmetrically from a centre line.
      const radiusPx = look === "pill" ? 999 * u : look === "glass" ? 10 * rk * u : c.rounded && (look === "solid" || look === "outline") ? 12 * rk * u : 0;
      const roundClip = radiusPx > 0 ? ` round ${radiusPx}px` : "";
      const sideInset = `calc(${(1 - open) * 50}% - ${(lineW / 2) * (1 - open)}px)`;
      const clip = opening && open < 1
        ? look === "accent"
          ? `inset(${(1 - grow) * 50}% calc(${(1 - open) * 100}% - ${lineW * (1 - open)}px) ${(1 - grow) * 50}% 0)`
          : `inset(${(1 - grow) * 50}% ${sideInset} ${(1 - grow) * 50}% ${sideInset}${roundClip})`
        : undefined;
      return (
        <React.Fragment key={c.id}>
          {line}
          <div
            data-label=""
            style={{
              ...box,
              height: "auto",
              minHeight: pct(c.h),
              ...labelStyle(c, hex, u, `0 ${6 * u}px ${20 * u}px rgba(0,0,0,0.35)`),
              opacity: opening ? 1 - outP : inP * (1 - outP),
              translate: opening ? undefined : `0 ${(1 - inP) * 14 * u}px`,
              clipPath: clip,
              position: "absolute",
            }}
          >
            {opening && open < 1 && look !== "accent" && (
              <div style={{ position: "absolute", top: 0, bottom: 0, left: `calc(50% - ${lineW / 2}px)`, width: lineW, background: ink, opacity: 1 - open }} />
            )}
            <span style={{ opacity: textIn, position: "relative" }}>{c.text || "Label"}</span>
          </div>
        </React.Fragment>
      );
    })}
  </>
);
