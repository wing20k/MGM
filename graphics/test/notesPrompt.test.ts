// Graphics suggested by a chatbot from notes and what's said: the prompt, and its answer checked. Made-up canal words.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildNotesPrompt, readNotesAnswer, type Sources, whereSaid } from "../ui/notesPrompt";
import { optionsFor } from "../ui/scriptGraphics";
import { freshSet } from "../ui/scriptSet";
import { placesOf, videosOf } from "../ui/slideSet";
import type { SaidWord } from "../ui/transcriptMatch";

const speak = (from: number, text: string): SaidWord[] => text.split(" ").map((t, i) => ({ at: from + i * 0.4, end: from + i * 0.4 + 0.3, text: t }));
const words = [
  ...speak(0, "Hello I'm Ada Brook and today we look at canal locks."),
  ...speak(20, "A lock has three parts. Gates paddles and sills."),
  ...speak(60, "By 1830 there were 4000 miles of canal and most of it was dug by hand."),
  ...speak(90, "As one navvy put it we moved the hills and never saw the boats."),
  ...speak(120, "A lock has a chamber which fills with water."),
];
const deck = { slides: [{ n: 1, boxes: [], tables: [], pictures: 1, builds: false, diagrams: 0, realPictures: 1, alts: ["A lock at dusk"] }, { n: 2, boxes: [], tables: [], pictures: 0, builds: false, diagrams: 0 }], charts: [] } as Sources["deck"];
const src: Sources = { name: "Locks", notes: "Can we show the water filling up? Also trim the start. Her title is Reader in Waterways.", words, script: "", deck, files: [], listed: [] };
const answer = (graphics: unknown[]) => "Here you go!\n```json\n" + JSON.stringify({ graphics }) + "\n```\nHope that helps.";
const one = (g: object, s = src) => readNotesAnswer(answer([g]), s);

test("the prompt has the notes, what's said with its times, the deck, and only the graphics there are things for", () => {
  const p = buildNotesPrompt(src);
  for (const t of ["Can we show the water", "[0:20] A lock has three parts.", "Slide 1: (1 picture: A lock at dusk)", '"slide": a slide']) assert.ok(p.includes(t), t);
  assert.ok(!p.includes('- "file"'));
  const bare = buildNotesPrompt({ ...src, words: [], deck: null });
  assert.ok(bare.includes("There's no transcript") && !bare.includes("=== TRANSCRIPT") && !bare.includes('"at": "2:14"'));
});

test("a slide with no place yet can be suggested; one that has a place is on the list", () => {
  const [a, b] = videosOf({ ...freshSet("x", []), bare: true, slides: [{ n: 1, title: "Dusk" }, { n: 2, title: "Gates" }] })[0].cues;
  const listed = [{ cue: a, at: null }, { cue: b, at: 20 }];
  const p = buildNotesPrompt({ ...src, listed });
  assert.ok(p.includes("[0:20] Slide 2: Gates") && !p.includes("- Slide 1: Dusk"));
  const r = readNotesAnswer(answer([{ type: "slide", slide: 1, at: "2:00", words: "A lock has a chamber" }, { type: "slide", slide: 2, at: "2:00", words: "A lock has a chamber" }]), { ...src, listed });
  assert.equal(r.suggestions[0].puts, "slide:1");
  assert.equal(r.suggestions[0].at, 120);
  assert.ok(r.suggestions[1].already && !r.suggestions[1].puts && !r.suggestions[1].cue);
});

test("it goes where its words are said, the nearest to the time given", () => {
  assert.deepEqual(whereSaid("a lock has", 118, words), { at: 120, sure: true });
  assert.deepEqual(whereSaid("A lock has three parts", 300, words), { at: 20, sure: true });
  assert.deepEqual(whereSaid("something nobody ever said here", 64, words), { at: 60, sure: false });
  assert.deepEqual(whereSaid("something nobody ever said here", 900, words), { at: null, sure: false });
});

test("quotations: word for word from what's said or the notes, or not at all", () => {
  const good = one({ type: "quote", at: "1:30", words: "As one navvy put it", text: "We moved the hills, and never saw the boats", who: "A navvy" });
  assert.equal(good.suggestions[0].cue!.words, "We moved the hills, and never saw the boats");
  const near = one({ type: "quote", at: "1:30", words: "As one navvy put it", text: "we moved the hills but never saw the boats" });
  assert.match(near.suggestions[0].cue!.words!, /hills and never/);
  assert.equal(near.suggestions[0].check.length, 1);
  const invented = one({ type: "quote", at: "1:30", words: "As one navvy put it", text: "Digging canals was the hardest work of my whole life" });
  assert.equal(invented.suggestions.length, 0);
  assert.match(invented.problems[0], /word for word/);
});

test("figures that aren't in what it was given are pointed out", () => {
  assert.deepEqual(one({ type: "numbers", at: "1:00", words: "By 1830 there were 4000 miles", numbers: [{ value: "4,000", label: "miles by 1830" }] }).suggestions[0].check, []);
  const day = { ...src, notes: "Opened on the 17th of June" };
  assert.equal(one({ type: "numbers", numbers: [{ value: "17", label: "locks" }] }, day).suggestions[0].doubt, true);
  assert.equal(one({ type: "timeline", points: [{ date: "17 June", label: "Opened" }, { date: "1830", label: "Done" }] }, day).suggestions[0].doubt, false);
  assert.match(one({ type: "numbers", at: "1:00", words: "By 1830 there were 4000 miles", numbers: [{ value: "72%", label: "dug by hand" }] }).suggestions[0].check[0], /72 isn't in/);
});

test("each kind opens as its graphic", () => {
  const first = (g: object) => {
    const r = one({ at: "0:20", words: "A lock has three parts", ...g });
    assert.deepEqual(r.problems, []);
    const o = optionsFor(r.suggestions[0].cue!, deck)[0] as { key: string; patch?: Record<string, any> };
    return [o.key, o.patch] as const;
  };
  assert.equal(first({ type: "quote", text: "most of it was dug by hand" })[0], "quote");
  assert.equal(first({ type: "text", text: "Who dug the canals?" })[0], "framed");
  assert.deepEqual(first({ type: "points", heading: "A lock", points: ["Gates", "Paddles"] })[1], { heading: "A lock", bullets: ["Gates", "Paddles"] });
  assert.deepEqual(first({ type: "name", name: "Ada Brook", role: "Reader in Waterways" })[1], { name: "Ada Brook", line1: "Reader in Waterways", line2: "" });
  const stat = first({ type: "numbers", numbers: [{ value: "£3.5 million", label: "spent" }] })[1]!.stats[0];
  assert.deepEqual([stat.prefix, stat.value, stat.decimals, stat.suffix], ["£", 3.5, 1, " million"]);
  assert.equal(first({ type: "chart", title: "Miles", chart: "line", unit: "%", rows: [["1800", 12], ["1830", "40%"]] })[1]!.charts[0].dataText, "1800\t12\n1830\t40");
  assert.equal(first({ type: "table", rows: [["Part", "Use"], ["Gate", "Holds water"]] })[1]!.dataText, "Part\tUse\nGate\tHolds water");
  assert.equal(first({ type: "timeline", points: [{ date: "1761", label: "First" }, { date: "1830", label: "Last" }] })[1]!.points.length, 2);
  assert.equal(first({ type: "steps", steps: ["Open", "Fill", "Leave"] })[0], "flowchart");
  assert.equal(first({ type: "slide", slide: 1 })[0], "rebuilt");
  assert.equal(first({ type: "custom", describe: "Water filling a chamber" })[0], "custom");
  assert.equal(optionsFor(one({ type: "note", text: "Trim the start" }).suggestions[0].cue!, null).length, 0);
});

test("what can't be used is said, and the rest is kept", () => {
  const r = readNotesAnswer(answer([{ type: "hologram" }, { type: "slide", slide: 9 }, { type: "file", file: "x.jpg" }, { type: "chart", rows: [["a", "b"]] }, { type: "text", text: "Hello", at: "0:20", words: "A lock has three parts" }, 7]), src);
  assert.equal(r.suggestions.length, 1);
  assert.equal(r.problems.length, 5);
  assert.match(readNotesAnswer("Sorry, I can't", src).problems[0], /couldn't be read/);
});

test("added ones are the video's, placed only where they're put, and stay when its videos are joined", () => {
  const cue = one({ type: "text", text: "Canals", at: "0:20", words: "A lock has three parts" }).suggestions[0].cue!;
  const bare = { ...freshSet("x", []), bare: true as const, added: { deck: [cue] } };
  assert.equal(videosOf(bare)[0].cues.at(-1)!.id, cue.id);
  assert.equal(placesOf([{ ...cue, raw: "canal locks" }], null, words, "t").get(cue.id)!.at, null);
  const lines = ["Lecture 1: Locks", "[Slide 1]", "Lecture 2: Boats", "[Slide 2]"].map((text) => ({ text }));
  const two = { ...freshSet("x", lines), added: { v2: [cue] } };
  assert.deepEqual(videosOf(two).map((v) => v.cues.length), [1, 2]);
  assert.deepEqual(videosOf({ ...two, joins: [2] }).map((v) => v.cues.length), [3]);
});
