import { GRAPHICS } from "../src/mgm/registry";
import { timedAt } from "../ui/scriptGraphics";
import { checkedAt, movedSince, movedTo, settled } from "../ui/scriptSet";
import assert from "node:assert/strict";
import { test } from "node:test";
import { filesFor } from "../ui/scriptFiles";
import { cueWords, freshSet } from "../ui/scriptSet";
import { LIKELY, nameSaid, placeSlides, SURE } from "../ui/slideMatch";
import { placesOf, putAt, putNow, sentencesOf, videosOf } from "../ui/slideSet";

const TALK = [
  "Welcome back everyone, today is about looking after a canal boat over the winter.",
  "First the engine. Drain the cooling water before the frost, change the oil, and leave the diesel tank full so it can't gather condensation.",
  "You can do that in an afternoon if you have the right spanners with you and somebody to hold the torch.",
  "Next, ropes and moorings. Slacken the mooring ropes a little, because the water level rises after heavy rain, and check the fenders each fortnight.",
  "I once came back to find mine hanging from the bank, which was a long and rather damp morning.",
  "Finally the stove. Sweep the chimney, look at the rope seal around the door, and test the carbon monoxide alarm before you light anything.",
  "That is everything for this week, and next time we will paint the hull.",
].join(" ");
const saidAs = (text: string, from = 0) => text.split(" ").map((t, i) => ({ text: t, at: from + i * 0.4, end: from + i * 0.4 + 0.35 }));
const words = saidAs(TALK);
const when = (w: string, list = words) => list.find((x) => x.text.startsWith(w))!.at;
const engine = { own: ["Engine", "Drain the cooling water", "Change the oil", "Fill the diesel tank"] };
const ropes = { own: ["Moorings", "Slacken ropes for rising water", "Check fenders fortnightly"] };
const stove = { own: ["Stove", "Sweep the chimney", "Check the door's rope seal", "Test the carbon monoxide alarm"] };
const never = { own: ["Buying a caravan", "Towing weights and insurance", "Awnings and pitches"] };
const near = (p: { at: number } | null, t: number) => assert.ok(p && Math.abs(p.at - t) < 6, `${p?.at} isn't near ${t}`);

test("slides are placed where their words are said", () => {
  const [a, b, c] = placeSlides([engine, ropes, stove], words);
  near(a, when("engine"));
  near(b, when("ropes"));
  near(c, when("stove"));
  for (const p of [a, b, c]) assert.ok(p!.chance >= LIKELY);
});

test("one never shown, or with no words, isn't placed and doesn't push the rest out", () => {
  const [a, x, none, c] = placeSlides([engine, never, { own: [] }, stove], words);
  near(a, when("engine"));
  near(c, when("stove"));
  assert.ok(!x || x.chance < LIKELY);
  assert.equal(none, null);
  assert.deepEqual(placeSlides([engine], []), [null]);
  assert.deepEqual(placeSlides([], words), []);
});

test("a slide out of turn doesn't lose the others their places", () => {
  const [c, a, b] = placeSlides([stove, engine, ropes], words);
  near(a, when("engine"));
  near(b, when("ropes"));
  assert.ok(!c || c.chance < SURE || Math.abs(c.at - when("stove")) < 6);
});

test("a long talk with a big deck is placed quickly", () => {
  const long = Array.from({ length: 60 }, (_, i) => saidAs(TALK, i * 80)).flat();
  const t = performance.now();
  placeSlides(Array.from({ length: 100 }, (_, i) => ({ own: [`Topic${i} engine`, `Point ${i} chimney oil`] })), long);
  assert.ok(performance.now() - t < 6000);
});

test("a file's name that's said is a hint, if it says something", () => {
  assert.equal(nameSaid("carbon monoxide alarm", words), when("carbon"));
  for (const n of ["IMG_2041", "Screenshot 2026", "photo", "lighthouse"]) assert.equal(nameSaid(n, words), null);
});

const deck = { slides: [engine, never, stove].map((s, i) => ({ n: i + 1, boxes: [{ paras: s.own.map((text) => ({ text })) }], tables: [], pictures: 0, builds: false, diagrams: 0 })), charts: [] } as any;
const picture = { name: "dropped/fenders.jpg", kind: "picture" as const, path: null, url: "/uploads/a.jpg" };
const set = { ...freshSet("Boats.pptx", []), bare: true, slides: [{ n: 1, title: "Engine" }, { n: 2, title: "" }, { n: 3, title: "Stove" }], files: [picture] };

test("with no script, there's a row for each slide and file", () => {
  const [v, ...more] = videosOf(set);
  assert.equal(more.length, 0);
  assert.deepEqual(v.cues.map((c) => [c.id, c.kind, c.raw]), [["slide:1", "slide", "Slide 1: Engine"], ["slide:2", "slide", "Slide 2"], ["slide:3", "slide", "Slide 3: Stove"], ["file:dropped/fenders.jpg", "picture", "fenders"]]);
  assert.equal(cueWords(set, "slide:3"), "Slide 3: Stove");
  assert.deepEqual(filesFor(v.cues[3], [picture]).files, [picture]);
});

test("the editor's place for one is kept, and moves with its words", () => {
  const cues = videosOf(set)[0].cues;
  const put = putAt(when("hanging") - 1, "t1", words);
  const p = placesOf(cues, deck, words, "t1", { "slide:2": put });
  assert.deepEqual(p.get("slide:2"), { at: when("hanging") - 1, how: "hand" });
  assert.equal(p.get("file:dropped/fenders.jpg")!.how, "likely");
  // The start's cut off, and it's on another timeline.
  const cut = words.slice(20).map((w) => ({ ...w, at: w.at - 8, end: w.end - 8 }));
  assert.ok(Math.abs(putNow(put, "t2", cut)! - (put.at - 8)) < 0.01);
  // Its words have gone: it stays where it was put, but only on that timeline.
  assert.equal(putNow(put, "t1", words.slice(0, 20)), put.at);
  assert.equal(putNow(put, "t2", words.slice(0, 20)), null);
});

test("one put where nothing's said stays there", () => {
  assert.deepEqual(putAt(900, "t1", words), { at: 900, timeline: "t1", words: [], wait: 0 });
  assert.equal(putNow(putAt(3, "t1", []), "t1", []), 3);
});

test("what's said is shown a sentence at a time", () => {
  const s = sentencesOf(words);
  assert.equal(s.flat().length, words.length);
  assert.equal(s[0].at(-1)!.text, "winter.");
});

test("one put at the playhead starts on that frame, and keeps to it when the cut moves", () => {
  const at = when("hanging") - 1;
  const put = putAt(at, "t1", words, true);
  assert.equal(put.exact, true);
  assert.equal(putAt(900, "t1", words, true).exact, true);
  const w = (t: number, more = {}) => ({ timeline: "t1", fps: 25, at: t, until: null, words: [], ...more }) as any;
  const props = { ...GRAPHICS.quote.defaults, quote: "One" } as any;
  assert.equal(timedAt("quote", props, w(20, { exact: true })).resolveAt.frame, 500);
  assert.equal(timedAt("quote", props, w(20)).resolveAt.frame, 487 + 1); // half a second before
  // Made by its words and nudged, then put at the playhead: on it exactly.
  const g = { key: "quote", type: "quote" as const, props: { ...props, fromScript: { set: "s", cue: "c", key: "quote", at: 10 }, resolveAt: { timeline: "t1", frame: 262 } } };
  const there = movedTo(g, w(20, { exact: true, put: true }));
  assert.equal(there.props.resolveAt.frame, 500);
  assert.equal(movedSince(there, w(20, { exact: true })), null);
  assert.equal(movedTo(there, w(30, { exact: true })).props.resolveAt.frame, 750);
  // Back to its words, it has its lead again.
  assert.equal(movedTo(there, w(30)).props.resolveAt.frame, 737 + 1);
});

test("one that was only probably there is where the editor has it, once timed or exported", () => {
  const guess = when("Next,");
  const mark = (at: number | null, frame: number) => ({ key: "k", type: "fullSlide" as const, props: { resolveAt: { timeline: "t1", frame }, fromScript: { set: "s", cue: "slide:2", key: "k", at } } });
  const asPlaced = mark(guess, Math.round((guess - 0.5) * 25));
  assert.equal(checkedAt(asPlaced, guess, "t1", 25), null, "only opened");
  assert.ok(Math.abs(checkedAt({ ...asPlaced, sent: { id: "e", sig: "x" } }, guess, "t1", 25)! - guess) < 0.05, "exported");
  const timed = mark(null, 1000);
  assert.equal(checkedAt(timed, guess, "t1", 25), 40.5);
  assert.equal(checkedAt(timed, null, "t1", 25), 40.5, "one that had no place");
  assert.equal(checkedAt(mark(guess, 1000), guess, "t1", 25), 40.5, "timed before this");
  assert.equal(checkedAt(timed, guess, "t2", 25), null, "another timeline");
  assert.equal(checkedAt({ ...asPlaced, sent: { id: "e", sig: "x" } }, guess + 9, "t1", 25), null, "its words have moved since");
  // It keeps its frame, isn't said to have moved, and follows the cut from there.
  const now = { timeline: "t1", fps: 25, at: 40.5, until: null, words };
  const g = settled(mark(guess, 1000), { ...now, checked: true });
  assert.equal(g.props.resolveAt.frame, 1000);
  assert.equal(movedSince(g, now), null);
  const put = putAt(40.5, "t1", words);
  assert.deepEqual(placesOf(videosOf(freshSetWith(["Engine", "Moorings"]))[0].cues, null, words, "t1", { "slide:2": put }).get("slide:2"), { at: 40.5, how: "hand" });
});
const freshSetWith = (titles: string[]) => ({ ...freshSet("d", []), bare: true, slides: titles.map((title, i) => ({ n: i + 1, title })) });
