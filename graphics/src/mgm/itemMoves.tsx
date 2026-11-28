// One move for a graphic's items (plan-animation.md, A): each item comes in by the same move
// and goes by the same move, one after another. The moves are the Slide Rebuilder's own, worked
// out by its code: each item is a piece on a frame of its own (the side panel, say) with two steps.
import type React from "react";
import { type MoveId, MOVES, piecesAt, type Piece, type RebuiltProps, type Side, type Step, stepDuration } from "./rebuilt";

export type Edge = "bottom" | "top" | "left" | "right" | "centre";
export type ItemMoves = {
  in: MoveId;
  from?: Side | Edge; // fly in: a side or corner; grow in: an edge or the middle
  out: MoveId;
  to?: Side | Edge; // fly out: a side or corner; shrink out: an edge or the middle
};

/** The moves an item can come in and go by (emphasis and moves to places are for the Slide Rebuilder). */
export const ITEM_IN: MoveId[] = ["fade-in", "fly-in", "pop-in", "grow-in", "drop-in", "glide-in"];
export const ITEM_OUT: MoveId[] = ["fade-out", "fly-out", "pop-out", "shrink-out", "fall-out"];
export const EDGES: Edge[] = ["centre", "bottom", "top", "left", "right"];
export const DEFAULT_ITEM_MOVES: ItemMoves = { in: "grow-in", from: "centre", out: "shrink-out", to: "centre" };

/** Whether a move takes a side or corner (fly), or an edge (grow, shrink). */
export const takesSide = (m: MoveId) => m === "fly-in" || m === "fly-out";
export const takesEdge = (m: MoveId) => m === "grow-in" || m === "shrink-out";

const W = 1920;
const H = 1080;
type Box = { x: number; y: number; w: number; h: number };

const valid = (m: ItemMoves | null | undefined): ItemMoves => ({
  ...DEFAULT_ITEM_MOVES,
  ...m,
  in: m && ITEM_IN.includes(m.in) ? m.in : DEFAULT_ITEM_MOVES.in,
  out: m && ITEM_OUT.includes(m.out) ? m.out : DEFAULT_ITEM_MOVES.out,
});

/** The item as a piece, and its two steps, on a frame of `fw`×`fh` (the box is in its pixels). */
const asSteps = (moves: ItemMoves, box: Box, fw: number, fh: number, inAt: number, outAt: number | null) => {
  const m = valid(moves);
  const piece: Piece = { id: "item", name: "item", kind: "picture", x: box.x / fw, y: box.y / fh, w: box.w / fw, h: box.h / fh };
  const side = (v: ItemMoves["from"], dflt: Side | Edge) => (v ?? dflt) as Step["from"];
  const inStep: Step = { id: "in", piece: "item", move: m.in, at: inAt };
  if (takesSide(m.in)) inStep.from = side(m.from && m.from !== "centre" ? m.from : undefined, "bottom");
  if (takesEdge(m.in)) inStep.from = side(m.from && !String(m.from).includes("-") ? m.from : undefined, "centre");
  const outStep: Step = { id: "out", piece: "item", move: m.out, at: outAt ?? Infinity };
  if (takesSide(m.out)) outStep.to = (m.to && m.to !== "centre" ? m.to : "bottom") as Side;
  if (takesEdge(m.out)) outStep.to = m.to && !String(m.to).includes("-") ? (m.to as Edge) : "centre";
  const props = { pieces: [piece], steps: outAt === null ? [inStep] : [inStep, outStep] } as RebuiltProps;
  return { props, inStep, outStep };
};

/**
 * When each item goes: it finishes going just as the next comes in, or, if the gap's too short
 * for both, as soon as it's in. The last stays (null).
 */
export const itemOutTimes = (moves: ItemMoves, inAt: number[], box: (i: number) => Box, fw: number, fh: number) =>
  inAt.map((at, i) => {
    if (i === inAt.length - 1) return null;
    const { props, inStep, outStep } = asSteps(moves, box(i), fw, fh, at, at + 60);
    const inEnd = at + stepDuration(props, inStep);
    return Math.max(inEnd, inAt[i + 1] - stepDuration(props, outStep));
  });

/** When an item has gone for good (its out move's end), for not drawing it after. */
export const itemGoneAt = (moves: ItemMoves, box: Box, fw: number, fh: number, inAt: number, outAt: number | null) => {
  if (outAt === null) return Infinity;
  const { props, outStep } = asSteps(moves, box, fw, fh, inAt, outAt);
  return outAt + stepDuration(props, outStep);
};

/**
 * How an item looks at `t` seconds: its opacity and a transform from its own place, for a box at
 * `box` on a frame of `fw`×`fh` pixels (both in the same units as the style). The style goes on
 * the box itself, or on an element whose top-left is at `el` (the whole frame, say).
 */
export const itemMoveStyle = (moves: ItemMoves, box: Box, fw: number, fh: number, inAt: number, outAt: number | null, t: number, el?: { x: number; y: number }): React.CSSProperties => {
  const { props } = asSteps(moves, box, fw, fh, inAt, outAt);
  const [{ piece, st, extra }] = piecesAt(props, t);
  const home = { cx: (piece.x + piece.w / 2) * W, cy: (piece.y + piece.h / 2) * H };
  const dx = ((st.cx - home.cx) * fw) / W;
  const dy = ((st.cy + extra.dy - home.cy) * fh) / H;
  return {
    opacity: st.o,
    transform: `translate(${dx}px, ${dy}px) rotate(${st.r + extra.r}deg) scale(${st.s * extra.s * extra.sx}, ${st.s * extra.s * extra.sy})`,
    transformOrigin: el ? originIn(extra.origin, box, el) : extra.origin,
  };
};

/** A transform origin given as percentages of the box, in pixels from an element at `el`. */
const originIn = (origin: string, box: Box, el: { x: number; y: number }) => {
  const [ox, oy] = origin.split(" ").map((v) => parseFloat(v) / 100);
  return `${box.x - el.x + ox * box.w}px ${box.y - el.y + oy * box.h}px`;
};

/** A move's name in the form. */
export const moveLabel = (m: MoveId) => MOVES[m]?.label ?? m;
