// The review sheet (26 Dec 2026): which moments it shows (reviewStills.ts) and its page (lib/reviewSheet.mjs).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
// @ts-expect-error plain JavaScript, with no types of its own
import { cleanSheet, makeSheet, sheetHtml } from "../lib/reviewSheet.mjs";
import { gather, type OnScreen, type Reading } from "../src/mgm/onScreen";
import { stillsAlong, stillsOf, withStops } from "../src/mgm/reviewStills";

const read = (seconds: number, words: [string, number, number, OnScreen["role"]?][], pictures: [string, number, number][] = []): Reading => ({
  seconds,
  words: words.map(([text, at, until, role]) => ({ text, at, full: at, until, ...(role ? { role } : {}) })),
  pictures: pictures.map(([src, at, until]) => ({ src, at, until })),
});

describe("the moments it shows", () => {
  test("one, once the last bullet's in and before anything goes", () => {
    const s = stillsOf(read(10, [["Title", 0.4, 9.5], ["– One", 2, 9.5], ["– Two", 6, 9.5]]));
    assert.equal(s.length, 1);
    assert.ok(s[0].at >= 6.5 && s[0].at <= 8.8);
    assert.deepEqual(s[0].words, ["Title", "– One", "– Two"]);
  });
  test("one for each slide, away from the change between them", () => {
    const s = stillsOf(read(12, [], [["logo", 0, 12], ["a", 0, 4.2], ["b", 3.8, 8.2], ["c", 7.8, 12]]));
    assert.equal(s.length, 3);
    assert.ok(s[0].at < 3.8 && s[1].at > 4.2 && s[1].at < 7.8 && s[2].at > 8.2);
  });
  test("one for each quote in turn, each with only its own words; the heading once", () => {
    const s = stillsOf(read(10, [["Heading", 0, 10], ["First", 0, 5], ["Second", 5, 10]]));
    assert.deepEqual(s.map((x) => x.words), [["Heading", "First"], ["Second"]]);
  });
  test("one for each carousel image in the middle, though the next can be seen at the side", () => {
    const p = { images: ["a", "b", "c"], hold: 3, turn: 0.8, animation: "none", ending: "round" } as never;
    const s = stillsOf(withStops(read(15, [], [["a", 0, 15], ["b", 0, 15], ["c", 0, 15]]), p));
    assert.equal(s.length, 3);
    assert.ok(s[0].at < 3 && s[1].at > 3.8 && s[1].at < 6.8 && s[2].at > 7.6 && s[2].at < 10.6);
  });
  test("a slide that comes back isn't shown again", () => {
    assert.equal(stillsOf(read(9, [], [["a", 0, 3], ["b", 3, 6], ["a", 6, 9]])).length, 2);
  });
  test("figures that finish just before the end don't need another", () => {
    const s = stillsOf(read(8, [["2025", 5, 8], ["41", 7.4, 8, "figure"], ["52", 7.5, 8, "figure"]]));
    assert.equal(s.length, 1);
    assert.deepEqual(s[0], { at: s[0].at, words: ["2025"], figures: ["41", "52"] });
    assert.ok(s[0].at >= 7.5);
  });
  test("a figure that's there twice is listed twice", () => {
    assert.deepEqual(stillsOf(read(8, [["34", 1, 8, "figure"], ["34", 1, 8, "figure"]]))[0].figures, ["34", "34"]);
  });
  test("one that's up for a moment is still shown while it's there", () => {
    const s = stillsOf(read(5, [["Blink", 1, 1.6], ["Rest", 2, 5]]));
    assert.ok(s[0].at > 1 && s[0].at < 1.6);
    assert.equal(s.length, 2);
  });
  test("with nothing to read it's near the end; Custom is a few along the way", () => {
    assert.equal(stillsOf(read(5, [])).length, 1);
    assert.equal(stillsAlong(4).length, 1);
    assert.deepEqual(stillsAlong(12).map((s) => s.at), [4, 8, 11.3]);
    assert.equal(stillsAlong(0.2)[0].at, 0);
  });
  test("a picture that goes and comes back is there twice", () => {
    const looks = [["a"], ["b"], ["a"]].map((pictures, at) => ({ at, drawn: [], pictures }));
    assert.deepEqual(gather(looks, 3, 1).pictures.map((p) => [p.src, p.at, p.until]), [["a", 0, 1], ["b", 1, 2], ["a", 2, 3]]);
  });
});

const known = (t: string) => t === "quote";
const still = { at: 3, words: ["A “word” <b>"], figures: [] };

describe("the sheet", () => {
  test("only what it knows, in the shape it expects", () => {
    const s = cleanSheet({ title: "  A\n video ", items: [{ type: "quote", props: {}, stills: [still, { at: "x" }], times: [{ from: 1, to: null }] }, { type: "nope", props: {}, stills: [still] }, { type: "quote", props: {}, stills: [] }, null] }, known);
    assert.equal(s.title, "A video");
    assert.equal(s.items.length, 1);
    assert.deepEqual([s.items[0].stills.length, s.items[0].times], [1, []]);
    assert.deepEqual(cleanSheet(undefined, known).items, []);
  });
  const item = (more = {}) => ({ type: "quote", props: {}, name: "Q", times: [{ from: 65, to: 72 }], unread: false, stills: [still], ...more });
  const html = (items: unknown[], title = "Unit 4") => sheetHtml({ title, items }, { src: (i: number, j: number) => `/s/${i}/${j}`, on: "26 December 2026" }) as string;
  test("numbered, timed, with its words as text and nothing run as code", () => {
    const h = html([item()], "<script>x</script>");
    assert.ok(h.includes("1:05 to 1:12") && h.includes("<b>1</b>") && h.includes("Corrections"));
    assert.ok(!h.includes("<b></p>") && !h.includes("<script>x"));
    assert.ok(h.includes("A “word” &#60;b&#62;"));
  });
  test("several stills each have a number and their own time; used twice, both times are given", () => {
    const h = html([item({ stills: [still, { ...still, at: 5 }] }), item({ times: [{ from: 1, to: 2 }, { from: 3700, to: 3701 }] })]);
    assert.ok(h.includes("<b>1.1</b><span>1:08") && h.includes("<b>1.2</b><span>1:10"));
    assert.ok(h.includes("0:01 to 0:02, 1:01:40 to 1:01:41"));
  });
  test("short labels share a line; a few short words don't", () => {
    const h = html([item({ stills: [{ at: 1, words: ["Videos by month", "Jan", "Feb", "Mar", "Apr", "A longer line of its own", "Yes", "No"], figures: ["34", "34"] }] })]);
    assert.ok(h.includes("<p>Videos by month</p><p>Jan · Feb · Mar · Apr</p>") && h.includes("<p>Yes</p><p>No</p>") && h.includes("Figures: 34, 34"));
  });
  test("without times it doesn't mention them", () => assert.ok(!html([item({ times: [] })]).includes("Times are")));
  test("one that can't be drawn is left out and named, and the rest still go", async () => {
    let closed = 0;
    let page = "";
    let gone = false;
    const worker = { prepare: async (_: string, p: { bad?: boolean }) => { if (p.bad) throw new Error("no"); return { durationInFrames: 60, fps: 30 }; }, captureFrame: async (_t: string, _p: unknown, f: number) => f, close: async () => void closed++ };
    const log = console.error;
    console.error = () => {};
    try {
      const r = await makeSheet({ title: "T", items: [item({ name: "Bad", props: { bad: true } }), item()] }, {
        renderUrl: "", propsFor: async (g: { props: unknown }) => g.props, overlay: () => false, on: "today",
        browser: { openWorker: async () => worker, toPdf: async () => "pdf" },
        serve: (pictures: number[][], h: (s: (i: number, j: number) => string) => string) => { assert.deepEqual(pictures, [[59]]); page = h((i, j) => `${i}/${j}`); return { url: "", done: () => (gone = true) }; },
      });
      assert.deepEqual(r, { pdf: "pdf", failed: ["Bad"] });
      assert.ok(page.includes("1 graphic.") && gone);
      assert.equal(closed, 2);
    } finally {
      console.error = log;
    }
  });
});
