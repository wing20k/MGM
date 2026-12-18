// The Podcast workspace's transcript (18 Dec 2026): the SRT's words in sentences to read and pick from, a picked
// stretch made into a quote's words, and the names people give ("I'm Jane…") offered for guest cards.
import type { CueWord } from "../src/mgm/srt.mjs";
import { nameSaid } from "./saidName";
import { cleanSaid, sentenceEnd, wordsOf } from "./transcriptMatch";

export type Sentence = { from: number; to: number; at: number }; // word indices, inclusive, and when it starts

/** The words as sentences: to a full stop, question or exclamation mark, or a pause, at most 40 words each. */
export const sentencesOf = (words: CueWord[]): Sentence[] => {
  const out: Sentence[] = [];
  for (let i = 0; i < words.length; ) {
    const end = Math.max(i, sentenceEnd(words, i, 40, 1.2));
    out.push({ from: i, to: end, at: words[i].at });
    i = end + 1;
  }
  return out;
};

/**
 * A picked stretch of words as a quote: without fillers ("um", "uh") or a doubled word ("I I think"), starting with a
 * capital, and ending with the punctuation that was said (a full stop added if there's none; a trailing comma goes).
 */
export const quoteText = (words: CueWord[], from: number, to: number) => {
  const picked = cleanSaid(words.slice(Math.min(from, to), Math.max(from, to) + 1));
  const kept = picked.filter((w, k) => k === 0 || wordsOf(w.text).join() !== wordsOf(picked[k - 1].text).join() || !wordsOf(w.text).length);
  let text = kept.map((w) => w.text).join(" ").trim();
  if (!text) return "";
  text = text.replace(/^[^\p{L}\p{N}"“‘']+/u, "");
  text = text.charAt(0).toUpperCase() + text.slice(1);
  text = text.replace(/[,;:–—-]+$/, "");
  if (!/[.!?…]["”’)]*$/.test(text)) text += ".";
  return text;
};

/** Every name given in the transcript ("I'm Jane", "my name is…"), once each, with when it's first said. */
export const namesSaid = (words: CueWord[]): { name: string; at: number; word: number }[] => {
  const out: { name: string; at: number; word: number }[] = [];
  for (let from = 0; from < words.length; ) {
    const found = nameSaid(words, from, 60);
    if (!found) {
      from += 50; // nameSaid looks 60 words on: overlapping by ten catches one across the join
      continue;
    }
    if (!out.some((n) => n.name.toLowerCase() === found.name.toLowerCase())) out.push({ name: found.name, at: words[found.at].at, word: found.at });
    from = found.at + 1;
  }
  return out;
};

/** The index of the word being said at `t` seconds (the last one started), or -1 before the first. */
export const wordAt = (words: CueWord[], t: number) => {
  let lo = 0;
  let hi = words.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].at <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
};

/** Seconds as "m:ss" or "h:mm:ss", with tenths when `tenths`. */
export const timeLabel = (s: number, tenths = false) => {
  const t = Math.max(0, s);
  const h = Math.floor(t / 3600);
  const m = Math.floor(t / 60) % 60;
  const sec = t % 60;
  const ss = tenths ? sec.toFixed(1).padStart(4, "0") : String(Math.floor(sec)).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

/**
 * A short around the picked words (`lo` to `hi`): from the start of the sentence the first is in to the end of the
 * sentence the last is in, then whole sentences after it until it's at least `aim` seconds (30), as long as it stays
 * under `most` (60). Seconds into the audio.
 */
export const shortAround = (words: CueWord[], sentences: Sentence[], lo: number, hi: number, aim = 30, most = 60) => {
  const a = sentences.findIndex((s) => s.from <= lo && lo <= s.to);
  let b = sentences.findIndex((s) => s.from <= hi && hi <= s.to);
  if (a < 0 || b < 0) return { from: words[lo]?.at ?? 0, to: (words[hi]?.end ?? 0) + 0.3 };
  const from = sentences[a].at;
  const endOf = (k: number) => words[sentences[k].to].end;
  while (b + 1 < sentences.length && endOf(b) - from < aim && endOf(b + 1) - from <= most) b++;
  return { from: Math.max(0, from - 0.15), to: endOf(b) + 0.4 };
};
