// Timings from what's said (21 Nov 2026): where each thing's words are spoken in Resolve's transcript. Bullets and
// lines rarely quote the speaker, so a thing is matched on its main words (not "the", "and"…), in order, allowing for
// other endings ("conduct", "conducting"), and each match comes after the one before.

export type SaidWord = { at: number; text: string; end?: number }; // seconds from where it was read from; `end` when the word ends
export type SaidMatch = { at: number; phrase: string } | null;

const STOP = new Set(
  "a an and are as at be but by can do for from has have how i if in into is it its of on or our so that the their them then there these they this to us was we what when where which who why will with you your".split(" "),
);

/** A text's words, lower case, without punctuation (apostrophes kept inside words). */
export const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .split(/[^a-z0-9']+/)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter(Boolean);

/** The same word, or the same stem: equal, or sharing their first five letters (both at least five long). */
const same = (a: string, b: string) => a === b || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5));

/** How loosely matchSaid matches: at most `keys` main words, `1 / share` of them (and two) said within `reach` words,
 * and the earliest place within `slack` words of the best. A place can't start on a word the thing before also has
 * unless another of its words is said within `shared` (6) words: the speaker may still be on the one before;
 * `before` is what comes before the first (the slide that's there from the start). The defaults suit a bullet; a slide is looser (`SLIDE_MATCH`). */
/** A thing to find, matched its own way (a slide among lines on slides). */
export type SaidLabel = { text: string; how?: MatchHow };
export type MatchHow = { keys?: number; share?: number; reach?: number; slack?: number; shared?: number; before?: string };

/**
 * A bullet's term, when it's written "Term – what it means": a dash with a space each side, after one to four main
 * words. The speaker says the term as they come to it, and may not say the rest for a while, if at all.
 */
const termOf = (label: string) => {
  const m = label.match(/^(.+?)\s+[-–—]\s+\S/);
  const keys = m ? wordsOf(m[1]).filter((w) => !STOP.has(w)) : [];
  return keys.length && keys.length <= 4 ? keys : null;
};

/**
 * Where each of `labels` is said in `words` (in time order), or null. A thing's key words are its first six that
 * aren't small words (with none, it isn't matched); a place matches when it starts on one of them and at least
 * half of them (and two, if it has two) are said within a few words of it. Of the places after the previous match, the
 * earliest that's within one word of the best wins. A bullet with a term ("Term – what it means") is looked for by its
 * term first, and by all its words only when the term isn't said.
 */
export const matchSaid = (labels: (string | SaidLabel)[], words: SaidWord[], all: MatchHow = {}): SaidMatch[] => {
  const spoken = words.map((w) => wordsOf(w.text)[0] ?? "");
  let from = 0;
  let before = wordsOf(all.before ?? "").filter((w) => !STOP.has(w));
  return labels.map((item) => {
    const label = typeof item === "string" ? item : item.text;
    const how = typeof item === "string" || !item.how ? all : { ...all, ...item.how };
    // Only small words ("Image 1" has one main word; "the and of" none): nothing to go on.
    const main = wordsOf(label).filter((w) => !STOP.has(w)).slice(0, how.keys ?? 6);
    const last = before;
    before = main;
    if (!main.length) return null;
    const find = (keys: string[]) => {
      // Starting on a word the one before has too, another of its own must follow closely.
      const opens = (p: number) => {
        if (keys.length < 2 || !last.some((w) => same(w, spoken[p]))) return true;
        const first = keys.findIndex((k) => same(k, spoken[p]));
        return spoken.slice(p + 1, p + 1 + (how.shared ?? 6)).some((w) => keys.some((k, i) => i !== first && same(k, w)));
      };
      const need = Math.max(Math.min(2, keys.length), Math.ceil(keys.length / (how.share ?? 2)));
      const reach = how.reach ?? keys.length * 3 + 3;
      const places: { p: number; score: number; end: number }[] = [];
      for (let p = from; p < spoken.length; p++) {
        if (!keys.some((k) => same(k, spoken[p])) || !opens(p)) continue;
        const left = [...keys];
        let score = 0;
        let end = p;
        for (let q = p; q < Math.min(spoken.length, p + reach) && left.length; q++) {
          const k = left.findIndex((w) => same(w, spoken[q]));
          if (k >= 0) {
            left.splice(k, 1);
            score++;
            end = q;
          }
        }
        if (score >= need) places.push({ p, score, end });
        if (score === keys.length) break;
      }
      if (!places.length) return null;
      // The earliest place nearly as good as the best: where the speaker starts on it, not where most words fall.
      const top = Math.max(...places.map((x) => x.score));
      return places.find((x) => x.score >= Math.max(need, top - (how.slack ?? 1)))!;
    };
    const term = termOf(label);
    const best = (term && find(term)) || find(main);
    if (!best) return null;
    from = best.p + 1;
    return { at: words[best.p].at, phrase: words.slice(best.p, Math.min(best.end + 1, best.p + 8)).map((w) => w.text.trim()).join(" ") };
  });
};

// Slides timed to what's said (23 Nov 2026). A slide holds more words than a bullet and the speaker talks around them,
// so it's matched on up to ten of its main words, a third of them said within forty words, from the earliest place
// within two words of the best; one starting on a word the slide before has too needs another of its own soon after.
// Words on most of the slides (a running header, the course name) say nothing about which
// slide it is, so they're left out.

export const SLIDE_MATCH: MatchHow = { keys: 10, share: 3, reach: 40, slack: 2 };

/** Each slide's words to match on: its main words once each, in order, without those on more than half the slides
 * (when three or more have words); "" when there are none. */
export const slideKeys = (texts: (string | null | undefined)[]): string[] => {
  const mains = texts.map((t) => {
    const out: string[] = [];
    for (const w of wordsOf(t ?? "")) if (w.length > 1 && !STOP.has(w) && !out.some((o) => same(o, w))) out.push(w);
    return out;
  });
  const withWords = mains.filter((m) => m.length).length;
  const common = (w: string) => withWords >= 3 && mains.filter((m) => m.some((o) => same(o, w))).length > withWords / 2;
  return mains.map((m) => m.filter((w) => !common(w)).slice(0, SLIDE_MATCH.keys).join(" "));
};

// Words timed to what's said (22 Nov 2026): a phrase read in from the transcript, or typed words found in it.

const FILLERS = new Set(["um", "uh", "erm", "er", "hmm", "mm", "ah"]);

/** What's said without fillers ("um", "uh") or Resolve's notes ("(...)", "(Music)"), each word's text tidied. */
export const cleanSaid = (words: SaidWord[]): SaidWord[] =>
  words
    .map((w) => ({ ...w, text: w.text.trim() }))
    .filter((w) => w.text && !/^\(.*\)$/.test(w.text) && !FILLERS.has(wordsOf(w.text).join(" ")));

/** Where the sentence that starts at `from` ends (the index of its last word): at a full stop, question or exclamation
 * mark, or a pause of `pause` seconds, and at most `most` words (a long sentence is cut by clicking). */
export const sentenceEnd = (words: SaidWord[], from: number, most = 30, pause = 0.8) => {
  for (let i = from; i < Math.min(words.length, from + most); i++) {
    if (/[.!?]["”’)]*$/.test(words[i].text)) return i;
    const next = words[i + 1];
    if (next && next.at - (words[i].end ?? words[i].at) >= pause) return i;
  }
  return Math.min(words.length, from + most) - 1;
};

/** The words from the first at or after `from` seconds to the last that starts before `to`, as indices. */
export const wordsBetween = (words: SaidWord[], from: number, to: number | null): [number, number] | null => {
  const a = words.findIndex((w) => w.at >= from - 0.02);
  if (a < 0) return null;
  let b = a;
  if (to === null) return [a, sentenceEnd(words, a)];
  while (b + 1 < words.length && words[b + 1].at < to) b++;
  return [a, b];
};

/**
 * Typed words (a slide's or a script's) found in what's said, in order: for each, the index of the word said, or null if
 * it wasn't heard. Same words or stems as matchSaid; a word not heard within a few words of where the last was found
 * is skipped, so one misheard word doesn't lose the rest.
 */
export const matchWords = (typed: string[], words: SaidWord[], reach = 6): (number | null)[] => {
  const spoken = words.map((w) => wordsOf(w.text).join(""));
  const out: (number | null)[] = [];
  let next = 0;
  const keys = typed.map((t) => wordsOf(t).join(""));
  // The first word found starts it only where one of the next two typed words follows it closely (not a stray "the").
  const followed = (i: number, q: number) => {
    const after = keys.slice(i + 1, i + 3).filter(Boolean);
    return !after.length || spoken.slice(q + 1, q + 5).some((w) => after.some((k) => same(k, w)));
  };
  for (let i = 0; i < keys.length; i++) {
    let found: number | null = null;
    const started = out.some((x) => x !== null);
    const limit = started ? Math.min(spoken.length, next + reach) : spoken.length;
    for (let q = next; q < limit; q++) {
      if (keys[i] && same(keys[i], spoken[q]) && (started || followed(i, q))) {
        found = q;
        break;
      }
    }
    out.push(found);
    if (found !== null) next = found + 1;
  }
  return out;
};

/** Times for every typed word from what it matched: a word not heard comes between the ones either side. */
export const fillTimes = (found: (number | null)[], words: SaidWord[]): number[] | null => {
  const at = found.map((f) => (f === null ? null : words[f].at));
  const known = at.map((t, i) => (t === null ? -1 : i)).filter((i) => i >= 0);
  if (!known.length) return null;
  return at.map((t, i) => {
    if (t !== null) return t;
    const before = [...known].reverse().find((k) => k < i);
    const after = known.find((k) => k > i);
    if (before === undefined) return at[after!]! - (after! - i) * 0.25;
    if (after === undefined) return at[before]! + (i - before) * 0.25;
    return at[before]! + ((at[after]! - at[before]!) * (i - before)) / (after - before);
  });
};
