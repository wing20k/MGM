// Where a deck's slides go, with no script to say (23 Dec 2026): from what's said on the timeline. The talk is taken as
// a whole: each stretch of it belongs to a slide, mostly in the deck's order, though any can be left out or come out of
// turn, and a slide is likelier where its own words are said. That gives a chance for every slide at every word (a hidden
// Markov model, forwards and back), so a slide nobody mentions is said to be unplaced rather than put somewhere wrong.
import { findReading, type SaidWord, wordsOf } from "./transcriptMatch";

/** What a slide says: on it, in its notes, and its pictures' alt text. */
export type SlideText = { own: string[]; notes?: string; alts?: string[] };
export type SlidePlace = { at: number; chance: number } | null; // when it comes, and how likely that is, to 1

/** From here up it's given its time; from the second up, "Probably". Below, it isn't placed. */
export const SURE = 0.85;
export const LIKELY = 0.45;

// How much of what's said over a slide is its own words: those on it, in its notes, in alt text (often a web page's title).
const SHARE = { own: 0.2, notes: 0.15, alts: 0.07 };
const MOST = 0.35;
const OFF = 1 / 25; // a word: the talk moves on from what's on the slide while it's up
const BACK_ON = 0.3; // and how readily, of that, it comes back
const SKIP = 0.7; // each slide passed over
const BACK = 0.004; // going back to an earlier one
const AFTER_PAUSE = 4; // slides change at a sentence's start, or after a pause
const MID = 0.4;
const READ_FIRST = 5; // its words read out one after another
const READ = 0.3;
const SPREAD = 12; // seconds its time can be out by and still count as found

const SMALL = new Set(
  "a about after all also am an and any are as at be because been but by can could did do does for from get had has have he her here his how i if in into is it its it's just like may me more most my no not now of on one or our out over she slide slides so some than that that's the their them then there there's these they this those to two up us very was we well were what when where which while who why will with would you your picture image images photo photograph logo diagram containing description automatically generated background text person people".split(" "),
);
const stem = (w: string) => (w.length > 5 ? w.slice(0, 5) : w.length === 4 && w.endsWith("s") ? w.slice(0, 3) : w);
const keyOf = (w: string) => (SMALL.has(w) || w.length < 2 ? "" : stem(w));
const keysOf = (texts: string[]) => [...new Set(texts.flatMap((t) => wordsOf(t.replace(/https?:\S+|www\.\S+/g, " ")).map(keyOf)).filter(Boolean))];

/**
 * When each of `slides` comes, by what's said (`words`, in time order). `pins`: the times of any whose place is known,
 * which the ones either side are placed around.
 */
export const placeSlides = (slides: SlideText[], words: SaidWord[], pins: (number | null | undefined)[] = []): SlidePlace[] => {
  const T = words.length;
  const N = slides.length;
  const said = words.map((w) => keyOf(wordsOf(w.text)[0] ?? ""));
  const heard = new Map<string, number>();
  for (const w of said) if (w) heard.set(w, (heard.get(w) ?? 0) + 1);
  const total = said.filter(Boolean).length;
  if (!total || !N) return slides.map(() => null);

  // What each word said adds to a slide's chances. One said all through, or on many slides, says little about which it is.
  const parts = slides.map((s) => ([["own", s.own], ["notes", [s.notes ?? ""]], ["alts", s.alts ?? []]] as const).map(([k, t]) => ({ keys: keysOf([...t]), share: SHARE[k] })));
  const onSlides = new Map<string, number>();
  for (const p of parts) for (const k of new Set(p.flatMap((x) => x.keys))) onSlides.set(k, (onSlides.get(k) ?? 0) + 1);
  const usual = (k: string) => Math.max((heard.get(k) ?? 0) / total, 0.5 / total + (onSlides.get(k) ?? 0) / N / 60);
  const own = parts.map((p) => {
    const share = new Map<string, number>();
    let all = 0;
    for (const { keys, share: s } of p) {
      if (!keys.length) continue;
      all += s * Math.min(1, keys.length / 4); // a word or two is little to go on
      for (const k of keys) share.set(k, (share.get(k) ?? 0) + s / Math.max(keys.length, 4));
    }
    const rest = 1 - Math.min(all, MOST);
    return { any: share.size > 0, rest, hit: new Map([...share].map(([k, v]) => [k, rest + v / usual(k)])) };
  });
  const read = slides.map((s) => {
    const m = new Map<number, number>();
    for (const line of s.own) {
      const r = wordsOf(line).length >= 6 ? findReading(line, words) : null;
      if (r) for (let t = r[0]; t <= r[1]; t++) m.set(t, Math.exp(t === r[0] ? READ_FIRST : READ));
    }
    return m;
  });
  const pinned = new Map<number, number>(); // word → slide
  pins.forEach((at, j) => {
    if (at == null || j >= N) return;
    const t = words.findIndex((w) => w.at >= at - 0.05);
    if (t >= 0) pinned.set(t, j);
  });
  const fits = (t: number, j: number) => (said[t] ? own[j].hit.get(said[t]) ?? own[j].rest : 1) * (read[j].get(t) ?? 1) * (pinned.has(t) && pinned.get(t) !== j ? 1e-9 : 1);
  const quiet = (t: number) => (pinned.has(t) ? 1e-9 : 1);

  // How likely each word is to be where the next slide comes, and from each slide how likely each other is to be next.
  const base = Math.min(0.05, N / T);
  const change = words.map((w, t) => {
    if (!t) return 0.2;
    const p = words[t - 1];
    const starts = /[.!?]["”’)]*$/.test(p.text) || w.at - (p.end ?? p.at + 0.3) > 0.5;
    return Math.min(0.5, base * (starts ? AFTER_PAUSE : MID));
  });
  const even = Array.from({ length: N + 1 }, (_, i) => {
    const after = N - i; // slide i - 1 (0: before any)
    return 1 / Math.max((1 - SKIP ** after) / (1 - SKIP) + BACK * Math.max(0, i - 1), 0.5 / (1 - SKIP));
  });

  // For each slide: talking about it (`on`), or it's up but the talk has moved on (`off`); and before any slide (`none`).
  let none = 1;
  let on = new Float64Array(N);
  let off = new Float64Array(N);
  const enters: Float64Array[] = [];
  const scale: number[] = [];
  for (let t = 0; t < T; t++) {
    const h = change[t];
    const into = new Float64Array(N);
    let ahead = none * even[0];
    for (let j = 0; j < N; j++) {
      into[j] = ahead;
      ahead = ahead * SKIP + (on[j] + off[j]) * even[j + 1];
    }
    for (let j = N - 1, later = 0; j >= 0; j--) {
      into[j] += later * BACK;
      later += (on[j] + off[j]) * even[j + 1];
    }
    const [nextOn, nextOff, enter] = [new Float64Array(N), new Float64Array(N), new Float64Array(N)];
    const q = quiet(t);
    const nextNone = none * (1 - h) * q;
    let sum = nextNone;
    for (let j = 0; j < N; j++) {
      const f = fits(t, j);
      enter[j] = into[j] * h * f;
      nextOn[j] = enter[j] + (1 - h) * f * (on[j] * (1 - OFF) + off[j] * OFF * BACK_ON);
      nextOff[j] = (1 - h) * q * (on[j] * OFF + off[j] * (1 - OFF * BACK_ON));
      sum += nextOn[j] + nextOff[j];
    }
    sum ||= 1e-300;
    for (let j = 0; j < N; j++) [nextOn[j], nextOff[j], enter[j]] = [nextOn[j] / sum, nextOff[j] / sum, enter[j] / sum];
    [none, on, off] = [nextNone / sum, nextOn, nextOff];
    enters.push(enter);
    scale.push(sum);
  }
  let restOn = new Float64Array(N).fill(1);
  let restOff = new Float64Array(N).fill(1);
  for (let t = T - 1; t >= 0; t--) {
    const h = change[t];
    const q = quiet(t);
    const f = Float64Array.from({ length: N }, (_, j) => fits(t, j));
    const to = Float64Array.from({ length: N }, (_, j) => f[j] * restOn[j]);
    for (let j = 0; j < N; j++) enters[t][j] *= restOn[j];
    const out = new Float64Array(N);
    for (let i = N - 1, ahead = 0; i >= 0; i--) {
      out[i] = ahead;
      ahead = ahead * SKIP + to[i];
    }
    for (let i = 0, earlier = 0; i < N; i++) {
      out[i] = (out[i] + earlier * BACK) * even[i + 1] * h;
      earlier += to[i];
    }
    const [wasOn, wasOff] = [new Float64Array(N), new Float64Array(N)];
    for (let j = 0; j < N; j++) {
      wasOn[j] = ((1 - h) * ((1 - OFF) * to[j] + OFF * q * restOff[j]) + out[j]) / scale[t];
      wasOff[j] = ((1 - h) * ((1 - OFF * BACK_ON) * q * restOff[j] + OFF * BACK_ON * to[j]) + out[j]) / scale[t];
    }
    [restOn, restOff] = [wasOn, wasOff];
  }

  return slides.map((_, j) => {
    if (!own[j].any) return null;
    // The few seconds most of its chance falls in, and the likeliest word of them.
    let [best, last] = [0, -1];
    for (let t = 0, from = 0, sum = 0; t < T; t++) {
      sum += enters[t][j];
      while (words[t].at - words[from].at > SPREAD) sum -= enters[from++][j];
      if (sum > best) [best, last] = [sum, t];
    }
    if (last < 0) return null;
    let k = last;
    for (let t = last; t >= 0 && words[last].at - words[t].at <= SPREAD; t--) if (enters[t][j] > enters[k][j]) k = t;
    return { at: words[k].at, chance: Math.min(1, best) };
  });
};

const whole = (w: string) => w.replace(/(?:ing|es|ed|s)$/, ""); // "lighthouse" isn't "light"
/** Where a picture's or clip's name is said, if it's a name that says something and not often: a hint, never sure. */
export const nameSaid = (name: string, words: SaidWord[]): number | null => {
  const keys = [...new Set(wordsOf(name).filter((w) => !/\d/.test(w) && w.length > 2 && !SMALL.has(w)).map(whole))];
  if (!keys.length || /^(?:img|dsc|dscf|pxl|screenshot|screen|untitled|slide|picture|image|photo)\b/i.test(name.trim())) return null;
  const said = words.map((w) => whole(wordsOf(w.text)[0] ?? ""));
  const places = said.flatMap((w, t) => (w && keys.includes(w) && keys.every((k) => said.slice(t, t + keys.length * 2 + 4).includes(k)) ? [t] : []));
  return places.length && places.length <= (keys.length > 1 ? 6 : 3) ? words[places[0]].at : null;
};
