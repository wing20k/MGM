// How long a graphic timed by itself stays up (27 Dec 2026): a first suggestion, for the editor to move. The numbers
// come from 53 graphics in eight finished videos (docs/plan-v5.md): editors take one off as a sentence ends.
import { isSource, READ_RATE, wordsIn } from "../src/mgm/tooQuick";
import { endOf, type SaidWord } from "./transcriptMatch";

/** How long it stays once the last word that's read out has been said, before its way out. */
export const SAID_HOLD = 0.5;
const SPARE = 2; // and once there's been time to read the rest
const LEAST = 5; // the least anything that isn't read out is up
const WAIT = 8; // the longest it waits after that for the speaker to finish a sentence
const EARLY = 1; // a sentence that ends this much sooner will do
const PICTURE = [5, 10]; // a picture with no words goes at the first sentence end between these
const LATE = 30; // the one match among several lines, this far in, is more likely the same words said about something else

/** Something to read, and when it comes in. */
export type Line = { text: string; at: number };
/** Who a quotation's by, on the line after it: looked at, not read, however it's written. */
export const saysWho = (text: string, before = "") => /^[-–—]/.test(text) && /[”"’][.,]?$/.test(before);
type Read = { text: string; until: number }[];

/** When each sentence has been said. A transcript without punctuation has only its pauses to go by. */
export const sentenceEnds = (words: SaidWord[]): number[] => {
  const stops = words.filter((w) => /[.!?]["”’)]*$/.test(w.text.trim()));
  return (stops.length ? stops : words.filter((w, i) => !words[i + 1] || words[i + 1].at - endOf(w) >= 0.8)).map(endOf);
};

/**
 * When it starts to go: once what's read out has been (`read`), and there's been time for the rest, one thing after
 * another as each comes in; then at the end of a sentence. `least`: not before this, whatever's been read.
 */
export const goesAt = (lines: Line[], read: Read, words: SaidWord[], least = 0): number => {
  const said = Math.max(0, ...read.map((l) => l.until + SAID_HOLD));
  let now = 0;
  let need = 0;
  const toRead = lines.filter(({ text }, i) => wordsIn(text) && !isSource(text) && !saysWho(text, lines[i - 1]?.text) && !read.some((l) => l.text === text));
  for (const { text, at } of toRead.sort((a, b) => a.at - b.at)) {
    now = Math.max(now, at) + wordsIn(text) / READ_RATE;
    need = Math.max(LEAST, now + SPARE);
  }
  if (said >= need) return Math.max(said, least);
  need = Math.max(need, said, least);
  const end = sentenceEnds(words).find((t) => t >= need - EARLY && t <= need + WAIT);
  return end === undefined ? need : Math.max(end + SAID_HOLD, least);
};

/** When a picture with nothing to read starts to go, or null if no sentence ends in time. */
export const pictureGoesAt = (words: SaidWord[]): number | null => {
  const end = sentenceEnds(words).find((t) => t >= PICTURE[0] && t <= PICTURE[1]);
  return end === undefined ? null : end + SAID_HOLD;
};

/** Whether the only one found of several lines is too far in to believe. One that's read out (it has an `end`) is believed. */
export const strayMatch = (found: ({ at: number; end?: number } | null)[]): boolean => {
  const all = found.filter((m) => m !== null);
  return found.length > 2 && all.length === 1 && all[0].end === undefined && all[0].at > LATE;
};
