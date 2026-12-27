// Words that aren't up long enough to read (26 Dec 2026). It only warns. Someone reads one thing after another, in the
// order they come, at about subtitle speed; a thing is too quick if they can't have got to the end of it when it goes.
// The speed and what's left out were tried on 154 real graphics (docs/plan-v5.md): a warning that's often wrong gets ignored.
import { hasWordTimes, type KineticProps, wordKey } from "./kinetic";
import type { OnScreen, Reading } from "./onScreen";

export const READ_RATE = 3; // words a second
const GLANCE = 0.4; // the least a thing takes
const LEAST = 1.5; // seconds short, to be worth saying: people read at different speeds
const CUT = 0.5; // or this many, for one that's gone before half of it could be read

/** `one`: just this is too quick, however long the rest is up. Otherwise there's too much for the time. */
export type TooQuick = { text: string; more: number; one: boolean };

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const LINK = /(?:https?:\/\/|www\.)\S+/gi;
export const wordsIn = (s: string) => (s.replace(LINK, " ").match(/[\p{L}\p{N}]+(?:['’.,:/-][\p{L}\p{N}]+)*/gu) ?? []).length;
const need = (w: OnScreen) => Math.max(GLANCE, wordsIn(w.text) / READ_RATE);

/** A source under a quote or on a slide ("– Paul Tillich, Theology of Culture (Oxford, 1959), p. 42"): looked at, not read.
 * A bullet has a dash too, so a year only counts at the end, after a comma or in brackets. */
const SOURCE = /^[-–—(\[].*(?:\bpp?\. ?\d|(?:, ?|\([^()]*)(?:1[5-9]|20)\d\d[)\]."”’]*$)/s;
export const isSource = (text: string) => SOURCE.test(text);

type Line = { text: string; until: number };
/** The lines someone says while they're up, and when each has been said. */
const saidLines = (p: Record<string, any>): Line[] => {
  const read: Line[] = (p.readOut ?? []).map((l: Line) => ({ text: plain(l.text), until: l.until }));
  const times = p.itemTimes as KineticProps["itemTimes"];
  if (typeof p.text === "string" && p.style === "words" && hasWordTimes(times, 0)) {
    let last = 0;
    for (let k = 0; ; k++) {
      const at = times?.[wordKey(0, k)]?.at;
      if (typeof at !== "number") break;
      last = Math.max(last, at);
    }
    // A few at a time, each goes as the next are said.
    read.push({ text: plain(p.text), until: p.wordsAtOnce ? 0 : last });
  }
  return read.filter((l) => l.text);
};

/** The worst of what's too quick to read in a graphic, or null. */
export const tooQuick = (r: Reading, props: Record<string, any> = {}): TooQuick | null => {
  const lines = saidLines(props);
  const within = (a: string, b: string) => ` ${a} `.includes(` ${b} `);
  const heard = (w: OnScreen) => {
    const text = plain(w.text);
    return lines.some((l) => w.until >= l.until && (within(l.text, text) || within(text, l.text)));
  };
  const had = new Set<string>();
  const list = r.words
    .filter((w) => w.role !== "figure" && wordsIn(w.text) > 0 && w.role !== "source" && !isSource(w.text) && !heard(w))
    .sort((a, b) => a.at - b.at)
    // Shown again (a pattern of the same words, a carousel come round), it's been read.
    .filter((w) => !had.has(plain(w.text)) && had.add(plain(w.text)));
  let worst: TooQuick | null = null;
  let now = 0;
  for (const w of list) {
    const takes = need(w);
    // Coming in a word at a time, it can't be read before its last word's there.
    const read = Math.max(Math.max(now, w.at) + takes, w.full + GLANCE);
    const own = Math.max(w.at + takes, w.full + GLANCE) - w.until;
    const short = read - w.until;
    const cut = own >= CUT && w.until - w.at < takes / 2;
    if ((short >= LEAST || cut) && short > (worst?.more ?? 0)) worst = { text: w.text, more: short, one: own >= CUT && own > short * 0.6 };
    now = Math.min(read, Math.max(w.until, w.at)); // once it's gone, on to the next
  }
  return worst;
};

const brief = (s: string) => {
  const words = s.replace(/^[-–—•“”"\s]+|[“”"\s]+$/g, "").split(" ");
  return words.length > 7 ? `${words.slice(0, 6).join(" ")}…` : words.join(" ");
};
const seconds = (t: number) => {
  const n = Math.max(1, Math.round(t));
  return `about ${n} more second${n === 1 ? "" : "s"}`;
};
/** Under the preview. */
export const quickWords = (q: TooQuick) => (q.one ? `“${brief(q.text)}” needs ${seconds(q.more)} to be read.` : `There's a lot to read in the time: it needs ${seconds(q.more)}.`);
/** On its row in Script…. */
export const quickNote = (q: TooQuick) => `Needs ${seconds(q.more)} to be read`;
