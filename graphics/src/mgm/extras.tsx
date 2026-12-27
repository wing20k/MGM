// Extras (14 Nov 2026): shapes, lines, arrows and words added on top of any graphic, each with its own
// place on the frame, its own times (`itemTimes` `extra:<id>`) and its own way in and out (the Slide
// Rebuilder's moves, or drawing itself on). They sit on the frame: moving the graphic (Place it) leaves
// them. In front, they're drawn over the graphic; behind, they're the first thing over the footage or
// the brand background, under everything else. The same wrapper draws them in the preview and the export.
import React from "react";
import { AbsoluteFill, Img, interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, itemUntil, short, useBeats } from "./beats";
import { isOverlay } from "./graphicTypes.mjs";
import { DEFAULT_ITEM_MOVES, type ItemMoves, itemMoveStyle } from "./itemMoves";
import { shapePath } from "./shapes";
import { alignAcross, type Callout, CalloutLayer, type LabelLook, labelColour, type LineEnd, type RevealStyle, type TextAlign } from "./callouts";
import { accentOf, type Animation, BehindContext, colourById, cropView, EASE_IN_OUT, FONT_SANS, fontSans, hasOut, ramp, wrapText } from "./shared";
import { MapSlot } from "./map";
import { BrandLogoPicture } from "./brandLogoPicture";
import { isBrandLogoSrc } from "./logos";
import { isMapSrc, mapHasShadow } from "./mapSrc";
import { joinFilters, type PictureLook, shapeShadow, TintFilters, tintFilter, tintHex } from "./pictureLook";

// Label, spotlight, zoom and reveal were callouts until 15 Nov 2026; they're drawn by the callouts' own code (callouts.tsx).
export type ExtraKind = "box" | "rounded" | "circle" | "line" | "arrow" | "words" | "scribble" | "highlight" | "label" | "spotlight" | "zoom" | "reveal" | "picture";
export type Extra = {
  id: string;
  kind: ExtraKind;
  // The box it fills, as fractions of the frame. A line or arrow runs from (x, y) to (x + w, y + h).
  x: number;
  y: number;
  w: number;
  h: number;
  colour?: string; // white if unset
  fill?: "solid" | "outline"; // shapes: solid if unset
  alpha?: number; // how solid, 0 to 1 (1 if unset)
  text?: string; // words: they fill the box, as big as fits (15 Nov 2026); a label's words; a box's or circle's words inside
  textSize?: number; // a label's, or the words inside a box or circle: px at 1080 (LABEL_TEXT_SIZE if unset). Not words: they fill their box
  edge?: string | null; // an outline round it, in this colour (none if unset), 15 Nov 2026
  edgeW?: number; // the outline's width, px at 1080 (3 if unset)
  behind?: boolean;
  moves?: ItemMoves; // how it comes in and goes (a fade if unset)
  draw?: boolean; // lines, arrows, outlines and hand-drawn ones: draws itself on instead of coming in by a move
  drawSeconds?: number; // how long drawing itself on takes (drawSecondsOf if unset)
  // On a slide (full-screen slide, carousel), 15 Nov 2026: pinned to that slide's picture. Its place is then fractions of
  // the whole picture (as callouts are), following the crop and zoom, and its times are seconds after the slide comes in.
  slide?: number;
  at?: number; // pinned: when it comes in (0.5 if unset)
  until?: number | null; // pinned: when it goes (with its slide if unset)
  rot?: number; // degrees, turned about its middle (not lines: their ends say which way they run)
  // Hand-drawn (a circle round something, or a highlighter across words), 14 Nov 2026:
  thickness?: number; // the circle's line, px at 1080 (pencil 6, marker 12 if unset)
  rough?: number; // how uneven, 0 to 1 (0.5 if unset)
  pen?: "clean" | "pencil" | "marker"; // pencil if unset. Clean (27 Nov 2026): one smooth stroke, as Custom's Drawn on the shot
  loops?: 1 | 2; // the circle: once round, or twice
  // The clean circle can have an arrow (27 Nov 2026): from its `pointer` (the tail) curving to its edge, drawn on after it,
  // with its `text` at the tail if it has words (`textSize` px at 1080, CLEAN_TEXT_SIZE if unset).
  noShade?: boolean; // the clean circle and a drawn line or arrow: without the faint dark edge that keeps them reading on a bright shot
  curve?: number; // a drawn line or arrow, and the clean circle's arrow: how far it bows, -1 to 1, the sign its side (CURVE if unset)
  lineStyle?: "drawn"; // a line or arrow: Drawn, a curving stroke with an open head, as the clean circle's arrow (straight if unset)
  // As callouts were (15 Nov 2026; see Callout for each). A box or circle with words inside or a line to a spot draws on as a
  // callout's highlight did; a label has its look, and a line to a spot if it likes.
  pointer?: { x: number; y: number }; // where its line goes, in the same terms as its place
  lineEnd?: LineEnd;
  bend?: boolean;
  lineW?: number; // the line (and a box's outline drawn as a callout), relative to normal
  look?: LabelLook;
  rounded?: boolean;
  outline?: boolean; // label: a thin edge round its box
  enter?: "rise" | "line" | "draw"; // label
  textColour?: string; // words inside a box or circle
  textAlign?: TextAlign; // words, a label's, or a box's or circle's: left, centre or right (2 Dec 2026). Unset: words and boxes centre, labels left
  shape?: "rect" | "ellipse"; // spotlight
  reveal?: RevealStyle; // reveal: how it uncovers, taking drawSeconds
  cover?: string; // reveal: the colour over the area until then (matched to the slide unless set by hand)
  says?: string[]; // reveal: the slide's lines it covers, to time it by when they're said (27 Dec 2026)
  coverManual?: boolean;
  // A picture (16 Nov 2026): an upload or a map (`map:{...}`), filling its box, which keeps its shape. Its look is
  // measured in the app for this picture (`of`): see-through, one colour, a shadow round its shape.
  src?: string;
  crop?: { t: number; r: number; b: number; l: number } | null; // fractions off each edge (not maps: they have their own trim)
  pictureLook?: PictureLook | null;
  noShadow?: boolean; // a photo or a map on a card: its shadow off (on if unset)
};

export const EXTRA_NAMES: Record<ExtraKind, string> = {
  box: "Box", rounded: "Rounded box", circle: "Circle", line: "Line", arrow: "Arrow", words: "Words", scribble: "Hand-drawn circle", highlight: "Hand-drawn highlight",
  label: "Label", spotlight: "Spotlight", zoom: "Zoom", reveal: "Reveal", picture: "Picture",
};
export const isLine = (e: Pick<Extra, "kind">) => e.kind === "line" || e.kind === "arrow";
export const isHand = (e: Pick<Extra, "kind">) => e.kind === "scribble" || e.kind === "highlight";
/** Only on a slide's picture: a zoom moves the picture, and a reveal's cover is matched to it. */
export const onlyPinned = (e: Pick<Extra, "kind">) => e.kind === "zoom" || e.kind === "reveal";
/** Drawn by the callouts' code: a label, spotlight, zoom or reveal, and a box or circle with words inside or a line to a spot. */
export const asCalloutDrawn = (e: Pick<Extra, "kind" | "pointer" | "text">) =>
  e.kind === "label" || e.kind === "spotlight" || e.kind === "zoom" || e.kind === "reveal" || ((e.kind === "box" || e.kind === "circle") && (!!e.pointer || !!e.text?.trim()));
/**
 * A box for a picture of shape `aspect` (width over height), about `about` (its middle), in fractions of an area of shape
 * `area` (the frame, or a slide's picture when it's pinned to one): a third of its height, at most 60% wide.
 */
export const pictureBox = (aspect: number, about = { x: 0.5, y: 0.5 }, height = 1 / 3, area = 16 / 9) => {
  let h = height;
  let w = (h * aspect) / area;
  if (w > 0.6) (h *= 0.6 / w), (w = 0.6);
  const r = (v: number) => Math.round(v * 10000) / 10000;
  return { x: r(Math.min(1 - w, Math.max(0, about.x - w / 2))), y: r(Math.min(1 - h, Math.max(0, about.y - h / 2))), w: r(w), h: r(h) };
};

/** What it's called in lists and on the timeline. */
export const extraName = (e: Extra) => {
  const said = e.text?.trim().split("\n")[0];
  if (e.kind === "label") return said || "Label";
  if (e.kind === "picture") return isMapSrc(e.src) ? "Map" : isBrandLogoSrc(e.src) ? "Logo" : "Picture";
  return `${EXTRA_NAMES[e.kind]}${said && (e.kind === "words" || asCalloutDrawn(e) || (e.kind === "scribble" && !!e.pointer)) ? `: ${said}` : ""}`;
};

/** Words filling a `w` × `h` box: the largest size at which their lines (wrapped) fit it, and those lines. */
export const fitWords = (text: string, w: number, h: number) => {
  const paras = (text || " ").split("\n");
  const linesAt = (size: number) => paras.flatMap((p) => (p.trim() ? wrapText(p, w * 0.94, size) : [""]));
  let lo = 4;
  let hi = Math.max(lo, Math.min(h / 1.15, 600));
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (linesAt(mid).length * mid * 1.15 <= h) lo = mid;
    else hi = mid;
  }
  return { size: lo, lines: linesAt(lo) };
};

/** A seeded random run, so each hand-drawn one keeps its own wobble, the same in the preview and the export. */
const seeded = (id: string) => {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const pathOf = (pts: [number, number][]) => `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L")}`;

type Pt = [number, number];

/**
 * A circle drawn by hand round a `w` × `h` box, as points: a tilted, uneven loop, once round or twice (the second
 * wandering off the first), coming in on a tail from outside and flicking off past where it began, so the two ends
 * cross and stick out, as a marker does on paper. Rougher is looser, more tilted, with longer tails.
 */
export const handCirclePoints = (id: string, w: number, h: number, rough = 0.5, loops: 1 | 2 = 1): Pt[] => {
  const rnd = seeded(id);
  const tilt = (rnd() - 0.5) * 0.5 * rough;
  // It starts and ends near the top, as most people circle from there.
  const a0 = -Math.PI / 2 - 0.6 - rnd() * 0.9;
  const [p1, p2, p3, p4] = [rnd(), rnd(), rnd(), rnd()].map((v) => v * Math.PI * 2);
  const [sx, sy] = [rnd() - 0.5, rnd() - 0.5].map((v) => v * 0.08 * (0.4 + rough));
  const turns = loops + 0.12 + 0.14 * rough; // past where it began, so the ends cross
  const n = Math.round(120 * turns);
  const loop: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = a0 + t * turns * Math.PI * 2;
    const round = Math.min(1, (t * turns) / Math.max(1, loops));
    const wob = 1 + rough * (0.08 * Math.sin(2 * a + p1) + 0.05 * Math.sin(3 * a + p2) + 0.02 * Math.sin(7 * a + p3) + (loops > 1 ? 0.04 * Math.sin(1.5 * a + p4) : 0));
    const drift = 1 - rough * 0.06 * (t - 0.5) - (loops > 1 ? 0.07 * (0.5 + rough) * round : 0);
    const x = Math.cos(a) * (w / 2) * wob * drift + (loops > 1 ? sx * w * round : 0);
    const y = Math.sin(a) * (h / 2) * wob * drift + (loops > 1 ? sy * h * round : 0);
    loop.push([w / 2 + x * Math.cos(tilt) - y * Math.sin(tilt), h / 2 + x * Math.sin(tilt) + y * Math.cos(tilt)]);
  }
  // The tails: in along the loop's own direction from outside it, and out past the start, drifting outward.
  const tail = (from: Pt, dir: Pt, len: number, out: number): Pt[] => {
    const d = Math.hypot(dir[0], dir[1]) || 1;
    const [ux, uy] = [dir[0] / d, dir[1] / d];
    const k = 14;
    return Array.from({ length: k }, (_, i) => {
      const t = (i + 1) / k;
      return [from[0] + ux * len * t - uy * out * t * t, from[1] + uy * len * t + ux * out * t * t] as Pt;
    });
  };
  const inLen = w * (0.04 + 0.14 * rough);
  const outLen = w * (0.12 + 0.28 * rough);
  const first = loop[0];
  const last = loop[loop.length - 1];
  const lead = tail(first, [first[0] - loop[3][0], first[1] - loop[3][1]], inLen, -h * 0.03 * rough).reverse();
  const flick = tail(last, [last[0] - loop[loop.length - 4][0], last[1] - loop[loop.length - 4][1]], outLen, -h * 0.06 * rough);
  return [...lead, ...loop, ...flick];
};
export const handCirclePath = (id: string, w: number, h: number, rough = 0.5, loops: 1 | 2 = 1) => pathOf(handCirclePoints(id, w, h, rough, loops));

/**
 * The stroke as strands side by side, as a dry marker or crayon leaves it: each offset across the stroke (closing
 * to a point at both ends, so it tapers), a little shorter or longer and lighter or darker than the next.
 */
export const strandsOf = (id: string, pts: Pt[], width: number, count: number) => {
  const rnd = seeded(`${id}:strands`);
  const normals = pts.map((_, i) => {
    const [ax, ay] = pts[Math.max(0, i - 1)];
    const [bx, by] = pts[Math.min(pts.length - 1, i + 1)];
    const d = Math.hypot(bx - ax, by - ay) || 1;
    return [-(by - ay) / d, (bx - ax) / d] as Pt;
  });
  return Array.from({ length: count }, (_, k) => {
    // Spread unevenly across the stroke, so the gaps between them vary.
    const off = (count === 1 ? 0 : Math.min(1, Math.max(0, k / (count - 1) + (rnd() - 0.5) * 0.6 / count)) - 0.5) * width * (0.85 + rnd() * 0.3);
    const wave = rnd() * Math.PI * 2;
    const d = pathOf(
      pts.map(([x, y], i) => {
        const t = i / (pts.length - 1);
        // Thinnest at the ends; a little fuller round the bottom of the loop than the top.
        const taper = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.6);
        const o = off * taper * (1 + 0.15 * Math.sin(t * 9 + wave));
        return [x + normals[i][0] * o, y + normals[i][1] * o];
      }),
    );
    const edge = Math.abs(k / Math.max(1, count - 1) - 0.5) * 2; // 0 in the middle, 1 at the edges
    return { d, from: rnd() * 0.05 * (0.3 + edge), to: 1 - rnd() * 0.08 * (0.3 + edge), opacity: 0.55 + 0.45 * (1 - edge * 0.6) * (0.7 + 0.3 * rnd()), w: (width / count) * (1.45 - edge * 0.55) * (0.75 + 0.5 * rnd()) };
  });
};

/** A highlighter stroke along the middle of a `w` × `h` box, left to right, a little wavy. */
export const handHighlightPath = (id: string, w: number, h: number, rough = 0.5) => {
  const rnd = seeded(id);
  const [p1, p2] = [rnd(), rnd()].map((v) => v * Math.PI * 2);
  const slope = (rnd() - 0.5) * 0.08 * rough;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const y = h / 2 + h * rough * (0.05 * Math.sin(t * 7 + p1) + 0.03 * Math.sin(t * 17 + p2)) + (t - 0.5) * w * slope;
    pts.push([w * (0.02 + 0.96 * t), y]);
  }
  return pathOf(pts);
};
const FADE: ItemMoves = { in: "fade-in", out: "fade-out" };
/** How long it takes to draw itself on: its own, else 1.2s for a hand-drawn circle (more twice round), 0.8s for a highlight, 0.6s for the rest. */
export const drawSecondsOf = (e: Pick<Extra, "kind" | "drawSeconds" | "loops">) =>
  e.drawSeconds ?? (e.kind === "scribble" ? 1.2 * (e.loops === 2 ? 1.5 : 1) : e.kind === "highlight" ? 0.8 : e.kind === "reveal" ? 1 : 0.6);

/**
 * It as a callout, for the callouts' code to draw, from `at` until `until` (null: until its slide or the graphic ends).
 * A reveal uncovers over its draw-on time and stays.
 */
export const asCallout = (e: Extra, at: number, until: number | null): Callout => {
  const kind = e.kind === "label" || e.kind === "spotlight" || e.kind === "zoom" || e.kind === "reveal" ? e.kind : "box";
  const reveal = kind === "reveal";
  return {
    id: e.id,
    slide: e.slide ?? 0,
    kind,
    x: e.x,
    y: e.y,
    w: e.w,
    h: e.h,
    start: at,
    length: reveal ? drawSecondsOf(e) : Math.max(0.1, (until ?? at + 3600) - at),
    untilEnd: !reveal && until === null ? true : undefined,
    text: e.text,
    textSize: e.textSize,
    textColour: e.textColour,
    textAlign: e.textAlign,
    pointer: e.pointer,
    fill: kind === "box" ? e.fill !== "outline" : undefined,
    shape: e.kind === "circle" ? "ellipse" : kind === "spotlight" ? e.shape : undefined,
    // A box is white unless coloured, as the other extras are; a label is the brand colour.
    colour: kind === "box" ? (e.colour ?? "#FFFFFF") : e.colour,
    outline: e.outline,
    look: e.look,
    rounded: e.rounded,
    lineEnd: e.lineEnd,
    enter: kind === "box" ? "draw" : e.enter,
    bend: e.bend,
    lineW: e.lineW,
    cover: e.cover,
    coverManual: e.coverManual,
    reveal: e.reveal,
  };
};

/** The callouts' drawing of the pinned ones that need it, with their times on the slide's clock. */
export const pinnedCallouts = (list: Extra[]): Callout[] => list.filter(asCalloutDrawn).map((e) => asCallout(e, e.at ?? 0.5, e.until ?? null));

/**
 * Old callouts as extras (15 Nov 2026): on a full-screen slide or carousel, pinned to their slide; on the Callout graphic,
 * on the frame with their times in itemTimes. Each keeps its look: a plain highlight box draws round as an outline box
 * does; the rest are drawn by the callouts' code as before. Reveals go first, as their covers were under the rest.
 */
export const upgradeCallouts = (type: string, p: Record<string, any>): Record<string, any> => {
  const old: Callout[] = Array.isArray(p.callouts) ? p.callouts : [];
  if (!old.length || !(PINNABLE.has(type) || type === "callout")) return p;
  const hex = type === "callout" ? colourById(p.colour).hex : accentOf(p.colour ?? "");
  const pinned = type !== "callout";
  const times: Record<string, { at?: number; until?: number }> = { ...(p.itemTimes ?? {}) };
  const made = [...old.filter((c) => c.kind === "reveal"), ...old.filter((c) => c.kind !== "reveal")].map((c): Extra => {
    const base = { id: c.id, x: c.x, y: c.y, w: c.w, h: c.h };
    const line = { pointer: c.pointer, lineEnd: c.lineEnd, bend: c.bend, lineW: c.lineW };
    const own = c.colour ?? (c.white ? "#FFFFFF" : undefined);
    let e: Extra;
    if (c.kind === "label") e = { ...base, kind: "label", text: c.text, textSize: c.textSize, ...line, look: c.look, rounded: c.rounded, outline: c.outline, colour: own, enter: c.enter };
    else if (c.kind === "spotlight") e = { ...base, kind: "spotlight", shape: c.shape };
    else if (c.kind === "zoom") e = { ...base, kind: "zoom" };
    else if (c.kind === "reveal") e = { ...base, kind: "reveal", reveal: c.reveal, cover: c.cover, coverManual: c.coverManual, drawSeconds: c.length };
    else {
      const kind = c.shape === "ellipse" ? "circle" : "box";
      const colour = labelColour(c, hex);
      const fill = c.fill ? "solid" : "outline";
      e = c.pointer || c.text?.trim()
        ? { ...base, kind, fill, colour, text: c.text, textSize: c.textSize, textColour: c.textColour, ...line }
        : { ...base, kind, fill, colour, draw: true, drawSeconds: 0.6, thickness: 7 };
    }
    const until = c.kind === "reveal" || c.untilEnd ? undefined : Math.round((c.start + c.length) * 100) / 100;
    if (pinned) return { ...e, slide: c.slide, at: c.start, until };
    times[`extra:${c.id}`] = { at: c.start, ...(until === undefined ? {} : { until }) };
    return e;
  });
  // Nothing unset is kept, so it saves as it would have been made.
  const clean = made.map((e) => Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined)) as Extra);
  return { ...p, callouts: [], extras: [...clean, ...(Array.isArray(p.extras) ? p.extras : [])], ...(pinned ? {} : { itemTimes: times }) };
};
const W = 1920;
const H = 1080;

// The clean circle and drawn arrows (27 Nov 2026), as Custom's Drawn on the shot example draws them.
export const CURVE = 0.45;
export const CLEAN_TEXT_SIZE = 60;
/** A clean circle's thickness, px at 1080, if unset. */
export const CLEAN_THICKNESS = 9;

/**
 * A circle drawn in one smooth stroke round a `w` × `h` box, as points: a little tilted, a little more than once (or twice)
 * round, opening out slightly so its ends pass without closing. Rougher wobbles and tilts more; 0 is an even oval.
 */
export const cleanCirclePoints = (id: string, w: number, h: number, rough = 0.5, loops: 1 | 2 = 1): Pt[] => {
  const rnd = seeded(`${id}:clean`);
  const tilt = -(0.06 + rnd() * 0.12) * Math.min(1, rough * 2);
  const a0 = -Math.PI / 2 - 0.5 - rnd() * 0.6; // it starts up and to the left, as most people circle
  const [p1, p2] = [rnd(), rnd()].map((v) => v * Math.PI * 2);
  const turns = loops + 0.08;
  const grow = 0.03 + 0.06 * rough;
  const n = Math.round(120 * turns);
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = a0 + t * turns * Math.PI * 2;
    const r = 1 + rough * 2 * (0.012 * Math.sin(2 * a + p1) + 0.01 * Math.sin(3 * a + p2)) + grow * (t - 0.5);
    const x = Math.cos(a) * (w / 2) * r;
    const y = Math.sin(a) * (h / 2) * r;
    pts.push([w / 2 + x * Math.cos(tilt) - y * Math.sin(tilt), h / 2 + x * Math.sin(tilt) + y * Math.cos(tilt)]);
  }
  return pts;
};

/** A curve from `s` to `e`, bowed to one side by `curve` (-1 to 1) of 0.4 of its length, as points. */
export const curvePoints = (s: Pt, e: Pt, curve: number, n = 40): Pt[] => {
  const dx = e[0] - s[0];
  const dy = e[1] - s[1];
  const len = Math.hypot(dx, dy) || 1;
  const off = curve * 0.4 * len;
  const m: Pt = [(s[0] + e[0]) / 2 - (dy / len) * off, (s[1] + e[1]) / 2 + (dx / len) * off];
  return Array.from({ length: n + 1 }, (_, i) => {
    const k = i / n;
    return [(1 - k) * (1 - k) * s[0] + 2 * (1 - k) * k * m[0] + k * k * e[0], (1 - k) * (1 - k) * s[1] + 2 * (1 - k) * k * m[1] + k * k * e[1]] as Pt;
  });
};

/** An open head at the end of `pts`: two strokes `size` long back from its tip, as a pen draws one. */
export const openHead = (pts: Pt[], size: number): [Pt, Pt, Pt] => {
  const tip = pts[pts.length - 1];
  const back = pts[Math.max(0, pts.length - 4)];
  const a = Math.atan2(tip[1] - back[1], tip[0] - back[0]);
  return [[tip[0] - Math.cos(a - 0.5) * size, tip[1] - Math.sin(a - 0.5) * size], tip, [tip[0] - Math.cos(a + 0.5) * size, tip[1] - Math.sin(a + 0.5) * size]];
};

/**
 * Where a clean circle's arrow runs, in px: from its tail (or, with words there, from the edge of the words' box
 * `words`, w × h) to just off the circle's edge towards it. The circle is the box `b`, turned `rot` degrees about its
 * middle. Null if the tail is inside the circle.
 */
export const circleArrowEnds = (b: { x: number; y: number; w: number; h: number }, rot: number, tail: Pt, gap: number, words?: { w: number; h: number } | null): { s: Pt; e: Pt } | null => {
  const c: Pt = [b.x + b.w / 2, b.y + b.h / 2];
  const dx = tail[0] - c[0];
  const dy = tail[1] - c[1];
  const d = Math.hypot(dx, dy);
  if (!d) return null;
  // The circle's radius that way, worked out in its own (unturned) terms.
  const r0 = (-rot * Math.PI) / 180;
  const vx = (dx / d) * Math.cos(r0) - (dy / d) * Math.sin(r0);
  const vy = (dx / d) * Math.sin(r0) + (dy / d) * Math.cos(r0);
  const rx = Math.max(1, (b.w / 2) * 1.04);
  const ry = Math.max(1, (b.h / 2) * 1.04);
  const r = 1 / Math.sqrt((vx / rx) ** 2 + (vy / ry) ** 2);
  const e: Pt = [c[0] + (dx / d) * (r + gap), c[1] + (dy / d) * (r + gap)];
  let s: Pt = tail;
  if (words) {
    const ux = (e[0] - tail[0]) / (Math.hypot(e[0] - tail[0], e[1] - tail[1]) || 1);
    const uy = (e[1] - tail[1]) / (Math.hypot(e[0] - tail[0], e[1] - tail[1]) || 1);
    const out = Math.min((words.w / 2 + gap * 0.8) / Math.max(0.01, Math.abs(ux)), (words.h / 2 + gap * 0.8) / Math.max(0.01, Math.abs(uy)));
    s = [tail[0] + ux * out, tail[1] + uy * out];
  }
  // Too short to draw: the words or the tail are against the circle.
  if (Math.hypot(e[0] - s[0], e[1] - s[1]) < gap * 1.5 || d <= r + gap) return null;
  return { s, e };
};

const widths = new Map<string, number>();
let measurer: CanvasRenderingContext2D | null = null;
/** Words' width at `px`, as drawn (600 weight). */
const wordsWidth = (text: string, px: number) => {
  const family = fontSans();
  const loaded = typeof document === "undefined" || !document.fonts || document.fonts.status === "loaded";
  const key = `${family}|${px}|${text}`;
  const cached = loaded ? widths.get(key) : undefined;
  if (cached !== undefined) return cached;
  measurer ??= typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (measurer) measurer.font = `600 ${px}px ${family}`;
  const w = measurer ? measurer.measureText(text).width : text.length * px * 0.56;
  if (loaded) widths.set(key, w);
  return w;
};
/** 0 → 1 over `len` seconds from `start`, easing in and out, as a hand draws. */
const stroke01 = (t: number, start: number, len: number) => interpolate(t, [start, start + Math.max(0.01, len)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_IN_OUT });

/**
 * A stroke along `pts`, the first `k` of it, with a faint dark edge under it (unless `plain`), so it reads on a bright
 * shot. `head`: an open head at its end, `size` long, coming in over `kHead`.
 */
const Inked: React.FC<{ pts: Pt[]; k: number; width: number; colour: string; u: number; plain?: boolean; head?: { size: number; k: number } }> = ({ pts, k, width, colour, u, plain, head }) => {
  if (k <= 0) return null;
  const d = pathOf(pts);
  const dash = k < 1 ? { strokeDasharray: `${k} 2` } : {};
  const h = head && head.k > 0 ? pathOf(openHead(pts, head.size * head.k)) : null;
  const paths = (stroke: string, w: number) => (
    <>
      <path d={d} fill="none" stroke={stroke} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" pathLength={1} {...dash} />
      {h && <path d={h} fill="none" stroke={stroke} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />}
    </>
  );
  return (
    <>
      {!plain && paths("rgba(0,0,0,0.35)", width + 6 * u)}
      {paths(colour, width)}
    </>
  );
};

/** When it comes in and goes: its own times, else half a second in, and with the graphic's out animation. */
export const extraTimes = (e: Pick<Extra, "id">, itemTimes: Record<string, { at?: number | null; until?: number | null }> | null | undefined, seconds: number, animation?: Animation) => {
  const key = `extra:${e.id}`;
  const at = itemAt(itemTimes, key, 0.5);
  const until = itemUntil(itemTimes, key) ?? (hasOut(animation) ? seconds - 0.5 : null);
  return { key, at, until };
};

/** One extra, drawn on a 1920 × 1080 frame. */
// Drawn on an area `fw` × `fh` px at the comp's scale `u` (1 on the frame's own 1920 × 1080 layer), at `t` seconds on its clock.
// `call`: drawn by the callouts' code (asCalloutDrawn), as this callout, in brand colour `hex`.
// `assetBase` and `colour` (the graphic's) are for pictures: where uploads are, and what "ink" is for a see-through one.
const ExtraShape: React.FC<{ e: Extra; at: number; until: number | null; fw: number; fh: number; u: number; t: number; call?: Callout; hex?: string; assetBase?: string; colour?: string }> = ({ e, at, until, fw: W, fh: H, u, t, call, hex = "#FFFFFF", assetBase = "", colour: graphicColour = "" }) => {
  const { fps } = useVideoConfig();
  if (asCalloutDrawn(e)) {
    // A zoom moves the slide itself (zoomStyle), drawing nothing of its own.
    if (!call || e.kind === "zoom") return null;
    return (
      // data-extra: the app finds its drawing by it, to fit its box to its words.
      <div data-extra={e.id} style={{ position: "absolute", left: 0, top: 0, width: W, height: H, opacity: e.alpha ?? 1 }}>
        <CalloutLayer callouts={[call]} t={t} hex={hex} u={u} aspect={W / H} />
      </div>
    );
  }
  const frame = t * fps;
  const colour = e.colour ?? "#FFFFFF";
  const alpha = e.alpha ?? 1;
  const line = isLine(e);
  const hand = isHand(e);
  const outline = !line && !hand && e.kind !== "words" && e.fill === "outline";
  const draws = !!e.draw && (line || outline || hand);
  // A line's box is its two ends; the others', their own.
  const box = { x: Math.min(e.x, e.x + e.w) * W, y: Math.min(e.y, e.y + e.h) * H, w: Math.abs(e.w) * W, h: Math.abs(e.h) * H };
  const moves = { ...DEFAULT_ITEM_MOVES, ...(e.moves ?? FADE) };
  // Drawing on, it comes in by drawing and only goes by its move.
  const style = itemMoveStyle(draws ? { ...moves, in: "fade-in" } : moves, box, W, H, draws ? at - 1 : at, until, t, { x: 0, y: 0 });
  if (t < at) return null;
  const drawn = draws ? ramp(frame, fps, at, drawSecondsOf(e)) : 1;
  const rot = !line && e.rot ? e.rot : 0;
  const stroke = e.thickness && !hand ? e.thickness * u : Math.max(4 * u, Math.min(10 * u, Math.min(box.w || box.h, box.h || box.w) * 0.04));
  const lineW = (e.thickness ?? (e.lineStyle === "drawn" ? CLEAN_THICKNESS : 6)) * u;
  // An outline round whatever it draws: its shape grown by the outline's width, in that colour, under it.
  const edgeId = `edge-${e.id}`;
  const wrap: React.CSSProperties = { position: "absolute", left: 0, top: 0, width: W, height: H, ...style, opacity: (typeof style.opacity === "number" ? style.opacity : 1) * alpha, filter: e.edge ? `url(#${edgeId})` : undefined };
  const edged = (el: React.ReactElement) =>
    e.edge ? (
      <>
        <svg width={0} height={0} style={{ position: "absolute" }}>
          <defs>
            <filter id={edgeId} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
              <feMorphology in="SourceAlpha" operator="dilate" radius={(e.edgeW ?? 3) * u} result="grown" />
              <feFlood floodColor={e.edge} />
              <feComposite in2="grown" operator="in" result="edge" />
              <feMerge>
                <feMergeNode in="edge" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
        </svg>
        {el}
      </>
    ) : (
      el
    );

  if (line) {
    const x1 = e.x * W;
    const y1 = e.y * H;
    const x2 = (e.x + e.w) * W;
    const y2 = (e.y + e.h) * H;
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = (x2 - x1) / len;
    const uy = (y2 - y1) / len;
    if (e.lineStyle === "drawn") {
      // Drawn: a curve with an open head, drawn on in one go and its head after, as Custom's Drawn on the shot.
      const pts = curvePoints([x1, y1], [x2, y2], e.curve ?? CURVE);
      const k = draws ? stroke01(t, at, drawSecondsOf(e)) : 1;
      const kHead = draws ? ramp(frame, fps, at + drawSecondsOf(e) * 0.9, 0.2) : 1;
      return edged(
        <svg style={wrap} width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <Inked pts={pts} k={k} width={lineW} colour={colour} u={u} plain={e.noShade} head={e.kind === "arrow" ? { size: Math.min(len * 0.4, (20 + 1.6 * lineW / u) * u), k: kHead } : undefined} />
        </svg>,
      );
    }
    const head = e.kind === "arrow" ? Math.min(len * 0.4, 34 * u) : 0;
    // The line stops where the head starts, so its end doesn't poke through.
    const ex = x1 + (x2 - x1) * drawn - ux * head * (drawn >= 1 ? 1 : 0);
    const ey = y1 + (y2 - y1) * drawn - uy * head * (drawn >= 1 ? 1 : 0);
    const hx = x1 + (x2 - x1) * drawn;
    const hy = y1 + (y2 - y1) * drawn;
    return edged(
      <svg style={wrap} width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <line x1={x1} y1={y1} x2={ex} y2={ey} stroke={colour} strokeWidth={lineW} strokeLinecap="round" />
        {head > 0 && drawn > 0.6 && (
          <polygon
            points={`${hx},${hy} ${hx - ux * head - uy * head * 0.55},${hy - uy * head + ux * head * 0.55} ${hx - ux * head + uy * head * 0.55},${hy - uy * head - ux * head * 0.55}`}
            fill={colour}
            opacity={Math.min(1, (drawn - 0.6) / 0.4)}
          />
        )}
      </svg>
    );
  }
  if (e.kind === "picture" && isBrandLogoSrc(e.src)) {
    // The brand's logo: its box is the logo's drawn area; a shadow goes round its shape.
    return edged(
      <div style={wrap}>
        <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, lineHeight: 0, rotate: rot ? `${rot}deg` : undefined, ...(e.noShadow ? {} : { filter: `drop-shadow(0 ${6 * u}px ${18 * u}px rgba(0,0,0,0.45))` }) }}>
          <BrandLogoPicture src={e.src} colour={graphicColour} assetBase={assetBase} />
        </div>
      </div>,
    );
  }
  if (e.kind === "picture") {
    if (!e.src) return null;
    const look: PictureLook = e.pictureLook && (!e.pictureLook.of || e.pictureLook.of === e.src) ? e.pictureLook : {};
    const map = isMapSrc(e.src);
    // A photo has a shadow round its box, a see-through one round its shape (if it has one), a see-through map none.
    const shadow = map
      ? (mapHasShadow(e.src) && !e.noShadow ? { boxShadow: `0 ${12 * u}px ${40 * u}px rgba(0,0,0,0.45)` } : {})
      : look.cutout
        ? { filter: shapeShadow(look, u) }
        : e.noShadow
          ? {}
          : { boxShadow: `0 ${12 * u}px ${40 * u}px rgba(0,0,0,0.45)` };
    const tint = tintHex(look, graphicColour);
    return edged(
      <div style={wrap}>
        {tint && <TintFilters hexes={[tint]} />}
        <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, lineHeight: 0, rotate: rot ? `${rot}deg` : undefined, ...shadow }}>
          {map ? (
            <MapSlot src={e.src} assetBase={assetBase} seconds={t - at} width={box.w} height={box.h} u={u} />
          ) : (
            // Its box is its shape; if not (a box set by hand), it fills it rather than stretching.
            <Img src={`${assetBase}${e.src}`} style={{ display: "block", width: "100%", height: "100%", objectFit: "cover", filter: joinFilters(tintFilter(look, graphicColour)), ...cropView(e.crop) }} />
          )}
        </div>
      </div>,
    );
  }
  if (e.kind === "words") {
    // As big as fits the box, wrapping: the box is its size.
    const { size, lines } = fitWords(e.text ?? "", box.w, box.h);
    return edged(
      <div style={wrap}>
        <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, rotate: rot ? `${rot}deg` : undefined, display: "flex", flexDirection: "column", alignItems: alignAcross(e.textAlign ?? "center"), justifyContent: "center", textAlign: e.textAlign ?? "center", fontFamily: FONT_SANS, fontWeight: 600, fontSize: size, lineHeight: 1.15, color: colour, whiteSpace: "pre" }}>
          {lines.map((l, i) => (
            <div key={i}>{l || "\u00a0"}</div>
          ))}
        </div>
      </div>,
    );
  }
  const turn = `translate(${box.x} ${box.y})${rot ? ` rotate(${rot} ${box.w / 2} ${box.h / 2})` : ""}`;
  if (e.kind === "scribble" && e.pen === "clean") {
    // Clean (27 Nov 2026): one smooth stroke, then its arrow (if it has one) and its words at the arrow's tail.
    const width = (e.thickness ?? CLEAN_THICKNESS) * u;
    const D = drawSecondsOf(e);
    const kRing = draws ? stroke01(t, at, D) : 1;
    const words = e.pointer && e.text?.trim() ? e.text.trim() : "";
    const size = (e.textSize ?? CLEAN_TEXT_SIZE) * u;
    const tail: Pt = e.pointer ? [e.pointer.x * W, e.pointer.y * H] : [0, 0];
    const ww = words ? wordsWidth(words, size) : 0;
    const ends = e.pointer ? circleArrowEnds(box, rot, tail, 22 * u, words ? { w: ww, h: size * 1.2 } : null) : null;
    const pts = ends ? curvePoints(ends.s, ends.e, e.curve ?? CURVE) : null;
    const kArrow = draws ? stroke01(t, at + D, 0.6) : 1;
    const kHead = draws ? ramp(frame, fps, at + D + 0.55, 0.2) : 1;
    const kWords = draws ? ramp(frame, fps, at + D + 0.4, 0.7) : 1;
    const clip = `words-${e.id}`;
    return edged(
      <svg style={wrap} width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <g transform={turn}>
          <Inked pts={cleanCirclePoints(e.id, box.w, box.h, e.rough ?? 0.5, e.loops ?? 1)} k={kRing} width={width} colour={colour} u={u} plain={e.noShade} />
        </g>
        {pts && <Inked pts={pts} k={kArrow} width={width} colour={colour} u={u} plain={e.noShade} head={{ size: (20 + 1.6 * (width / u)) * u, k: kHead }} />}
        {words && kWords > 0 && (
          <>
            {/* Written in from the left. */}
            <clipPath id={clip}>
              <rect x={tail[0] - ww / 2 - 20 * u} y={tail[1] - size} width={(ww + 40 * u) * kWords} height={size * 2} />
            </clipPath>
            <text x={tail[0]} y={tail[1]} clipPath={`url(#${clip})`} textAnchor="middle" dominantBaseline="central" fontFamily={FONT_SANS} fontWeight={600} fontSize={size} fill={colour} stroke={e.noShade ? "none" : "rgba(0,0,0,0.45)"} strokeWidth={7 * u} strokeLinejoin="round" paintOrder="stroke" style={{ whiteSpace: "pre" }}>
              {words}
            </text>
          </>
        )}
      </svg>,
    );
  }
  if (hand) {
    // Marker: a dry stroke of many strands with rough edges, tapering at the ends (from a real example). Pencil: thinner, fewer, finer.
    const pencil = (e.pen ?? "pencil") === "pencil";
    const rough = e.rough ?? 0.5;
    const highlight = e.kind === "highlight";
    const width = highlight ? box.h * 0.8 : (e.thickness ?? (pencil ? 6 : 12)) * u;
    const filter = `hand-${e.id}`;
    const strands = highlight
      ? null
      : strandsOf(e.id, handCirclePoints(e.id, box.w, box.h, rough, e.loops ?? 1), width * (pencil ? 1 : 1.3), pencil ? 4 : 13);
    // Each strand shows from its own start to its own end, up to how far it's been drawn.
    const dashFor = (from: number, to: number) => {
      const end = Math.min(to, from + (to - from) * drawn);
      return { strokeDasharray: `0 ${from} ${Math.max(0, end - from)} 2` };
    };
    return edged(
      <svg style={wrap} width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <defs>
          <filter id={filter} x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency={highlight ? 0.06 : pencil ? 0.9 : 0.55} numOctaves={2} seed={3} />
            <feDisplacementMap in="SourceGraphic" scale={highlight ? 6 + 10 * rough : pencil ? 2.5 + 2.5 * rough : 3 + 4 * rough} />
          </filter>
        </defs>
        <g transform={turn} filter={`url(#${filter})`}>
          {strands
            ? strands.map((st, i) => (
                <path key={i} d={st.d} fill="none" stroke={colour} strokeWidth={st.w} strokeLinecap="round" strokeLinejoin="round" pathLength={1} opacity={st.opacity} {...dashFor(st.from, st.to)} />
              ))
            : (
                <path d={handHighlightPath(e.id, box.w, box.h, rough)} fill="none" stroke={colour} strokeWidth={width} strokeLinecap="butt" strokeLinejoin="round" pathLength={1} {...(draws ? { strokeDasharray: 1, strokeDashoffset: 1 - drawn } : {})} />
              )}
        </g>
      </svg>
    );
  }
  const d = shapePath(e.kind === "circle" ? "ellipse" : e.kind === "rounded" ? "roundRect" : "rect", box.w, box.h);
  return edged(
    <svg style={wrap} width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      <g transform={turn}>
        {outline ? (
          <path d={d} fill="none" stroke={colour} strokeWidth={stroke} pathLength={1} strokeDasharray={draws ? 1 : undefined} strokeDashoffset={draws ? 1 - drawn : undefined} />
        ) : (
          <path d={d} fill={colour} />
        )}
      </g>
    </svg>
  );
};

/** The extras on one side of the graphic, on a 1920 × 1080 layer scaled to the frame. */
const ExtrasLayer: React.FC<{ list: Extra[]; p: Record<string, any> }> = ({ list, p }) => {
  const frame = useCurrentFrame();
  const { width, durationInFrames, fps } = useVideoConfig();
  if (!list.length) return null;
  const seconds = durationInFrames / fps;
  const hex = accentOf(p.colour ?? "");
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transform: `scale(${width / W})`, transformOrigin: "0 0" }}>
        {list.map((e) => {
          const { at, until } = extraTimes(e, p.itemTimes, seconds, p.animation);
          // Staying to the end, a callout's drawing goes as the graphic ends.
          const call = asCalloutDrawn(e) ? asCallout(e, at, until ?? Math.max(at + 0.1, seconds + 1)) : undefined;
          return <ExtraShape key={e.id} e={e} at={at} until={until} fw={W} fh={H} u={1} t={frame / fps} call={call} hex={hex} assetBase={p.assetBase} colour={p.colour} />;
        })}
      </div>
    </AbsoluteFill>
  );
};

/** The graphic with its extras: behind (over the footage, or just over the background) and in front. */
/** Graphics whose slides or images extras can be pinned to; they draw those themselves (PinnedExtras). */
export const PINNABLE = new Set(["fullSlide", "carousel"]);
/** The extras pinned to slide `i`. */
export const pinnedTo = (extras: Extra[] | undefined, i: number) => (extras ?? []).filter((e) => e.slide === i);
/** A pinned extra's beat id, and its times on the graphic's clock given when its slide comes in and goes. */
export const pinnedBeat = (e: Extra, slideAt: number, slideGone: number | undefined): Beat => ({
  at: slideAt + (e.at ?? 0.5),
  label: short(`Slide ${(e.slide ?? 0) + 1}: ${extraName(e)}`, 30),
  kind: "callout",
  id: `pinned:${e.id}`,
  // A reveal is done once it has uncovered, and stays.
  ...(e.kind === "reveal" ? { until: slideGone, doneAt: slideAt + (e.at ?? 0.5) + drawSecondsOf(e) } : { until: typeof e.until === "number" ? slideAt + e.until : slideGone }),
});

/**
 * Extras pinned to one slide, drawn inside its picture (`w` × `h` px, the cropped view), on the slide's own clock `t`.
 * Their places are fractions of the whole picture, mapped into the crop as callouts are. Behind means nothing on a
 * slide (the picture would hide it), so they're all in front of it. Those the callouts' code draws come ready in `calls`
 * (pinnedCallouts, timed and mapped into the crop by the slide, which also zooms by them), in brand colour `hex`.
 */
export const PinnedExtras: React.FC<{ list: Extra[]; t: number; w: number; h: number; u: number; crop?: { t: number; r: number; b: number; l: number } | null; calls?: Callout[]; hex?: string; assetBase?: string; colour?: string }> = ({ list, t, w, h, u, crop, calls = [], hex, assetBase, colour }) => {
  if (!list.length || !w || !h) return null;
  const k = crop ?? { t: 0, r: 0, b: 0, l: 0 };
  const cw = 1 - k.l - k.r || 1;
  const ch = 1 - k.t - k.b || 1;
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, pointerEvents: "none", lineHeight: "normal" }}>
      {list.map((e) => (
        <ExtraShape key={e.id} e={{ ...e, x: (e.x - k.l) / cw, y: (e.y - k.t) / ch, w: e.w / cw, h: e.h / ch, ...(e.pointer && !asCalloutDrawn(e) ? { pointer: { x: (e.pointer.x - k.l) / cw, y: (e.pointer.y - k.t) / ch } } : {}) }} at={e.at ?? 0.5} until={e.until ?? null} fw={w} fh={h} u={u} t={t} call={calls.find((c) => c.id === e.id)} hex={hex} assetBase={assetBase} colour={colour} />
      ))}
    </div>
  );
};

export const withExtras = <P extends Record<string, any>>(type: string, Graphic: React.FC<P>): React.FC<P> => {
  const WithExtras: React.FC<P> = (p) => {
    const { durationInFrames, fps } = useVideoConfig();
    // Pinned ones are the slide's to draw; the rest are on the frame.
    const list: Extra[] = (Array.isArray(p.extras) ? p.extras : []).filter((e: Extra) => !(PINNABLE.has(type) && typeof e.slide === "number"));
    // Each its own row on the timeline, to drag when it comes and goes.
    useBeats(
      list.map((e): Beat => {
        const { key, at, until } = extraTimes(e, p.itemTimes, durationInFrames / fps, p.animation);
        return { at, label: short(extraName(e), 30), kind: "note", key, until: until ?? undefined, ...(e.kind === "reveal" ? { doneAt: at + drawSecondsOf(e) } : {}) };
      }),
    );
    if (!list.length) return <Graphic {...p} />;
    const behind = list.filter((e) => e.behind);
    const front = list.filter((e) => !e.behind);
    const overlay = isOverlay(type as Parameters<typeof isOverlay>[0], p);
    const back = behind.length ? <ExtrasLayer list={behind} p={p} /> : null;
    return (
      <AbsoluteFill>
        {overlay && back}
        <BehindContext.Provider value={overlay ? null : back}>
          <Graphic {...p} />
        </BehindContext.Provider>
        <ExtrasLayer list={front} p={p} />
      </AbsoluteFill>
    );
  };
  WithExtras.displayName = `WithExtras(${type})`;
  return WithExtras;
};
