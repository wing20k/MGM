// Timings from what's said (21 Nov 2026): where each thing's words are spoken in Resolve's transcript. Bullets and
// lines rarely quote the speaker, so a thing is matched on its main words (not "the", "and"…), in order, allowing for
// other endings ("conduct", "conducting"), and each match comes after the one before.

export type SaidWord = { at: number; text: string; end?: number }; // seconds from where it was read from; `end` when the word ends
/** `end`: when its last word has been said, if it was read out (or its words were chosen). */
export type SaidMatch = { at: number; phrase: string; end?: number } | null;

const STOP = new Set(
  "a an and are as at be but by can do for from has have how i if in into is it its of on or our so that the their them then there these they this to us was we what when where which who why will with you your".split(" "),
);

/** A text's words, lower case, without punctuation (apostrophes kept inside words). */
export const wordsOf = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // "Cézanne" is "cezanne", not two words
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
/** `pin`: the words chosen for it by hand, first and last (indices). */
export type SaidLabel = { text: string; how?: MatchHow; pin?: [number, number] };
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

export const endOf = (w: SaidWord) => w.end ?? w.at + 0.3;
const phraseOf = (words: SaidWord[], a: number, b: number) => words.slice(a, Math.min(b + 1, a + 8)).map((w) => w.text.trim()).join(" ");

/** Where what's typed is said: the first and last word of each place, in order. The last word typed may be part of one. */
export const findTyped = (typed: string, words: SaidWord[]): [number, number][] => {
  const plain = (t: string) => wordsOf(t).map((k) => k.replace(/'/g, "")); // "kendricks" finds "Kendrick's"
  const keys = plain(typed);
  if (!keys.length) return [];
  const spoken = words.flatMap((w, i) => plain(w.text).map((k) => ({ k, i })));
  return spoken.flatMap((_, p): [number, number][] =>
    keys.every((k, n) => (n === keys.length - 1 ? spoken[p + n]?.k.startsWith(k) : spoken[p + n]?.k === k)) ? [[spoken[p].i, spoken[p + keys.length - 1].i]] : [],
  );
};
const ARTICLES = new Set(["a", "an", "the"]);

/**
 * A text read out (a quotation, a question on screen; 22 Dec 2026): the first and last of the words said, small words
 * and all, so it comes in on its first word and can stay until its last. Most of it has to be said, in order and close
 * together, allowing for words misheard, missed or added; a text of a few words has to be said exactly. Of the places
 * nearly as good as the best, the earliest. Null when it's only talked about: `matchSaid` then goes by its main words.
 */
export const findReading = (text: string, words: SaidWord[], from = 0, to = words.length): [number, number] | null => {
  const all = wordsOf(text);
  const short = all.length < 6;
  const typed = short && ARTICLES.has(all[0]) ? all.slice(1) : all;
  if (typed.length < 2 || !typed.some((w) => !STOP.has(w))) return null;
  const spoken = words.slice(from, to).map((w) => wordsOf(w.text)[0] ?? "");
  if (short) {
    const p = spoken.findIndex((_, q) => typed.every((w, i) => spoken[q + i] === w));
    return p < 0 ? null : [from + p, from + p + typed.length - 1];
  }
  // The best run of matches ending at each pair of words (a local alignment), and where it began.
  type Cell = { score: number; n: number; i: number; j: number };
  const none: Cell = { score: 0, n: 0, i: -1, j: -1 };
  let above: Cell[] = new Array(spoken.length + 1).fill(none);
  const ends: (Cell & { lastI: number; lastJ: number })[] = [];
  typed.forEach((w, i) => {
    const row: Cell[] = [none];
    for (let j = 0; j < spoken.length; j++) {
      const hit = same(w, spoken[j]);
      const d = above[j];
      const worth = STOP.has(w) ? 1 : 2;
      const options: Cell[] = [
        hit ? { score: d.score + worth, n: d.n + 1, i: d.n ? d.i : i, j: d.n ? d.j : j } : { ...d, score: d.score - 1 },
        { ...above[j + 1], score: above[j + 1].score - 0.7 },
        { ...row[j], score: row[j].score - 0.7 },
      ];
      const best = options.reduce((x, y) => (y.score > x.score ? y : x));
      row.push(best.score > 0 ? best : none);
      if (hit && row[j + 1] === options[0] && best.n >= typed.length * 0.7 && j - best.j < best.n * 1.4) ends.push({ ...best, lastI: i, lastJ: j });
    }
    above = row;
  });
  if (!ends.length) return null;
  const top = Math.max(...ends.map((e) => e.score));
  const good = ends.filter((e) => e.score >= top * 0.85);
  const first = Math.min(...good.map((e) => e.j));
  const run = good.filter((e) => e.j < first + typed.length).reduce((x, y) => (y.score > x.score ? y : x));
  // Its first or last words misheard ("Hofmann" as "Hoffman"): they're still the words either side, in the same sentence.
  const stops = (k: number) => /[.!?]["”’)]*$/.test(words[from + k].text);
  let a = run.j;
  for (let k = run.i; k > 0 && a > 0 && !stops(a - 1); k--) a--;
  let b = run.lastJ;
  for (let k = run.lastI; k < typed.length - 1 && b < spoken.length - 1 && !stops(b); k++) b++;
  return [from + a, from + b];
};

/** These lines that are read out, going from one to the next with no long gap, and when each has been. */
export const readLines = (lines: string[], words: SaidWord[], gap = 15): { text: string; until: number }[] => {
  const read = lines.flatMap((text) => {
    const at = findReading(text, words);
    return at ? [{ text, at }] : [];
  });
  read.sort((a, b) => a.at[0] - b.at[0]);
  const out: { text: string; until: number }[] = [];
  let end = 0;
  for (const { text, at: [a, b] } of read) {
    if (words[a].at > end + gap) break;
    const until = endOf(words[b]);
    end = Math.max(end, until);
    out.push({ text, until });
  }
  return out;
};

/** When the last of these lines to be read out has been, or null. */
export const readUntil = (lines: string[], words: SaidWord[], gap = 15): number | null => {
  const read = readLines(lines, words, gap);
  return read.length ? Math.max(...read.map((l) => l.until)) : null;
};

/**
 * Where each of `labels` is said in `words` (in time order), or null. A thing's key words are its first six that
 * aren't small words (with none, it isn't matched); a place matches when it starts on one of them and at least
 * half of them (and two, if it has two) are said within a few words of it. Of the places after the previous match, the
 * earliest that's within one word of the best wins. A bullet with a term ("Term – what it means") is looked for by its
 * term first, and by all its words only when the term isn't said. One that's read out starts on its first word
 * (`findReading`), and one with its words chosen (`pin`) is where they are, the ones before it found before them.
 */
export const matchSaid = (labels: (string | SaidLabel)[], words: SaidWord[], all: MatchHow = {}): SaidMatch[] => {
  const spoken = words.map((w) => wordsOf(w.text)[0] ?? "");
  let from = 0;
  let before = wordsOf(all.before ?? "").filter((w) => !STOP.has(w));
  const pins = labels.map((x) => (typeof x === "string" ? undefined : x.pin));
  return labels.map((item, index) => {
    const label = typeof item === "string" ? item : item.text;
    const how = typeof item === "string" || !item.how ? all : { ...all, ...item.how };
    // Only small words ("Image 1" has one main word; "the and of" none): nothing to go on.
    const main = wordsOf(label).filter((w) => !STOP.has(w)).slice(0, how.keys ?? 6);
    const last = before;
    before = main;
    const pin = pins[index];
    if (pin && words[pin[0]]) {
      from = pin[1] + 1;
      return { at: words[pin[0]].at, phrase: phraseOf(words, pin[0], pin[1]), ...(pin[1] > pin[0] ? { end: endOf(words[pin[1]]) } : {}) };
    }
    if (!main.length) return null;
    const to = pins.slice(index + 1).find(Boolean)?.[0] ?? spoken.length;
    const reading = how.keys || termOf(label) ? null : findReading(label, words, from, to);
    if (reading) {
      from = reading[1] + 1;
      return { at: words[reading[0]].at, phrase: phraseOf(words, reading[0], reading[1]), end: endOf(words[reading[1]]) };
    }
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
      for (let p = from; p < to; p++) {
        if (!keys.some((k) => same(k, spoken[p])) || !opens(p)) continue;
        const left = [...keys];
        let score = 0;
        let end = p;
        for (let q = p; q < Math.min(to, p + reach) && left.length; q++) {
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
    return { at: words[best.p].at, phrase: phraseOf(words, best.p, best.end) };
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

/** Where the sentence being said at `at` seconds starts: the first word of it, or of the next if nothing is. */
export const sentenceStart = (words: SaidWord[], at: number, most = 40, pause = 0.8) => {
  const next = words.findIndex((w) => endOf(w) > at + 0.02);
  if (next < 0) return Math.max(0, words.length - 1);
  let i = next;
  while (i > 0 && next - i < most && !/[.!?]["”’)]*$/.test(words[i - 1].text) && words[i].at - endOf(words[i - 1]) < pause) i--;
  return i;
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
