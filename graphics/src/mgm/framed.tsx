// Text ("framed" inside the app, its first name): words over footage (alpha) or on the
// brand background. `style` is how they come in: corners that fly out to frame them, a
// box, a rule, two lines that part, an underline, a sweeping block, a focus or a
// typewriter; or Kinetic text's word by word, slam and marks last (kinetic.tsx draws those).
// `kind` is what they are: a statement (with an optional fixed second line of a coloured
// tag and a white bar), a key term and its definition, a question and its answer, or a
// section title. Up to six lines of that kind can follow one another (`more`): each rolls
// in over the one before, or with `arrange: "stacked"` they build up, one under another, in
// the one frame. The small line above is shared; a definition or answer shows with one line
// only. Before 14 Nov 2026 only statements had more than one: a line with no `kind` (which
// the form now sets on every line it adds) shows only on a statement graphic, as then.
import React, { useEffect, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, Img, interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, itemBeat, type ItemTimes, itemLeft, itemUntil, markedStart, outBeat, short, useBeats } from "./beats";
import { textOnBox } from "./colours";
import { edgeOfText, hollowStyle, Kinetic, type KineticProps, type KineticStyle, MAX_STATEMENTS, type Mark, type MoreStatement, NO_EDGE, parseKinetic } from "./kinetic";
import { accentOf, type Animation, BrandFill, colourById, type CommonProps, darkInk, inkOf, EASE_IN, EASE_IN_OUT, EASE_OUT, FONT_SANS, fontSans, hasIn, hasOut, useNaturalSizes } from "./shared";
import { framedIsOverlay } from "./graphicTypes.mjs";

export type FramedBackdrop = "footage" | "brand";
// Across and down: any of the nine places on the screen.
export type FramedPlace = "topLeft" | "topCenter" | "topRight" | "centerLeft" | "center" | "centerRight" | "lowerLeft" | "lowerCenter" | "lowerRight";
export type ShapeStyle = "corners" | "box" | "side" | "split" | "underline" | "block" | "plain" | "focus" | "typewriter" | "stack";
export type TextStyle = ShapeStyle | KineticStyle;
export type TextKind = "statement" | "keyTerm" | "question" | "section";

/** A line after the first. `kind` only says it was added since every kind could have several (14 Nov 2026). */
export type TextItem = MoreStatement & { kind?: TextKind };

/**
 * Every line, first to last, all of the graphic's kind. The small line above is the first's (shared); a definition or
 * answer shows only when there's one line. A line with no `kind` is from before 14 Nov 2026, when only statements had
 * more than one: on another kind it's empty, keeping its place, as it was hidden then.
 */
export const textItems = (p: Pick<FramedProps, "text" | "kind" | "eyebrow" | "detail" | "more">) => {
  const kind = (p.kind ?? "statement") as TextKind;
  const lines = [{ text: p.text ?? "", wait: undefined as number | null | undefined, at: undefined as number | null | undefined }, ...(p.more ?? []).map((m) => (m.kind || kind === "statement" ? { ...m, text: m.text ?? "" } : { ...m, text: "" }))].slice(0, MAX_STATEMENTS);
  const several = lines.filter((l) => said(l.text)).length > 1;
  return lines.map((l, i) => ({ ...l, kind, eyebrow: i ? "" : (p.eyebrow ?? ""), detail: i || several ? "" : (p.detail ?? "") }));
};

/** Kinetic text's styles, which draw the words their own way. */
export const isKineticStyle = (s: string | undefined): s is KineticStyle => s === "words" || s === "slam" || s === "highlight";

export type FramedProps = CommonProps & {
  text: string;
  style?: TextStyle; // corners if unset
  kind?: TextKind; // statement if unset
  eyebrow?: string; // a question's or section's small line above the words
  detail?: string; // a key term's definition, or a question's answer, under the words
  detailDelay?: number; // seconds after the words are in that it comes
  pace?: number; // typewriter: seconds a letter; stack: seconds between lines (Kinetic's styles: as in kinetic.tsx)
  stackMove?: "up" | "left" | "right"; // stack: how each line reveals (rises up if unset, or draws on from left/right)
  align?: "center" | "left"; // Kinetic's styles
  more?: TextItem[];
  between?: number; // seconds a statement stays once it's in, before the next rolls in (stacked: before the next comes in)
  arrange?: "inTurn" | "stacked"; // each rolls in over the one before (if unset), or they build up one under another
  tag?: string; // fixed second line: the coloured tag…
  bar?: string; // …and the white bar beside it
  barDelay?: number; // seconds after the words come in that the second line opens
  backdrop?: FramedBackdrop;
  place?: FramedPlace;
  mark?: Mark; // how starred words are marked
  textColour?: string | null; // the words (white if unset); starred words keep markColour
  cornerColour?: string | null; // the corners or lines (white if unset), or the block (the graphic's colour if unset)
  textEdge?: "none" | "outline" | "shadow"; // round the words and corners, to show up over footage (none if unset)
  edgeColour?: string | null; // black if unset
  edgeAmount?: number; // how strong the edge is (1 if unset)
  markColour?: string | null; // the word, box or line; empty is white
  tagColour?: string | null; // empty is the graphic's colour
  barColour?: string | null; // empty is white
  revealTimes?: (number | null)[] | null; // before 12 Nov 2026: [when the frame starts], from markers; now `itemTimes` `start`
  animation?: Animation;
  // Corners only: at the end the words go and the corners close in round a picture (a logo
  // or QR code), with an optional line of words under it. Its start is itemTimes.close.
  closePicture?: string | null;
  closeLine?: string | null;
  closeCard?: boolean; // a white card behind the picture (on if unset), so a QR code scans
  closeSize?: number; // the picture's size, relative to normal (1 if unset)
};

export { MAX_STATEMENTS };

const LINE = 1.15;
const STACK_LINE = 0.92;
const STACK_IN = 0.5;
const STACK_OUT = 0.35;
const STACK_NEXT = 0.25;
/** Default stagger between Stack lines when `pace` is unset (seconds). */
export const defaultStackPace = (rows: number) => Math.min(0.08, 0.3 / Math.max(1, rows));
export const stackLineKey = (itemIndex: number, row: number) => `stack:${itemIndex}:line:${row}`;
const MARK_PAD = 0.12; // a highlight's box, each side of the words, in ems
const KEEP_LINES = 0.6; // a statement keeps its lines as typed if they fit at this much of the usual size
const HOLD = 0.45; // the square holds this long before it opens
const OPEN = 0.55;
// How long after the start each style's words begin, and how long they take.
const WORDS: Record<ShapeStyle, { at: number; len: number }> = {
  corners: { at: 0.65, len: 0.2 },
  box: { at: 0.75, len: 0.25 },
  side: { at: 0.35, len: 0.75 },
  split: { at: 0.5, len: 0.4 },
  underline: { at: 0.4, len: 0.5 },
  block: { at: 0.38, len: 0.45 },
  plain: { at: 0.1, len: 0.4 },
  focus: { at: 0.1, len: 0.7 },
  typewriter: { at: 0.2, len: 0 },
  stack: { at: 0.1, len: 0.6 },
};
const LETTER = 0.045; // the typewriter's seconds a letter
const EYEBROW = 0.5; // a small line above, and a definition or answer below, relative to the words
const DETAIL = 0.56;
// The block: one smooth move, its front and then its back, with no stop in the middle.
const BLOCK_FRONT = 0.45;
const shapeOf = (s: TextStyle | undefined): ShapeStyle => (!s || isKineticStyle(s) ? "corners" : s);
const ROLL = 0.35;
const OPEN_LINE = 0.3; // the tag or bar: a thin line draws, then opens downward
const OUT = 0.8; // words go, corners close to the square, then they're gone
// Closing on a picture: the words go, the corners move to frame it, it comes in, then the line under it.
const CLOSE_WORDS = 0.3;
const CLOSE_MOVE = { at: 0.05, len: 0.6 };
const CLOSE_PICTURE = { at: 0.45, len: 0.45 };
const CLOSE_LINE = { at: 0.8, len: 0.4 };
const CLOSE_HOLD = 3; // how long the picture stays, by default, before the graphic goes

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const eased = (frame: number, fps: number, start: number, len: number, easing: (t: number) => number = EASE_OUT) =>
  interpolate(frame, [start * fps, (start + len) * fps], [0, 1], { ...clamp, easing });

// Real text widths: Canvas 2D cannot parse CSS var(--mgm-font-sans), so measure with the resolved fontSans() stack.
// A web font only loads once something uses it, and until then the page says its fonts are loaded
// while measuring in a fallback: so a width is kept only once its own face (for these letters) is
// in, and a face that isn't is loaded, for ShapedText to wait on and measure again (12 Dec 2026).
const widths = new Map<string, number>();
const loadingFaces = new Set<string>();
let fontWaits: Promise<unknown>[] = [];
let ctx: CanvasRenderingContext2D | null | undefined;
const widthOf = (text: string, weight: number, size: number) => {
  const family = fontSans();
  const face = `${weight} 100px ${family}`;
  let loaded = typeof document === "undefined" || !document.fonts || document.fonts.status === "loaded";
  if (loaded && typeof document !== "undefined" && document.fonts && text.trim() && !document.fonts.check(face, text)) {
    loaded = false;
    const want = `${face}|${text}`;
    if (!loadingFaces.has(want)) {
      loadingFaces.add(want);
      fontWaits.push(document.fonts.load(face, text).catch(() => []));
    }
  }
  const key = `${family}|${weight}|${text}`;
  let w = loaded ? widths.get(key) : undefined;
  if (w === undefined) {
    if (ctx === undefined) ctx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
    if (ctx) {
      ctx.font = `${weight} 100px ${family}`;
      w = ctx.measureText(text).width;
    } else w = text.length * 55;
    if (loaded) widths.set(key, w);
  }
  return (w * size) / 100;
};

type Run = { text: string; marked: boolean };

/** A line's words as plain and starred runs; words starred together are marked as one. */
const runsOf = (line: ReturnType<typeof parseKinetic>[number]): Run[] => {
  const runs: Run[] = [];
  line.forEach((w, i) => {
    const prev = runs[runs.length - 1];
    if (i && w.marked && prev?.marked) prev.text += ` ${w.text}`;
    else {
      if (i) runs.push({ text: " ", marked: false });
      runs.push({ text: w.text, marked: w.marked });
    }
    if (w.tail) runs.push({ text: w.tail, marked: false });
  });
  return runs;
};
const runsWidth = (runs: Run[], size: number, mark: Mark, weight = 400) =>
  runs.reduce((n, r) => n + widthOf(r.text, r.marked && mark === "bold" ? Math.max(700, weight) : weight, size) + (r.marked && mark === "highlight" ? 2 * MARK_PAD * size : 0), 0);

/** The words, with starred ones marked. `wipe` (0–1) brings a box or line in from the left. */
const Runs: React.FC<{ runs: Run[]; mark: Mark; colour?: string; onBox?: string; wipe?: number; boldWipe?: number; weight?: number }> = ({
  runs,
  mark,
  colour,
  onBox,
  wipe = 1,
  boldWipe = 1,
  weight = 400,
}) => (
  <>
    {runs.map((r, i) => {
      if (!r.marked) return <span key={i}>{r.text}</span>;
      // Bold / Hollow from the start, unless given a time: then plain text wipes over to the marked style.
      if (mark === "bold" || mark === "outline") {
        const markedStyle: React.CSSProperties =
          mark === "outline"
            ? hollowStyle(colour ?? "#FFFFFF")
            : { fontWeight: Math.max(700, weight), color: colour };
        return boldWipe >= 1 ? (
          <span key={i} style={markedStyle}>
            {r.text}
          </span>
        ) : (
          <span key={i} style={{ position: "relative", display: "inline-block" }}>
            <span style={{ ...(mark === "bold" ? { fontWeight: Math.max(700, weight) } : {}), visibility: "hidden" }}>{r.text}</span>
            <span style={{ position: "absolute", inset: 0, clipPath: `inset(0 0 0 ${boldWipe * 100}%)` }}>{r.text}</span>
            <span style={{ position: "absolute", inset: 0, ...markedStyle, clipPath: `inset(0 ${(1 - boldWipe) * 100}% 0 0)` }}>{r.text}</span>
          </span>
        );
      }
      const pad = mark === "highlight" ? `0 ${MARK_PAD}em` : undefined;
      return (
        <span key={i} style={{ position: "relative", display: "inline-block", padding: pad, ...(mark === "highlight" ? NO_EDGE : {}) }}>
          <span
            style={{
              position: "absolute",
              left: 0,
              width: `${wipe * 100}%`,
              background: colour,
              ...(mark === "underline" ? { bottom: 0, height: "0.075em", borderRadius: "0.04em" } : { top: "6%", bottom: "2%", borderRadius: "0.06em" }),
            }}
          />
          <span style={{ position: "relative" }}>{r.text}</span>
          {mark === "highlight" && <span style={{ position: "absolute", inset: 0, padding: pad, color: onBox, clipPath: `inset(0 ${(1 - wipe) * 100}% 0 0)` }}>{r.text}</span>}
        </span>
      );
    })}
  </>
);

const said = (s?: string | null) => !!s?.trim();

/** Whether an item has a definition or answer, and a small line above. */
const hasDetail = (it: { kind: TextKind; detail: string }) => (it.kind === "keyTerm" || it.kind === "question") && said(it.detail);
const hasEyebrow = (it: { kind: TextKind; eyebrow: string }) => (it.kind === "question" || it.kind === "section") && said(it.eyebrow);
/** Its own time's key: the first item's are "detail" (as before items), the others' carry their place. */
export const detailKey = (index: number) => (index ? `detail:${index}` : "detail");

/** When everything happens. Separate from the layout, so the form can use it too. */
export const framedTimes = (p: Pick<FramedProps, "text" | "more" | "between" | "tag" | "bar" | "barDelay" | "itemTimes" | "animation" | "style" | "kind" | "pace" | "detail" | "detailDelay" | "closePicture" | "eyebrow">) => {
  const style = shapeOf(p.style);
  const items = textItems(p);
  const kind = items[0].kind;
  const typing = style === "typewriter";
  const stacking = style === "stack";
  const letter = p.pace ?? LETTER;
  const lettersIn = (text: string) => text.replace(/\*/g, "").length * letter;
  const stackLen = (text: string) => {
    const rows = Math.max(1, parseKinetic(text.toUpperCase()).length);
    const step = p.pace !== undefined ? Math.max(0, p.pace) : defaultStackPace(rows);
    return p.pace !== undefined ? STACK_IN + (rows - 1) * step : WORDS.stack.len;
  };
  const own = markedStart(p.itemTimes);
  // With no in animation it's simply there, unless a marker sets when it starts.
  const animates = hasIn(p.animation) || typeof own === "number";
  const start = typeof own === "number" ? own : 0;
  const wordsIn = animates ? start + WORDS[style].at : 0;
  const wordsLen = typing ? lettersIn(p.text ?? "") : stacking ? stackLen(p.text ?? "") : WORDS[style].len;
  const tagAt = wordsIn + (typing ? wordsLen : 0) + (p.barDelay ?? 0.9);
  const barAt = said(p.tag) ? tagAt + OPEN_LINE : tagAt;
  const allIn = !animates ? 0 : said(p.tag) || said(p.bar) ? barAt + OPEN_LINE : wordsIn + wordsLen;
  // A small line just ahead of the words; a definition or an answer once they're in.
  const eyebrowAt = animates ? Math.max(start, wordsIn - 0.15) : 0;
  const delay = (k: TextKind) => p.detailDelay ?? (k === "question" ? 3 : 0.4);
  const detailAt = wordsIn + wordsLen + delay(kind);
  // Empty items are skipped, but keep their place for dragging their beat. Each one is done once
  // its words are in (and its answer, if it has one); the next follows after its wait.
  const list: { text: string; index: number; at: number; kind: TextKind; eyebrow: string; detail: string; detailAt: number; done: number }[] = [];
  items.forEach((s, index) => {
    if (!said(s.text)) return;
    const prev = list[list.length - 1];
    const after = prev ? prev.done + (s.wait ?? p.between ?? 1.7) : wordsIn;
    const at = prev && typeof s.at === "number" ? Math.max(prev.at, s.at) : after;
    const wordsDone = prev ? at + (stacking ? STACK_NEXT + stackLen(s.text) : ROLL + (typing ? lettersIn(s.text) : 0)) : allIn;
    const dAt = prev ? at + (stacking ? STACK_NEXT + stackLen(s.text) : ROLL + (typing ? lettersIn(s.text) : 0)) + delay(s.kind) : detailAt;
    list.push({ text: s.text, index, at, kind: s.kind, eyebrow: hasEyebrow(s) ? s.eyebrow.trim() : "", detail: hasDetail(s) ? s.detail.trim() : "", detailAt: dAt, done: Math.max(wordsDone, hasDetail(s) ? dAt + 0.4 : 0) });
  });
  const last = list.length ? list[list.length - 1].done : Math.max(allIn, hasDetail(items[0]) ? detailAt + 0.4 : 0);
  // Closing on a picture: once everything's in and has been read.
  const closing = style === "corners" && said(p.closePicture);
  return { animates, start, wordsIn, wordsLen, tagAt, barAt, eyebrowAt, detailAt, list, end: last, closing, closeAt: last + 1.5 };
};

/** About how long it takes: all in, plus a hold and the way out (and the closing picture, held). */
export const framedSeconds = (p: Parameters<typeof framedTimes>[0] & { itemTimes?: ItemTimes | null }) => {
  const t = framedTimes(p);
  const out = hasOut(p.animation) ? OUT : 0;
  return t.closing ? itemAt(p.itemTimes, "close", t.closeAt) + CLOSE_LINE.at + CLOSE_LINE.len + CLOSE_HOLD + out : t.end + 1.5 + out;
};

/** The whole graphic: Kinetic's styles draw themselves, on the brand background or over footage. */
export const Framed: React.FC<FramedProps> = (p) =>
  isKineticStyle(p.style) && textItems(p).slice(1).every((it) => it.kind === "statement" || !said(it.text)) ? <Kinetic {...(p as unknown as KineticProps)} /> : <ShapedText {...p} />;

const weightOf = (k: TextKind) => (k === "keyTerm" || k === "section" ? 700 : k === "question" ? 600 : 400);

const ShapedText: React.FC<FramedProps> = (p) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const [, setFontsReady] = useState(0);
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts || document.fonts.status === "loaded") return;
    let alive = true;
    void document.fonts.ready.then(() => alive && setFontsReady((n) => n + 1));
    return () => { alive = false; };
  }, []);
  // Faces that widthOf found weren't in yet: once they are, measure again (an export waits for it).
  useEffect(() => {
    if (!fontWaits.length) return;
    const these = fontWaits;
    fontWaits = [];
    const handle = delayRender("Loading the font to measure the words");
    void Promise.all(these).then(() => {
      setFontsReady((n) => n + 1);
      continueRender(handle);
    });
  });
  const u = width / 1920;
  const brand = !framedIsOverlay(p);
  const style = shapeOf(p.style);
  const stack = style === "stack";
  const lineHeight = stack ? STACK_LINE : LINE;
  const hex = colourById(p.colour).hex;
  // White words and shapes, and the brand colour for the tag and block; on the brand
  // background in White, black for both. Over footage they stay as they are.
  const ink = brand ? inkOf(p.colour) : "#FFFFFF";
  const accent = brand ? accentOf(p.colour) : hex;
  const mark = p.mark ?? (stack ? "outline" : "bold");
  const markColour = mark === "outline" ? (p.markColour ?? p.textColour ?? ink) : (p.markColour ?? ink);
  const onBox = textOnBox(markColour, hex);
  const tagHex = p.tagColour ?? accent;
  // The bar stays white with black words, so on White it still stands apart from the black tag.
  const barHex = p.barColour ?? "#FFFFFF";
  const times = framedTimes(p);
  const { animates, start, list, wordsLen } = times;
  // The first words, the second line and the marks can each have a time of their own.
  const wordsIn = itemAt(p.itemTimes, "say:0", times.wordsIn);
  const tagAt = itemAt(p.itemTimes, "tag", times.tagAt);
  const barAt = itemAt(p.itemTimes, "bar", times.barAt);
  const markOf = (i: number) => `mark:${i}`;

  // The words, and the largest size at which they fit.
  const startSize = (brand ? 92 : 64) * u * p.textScale * (stack ? 1.3 : 1);
  const padXOf = (s: number) => s * 0.62;
  const padYOf = (s: number) => s * 0.5;
  const roomX = (brand ? 0.76 : 0.84) * width;
  const roomY = 0.7 * height;
  // Words wrapped to `room`, measured in the font: as few lines as fit, then as even as those
  // lines allow, so the last isn't left with a word or two.
  const wrapTo = <T,>(line: T[], room: number, fits: (part: T[]) => number): T[][] => {
    const greedy = (r: number) => {
      const out: T[][] = [];
      let cur: T[] = [];
      for (const w of line) {
        if (cur.length && fits([...cur, w]) > r) {
          out.push(cur);
          cur = [w];
        } else cur = [...cur, w];
      }
      if (cur.length) out.push(cur);
      return out;
    };
    const most = greedy(room);
    if (most.length < 2) return most;
    let lo = Math.max(...most.map(fits)) / most.length;
    let hi = room;
    for (let k = 0; k < 12; k++) {
      const mid = (lo + hi) / 2;
      if (greedy(mid).length > most.length) lo = mid;
      else hi = mid;
    }
    return greedy(hi);
  };
  // Each item at size `s`: its rows (a statement's lines as typed unless they're long (`wrap`), anything
  // else wrapped to the room there is at that size), its weight, and its small line above and
  // definition or answer below.
  const build = (s: number, wrap = false) =>
    list.map((it) => {
      const rawText = stack ? it.text.toUpperCase() : it.text;
      const weight = stack ? 900 : weightOf(it.kind);
      const room = roomX - 2 * padXOf(s);
      const lines = parseKinetic(rawText);
      return {
        ...it,
        weight,
        rows: (it.kind === "statement" && !wrap ? lines : lines.flatMap((l) => wrapTo(l, room, (part) => runsWidth(runsOf(part), s, mark, weight)))).map(runsOf),
        detailRows: it.detail
          ? it.detail
              .split("\n")
              .flatMap((l) => wrapTo(l.split(/\s+/).filter(Boolean), room, (part) => widthOf(part.join(" "), 400, s * DETAIL)))
              .map((part) => part.join(" "))
          : [],
        detailOwn: itemAt(p.itemTimes, detailKey(it.index), it.detailAt),
      };
    });
  let statements = build(startSize);
  const single = textItems(p)[0].kind === "statement";
  const stacked = p.arrange === "stacked" && statements.length > 1;
  const eyebrowAt = itemAt(p.itemTimes, "eyebrow", times.eyebrowAt);
  const tagText = single && said(p.tag) ? p.tag!.trim() : "";
  const barRows = single && said(p.bar) ? parseKinetic(p.bar!.replace(/\n/g, " ")) : [];
  const barRuns = barRows.length ? runsOf(barRows[0]) : [];
  const hasSecond = !!tagText || barRuns.length > 0;
  const rowsNow = () => Math.max(0, ...statements.map((s) => s.rows.length));

  const contentWidth = (s: number) => {
    const boxPad = s * 0.2;
    const line = (tagText ? widthOf(tagText, 700, s) + 2 * boxPad : 0) + (barRuns.length ? runsWidth(barRuns, s, "bold") + 2 * boxPad : 0);
    return Math.max(
      s * 5,
      line,
      ...statements.map((st) => (st.eyebrow ? widthOf(st.eyebrow, 700, s * EYEBROW) : 0)),
      ...statements.flatMap((st) => st.detailRows.map((r) => widthOf(r, 400, s * DETAIL))),
      ...statements.flatMap((st) => st.rows.map((r) => runsWidth(r, s, mark, st.weight))),
    );
  };
  // Each item's parts, one above another.
  const itemEyebrowH = (s: number, st: (typeof statements)[number]) => (st.eyebrow ? s * EYEBROW * 1.2 + s * 0.14 : 0);
  const itemDetailH = (s: number, st: (typeof statements)[number]) => (st.detailRows.length ? st.detailRows.length * s * DETAIL * 1.25 + s * 0.2 : 0);
  const stackGap = (s: number) => s * 0.35;
  // Rolling over: one slot for the small lines, the rows' window, one slot for the answers, each as tall as the tallest.
  // Stacked: every item's parts, one under another.
  const eyebrowH = (s: number) => Math.max(0, ...statements.map((st) => itemEyebrowH(s, st)));
  const detailH = (s: number) => Math.max(0, ...statements.map((st) => itemDetailH(s, st)));
  const itemH = (s: number, st: (typeof statements)[number]) => itemEyebrowH(s, st) + st.rows.length * s * lineHeight + itemDetailH(s, st);
  const stackH = (s: number) => statements.reduce((a, st) => a + itemH(s, st), 0) + stackGap(s) * Math.max(0, statements.length - 1);
  const wordsH = (s: number) => (stacked ? stackH(s) : eyebrowH(s) + rowsNow() * s * lineHeight + detailH(s));
  const contentHeight = (s: number) => wordsH(s) + (hasSecond ? s * LINE + (rowsNow() ? s * 0.16 : 0) : 0);
  // The largest size the words fit at, wrapped afresh at each size (12 Dec 2026: they were wrapped
  // at the starting size and then shrunk, leaving long questions in a narrow column).
  let size = startSize;
  // A statement whose lines as typed would have to be small to fit is wrapped too (22 Dec 2026: until
  // then a long one was a single tiny line). One that only shrinks a little keeps its lines.
  const typedSize = startSize * Math.min(1, roomX / (Math.max(0, ...statements.filter((st) => st.kind === "statement").flatMap((st) => st.rows.map((r) => runsWidth(r, startSize, mark, st.weight)))) + 2 * padXOf(startSize)));
  const wrap = typedSize < KEEP_LINES * startSize / Math.max(1, p.textScale);
  if (wrap) statements = build(size, true);
  const fitsAt = (s: number) => contentWidth(s) + 2 * padXOf(s) <= roomX + 0.5 && contentHeight(s) + 2 * padYOf(s) <= roomY + 0.5;
  if (!fitsAt(size) && (wrap || statements.some((st) => st.kind !== "statement"))) {
    for (let s = startSize * 0.97; s > startSize * 0.25; s *= 0.97) {
      size = s;
      statements = build(s, wrap);
      if (fitsAt(s)) break;
    }
  }
  const rowCount = rowsNow();
  // Both grow in step with the size, so one correction is exact (lines typed as they are, too long for the room).
  size = Math.min(size, size * (roomX / (contentWidth(size) + 2 * padXOf(size))), size * (roomY / (contentHeight(size) + 2 * padYOf(size))));

  const padX = padXOf(size);
  const padY = padYOf(size);
  const w = contentWidth(size) + 2 * padX;
  const h = contentHeight(size) + 2 * padY;
  const place = brand ? "center" : (p.place ?? "center");
  const left = /Left$/.test(place) ? width * 0.07 : /Right$/.test(place) ? width * 0.93 - w : (width - w) / 2;
  const top = /^top/.test(place) ? height * 0.1 : /^lower/.test(place) ? height * 0.9 - h : (height - h) / 2;

  // Closing on a picture: where it goes (centred where the words were, kept on screen),
  // its shape (the picture's own, within limits), its card and the line under it.
  const closing = times.closing;
  const closeAt = itemAt(p.itemTimes, "close", times.closeAt);
  const closeUrl = closing ? `${p.assetBase}${p.closePicture}` : "";
  const [natural] = useNaturalSizes(closing ? [closeUrl] : []);
  const unit = (brand ? 0.34 : 0.28) * height * (p.closeSize ?? 1);
  const aspect = natural ? Math.min(3, Math.max(0.4, natural.w / natural.h)) : 1;
  const picH = Math.min(unit, (unit * 2.2) / aspect);
  const picW = picH * aspect;
  const cardOn = p.closeCard !== false;
  const cardPad = cardOn ? unit * 0.08 : 0;
  const frameMargin = Math.max(size * 0.3, unit * 0.1);
  const frameW = picW + 2 * cardPad + 2 * frameMargin;
  const frameH = picH + 2 * cardPad + 2 * frameMargin;
  const lineRuns = closing && said(p.closeLine) ? runsOf(parseKinetic(p.closeLine!.replace(/\n/g, " "))[0] ?? []) : [];
  const lineSize = Math.min(52 * u, Math.max(28 * u, size * 0.55)) * (brand ? 1.15 : 1);
  const lineGap = lineSize * 0.55;
  const groupH = frameH + (lineRuns.length ? lineGap + lineSize * 1.2 : 0);
  const pcx = Math.min(width * 0.95 - frameW / 2, Math.max(width * 0.05 + frameW / 2, left + w / 2));
  const groupTop = Math.min(height * 0.92 - groupH, Math.max(height * 0.08, top + h / 2 - groupH / 2));
  const pcy = groupTop + frameH / 2;
  const moved = closing ? eased(frame, fps, closeAt + CLOSE_MOVE.at, CLOSE_MOVE.len, EASE_IN_OUT) : 0;

  // The corners: draw on as a square, open, and at the end close and go.
  const end = (durationInFrames - 1) / fps;
  const outAt = end - OUT;
  const leaving = hasOut(p.animation);
  const drawn = animates ? eased(frame, fps, start, 0.2) : 1;
  const opened = animates ? eased(frame, fps, start + HOLD, OPEN) : 1;
  const closed = leaving ? eased(frame, fps, outAt + 0.1, 0.45, EASE_IN_OUT) : 0;
  const undrawn = leaving ? interpolate(frame, [(outAt + 0.55) * fps, end * fps], [0, 1], { ...clamp, easing: EASE_IN }) : 0;
  const openness = opened * (1 - closed);
  const arm = size * 0.7;
  const thick = Math.max(3 * u, size * 0.06);
  const square = arm * 2.1;
  // Framing the words, or moving to frame the closing picture.
  const frameNowW = w + (frameW - w) * moved;
  const frameNowH = h + (frameH - h) * moved;
  const boxW = square + (frameNowW - square) * openness;
  const boxH = square + (frameNowH - square) * openness;
  const armNow = arm * drawn * (1 - undrawn);
  const cx = left + w / 2 + (pcx - (left + w / 2)) * moved;
  const cy = top + h / 2 + (pcy - (top + h / 2)) * moved;

  // Words, tag and bar all leave together before the corners close.
  // (The block wipes them away itself; the side rule's slide back behind it first.)
  // Closing on a picture, they go first, and the picture leaves at the end instead.
  const goes = closing
    ? eased(frame, fps, closeAt, CLOSE_WORDS)
    : !leaving
      ? 0
      : style === "block"
        ? 0
        : style === "stack"
          ? eased(frame, fps, outAt + 0.45, 0.3)
          : style === "side"
            ? eased(frame, fps, outAt + 0.3, 0.15)
            : eased(frame, fps, outAt, 0.2);
  const pictureIn = closing ? eased(frame, fps, closeAt + CLOSE_PICTURE.at, CLOSE_PICTURE.len) : 0;
  const lineIn = closing ? eased(frame, fps, closeAt + CLOSE_LINE.at, CLOSE_LINE.len) : 0;
  const pictureLeft = (leaving ? 1 - eased(frame, fps, outAt, 0.25) : 1) * itemLeft(p.itemTimes, "close", frame, fps);
  // An even speed, so the slide can be seen: an ease-out would be most of the way in a moment.
  const slideOut = !animates ? 1 : eased(frame, fps, wordsIn, WORDS.side.len, EASE_IN_OUT);
  const slideBack = leaving && style === "side" ? eased(frame, fps, outAt, 0.4, EASE_IN_OUT) : 0;
  const wordsT = animates || p.itemTimes?.["say:0"]?.at != null ? (style === "block" ? (p.itemTimes?.["say:0"]?.at != null ? eased(frame, fps, wordsIn, 0.2) : 1) : eased(frame, fps, wordsIn, Math.max(0.01, style === "typewriter" ? 0.01 : WORDS[style].len))) : 1;
  const unroll = (at: number) => {
    if (!animates) return { w: 1, h: 1 };
    return { w: eased(frame, fps, at, OPEN_LINE * 0.4), h: 0.07 + 0.93 * eased(frame, fps, at + OPEN_LINE * 0.35, OPEN_LINE * 0.65) };
  };
  const tagIn = unroll(tagAt);
  const hasMarks = (rows: Run[][]) => rows.some((r) => r.some((x) => x.marked));
  const statementAt = (s: { at: number }, i: number) => (i ? s.at : wordsIn);
  // The first to show is "say:0", even if an empty statement comes before it.
  const sayKey = (s: { index: number }, i: number) => (i ? `say:${s.index}` : "say:0");
  // When a statement's marks come in: with its words, unless they've a time of their own.
  const markDefault = (s: { at: number }, i: number) => statementAt(s, i) + (style === "typewriter" ? wordsLen : ROLL * 0.6);
  const markTime = (s: { at: number; index: number }, i: number) => itemAt(p.itemTimes, markOf(s.index), markDefault(s, i));
  const markOwn = (s: { index: number }) => !!p.itemTimes?.[markOf(s.index)];
  const barIn = unroll(barAt);
  const clip = (t: { w: number; h: number }) => `inset(0 ${(1 - t.w) * 100}% ${(1 - t.h) * 100}% 0)`;

  // The window the first line rolls through.
  const windowHOf = (s: number) => (stacked ? stackH(s) : rowCount * s * lineHeight);
  const windowH = windowHOf(size);
  const boxPad = size * 0.2;

  const stackMove = p.stackMove ?? "up";
  const stackInStep = (rows: number) => (p.pace !== undefined ? Math.max(0, p.pace) : defaultStackPace(rows));
  const stackOutStep = (rows: number) => defaultStackPace(rows);
  const stackLineStart = (s: (typeof statements)[number], i: number, k: number) => {
    const base = statementAt(s, i) + (!stacked && i ? STACK_NEXT : 0);
    const natural = base + k * stackInStep(s.rows.length);
    return k === 0 ? natural : itemAt(p.itemTimes, stackLineKey(s.index, k), natural);
  };

  useBeats([
    ...(animates
      ? [{ at: start, label: { corners: "The frame opens", box: "The box draws", side: "The line draws", split: "The line draws", underline: "The line draws", block: "The block sweeps", plain: "It starts", focus: "It starts", typewriter: "It starts", stack: "It starts" }[style], kind: "item", key: "start" } as Beat]
      : []),
    // The first item's small line has a time of its own; a later one's comes with its item.
    ...(statements[0]?.eyebrow ? [{ at: eyebrowAt, label: short(statements[0].eyebrow), kind: "note", ...itemBeat(p.itemTimes, "eyebrow") } as Beat] : []),
    ...statements.flatMap((s, i): Beat[] => [
      {
        at: statementAt(s, i),
        label: short(s.rows.map((r) => r.map((x) => x.text).join("")).join(" ")),
        kind: "item",
        // A later statement's start is its wait; the first is its own time.
        ...(i ? { id: `more${s.index - 1}`, endKey: sayKey(s, i) } : { key: "say:0" }),
        until: itemUntil(p.itemTimes, sayKey(s, i)) ?? (stacked ? undefined : statements[i + 1]?.at) ?? (closing ? closeAt : undefined),
      },
      // Stack lines after the first can each be timed on the timeline, or follow the Time between lines slider.
      ...(stack && animates && s.rows.length > 1
        ? s.rows.slice(1).map((r, idx): Beat => {
            const k = idx + 1;
            const key = stackLineKey(s.index, k);
            const natural = statementAt(s, i) + (!stacked && i ? STACK_NEXT : 0) + k * stackInStep(s.rows.length);
            return {
              at: itemAt(p.itemTimes, key, natural),
              naturalAt: natural,
              label: short(r.map((x) => x.text).join("")),
              kind: "note",
              ...itemBeat(p.itemTimes, key),
              until: itemUntil(p.itemTimes, key) ?? itemUntil(p.itemTimes, sayKey(s, i)) ?? (stacked ? undefined : statements[i + 1]?.at) ?? (closing ? closeAt : undefined),
            };
          })
        : []),
      ...(hasMarks(s.rows)
        ? [{
            at: markTime(s, i),
            label: short(`${mark === "bold" ? "Bold" : mark === "outline" ? "Hollow" : mark === "underline" ? "Underline" : "Highlight"}: ${s.rows.flat().filter((x) => x.marked).map((x) => x.text).join(" ")}`),
            kind: "note",
            ...itemBeat(p.itemTimes, markOf(s.index)),
            until: itemUntil(p.itemTimes, markOf(s.index)) ?? itemUntil(p.itemTimes, sayKey(s, i)) ?? (stacked ? undefined : statements[i + 1]?.at) ?? (closing ? closeAt : undefined),
          } as Beat]
        : []),
      ...(s.detailRows.length
        ? [{
            at: s.detailOwn,
            label: short(s.detail),
            kind: "note",
            ...itemBeat(p.itemTimes, detailKey(s.index)),
            until: itemUntil(p.itemTimes, detailKey(s.index)) ?? (stacked ? undefined : statements[i + 1]?.at) ?? (closing ? closeAt : undefined),
          } as Beat]
        : []),
    ]),
    ...(hasSecond && animates
      ? [
          ...(tagText ? [{ at: tagAt, label: short(tagText), kind: "item", ...itemBeat(p.itemTimes, "tag") } as Beat] : []),
          ...(barRuns.length ? [{ at: barAt, label: short(barRuns.map((r) => r.text).join("")), kind: "item", ...itemBeat(p.itemTimes, "bar") } as Beat] : []),
        ]
      : []),
    ...(closing ? [{ at: closeAt, label: lineRuns.length ? short(`Picture: ${p.closeLine!.trim()}`) : "The picture", kind: "item", ...itemBeat(p.itemTimes, "close") } as Beat] : []),
    ...outBeat(durationInFrames, fps, p.animation, OUT),
  ]);

  const shapeColour = p.cornerColour ?? (style === "block" ? accent : ink);
  const bar = (css: React.CSSProperties): React.ReactNode => <div style={{ position: "absolute", background: shapeColour, ...css }} />;
  // An edge for the words and the shapes, sized with the text. Nothing added if it's off.
  const { words: wordsEdge, shapes: cornersEdge, outlineW, blur, edge } = edgeOfText(p, size);
  // The words roll through a window: with an edge, it lets the edge show past its sides.
  const edgeRoom = Math.max(edge === "outline" ? outlineW * 2 : edge === "shadow" ? blur * 1.5 : 0, style === "focus" ? size * 0.5 : 0);
  const visible = armNow > 0.01;

  // Each style's shape, drawing on from the start and off at the end.
  const on = (at: number, len: number) => (animates ? eased(frame, fps, start + at, len) : 1);
  const off = (at: number, len: number) => (leaving ? eased(frame, fps, outAt + at, len) : 0);
  // The block sweeps across, front then back, and the words are there behind it as it pulls
  // away; at the end its front wipes them off the same way.
  const blockX = left + padX * 0.45;
  const blockW = w - padX * 0.9;
  const sweep = (at: number, len: number) => eased(frame, fps, at, len, EASE_IN_OUT);
  const blockOut = leaving && style === "block" ? sweep(outAt, 0.4) : 0;
  const [blockFrom, blockTo] = !animates && !blockOut ? [1, 1] : blockOut > 0 ? [sweep(outAt + 0.35, 0.4), blockOut] : [sweep(start + WORDS.block.at, BLOCK_FRONT), sweep(start, BLOCK_FRONT)];
  const blockRoom = size * 0.5;
  const blockClip: React.CSSProperties =
    style !== "block" || (blockFrom >= 1 && !blockOut)
      ? {}
      : blockOut > 0
        ? { clipPath: `inset(${-blockRoom}px ${-blockRoom}px ${-blockRoom}px ${blockX + blockW * blockTo - (left + padX)}px)` }
        : { clipPath: `inset(${-blockRoom}px ${w - 2 * padX - (blockX + blockW * blockFrom - (left + padX))}px ${-blockRoom}px ${-blockRoom}px)` };
  // The side rule: the words start hidden behind it and travel their whole width out to their place.
  const ruleX = left + padX * 0.4;
  const behindRule = padX * 0.6 - thick;
  const shape = (() => {
    if (style === "corners") return null;
    const x0 = left + padX;
    const wordsW = w - 2 * padX;
    if (style === "side") {
      const length = (h - padY) * on(0, 0.35) * (1 - off(0.35, 0.4));
      return length > 0.5 ? bar({ left: ruleX, top: top + padY / 2, width: thick, height: length }) : null;
    }
    if (style === "underline") {
      const y = top + padY + (stacked ? 0 : eyebrowH(size)) + windowHOf(size) + size * 0.03;
      const length = wordsW * on(0, 0.35) * (1 - off(0.15, 0.5));
      return length > 0.5 ? bar({ left: x0, top: y, width: length, height: thick }) : null;
    }
    if (style === "split") {
      const length = w * on(0, 0.3) * (1 - off(0.35, 0.4));
      const gap = ((h - thick) / 2) * on(0.25, 0.35) * (1 - off(0.05, 0.35));
      if (length <= 0.5) return null;
      return (
        <>
          {bar({ left: cx - length / 2, top: cy - gap - thick / 2, width: length, height: thick })}
          {bar({ left: cx - length / 2, top: cy + gap - thick / 2, width: length, height: thick })}
        </>
      );
    }
    if (style === "box") {
      // A line round all four sides, from the top left; it runs off the same way.
      const whole = 2 * (w + h);
      const reach = whole * on(0, 0.65);
      const gone = whole * off(0.1, 0.65);
      const side = (from: number, len: number) => {
        const a = Math.max(0, Math.min(len, gone - from));
        const b = Math.max(0, Math.min(len, reach - from));
        return [a, b] as const;
      };
      const [ta, tb] = side(0, w);
      const [ra, rb] = side(w, h);
      const [ba, bb] = side(w + h, w);
      const [la, lb] = side(2 * w + h, h);
      return (
        <>
          {tb > ta && bar({ left: left + ta, top, width: tb - ta, height: thick })}
          {rb > ra && bar({ left: left + w - thick, top: top + ra, width: thick, height: rb - ra })}
          {bb > ba && bar({ left: left + w - bb, top: top + h - thick, width: bb - ba, height: thick })}
          {lb > la && bar({ left, top: top + h - lb, width: thick, height: lb - la })}
        </>
      );
    }
    if (style === "block") {
      return blockTo > blockFrom ? bar({ left: blockX + blockW * blockFrom, top: top + padY * 0.45, width: blockW * (blockTo - blockFrom), height: h - padY * 0.9 }) : null;
    }
    return null;
  })();
  // How the words come in, inside their window. The typewriter shows each row up to its letter.
  const wordsIn01 = wordsT * (1 - goes);
  const inner: React.CSSProperties =
    style === "side"
      ? { translate: `${-(1 - slideOut * (1 - slideBack)) * (w - 2 * padX + behindRule)}px 0` }
      : style === "underline"
        ? { translate: `0 ${(1 - wordsIn01) * windowHOf(size) * 1.1}px` }
        : style === "focus"
          ? { filter: wordsIn01 < 1 ? `blur(${(1 - wordsIn01) * size * 0.16}px)` : undefined, letterSpacing: `${(1 - wordsIn01) * 0.07}em` }
          : {};
  const splitClip = style === "split" && animates ? { clipPath: `inset(${(1 - wordsT) * 50}% -20% ${(1 - wordsT) * 50}% -20%)` } : {};
  // Hidden only behind the line, not at the words' own edge; an edge round them still shows.
  const sideClip = style === "side" ? { clipPath: `inset(${-edgeRoom}px ${-edgeRoom}px ${-edgeRoom}px ${-behindRule}px)` } : {};
  const letter = p.pace ?? LETTER;
  const rowTyped = (runs: Run[], from: number, weight: number) => {
    // How wide the row is up to where the typing has got, and whether it's still going.
    const count = Math.floor((frame / fps - from) / letter);
    let left2 = count;
    const seen: Run[] = [];
    let chars = 0;
    for (const r of runs) {
      chars += r.text.length;
      if (left2 <= 0) break;
      seen.push(r.text.length <= left2 ? r : { ...r, text: r.text.slice(0, left2) });
      left2 -= r.text.length;
    }
    return { x: runsWidth(seen, size, mark, weight), count, chars };
  };

  // When each item rolls (or comes) in, and rolls out as the next comes in.
  const rollIn = (i: number) => (i ? eased(frame, fps, statements[i].at, ROLL) : 1);
  const rollOut = (i: number) => (!stacked && statements[i + 1] ? eased(frame, fps, statements[i + 1].at, ROLL) : 0);
  const firstEyebrowIn = (animates ? eased(frame, fps, eyebrowAt, 0.3) : 1) * itemLeft(p.itemTimes, "eyebrow", frame, fps);
  const detailIn = (s: (typeof statements)[number]) =>
    (animates || p.itemTimes?.[detailKey(s.index)]?.at != null ? eased(frame, fps, s.detailOwn, 0.45) : 1) * itemLeft(p.itemTimes, detailKey(s.index), frame, fps);
  const eyebrowDiv = (s: (typeof statements)[number], opacity: number) => (
    <div style={{ fontSize: size * EYEBROW, lineHeight: 1.2, fontWeight: 700, marginBottom: size * 0.14, color: p.textColour ?? undefined, opacity, ...wordsEdge }}>{s.eyebrow}</div>
  );
  const detailDiv = (s: (typeof statements)[number], opacity: number) => (
    <div style={{ marginTop: size * 0.2, fontSize: size * DETAIL, lineHeight: 1.25, fontWeight: 400, color: p.textColour ?? undefined, opacity, ...wordsEdge }}>
      {s.detailRows.map((r, k) => <div key={k}>{r}</div>)}
    </div>
  );
  // The window the words come in through: the rows' (rolling over), or the whole stack's.
  // Hollow letters use drop-shadow (cornersEdge) rather than text-shadow so the hollow interiors stay see-through.
  const windowEdge = mark === "outline" ? cornersEdge : wordsEdge;
  const windowStyle = (height: number): React.CSSProperties => ({
    position: "relative",
    height,
    width: w - 2 * padX,
    overflow: style === "side" || stack ? undefined : edgeRoom ? "clip" : "hidden",
    overflowClipMargin: style !== "side" && !stack && edgeRoom ? edgeRoom : undefined,
    opacity: style === "typewriter" || style === "side" || style === "underline" || style === "split" || stack ? undefined : wordsT,
    color: p.textColour ?? undefined,
    ...splitClip,
    ...sideClip,
    ...windowEdge,
  });
  // An item's rows; the typewriter's letter by letter, one row after another, with a cursor on the row it's on.
  // On Stack, each line reveals through its own clip mask (rising up, or drawing on from left/right), staggered.
  const rowsOf = (s: (typeof statements)[number], i: number) => {
    const outStep = stackOutStep(s.rows.length);
    const stackOutAt = !stacked && statements[i + 1] ? statements[i + 1].at : closing ? closeAt : leaving ? outAt : null;
    return s.rows.map((r, k) => {
      const before = s.rows.slice(0, k).reduce((n, q) => n + q.reduce((m, x) => m + x.text.length, 0), 0);
      const from = statementAt(s, i) + before * letter;
      const typed = style === "typewriter" && animates ? rowTyped(r, from, s.weight) : null;
      const cursor = typed && typed.count >= 0 && (typed.count < typed.chars || (k === s.rows.length - 1 && !statements[i + 1] && frame / fps < from + typed.chars * letter + 1.2 && Math.floor((frame / fps) * 2.5) % 2 === 0));
      const runsEl = (
        <Runs
          runs={r}
          mark={mark}
          colour={markColour}
          onBox={onBox}
          weight={s.weight}
          wipe={(!animates && !i && !markOwn(s) ? 1 : eased(frame, fps, markOwn(s) ? markTime(s, i) : s.at + ROLL * 0.6, 0.35)) * itemLeft(p.itemTimes, markOf(s.index), frame, fps)}
          boldWipe={markOwn(s) ? eased(frame, fps, markTime(s, i), 0.35) * itemLeft(p.itemTimes, markOf(s.index), frame, fps) : 1}
        />
      );
      if (stack) {
        const lineIn = !animates && !i ? 1 : eased(frame, fps, stackLineStart(s, i, k), STACK_IN);
        const lineGone = stackOutAt === null ? 0 : eased(frame, fps, stackOutAt + k * outStep, STACK_OUT, EASE_IN);
        const lineLeft = k > 0 ? itemLeft(p.itemTimes, stackLineKey(s.index, k), frame, fps) : 1;
        const moving = lineIn < 1 || lineGone > 0;
        const hidden = lineIn <= 0 || lineGone >= 1;
        if (stackMove === "left" || stackMove === "right") {
          const leftToRight = stackMove === "left";
          const rightInset = leftToRight ? (lineIn < 1 ? `${(1 - lineIn) * 100}%` : `-${size}px`) : lineGone > 0 ? `${lineGone * 100}%` : `-${size}px`;
          const leftInset = leftToRight ? (lineGone > 0 ? `${lineGone * 100}%` : `-${size}px`) : lineIn < 1 ? `${(1 - lineIn) * 100}%` : `-${size}px`;
          return (
            <div key={k} style={{ opacity: lineLeft }}>
              <div
                style={{
                  display: "inline-block",
                  clipPath: moving ? `inset(-0.25em ${rightInset} -0.25em ${leftInset})` : undefined,
                  visibility: hidden ? "hidden" : undefined,
                }}
              >
                {runsEl}
              </div>
            </div>
          );
        }
        return (
          <div key={k} style={{ ...(moving ? { clipPath: `inset(-0.1em -${size}px -0.12em -${size}px)` } : {}), opacity: lineLeft }}>
            <div style={{ translate: moving ? `0 ${((1 - lineIn) - lineGone) * 1.25}em` : undefined, visibility: hidden ? "hidden" : undefined }}>
              {runsEl}
            </div>
          </div>
        );
      }
      return (
        <div key={k} style={typed ? { position: "relative" } : undefined}>
          <div style={typed ? { clipPath: typed.count < 0 ? "inset(0 100% 0 0)" : typed.count < typed.chars ? `inset(-30% ${w - 2 * padX - typed.x}px -30% -5%)` : undefined } : undefined}>
            {runsEl}
          </div>
          {cursor && <span style={{ position: "absolute", left: typed.x + size * 0.03, top: "12%", bottom: "12%", width: size * 0.055, background: "currentColor" }} />}
        </div>
      );
    });
  };

  return (
    <AbsoluteFill>
      {brand && <BrandFill colour={p.colour} style={p.backgroundStyle} assetBase={p.assetBase} frameWidth={width} frameHeight={height} showWatermark={p.showWatermark} />}

      {/* A solid block doesn't need an edge; lines do. */}
      {shape && <div style={{ position: "absolute", inset: 0, ...(style === "block" ? {} : cornersEdge) }}>{shape}</div>}

      {style === "corners" && visible && (
        <div style={{ position: "absolute", inset: 0, ...cornersEdge }}>
          {/* Top left */}
          {bar({ left: cx - boxW / 2, top: cy - boxH / 2, width: armNow, height: thick })}
          {bar({ left: cx - boxW / 2, top: cy - boxH / 2, width: thick, height: armNow })}
          {/* Bottom right */}
          {bar({ left: cx + boxW / 2 - armNow, top: cy + boxH / 2 - thick, width: armNow, height: thick })}
          {bar({ left: cx + boxW / 2 - thick, top: cy + boxH / 2 - armNow, width: thick, height: armNow })}
        </div>
      )}

      <div
        style={{
          position: "absolute",
          left: left + padX,
          top: top + padY,
          fontFamily: FONT_SANS,
          fontSize: size,
          lineHeight,
          color: ink,
          whiteSpace: "pre",
          opacity: 1 - goes,
          ...blockClip,
        }}
      >
        {stacked ? (
          // Stacked: every item's small line, rows and answer, one under another, each coming in at its time and staying.
          <div style={windowStyle(stackH(size))}>
            <div style={{ position: "absolute", inset: 0, ...inner }}>
              {statements.map((s, i) => {
                const comes = rollIn(i);
                return (
                  <div
                    key={s.index}
                    style={{
                      marginTop: i ? stackGap(size) : 0,
                      fontWeight: s.weight === 400 ? undefined : s.weight,
                      opacity: (stack ? 1 : comes) * itemLeft(p.itemTimes, sayKey(s, i), frame, fps),
                      translate: !stack && i ? `0 ${(1 - comes) * size * 0.3}px` : undefined,
                      visibility: !stack && comes <= 0 ? "hidden" : undefined,
                      width: style === "typewriter" ? w - 2 * padX : undefined,
                    }}
                  >
                    {s.eyebrow && eyebrowDiv(s, i ? 1 : firstEyebrowIn)}
                    {rowsOf(s, i)}
                    {s.detailRows.length > 0 && detailDiv(s, detailIn(s))}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            {/* Rolling over: one place for the small lines and one for the answers, each item's in its turn. */}
            {eyebrowH(size) > 0 && (
              <div style={{ display: "grid" }}>
                {/* The small line above is the first line's, shared: it stays as the others roll through. */}
                {statements.map((s) => (s.eyebrow ? <div key={s.index} style={{ gridArea: "1 / 1" }}>{eyebrowDiv(s, firstEyebrowIn)}</div> : null))}
              </div>
            )}
            {rowCount > 0 && (
              <div style={windowStyle(windowH)}>
                <div style={{ position: "absolute", inset: 0, ...inner }}>
                {statements.map((s, i) => {
                  const comes = rollIn(i);
                  const gone = rollOut(i);
                  return (
                    <div
                      key={s.index}
                      style={{
                        position: "absolute",
                        left: 0,
                        top: 0,
                        translate: stack ? undefined : `0 ${(gone - (1 - comes)) * windowH}px`,
                        visibility: stack ? undefined : comes <= 0 || gone >= 1 ? "hidden" : undefined,
                        opacity: itemLeft(p.itemTimes, sayKey(s, i), frame, fps),
                        fontWeight: s.weight === 400 ? undefined : s.weight,
                        width: style === "typewriter" ? w - 2 * padX : undefined,
                      }}
                    >
                      {rowsOf(s, i)}
                    </div>
                  );
                })}
                </div>
              </div>
            )}
            {detailH(size) > 0 && (
              <div style={{ display: "grid" }}>
                {statements.map((s, i) => (s.detailRows.length ? <div key={s.index} style={{ gridArea: "1 / 1" }}>{detailDiv(s, detailIn(s) * (1 - rollOut(i)))}</div> : null))}
              </div>
            )}
          </>
        )}
        {hasSecond && (
          <div style={{ display: "flex", marginTop: rowCount ? size * 0.16 : 0 }}>
            {tagText && (
              <div style={{ background: tagHex, color: textOnBox(tagHex, darkInk()), fontWeight: 700, padding: `0 ${boxPad}px`, clipPath: clip(tagIn), opacity: itemLeft(p.itemTimes, "tag", frame, fps) }}>
                {tagText}
              </div>
            )}
            {barRuns.length > 0 && (
              <div style={{ background: barHex, color: textOnBox(barHex, darkInk()), padding: `0 ${boxPad}px`, clipPath: clip(barIn), opacity: itemLeft(p.itemTimes, "bar", frame, fps) }}>
                <Runs runs={barRuns} mark="bold" />
              </div>
            )}
          </div>
        )}
      </div>

      {closing && pictureIn > 0 && (
        <div style={{ position: "absolute", left: pcx - picW / 2 - cardPad, top: pcy - picH / 2 - cardPad, width: picW + 2 * cardPad, height: picH + 2 * cardPad, opacity: pictureIn * pictureLeft, scale: 0.94 + 0.06 * pictureIn }}>
          {cardOn && <div style={{ position: "absolute", inset: 0, background: "#FFFFFF", borderRadius: unit * 0.03 }} />}
          <Img src={closeUrl} style={{ position: "absolute", left: cardPad, top: cardPad, width: picW, height: picH, objectFit: "contain" }} />
        </div>
      )}
      {closing && lineRuns.length > 0 && lineIn > 0 && (
        <div
          style={{
            position: "absolute",
            left: 0,
            width,
            top: pcy + frameH / 2 + lineGap,
            textAlign: "center",
            fontFamily: FONT_SANS,
            fontSize: lineSize,
            lineHeight: 1.2,
            fontWeight: 600,
            color: p.textColour ?? ink,
            whiteSpace: "pre",
            opacity: lineIn * pictureLeft,
            translate: `${pcx - width / 2}px ${(1 - lineIn) * lineSize * 0.5}px`,
            ...wordsEdge,
          }}
        >
          <Runs runs={lineRuns} mark="bold" colour={p.markColour ?? undefined} />
        </div>
      )}
    </AbsoluteFill>
  );
};
