// A slide's picture, a line at a time (27 Dec 2026): which of the lines found on it are each of the deck's paragraphs, so
// each can be covered until it's said. The picture says where the lines are and the deck what they say. A slide whose
// lines can't all be told apart gives null: one with the wrong words covered is worse than one with none.
import type { Box } from "./builds";
import { isSource } from "../src/mgm/tooQuick";
import { saysWho } from "./stays";

/** A line on the picture (pixels). `base`: its last row with plenty of ink. */
export type TextLine = Box & { base: number; bullet?: boolean };
/** One row of a box: its line, or the pieces of it either side of a wide gap. */
type Row = TextLine & { of: TextLine[] };
/** A text box: its place as fractions of the slide, and its paragraphs. */
export type LineBox = { x: number; y: number; w: number; h: number; title?: boolean; paras: { text: string; bullet?: boolean | null }[] };
/** What comes in together: its paragraphs, and the lines they're on. */
export type Together = { texts: string[]; lines: TextLine[] };

const ROOM = 0.02; // text can run just past its box
const OVER = 0.2; // or off the bottom of one it doesn't fit
const FAR = 0.4; // how far out a paragraph's length can be from its lines' (a logarithm)
const TINY = 4; // letters: a paragraph this short may not have been found
const MOST = 14; // more than this isn't a list to go through

const tall = (l: TextLine) => Math.max(1, l.base - l.y0 + 1);
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
const sum = (a: number[]) => a.reduce((t, v) => t + v, 0);

/**
 * Which lines are each paragraph, both in order: each paragraph takes the next one or more, as many as its length needs.
 * A paragraph starts at a bullet, and its lines run to the edge but for the last. Null if any doesn't fit.
 */
export const linesFor = <L extends TextLine>(texts: string[], lines: L[]): L[][] | null => {
  if (!texts.length || !lines.length) return null;
  const n = texts.length;
  const m = lines.length;
  // A line's length in its own letters' heights, so sizes don't matter. Rows whose letters touch are found as one tall line.
  const usual = middle(lines.map(tall));
  const long = (l: TextLine) => ((l.x1 - l.x0 + 1) * Math.max(1, Math.round((tall(l) / usual) * 0.8)) ** 2) / tall(l);
  const letter = sum(lines.map(long)) / Math.max(1, sum(texts.map((t) => t.length)));
  const right = Math.max(...lines.map((l) => l.x1));
  const wide = right - Math.min(...lines.map((l) => l.x0)) + 1;
  const off = (i: number, a: number, b: number) => Math.abs(Math.log((sum(lines.slice(a, b).map(long)) + 2 * letter) / (letter * (texts[i].length + 2))));
  const cost = (i: number, a: number, b: number) => {
    let c = off(i, a, b) * 2;
    for (let k = a + 1; k < b; k++) {
      if (lines[k].y0 - lines[k - 1].y1 > (lines[k].y1 - lines[k].y0 + 1) * 1.5) return Infinity; // a gap no paragraph has in it
      if (lines[k].bullet) c += 2;
      if (Math.max(tall(lines[k]), tall(lines[k - 1])) / Math.min(tall(lines[k]), tall(lines[k - 1])) > 1.3) c += 1;
      if (right - lines[k - 1].x1 > wide * 0.25) c += 1; // the next word would have fitted
    }
    return c;
  };
  const best: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity));
  const from: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(-1));
  best[0][0] = 0;
  for (let i = 1; i <= n; i++)
    for (let b = 0; b <= m; b++) {
      const tiny = texts[i - 1].length <= TINY;
      for (let a = tiny ? b : b - 1; a >= 0; a--) {
        const c = best[i - 1][a] + (a === b ? 1 : cost(i - 1, a, b));
        if (c < best[i][b]) (best[i][b] = c, from[i][b] = a);
      }
    }
  if (best[n][m] === Infinity) return null;
  const out: L[][] = [];
  for (let i = n, b = m; i > 0; b = from[i][b], i--) {
    const a = from[i][b];
    if (a < b && off(i - 1, a, b) > FAR) return null;
    out.unshift(lines.slice(a, b));
  }
  return out;
};

const count = (t: string) => t.split(/\s+/).filter(Boolean).length;
/** Names what follows it ("Article 3", "Three reasons:"), rather than being a point of its own. */
const isLabel = (text: string, bullet: boolean) => !bullet && count(text) <= 6 && /[\d:]$/.test(text);
const isCredit = (t: string, before?: string) => isSource(t) || saysWho(t, before) || /^(?:(?:sources?|photos?|images?|pictures?|credits?)(?: credits?)?(?:\s*[:–—]|\s+(?:by|from)\b)|©|https?:|www\.)/i.test(t);

/**
 * What comes in, in order. What stays: the title (or without one, the first thing on the slide), a label straight under
 * it, and who a picture's by. Another label comes in with what it's about.
 */
export const comesIn = (boxes: LineBox[], found: TextLine[], W: number, H: number): Together[] | null => {
  const all = boxes.filter((b) => b.paras.length);
  // Taller than the words and hardly wider than it's tall: a mark, not a line.
  const high = middle(found.map((l) => l.y1 - l.y0 + 1));
  const lines = found.filter((l) => l.bullet || l.y1 - l.y0 + 1 < high * 1.15 || l.x1 - l.x0 + 1 > (l.y1 - l.y0 + 1) * 1.6);
  const rowsOf = (own: TextLine[]): Row[] => {
    const rows: Row[] = [];
    for (const l of [...own].sort((p, q) => p.y0 - q.y0)) {
      const at = rows.find((o) => Math.min(o.y1, l.y1) - Math.max(o.y0, l.y0) > 0.5 * Math.min(o.y1 - o.y0, l.y1 - l.y0));
      if (!at) rows.push({ ...l, of: [l] });
      else Object.assign(at, { x0: Math.min(at.x0, l.x0), x1: Math.max(at.x1, l.x1), y0: Math.min(at.y0, l.y0), y1: Math.max(at.y1, l.y1), base: Math.max(at.base, l.base), bullet: (l.x0 < at.x0 ? l : at).bullet, of: [...at.of, l] });
    }
    return rows;
  };
  const inside = (l: TextLine, b: LineBox, over = 0) => {
    const [x, y] = [(l.x0 + l.x1) / 2 / W, (l.y0 + l.y1) / 2 / H];
    return x >= b.x - ROOM && x <= b.x + b.w + ROOM && y >= b.y - ROOM && y <= b.y + b.h + ROOM + over;
  };
  const size = (b: LineBox) => b.w * b.h;
  const home = (l: TextLine) => all.filter((b) => inside(l, b)).sort((a, b) => size(a) - size(b))[0];
  const strays = lines.filter((l) => !home(l));
  // Columns are read one after the other, and what's above first.
  const order = [...all].sort((a, b) => (Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5 * Math.min(a.h, b.h) ? a.x - b.x : a.y - b.y));
  const title = order.find((b) => b.title);
  const out: Together[] = [];
  let first = !title;
  const big = middle(lines.map(tall)) * 1.3;
  for (const b of order) {
    if (b === title) continue;
    if (b.paras.length === 1 && isCredit(b.paras[0].text)) continue;
    const own = lines.filter((l) => home(l) === b);
    const texts = b.paras.map((q) => q.text);
    // Its own, or with those in the title's box too where they overlap, or with any off its bottom.
    const inTitle = title ? lines.filter((l) => home(l) === title && inside(l, b)) : [];
    const runs = [[], inTitle, strays.filter((l) => inside(l, b, OVER))].reduce<Row[][] | null>((got, more, k) => got ?? (k && !more.length ? null : linesFor(texts, rowsOf([...own, ...more]))), null);
    if (!runs) return null;
    let label: Together | null = null;
    b.paras.forEach((q, i) => {
      // The end of the one before, on a line of its own ("so;").
      const before = out.at(-1);
      if (q.text.length <= TINY && /[.;,]$/.test(q.text) && !q.bullet && !runs[i][0]?.bullet && i && before && !label) return void (before.texts.push(q.text), before.lines.push(...runs[i].flatMap((l) => l.of)));
      const here: Together = { texts: [...(label?.texts ?? []), q.text], lines: [...(label?.lines ?? []), ...runs[i].flatMap((l) => l.of)] };
      const opens = i === 0 && !out.length;
      label = null;
      // With no title, what's at the top in big letters is one, and a small line over it.
      if (!title && (first || (!out.length && runs[i].length && runs[i].every((l) => tall(l) > big)))) return void (first = false);
      if (b.paras[i + 1] && isLabel(q.text, !!q.bullet || !!runs[i][0]?.bullet)) {
        if (!opens) label = here;
        return;
      }
      if (isCredit(q.text, texts[i - 1])) return;
      if (here.lines.length) out.push(here);
    });
  }
  return out.length && out.length <= MOST ? out : null;
};
