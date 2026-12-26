// The graphic starts and ends on words chosen in the transcript, and typing finds a word in it (26 Dec 2026).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { GRAPHICS } from "../src/mgm/registry";
import { markerTargets, saidPlan, saidTarget, saidTimes } from "../ui/ResolveMarkers";
import { findTyped } from "../ui/transcriptMatch";

const say = (text: string) => text.split(" ").map((t, i) => ({ at: i * 0.5, end: i * 0.5 + 0.4, text: t }));
const mark = (at: number) => ({ at, frame: 0, colour: "Said", name: "" });
const words = say("So here we are today and first comes gravity then we turn to magnetism and after that a long story about Kendrick's voice");
const at = (w: string) => words.find((x) => x.text === w)!.at;

describe("typing a word", () => {
  test("finds every place, by the start of the last word typed", () => {
    assert.deepEqual(findTyped("th", words).map(([a]) => words[a].text), ["then", "that"]);
  });
  test("several words in a row, whatever the capitals or apostrophes", () => {
    const [[a, b], ...rest] = findTyped("kendricks VOI", words);
    assert.deepEqual([words[a].text, words[b].text, rest.length], ["Kendrick's", "voice", 0]);
  });
  test("nothing typed, or not said, finds nothing", () => {
    assert.deepEqual([findTyped("  ", words), findTyped("electricity", words)], [[], []]);
  });
});

describe("where it starts and ends", () => {
  const p = { ...GRAPHICS.sidePanel.defaults, heading: "", bullets: ["Gravity", "Magnetism"], durationInSeconds: 30 };
  const target = markerTargets("sidePanel", p)!;
  const lists = (t: ReturnType<typeof saidTimes>) => [t.times.map((x) => mark(x.at))];

  test("on its own, a second before the first thing", () => {
    assert.equal(saidTimes("sidePanel", p, target, words).shift, at("gravity") - 1);
  });
  test("on the word chosen, with each thing still where it's said", () => {
    const t = saidTimes("sidePanel", p, target, words, {}, at("here"));
    assert.equal(t.shift, at("here"));
    assert.deepEqual(t.times.map((x) => x.at + t.shift), [at("gravity"), at("magnetism")]);
  });
  test("a start after the first thing: that one is there from the start", () => {
    const t = saidTimes("sidePanel", p, target, words, {}, at("then"));
    assert.deepEqual(t.times.map((x) => x.at), [0, at("magnetism") - at("then")]);
  });
  test("a start long before still knows what's read out, and when", () => {
    const talk = say(`${"well ".repeat(60)}plants turn light into sugar every single day`);
    const q = { ...p, bullets: ["Plants turn light into sugar every single day"] };
    const own = saidTimes("sidePanel", q, markerTargets("sidePanel", q)!, talk);
    const early = saidTimes("sidePanel", q, markerTargets("sidePanel", q)!, talk, {}, 0);
    assert.equal(early.read.length, 1);
    assert.ok(Math.abs(early.read[0].until - (own.read[0].until + own.shift)) < 0.01);
  });
  test("an end can be sooner than its length, as well as later", () => {
    const t = saidTimes("sidePanel", p, target, words);
    assert.equal(saidPlan("sidePanel", p, target, lists(t), t.end, mark(7)).patch.durationInSeconds, 7);
    assert.equal(saidPlan("sidePanel", p, target, lists(t), t.end, mark(50)).patch.durationInSeconds, 50);
  });
  test("with nothing found, only its length changes", () => {
    assert.deepEqual(saidPlan("sidePanel", p, target, [[]], null, mark(7)).patch, { durationInSeconds: 7 });
    assert.deepEqual(saidPlan("sidePanel", p, target, [[]], null, null).patch, {});
  });
  test("slides: the last one lasts until it", () => {
    const s = { ...GRAPHICS.fullSlide.defaults, slides: ["a.png", "b.png"], slideSeconds: 8 };
    const times = saidPlan("fullSlide", s, markerTargets("fullSlide", s)!, [[], []], null, mark(14)).patch.slideTimes as number[];
    assert.equal(times.reduce((a, b) => (a ?? 8) + (b ?? 8)), 14);
  });
  test("pictures wait for their words to be chosen, even when someone says “picture”", () => {
    const s = { ...GRAPHICS.pictures.defaults, pictures: ["a.png", "b.png"], comeIn: "turn" };
    const target = saidTarget("pictures", markerTargets("pictures", s))!;
    const heard = say("this picture and that picture");
    assert.deepEqual(saidTimes("pictures", s, target, heard).found, [null, null]);
    assert.equal(saidTimes("pictures", s, target, heard, { 1: [4, 4] }).found[1]!.at, 2);
  });
});
