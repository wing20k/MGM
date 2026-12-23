// A slide's words in text boxes over its cards (23 Dec 2026): they were white on a white card.
import assert from "node:assert/strict";
import { test } from "node:test";
import { contrast, wordsOverShapes } from "../lib/pptx-colours.mjs";

const at = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const card = (fill: string | null) => ({ kind: "shape", name: "box", fill, ...at(0.1, 0.2, 0.4, 0.4) });
const words = (said: string | null, box = at(0.12, 0.25, 0.35, 0.1)) => ({ kind: "text", name: "text", text: "Locks", said, ...box });
const last = (...pieces: object[]) => wordsOverShapes(pieces).at(-1) as { textColour?: string; said?: string; deckColours?: object };

test("words over a filled shape take the deck's colour", () => {
  assert.equal(last(card("#FFFFFF"), words("#A8503F")).textColour, "#A8503F");
  assert.equal(last(card("#232528"), words("#FFFFFF")).textColour, "#FFFFFF");
  assert.ok(!("said" in last(card("#FFFFFF"), words("#A8503F"))));
});

test("where the deck doesn't say, or it can't be read there, they're black or white", () => {
  assert.equal(last(card("#FFFFFF"), words(null)).textColour, "#000000");
  assert.equal(last(card("#232528"), words(null)).textColour, "#FFFFFF");
  assert.equal(last(card("#FFFFFF"), words("#FAFAFA")).textColour, "#000000");
});

test("words on the background keep the graphic's colour", () => {
  assert.equal(last(card("#FFFFFF"), words("#1A1C1E", at(0.1, 0.02, 0.8, 0.1))).textColour, undefined);
  assert.equal(last(card(null), words("#1A1C1E")).textColour, undefined);
  assert.equal(last(card("rgba(255,255,255,0.1)"), words("#1A1C1E")).textColour, undefined);
  assert.equal(last(words("#1A1C1E"), card("#FFFFFF")).textColour, undefined);
});

test("the nearest shape behind counts, and one in front doesn't", () => {
  assert.equal(last(card("#FFFFFF"), card("#111111"), words(null)).textColour, "#FFFFFF");
  const r = wordsOverShapes([card("#FFFFFF"), words(null), card("#111111")]) as { textColour?: string }[];
  assert.equal(r[1].textColour, "#000000");
});

test("words in an outlined box with no fill: as if loose; in a filled one, as they were", () => {
  const box = (fill: string | null) => ({ ...card(fill), text: "Locks", textColour: "#1A1C1E", deckColours: { fill, line: "#1A1C1E", textColour: "#1A1C1E" } });
  assert.equal(last(box(null)).textColour, undefined);
  assert.deepEqual(last(box(null)).deckColours, { fill: null, line: "#1A1C1E" });
  assert.equal(last(card("#FFFFFF"), box(null)).textColour, "#1A1C1E");
  assert.deepEqual(last(box("#EEEEEE")), box("#EEEEEE"));
});

test("contrast", () => {
  assert.equal(Math.round(contrast("#000000", "#FFFFFF")), 21);
  assert.equal(contrast("#123456", "#123456"), 1);
});
