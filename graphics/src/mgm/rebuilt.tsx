// Rebuilt slide: a slide's own pictures and words as separate pieces on the brand
// background, each moved by a list of steps (fly in, fall onto another piece, pulse…).
// The pieces come from a deck (lib/slide-scene.mjs) or are dropped in; the steps start
// as the deck's own animation and can be changed by hand or pasted in from a chatbot.
//
// Places are fractions of the frame: a piece's box (x, y, w, h), and a point's centre. The
// frame is the whole picture, or on a side panel (layout "panel") the panel: as high as the
// picture and its own width, with everything inside it.
// Steps aim at other pieces ("onto the head") rather than fixed points where they can,
// so they still work after the layout changes. Every step is worked out from the frame:
// a piece's state is its place, then each of its steps in time order.
import React from "react";
import { AbsoluteFill, Img, interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, outBeat, short, useBeats } from "./beats";
import { type PathCmd, shapePath, type ShapeId, wordsInset } from "./shapes";
import { BrandLogoPicture } from "./brandLogoPicture";
import { isBrandLogoSrc } from "./logos";
import { TintFilters, tintUrl } from "./pictureLook";
import { BrandFill, type CommonProps, cropView, EASE_IN, EASE_IN_OUT, EASE_OUT, EASE_POP, fitText, FONT_SANS, FONT_SERIF, inkOf, moves, onWhite, textLines, type Animation } from "./shared";

export type Crop = { t: number; r: number; b: number; l: number };
export type Piece = {
  id: string;
  name: string; // what steps and the chatbot call it ("apple-3")
  kind: "picture" | "text" | "shape";
  src?: string;
  text?: string;
  about?: string; // the deck's description of it
  x: number;
  y: number;
  w: number;
  h: number;
  rot?: number;
  flip?: boolean;
  crop?: Crop | null;
  bold?: boolean;
  balance?: boolean; // its lines balanced, as a side panel's heading
  // For copies of graphics (Edit in Slide Rebuilder), so their words match: the serif (a lower
  // third's), italic, the space between lines and between paragraphs (in ems).
  font?: "serif";
  italic?: boolean;
  lineHeight?: number;
  paraGap?: number;
  weight?: number; // words' weight, where it isn't bold or regular (a copy of a side panel's semibold bullets)
  align?: "left" | "center" | "right";
  role?: "title";
  textSize?: number; // times the size that fits its box
  ink?: boolean; // a picture drawn all in the graphic's ink (white, or black on White), like an icon
  // The part of a picture's box that's drawn (fractions of the box), so "onto" lands on the
  // picture and not on its see-through margin. Measured when it comes in.
  drawn?: { l: number; t: number; w: number; h: number };
  // A drawn shape (kind "shape"), with any words inside it (`text`). Its colours are the
  // deck's (`deckColours` keeps them, for Back to the deck's); the editor can change them.
  shape?: ShapeId;
  adj?: number[]; // PowerPoint's adjustments: rounding, an arrow's shaft and head
  path?: PathCmd[]; // a hand-drawn shape's own outline
  fill?: string | null; // null: none
  line?: string | null; // its outline, or none
  lineW?: number; // the outline's width, in 1080p pixels
  textColour?: string; // its words' colour (a shape's, or words that sit on a light shape)
  anchor?: "top" | "middle" | "bottom"; // where its words sit
  deckColours?: { fill?: string | null; line?: string | null; textColour?: string };
  group?: string; // words from one SmartArt share a size, as in PowerPoint
  shadow?: boolean; // a soft drop shadow round its shape (a shape or a picture)
  link?: string; // its group's name ("item-2"): in the layout, the pieces of a group move and resize together
  tint?: string | null; // a picture drawn all in one colour: "ink" (white, black on White) or a colour; null its own
};

/** The colour a picture is drawn in: its own (null), or one colour. Older ones used `ink`. */
export const pieceTint = (q: Piece, colour: string): string | null => {
  const t = q.tint === undefined ? (q.ink ? "ink" : null) : q.tint;
  return t === "ink" ? inkOf(colour) : t;
};

/** The colours pictures are drawn in, for the filters the graphic holds. */
export const pieceTints = (pieces: Piece[], colour: string) => pieces.filter((q) => q.kind === "picture").map((q) => pieceTint(q, colour));

/** A piece's soft drop shadow, round its shape. */
export const pieceShadow = (q: Piece, u: number) => (q.shadow ? `drop-shadow(0 ${10 * u}px ${18 * u}px rgba(0,0,0,0.38))` : undefined);

export type Side = "left" | "right" | "top" | "bottom" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
export type Where = "onto" | "above" | "below" | "left" | "right" | "same";
/** A place: next to another piece (by its id), or a point (fractions of the frame). */
export type Target = { piece: string; where?: Where } | { x: number; y: number };

export type MoveId =
  | "appear" | "fade-in" | "fly-in" | "pop-in" | "grow-in" | "drop-in" | "glide-in"
  | "move" | "fall"
  | "pulse" | "wobble" | "jump" | "spin" | "glow"
  | "disappear" | "fade-out" | "fly-out" | "pop-out" | "shrink-out" | "fall-out";

export type Step = {
  id: string;
  piece: string; // a piece's id
  move: MoveId;
  at: number; // seconds from the start (a time dragged on the timeline goes in itemTimes)
  seconds?: number | null; // how long it takes; without one, its move's own length
  from?: Side | Target | "centre";
  to?: Side | Target | "centre"; // shrink out: the edge it shrinks into
  path?: "straight" | "arc";
  bounce?: "none" | "small" | "big";
  turns?: number;
  scale?: number;
  // Words with several paragraphs, one line after another (PowerPoint's By paragraph): an
  // entrance, an exit or an emphasis on a text piece. Each line starts `lineGap` seconds after
  // the one before, unless it has its own start: `lineAts` (by its place among the lines, the
  // first being `at`), as the markers dialog sets them, or one dragged on the timeline
  // (itemTimes `step:<id>:<n>`). The box stays where it is, so nothing else moves.
  byLine?: boolean;
  lineGap?: number;
  lineAts?: (number | null)[];
};

export type RebuiltProps = CommonProps & {
  pieces?: Piece[];
  steps?: Step[];
  aspect?: number; // the slide's shape, for fitting a picture of it behind the layout editor
  slideImage?: string; // the deck's own picture of the slide, for the chatbot and the editor
  notes?: string; // its speaker notes, for the chatbot
  backdrop?: "brand" | "footage"; // over footage: no background, exported with alpha
  animation?: Animation;
  // On a side panel: the pieces are laid out in the panel, which slides in on the brand
  // background over footage (ProRes 4444), as the Side panel's does.
  layout?: "full" | "panel";
  side?: "left" | "right";
  panelWidthPct?: number;
};

/**
 * The pieces and steps' places for a new frame (switching to or from a side panel, or a new
 * panel width): to or from a panel, everything is scaled to fit the new width and centred
 * up and down, so the arrangement is kept for the editor to rework; a panel's new width keeps
 * every piece's size, centred across. Steps' points move with them.
 */
export const refitTo = (p: RebuiltProps, next: Pick<RebuiltProps, "layout" | "panelWidthPct">): Pick<RebuiltProps, "pieces" | "steps"> => {
  const fw0 = frameWidth(p);
  const fw1 = frameWidth(next);
  if (fw0 === fw1) return {};
  const samePanel = p.layout === "panel" && next.layout === "panel";
  const k = samePanel ? 1 : fw1 / fw0;
  const ox = samePanel ? (fw1 - fw0) / 2 : 0;
  const oy = (1080 * (1 - k)) / 2;
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  const fx = (x: number) => r4((x * fw0 * k + ox) / fw1);
  const fy = (y: number) => r4((y * 1080 * k + oy) / 1080);
  const point = <T,>(t: T): T => (t && typeof t === "object" && "x" in t && "y" in t ? ({ ...t, x: fx((t as { x: number }).x), y: fy((t as { y: number }).y) } as T) : t);
  return {
    pieces: (p.pieces ?? []).map((q) => ({ ...q, x: fx(q.x), y: fy(q.y), w: r4((q.w * fw0 * k) / fw1), h: r4(q.h * k), ...(q.lineW ? { lineW: q.lineW * k } : {}) })),
    steps: (p.steps ?? []).map((st) => ({ ...st, from: point(st.from), to: point(st.to) })),
  };
};

/** The frame's width at 1080p: the picture's, or on a side panel the panel's (its height is always 1080). */
export const frameWidth = (p: Pick<RebuiltProps, "layout" | "panelWidthPct">) =>
  p.layout === "panel" ? Math.round((1920 * Math.min(100, Math.max(20, p.panelWidthPct ?? 36))) / 100) : 1920;

export type MoveKind = "in" | "move" | "emphasis" | "out";
type MoveInfo = { label: string; kind: MoveKind; seconds: number; hint: string };

/** Every move, with its kind, its own length and what it does (shown in the form and the chatbot's prompt). */
export const MOVES: Record<MoveId, MoveInfo> = {
  appear: { label: "Appear", kind: "in", seconds: 0, hint: "it's simply there" },
  "fade-in": { label: "Fade in", kind: "in", seconds: 0.6, hint: "fades in where it is" },
  "fly-in": { label: "Fly in", kind: "in", seconds: 0.8, hint: "from off the frame: from a side or corner" },
  "pop-in": { label: "Pop in", kind: "in", seconds: 0.5, hint: "grows from nothing with a slight overshoot" },
  "grow-in": { label: "Grow in", kind: "in", seconds: 0.8, hint: "grows from one edge, like a plant coming up" },
  "drop-in": { label: "Drop in", kind: "in", seconds: 0, hint: "pops in at a point (straight above, off the frame, if none), then falls to its place" },
  "glide-in": { label: "Glide in", kind: "in", seconds: 1, hint: "glides to its place from a point, fading in" },
  move: { label: "Move", kind: "move", seconds: 1, hint: "goes to a new place, straight or on an arc" },
  fall: { label: "Fall", kind: "move", seconds: 0, hint: "drops under gravity, speeding up; straight down if the place is below it, curving if it has to go sideways" },
  pulse: { label: "Pulse", kind: "emphasis", seconds: 0.5, hint: "grows a little and back" },
  wobble: { label: "Wobble", kind: "emphasis", seconds: 0.6, hint: "rocks from side to side, like something about to drop" },
  jump: { label: "Jump", kind: "emphasis", seconds: 0.5, hint: "hops up and lands" },
  spin: { label: "Spin", kind: "emphasis", seconds: 0.8, hint: "turns round" },
  glow: { label: "Glow", kind: "emphasis", seconds: 1, hint: "a soft glow round it, which fades" },
  disappear: { label: "Disappear", kind: "out", seconds: 0, hint: "it's simply gone" },
  "fade-out": { label: "Fade out", kind: "out", seconds: 0.6, hint: "fades away where it is" },
  "fly-out": { label: "Fly out", kind: "out", seconds: 0.7, hint: "off the frame: to a side or corner" },
  "pop-out": { label: "Pop out", kind: "out", seconds: 0.4, hint: "shrinks to nothing" },
  "shrink-out": { label: "Shrink out", kind: "out", seconds: 0.6, hint: "shrinks into one edge or its middle, the reverse of grow in" },
  "fall-out": { label: "Fall out", kind: "out", seconds: 0, hint: "drops off the bottom of the frame" },
};
export const MOVE_IDS = Object.keys(MOVES) as MoveId[];
export const SIDES: Side[] = ["left", "right", "top", "bottom", "top-left", "top-right", "bottom-left", "bottom-right"];
export const WHERES: Where[] = ["onto", "above", "below", "left", "right", "same"];

// ---- Working out where everything is ----

const W = 1920; // the picture's width at 1080p: what u is measured from
const H = 1080;
const OFF = 40; // how far past the edge a piece goes when it flies off
const GAP = 24; // between a piece and the one it's placed above, below or beside
type State = { cx: number; cy: number; s: number; r: number; o: number };
// What's on a piece only while a step plays: emphasis, and the growing of an entrance.
type Extra = { s: number; sx: number; sy: number; origin: string; r: number; dy: number; glow: number };
const noExtra = (): Extra => ({ s: 1, sx: 1, sy: 1, origin: "50% 50%", r: 0, dy: 0, glow: 0 });

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const isPoint = (t: unknown): t is { x: number; y: number } => !!t && typeof t === "object" && "x" in t && "y" in t;
const isPieceTarget = (t: unknown): t is { piece: string; where?: Where } => !!t && typeof t === "object" && "piece" in t;
const isSide = (t: unknown): t is Side => typeof t === "string" && (SIDES as string[]).includes(t);

/** The drawn part of a piece in its state, in 1080p pixels. */
const drawnBox = (p: Piece, st: State, fw: number) => {
  const d = p.drawn ?? { l: 0, t: 0, w: 1, h: 1 };
  const w = p.w * fw * st.s;
  const h = p.h * H * st.s;
  const l = st.cx - w / 2 + d.l * w;
  const t = st.cy - h / 2 + d.t * h;
  return { l, t, r: l + d.w * w, b: t + d.h * h };
};

/** Where a piece is off the frame on a side or in a corner, keeping the other coordinate. */
const offFrame = (p: Piece, st: State, side: Side, fw: number) => {
  const w = p.w * fw * st.s;
  const h = p.h * H * st.s;
  let { cx, cy } = st;
  if (side.includes("left")) cx = -w / 2 - OFF;
  if (side.includes("right")) cx = fw + w / 2 + OFF;
  if (side.includes("top")) cy = -h / 2 - OFF;
  if (side.includes("bottom")) cy = H + h / 2 + OFF;
  return { cx, cy };
};

/** The length of a fall (seconds): how long it would take, give or take, plus its bounce. */
const fallSeconds = (drop: number, bounce: Step["bounce"]) => Math.min(2, Math.max(0.35, Math.sqrt(Math.abs(drop) / H) * 0.75)) + (bounce === "big" ? 0.45 : bounce === "small" ? 0.25 : 0);

/** Under gravity from a to b; then the bounce, as a share of the time. */
const gravity = (a: { cx: number; cy: number }, b: { cx: number; cy: number }, p: number, bounce: Step["bounce"]) => {
  const share = bounce === "big" ? 0.62 : bounce === "small" ? 0.75 : 1;
  const drop = b.cy - a.cy;
  if (p < share) {
    const q = p / share;
    // Falling speeds up; anything that has to go up first just eases.
    const y = drop > 0 ? a.cy + drop * q * q : a.cy + drop * EASE_IN_OUT(q);
    return { cx: a.cx + (b.cx - a.cx) * q, cy: y, landed: false };
  }
  // Hops after landing: one small, or a bigger one and a little one.
  const q = (p - share) / (1 - share);
  const hop = (h: number, u: number) => h * 4 * u * (1 - u);
  const height = Math.abs(drop);
  if (bounce === "small") return { cx: b.cx, cy: b.cy - hop(Math.min(60, height * 0.12), q), landed: true };
  const big = Math.min(140, height * 0.22);
  return { cx: b.cx, cy: b.cy - (q < 0.65 ? hop(big, q / 0.65) : hop(big / 3, (q - 0.65) / 0.35)), landed: true };
};

type Point = { cx: number; cy: number };
/** Where a step starts and ends on the frame (1080p pixels), for the layout editor to show and drag. */
export type StepPlaces = { before: Point & { s: number }; from: Point | null; to: Point | null };
// `line`: working out one line of a piece's words, with these steps for it alone.
type Ctx = { pieces: Piece[]; steps: Step[]; times: RebuiltProps["itemTimes"]; depth: number; fw: number; probe?: { id: string; out?: StepPlaces }; line?: { piece: string; steps: Step[] } };

export const stepKey = (s: Step) => `step:${s.id}`;
/** A step's start: its own time from the timeline if it has one, else its `at`. */
export const stepAt = (s: Step, times: RebuiltProps["itemTimes"]) => itemAt(times, stepKey(s), s.at);

// ---- One line at a time ----

/** Seconds between one line and the next, when a step goes line by line. */
export const LINE_GAP = 1;
/** A text piece's lines: its paragraphs that have words, by their place among all its paragraphs. */
export const wordLines = (q: Piece | undefined) => (q?.kind === "text" ? (q.text ?? "").split("\n").flatMap((t, i) => (t.trim() ? [i] : [])) : []);
/** Whether a step with this move can go line by line on this piece: words with two lines or more, and not a move from place to place. */
export const canGoByLine = (q: Piece | undefined, move: MoveId) => wordLines(q).length > 1 && !!MOVES[move] && MOVES[move].kind !== "move";
/** How many lines a step brings in (or takes out) one at a time: 0 if it moves its piece as a whole. */
export const stepLines = (s: Step, pieces: Piece[]) => {
  if (!s.byLine) return 0;
  const q = pieces.find((x) => x.id === s.piece);
  return canGoByLine(q, s.move) ? wordLines(q).length : 0;
};
/** A line's key on the timeline: the first line's is the step's own. */
export const lineKey = (s: Step, i: number) => (i ? `${stepKey(s)}:${i}` : stepKey(s));
/**
 * When each of a step's `n` lines starts: `chain` where each would be without a time dragged
 * on the timeline (its own from markers, else a gap after the one before), `at` with them.
 */
export const lineTimes = (s: Step, times: RebuiltProps["itemTimes"], n: number) => {
  const first = stepAt(s, times);
  const gap = typeof s.lineGap === "number" ? Math.max(0, s.lineGap) : LINE_GAP;
  const chain: number[] = [first];
  for (let i = 1; i < n; i++) chain.push(typeof s.lineAts?.[i] === "number" ? (s.lineAts[i] as number) : chain[i - 1] + gap);
  return { chain, at: chain.map((t, i) => (i ? itemAt(times, lineKey(s, i), t) : t)) };
};

/** A step's length: its own, or its move's (a fall's from how far it drops). */
const stepSeconds = (s: Step, from: State, to: { cx: number; cy: number } | null) => {
  if (typeof s.seconds === "number") return Math.max(0, s.seconds);
  if (s.move === "fall" || s.move === "drop-in" || s.move === "fall-out") return fallSeconds(to ? to.cy - from.cy : H / 2, s.bounce ?? (s.move === "fall-out" ? "none" : "small"));
  return MOVES[s.move]?.seconds ?? 0.6;
};

/** The place a target names, for this piece in its state (centre, 1080p pixels). */
const placeOf = (piece: Piece, st: State, target: Target | undefined, at: number, ctx: Ctx) => {
  if (isPoint(target)) return { cx: target.x * ctx.fw, cy: target.y * H };
  if (!isPieceTarget(target)) return null;
  const other = ctx.pieces.find((q) => q.id === target.piece);
  if (!other || other.id === piece.id) return null;
  const os = stateOf(other, at, { ...ctx, depth: ctx.depth + 1 }).st;
  const ob = drawnBox(other, os, ctx.fw);
  const mine = drawnBox(piece, st, ctx.fw);
  // From the piece's centre to its drawn edges.
  const toTop = st.cy - mine.t;
  const toBottom = mine.b - st.cy;
  const toLeft = st.cx - mine.l;
  const toRight = mine.r - st.cx;
  const where = target.where ?? "onto";
  if (where === "same") return { cx: os.cx, cy: os.cy };
  if (where === "onto") {
    // Straight down if it's already over the other piece, else onto its middle.
    const over = st.cx > ob.l && st.cx < ob.r;
    return { cx: over ? st.cx : (ob.l + ob.r) / 2, cy: ob.t - toBottom + 2 };
  }
  if (where === "above") return { cx: (ob.l + ob.r) / 2, cy: ob.t - GAP - toBottom };
  if (where === "below") return { cx: (ob.l + ob.r) / 2, cy: ob.b + GAP + toTop };
  if (where === "left") return { cx: ob.l - GAP - toRight, cy: (ob.t + ob.b) / 2 };
  return { cx: ob.r + GAP + toLeft, cy: (ob.t + ob.b) / 2 };
};

/** A piece's state at time `t` (seconds): its place, then each of its steps that has started. */
const stateOf = (piece: Piece, t: number, ctx: Ctx): { st: State; extra: Extra } => {
  const home: State = { cx: (piece.x + piece.w / 2) * ctx.fw, cy: (piece.y + piece.h / 2) * H, s: 1, r: 0, o: 1 };
  // A step that goes line by line moves its lines, not the piece (see linesOf).
  const own = ctx.line && ctx.line.piece === piece.id && ctx.depth === 0 ? ctx.line.steps : ctx.steps.filter((s) => s.piece === piece.id && !(s.byLine && canGoByLine(piece, s.move)));
  const mine = own
    .filter((s) => MOVES[s.move])
    .map((s) => ({ s, at: stepAt(s, ctx.times) }))
    .sort((a, b) => a.at - b.at);
  // A piece whose first step brings it in isn't there until then.
  let st: State = { ...home, o: mine.length && MOVES[mine[0].s.move].kind === "in" ? 0 : 1 };
  const extra = noExtra();
  if (ctx.depth > 6) return { st, extra }; // pieces aimed at each other in a ring
  for (const { s, at } of mine) {
    if (t < at) break;
    const before = st;
    const kind = MOVES[s.move].kind;
    // Where it ends (moves and falls), or where it starts (entrances).
    let target: { cx: number; cy: number } | null = null;
    if (s.move === "move" || s.move === "fall") target = placeOf(piece, before, s.to as Target, at, ctx);
    if (s.move === "fall-out") target = { cx: before.cx, cy: H + (piece.h * H * before.s) / 2 + OFF };
    let start: { cx: number; cy: number } | null = null;
    if (kind === "in") {
      const from = s.from;
      // Grow in's side is the edge it grows from, in its place, not somewhere off the frame to start.
      if (isSide(from) && s.move !== "grow-in") start = offFrame(piece, before, from, ctx.fw);
      else if (from && from !== "centre") start = placeOf(piece, before, from as Target, at, ctx);
      if (!start && s.move === "drop-in") start = offFrame(piece, before, "top", ctx.fw);
      if (!start && s.move === "glide-in") start = { cx: before.cx, cy: before.cy + 120 };
      if (!start && s.move === "fly-in") start = offFrame(piece, before, "bottom", ctx.fw);
    }
    if (ctx.probe && ctx.probe.id === s.id && ctx.depth === 0) {
      const end = s.move === "fly-out" ? offFrame(piece, before, isSide(s.to) ? s.to : "bottom", ctx.fw) : target;
      ctx.probe.out = { before: { cx: before.cx, cy: before.cy, s: before.s }, from: start, to: end };
      return { st, extra };
    }
    // An entrance in place (appear, fade, pop, grow) aimed somewhere comes in there instead.
    if (start && ["appear", "fade-in", "pop-in", "grow-in"].includes(s.move)) {
      st = { ...st, cx: start.cx, cy: start.cy };
      start = null;
    }
    const len = stepSeconds(s, start ? { ...before, ...start } : before, start ? before : target);
    const p = len > 0 ? clamp01((t - at) / len) : 1;
    const e = (ease: (x: number) => number) => ease(p);
    const here = st; // where it is now, once an entrance has been placed
    switch (s.move) {
      case "appear":
        st = { ...here, o: 1 };
        break;
      case "fade-in":
        st = { ...here, o: e(EASE_OUT) };
        break;
      case "fly-in": {
        const q = e(EASE_OUT);
        st = { ...before, o: 1, cx: start!.cx + (before.cx - start!.cx) * q, cy: start!.cy + (before.cy - start!.cy) * q };
        break;
      }
      case "glide-in": {
        const q = e(EASE_OUT);
        st = { ...before, o: clamp01(p * 2), cx: start!.cx + (before.cx - start!.cx) * q, cy: start!.cy + (before.cy - start!.cy) * q };
        break;
      }
      case "pop-in":
        st = { ...here, o: clamp01(p * 4) };
        extra.s *= p >= 1 ? 1 : EASE_POP(p);
        break;
      case "grow-in": {
        st = { ...here, o: clamp01(p * 6) };
        const g = e(EASE_OUT);
        const side = typeof s.from === "string" ? s.from : "bottom";
        if (side === "centre") extra.s *= g;
        else if (side === "left" || side === "right") {
          extra.sx *= g;
          extra.origin = side === "left" ? "0% 50%" : "100% 50%";
        } else {
          extra.sy *= g;
          extra.origin = side === "top" ? "50% 0%" : "50% 100%";
        }
        break;
      }
      case "drop-in": {
        const a = start!;
        const g = gravity(a, before, p, s.bounce ?? "small");
        // It pops in where it starts, unless that's off the frame.
        const offscreen = a.cy < 0 || a.cy > H || a.cx < 0 || a.cx > ctx.fw;
        st = { ...before, cx: g.cx, cy: g.cy, o: 1, r: before.r + 360 * (s.turns ?? 0) * Math.min(1, p / 0.75) };
        if (!offscreen) extra.s *= interpolate(t - at, [0, 0.15], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_OUT });
        break;
      }
      case "move": {
        if (!target) break;
        const q = e(EASE_IN_OUT);
        let cx = before.cx + (target.cx - before.cx) * q;
        let cy = before.cy + (target.cy - before.cy) * q;
        if (s.path === "arc") {
          // Bowed upwards by a quarter of the distance.
          const dx = target.cx - before.cx;
          const dy = target.cy - before.cy;
          const dist = Math.hypot(dx, dy) || 1;
          let nx = -dy / dist;
          let ny = dx / dist;
          if (ny > 0) {
            nx = -nx;
            ny = -ny;
          }
          const bow = Math.sin(Math.PI * q) * dist * 0.25;
          cx += nx * bow;
          cy += ny * bow;
        }
        st = { ...before, cx, cy, s: before.s * (1 + ((s.scale ?? 1) - 1) * q), r: before.r + 360 * (s.turns ?? 0) * q };
        break;
      }
      case "fall":
      case "fall-out": {
        if (!target) break;
        const g = gravity(before, target, p, s.bounce ?? (s.move === "fall-out" ? "none" : "small"));
        st = { ...before, cx: g.cx, cy: g.cy, r: before.r + 360 * (s.turns ?? (s.move === "fall-out" ? 0.1 : 0)) * Math.min(1, p / 0.75) };
        if (s.move === "fall-out" && p >= 1) st.o = 0;
        break;
      }
      case "pulse":
        extra.s *= 1 + 0.12 * Math.sin(Math.PI * p);
        break;
      case "wobble":
        extra.r += 9 * Math.sin(4 * Math.PI * p) * (1 - p);
        break;
      case "jump":
        extra.dy -= Math.min(0.3 * piece.h * H, 90) * 4 * p * (1 - p);
        break;
      case "spin":
        st = { ...before, r: before.r + 360 * (s.turns ?? 1) * e(EASE_IN_OUT) };
        break;
      case "glow":
        extra.glow = Math.max(extra.glow, Math.sin(Math.PI * p));
        break;
      case "disappear":
        st = { ...before, o: 0 };
        break;
      case "fade-out":
        st = { ...before, o: before.o * (1 - e(EASE_IN_OUT)) };
        break;
      case "fly-out": {
        const end = offFrame(piece, before, isSide(s.to) ? s.to : "bottom", ctx.fw);
        const q = e(EASE_IN);
        st = { ...before, cx: before.cx + (end.cx - before.cx) * q, cy: before.cy + (end.cy - before.cy) * q, o: p >= 1 ? 0 : before.o };
        break;
      }
      case "pop-out":
        st = { ...before, s: before.s * (1 - e(EASE_IN)), o: p >= 1 ? 0 : before.o };
        break;
      case "shrink-out": {
        st = { ...before, o: p >= 1 ? 0 : before.o };
        const g = 1 - e(EASE_IN_OUT);
        const side = typeof s.to === "string" ? s.to : "bottom";
        if (side === "left" || side === "right") {
          extra.sx *= g;
          extra.origin = side === "left" ? "0% 50%" : "100% 50%";
        } else if (side === "top" || side === "bottom") {
          extra.sy *= g;
          extra.origin = side === "top" ? "50% 0%" : "50% 100%";
        } else extra.s *= g;
        break;
      }
    }
  }
  return { st, extra };
};

/** Where one of a piece's lines is, as a change from where it sits in the box (1080p pixels). */
export type LineState = { o: number; dx: number; dy: number; s: number; sx: number; sy: number; origin: string; r: number; glow: number };

/**
 * Each of a text piece's lines at `t`, when steps take it line by line (null when none do):
 * each line has those steps at its own times and moves as the piece would, from where it sits.
 */
const linesOf = (piece: Piece, t: number, ctx: Ctx): LineState[] | null => {
  const lined = ctx.steps.filter((s) => s.piece === piece.id && s.byLine && canGoByLine(piece, s.move));
  if (!lined.length) return null;
  const n = wordLines(piece).length;
  const ats = lined.map((s) => lineTimes(s, ctx.times, n).at);
  const home = { cx: (piece.x + piece.w / 2) * ctx.fw, cy: (piece.y + piece.h / 2) * H };
  return Array.from({ length: n }, (_, i) => {
    // Their ids aren't any step's, so no time on the timeline applies to them: theirs is `at`.
    const steps = lined.map((s, k): Step => ({ ...s, id: `${s.id}~line${i}`, byLine: false, at: ats[k][i] }));
    const { st, extra } = stateOf(piece, t, { ...ctx, probe: undefined, line: { piece: piece.id, steps } });
    return { o: st.o, dx: st.cx - home.cx, dy: st.cy - home.cy + extra.dy, s: st.s * extra.s, sx: extra.sx, sy: extra.sy, origin: extra.origin, r: st.r + extra.r, glow: extra.glow };
  });
};

/** Every piece's state at `t`, for the template and the layout editor; `lines` when its words go line by line. */
export const piecesAt = (p: RebuiltProps, t: number) => {
  const ctx: Ctx = { pieces: p.pieces ?? [], steps: p.steps ?? [], times: p.itemTimes, depth: 0, fw: frameWidth(p) };
  return ctx.pieces.map((piece) => ({ piece, ...stateOf(piece, t, ctx), lines: linesOf(piece, t, ctx) }));
};

/** About how long a step takes, without working out where it goes (a fall as if a third of the frame). */
export const stepLength = (s: Step) =>
  typeof s.seconds === "number" ? s.seconds : MOVES[s.move]?.seconds || (["fall", "drop-in", "fall-out"].includes(s.move) ? fallSeconds(H / 3, s.bounce ?? (s.move === "fall-out" ? "none" : "small")) : 0);

/** Where one step starts and ends, worked out as the template does (null if its piece is gone). */
export const stepPlaces = (p: RebuiltProps, stepId: string): StepPlaces | null => {
  const step = (p.steps ?? []).find((s) => s.id === stepId);
  const piece = (p.pieces ?? []).find((q) => q.id === step?.piece);
  if (!step || !piece) return null;
  // One that goes line by line is shown as if for the whole piece (its first line's places).
  const steps = (p.steps ?? []).map((s) => (s.id === stepId && s.byLine ? { ...s, byLine: false } : s));
  const ctx: Ctx = { pieces: p.pieces ?? [], steps, times: p.itemTimes, depth: 0, fw: frameWidth(p), probe: { id: stepId } };
  stateOf(piece, stepAt(step, p.itemTimes), ctx);
  return ctx.probe!.out ?? null;
};

/** How long a step takes, a fall's from how far it actually drops; one going line by line, from its first line's start to its last line's end. */
export const stepDuration = (p: RebuiltProps, s: Step) => {
  const n = stepLines(s, p.pieces ?? []);
  if (!n) return lineDuration(p, s);
  const at = lineTimes(s, p.itemTimes, n).at;
  return Math.max(...at) - at[0] + lineDuration(p, s);
};

/** How long a step takes for one thing (a piece, or one of its lines). */
export const lineDuration = (p: RebuiltProps, s: Step) => {
  if (typeof s.seconds === "number" || !["fall", "drop-in", "fall-out"].includes(s.move)) return stepLength(s);
  const places = stepPlaces(p, s.id);
  if (!places) return stepLength(s);
  const drop = s.move === "drop-in" ? places.before.cy - (places.from?.cy ?? places.before.cy - H / 2) : (places.to?.cy ?? places.before.cy + H / 3) - places.before.cy;
  return fallSeconds(drop, s.bounce ?? (s.move === "fall-out" ? "none" : "small"));
};

/** When the last step ends, in seconds. */
export const stepsEnd = (p: RebuiltProps) => {
  const pieces = p.pieces ?? [];
  let end = 0;
  for (const s of p.steps ?? []) {
    if (!pieces.some((q) => q.id === s.piece) || !MOVES[s.move]) continue;
    end = Math.max(end, stepAt(s, p.itemTimes) + stepDuration(p, s));
  }
  return end;
};

/** A step's name on the timeline: "apple-3: fall"; one of its lines, "box: fade in, line 2". */
export const stepLabel = (s: Step, pieces: Piece[], line?: number) =>
  `${pieces.find((q) => q.id === s.piece)?.name ?? "?"}: ${MOVES[s.move]?.label.toLowerCase() ?? s.move}${line === undefined ? (stepLines(s, pieces) ? " line by line" : "") : `, line ${line + 1}`}`;

/**
 * A text piece split into one piece per line, each where its line sits and at the size the
 * words have now (`tops`: each paragraph's top, 1080p pixels from the box's top, as the page
 * measured them; worked out if not given). The first keeps the piece's id, so steps aimed at it
 * still work. Its steps go to every line: a step that went line by line becomes one for each
 * line at that line's time, and an entrance one line after another; the rest at their times.
 */
export const splitLines = (p: RebuiltProps, id: string, newId: () => string, tops?: number[]): Pick<RebuiltProps, "pieces" | "steps" | "itemTimes"> | null => {
  const pieces = p.pieces ?? [];
  const piece = pieces.find((q) => q.id === id);
  const lines = wordLines(piece);
  if (!piece || lines.length < 2) return null;
  const fw = frameWidth(p);
  const textScale = p.textScale ?? 1;
  const w = piece.w * fw;
  const h = piece.h * H;
  const { paras, size } = pieceText(piece, w, h, 1, textScale, p.colour ?? "", sharedSizes(pieces, 1, textScale, p.colour ?? "", fw)(piece));
  const lh = piece.lineHeight ?? 1.15;
  const gap = size * (piece.paraGap ?? 0.3);
  // Each paragraph's height as the sizing counts it: a box that high fits its words at this size, and no bigger.
  const heights = paras.map((t) => textLines(t, w, size) * size * lh);
  const worked: number[] = [];
  heights.forEach((_, i) => worked.push(i ? worked[i - 1] + heights[i - 1] + gap : 0));
  const total = worked[worked.length - 1] + heights[heights.length - 1];
  const lift = piece.role === "title" ? (h - total) / 2 : 0;
  const top = (i: number) => (tops && typeof tops[i] === "number" ? tops[i] : worked[i] + lift);
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  const taken = new Set(pieces.filter((q) => q.id !== id).map((q) => q.name));
  const nameOf = (i: number) => {
    let name = `${piece.name}-${i + 1}`;
    for (let k = 2; taken.has(name); k++) name = `${piece.name}-${i + 1}-${k}`;
    return name;
  };
  // They share a size, as words from one SmartArt do, so a preview's rounding can't set one apart.
  const group = piece.group ?? `lines-${piece.id}`;
  const made: Piece[] = lines.map((j, i) => {
    const { role: _r, about: _a, ...rest } = piece;
    return { ...rest, id: i ? newId() : piece.id, name: nameOf(i), text: paras[j], group, y: r4(piece.y + top(j) / H), h: r4((heights[j] + 1) / H) };
  });
  const times = { ...(p.itemTimes ?? {}) };
  const steps: Step[] = [];
  for (const s of p.steps ?? []) {
    if (s.piece !== id) {
      steps.push(s);
      continue;
    }
    const n = stepLines(s, pieces);
    const { byLine: _b, lineGap: _g, lineAts: _l, ...plain } = s;
    const ats = n ? lineTimes(s, p.itemTimes, n).at : null;
    const own = times[stepKey(s)];
    for (let i = 1; i < n; i++) delete times[lineKey(s, i)];
    const staggered = !n && MOVES[s.move]?.kind === "in";
    made.forEach((q, i) => {
      const at = ats ? ats[i] : staggered ? stepAt(s, p.itemTimes) + i * LINE_GAP : s.at;
      const step: Step = { ...plain, id: i ? newId() : s.id, piece: q.id, at: Math.round(at * 100) / 100 };
      steps.push(step);
      // A time dragged on the timeline stays with a step that keeps its time; the others now have theirs in `at`.
      if (ats || staggered) delete times[stepKey(step)];
      else if (own && i) times[stepKey(step)] = own;
    });
  }
  const at = pieces.indexOf(piece);
  return { pieces: [...pieces.slice(0, at), ...made, ...pieces.slice(at + 1)], steps, itemTimes: Object.keys(times).length ? times : null };
};

// ---- Drawing ----

/** A text piece's look in a box `w` × `h` (pixels at the size it's drawn), shared with the layout editor. */
export const pieceText = (piece: Piece, w: number, h: number, u: number, textScale: number, colour: string, cap?: number) => {
  const paras = (piece.text ?? "").split("\n");
  const max = (piece.role === "title" ? 72 : 44) * u * textScale * (piece.textSize ?? 1);
  // The longest word fits across the box too (capitals are wider), so none runs out of it.
  const longest = (piece.text ?? "").split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), "");
  const caps = longest.replace(/[^A-Za-z]/g, "").length ? longest.replace(/[^A-Z]/g, "").length / longest.replace(/[^A-Za-z]/g, "").length : 0;
  const wordFits = longest.length ? w / (longest.length * (0.52 + 0.14 * caps)) : max;
  const size = Math.max(
    12 * u,
    Math.min(fitText(paras, w, h, max, { lineHeight: piece.lineHeight ?? 1.15, gapEm: piece.paraGap ?? 0.3, min: 12 * u }), wordFits, cap === undefined ? Infinity : cap * (piece.textSize ?? 1)),
  );
  const style: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    justifyContent: piece.role === "title" ? "center" : "flex-start",
    textAlign: piece.align ?? "left",
    fontFamily: piece.font === "serif" ? FONT_SERIF : FONT_SANS,
    fontStyle: piece.italic ? "italic" : undefined,
    fontWeight: piece.bold ? 700 : (piece.weight ?? 400),
    ...(piece.balance ? ({ textWrap: "balance" } as React.CSSProperties) : {}),
    fontSize: size,
    lineHeight: piece.lineHeight ?? 1.15,
    color: piece.textColour ?? inkOf(colour),
  };
  return { paras, size, style };
};

/** A shape's words: inside it, clear of its edges, in its own colour, where the deck had them. */
export const shapeWords = (piece: Piece, w: number, h: number, u: number, textScale: number, colour: string, cap?: number) => {
  const padX = Math.min(w * 0.15, 14 * u);
  const padY = Math.min(h * 0.15, 8 * u);
  const k = wordsInset(piece.shape, w, h, piece.adj);
  // A flipped shape has its point on the other side.
  const [l, r] = piece.flip ? [k.r, k.l] : [k.l, k.r];
  const box = { l: l + padX, r: r + padX, t: k.t + padY, b: k.b + padY };
  const t = pieceText(piece, Math.max(1, w - box.l - box.r), Math.max(1, h - box.t - box.b), u, textScale, colour, cap);
  const style: React.CSSProperties = {
    ...t.style,
    position: "absolute",
    inset: `${box.t}px ${box.r}px ${box.b}px ${box.l}px`,
    justifyContent: piece.anchor === "top" ? "flex-start" : piece.anchor === "bottom" ? "flex-end" : "center",
    color: piece.textColour ?? inkOf(colour),
  };
  return { ...t, style };
};

/** A shape filling a box `w` × `h`, with its words. */
export const ShapeDrawing: React.FC<{ piece: Piece; w: number; h: number; u: number; textScale: number; colour: string; cap?: number }> = ({ piece, w, h, u, textScale, colour, cap }) => {
  const lw = piece.line ? Math.max(0.5, (piece.lineW ?? 2) * u) : 0;
  // The outline sits inside the box, so the shape is no bigger than the box.
  const d = shapePath(piece.shape, Math.max(1, w - lw), Math.max(1, h - lw), piece.adj, piece.path);
  const words = piece.text?.trim() ? shapeWords(piece, w, h, u, textScale, colour, cap) : null;
  return (
    <>
      <svg width={w} height={h} viewBox={`${-lw / 2} ${-lw / 2} ${w} ${h}`} style={{ position: "absolute", inset: 0, overflow: "visible", transform: piece.flip ? "scaleX(-1)" : undefined }}>
        <path d={d} fill={piece.fill ?? "none"} stroke={piece.line ?? "none"} strokeWidth={lw} strokeLinejoin="round" />
      </svg>
      {words && (
        <div style={words.style}>
          {words.paras.map((x, i) => (
            <div key={i} style={{ marginTop: i ? words.size * (piece.paraGap ?? 0.3) : 0 }}>{x || " "}</div>
          ))}
        </div>
      )}
    </>
  );
};

/**
 * The size words in each group share (a SmartArt's): the smallest any of them fits at, each at
 * its own text size of 1. A piece's own Text size then scales from there.
 */
export const sharedSizes = (pieces: Piece[], u: number, textScale: number, colour: string, fw = W) => {
  const least = new Map<string, number>();
  for (const q of pieces) {
    if (!q.group || !q.text?.trim()) continue;
    const plain = { ...q, textSize: 1 };
    const w = q.w * fw * u;
    const h = q.h * H * u;
    const size = q.kind === "shape" ? shapeWords(plain, w, h, u, textScale, colour).size : pieceText(plain, w, h, u, textScale, colour).size;
    least.set(q.group, Math.min(least.get(q.group) ?? Infinity, size));
  }
  return (q: Piece) => (q.group ? least.get(q.group) : undefined);
};

/** One line's own look, from where it sits among its words. */
const lineStyle = (l: LineState | undefined, u: number, glowColour: string): React.CSSProperties => {
  if (!l) return {};
  const glow = l.glow > 0.01 ? `drop-shadow(0 0 ${Math.round(28 * u * l.glow)}px ${glowColour}) drop-shadow(0 0 ${Math.round(10 * u * l.glow)}px ${glowColour})` : undefined;
  return {
    opacity: l.o,
    transform: `translate(${l.dx * u}px, ${l.dy * u}px) rotate(${l.r}deg) scale(${l.s * l.sx}, ${l.s * l.sy})`,
    transformOrigin: l.origin,
    filter: glow,
  };
};

const PieceView: React.FC<{ piece: Piece; st: State; extra: Extra; lines?: LineState[] | null; u: number; p: RebuiltProps; fw: number; cap?: number }> = ({ piece, st, extra, lines, u, p, fw, cap }) => {
  const w = piece.w * fw * u;
  const h = piece.h * H * u;
  if (st.o <= 0.001) return null;
  const glowColour = onWhite(p.colour) ? "rgba(245,184,43,0.95)" : "rgba(255,255,255,0.95)";
  const glow = extra.glow > 0.01 ? `drop-shadow(0 0 ${Math.round(28 * u * extra.glow)}px ${glowColour}) drop-shadow(0 0 ${Math.round(10 * u * extra.glow)}px ${glowColour})` : undefined;
  // In one colour (white, black, any), keeping its see-through.
  const tint = piece.kind === "picture" ? pieceTint(piece, p.colour) : null;
  const ink = tint ? tintUrl(tint) : undefined;
  const turn = (piece.rot ?? 0) + st.r + extra.r;
  const outer: React.CSSProperties = {
    position: "absolute",
    left: st.cx * u - w / 2,
    top: (st.cy + extra.dy) * u - h / 2,
    width: w,
    height: h,
    opacity: st.o,
    transform: `rotate(${turn}deg) scale(${st.s * extra.s * extra.sx}, ${st.s * extra.s * extra.sy})`,
    transformOrigin: extra.origin,
    filter: [glow, pieceShadow(piece, u)].filter(Boolean).join(" ") || undefined,
  };
  if (piece.kind === "shape") {
    return (
      <div style={outer}>
        <ShapeDrawing piece={piece} w={w} h={h} u={u} textScale={p.textScale} colour={p.colour} cap={cap} />
      </div>
    );
  }
  if (piece.kind === "text") {
    const { paras, size, style } = pieceText(piece, w, h, u, p.textScale, p.colour, cap);
    const lineOf = lines ? wordLines(piece) : [];
    return (
      <div style={{ ...outer, ...style }}>
        {paras.map((t, i) => (
          <div key={i} style={{ marginTop: i ? size * (piece.paraGap ?? 0.3) : 0, ...lineStyle(lines?.[lineOf.indexOf(i)], u, glowColour) }}>{t || " "}</div>
        ))}
      </div>
    );
  }
  if (!piece.src) return null;
  if (isBrandLogoSrc(piece.src))
    return (
      <div style={outer}>
        <BrandLogoPicture src={piece.src} colour={p.colour} assetBase={p.assetBase} style={{ transform: piece.flip ? "scaleX(-1)" : undefined, filter: ink }} />
      </div>
    );
  return (
    <div style={outer}>
      <Img
        src={`${p.assetBase}${piece.src}`}
        style={{ width: "100%", height: "100%", objectFit: "fill", transform: piece.flip ? "scaleX(-1)" : undefined, filter: ink, ...cropView(piece.crop) }}
      />
    </div>
  );
};

export const Rebuilt: React.FC<RebuiltProps> = (p) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const u = width / W;
  const t = frame / fps;
  const { enter, exit } = moves(frame, fps, durationInFrames, p.animation);
  const pieces = p.pieces ?? [];
  const steps = (p.steps ?? []).filter((s) => pieces.some((q) => q.id === s.piece) && MOVES[s.move]);
  const fw = frameWidth(p);
  const capOf = sharedSizes(pieces, u, p.textScale, p.colour, fw);
  useBeats([
    ...steps.flatMap((s): Beat[] => {
      const n = stepLines(s, pieces);
      if (n) {
        // One for each line, so each can be dragged.
        const len = lineDuration(p, s);
        const { chain, at } = lineTimes(s, p.itemTimes, n);
        return at.map((a, i) => ({ at: a, naturalAt: i ? chain[i] : s.at, ...(len > 0 ? { doneAt: a + len } : {}), label: short(stepLabel(s, pieces, i), 36), kind: "item", key: lineKey(s, i) }));
      }
      const at = stepAt(s, p.itemTimes);
      const len = stepDuration(p, s);
      return [{ at, naturalAt: s.at, ...(len > 0 ? { doneAt: at + len } : {}), label: short(stepLabel(s, pieces), 36), kind: "item", key: stepKey(s) }];
    }),
    ...outBeat(durationInFrames, fps, p.animation),
  ]);
  const drawn = piecesAt({ ...p, steps }, t).map(({ piece, st, extra, lines }) => <PieceView key={piece.id} piece={piece} st={st} extra={extra} lines={lines} u={u} p={p} fw={fw} cap={capOf(piece)} />);
  if (p.layout === "panel") {
    // The panel slides in and out with everything on it, as the Side panel does; moves stay
    // inside its sides.
    const panelW = fw * u;
    const side = p.side ?? "left";
    const offset = (1 - enter + exit) * panelW * (side === "left" ? -1 : 1);
    return (
      <AbsoluteFill>
        <TintFilters hexes={pieceTints(pieces, p.colour)} />
        <div style={{ position: "absolute", top: 0, bottom: 0, width: panelW, [side]: 0, translate: `${offset}px 0`, overflow: "hidden" }}>
          <BrandFill colour={p.colour} style={p.backgroundStyle} assetBase={p.assetBase} frameWidth={width} frameHeight={height} showWatermark={p.showWatermark} />
          {drawn}
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill>
      {p.backdrop !== "footage" && <BrandFill colour={p.colour} style={p.backgroundStyle} assetBase={p.assetBase} frameWidth={width} frameHeight={height} showWatermark={p.showWatermark} />}
      <TintFilters hexes={pieceTints(pieces, p.colour)} />
      <AbsoluteFill style={{ opacity: enter * (1 - exit) }}>{drawn}</AbsoluteFill>
    </AbsoluteFill>
  );
};

