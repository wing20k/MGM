// Edit in Slide Rebuilder (plan-animation.md, C): a copy of a graphic as Slide Rebuilder
// pieces, each where the graphic draws it, with the graphic's timings as steps. The copy is
// separate: the graphic stays as it was, and later changes to it don't reach the copy.
// Pure, so the export check can render a copy next to its original.
import { lookAt, lookSize, type PictureLook } from "./pictureLook";
import { isMapSrc } from "./mapSrc";
import { type Animation, bgImageUrl, colourById, type CommonProps, hasIn, hasOut, inkOf, textLines } from "./shared";
import { itemAt, type ItemTimes, itemUntil, markedStart } from "./beats";
import type { Area, LayoutProps } from "./layouts";
import { ATTR, LINE, markGap, quotePlan, type QuoteProps, quotesInTurn, quotesLayout, quotesOf } from "./quote";
import { MAX_PICTURES, picturesLayout, picturesPlan, type PicturesProps } from "./pictures";
import { MOVES, type Piece, type RebuiltProps, type Side, type Step } from "./rebuilt";
import { DEFAULT_ITEM_MOVES, type ItemMoves, itemOutTimes, takesEdge, takesSide } from "./itemMoves";
import { bulletIndent, bulletMark, type FullSlideProps, type LowerThirdProps, lowerThirdSizes, popupBoxPlan, type PopupBoxProps, type SidePanelProps, remadeAt, remadeLine, remadePics, remadePlaces, remadeTimes, sidePanelImageTimes, sidePanelPlaces, sidePanelTimes, slideCaption, slidePlan } from "./templates";

type Size = { w: number; h: number } | null;
/**
 * A slide from a deck taken apart (lib/slide-scene.mjs, 2 Dec 2026): its pieces, each placed in fractions of the whole
 * slide, as the Slide Rebuilder's own deck import gets them. `aspect`: the slide's width over its height.
 */
export type SlideScene = { aspect: number; pieces: (Omit<Piece, "id"> & { x: number; y: number; w: number; h: number })[] };
const W = 1920;
const H = 1080;
const LEAVES = 0.3; // as a thing's own end on the timeline (beats.tsx)

/** The graphics that can be copied into the Slide Rebuilder. */
export const REBUILDABLE = ["sidePanel", "popupBox", "lowerThird", "quote", "pictures", "fullSlide"] as const;
export type Rebuildable = (typeof REBUILDABLE)[number];
export const canRebuild = (type: string): type is Rebuildable => (REBUILDABLE as readonly string[]).includes(type);

/** What a copy leaves out, in words, to say so (maps can't be pieces yet). */
export const rebuildLeavesOut = (type: Rebuildable, p: Record<string, unknown>): string[] => {
  const maps = (list: unknown) => (Array.isArray(list) ? list.filter((s) => typeof s === "string" && isMapSrc(s)).length : 0);
  const out: string[] = [];
  const say = (n: number, one: string, many: string) => n && out.push(n === 1 ? one : `${n} ${many}`);
  if (type === "sidePanel") say(maps(p.panelImages), "a map", "maps");
  if (type === "pictures") say(maps(p.pictures), "a map", "maps");
  // Quotes one after another: only the first is copied.
  if (type === "quote" && quotesInTurn(p as QuoteProps)) say(quotesOf(p as QuoteProps).length - 1, "the second quote", "later quotes");
  if (type === "fullSlide") {
    const l = fullSlideLeavesOut(p as FullSlideProps);
    say(l.maps, "a map", "maps");
    say(l.callouts, "an extra on a slide", "extras on slides");
    say(l.zooms, "a slow zoom", "slow zooms");
  }
  return out;
};

const r4 = (v: number) => Math.round(v * 10000) / 10000;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** A builder for pieces and steps with ids of their own, placed in 1080p pixels. */
const builder = () => {
  const pieces: Piece[] = [];
  const steps: Step[] = [];
  let n = 0;
  const piece = (name: string, q: Omit<Piece, "id" | "name" | "x" | "y" | "w" | "h">, box: { x: number; y: number; w: number; h: number }) => {
    const id = `c${++n}`;
    pieces.push({ id, name, ...q, x: r4(box.x / W), y: r4(box.y / H), w: r4(box.w / W), h: r4(box.h / H) });
    return id;
  };
  const step = (pieceId: string, s: Omit<Step, "id" | "piece">) => {
    steps.push({ id: `s${steps.length + 1}`, piece: pieceId, ...s, at: r2(Math.max(0, s.at)) });
  };
  // The steps that take everything off at the graphic's end, which move if the copy is made longer.
  const closing = new Set<string>();
  const close = (pieceId: string, s: Omit<Step, "id" | "piece">) => {
    step(pieceId, s);
    closing.add(steps[steps.length - 1].id);
  };
  return { pieces, steps, piece, step, close, closing };
};

const SEEN = 3; // seconds the last thing in has before the end, when a copy is made longer (as the side panel's form asks)

/**
 * A copy long enough for its timings: if something comes in less than a second before the graphic
 * starts going (or after its end, so the graphic never shows it), the copy is made longer, to give it
 * time to be seen, and the closing steps move with the end. Nothing is left off.
 */
const fitted = (b: Pick<Build, "steps" | "closing">, duration: number) => {
  const ins = b.steps.filter((s) => !b.closing.has(s.id) && MOVES[s.move]?.kind === "in").map((s) => s.at);
  const lastIn = ins.length ? Math.max(...ins) : 0;
  if (lastIn <= duration - 0.5 - 1) return duration;
  const longer = Math.max(duration, Math.ceil(lastIn + SEEN));
  for (const s of b.steps) if (b.closing.has(s.id)) s.at = r2(s.at + longer - duration);
  return longer;
};

/** A picture's look as a piece's: its one colour, and a shadow (a photo's, or a see-through one's if it had one). */
const pictureLook = (look: PictureLook) => ({ tint: look.cutout && look.tint ? look.tint : null, shadow: look.cutout ? !!look.shadow : true });

/** Words at the size the graphic drew them: the Slide Rebuilder fits words to their box, at most 44 px × Text size. */
const wordsAt = (size: number, textScale: number) => r2(size / (44 * textScale));

/**
 * How words are measured: the lines they wrap to in a width, and how wide they are on one line, at
 * a size and weight. The app measures them with the font; without it (the check), they're estimated.
 */
export type Measure = {
  lines: (text: string, width: number, size: number, weight: number, italic?: boolean) => number;
  width: (text: string, size: number, weight: number, italic?: boolean) => number;
};
export const ESTIMATE: Measure = { lines: (text, width, size) => textLines(text, width, size), width: (text, size) => text.length * size * 0.5 };

/**
 * A side panel as pieces: the panel's background (the brand picture as the panel shows it), the
 * heading and its rule, each bullet, and each image with its caption. Over footage, like the panel.
 * `natural` is each image's size in pixels, as the template measures it.
 */
export const sidePanelAsRebuilt = (p: SidePanelProps, natural: Size[], m: Measure = ESTIMATE): Partial<RebuiltProps> => {
  const lines = m.lines;
  const u = 1; // measured at 1080p, as the pieces are placed
  const pl = sidePanelPlaces(p, natural, W, H);
  const { panelW, pad, textW, heading, headSize, ruleW, bullets, size, slot, imageBox, images } = pl;
  const left = p.side === "left";
  const ox = left ? 0 : W - panelW; // the panel's left edge on the frame
  const at = (b: { x: number; y: number; w: number; h: number }) => ({ ...b, x: b.x + ox });
  const b = builder();
  const { pieces, steps, piece, step } = b;
  const end = p.durationInSeconds - 0.5 - 1 / p.fps; // when the graphic's out animation starts
  const side: Side = left ? "left" : "right";
  const all: string[] = [];

  // The panel: omitted when floating straight over footage with no bar.
  const footage = p.backdrop === "footage";
  if (!footage) {
    const bgSrc = p.backgroundStyle === "solid" ? "" : bgImageUrl("", p.colour, p.backgroundStyle);
    const panel = !bgSrc
      ? piece("panel", { kind: "shape", shape: "rect", fill: colourById(p.colour).hex, line: null }, at({ x: 0, y: 0, w: panelW, h: H }))
      : piece("panel", { kind: "picture", src: bgSrc, crop: { t: 0, r: 0, b: 0, l: r4(1 - panelW / W) } }, at({ x: 0, y: 0, w: panelW, h: H }));
    all.push(panel);
    if (hasIn(p.animation)) step(panel, { move: "fly-in", from: side, at: 0, seconds: 0.6 });
  }

  // The heading and its rule come in together.
  const fadeIn = (id: string, key: string, t: number, seconds = 0.45) => {
    step(id, { move: "fade-in", at: t, seconds });
    const until = itemUntil(p.itemTimes, key);
    if (until !== undefined) step(id, { move: "fade-out", at: until - LEAVES, seconds: LEAVES });
  };
  if (heading) {
    const headAt = itemAt(p.itemTimes, "head", hasIn(p.animation) ? 0.3 : 0);
    const h = lines(heading, textW, headSize, 700) * headSize * 1.15;
    const words = piece("heading", { kind: "text", text: heading, bold: true, balance: true, textSize: wordsAt(headSize, p.textScale) }, at({ x: pad.left, y: pad.top, w: textW, h: h + headSize * 1.2 }));
    const rule = piece("rule", { kind: "shape", shape: "rect", fill: inkOf(p.colour), line: null }, at({ x: pad.left, y: pad.top + h + headSize * 0.45, w: 90 * u, h: ruleW }));
    all.push(words, rule);
    if (hasIn(p.animation) || headAt > 0) {
      fadeIn(words, "head", headAt);
      fadeIn(rule, "head", headAt);
    }
  }

  // Bullets, one under another, each with its marker hanging to its left (none with images).
  const style = images.length ? undefined : p.bulletStyle;
  const marker = bulletMark(style, 0);
  const indent = bulletIndent(style, bullets.length) * size;
  const times = sidePanelTimes(bullets.length, { ...p, firstDelay: p.firstDelay ?? 0.5 }).at;
  let y = pad.top + pl.headBlock;
  bullets.forEach((b, i) => {
    // The template's bullets wrap in the whole width, less the marker's.
    const h = lines(b, textW - indent, size, 600) * size * 1.2;
    const textSize = wordsAt(size, p.textScale);
    const id = piece(`bullet-${i + 1}`, { kind: "text", text: b, weight: 600, lineHeight: 1.2, textSize, ...(marker ? { link: `bullet-${i + 1}` } : {}) }, at({ x: pad.left + indent, y, w: textW - indent, h: h + size * 1.25 }));
    const key = `bullet:${i}`;
    const t = times[i];
    all.push(id);
    const comeIn = (who: string) => {
      if (p.bulletReveal !== "move") return fadeIn(who, key, t);
      step(who, moveIn(p.bulletMoves, t));
      const until = itemUntil(p.itemTimes, key);
      if (until !== undefined) step(who, { move: "fade-out", at: until - LEAVES, seconds: LEAVES });
    };
    comeIn(id);
    if (marker) {
      const m = piece(`marker-${i + 1}`, { kind: "text", text: bulletMark(style, i), weight: 600, textSize, link: `bullet-${i + 1}` }, at({ x: pad.left, y, w: indent, h: size * 1.3 }));
      all.push(m);
      comeIn(m);
    }
    y += h + size * 0.8;
  });

  // Images, each in its place in the spot, with its caption under it.
  if (slot) {
    const imageAt = sidePanelImageTimes(p);
    const moving = p.imageTransition === "move";
    const mv = { ...DEFAULT_ITEM_MOVES, ...p.imageMoves };
    const outAt = moving ? itemOutTimes(mv, imageAt, (i) => at(imageBox(i)), W, H) : [];
    const half = 0.3;
    images.forEach((src, i) => {
      if (isMapSrc(src)) return;
      const last = i === images.length - 1;
      const box = at(imageBox(i));
      const look = lookAt(p.panelLooks, i, src);
      const id = piece(`image-${i + 1}`, { kind: "picture", src, crop: p.panelCrops?.[i] ?? null, ...pictureLook(look) }, box);
      all.push(id);
      const caption = slot.captions[i];
      const cap = caption
        ? piece(`caption-${i + 1}`, { kind: "text", text: caption, align: "center", weight: 600, textSize: wordsAt(slot.capSize, p.textScale) }, at({ x: pad.left, y: imageBox(i).y + imageBox(i).h + slot.capGap, w: slot.colW, h: slot.capSize * 1.25 * 2 }))
        : null;
      if (cap) all.push(cap);
      const next = imageAt[i + 1];
      if (moving) {
        step(id, moveIn(mv, imageAt[i]));
        if (!last) {
          const out: Omit<Step, "id" | "piece"> = { move: mv.out, at: outAt[i]! };
          if (takesSide(mv.out)) out.to = (mv.to && mv.to !== "centre" ? mv.to : "bottom") as Side;
          if (takesEdge(mv.out)) out.to = mv.to && !mv.to.includes("-") ? mv.to : "centre";
          step(id, out);
        }
      } else if ((p.imageTransition ?? "fade") === "cut" && i) {
        step(id, { move: "appear", at: imageAt[i] });
        if (!last) step(id, { move: "disappear", at: next });
      } else {
        // Fades (and slides across, which the Slide Rebuilder can't clip to the panel) cross over the change.
        const cut = p.imageTransition === "cut";
        step(id, i ? { move: "fade-in", at: imageAt[i] - half, seconds: 0.6 } : { move: "fade-in", at: imageAt[0], seconds: 0.45 });
        if (!last) step(id, cut ? { move: "disappear", at: next } : { move: "fade-out", at: next - half, seconds: 0.6 });
      }
      if (cap) {
        step(cap, { move: "fade-in", at: imageAt[i] + 0.25, seconds: 0.4 });
        if (!last) {
          const goes = moving ? outAt[i]! : p.imageTransition === "cut" ? next : next - half - 0.3;
          step(cap, { move: "fade-out", at: goes, seconds: p.imageTransition === "cut" && !moving ? 0 : 0.3 });
        }
      }
    });
  }

  // Everything goes with the panel, back off its side (or fades out when floating over footage).
  if (hasOut(p.animation)) for (const id of all) b.close(id, footage ? { move: "fade-out", at: end, seconds: 0.5 } : { move: "fly-out", to: side, at: end, seconds: 0.5 });
  const durationInSeconds = fitted(b, p.durationInSeconds);

  return {
    pieces,
    steps,
    backdrop: "footage",
    animation: "none",
    aspect: 16 / 9,
    colour: p.colour,
    backgroundStyle: p.backgroundStyle,
    textScale: p.textScale,
    fps: p.fps,
    durationInSeconds,
    itemTimes: null,
  };
};

/* ------------------------------------------------------------------ */
/* The other graphics made of pictures and words.                      */
/* ------------------------------------------------------------------ */

type Box = { x: number; y: number; w: number; h: number };
type Build = ReturnType<typeof builder>;
type FrameProps = Pick<CommonProps, "colour" | "backgroundStyle" | "durationInSeconds" | "fps"> & { animation?: Animation };

/** Room under words for a line more than measured, so the Slide Rebuilder never shrinks them to fit. */
const room = (h: number, size: number) => h + size * 1.25;

/** A thing's own end on the timeline, as a fade out. */
const leaves = (b: Build, ids: string[], times: ItemTimes | null | undefined, key: string) => {
  const until = itemUntil(times, key);
  if (until !== undefined) for (const id of ids) b.step(id, { move: "fade-out", at: until - LEAVES, seconds: LEAVES });
};

/** An item's in move (plan-animation.md, A) as a step at `at`. */
const moveIn = (moves: ItemMoves | undefined, at: number): Omit<Step, "id" | "piece"> => {
  const mv = { ...DEFAULT_ITEM_MOVES, ...moves };
  const st: Omit<Step, "id" | "piece"> = { move: mv.in, at };
  if (takesSide(mv.in)) st.from = mv.from && mv.from !== "centre" ? mv.from : "bottom";
  if (takesEdge(mv.in)) st.from = mv.from && !mv.from.includes("-") ? mv.from : "centre";
  return st;
};

/** Fades in at `t` (and goes at its own end on the timeline, if it has one). */
const fadesIn = (b: Build, ids: string[], t: number, seconds: number, times?: ItemTimes | null, key?: string) => {
  for (const id of ids) b.step(id, { move: "fade-in", at: t, seconds });
  if (key) leaves(b, ids, times, key);
};

/** A full-screen graphic's copy goes over footage if the graphic does (27 Nov 2026), else on the brand background. */
const footageOr = (p: { backdrop?: string }) => (p.backdrop === "footage" ? ("footage" as const) : ("brand" as const));

/**
 * Where a graphic's content goes and how its frame comes and goes: full screen on the background
 * (the words fade in and out with the graphic, as the Slide Rebuilder's Animation does), a side
 * panel or a pop-up box (its background a piece, flown in and, with everything, back out).
 */
const frameOf = (b: Build, p: FrameProps & LayoutProps) => {
  const layout = p.layout ?? "full";
  const end = p.durationInSeconds - 0.5 - 1 / p.fps;
  const arrive = hasIn(p.animation) ? 0.45 : 0;
  if (layout === "full")
    return { area: { x: W * 0.074, y: H * 0.073, w: W * 0.835, h: H * 0.828 }, start: hasIn(p.animation) ? 0.3 : 0, layout, finish: () => ({ backdrop: footageOr(p), animation: p.animation ?? "inOut" }) };
  let box: Box;
  let area: Box;
  let side: Side;
  if (layout === "panel") {
    const panelW = Math.round((W * (p.panelWidthPct ?? 36)) / 100);
    const left = (p.side ?? "left") === "left";
    box = { x: left ? 0 : W - panelW, y: 0, w: panelW, h: H };
    area = { x: box.x + 70, y: 95, w: panelW - 130, h: H - 95 - 170 };
    side = left ? "left" : "right";
  } else {
    const boxW = Math.round((W * (p.boxWidthPct ?? 70)) / 100);
    const boxH = Math.round((H * (p.boxHeightPct ?? 26)) / 100);
    const padX = p.backgroundStyle === "solid" ? 70 : 190;
    box = { x: (W - boxW) / 2, y: H - boxH, w: boxW, h: boxH };
    area = { x: box.x + padX, y: box.y + 26, w: boxW - 2 * padX, h: boxH - 52 };
    side = "bottom";
  }
  const bg = boxBackground(b, p, box);
  if (hasIn(p.animation)) b.step(bg, { move: "fly-in", from: side, at: 0, seconds: 0.6 });
  return {
    area,
    start: arrive,
    layout,
    finish: () => {
      if (hasOut(p.animation)) for (const q of b.pieces) b.close(q.id, { move: "fly-out", to: side, at: end, seconds: 0.5 });
      return { backdrop: "footage" as const, animation: "none" as Animation };
    },
  };
};

/** The background of a panel or box: the frame-sized picture anchored to its bottom-right, as BrandFill draws it. */
const boxBackground = (b: Build, p: FrameProps, box: Box) => {
  const bgSrc = p.backgroundStyle === "solid" ? "" : bgImageUrl("", p.colour, p.backgroundStyle);
  if (!bgSrc) return b.piece("background", { kind: "shape", shape: "rect", fill: colourById(p.colour).hex, line: null }, box);
  // The picture's bottom-right is at the box's; what shows is the box's share of it from there.
  const crop = { t: r4(1 - box.h / H), r: 0, b: 0, l: r4(1 - box.w / W) };
  return b.piece("background", { kind: "picture", src: bgSrc, crop }, box);
};

/** The common part of a copy: the graphic's look and length, and the pieces and steps built. */
const copyOf = (p: FrameProps & Pick<CommonProps, "textScale">, b: Build, finish: { backdrop: "brand" | "footage"; animation: Animation }): Partial<RebuiltProps> => ({
  pieces: b.pieces,
  steps: b.steps,
  ...finish,
  aspect: 16 / 9,
  colour: p.colour,
  backgroundStyle: p.backgroundStyle,
  textScale: p.textScale,
  fps: p.fps,
  durationInSeconds: fitted(b, p.durationInSeconds),
  itemTimes: null,
});

/** Words a little see-through (a quote's role), in the graphic's ink. */
const inkAlpha = (colour: string, a: number) => {
  const hex = inkOf(colour).replace("#", "");
  const [r, g, bl] = [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16));
  return `rgba(${r},${g},${bl},${a})`;
};

/** A pop-up box: its background, heading and lines, rising from the bottom. */
export const popupBoxAsRebuilt = (p: PopupBoxProps, m: Measure = ESTIMATE): Partial<RebuiltProps> => {
  const b = builder();
  const pl = popupBoxPlan(p, W, H);
  const { boxW, boxH, padX, padY, lines, textW, textH, size, heading, headSize } = pl;
  const f = frameOf(b, { ...p, layout: "box", boxWidthPct: p.widthPct, boxHeightPct: p.heightPct });
  const box = { x: (W - boxW) / 2, y: H - boxH };
  // The words sit in a column as wide as the widest line (or the heading), centred in the box.
  const widest = Math.min(textW, Math.max(...lines.map((l) => m.width(l, size, 600)), heading ? m.width(heading, headSize, 700) : 0));
  const headLines = heading ? m.lines(heading, widest + 1, headSize, 700) : 0;
  const lineCounts = lines.map((l) => m.lines(l, widest + 1, size, 600));
  const total = (heading ? headLines * headSize * 1.15 + size * 0.2 : 0) + lineCounts.reduce((a, n) => a + n * size * 1.2, 0);
  const left = box.x + padX + (textW - widest) / 2;
  const spare = size * 0.3; // so a line as wide as the column doesn't wrap
  let y = box.y + padY + (textH - total) / 2;
  if (heading) {
    const id = b.piece("heading", { kind: "text", text: heading, bold: true, balance: true, align: p.headingAlign ?? "center", lineHeight: 1.15, textSize: wordsAt(headSize, p.textScale) }, { x: left - spare / 2, y, w: widest + spare, h: room(headLines * headSize * 1.15, headSize) });
    fadesIn(b, [id], pl.headAt, 0.45, p.itemTimes, "head");
    y += headLines * headSize * 1.15 + size * 0.2;
  }
  lines.forEach((l, i) => {
    const h = lineCounts[i] * size * 1.2;
    const id = b.piece(`line-${i + 1}`, { kind: "text", text: l, weight: 600, align: "center", lineHeight: 1.2, textSize: wordsAt(size, p.textScale) }, { x: left - spare / 2, y, w: widest + spare, h: room(h, size) });
    if (p.lineReveal === "move") {
      b.step(id, moveIn(p.lineMoves, pl.lineAt(i)));
      leaves(b, [id], p.itemTimes, pl.lineKey(i));
    } else fadesIn(b, [id], pl.lineAt(i), 0.45, p.itemTimes, pl.lineKey(i));
    y += h;
  });
  return copyOf(p, b, f.finish());
};

/** A lower third: its colour bar from the left, with the name and lines in Palatino. */
export const lowerThirdAsRebuilt = (p: LowerThirdProps): Partial<RebuiltProps> => {
  const b = builder();
  const { boxW, padL, textW, nameSize, subSize } = lowerThirdSizes(p, W);
  const subs = [p.line1, p.line2].filter((l) => l.trim());
  const content = nameSize * 1.15 + subs.length * subSize * 1.12;
  const boxH = Math.max(120, 20 + 24 + content);
  const top = H - Math.round(H * 0.05) - boxH;
  const bar = b.piece("bar", { kind: "shape", shape: "rect", fill: colourById(p.colour).hex, line: null }, { x: 0, y: top, w: boxW, h: boxH });
  if (hasIn(p.animation)) b.step(bar, { move: "fly-in", from: "left", at: 0, seconds: 0.6 });
  let y = top + 20 + (boxH - 44 - content) / 2;
  [p.name, ...subs].forEach((t, i) => {
    const s = i ? subSize : nameSize;
    const lh = i ? 1.12 : 1.15;
    // Its lines don't wrap (the form checks they fit): a box wide enough to the panel's edge.
    const id = b.piece(i ? `line-${i}` : "name", { kind: "text", text: t, font: "serif", lineHeight: lh, textSize: wordsAt(s, p.textScale) }, { x: padL, y, w: textW + 40, h: room(s * lh, s) });
    fadesIn(b, [id], itemAt(p.itemTimes, `line:${i}`, 0.45 + i * 0.12), 0.4, p.itemTimes, `line:${i}`);
    y += s * lh;
  });
  if (hasOut(p.animation)) for (const q of b.pieces) b.close(q.id, { move: "fly-out", to: "left", at: p.durationInSeconds - 0.5 - 1 / p.fps, seconds: 0.5 });
  return copyOf(p, b, { backdrop: "footage", animation: "none" });
};

/** A quote (or up to three side by side): each line, its marks and the attribution, where the template sets them. */
export const quoteAsRebuilt = (p: QuoteProps, m: Measure = ESTIMATE): Partial<RebuiltProps> => {
  const b = builder();
  const f = frameOf(b, p);
  const base: Area = { width: f.area.w, height: f.area.h, start: markedStart(p.itemTimes) ?? f.start, layout: f.layout, u: 1 };
  // Shown one after another, only the first quote is copied (the form says so).
  const several = !quotesInTurn(p) && quotesOf(p).length > 1;
  const cells = several
    ? (() => {
        const l = quotesLayout(p, base);
        return l.each.map((q, i) => ({ q, x: f.area.x + l.lefts[i], w: l.cellW, top: f.area.y + l.tops[i], area: { ...base, width: l.cellW, height: l.cellHs[i], start: l.starts[i] }, max: l.size, id: i }));
      })()
    : [{ q: p, x: f.area.x, w: f.area.w, top: 0, area: base, max: undefined as number | undefined, id: 0 }];
  for (const c of cells) {
    const plan = quotePlan(c.q, c.area, c.max);
    const { size, lines, words, start, attrAt, name, role, markScale, align, reveal, pace } = plan;
    const top = several ? c.top : f.area.y + (f.area.h - plan.height) / 2;
    const q = c.id;
    const tag = several ? `q${q + 1}-` : "";
    const own = markedStart(p.itemTimes) !== undefined && !q;
    const lineKey = (i: number) => `quote:${q}:line:${reveal === "whole" ? 0 : i}`;
    const lineStep = (i: number) => (reveal === "words" ? words[i][0] : reveal === "lines" ? i : 0);
    const lineAt = (i: number) => {
      const natural = start + lineStep(i) * pace;
      return own && i === 0 ? natural : itemAt(p.itemTimes, lineKey(i), natural);
    };
    const markSize = size * markScale;
    const gap = markGap(size, markScale);
    const markW = (ch: string) => m.width(ch, markSize, 600, c.q.italic);
    const cx = c.x + c.w / 2;
    const last = lines.length - 1;
    lines.forEach((line, i) => {
      const open = plan.marks === "around" && i === 0 && line.startsWith("“");
      const close = plan.marks === "around" && i === last && line.endsWith("”");
      const text = line.slice(open ? 1 : 0, close ? -1 : undefined);
      const tw = m.width(text, size, 600, c.q.italic);
      const openW = open ? markW("“") + gap : 0;
      const closeW = close ? markW("”") + gap : 0;
      // Where the words start: the whole line (marks too) centred, or at the left edge after the mark.
      const textLeft = align === "center" ? cx - (openW + tw + closeW) / 2 + openW : c.x + openW;
      const y = top + i * size * LINE;
      const ids: string[] = [];
      const box = align === "center" ? { x: textLeft + tw / 2 - c.w / 2, y, w: c.w, h: room(size * LINE, size) } : { x: textLeft, y, w: c.w - openW, h: room(size * LINE, size) };
      ids.push(b.piece(`${tag}line-${i + 1}`, { kind: "text", text, weight: 600, italic: c.q.italic, align: align === "center" ? "center" : "left", lineHeight: LINE, textSize: wordsAt(size, p.textScale), link: `${tag}quote` }, box));
      // A big mark hangs from the line's top, lowered with its size, as the template's.
      const markTop = y + size * 0.875 + (markScale > 1.02 ? 0.7 * (markScale - 1) * size : 0) - markSize * 0.8;
      const markBox = Math.max(markSize * 0.6, markW("“")) + 4;
      if (open) ids.push(b.piece(`${tag}open-mark`, { kind: "text", text: "“", weight: 600, italic: c.q.italic, align: "right", lineHeight: 1, textSize: wordsAt(markSize, p.textScale), link: `${tag}quote` }, { x: textLeft - gap - markBox, y: markTop, w: markBox, h: room(markSize, markSize) }));
      if (close) ids.push(b.piece(`${tag}close-mark`, { kind: "text", text: "”", weight: 600, italic: c.q.italic, align: "left", lineHeight: 1, textSize: wordsAt(markSize, p.textScale), link: `${tag}quote` }, { x: textLeft + tw + gap, y: markTop, w: markBox, h: room(markSize, markSize) }));
      fadesIn(b, ids, lineAt(i), 0.5, p.itemTimes, lineKey(i));
    });
    if (name) {
      const s = size * ATTR;
      let y = top + lines.length * size * LINE + size * 0.7;
      const nameKey = `quote:${q}:attr`;
      const roleKey = `quote:${q}:role`;
      const id = b.piece(`${tag}attribution`, { kind: "text", text: `— ${name}`, weight: 600, align: align === "center" ? "center" : "left", lineHeight: 1.2, textSize: wordsAt(s, p.textScale) }, { x: c.x, y, w: c.w, h: room(s * 1.2, s) });
      fadesIn(b, [id], itemAt(p.itemTimes, nameKey, attrAt), 0.5, p.itemTimes, nameKey);
      if (role) {
        y += s * 1.2;
        const r = b.piece(`${tag}role`, { kind: "text", text: role, textColour: inkAlpha(p.colour, 0.8), align: align === "center" ? "center" : "left", lineHeight: 1.2, textSize: wordsAt(s, p.textScale) }, { x: c.x, y, w: c.w, h: room(s * 1.2, s) });
        fadesIn(b, [r], itemAt(p.itemTimes, roleKey, attrAt), 0.5, p.itemTimes, roleKey);
      }
    }
  }
  return copyOf(p, b, f.finish());
};

/** A picture's piece and its way in, by the graphic's reveal (a wipe grows in from the edge it starts at). */
const WIPE_FROM = { up: "bottom", down: "top", right: "left", left: "right" } as const;

/** Pictures: the title, each picture where it sits in the row, and each caption under it. */
export const picturesAsRebuilt = (p: PicturesProps, natural: Size[]): Partial<RebuiltProps> => {
  const b = builder();
  const f = frameOf(b, { ...p, layout: "full" });
  const { x: ax, y: ay, w: aw, h: ah } = f.area;
  const images = (p.pictures ?? []).slice(0, MAX_PICTURES);
  const l = picturesLayout(p, natural, { width: aw, height: ah, u: 1 });
  const plan = picturesPlan(p);
  const reveal = p.reveal ?? "fade";
  const titleAt = itemAt(p.itemTimes, "title", f.start);
  if (l.titleLines.length) {
    const id = b.piece("title", { kind: "text", text: l.titleLines.join("\n"), bold: true, paraGap: 0, lineHeight: 1.15, textSize: wordsAt(l.titleSize, p.textScale) }, { x: ax, y: ay, w: aw, h: room(l.titleLines.length * l.titleSize * 1.15, l.titleSize) });
    fadesIn(b, [id], titleAt, 0.6, p.itemTimes, "title");
  }
  const stageH = ah - l.titleH;
  const rowW = l.boxes.reduce((a, q) => a + q.w, 0) + l.gap * Math.max(0, l.boxes.length - 1);
  images.forEach((src, i) => {
    if (isMapSrc(src)) return;
    const at = itemAt(p.itemTimes, `pic:${i}`, plan.at[i]);
    const look = lookAt(p.looks, i, src);
    const s = lookSize(look);
    const x = ax + (aw - rowW) / 2 + l.boxes.slice(0, i).reduce((a, q) => a + q.w + l.gap, 0);
    const y = ay + l.titleH + (stageH - l.boxH - l.captionH) / 2;
    const bw = l.boxes[i].w;
    // Smaller than its space, a picture sits on its caption (or in the middle, with none).
    const pic = { x: x + (bw - bw * s) / 2, y: y + (l.captionH > 0 ? l.boxH - l.boxH * s : (l.boxH - l.boxH * s) / 2), w: bw * s, h: l.boxH * s };
    const id = b.piece(`picture-${i + 1}`, { kind: "picture", src, crop: p.crops?.[i] ?? null, ...pictureLook(look) }, pic);
    if (reveal === "move") {
      b.step(id, moveIn(p.itemMoves, at));
    } else if (reveal === "cut") b.step(id, { move: "appear", at });
    else if (reveal === "fade") b.step(id, { move: "fade-in", at, seconds: plan.len });
    else b.step(id, { move: "grow-in", from: WIPE_FROM[reveal], at, seconds: plan.len });
    leaves(b, [id], p.itemTimes, `pic:${i}`);
    const cap = l.captions[i];
    if (cap.length) {
      const c = b.piece(`caption-${i + 1}`, { kind: "text", text: cap.join("\n"), weight: 600, align: "center", paraGap: 0, lineHeight: 1.25, textSize: wordsAt(l.captionSize, p.textScale) }, { x, y: y + l.boxH + 22, w: bw, h: room(cap.length * l.lineH, l.captionSize) });
      fadesIn(b, [c], at + plan.len * 0.5, 0.45, p.itemTimes, `pic:${i}`);
    }
  });
  return copyOf(p, b, f.finish());
};

/** What a full-screen slide's copy can't bring: callouts, slow zooms and maps. */
export const fullSlideLeavesOut = (p: FullSlideProps) => {
  const plan = slidePlan(p);
  const zooms = plan.slides.filter((_, i) => (p.slideZooms?.[i] ?? p.slowZoom ?? "off") !== "off").length;
  // Callouts became extras pinned to a slide (15 Nov 2026): neither comes across.
  const pinned = (p.extras ?? []).filter((e) => typeof e.slide === "number" && e.slide < plan.slides.length && !(e.kind === "reveal" && remadeAt(p, e.slide))).length;
  return { callouts: (p.callouts ?? []).filter((c) => c.slide < plan.slides.length).length + pinned, zooms, maps: plan.slides.filter(isMapSrc).length };
};

/**
 * A full-screen slide: each slide as a picture fitted in the slide area, with its caption, changing as it did; one
 * remade from its words as its words and pictures. `natural`: the slides' sizes, then the remade slides' pictures', in
 * order (`remadePictureList`).
 */
export const fullSlideAsRebuilt = (p: FullSlideProps, natural: Size[], m: Measure = ESTIMATE, scenes: (SlideScene | null)[] = []): Partial<RebuiltProps> => {
  const b = builder();
  const plan = slidePlan(p);
  const n = plan.slides.length;
  const area = { x: W * 0.074, y: H * 0.073, w: W * 0.835, h: H * 0.828 };
  const { starts, transition } = plan;
  const moving = transition === "move";
  const mv = { ...DEFAULT_ITEM_MOVES, ...p.itemMoves };
  const inAt = plan.slides.map((_, i) => (i ? starts[i] : hasIn(plan.animation) ? 0.15 : 0));
  const outAt = moving ? itemOutTimes(mv, inAt, () => area, W, H) : [];
  let remadeAfter = n; // where the next remade slide's pictures' sizes start in `natural`
  plan.slides.forEach((src, i) => {
    const st = remadeAt(p, i);
    if (!st && (!src || isMapSrc(src))) return;
    const first = i === 0;
    const last = i === n - 1;
    const next = starts[i + 1];
    // How a piece of slide i comes in (by the slide's change, or at `own` for a bullet) and goes with it.
    const inAndOut = (id: string, centre: { x: number; y: number }, own?: number) => {
      if (own !== undefined) b.step(id, { move: "fade-in", at: own, seconds: 0.45 });
      else if (moving) {
        const st: Omit<Step, "id" | "piece"> = { move: mv.in, at: inAt[i] };
        if (takesSide(mv.in)) st.from = mv.from && mv.from !== "centre" ? mv.from : "bottom";
        if (takesEdge(mv.in)) st.from = mv.from && !mv.from.includes("-") ? mv.from : "centre";
        if (!first || hasIn(plan.animation)) b.step(id, st);
      } else if (first) {
        if (hasIn(plan.animation)) b.step(id, { move: "fade-in", at: 0.15, seconds: 0.8 });
      } else if (transition === "cut") b.step(id, { move: "appear", at: starts[i] });
      else if (transition === "slide") b.step(id, { move: "fly-in", from: { x: centre.x + 1, y: centre.y }, at: starts[i] - 0.3, seconds: 0.6 });
      else b.step(id, { move: "fade-in", at: starts[i] - 0.3, seconds: 0.6 });
      if (last) return;
      if (moving) {
        const out: Omit<Step, "id" | "piece"> = { move: mv.out, at: outAt[i]! };
        if (takesSide(mv.out)) out.to = (mv.to && mv.to !== "centre" ? mv.to : "bottom") as Side;
        if (takesEdge(mv.out)) out.to = mv.to && !mv.to.includes("-") ? mv.to : "centre";
        b.step(id, out);
      } else if (transition === "cut") b.step(id, { move: "disappear", at: next });
      else if (transition === "slide") b.step(id, { move: "move", to: { x: centre.x - 1, y: centre.y }, at: next - 0.3, seconds: 0.6 });
      // Fading, the next comes in over this one, which goes once it's covered (or fades, under a see-through or remade one).
      else if (lookAt(p.looks, i + 1, plan.slides[i + 1]).cutout || remadeAt(p, i + 1)) b.step(id, { move: "fade-out", at: next - 0.3, seconds: 0.6 });
      else b.step(id, { move: "disappear", at: next + 0.3 });
    };
    if (st) {
      // Remade from its words: the heading and its rule with the slide, each bullet (with its marker) at its time.
      // Pictures beside the words: their sizes come after the slides' in `natural`.
      const pics = remadePics(st);
      const style = p.bulletStyle ?? "dash";
      const pl = remadePlaces(st, W, H, p.textScale, natural.slice(remadeAfter, remadeAfter + pics.length), style);
      remadeAfter += pics.length;
      const x0 = pl.x;
      const y0 = pl.area.y + pl.pad;
      const centreOf = (q: { x: number; y: number; w: number; h: number }) => ({ x: r4((q.x + q.w / 2) / W), y: r4((q.y + q.h / 2) / H) });
      const put = (name: string, q: Omit<Piece, "id" | "name" | "x" | "y" | "w" | "h">, box: { x: number; y: number; w: number; h: number }, own?: number) =>
        inAndOut(b.piece(name, q, box), centreOf(box), own);
      pics.forEach((pic, k) => {
        if (pl.pictures[k]) put(`slide-${i + 1}-picture${pics.length > 1 ? `-${k + 1}` : ""}`, { kind: "picture", src: pic.src, crop: pic.crop ?? null, ...pictureLook({}) }, pl.pictures[k]);
      });
      if (pl.heading) {
        const h = m.lines(pl.heading, pl.textW, pl.headSize, 700) * pl.headSize * 1.15;
        put(`slide-${i + 1}-heading`, { kind: "text", text: pl.heading, bold: true, balance: true, textSize: wordsAt(pl.headSize, p.textScale) }, { x: x0, y: y0, w: pl.textW, h: h + pl.headSize * 1.2 });
        put(`slide-${i + 1}-rule`, { kind: "shape", shape: "rect", fill: inkOf(p.colour), line: null }, { x: x0, y: y0 + h + pl.headSize * 0.45, w: 90, h: pl.ruleW });
      }
      const count = pl.lines.filter((l) => !l.level).length;
      const times = remadeTimes(st);
      const slideIn = first ? 0 : starts[i];
      let y = y0 + pl.headBlock;
      let top = -1;
      pl.lines.forEach(({ text, level }, k) => {
        const lm = remadeLine(level, pl.size, style, count);
        if (!level) top++;
        if (k) y += lm.gap;
        const w = pl.textW - lm.left - lm.markerW;
        const h = m.lines(text, w, lm.fontSize, 600) * lm.fontSize * 1.2;
        const textSize = wordsAt(lm.fontSize, p.textScale);
        const name = `slide-${i + 1}-bullet-${k + 1}`;
        const mark = bulletMark(lm.marker, Math.max(0, top));
        const link = mark ? { link: name } : {};
        put(name, { kind: "text", text, weight: 600, lineHeight: 1.2, textSize, ...link }, { x: x0 + lm.left + lm.markerW, y, w, h: h + lm.fontSize * 1.25 }, slideIn + times[k]);
        if (mark) put(`slide-${i + 1}-marker-${k + 1}`, { kind: "text", text: mark, weight: 600, textSize, link: name }, { x: x0 + lm.left, y, w: lm.markerW, h: lm.fontSize * 1.3 }, slideIn + times[k]);
        y += h;
      });
      return;
    }
    const look = lookAt(p.looks, i, src);
    const caption = (p.captions?.[i] ?? "").trim();
    const cap = caption ? slideCaption(1, p.textScale, p.captionSize) : null;
    const areaH = area.h - (cap?.h ?? 0);
    const k = p.crops?.[i] ?? { t: 0, r: 0, b: 0, l: 0 };
    const nat = natural[i];
    let w = area.w;
    let h = areaH;
    if (nat && nat.w > 0 && nat.h > 0) {
      const cw = nat.w * (1 - k.l - k.r);
      const ch = nat.h * (1 - k.t - k.b);
      const f = Math.min(area.w / cw, areaH / ch) * lookSize(look);
      w = cw * f;
      h = ch * f;
    }
    const place = { x: area.x + (area.w - w) / 2, y: area.y + (areaH - h) / 2, w, h };
    // Sliding across, slides move a whole frame's width, as a strip.
    const centre = { x: r4((place.x + w / 2) / W), y: r4((place.y + h / 2) / H) };
    // From a deck (2 Dec 2026): the slide's own words, shapes and pictures as pieces where the slide shows them (its
    // crop kept), each coming and going as the slide did, in place of the slide's picture.
    const scene = scenes[i];
    if (scene?.pieces.length) {
      const cw = 1 - k.l - k.r;
      const ch = 1 - k.t - k.b;
      // How much smaller than filling the frame the slide is drawn, for sizes in pixels (outlines).
      const fillsH = H * Math.min(1, (W / H) / (scene.aspect || W / H));
      const shrink = place.h / ch / fillsH;
      scene.pieces.forEach(({ x, y, w: pw, h: ph, name, ...q }, j) => {
        const fx = (x - k.l) / cw;
        const fy = (y - k.t) / ch;
        const fw = pw / cw;
        const fh = ph / ch;
        if (fx + fw <= 0 || fy + fh <= 0 || fx >= 1 || fy >= 1) return; // cropped away
        const box = { x: place.x + fx * place.w, y: place.y + fy * place.h, w: fw * place.w, h: fh * place.h };
        const own = {
          ...q,
          ...(q.lineW ? { lineW: r4(q.lineW * shrink) } : {}),
          // Groups and links are named per slide, so two slides' "item-2" stay apart.
          ...(q.group ? { group: `slide-${i + 1}-${q.group}` } : {}),
          ...(q.link ? { link: `slide-${i + 1}-${q.link}` } : {}),
        };
        inAndOut(b.piece(`slide-${i + 1}-${name || j + 1}`, own, box), { x: r4((box.x + box.w / 2) / W), y: r4((box.y + box.h / 2) / H) });
      });
    }
    const ids = scene?.pieces.length ? [] : [b.piece(`slide-${i + 1}`, { kind: "picture", src, crop: p.crops?.[i] ?? null, ...pictureLook(look) }, place)];
    let capId: string | null = null;
    if (cap) {
      // Left or right, the caption lines up with the slide's edge, as the graphic draws it.
      const strip = (p.captionAlign ?? "center") === "center" ? { x: area.x, w: area.w } : { x: place.x, w: place.w };
      const lines = m.lines(caption, strip.w, cap.size, 600);
      capId = b.piece(`caption-${i + 1}`, { kind: "text", text: caption, weight: 600, align: p.captionAlign ?? "center", lineHeight: 1.25, textSize: wordsAt(cap.size, p.textScale) }, { x: strip.x, y: area.y + areaH + (cap.h - lines * cap.size * 1.25) / 2, w: strip.w, h: room(lines * cap.size * 1.25, cap.size) });
    }
    const [id] = ids;
    if (id) inAndOut(id, centre);
    if (capId) {
      b.step(capId, { move: "fade-in", at: (first ? 0 : starts[i]) + 0.25, seconds: 0.5 });
      if (!last) b.step(capId, moving ? { move: "fade-out", at: outAt[i]!, seconds: 0.3 } : transition === "cut" ? { move: "disappear", at: next } : transition === "slide" ? { move: "fly-out", to: "left", at: next - 0.3, seconds: 0.6 } : { move: "fade-out", at: next - 0.3, seconds: 0.3 });
    }
  });
  // The last slide goes as the graphic does: everything fades at the end (the background stays).
  return copyOf(p, b, { backdrop: footageOr(p), animation: hasOut(plan.animation) ? "out" : "none" });
};

/** The copy of a graphic, by its type (pictures' sizes in pixels, in the order the graphic lists them). */
export const rebuildOf = (type: Rebuildable, props: Record<string, unknown>, natural: Size[] = [], m: Measure = ESTIMATE, scenes: (SlideScene | null)[] = []): Partial<RebuiltProps> => {
  if (type === "sidePanel") return sidePanelAsRebuilt(props as SidePanelProps, natural, m);
  if (type === "popupBox") return popupBoxAsRebuilt(props as PopupBoxProps, m);
  if (type === "lowerThird") return lowerThirdAsRebuilt(props as LowerThirdProps);
  if (type === "quote") return quoteAsRebuilt(props as QuoteProps, m);
  if (type === "pictures") return picturesAsRebuilt(props as PicturesProps, natural);
  return fullSlideAsRebuilt(props as FullSlideProps, natural, m, scenes);
};

/** How long the copy will be, if longer than the graphic (so its timings fit), to say so before copying. */
export const rebuildLonger = (type: Rebuildable, props: Record<string, unknown>): number | null => {
  const d = rebuildOf(type, props).durationInSeconds;
  return d && d > (props.durationInSeconds as number) ? d : null;
};
