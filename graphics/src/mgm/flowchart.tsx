// Flowchart: a single line of steps in boxes joined by straight arrows, across or
// down, full screen or on a side panel. Each step has its box words, and can have
// words under it (across) or beside it (down), and words on the arrow out of it.
// Build: box by box, each arrow drawing just before the box it leads to.
// Highlight: everything on screen, then a highlight moves on (or stays lit) box by box.
// Each step comes a wait after the one before, like timeline points, so markers
// drag and Resolve markers time them the same way. See docs/archive/flowchart-brief.md.
import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, itemBeat, itemLeft, itemUntil, leaving, short, useBeats } from "./beats";
import { colourById, type CommonProps, EASE_IN_OUT, EASE_OUT, edgeOf, fitText, FONT_SANS, inkOf, ramp, TitleLines, wrapText, type Animation } from "./shared";
import { type Area, areaTitle, type Layout, LayoutFrame, overFootage, panelOrFull, rise } from "./layouts";
import { closeTo, textOnBox } from "./colours";

export type FlowStep = {
  text: string;
  note?: string; // under the box (across) or beside it (down)
  arrow?: string; // on the arrow out of this step, to the next
  wait?: number | null; // seconds after the step before (the first: after the start)
};

export type FlowchartProps = CommonProps & {
  title?: string;
  steps?: FlowStep[];
  direction?: "across" | "down"; // always down on a side panel
  play?: "build" | "highlight";
  highlight?: "moves" | "stays"; // one box lit at a time, or each stays lit
  boxStyle?: "solid" | "outline";
  boxColour?: string; // hex; white if unset
  arrowColour?: string; // hex; white if unset
  highlightColour?: string; // hex; orange if unset
  card?: string | null; // a card colour, with a shadow, or none (straight onto the background)
  stagger?: number; // the usual wait between steps
  animation?: Animation;
  layout?: Layout; // full screen (422 HQ) or a side panel (4444)
  side?: "left" | "right";
  panelWidthPct?: number;
};

export const MAX_ACROSS = 6;
export const MAX_DOWN = 8;
const FIRST = 0.4; // the first step comes this long after the content can start
const ARROW_DRAW = 0.3; // an arrow draws over this, ending as its box comes in
const GLOW = 0.25; // a highlight fades over this
export const DEFAULT_HIGHLIGHT = "#F28C28";

export const flowSteps = (p: Pick<FlowchartProps, "steps">) => (p.steps ?? []).filter((s) => (s.text ?? "").trim() || (s.note ?? "").trim());
/** Each shown step's place in `steps`, counting empty ones: its beat and its times go by that, as the form's do. */
const flowPlaces = (p: Pick<FlowchartProps, "steps">) => (p.steps ?? []).flatMap((s, k) => ((s.text ?? "").trim() || (s.note ?? "").trim() ? [k] : []));
export const flowDirection = (p: Pick<FlowchartProps, "direction" | "layout">) => (panelOrFull(p.layout) === "panel" ? "down" : (p.direction ?? "across"));

/** When each step comes in (or is lit), in seconds from the content's start. */
export const flowTimes = (p: Pick<FlowchartProps, "steps" | "stagger">) => {
  const stagger = p.stagger ?? 1.2;
  const at: number[] = [];
  flowSteps(p).forEach((s, i) => at.push((i ? at[i - 1] : FIRST) + (s.wait ?? (i ? stagger : 0))));
  return at;
};

/** How long the flowchart takes, from the graphic's start, with time to read the last step. */
export const flowchartSeconds = (p: Pick<FlowchartProps, "steps" | "stagger" | "title">) => {
  const at = flowTimes(p);
  return 0.3 + ((p.title ?? "").trim() ? 0.3 : 0) + (at.length ? at[at.length - 1] : 0) + 2.5;
};

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** An arrow from (x0, y0) to (x1, y1), drawn up to `t` (0–1), with its head once it's there. */
const Arrow: React.FC<{ x0: number; y0: number; x1: number; y1: number; t: number; colour: string; u: number }> = ({ x0, y0, x1, y1, t, colour, u }) => {
  if (t <= 0) return null;
  const head = 18 * u;
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  // The shaft stops short of the tip, so its square end doesn't poke past the head.
  const ex = x0 + (x1 - x0 - ux * head * 0.6) * t;
  const ey = y0 + (y1 - y0 - uy * head * 0.6) * t;
  const tipX = x0 + (x1 - x0) * t;
  const tipY = y0 + (y1 - y0) * t;
  const w = Math.max(2, 5 * u);
  const px = -uy * head * 0.6;
  const py = ux * head * 0.6;
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width={1} height={1}>
      <line x1={x0} y1={y0} x2={ex} y2={ey} stroke={colour} strokeWidth={w} />
      <polygon points={`${tipX},${tipY} ${tipX - ux * head + px},${tipY - uy * head + py} ${tipX - ux * head - px},${tipY - uy * head - py}`} fill={colour} />
    </svg>
  );
};

type Box = { x: number; y: number; w: number; h: number };

const FlowContent: React.FC<{ p: FlowchartProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const { u } = area;
  const s = p.textScale;
  const steps = flowSteps(p);
  const places = flowPlaces(p);
  const n = steps.length;
  const across = flowDirection(p) === "across";
  const brand = colourById(p.colour).hex;

  // On a card, everything sits inside it; the card's colour sets the words around the boxes.
  const card = p.card ?? null;
  const cardPad = card ? 50 * u : 0;
  const title = (p.title ?? "").trim();
  const head = areaTitle(title, area, s, 44);
  const titleAt = itemAt(p.itemTimes, "title", area.start);
  const top = head.h + cardPad;
  const w = area.width - 2 * cardPad;
  const h = area.height - head.h - 2 * cardPad;

  // White if unset, or black on White.
  const boxColour = p.boxColour ?? inkOf(p.colour);
  const arrowColour = p.arrowColour ?? inkOf(p.colour);
  const lit = p.highlightColour ?? DEFAULT_HIGHLIGHT;
  const solid = (p.boxStyle ?? "solid") === "solid";
  const ground = card ?? brand; // what the boxes, arrows and words sit on
  const aside = card ? textOnBox(card, brand) : inkOf(p.colour); // words beside the boxes and on the arrows
  const boxText = (fill: string | null) => (fill ? textOnBox(fill, brand) : aside);
  // Words on the highlight: white, as in the team's examples, unless it's very pale.
  const litText = (() => {
    const [r, g, b] = [1, 3, 5].map((j) => parseInt(lit.slice(j, j + 2), 16));
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.78 ? textOnBox(lit, brand) : "#FFFFFF";
  })();

  const hasNotes = steps.some((q) => (q.note ?? "").trim());
  const hasArrowWords = steps.slice(0, -1).some((q) => (q.arrow ?? "").trim());
  const noteSize = Math.round(28 * u * s);
  const arrowSize = Math.round(26 * u * s);

  // Where each box goes, the arrows between them, and the words around them.
  const boxes: Box[] = [];
  let boxSize = 0;
  let noteBox: (i: number) => Box;
  let arrowWordsBox: (i: number) => Box;
  let arrowLine: (i: number) => [number, number, number, number];
  if (across) {
    const gap = hasArrowWords ? Math.max(150 * u, Math.min(240 * u, w * 0.12)) : 90 * u;
    const bw = n ? (w - gap * Math.max(0, n - 1)) / n : w;
    const padX = 18 * u;
    const bh = Math.min(240 * u, h * 0.4);
    boxSize = Math.min(Math.round(40 * u * s), ...steps.map((q) => fitText([q.text || " "], bw - 2 * padX, bh - 30 * u, 40 * u * s, { lineHeight: 1.15, gapEm: 0, min: 12 })));
    const noteLines = Math.max(0, ...steps.map((q) => ((q.note ?? "").trim() ? wrapText(q.note!, bw, noteSize).length : 0)));
    const notesH = hasNotes ? noteLines * noteSize * 1.25 + 24 * u : 0;
    const wordsH = hasArrowWords ? Math.max(...steps.slice(0, -1).map((q) => ((q.arrow ?? "").trim() ? wrapText(q.arrow!, gap - 20 * u, arrowSize).length : 0))) * arrowSize * 1.2 + 16 * u : 0;
    const blockH = wordsH + bh + notesH;
    const y0 = top + Math.max(0, (h - blockH) / 2) + wordsH;
    for (let i = 0; i < n; i++) boxes.push({ x: i * (bw + gap), y: y0, w: bw, h: bh });
    noteBox = (i) => ({ x: boxes[i].x, y: y0 + bh + 24 * u, w: bw, h: notesH });
    arrowLine = (i) => [boxes[i].x + bw + 12 * u, y0 + bh / 2, boxes[i + 1].x - 12 * u, y0 + bh / 2];
    arrowWordsBox = (i) => ({ x: boxes[i].x + bw + 10 * u, y: y0 + bh / 2 - 16 * u - wordsH, w: gap - 20 * u, h: wordsH });
  } else {
    // Boxes on the right; notes and arrow words on the left, level with what they belong to.
    const words = hasNotes || hasArrowWords;
    const leftW = words ? Math.min(w * 0.42, 560 * u) : 0;
    const colGap = words ? Math.max(30 * u, Math.min(w * 0.05, 60 * u)) : 0;
    const bw = Math.min(w - leftW - colGap, 700 * u);
    // The words and boxes together, centred.
    const x0 = (w - leftW - colGap - bw) / 2;
    const bx = x0 + leftW + colGap;
    const gap = hasArrowWords ? 110 * u : 70 * u;
    const bh = n ? Math.min(150 * u, (h - gap * Math.max(0, n - 1)) / n) : 0;
    const blockH = n * bh + Math.max(0, n - 1) * gap;
    const y0 = top + Math.max(0, (h - blockH) / 2);
    const padX = 22 * u;
    boxSize = Math.min(Math.round(38 * u * s), ...steps.map((q) => fitText([q.text || " "], bw - 2 * padX, bh - 20 * u, 38 * u * s, { lineHeight: 1.15, gapEm: 0, min: 12 })));
    for (let i = 0; i < n; i++) boxes.push({ x: bx, y: y0 + i * (bh + gap), w: bw, h: bh });
    noteBox = (i) => ({ x: x0, y: boxes[i].y, w: leftW, h: bh });
    // With words on the arrows, the arrows run near the boxes' left, by their words.
    const ax = hasArrowWords ? bx + Math.min(bw * 0.15, 60 * u) : bx + bw / 2;
    arrowLine = (i) => [ax, boxes[i].y + bh + 10 * u, ax, boxes[i + 1].y - 10 * u];
    arrowWordsBox = (i) => ({ x: x0, y: boxes[i].y + bh, w: leftW, h: gap });
  }

  // When each step comes in (build) or is lit (highlight), and when everything appears (highlight).
  const start = area.start + (title ? 0.3 : 0);
  const at = flowTimes(p).map((x) => start + x);
  const stepKey = (i: number) => `fc:step:${places[i]}`;
  const stepAt = (i: number) => at[i];
  const left = (i: number) => itemLeft(p.itemTimes, stepKey(i), frame, fps);
  const build = (p.play ?? "build") === "build";
  const allIn = ramp(frame, fps, start, 0.5);
  const show = (i: number, delay = 0) => (build ? leaving(rise(ramp(frame, fps, stepAt(i) + delay, 0.4), u, 16), left(i)) : { opacity: allIn * left(i) });
  const pop = (i: number) => (build ? interpolate(t, [stepAt(i) - 0.05, stepAt(i) + 0.3], [0.85, 1], { ...clamp, easing: EASE_OUT }) : 1);
  const arrowT = (i: number) => (build ? interpolate(t, [stepAt(i + 1) - ARROW_DRAW, stepAt(i + 1)], [0, 1], { ...clamp, easing: EASE_IN_OUT }) : allIn);
  // An arrow goes with the step it leads to.
  const arrowFade = (i: number) => left(i + 1);
  // How lit each box is (0–1): from its time, until the next is lit (moves on) or for good (stays lit).
  const glow = (i: number) => {
    if (build) return 0;
    const on = interpolate(t, [stepAt(i), stepAt(i) + GLOW], [0, 1], clamp);
    if ((p.highlight ?? "moves") === "stays" || i === n - 1) return on;
    return on * interpolate(t, [stepAt(i + 1), stepAt(i + 1) + GLOW], [1, 0], clamp);
  };
  const mix = (a: string, b: string, k: number) => {
    const ca = [1, 3, 5].map((j) => parseInt(a.slice(j, j + 2), 16));
    const cb = [1, 3, 5].map((j) => parseInt(b.slice(j, j + 2), 16));
    return `rgb(${ca.map((v, j) => Math.round(v + (cb[j] - v) * k)).join(",")})`;
  };

  useBeats([
    ...(title ? [{ at: titleAt, label: short(title), kind: "note", ...itemBeat(p.itemTimes, "title") } as Beat] : []),
    ...steps.map(
      (q, i): Beat => ({ at: stepAt(i), label: short(q.text || q.note || `Step ${places[i] + 1}`), kind: "item", id: `step${places[i]}`, endKey: stepKey(i), until: itemUntil(p.itemTimes, stepKey(i)) }),
    ),
  ]);

  return (
    <div style={{ position: "relative", width: area.width, height: area.height, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
      <TitleLines lines={head.lines} size={head.size} style={{ ...leaving(rise(ramp(frame, fps, titleAt, 0.6), u), itemLeft(p.itemTimes, "title", frame, fps)) }} />
      {card && (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: head.h,
            width: area.width,
            height: area.height - head.h,
            background: card,
            borderRadius: 18 * u,
            boxShadow: `0 ${18 * u}px ${60 * u}px rgba(0,0,0,0.45)`,
            opacity: ramp(frame, fps, start - 0.2, 0.5),
          }}
        />
      )}
      <div style={{ position: "absolute", left: cardPad, top: 0, width: w, height: area.height }}>
        {steps.slice(0, -1).map((q, i) => {
          const [x0, y0, x1, y1] = arrowLine(i);
          const words = (q.arrow ?? "").trim();
          const wb = arrowWordsBox(i);
          return (
            <React.Fragment key={`a${i}`}>
              <div style={{ position: "absolute", inset: 0, opacity: arrowFade(i) }}>
                <Arrow x0={x0} y0={y0} x1={x1} y1={y1} t={arrowT(i)} colour={arrowColour} u={u} />
              </div>
              {words && (
                <div
                  style={{
                    position: "absolute",
                    left: wb.x,
                    top: wb.y,
                    width: wb.w,
                    height: wb.h,
                    display: "flex",
                    alignItems: across ? "flex-end" : "center",
                    justifyContent: across ? "center" : "flex-end",
                    textAlign: across ? "center" : "right",
                    fontSize: arrowSize,
                    lineHeight: 1.2,
                    fontStyle: "italic",
                    color: aside,
                    opacity: 0.9,
                    ...(build ? leaving(rise(ramp(frame, fps, stepAt(i + 1) - ARROW_DRAW, 0.4), u, 10), left(i + 1)) : { opacity: 0.9 * allIn * left(i + 1) }),
                  }}
                >
                  {words}
                </div>
              )}
            </React.Fragment>
          );
        })}
        {steps.map((q, i) => {
          const b = boxes[i];
          const g = glow(i);
          const base = solid ? boxColour : null;
          const fill = g > 0 ? (base ? mix(base, lit, g) : mix(ground, lit, g)) : base;
          const textColour = g > 0.5 ? litText : boxText(base);
          const edged = solid && closeTo(boxColour, ground);
          const note = (q.note ?? "").trim();
          const nb = noteBox(i);
          return (
            <React.Fragment key={i}>
              <div
                style={{
                  position: "absolute",
                  left: b.x,
                  top: b.y,
                  width: b.w,
                  height: b.h,
                  boxSizing: "border-box",
                  borderRadius: 16 * u,
                  background: fill ?? undefined,
                  border: solid ? (edged ? `${Math.max(2, 3 * u)}px solid ${edgeOf(p.colour)}` : undefined) : `${Math.max(2, 4 * u)}px solid ${g > 0 ? mix(boxColour, lit, g) : boxColour}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  textAlign: "center",
                  padding: `0 ${18 * u}px`,
                  fontSize: boxSize,
                  fontWeight: 700,
                  lineHeight: 1.15,
                  color: textColour,
                  scale: `${pop(i)}`,
                  ...show(i),
                }}
              >
                {q.text}
              </div>
              {note && (
                <div
                  style={{
                    position: "absolute",
                    left: nb.x,
                    top: nb.y,
                    width: nb.w,
                    height: across ? undefined : nb.h,
                    display: across ? "block" : "flex",
                    alignItems: "center",
                    justifyContent: "flex-end",
                    textAlign: across ? "center" : "right",
                    fontSize: noteSize,
                    lineHeight: 1.25,
                    color: aside,
                    ...show(i, 0.15),
                  }}
                >
                  {note}
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

export const Flowchart: React.FC<FlowchartProps> = (p) => {
  const q = { ...p, direction: flowDirection(p) };
  return (
    <LayoutFrame {...q} layout={panelOrFull(p.layout)} footage={overFootage({ ...p, layout: panelOrFull(p.layout) })}>
      {(area) => <FlowContent p={q} area={area} />}
    </LayoutFrame>
  );
};
