// Lining a script up with what's said on the timeline (22 Dec 2026). The cut may be half finished: parts of the script
// aren't there yet, and lines may be there two or three times, as retakes. So it looks for runs of the same words, and
// the best chain of them in the script's order: a whole take is better than pieces of two, and of two as good the later
// one's used, as speakers go again until they get it right.
import type { Cue } from "./script";
import { findReading, matchSaid, type SaidWord, wordsOf } from "./transcriptMatch";

type Run = { i: number; j: number; n: number };
const RUN = 3; // the fewest words together that count
const BREAK = 2.5; // what leaving one run for another costs, in words

/** For each of the script's words, the index of the said word it is, or -1. */
export const alignWords = (script: string[], said: string[]): number[] => {
  const at = new Map<string, number[]>();
  const key = (w: string[], k: number) => w.slice(k, k + RUN).join(" ");
  for (let j = 0; j + RUN <= said.length; j++) {
    const k = key(said, j);
    const list = at.get(k);
    if (list) list.push(j);
    else at.set(k, [j]);
  }
  const runs: Run[] = [];
  for (let i = 0; i + RUN <= script.length; i++)
    for (const j of at.get(key(script, i)) ?? []) {
      if (i && j && script[i - 1] === said[j - 1]) continue; // part of a run that's begun
      let n = RUN;
      while (i + n < script.length && j + n < said.length && script[i + n] === said[j + n]) n++;
      runs.push({ i, j, n });
    }
  runs.sort((a, b) => a.j - b.j || a.i - b.i);
  const best = runs.map((r) => r.n);
  const from = runs.map(() => -1);
  let last = -1;
  runs.forEach((r, k) => {
    for (let p = 0; p < k; p++) {
      const q = runs[p];
      if (q.i >= r.i || q.j >= r.j) continue;
      // Where they overlap, the later one starts after the earlier ends.
      const cut = Math.max(0, q.i + q.n - r.i, q.j + q.n - r.j);
      if (cut >= r.n) continue;
      // A misheard word or two between them is hardly a break; a jump to another take is.
      const shift = Math.abs(r.i - r.j - (q.i - q.j));
      const score = best[p] + r.n - cut - Math.min(BREAK, 0.1 + shift * 0.4);
      if (score >= best[k]) [best[k], from[k]] = [score, p];
    }
    if (last < 0 || best[k] >= best[last]) last = k;
  });
  const out = new Array<number>(script.length).fill(-1);
  for (let k = last, stop = Infinity, stopJ = Infinity; k >= 0; k = from[k]) {
    const r = runs[k];
    const p = from[k] >= 0 ? runs[from[k]] : null;
    const cut = p ? Math.max(0, p.i + p.n - r.i, p.j + p.n - r.j) : 0;
    for (let x = cut; x < r.n; x++) if (r.i + x < stop && r.j + x < stopJ) out[r.i + x] = r.j + x;
    stop = r.i + cut;
    stopJ = r.j + cut;
  }
  return out;
};

export type Spoken = { words: string[]; at: number[]; end: number[] };
/** What's said, a plain word at a time ("9.4%" or "it's" can be more or fewer than one). */
export const spokenOf = (words: SaidWord[]): Spoken => {
  const s: Spoken = { words: [], at: [], end: [] };
  for (const w of words)
    for (const t of wordsOf(w.text)) {
      s.words.push(t);
      s.at.push(w.at);
      s.end.push(w.end ?? w.at + 0.3);
    }
  return s;
};

/** How well a video's script is on the timeline: the shares of the script, and of what's said, that match. */
export const coverage = (map: number[], said: number) => {
  const n = map.filter((j) => j >= 0).length;
  return { script: map.length ? n / map.length : 0, said: said ? n / said : 0 };
};

export type Side = "after" | "before"; // the words it goes with come after the cue, or came before it
/** `how`: found by its own words, by the script around it, or not on the timeline yet. */
export type Placed = { at: number | null; how: "own" | "script" | "none"; side: Side };

/** When a passage of the script has been said, in seconds: its last word that's on the timeline. */
export const saidBy = (from: number, to: number, map: number[], said: Spoken): number | null => {
  for (let i = to - 1; i >= from; i--) if (map[i] >= 0) return said.end[map[i]];
  return null;
};

/** How long nobody speaks for after `at`, in seconds (Infinity: nothing's said after it). */
export const quietFrom = (at: number, words: SaidWord[]): number => {
  const next = words.find((w) => (w.end ?? w.at + 0.3) > at + 0.05);
  return next ? Math.max(0, next.at - at) : Infinity;
};

const NEAR = 25; // script words each side of a cue to look for one that's said
const LOOK = 60; // seconds before a cue to look for its own words

/**
 * When a cue's graphic comes in, in seconds. `own`: what's on it (a slide's lines, a quotation), which is where it starts
 * if it's said around the cue. Without that it's the next word said after the cue, or with `side` "before", the start of
 * the paragraph the cue follows. `lines`: a slide's, which come in with it if one's read out before the cue.
 */
export const placeCue = (cue: Cue, map: number[], said: Spoken, words: SaidWord[], own: string[] = [], side?: Side, lines: string[] = []): Placed => {
  const next = (k: number, to: number) => {
    for (let i = k; i < Math.min(map.length, to); i++) if (map[i] >= 0) return i;
    return -1;
  };
  const prev = (k: number, to: number) => {
    for (let i = k; i >= Math.max(0, to); i--) if (map[i] >= 0) return i;
    return -1;
  };
  const a = next(cue.pos, cue.pos + NEAR);
  const b = prev(cue.pos - 1, cue.pos - NEAR);
  if (a < 0 && b < 0) return { at: null, how: "none", side: side ?? "after" };
  const after = a >= 0 ? said.at[map[a]] : said.end[map[b]];
  // A clip goes in the gap: as soon as the words before it have been said.
  if (cue.kind === "clip" && !side) return { at: b >= 0 ? said.end[map[b]] : after, how: "script", side: "after" };
  const p = next(cue.from, cue.pos);
  const before = p >= 0 ? said.at[map[p]] : after;
  if (!side && lines.length) {
    const near = words.filter((w) => w.at >= after - LOOK && w.at <= after + LOOK);
    const read = lines.filter((l) => wordsOf(l).length >= 6).flatMap((l) => findReading(l, near)?.[0] ?? []);
    const at = read.length ? near[Math.min(...read)].at : after;
    if (at < after - 0.5) return { at, how: "own", side: "before" };
  }
  if (!side && own.length) {
    // Its own words said just before or after: the first of them that's found.
    const lo = b >= 0 ? Math.min(before, after - 1) : after;
    const near = words.filter((w) => w.at >= Math.max(lo - 0.05, after - LOOK) && w.at <= after + LOOK);
    const hit = matchSaid(own, near)[0];
    if (hit) return { at: hit.at, how: "own", side: hit.at < after - 0.5 ? "before" : "after" };
  }
  const s = side ?? cue.about?.side ?? "after";
  return { at: s === "before" ? before : after, how: "script", side: s };
};
