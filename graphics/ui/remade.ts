// A full-screen slide remade from its words (25 Nov 2026): the words a .pptx gave the slide, as a heading and bullets.
import type { Extra } from "../src/mgm/extras";
import { type Crop, REMADE_MAX_LEVEL, type RemadePicture, type SlideText } from "../src/mgm/templates";
import { api } from "./api";
import type { Slide } from "./deck";
import type { DeckLayout } from "./textItems";

/**
 * Slide `i` remade from `words` (its lines from the deck): the first line is the heading and the rest are bullets, at
 * `levels` (each line's, from the deck) when they're for these lines. When its picture had a text reveal for each bullet
 * (or for the heading and each bullet), the bullets come in at their times.
 */
export const remadeFromWords = (words: string, extras: Extra[], i: number, levels?: number[] | null): SlideText => {
  const lines = words.split("\n").map((l) => l.trim()).filter(Boolean);
  const bullets = lines.slice(1);
  const reveals = extras.filter((e) => e.slide === i && e.kind === "reveal").sort((a, b) => a.y - b.y);
  const timed = reveals.length === bullets.length ? reveals : reveals.length === bullets.length + 1 ? reveals.slice(1) : null;
  // Levels go by the bullets: the heading's own is left out, and the first bullet is never under another.
  const lv = levels && levels.length === lines.length ? levels.slice(1).map((l, k) => (k ? Math.min(l, REMADE_MAX_LEVEL) : 0)) : null;
  return {
    on: true,
    heading: lines[0] ?? "",
    bullets,
    ...(lv?.some(Boolean) ? { levels: lv } : {}),
    ...(timed && bullets.length ? { at: timed.map((e) => e.at ?? 0.5) } : {}),
  };
};

/** The deck file and slide number a slide's picture came from (`/uploads/deck-<deck's hash>-<n>.png`), or null. */
export const deckOfSlide = (src: string) => {
  const m = src.match(/\/uploads\/deck-([0-9a-f]{12})-(\d+)\.png$/);
  return m ? { deck: `${m[1]}.pptx`, n: Number(m[2]) } : null;
};

/** One of a slide's own pictures, as the deck gives it (see lib/slide-pictures.mjs). */
export type DeckPicture = { url: string; crop: Crop | null; alt: string; decoration: boolean; place: { x: number; y: number; w: number; h: number } | null };

/** A picture beside the words. */
export const besideWords = (p: DeckPicture): RemadePicture => ({ src: p.url, crop: p.crop, ...(p.alt ? { alt: p.alt } : {}) });

/** The slide's own pictures worth putting beside its words (not decoration), biggest first. */
export const slidePicturesFor = (list: DeckPicture[]) =>
  list.filter((p) => !p.decoration).sort((a, b) => (b.place ? b.place.w * b.place.h : 0) - (a.place ? a.place.w * a.place.h : 0));

export const REMADE_PICTURES = 3; // the slide's own pictures that start beside its words, the biggest

/** In the order they're read on the slide: by rows, top to bottom, then left to right. */
export const readingOrder = (list: DeckPicture[]) =>
  [...list].sort((a, b) => {
    if (!a.place || !b.place) return 0;
    const overlap = Math.min(a.place.y + a.place.h, b.place.y + b.place.h) - Math.max(a.place.y, b.place.y);
    return overlap > 0.5 * Math.min(a.place.h, b.place.h) ? a.place.x - b.place.x : a.place.y - b.place.y;
  });

/** The side the pictures were on: where most of their area was. */
export const sideOf = (list: DeckPicture[]): "left" | "right" => {
  let area = 0;
  let x = 0;
  for (const p of list) {
    if (!p.place) continue;
    area += p.place.w * p.place.h;
    x += (p.place.x + p.place.w / 2) * p.place.w * p.place.h;
  }
  return area && x / area < 0.5 ? "left" : "right";
};

/** What starts beside a slide's words: its biggest pictures (`slidePicturesFor`'s first few), as they're read, on their side. */
export const startingPictures = (list: DeckPicture[]) => {
  const chosen = readingOrder(list.slice(0, REMADE_PICTURES));
  return { pictures: chosen.map(besideWords), side: sideOf(chosen) };
};

// Each deck's slides as read, while the window is open.
const decksRead = new Map<string, Promise<Slide[]>>();
const slidesOf = (deck: string) => {
  if (!decksRead.has(deck)) {
    const p = api<{ slides: Slide[] }>(`/api/pptx?deck=${deck}`, {}).then((r) => r.slides);
    p.catch(() => decksRead.delete(deck));
    decksRead.set(deck, p);
  }
  return decksRead.get(deck)!;
};
/** Slide `src`'s lines' levels, from its deck while that's in Recent decks; null when it can't be read. */
export const deckLevelsOf = async (src: string): Promise<number[] | null> => {
  const d = deckOfSlide(src);
  if (!d) return null;
  try {
    return (await slidesOf(d.deck)).find((s) => s.n === d.n)?.levels ?? null;
  } catch {
    return null;
  }
};

/**
 * What a slide's .pptx says about its layout (its pictures, shapes, text boxes and paragraphs), for finding its text
 * beside pictures, while its deck is in Recent decks; null for a slide that isn't from one, or whose deck has gone.
 */
export const deckLayoutOf = async (src: string): Promise<{ layout: DeckLayout; paragraphs: number } | null> => {
  const d = deckOfSlide(src);
  if (!d) return null;
  try {
    const r = (await slidesOf(d.deck)).find((s) => s.n === d.n);
    if (!r?.pictures || !r.textBoxes) return null;
    return { layout: { pictures: r.pictures, shapes: r.shapes, textBoxes: r.textBoxes, paragraphs: r.textLines }, paragraphs: r.lines.length };
  } catch {
    return null;
  }
};

/** A remade slide's bullets as the row's box shows them: one per line, a tab in for each level. */
export const bulletsText = (st: SlideText) => (st.bullets ?? []).map((b, k) => "\t".repeat(Math.max(0, Math.min(REMADE_MAX_LEVEL, Number(st.levels?.[k]) || 0))) + b).join("\n");

/** The box's text back as bullets and levels: each tab (or two spaces) at a line's start is a level in. */
export const fromBulletsText = (text: string): Pick<SlideText, "bullets" | "levels"> => {
  const bullets: string[] = [];
  const levels: number[] = [];
  for (const line of text.split("\n")) {
    const lead = line.match(/^(?:\t| {2})*/)![0];
    levels.push(Math.min(REMADE_MAX_LEVEL, (lead.match(/\t| {2}/g) ?? []).length));
    bullets.push(line.slice(lead.length));
  }
  return { bullets, levels: levels.some(Boolean) ? levels : undefined };
};

/**
 * The box's text with the lines from `start` to `end` (a selection, or the cursor) a level in, or out with `out`; and
 * where the selection goes after.
 */
export const indentLines = (text: string, start: number, end: number, out: boolean) => {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const toNl = text.indexOf("\n", Math.max(start, end - (end > start && text[end - 1] === "\n" ? 1 : 0)));
  const to = toNl < 0 ? text.length : toNl;
  const lines = text.slice(from, to).split("\n");
  let first = 0;
  let all = 0;
  const changed = lines.map((l, k) => {
    const lead = (l.match(/^(?:\t| {2})*/)![0].match(/\t| {2}/g) ?? []).length;
    const next = out ? (l.startsWith("\t") ? l.slice(1) : l.startsWith("  ") ? l.slice(2) : l) : lead >= REMADE_MAX_LEVEL ? l : `\t${l}`;
    const d = next.length - l.length;
    if (!k) first = d;
    all += d;
    return next;
  });
  return { text: text.slice(0, from) + changed.join("\n") + text.slice(to), start: Math.max(from, start + first), end: Math.max(from, end + all) };
};
