// The on-screen text file (26 Dec 2026): what's said and when, what's asked about, and that nothing goes missing quietly.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type Drawn, gather, type OnScreen, type Reading } from "../src/mgm/onScreen";
import type { GraphicType } from "../src/mgm/registry";
import { customWords, gatherText, joined, offersFor, type Shown, span, textFile, trimmed } from "../ui/screenText";

const read = (seconds: number, words: [string, number, number, OnScreen["role"]?][], pictures: [string, number, number][] = []): Reading => ({
  seconds,
  words: words.map(([text, at, until, role]) => ({ text, at, full: at, until, ...(role ? { role } : {}) })),
  pictures: pictures.map(([src, at, until]) => ({ src, at, until })),
});
const clip = (type: GraphicType | undefined, props: Record<string, unknown> | undefined, more: Partial<Shown> = {}): Shown => ({ file: "/v/a_v01.mov", name: "A", from: 60, to: 70, skip: 0, type, props, ...more });
const make = (list: Shown[], r: Reading | Error, brand: unknown = null) => gatherText(list, async () => { if (r instanceof Error) throw r; return r; }, brand as never);

describe("clips on the timeline", () => {
  test("cut in two with nothing taken out is one; with some taken out, or used again, it isn't", () => {
    const c = (from: number, to: number, skip: number) => clip("quote", {}, { from, to, skip });
    assert.deepEqual(joined([c(4, 10, 4), c(0, 4, 0)], 25).map((s) => [s.from, s.to, s.skip]), [[0, 10, 0]]);
    assert.equal(joined([c(0, 4, 0), c(4, 8, 6)], 25).length, 2);
    assert.equal(joined([c(0, 4, 0), c(20, 24, 0)], 25).length, 2);
  });
  test("trimmed, only what's left of it, at its new times", () => {
    const r = trimmed(read(10, [["Gone", 0, 3], ["Title", 0, 10], ["Late", 6, 10], ["Too late", 8.5, 10]], [["/p", 2, 5]]), 3, 5);
    assert.deepEqual(r.words.map((w) => [w.text, w.at, w.until]), [["Title", 0, 5], ["Late", 3, 5]]);
    assert.deepEqual(r.pictures, [{ src: "/p", at: 0, until: 2 }]);
  });
});

describe("what's said", () => {
  test("in video time; quotes in turn each have their own", async () => {
    const t = await make([clip("quote", {})], read(10, [["Heading", 0, 10], ["First", 0, 5], ["Second", 5, 10]]));
    assert.deepEqual(t.blocks.map((b) => [b.from, b.to, b.lines]), [[60, 65, ["Heading", "First"]], [65, 70, ["Second"]]]);
  });
  test("a bullet drawn on its own isn't a line, and one with words has a dash", async () => {
    const t = await make([clip("sidePanel", {})], read(10, [["Three things to remember", 0, 10], ["•", 1, 10], ["Opening up reality", 1, 10], ["• •Something else again", 2, 10]]));
    assert.deepEqual(t.blocks[0].lines, ["Three things to remember", "Opening up reality", "- Something else again"]);
  });
  test("a few words at a time is one line", async () => {
    const t = await make([clip("framed", { text: "x", wordsAtOnce: 3, style: "words" })], read(6, [["one two three", 0, 2], ["four five", 2, 4], ["six", 4, 6]]));
    assert.deepEqual(t.blocks.map((b) => [b.from, b.to, b.lines]), [[60, 66, ["one two three four five six"]]]);
  });
  test("a chart's figures are with their labels, but only when all of them match", async () => {
    const words: [string, number, number, OnScreen["role"]?][] = [["By month", 0, 9], ["0", 0, 9, "figure"], ["20", 0, 9, "figure"], ["Jan", 0, 9], ["Feb", 0, 9], ["20", 1, 9, "figure"], ["7.5", 1, 9, "figure"]];
    const lines = async (dataText: string) => (await make([clip("chart", { title: "By month", charts: [{ chartType: "bar", dataText }] })], read(10, words))).blocks[0].lines;
    assert.deepEqual(await lines("Jan, 20\nFeb, 7.48"), ["By month", "Jan: 20", "Feb: 7.5", "Other figures: 0, 20"]);
    assert.deepEqual(await lines("Jan, 20\nFeb, 99"), ["By month", "Jan", "Feb", "Figures: 0, 20, 20, 7.5"]);
  });
  test("a table's rows are kept together", async () => {
    const t = await make([clip("table", { dataText: "Year | Won\n2024 | Yes\n2025 | Yes" })], read(10, [["Year", 0, 9], ["Won", 0, 9], ["2024", 0, 9], ["Yes", 0, 9], ["2025", 0, 9], ["Yes", 0, 9]]));
    assert.deepEqual(t.blocks[0].lines, ["Year | Won", "2024 | Yes", "2025 | Yes"]);
  });
  test("a dash in a table is kept, so what's beside it stays in its column", async () => {
    const t = await make([clip("table", { dataText: "Item | Home | Overseas\nFees | – | £20" })], read(10, [["Item", 0, 9], ["Home", 0, 9], ["Overseas", 0, 9], ["Fees", 0, 9], ["–", 0, 9], ["£20", 0, 9]]));
    assert.deepEqual(t.blocks[0].lines, ["Item | Home | Overseas", "Fees | – | £20"]);
  });
  test("a page of words that takes another's place isn't mixed up with it", () => {
    const at = (id: number, text: string, x: number): Drawn => ({ id, block: 9, parent: 1, text, shown: 1, size: 40, x, y: 0, w: 90, h: 46 });
    const pages = [[at(1, "it is", 0), at(2, "the end", 100)], [at(3, "of", 0), at(4, "the", 100), at(5, "line", 200)]];
    assert.deepEqual(gather(pages.map((drawn, i) => ({ at: i, drawn, pictures: [] })), 2, 1).words.map((w) => w.text), ["it is the end", "of the line"]);
  });
});

describe("what can't be read", () => {
  test("a picture is asked about once however often it's shown; the brand's own aren't", async () => {
    const r = read(10, [["Caption here for it", 0, 10]], [["http://127.0.0.1:3211/uploads/p.png", 0, 10], ["/brands/bg.png", 0, 10]]);
    const t = await make([clip("pictures", {}), clip("pictures", {}, { from: 100, to: 110 })], r, { logos: { primary: { file: "/brands/bg.png" } } });
    assert.deepEqual(t.gaps.map((g) => [g.id, g.src, g.times.length]), [["picture:/uploads/p.png", "/uploads/p.png", 2]]);
    assert.ok(t.blocks.every((b) => b.gaps.length === 1));
  });
  test("carousel images are each at their own time", async () => {
    const props = { images: ["/a", "/b"], hold: 3, turn: 0.8, animation: "none", ending: "stop" };
    const t = await make([clip("carousel", props)], read(10, [], [["/a", 0, 10], ["/b", 0, 10]]));
    assert.deepEqual(t.blocks.map((b) => [Math.round(b.from * 10) / 10, b.gaps]), [[60, ["picture:/a"]], [63.8, ["picture:/b"]]]);
  });
  test("Custom, one the app doesn't know and one that fails are all asked about", async () => {
    const t = await make([clip("custom", { code: "" }), clip(undefined, undefined, { file: "/v/b.mov" }), clip("quote", {}, { file: "/v/c.mov" })], new Error("no"));
    assert.equal(t.gaps.length, 3);
    assert.equal(t.blocks.length, 3);
  });
  test("a map is, as only its labels are read", async () => {
    const t = await make([clip("fullSlide", { slides: ['map:{"shots":[]}'] })], read(10, [["France", 0, 10]]));
    assert.deepEqual([t.gaps.map((g) => g.kind), t.blocks[0].lines], [["map"], ["France"]]);
  });
  test("one with nothing in it, or longer than it should be, is mentioned", async () => {
    assert.match((await make([clip("quote", {})], read(10, []))).notes[0], /no words or pictures/);
    assert.match((await make([clip("quote", {}, { to: 80 })], read(10, [["Hi", 0, 10]]))).notes[0], /longer on the timeline/);
  });
  test("what the deck says is offered, not its file names", () => {
    const p = { slides: ["/a", "/s"], slideWords: [null, "Title\nPoint"], deckWords: { "/a": [{ from: "alt", text: "A lion" }] }, pieces: [{ src: "/a", about: "image1.png" }, { src: "/a", about: "A lion, asleep" }] };
    assert.deepEqual(offersFor("/a", p), [{ from: "Alt text", text: "A lion" }, { from: "Alt text", text: "A lion, asleep" }]);
    assert.match(offersFor("/s", { ...p, slideWords: [null, "x".repeat(600)] })[0].from, /add the rest/);
    assert.deepEqual(offersFor("/s", p), [{ from: "The slide's words", text: "Title\nPoint" }]);
  });
  test("Custom's words come from its settings, as changed", () => {
    const code = `const settings = { one: { label: "First", words: "Say \\"hi\\"" }, two: { label: "Second", words: 'old' }, size: { label: "S", size: 3 } };`;
    assert.equal(customWords({ code, codeSettings: { two: "new" } }), 'Say "hi"\nnew');
  });
});

describe("the file", () => {
  const t = { blocks: [{ from: 65.9, to: 72, lines: ["Title"], gaps: ["p"] }, { from: 3700, to: 3700.5, lines: [], gaps: ["g"] }], gaps: [{ id: "p", kind: "picture" as const, name: "", why: "", times: [], offers: [] }, { id: "g", kind: "graphic" as const, name: "", why: "", times: [], offers: [] }], notes: [] };
  test("times and words, and a gap left empty says so", () => {
    const f = textFile("Unit 4", t, {});
    assert.ok(f.startsWith("Unit 4: on-screen text\n\n"));
    assert.ok(f.endsWith("1:05 to 1:12\nTitle\n[Picture: not described]\n\n1:01:40\n[Graphic: not described]\n"));
  });
  test("filled in, or left out when there's nothing to say", () => {
    const f = textFile("Unit 4", t, { p: { text: " A lion\n\nasleep " }, g: { text: "typed, then ticked", none: true } });
    assert.ok(f.endsWith("1:05 to 1:12\nTitle\nPicture: A lion\nasleep\n"));
  });
  test("it doesn't claim to meet any rules", () => assert.doesNotMatch(textFile("x", t, {}), /accessib|WCAG|complian/i));
  test("hours only when there are any", () => assert.equal(span(59, 3661), "0:59 to 1:01:01"));
});
