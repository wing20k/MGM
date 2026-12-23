// The files beside a script (23 Dec 2026): which of its folder's pictures and clips a cue means, by its number ("Image
// 6.1.1") or its name ("image of the harbour"). Only a file it can be sure of is used; otherwise the editor chooses.
import type { Cue } from "./script";
import { wordsOf } from "./transcriptMatch";

export type ClipSound = { url: string; seconds: number; levels: string };
export type ScriptFile = {
  name: string; // in the script's folder, `images/6.1.jpg` in a folder inside it
  kind: "picture" | "sound" | "video";
  url?: string; // a picture's copy, once it's been taken
  sound?: ClipSound; // a clip's
  still?: string; // a frame of a video
  path?: null; // it isn't in the folder: dropped in, so only what was taken of it is here
  moves?: boolean; // a video that's footage, not one still behind its sound
  problem?: string; // why it couldn't be read
};

const stem = (name: string) => name.replace(/^.*\//, "").replace(/\.\w+$/, "").replace(/\s*(?:\(\d+\)|\bcopy(?: \d+)?)\s*$/i, "");
/** Its name without its folder, ending or numbering: "Harbour at dawn". */
export const plainName = (name: string) => stem(name).replace(/_/g, " ").trim();

// "6.1.1", "6-1-1" and "06_1_1" are one number.
const NUMBER = /\d+(?:[.\-_]\d+)*(?:[a-z](?![a-z\d]))?/gi;
const tidyNumber = (n: string) => n.toLowerCase().split(/[.\-_]/).map((x) => x.replace(/^0+(?=\d)/, "")).join(".");
const numbersIn = (s: string) => [...s.matchAll(NUMBER)].map((m) => tidyNumber(m[0]));

/** The picture numbers a cue gives: those after "image", "figure" and so on, the later one of "replace X with Y". */
export const cueNumbers = (inner: string): string[] => {
  const bare = inner.replace(/[“"][^”"]*[”"]/g, " ");
  const now = /\breplace\b/i.test(bare) ? (bare.match(/\b(?:with|by)\b([\s\S]*)$/i)?.[1] ?? bare) : bare;
  const NAMED = /\b(?:images?|pictures?|pics?|photos?|figures?|figs?|maps?|diagrams?|charts?|screenshots?|portraits?)\b\.?\s*(?:no\.?\s*|#\s*)?((?:\d[\w.\-]*)(?:\s*(?:,|&|and|then|\+)\s*(?:and\s+)?\d[\w.\-]*)*)/gi;
  const named = [...now.matchAll(NAMED)].flatMap((m) => numbersIn(m[1]));
  // "Replace image 6.1.1 with 6.1.2" has no "image" before the second.
  return [...new Set(named.length || now === bare ? named : numbersIn(now.replace(/[,.;:\s]+(?:add|with|caption)\b[\s\S]*$/i, "")).slice(0, 1))];
};

/** The caption a cue gives. */
export const cueCaption = (inner: string): string => {
  const m = inner.match(/\bcaptions?\b(?:\s*(?:reading|that says|saying|text))?\s*[:–—-]?\s*([\s\S]+)$/i);
  if (!m) return "";
  const said = m[1].trim();
  const quoted = said.match(/^[“"]([\s\S]+)[”"]/);
  return (quoted ? quoted[1] : /[:–—-]\s*$/.test(inner.slice(0, inner.length - m[1].length)) ? said : "").trim();
};

const COMMON = new Set("the and for with from that this into onto then here there show display screen image images picture pictures photo photos photograph figure map portrait play clip audio video song cut away add caption graphic slide of on in at to a an is it by part lecture final copy edit edited new version please next below above replace take put insert text rather than reading lyrics".split(" "));
const telling = (s: string) => [...new Set(wordsOf(s.replace(/_/g, " ")).filter((w) => w.length > 2 && !COMMON.has(w) && !/^\d+$/.test(w)))];
const stemWord = (w: string) => w.replace(/(?:'s|s)$/, "");

/** How well a file's name goes with a cue's words: 1 if all of either's telling words are in the other. */
const nameScore = (file: string, asked: string[]) => {
  const own = telling(stem(file)).map(stemWord);
  if (!own.length || !asked.length) return 0;
  const shared = own.filter((w) => asked.includes(w)).length;
  return shared / Math.min(own.length, asked.length);
};

export type Found = { files: ScriptFile[]; like: ScriptFile[] }; // `files`: the ones it means; `like`: ones it might, if none
const NONE: Found = { files: [], like: [] };

/** The files called `number`. One in a longer name counts if nothing else in the name could be the number ("AB1234-6.1.1 map"). */
const numbered = (files: ScriptFile[], number: string) => {
  const exact = files.filter((f) => numbersIn(stem(f.name)).includes(number));
  if (exact.length) return exact;
  return files.filter((f) => numbersIn(stem(f.name)).some((n) => n.endsWith(`.${number}`) && /^\d{3,}$/.test(n.slice(0, -number.length - 1))));
};

const named = (files: ScriptFile[], text: string): Found => {
  const plain = ` ${wordsOf(text).join(" ")} `;
  // Its whole name is in the cue.
  const whole = files.filter((f) => telling(stem(f.name)).length && plain.includes(` ${wordsOf(plainName(f.name)).join(" ")} `));
  if (whole.length === 1) return { files: whole, like: [] };
  const asked = telling(text).map(stemWord);
  const scored = files.map((f) => ({ f, s: nameScore(f.name, asked) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  if (!scored.length) return NONE;
  const sure = scored[0].s >= 0.99 && !(scored[1]?.s >= 0.99);
  return sure ? { files: [scored[0].f], like: [] } : { files: [], like: scored.map((x) => x.f) };
};

/** A slide's picture, for a deck that was exported as pictures: "Slide 3.jpg", "3.png" or "Lecture.003.jpeg". */
const slideFile = (files: ScriptFile[], n: number) => {
  const tests = [new RegExp(`\\bslide[\\s_-]*0*${n}(?!\\d)`, "i"), new RegExp(`^0*${n}$`), new RegExp(`\\.0{1,2}${n}$|\\.0*${n}$(?<=\\.\\d{3})`)];
  for (const t of tests) {
    const hits = files.filter((f) => t.test(stem(f.name)));
    if (hits.length) return hits;
  }
  return [];
};

const inner = (raw: string) => raw.replace(/^\[|\]$/g, "");

/** What a cue means of the script's files. `chosen`: names the editor chose, whatever it says. */
export const filesFor = (cue: Pick<Cue, "kind" | "raw" | "slide" | "file">, files: ScriptFile[], chosen?: string[]): Found => {
  if (cue.file) return { files: files.filter((f) => f.name === cue.file), like: [] };
  if (chosen?.length) return { files: chosen.flatMap((n) => files.find((f) => f.name === n) ?? []), like: [] };
  const pictures = files.filter((f) => f.kind === "picture");
  if (cue.kind === "clip") return named(files.filter((f) => f.kind !== "picture"), inner(cue.raw));
  if (cue.kind === "slide") {
    const hits = slideFile(pictures, cue.slide!);
    return hits.length === 1 ? { files: hits, like: [] } : { files: [], like: hits };
  }
  if (cue.kind !== "picture") return NONE;
  const numbers = cueNumbers(inner(cue.raw));
  if (numbers.length) {
    const hits = numbers.map((n) => numbered(pictures, n));
    if (hits.every((h) => h.length === 1)) return { files: [...new Set(hits.map((h) => h[0]))], like: [] };
    if (hits.some((h) => h.length)) return { files: [], like: [...new Set(hits.flat())] };
  }
  // Its caption says what the picture shows, so it helps when nothing else names it.
  const bare = inner(cue.raw).replace(/\bcaption\b[\s\S]*$/i, "");
  const byName = named(pictures, bare);
  if (numbers.length || !byName.files.length) return { files: [], like: byName.files.length ? byName.files : byName.like.length ? byName.like : named(pictures, inner(cue.raw)).files };
  return byName;
};

/** A picture named the same as a clip, for its card. */
export const pictureOf = (clip: ScriptFile, files: ScriptFile[]) => files.find((f) => f.kind === "picture" && wordsOf(plainName(f.name)).join(" ") === wordsOf(plainName(clip.name)).join(" "));

/** The folder looked in again: what had been taken of the files that are still there is taken afresh when it's needed. */
export const lookedAgain = (now: ScriptFile[], was: ScriptFile[] = []): ScriptFile[] => {
  const had = new Map(was.map((f) => [f.name, f]));
  // Ones dropped in aren't in the folder: they stay.
  return [...now, ...was.filter((f) => (f.url || f.sound) && !now.some((x) => x.name === f.name) && isDropped(f))].map((f) => (had.get(f.name)?.still ? { ...f, still: had.get(f.name)!.still } : f));
};
const DROPPED = "dropped/";
export const isDropped = (f: Pick<ScriptFile, "name">) => f.name.startsWith(DROPPED);
export const droppedName = (name: string) => `${DROPPED}${name}`;
