// A set with no script (23 Dec 2026): a deck, pictures or clips, with a row for each. They're cues like a script's, so
// saving, joining, making and exporting them are the same. Where they go comes from what's said, or from the editor.
import type { Cue, ScriptVideo } from "./script";
import { readScript } from "./script";
import { plainName } from "./scriptFiles";
import type { DeckRead } from "./scriptGraphics";
import type { ScriptSet } from "./scriptSet";
import { slideTitle } from "./suggest";
import { LIKELY, nameSaid, placeSlides, type SlideText, SURE } from "./slideMatch";
import { type SaidWord, wordsOf } from "./transcriptMatch";

export const BARE = "deck"; // the one video there is, and the name its deck is kept under
export type BareSlide = { n: number; title: string };
/** Where the editor put one: at a time on a timeline, and the words said from there on, to follow it when the cut changes. */
export type Put = { at: number; timeline: string; words: string[]; wait: number; exact?: true }; // `exact`: at the playhead, so it starts on that frame

export const bareSlides = (deck: DeckRead): BareSlide[] => deck.slides.map((s) => ({ n: s.n, title: slideTitle(s).replace(/\s+/g, " ").trim().slice(0, 80) }));

/** A PDF's slides that build up over several pages, as one graphic each: the pages joined to their first. */
export const buildsOf = (deck: DeckRead): Record<string, string> => Object.fromEntries(deck.slides.flatMap((s) => (s.page?.step ? [[`slide:${s.n}`, `slide:${s.page.step}`]] : [])));
/** What's joined once a deck is changed for this one: its own builds, and not the last deck's slides. */
export const rejoined = (joined: Record<string, string>, deck: DeckRead): Record<string, string> => ({
  ...Object.fromEntries(Object.entries(joined).filter(([id]) => !id.startsWith("slide:"))),
  ...buildsOf(deck),
});
/** What a slide says that the one before it, building up to it, didn't. */
const newLines = (deck: DeckRead | null, n: number, lines: string[]): string[] => {
  const i = deck?.slides.findIndex((s) => s.n === n) ?? -1;
  if (i < 1 || !deck!.slides[i].page?.step) return lines;
  const before = new Set(deck!.slides[i - 1].boxes.flatMap((b) => b.paras.map((p) => p.text)));
  return lines.filter((l) => !before.has(l));
};

const cue = (c: Pick<Cue, "id" | "kind" | "raw" | "line"> & Partial<Cue>): Cue => ({ pos: 0, from: 0, inline: false, ...c });
/** The videos a set has: its script's, or for one with no script, one with everything in it. */
export const videosOf = (s: Pick<ScriptSet, "name" | "lines" | "splits" | "joins" | "bare" | "slides" | "files" | "added">): ScriptVideo[] => {
  const videos = ownVideos(s);
  const more = Object.entries(s.added ?? {}).filter(([, cues]) => cues.length);
  if (!more.length) return videos;
  // A video that's since been joined to the one before it, or split, leaves its extra ones with the video its line is in now.
  const homeOf = (id: string) => videos.find((v) => v.id === id) ?? videos.filter((v) => v.line <= Number(id.slice(1))).at(-1) ?? videos[0];
  return videos.map((v) => ({ ...v, cues: [...v.cues, ...more.flatMap(([id, cues]) => (homeOf(id) === v ? cues : []))] }));
};
const ownVideos = (s: Pick<ScriptSet, "name" | "lines" | "splits" | "joins" | "bare" | "slides" | "files">): ScriptVideo[] => {
  if (!s.bare) return readScript(s.lines, s);
  const slides = (s.slides ?? []).map((x) => cue({ id: `slide:${x.n}`, kind: "slide", slide: x.n, raw: `Slide ${x.n}${x.title ? `: ${x.title}` : ""}`, line: x.n }));
  const files = (s.files ?? []).map((f, i) => cue({ id: `file:${f.name}`, kind: f.kind === "picture" ? "picture" : "clip", file: f.name, raw: plainName(f.name.replace(/^.*\//, "")), line: slides.length + i + 1 }));
  return [{ id: BARE, name: s.name, line: 0, spoken: [], cues: [...slides, ...files] }];
};

const FOLLOW = 6;
/** One put at `at`, on what's said now. */
export const putAt = (at: number, timeline: string, words: SaidWord[], exact = false): Put => {
  const how = exact ? { exact: true as const } : {};
  const next = words.findIndex((w) => w.at >= at - 0.05);
  // With nothing said for a while after it, there's nothing to follow it by.
  if (next < 0 || words[next].at > at + 20) return { at, timeline, words: [], wait: 0, ...how };
  return { at, timeline, words: words.slice(next, next + FOLLOW).map((w) => wordsOf(w.text).join(" ")), wait: words[next].at - at, ...how };
};
/** Where that is now: at the same words, the nearest if they're said more than once. */
export const putNow = (p: Put, timeline: string, words: SaidWord[]): number | null => {
  const same = p.timeline === timeline ? p.at : null;
  if (p.words.length < 3) return same;
  const said = words.map((w) => wordsOf(w.text).join(" "));
  const hits = said.flatMap((_, i) => (p.words.every((w, k) => said[i + k] === w) ? [Math.max(0, words[i].at - p.wait)] : []));
  return hits.length ? hits.reduce((a, b) => (Math.abs(b - p.at) < Math.abs(a - p.at) ? b : a)) : same;
};

/** `hand`: where the editor put it. `own`: by its words. `likely`: probably there, by its words. */
export type BarePlace = { at: number | null; how: "hand" | "own" | "likely" | "none" };
export const placesOf = (cues: Cue[], deck: DeckRead | null, words: SaidWord[], timeline: string, puts: Record<string, Put> = {}): Map<string, BarePlace> => {
  const hand = new Map(cues.map((c) => [c.id, puts[c.id] ? putNow(puts[c.id], timeline, words) : null]));
  const slides = cues.filter((c) => c.kind === "slide");
  const texts = slides.map((c): SlideText => {
    const s = deck?.slides.find((x) => x.n === c.slide);
    const chart = deck?.charts.filter((x) => x.slide === c.slide).map((x) => x.title ?? "") ?? [];
    return s ? { own: [...newLines(deck, s.n, s.boxes.flatMap((b) => b.paras.map((p) => p.text))), ...s.tables.flat(2), ...chart], notes: s.notes, alts: s.alts } : { own: [] };
  });
  const found = placeSlides(texts, words, slides.map((c) => hand.get(c.id)));
  return new Map(
    cues.map((c): [string, BarePlace] => {
      const put = hand.get(c.id);
      if (put != null) return [c.id, { at: put, how: "hand" }];
      if (c.added && c.kind !== "slide") return [c.id, { at: null, how: "none" }];
      if (c.kind !== "slide") {
        const at = nameSaid(c.raw, words);
        return [c.id, at === null ? { at, how: "none" } : { at, how: "likely" }];
      }
      const p = found[slides.indexOf(c)];
      return [c.id, p && p.chance >= LIKELY ? { at: p.at, how: p.chance >= SURE ? "own" : "likely" } : { at: null, how: "none" }];
    }),
  );
};

/** What's said, a sentence at a time, for finding a place in. */
export const sentencesOf = (words: SaidWord[], most = 30): SaidWord[][] => {
  const out: SaidWord[][] = [];
  let now: SaidWord[] = [];
  words.forEach((w, i) => {
    now.push(w);
    const next = words[i + 1];
    if (!next || /[.!?]["”’)]*$/.test(w.text) || now.length >= most || next.at - (w.end ?? w.at + 0.3) > 1.5) {
      out.push(now);
      now = [];
    }
  });
  return out;
};
