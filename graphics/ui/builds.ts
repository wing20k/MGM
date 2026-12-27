// A deck's builds, from Keynote's "all stages" export: every build step as its
// own image. Each slide's steps are matched to it, then each step is compared
// with the one before to find what appeared, so the finished slide can be
// shown with a reveal over each piece. Runs in the page, on canvases, so no
// extra tools are needed on the Mac.
import type { Extra } from "../src/mgm/extras";

export type Pixels = { w: number; h: number; data: Uint8ClampedArray };

// An area to cover, as fractions of the slide, uncovered at step `step` (from 1).
export type Reveal = { x: number; y: number; w: number; h: number; cover: string; step: number; says?: string[] };

export type SlideBuilds =
  // Steps the slide goes through, first (nothing built yet) to last (the slide).
  | { kind: "reveals"; steps: string[]; reveals: Reveal[] }
  // Something disappears, or appears over what's already there: a cover can't redo that.
  | { kind: "steps"; steps: string[] };

// Times for reveals made from builds: the first at 1 s, then one every 1.5 s,
// each a 0.5 s fade; the slide holds for 3 s after the last.
export const BUILD_FIRST = 1;
export const BUILD_GAP = 1.5;
export const BUILD_LENGTH = 0.5;
export const BUILD_HOLD = 3;

export const load = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Couldn't load ${url}`));
    img.src = url;
  });

export const pixels = (img: HTMLImageElement, w = img.naturalWidth, h = img.naturalHeight): Pixels => {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  return { w, h, data: ctx.getImageData(0, 0, w, h).data };
};

const THUMB_W = 192;
const thumb = async (url: string) => {
  const img = await load(url);
  return pixels(img, THUMB_W, Math.max(1, Math.round((THUMB_W * img.naturalHeight) / img.naturalWidth)));
};

// Mean difference per channel, 0–255.
const meanDiff = (a: Pixels, b: Pixels) => {
  if (a.w !== b.w || a.h !== b.h) return 255;
  let sum = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    sum += Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
  }
  return sum / ((a.data.length / 4) * 3);
};

/**
 * Splits the step images among the slides: each slide's steps run up to the
 * first one that looks like the slide itself. → step urls per slide (one step
 * means no builds), or null if they can't be matched up.
 */
export const groupSteps = async (slides: string[], steps: string[]): Promise<string[][] | null> => {
  const s = await Promise.all(slides.map(thumb));
  const t = await Promise.all(steps.map(thumb));
  const out: string[][] = [];
  let j = 0;
  for (let i = 0; i < slides.length; i++) {
    let k = j;
    while (k < steps.length && meanDiff(s[i], t[k]) > 0.5) k++;
    if (k === steps.length) return null;
    out.push(steps.slice(j, k + 1));
    j = k + 1;
  }
  return j === steps.length ? out : null;
};

const CHANGED = 60; // summed RGB difference that counts as a change
const OFF = 6; // per channel, how far from the cover colour still counts as cover

export type Box = { x0: number; y0: number; x1: number; y1: number };

/**
 * What appeared between two steps: changed pixels grouped into separate areas
 * (two things building in together stay separate), each as a box.
 */
const changedAreas = (a: Pixels, b: Pixels): Box[] => {
  const { w, h } = a;
  const cell = Math.max(8, Math.round(w * 0.008));
  const cw = Math.ceil(w / cell);
  const ch = Math.ceil(h / cell);
  const cells: (Box | null)[] = new Array(cw * ch).fill(null);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
      if (d <= CHANGED) continue;
      const c = Math.floor(y / cell) * cw + Math.floor(x / cell);
      const e = cells[c];
      if (!e) cells[c] = { x0: x, y0: y, x1: x, y1: y };
      else (e.x0 = Math.min(e.x0, x), e.y0 = Math.min(e.y0, y), e.x1 = Math.max(e.x1, x), e.y1 = Math.max(e.y1, y));
    }
  }
  // Cells within one cell of each other belong to the same area.
  const seen = new Uint8Array(cw * ch);
  const areas: Box[] = [];
  for (let start = 0; start < cells.length; start++) {
    if (!cells[start] || seen[start]) continue;
    const box = { ...cells[start]! };
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const c = stack.pop()!;
      const cx = c % cw;
      const cy = Math.floor(c / cw);
      const e = cells[c]!;
      box.x0 = Math.min(box.x0, e.x0);
      box.y0 = Math.min(box.y0, e.y0);
      box.x1 = Math.max(box.x1, e.x1);
      box.y1 = Math.max(box.y1, e.y1);
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          const n = ny * cw + nx;
          if (nx < 0 || ny < 0 || nx >= cw || ny >= ch || seen[n] || !cells[n]) continue;
          seen[n] = 1;
          stack.push(n);
        }
      }
    }
    areas.push(box);
  }
  return areas;
};

/** The colour filling a box in an image, if it's (almost) all one colour. */
const flatColour = (p: Pixels, b: Box): string | null => {
  const counts = new Map<number, number>();
  for (let y = b.y0; y <= b.y1; y += 2) {
    for (let x = b.x0; x <= b.x1; x += 2) {
      const i = (y * p.w + x) * 4;
      const key = (p.data[i] << 16) | (p.data[i + 1] << 8) | p.data[i + 2];
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const [key] = [...counts.entries()].sort((x, y) => y[1] - x[1])[0] ?? [];
  if (key === undefined) return null;
  const c = [(key >> 16) & 255, (key >> 8) & 255, key & 255];
  let off = 0;
  let n = 0;
  for (let y = b.y0; y <= b.y1; y++) {
    for (let x = b.x0; x <= b.x1; x++) {
      const i = (y * p.w + x) * 4;
      n++;
      if (Math.abs(p.data[i] - c[0]) > OFF || Math.abs(p.data[i + 1] - c[1]) > OFF || Math.abs(p.data[i + 2] - c[2]) > OFF) off++;
    }
  }
  return off <= n * 0.01 ? `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}` : null;
};

// A strip just outside a box is clear if it's all cover colour, give or take its
// ends (a piece's box often touches a neighbour at a corner).
const ENDS = 1;
const rowPlain = (y: number, x0: number, x1: number, plain: (x: number, y: number) => boolean) => {
  for (let x = x0 + ENDS; x <= x1 - ENDS; x++) if (!plain(x, y)) return false;
  return true;
};
const colPlain = (x: number, y0: number, y1: number, plain: (x: number, y: number) => boolean) => {
  for (let y = y0 + ENDS; y <= y1 - ENDS; y++) if (!plain(x, y)) return false;
  return true;
};

/**
 * Grows each edge of a box by up to `pad` pixels while the strip it takes in
 * is all `cover` in `p`, so a cover reaches a little past what it hides.
 */
export const padBox = (p: Pixels, box: Box, cover: string, pad: number): Box => {
  const { w, h } = p;
  const c = [1, 3, 5].map((k) => parseInt(cover.slice(k, k + 2), 16));
  const plain = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return Math.abs(p.data[i] - c[0]) <= OFF && Math.abs(p.data[i + 1] - c[1]) <= OFF && Math.abs(p.data[i + 2] - c[2]) <= OFF;
  };
  const use = { ...box };
  for (let n = 0; n < pad; n++) {
    if (use.y0 > 0 && rowPlain(use.y0 - 1, use.x0, use.x1, plain)) use.y0--;
    if (use.y1 < h - 1 && rowPlain(use.y1 + 1, use.x0, use.x1, plain)) use.y1++;
    if (use.x0 > 0 && colPlain(use.x0 - 1, use.y0, use.y1, plain)) use.x0--;
    if (use.x1 < w - 1 && colPlain(use.x1 + 1, use.y0, use.y1, plain)) use.x1++;
  }
  return use;
};

/** One slide's steps → reveals for each piece that appears, or "steps" if a cover can't do it. */
export const analyseBuilds = async (steps: string[]): Promise<SlideBuilds> => {
  const imgs = await Promise.all(steps.map(load));
  const px = imgs.map((img) => pixels(img));
  const reveals: Reveal[] = [];
  for (let k = 1; k < px.length; k++) {
    const a = px[k - 1];
    const b = px[k];
    if (a.w !== b.w || a.h !== b.h) return { kind: "steps", steps };
    const { w, h } = a;
    // A little room around each piece catches its soft edges, so a line right on
    // the edge never shows as a hairline. Each edge gets it where that room is clear.
    const pad = Math.round(w * 0.005);
    for (const box of changedAreas(a, b)) {
      // The cover is the step before, so the area must have been plain then.
      const cover = flatColour(a, box);
      if (!cover) return { kind: "steps", steps };
      const use = padBox(a, box, cover, pad);
      reveals.push({ x: use.x0 / w, y: use.y0 / h, w: (use.x1 + 1 - use.x0) / w, h: (use.y1 + 1 - use.y0) / h, cover, step: k });
    }
  }
  return { kind: "reveals", steps, reveals };
};

/** Reveals (extras pinned to slide `slide`) for its builds, timed one step after another. */
export const buildReveals = (b: { reveals: Reveal[] }, slide: number, newId: () => string, first = BUILD_FIRST): Extra[] =>
  b.reveals.map((r) => ({
    id: newId(),
    kind: "reveal",
    slide,
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
    at: first + (r.step - 1) * BUILD_GAP,
    drawSeconds: BUILD_LENGTH,
    cover: r.cover,
    ...(r.says ? { says: r.says } : {}),
  }));

/** How long a slide needs to show all its builds and then hold (`steps` counts the start, with nothing built). */
export const buildSeconds = (steps: number, first = BUILD_FIRST) => first + (steps - 2) * BUILD_GAP + BUILD_LENGTH + BUILD_HOLD;
