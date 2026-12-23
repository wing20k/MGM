// A chatbot's graphic keeping up with the cut (ui/retime.ts, scriptSet.ts movedSince and movedTo).
import assert from "node:assert/strict";
import { test } from "node:test";
import { GRAPHICS } from "../src/mgm/registry";
import { momentsIn } from "../ui/retime";
import { timedAt } from "../ui/scriptGraphics";
import { keepingUp, movedSince, movedTo } from "../ui/scriptSet";

const LINES = ["A warm front brings slow steady rain today", "while a cold front brings sudden heavy storms", "and where they meet the sky clears again"];
type Word = { text: string; at: number; end: number };
/** Each line's words half a second apart, from its own start. */
const say = (starts: (number | null)[]): Word[] => LINES.flatMap((l, i) => (starts[i] === null ? [] : l.split(" ").map((text, k) => ({ text, at: starts[i]! + k * 0.5, end: starts[i]! + k * 0.5 + 0.4 }))));
const whenOf = (words: Word[]) => ({ timeline: "t", fps: 30, at: words[0].at, until: null, words, passage: { text: LINES.join(", "), end: words.at(-1)!.end } });
const MOMENTS = [{ key: "warmAt", label: "Warm front appears", at: 1 }, { key: "coldAt", label: "Cold front appears", at: 6.5 }, { key: "meetAt", label: "They meet", at: 11.5 }];
const made = (codeSettings: object | null = null) => {
  const when = whenOf(say([10, 15, 20]));
  const p = timedAt("custom", { ...GRAPHICS.custom.defaults, description: "Two fronts", codeSettings }, when);
  return { key: "custom", type: "custom" as const, props: { ...p, code: "function draw() {}", heard: { ...p.heard, moments: MOMENTS }, fromScript: { set: "s", cue: "c", key: "custom", at: when.at } } as Record<string, any> };
};

test("moments, not lengths of time", () => {
  const s = (key: string, label: string) => ({ key, label, kind: "seconds" as const, value: 2 });
  assert.deepEqual(momentsIn([s("relAt", "First term"), s("b", "Circles start merging"), s("fade", "Fade length"), s("mergeAt", "How long the merge takes"), s("x", "Pause")]).map((m) => m.key), ["relAt", "b"]);
});

test("nothing moves while the words are where they were", () => {
  const g = made();
  const when = whenOf(say([10, 15, 20]));
  assert.equal(movedSince(g, when), null);
  assert.equal(keepingUp(g, when), null);
});

test("a pause taken out from inside it: what comes after moves, and it's shorter", () => {
  const g = made();
  const when = whenOf(say([10, 14, 17]));
  assert.equal(movedSince(g, when), "moved");
  const next = movedTo(g, when);
  assert.deepEqual(next.props.codeSettings, { coldAt: 5.5, meetAt: 8.5 });
  assert.equal(next.props.resolveAt.frame, g.props.resolveAt.frame);
  assert.ok(Math.abs(g.props.durationInSeconds - 3 - next.props.durationInSeconds) < 0.11);
  // Done once, it's settled.
  assert.equal(movedSince(next, when), null);
  // And put back, so are they.
  const back = movedTo(next, whenOf(say([10, 15, 20])));
  assert.deepEqual(back.props.codeSettings, { coldAt: 6.5, meetAt: 11.5 });
});

test("the whole of it moved along the timeline: its moments stay", () => {
  const next = movedTo(made(), whenOf(say([30, 35, 40])));
  assert.equal(next.props.resolveAt.frame, 29.5 * 30);
  assert.equal(next.props.codeSettings, null);
});

test("one the editor nudged keeps how far it was from its word", () => {
  const next = movedTo(made({ coldAt: 6.2, size: 40 }), whenOf(say([10, 14, 20])));
  assert.deepEqual(next.props.codeSettings, { coldAt: 5.2, size: 40 });
});

test("moved by hand on the timeline first, the moments are still found by their words", () => {
  const g = made();
  g.props.resolveAt = { ...g.props.resolveAt, frame: g.props.resolveAt.frame + 30 };
  assert.equal(keepingUp(g, whenOf(say([10, 15, 20]))), null);
});

test("made before each word's time was kept: it goes by the pieces, and nothing moves by itself", () => {
  const g = made();
  delete g.props.heard.words;
  delete g.props.heard.frame;
  const uneven = say([10, 15, 20]).map((w, i) => (i % 5 === 4 ? { ...w, at: w.at + 0.2 } : w));
  assert.equal(keepingUp(g, whenOf(uneven)), null);
  assert.deepEqual(keepingUp(g, whenOf(say([10, 14, 17])))!.props.codeSettings, { coldAt: 5.5, meetAt: 8.5 });
});

test("one whose line has gone is left, and named", () => {
  const up = keepingUp(made(), whenOf(say([10, null, 15])))!;
  assert.deepEqual(up.left, ["Cold front appears"]);
  assert.equal(up.props.codeSettings.coldAt, undefined);
  assert.equal(up.props.codeSettings.meetAt, 6.5);
});

test("before it has its code, the prompt gets what's said now", () => {
  const g = made();
  g.props.code = "";
  const next = movedTo(g, whenOf(say([10, 14, 17])));
  assert.ok(next.props.heard.words.some(([at, w]: [number, string]) => w === "while" && Math.abs(at - 4.5) < 0.01));
});
