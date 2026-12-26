// Which moments of a graphic its review sheet shows (26 Dec 2026), from what's on screen when (onScreen.ts): as few as
// show everything, each as late as it can be so all of it is in. A slide or image after another gets a picture of its own,
// and so does a quote or caption that takes another's place, whatever kind of graphic it's in.
import { carouselPlan } from "./carousel";
import type { OnScreen, Reading } from "./onScreen";

/** One picture for the sheet: when, in seconds from the graphic's start, and the words that are new in it. */
export type Still = { at: number; words: string[]; figures: string[] };

const IN = 0.5; // for its way in to finish
const OUT = 0.7; // before its way out begins
const STILL = 0.25; // nearly as good: only just going

const key = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

type Thing = { from: number; to: number; full: number; until: number; id: string; word?: OnScreen; picture?: Reading["pictures"][number] };

/** What's on screen in as few moments as show all of it, in order. Each word and picture is in one of them. */
export const momentsOf = (reading: Reading): { at: number; things: Thing[] }[] => {
  const span = (full: number, until: number) => ({ full, until, ...(full + IN <= until - OUT ? { from: full + IN, to: until - OUT } : { from: (full + until) / 2, to: (full + until) / 2 }) });
  const left: Thing[] = [
    ...reading.words.map((w) => ({ ...span(w.full, w.until), id: `w:${key(w.text)}`, word: w })),
    ...reading.pictures.map((p) => ({ ...span(p.at, p.until), id: `p:${p.src}`, picture: p })),
  ].sort((a, b) => a.to - b.to);
  let moments: { at: number; things: Thing[] }[] = [];
  while (left.length) {
    const at = left[0].to;
    const things = left.filter((t) => t.from <= at + 1e-6);
    for (const t of things) left.splice(left.indexOf(t), 1);
    // All of the last one still there in this one, as when a chart's figures are counting until just before it goes: one will do.
    const last = moments.at(-1);
    if (last?.things.every((t) => at <= t.until - STILL)) moments = [...moments.slice(0, -1), { at, things: [...last.things, ...things] }];
    else moments.push({ at, things });
  }
  return moments;
};

export const stillsOf = (reading: Reading): Still[] => {
  const moments = momentsOf(reading);
  if (!moments.length) return [{ at: Math.max(0, reading.seconds - OUT), words: [], figures: [] }];
  const shown = new Set<string>();
  return moments.flatMap(({ at, things }): Still[] => {
    // Two bars can have the same figure, so those are never taken for ones already seen.
    const fresh = things.filter((t) => t.word?.role === "figure" || !shown.has(t.id));
    if (!fresh.length) return []; // the same slide again
    for (const t of fresh) shown.add(t.id);
    // As they're laid out, not as they go.
    const words = reading.words.filter((w) => fresh.some((t) => t.word === w));
    return [{ at: Math.round(at * 100) / 100, words: words.filter((w) => w.role !== "figure").map((w) => w.text), figures: words.filter((w) => w.role === "figure").map((w) => w.text) }];
  });
};

/** A carousel's next images can be seen at its sides before their turn, so each is shown when it's in the middle. */
export const withStops = (reading: Reading, p: Parameters<typeof carouselPlan>[0]): Reading => {
  const { n, arrive, hold } = carouselPlan(p);
  return { ...reading, pictures: [...reading.pictures, ...arrive.slice(0, n).map((at, i) => ({ src: `stop ${i}`, at, until: Math.min(reading.seconds, at + hold(i)) }))] };
};

/** Custom's words are in its canvas, so it's shown a few times along the way instead. */
export const stillsAlong = (seconds: number): Still[] =>
  (seconds < 6 ? [seconds - OUT] : [seconds / 3, (seconds * 2) / 3, seconds - OUT]).map((at) => ({ at: Math.round(Math.max(0, at) * 100) / 100, words: [], figures: [] }));
