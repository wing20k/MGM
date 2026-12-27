// Text on a slide image, as items to reveal one at a time: each bullet (with
// its wrapped lines) or paragraph. Found from the picture alone, so it works
// for any slide image: lines are runs of rows with ink, a small blob at the
// start of a line is a bullet, and lines close together and the same size
// belong to one item. The topmost item (usually the title) stays showing.
// Works on plain backgrounds; slides that don't look like text give nothing.
import { type Box, load, padBox, type Pixels, pixels, type Reveal } from "./builds";
import { comesIn, type LineBox, type TextLine } from "./slideLines";

type Line = Box & { n: number; base: number; bullet?: boolean };
type Item = Box & { lines: Line[]; bullet: boolean };

const INK = 40; // summed RGB difference from the background that counts as ink
const MAX_ITEMS = 12; // more than this and it's a diagram, not a list
const TEXT_SHARE = 0.7; // how much of a slide's ink must be text for it to be revealed automatically
const BACKGROUND_SHARE = 0.6; // a picture over more of the slide than this is its background, not something beside the text

const med = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)] ?? 0;
};
const lh = (b: Box) => b.y1 - b.y0 + 1;

const background = (p: Pixels) => {
  const counts = new Map<number, number>();
  for (let i = 0; i < p.data.length; i += 16) {
    const k = (p.data[i] << 16) | (p.data[i + 1] << 8) | p.data[i + 2];
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const k = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0xffffff;
  return [(k >> 16) & 255, (k >> 8) & 255, k & 255];
};

/** Ink grouped into blocks: pieces within a few cells sideways, touching up and down. */
const blocks = (W: number, H: number, ink: (x: number, y: number) => boolean) => {
  const cell = 6;
  const cw = Math.ceil(W / cell);
  const ch = Math.ceil(H / cell);
  const cells: (Box & { n: number })[] = new Array(cw * ch);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!ink(x, y)) continue;
      const k = Math.floor(y / cell) * cw + Math.floor(x / cell);
      const e = cells[k];
      if (!e) cells[k] = { x0: x, y0: y, x1: x, y1: y, n: 1 };
      else (e.x0 = Math.min(e.x0, x), e.y0 = Math.min(e.y0, y), e.x1 = Math.max(e.x1, x), e.y1 = Math.max(e.y1, y), e.n++);
    }
  }
  const hx = Math.ceil((W * 0.02) / cell);
  const seen = new Uint8Array(cw * ch);
  const out: (Box & { n: number })[] = [];
  for (let s = 0; s < cells.length; s++) {
    if (!cells[s] || seen[s]) continue;
    const b = { ...cells[s], n: 0 };
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const k = stack.pop()!;
      const e = cells[k];
      (b.x0 = Math.min(b.x0, e.x0), b.y0 = Math.min(b.y0, e.y0), b.x1 = Math.max(b.x1, e.x1), b.y1 = Math.max(b.y1, e.y1), (b.n += e.n));
      const cx = k % cw;
      const cy = Math.floor(k / cw);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -hx; dx <= hx; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          const n = ny * cw + nx;
          if (nx < 0 || ny < 0 || nx >= cw || ny >= ch || seen[n] || !cells[n]) continue;
          seen[n] = 1;
          stack.push(n);
        }
      }
    }
    out.push(b);
  }
  return out;
};

/** An area of the slide, as fractions of it. */
export type Area = { x: number; y: number; w: number; h: number };

/** Pixels inside any of the areas (with a little room round each), or null if there are none. */
const areaMask = (W: number, H: number, areas: Area[]) => {
  if (!areas.length) return null;
  const mask = new Uint8Array(W * H);
  const pad = Math.round(W * 0.004);
  for (const a of areas) {
    const x0 = Math.max(0, Math.floor(a.x * W) - pad);
    const x1 = Math.min(W - 1, Math.ceil((a.x + a.w) * W) + pad);
    const y0 = Math.max(0, Math.floor(a.y * H) - pad);
    const y1 = Math.min(H - 1, Math.ceil((a.y + a.h) * H) + pad);
    for (let y = y0; y <= y1; y++) mask.fill(1, y * W + x0, y * W + x1 + 1);
  }
  return mask;
};

/**
 * The slide's text items, top to bottom, with the background colour. `skip`:
 * areas that aren't text (the deck's own pictures, charts and tables), whose ink is ignored.
 */
export const findTextItems = (p: Pixels, paragraphs?: number, skip: Area[] = []): { items: Item[]; cover: string; mh: number; ink: number } => {
  const { w: W, h: H, data } = p;
  const bg = background(p);
  const cover = `#${bg.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  const mask = areaMask(W, H, skip);
  const ink = (x: number, y: number) => {
    if (mask?.[y * W + x]) return false;
    const i = (y * W + x) * 4;
    return Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]) > INK;
  };

  // Solid areas (bands, pictures) and specks aren't text. Text is never more
  // than about half ink, however wide a line runs.
  const all = blocks(W, H, ink);
  const solid = (b: Box & { n: number }) => {
    const w = b.x1 - b.x0 + 1;
    return b.n / (w * lh(b)) > 0.5 && (w > W * 0.9 || w * lh(b) > (W * 0.05) ** 2);
  };
  const fixed = all.filter(solid);
  // All the ink on the slide except bands (a footer or header bar), to judge how much of it is text.
  const inkTotal = all.filter((b) => !(solid(b) && b.x1 - b.x0 + 1 > W * 0.9)).reduce((a, b) => a + b.n, 0);
  const textBlocks = all.filter((b) => !solid(b) && (b.x1 - b.x0 + 1) * lh(b) >= 30);

  // Lines in each block: runs of rows with ink. The baseline is the last row
  // with plenty of ink, so lines compare by size whether or not they have descenders.
  const lines: Line[] = [];
  for (const b of textBlocks) {
    let start = -1;
    const rows: number[] = [];
    for (let y = b.y0; y <= b.y1 + 1; y++) {
      let n = 0;
      if (y <= b.y1) for (let x = b.x0; x <= b.x1; x++) n += ink(x, y) ? 1 : 0;
      if (n && start < 0) start = y;
      if (n) rows.push(n);
      if (!n && start >= 0) {
        let x0 = b.x1;
        let x1 = b.x0;
        for (let yy = start; yy < y; yy++) for (let x = b.x0; x <= b.x1; x++) if (ink(x, yy)) (x0 = Math.min(x0, x), x1 = Math.max(x1, x));
        const peak = Math.max(...rows);
        let base = rows.length - 1;
        while (base > 0 && rows[base] < peak * 0.4) base--;
        lines.push({ x0, y0: start, x1, y1: y - 1, n: rows.reduce((a, c) => a + c, 0), base: start + base });
        start = -1;
        rows.length = 0;
      }
    }
  }
  // Typical line height, from lines that look like text (much wider than tall).
  const wide = lines.filter((l) => l.x1 - l.x0 > lh(l) * 3);
  const mh = med((wide.length ? wide : lines).map(lh));
  if (!mh) return { items: [], cover, mh, ink: inkTotal };
  const small = (l: Box) => lh(l) < mh * 0.5 && l.x1 - l.x0 < mh * 0.6;
  // Drop specks inside another line (dots of i's, accents) and lines on pictures.
  const inside = (a: Box, b: Box) => b.x0 <= a.x0 && b.x1 >= a.x1 && b.y0 <= a.y0 + 2 && b.y1 >= a.y1 - 2;
  const kept = lines.filter(
    (l) => lh(l) >= mh * 0.15 && !lines.some((o) => o !== l && small(l) && !small(o) && inside(l, o)) && !fixed.some((f) => inside(l, f)),
  );

  // Pieces of one line from different blocks (a bullet and its text, a wide gap):
  // side by side and overlapping vertically. A small blob that starts a line is its bullet.
  const same = (a: Box, b: Box) => Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.5 * Math.min(lh(a), lh(b));
  kept.sort((a, b) => a.x0 - b.x0);
  const joined: (Line & { lone: boolean })[] = [];
  for (const l of kept) {
    const left = joined.find((o) => same(o, l) && l.x0 >= o.x0 && l.x0 - o.x1 < Math.max(lh(o), lh(l)) * (small(o) ? 3 : 1.1));
    if (!left) {
      joined.push({ ...l, lone: true });
      continue;
    }
    if (left.lone && small(left)) (left.bullet = true, left.y0 = l.y0, left.y1 = l.y1, left.base = l.base);
    else (left.y0 = Math.min(left.y0, l.y0), left.y1 = Math.max(left.y1, l.y1), left.base = Math.max(left.base, l.base));
    left.x1 = Math.max(left.x1, l.x1);
    left.n += l.n;
    left.lone = false;
  }
  const text = joined.filter((l) => !small(l) || l.bullet).sort((a, b) => a.y0 - b.y0);
  // A bullet close to its text is part of the same line: a small blob, then a gap.
  const colInk = (x: number, l: Box) => {
    for (let y = l.y0; y <= l.y1; y++) if (ink(x, y)) return true;
    return false;
  };
  for (const l of text) {
    if (l.bullet) continue;
    let x = l.x0;
    let top = l.y1;
    let bot = l.y0;
    for (; x <= l.x1 && colInk(x, l); x++) for (let y = l.y0; y <= l.y1; y++) if (ink(x, y)) (top = Math.min(top, y), bot = Math.max(bot, y));
    const blobW = x - l.x0;
    let gap = 0;
    for (; x <= l.x1 && !colInk(x, l); x++) gap++;
    l.bullet = bot - top + 1 < lh(l) * 0.45 && blobW < lh(l) * 0.6 && gap > lh(l) * 0.2 && x <= l.x1;
  }
  const size = (l: Line) => l.base - l.y0 + 1;

  const gaps: number[] = [];
  for (let i = 1; i < text.length; i++) {
    const g = text[i].y0 - text[i - 1].y1;
    if (g > 0 && g < mh * 1.5) gaps.push(g);
  }
  const mg = med(gaps);
  // Each line joins the item above it (overlapping sideways) unless it's a bullet,
  // further down than a wrapped line would be, outdented, or a different size.
  const items: Item[] = [];
  for (const l of text) {
    const cur = [...items].reverse().find((it) => it.x0 < l.x1 && l.x0 < it.x1 && it.y1 < l.y0 + 2);
    const last = cur?.lines[cur.lines.length - 1];
    const join =
      cur &&
      last &&
      !l.bullet &&
      l.y0 - last.y1 <= mg * 1.35 + 1 &&
      l.x0 >= cur.x0 - mh * 0.3 &&
      Math.abs(size(l) - size(last)) < Math.min(size(l), size(last)) * 0.15;
    if (cur && join) (cur.x0 = Math.min(cur.x0, l.x0), cur.x1 = Math.max(cur.x1, l.x1), (cur.y1 = l.y1), cur.lines.push(l));
    else items.push({ x0: l.x0, y0: l.y0, x1: l.x1, y1: l.y1, lines: [l], bullet: !!l.bullet });
  }
  if (paragraphs) fitCount(items, paragraphs, mg);
  return { items: items.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0), cover, mh, ink: inkTotal };
};

/**
 * Nudges the items towards the deck's own paragraph count: splits an item at a
 * clearly wider gap between its lines, or joins two that sit as close as wrapped
 * lines. Only when the count is near what was found, and only where the spacing
 * agrees, so a wrong count can't do much.
 */
const fitCount = (items: Item[], want: number, mg: number) => {
  if (Math.abs(want - items.length) > 3) return;
  // A line that stops well short of the item's right edge usually ends a paragraph.
  while (items.length < want) {
    let best: { item: Item; at: number; score: number } | null = null;
    for (const item of items) {
      for (let k = 1; k < item.lines.length; k++) {
        const gap = item.lines[k].y0 - item.lines[k - 1].y1;
        const short = (item.x1 - item.lines[k - 1].x1) / (item.x1 - item.x0 + 1);
        const score = (gap > mg * 1.1 ? gap / mg : 0) + (short > 0.15 ? short : 0);
        if (score > 0 && (!best || score > best.score)) best = { item, at: k, score };
      }
    }
    if (!best) return;
    const { item, at } = best;
    const rest = item.lines.splice(at);
    const box = (ls: Line[]) => ({ x0: Math.min(...ls.map((l) => l.x0)), x1: Math.max(...ls.map((l) => l.x1)), y0: ls[0].y0, y1: ls[ls.length - 1].y1 });
    Object.assign(item, box(item.lines));
    items.push({ ...box(rest), lines: rest, bullet: false });
    items.sort((a, b) => a.y0 - b.y0);
  }
  while (items.length > want) {
    let best: { i: number; gap: number } | null = null;
    for (let i = 1; i < items.length; i++) {
      const a = items[i - 1];
      const b = items[i];
      const gap = b.y0 - a.y1;
      if (b.bullet || i === 1 || gap < 0 || gap > mg * 1.5 || b.x1 < a.x0 || a.x1 < b.x0) continue;
      if (!best || gap < best.gap) best = { i, gap };
    }
    if (!best) return;
    const [a, b] = [items[best.i - 1], items[best.i]];
    Object.assign(a, { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y1: b.y1, lines: [...a.lines, ...b.lines] });
    items.splice(best.i, 1);
  }
};

/** What a .pptx says about a slide, for finding its text beside pictures. */
export type DeckLayout = {
  // Its pictures, charts, tables and SmartArt.
  pictures: Area[];
  // Its text boxes; `title` for the title placeholder.
  textBoxes: (Area & { title?: boolean })[];
  // Its paragraphs outside charts, tables and SmartArt.
  paragraphs?: number;
  // Drawn shapes, lines and pictures with no words, its own and its layout's (a frame round a photo, a rule): not text.
  shapes?: Area[];
};

const centreIn = (b: Box, a: Area, W: number, H: number) => {
  const [x, y] = [(b.x0 + b.x1) / 2 / W, (b.y0 + b.y1) / 2 / H];
  const m = 0.02; // a little room: text can run just past its box
  return x >= a.x - m && x <= a.x + a.w + m && y >= a.y - m && y <= a.y + a.h + m;
};

/**
 * Reveals for a slide's text, one per item after the first (the title, which
 * stays showing), in reading order. [] if it doesn't look like a text slide.
 * `paragraphs` is the deck's own count for the slide, if known.
 *
 * `deck`, from a .pptx: a slide with pictures, charts or tables and a title is
 * read with their ink left out (one over most of the slide is its background, and
 * is kept), the title in its own box (it can be bigger than the rest), and only
 * text inside the slide's own text boxes revealed. Slides without a title (photos
 * with captions, mostly) or where that finds nothing are read from the picture alone.
 */
export const textReveals = async (url: string, paragraphs?: number, deck?: DeckLayout): Promise<Reveal[]> => {
  const p = pixels(await load(url));
  const skip = deck?.pictures.filter((a) => a.w * a.h < BACKGROUND_SHARE) ?? [];
  const title = deck?.textBoxes.find((b) => b.title);
  if (skip.length && title) {
    const read = (leaveOut: Area[]) => {
      const found = findTextItems(p, deck!.paragraphs, leaveOut);
      const boxes = deck!.textBoxes.filter((b) => !b.title);
      const [top, ...rest] = found.items;
      const inBoxes = top && centreIn(top, title, p.w, p.h) ? [top, ...rest.filter((it) => boxes.some((b) => centreIn(it, b, p.w, p.h)))] : [];
      return revealsFor(p, found, inBoxes, true);
    };
    const reveals = read(skip);
    if (reveals.length) return reveals;
    // Drawn shapes aren't text either (25 Nov 2026): a frame round the picture joins the lines beside it into one
    // block. Read again without them, it counts only when it finds the deck's own paragraphs, as a list whose wrapped
    // lines don't line up can be split wrongly, and none is better than wrong ones.
    const shapes = deck!.shapes?.filter((a) => a.w * a.h < BACKGROUND_SHARE) ?? [];
    if (shapes.length && deck!.paragraphs !== undefined) {
      const again = read([...skip, ...shapes]);
      if (again.length && again.length + 1 === deck!.paragraphs) return again;
    }
  }
  const found = findTextItems(p, paragraphs);
  return revealsFor(p, found, found.items, false);
};

/**
 * A slide's picture, a line at a time: a reveal for each thing that comes in, with its words (`says`), or null if its
 * lines can't all be matched to the deck's (`slideLines.ts`). `pictures`: its pictures and charts; `shapes`: what's drawn on it.
 */
export const lineReveals = async (url: string, boxes: LineBox[], pictures: Area[] = [], shapes: Area[] = []): Promise<(Reveal & { says: string[] })[] | null> => {
  const p = pixels(await load(url));
  return linesOnPicture(p, boxes, pictures, shapes);
};

/** The colour all round a box, if it's one colour (a card's, when the words are on one). */
const roundIt = (p: Pixels, b: Box): string | null => {
  const at = (x: number, y: number) => (Math.max(0, Math.min(p.h - 1, y)) * p.w + Math.max(0, Math.min(p.w - 1, x))) * 4;
  const ring: number[] = [];
  for (let x = b.x0 - 2; x <= b.x1 + 2; x++) ring.push(at(x, b.y0 - 2), at(x, b.y1 + 2));
  for (let y = b.y0 - 2; y <= b.y1 + 2; y++) ring.push(at(b.x0 - 2, y), at(b.x1 + 2, y));
  const c = [0, 1, 2].map((k) => med(ring.map((i) => p.data[i + k])));
  const same = ring.filter((i) => c.every((v, k) => Math.abs(p.data[i + k] - v) <= 6)).length;
  return same >= ring.length * 0.9 ? `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}` : null;
};

export const linesOnPicture = (p: Pixels, boxes: LineBox[], pictures: Area[] = [], shapes: Area[] = []): (Reveal & { says: string[] })[] | null => {
  const small = (a: Area) => a.w * a.h < BACKGROUND_SHARE;
  const bg = background(p);
  const ink = (x: number, y: number) => {
    const i = (y * p.w + x) * 4;
    return Math.abs(p.data[i] - bg[0]) + Math.abs(p.data[i + 1] - bg[1]) + Math.abs(p.data[i + 2] - bg[2]) > INK;
  };
  // A shape's box can lie over words it doesn't touch (a curve in a corner), so its lines are first looked for with it there.
  const tries = [pictures.filter(small), [...pictures, ...shapes].filter(small), []];
  for (const leaveOut of tries) {
    const found = findTextItems(p, undefined, leaveOut);
    const lines = found.items.flatMap((it) => it.lines).filter((l) => l.n / ((l.x1 - l.x0 + 1) * lh(l)) < 0.55);
    const parts = comesIn(boxes, lines, p.w, p.h);
    if (!parts) continue;
    const pad = Math.round(p.w * 0.005);
    const out = parts.map(({ texts, lines: own }, k) => {
      const box = { x0: Math.min(...own.map((l) => l.x0)), y0: Math.min(...own.map((l) => l.y0)), x1: Math.max(...own.map((l) => l.x1)), y1: Math.max(...own.map((l) => l.y1)) };
      const cover = roundIt(p, box);
      const b = padBox(p, box, cover ?? found.cover, pad);
      return { b, plain: !!cover, lines: own, reveal: { x: b.x0 / p.w, y: b.y0 / p.h, w: (b.x1 + 1 - b.x0) / p.w, h: (b.y1 + 1 - b.y0) / p.h, cover: cover ?? found.cover, step: k + 1, says: texts } };
    });
    if (out.some((o) => !o.plain)) continue;
    // A cover mustn't hide anything but its own words.
    const over = (a: Box, l: Box) => Math.min(a.x1, l.x1) > Math.max(a.x0, l.x0) && Math.min(a.y1, l.y1) - Math.max(a.y0, l.y0) > lh(l) * 0.25;
    if (out.some((o) => lines.some((l) => !o.lines.includes(l) && over(o.b, l)))) continue;
    // Nor leave the end of a line showing, where a shape that was left out lies over it.
    const mask = areaMask(p.w, p.h, leaveOut.filter((a) => shapes.includes(a)));
    const cut = (l: TextLine) => {
      if (!mask) return false;
      for (let y = l.y0; y <= l.y1; y++) for (let d = 1; d <= lh(l) * 0.6; d++) for (const x of [l.x0 - d, l.x1 + d]) if (x >= 0 && x < p.w && mask[y * p.w + x] && ink(x, y)) return true;
      return false;
    };
    if (out.some((o) => o.lines.some(cut))) continue;
    return out.map((o) => o.reveal);
  }
  return null;
};

/** Reveals for `candidates` (from `found`), if they look like a text slide; `bigTitle`: the first can be bigger. */
const revealsFor = (p: Pixels, found: ReturnType<typeof findTextItems>, candidates: Item[], bigTitle: boolean): Reveal[] => {
  const { cover } = found;
  // With a big title and little else (a title and one point), the usual line
  // height would be the title's: measure it from the lines below.
  const below = bigTitle ? candidates.slice(1).flatMap((it) => it.lines.map(lh)) : [];
  const mh = below.length ? med(below) : found.mh;
  // Only items whose every line looks like text: about the usual height, wider
  // than tall, and lightly inked. Parts of diagrams, maps and charts aren't.
  const textLike = (l: Line) => {
    const h = lh(l);
    const w = l.x1 - l.x0 + 1;
    const ink = l.n / (w * h);
    return h > mh * 0.6 && h < mh * 1.6 && (l.bullet || w > h * 2) && ink > 0.05 && ink < 0.5;
  };
  // A title found in its own box can be bigger than the rest.
  const titleLike = (l: Line) => {
    const h = lh(l);
    const w = l.x1 - l.x0 + 1;
    const ink = l.n / (w * h);
    return h > mh * 0.6 && h < mh * 4 && w > h * 2 && ink > 0.05 && ink < 0.5;
  };
  const [top, ...rest] = candidates;
  const items = bigTitle ? (top?.lines.every(titleLike) ? [top, ...rest.filter((it) => it.lines.every(textLike))] : []) : candidates.filter((it) => it.lines.every(textLike));
  if (items.length < 2 || items.length > MAX_ITEMS || found.items.length > MAX_ITEMS * 1.5) return [];
  // A text slide: nearly all its ink is in those items. Pictures, charts and
  // diagrams mixed in make it a slide to reveal by hand.
  const textInk = items.reduce((a, it) => a + it.lines.reduce((b, l) => b + l.n, 0), 0);
  if (textInk < found.ink * TEXT_SHARE) return [];
  const pad = Math.round(p.w * 0.005);
  return items.slice(1).map((it, k) => {
    const b = padBox(p, it, cover, pad);
    return { x: b.x0 / p.w, y: b.y0 / p.h, w: (b.x1 + 1 - b.x0) / p.w, h: (b.y1 + 1 - b.y0) / p.h, cover, step: k + 1 };
  });
};
