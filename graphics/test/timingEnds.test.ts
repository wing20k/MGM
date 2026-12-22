// The last marker is where the graphic ends (22 Dec 2026), and rebuilt slides are timed from their words.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { GRAPHICS } from "../src/mgm/registry";
import { markerTargets, saidTimes } from "../ui/ResolveMarkers";
import { matchSaid } from "../ui/transcriptMatch";

const mark = (at: number) => ({ at, frame: Math.round(at * 30), colour: "Blue", name: "" });
const sum = (a: number[]) => Math.round(a.reduce((x, y) => x + y, 0) * 100) / 100;

describe("the last marker is where it ends", () => {
  test("a side panel", () => {
    const p = { ...GRAPHICS.sidePanel.defaults, bullets: ["One", "Two"], animation: "inOut" };
    assert.equal(markerTargets("sidePanel", p)!.plan([[mark(1), mark(3)]], mark(12.5)).patch.durationInSeconds, 12.5);
  });
  test("slides: their times add up to it", () => {
    const p = { ...GRAPHICS.fullSlide.defaults, slides: ["a.png", "b.png"], slideSeconds: 8 };
    assert.equal(sum(markerTargets("fullSlide", p)!.plan([[mark(5)], []], mark(14)).patch.slideTimes), 14);
  });
  test("a slide rebuilder", () => {
    const p = { ...GRAPHICS.rebuilt.defaults, pieces: [{ id: "a", name: "a", kind: "text", text: "Hello", x: 0, y: 0, w: 1, h: 0.1 }], steps: [{ id: "s", piece: "a", move: "fade-in", at: 1 }] };
    assert.equal(markerTargets("rebuilt", p)!.plan([[mark(2)]], mark(9)).patch.durationInSeconds, 9);
  });
});

const say = (text: string) => text.split(" ").map((t, i) => ({ at: i * 0.5, text: t }));

describe("a bullet written as a term and what it means", () => {
  const words = say("There are ways of knowing and being that matter to us. First is the mystical which people find hard. Then the prophetic voice speaks up against power");
  const at = (w: string) => words.find((x) => x.text.startsWith(w))!.at;
  test("is found where its term is said, not where its meaning's words are", () => {
    const m = matchSaid(["The mystical – or ways of knowing and being", "The prophetic - a voice against power"], words);
    assert.equal(m[0]!.at, at("mystical"));
    assert.equal(m[1]!.at, at("prophetic"));
  });
  test("falls back to all its words when the term isn't said", () => {
    assert.ok(matchSaid(["Contemplation – ways of knowing and being"], words)[0]);
  });
  test("a hyphen inside a word isn't a term", () => {
    // "self" alone, long before the rest, isn't it: a term would have matched there.
    const later = say("your self is one thing but a great many other things come up along the way in this talk before knowledge and mystical power");
    assert.equal(matchSaid(["Self-knowledge and mystical power"], later)[0]!.at, later.find((w) => w.text === "knowledge")!.at);
  });
});

test("a rebuilt slide's steps are found by their words, with a bullet's own mark sharing its marker", () => {
  const text = (id: string, t: string) => ({ id, name: `slide-1-${id}`, kind: "text", text: t, x: 0, y: 0, w: 0.5, h: 0.1 });
  const p = {
    ...GRAPHICS.rebuilt.defaults,
    pieces: [text("b1", "Opening up reality"), text("m1", "•"), text("b2", "Transforming the present"), text("m2", "•")],
    steps: [["b1", 1], ["m1", 1], ["b2", 2], ["m2", 2]].map(([piece, at]) => ({ id: `s-${piece}`, piece, move: "fade-in", at })),
  };
  const target = markerTargets("rebuilt", p)!;
  assert.deepEqual(target.plan([[]], null).rows.map((r) => r.label), ["“Opening up reality”", "“Transforming the present”"]);
  const words = say("So we begin by opening up reality to others and then by transforming the present day");
  const { times, shift } = saidTimes("rebuilt", p, target, words);
  assert.deepEqual(times.map((t) => t.at + shift), [2, 6]);
});
