// A slide's picture, a line at a time: which lines are which words (ui/slideLines.ts), and when each comes in.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { markerTargets } from "../ui/ResolveMarkers";
import { LINES, optionsFor, timedAt } from "../ui/scriptGraphics";
import { comesIn, linesFor } from "../ui/slideLines";
import { linesOnPicture } from "../ui/textItems";

const W = 1000;
const H = 600;
/** A line of `letters`, 10 px each, 20 px tall. */
const line = (row: number, letters: number, more = {}) => ({ x0: 100, x1: 100 + letters * 10, y0: row * 30, y1: row * 30 + 20, base: row * 30 + 16, ...more });
const box = (texts: string[], more = {}) => ({ x: 0.08, y: 0.15, w: 0.85, h: 0.8, paras: texts.map((text) => ({ text })), ...more });
const title = { x: 0.08, y: 0, w: 0.85, h: 0.1, title: true, paras: [{ text: "Rivers" }] };
const long = (n: number) => "abcd ".repeat(n / 5).trim().padEnd(n, "e");

describe("which lines are a paragraph's", () => {
  test("as many as its length needs", () => {
    const got = linesFor([long(30), long(110), long(25)], [line(1, 30), line(2, 60), line(3, 50), line(4, 25)]);
    assert.deepEqual(got?.map((l) => l.length), [1, 2, 1]);
  });
  test("none when they can't be", () => {
    assert.equal(linesFor([long(30), long(30)], [line(1, 30)]), null);
    assert.equal(linesFor([long(100), long(10)], [line(1, 10), line(2, 60)]), null);
  });
  test("none across a gap no paragraph has", () => assert.equal(linesFor([long(80)], [line(1, 60), line(5, 20)]), null));
});

describe("what comes in", () => {
  const says = (boxes: Parameters<typeof comesIn>[0], lines: Parameters<typeof comesIn>[1]) => comesIn(boxes, lines, W, H)?.map((p) => p.texts);
  test("each point, with the title staying", () => {
    assert.deepEqual(says([title, box([long(30), long(40)])], [line(1, 6), line(4, 30), line(6, 40)]), [[long(30)], [long(40)]]);
  });
  test("a label under the title stays, and a later one comes with what it's about", () => {
    const texts = ["Part 1", long(40), "Part 2", long(50)];
    assert.deepEqual(says([title, box(texts)], [line(1, 6), line(4, 6), line(6, 40), line(8, 6), line(10, 50)]), [[texts[1]], [texts[2], texts[3]]]);
  });
  test("with no title, the first line stays; who said it does too", () => {
    const texts = ["“Rivers never run in straight lines for long.”", "“They bend, and the bends move down the valley.”", "– Jo Field, Bends (1960), p. 12"];
    assert.deepEqual(says([box(texts)], [line(4, 45), line(6, 46), line(8, 31)]), [[texts[1]]]);
  });
  test("a short point is one of its own, but the end of the one before isn't", () => {
    assert.deepEqual(says([title, box([long(30), "FBC", "CRP"])], [line(1, 6), line(4, 30), line(6, 3), line(8, 3)]), [[long(30)], ["FBC"], ["CRP"]]);
    assert.deepEqual(says([title, box([long(30), "so;", long(40)])], [line(1, 6), line(4, 30), line(5, 3), line(7, 40)]), [[long(30), "so;"], [long(40)]]);
  });
  test("a picture's credit stays, and a point that starts like one comes in", () => {
    const texts = ["Photosynthesis makes sugars", "Sources of river water", "Photo: Jo Field, the lower valley"];
    assert.deepEqual(says([title, box(texts)], [line(1, 6), line(4, 27), line(6, 22), line(8, 33)]), [[texts[0]], [texts[1]]]);
  });
  test("nothing if any of its words can't be found", () => assert.equal(says([title, box([long(30), long(40)])], [line(1, 6), line(4, 30)]), undefined));
});

describe("on the picture", () => {
  /** White, with each line drawn as letters: 6 px of ink and 4 of space. */
  const picture = (lines: ReturnType<typeof line>[], card?: [number, number, number, number]) => {
    const data = new Uint8ClampedArray(W * H * 4).fill(255);
    const put = (x: number, y: number, v: number) => data.fill(v, (y * W + x) * 4, (y * W + x) * 4 + 3);
    if (card) for (let y = card[1]; y < card[3]; y++) for (let x = card[0]; x < card[2]; x++) put(x, y, 245);
    for (const l of lines) for (let y = l.y0; y <= l.y1; y++) for (let x = l.x0; x <= l.x1; x++) if ((x - l.x0) % 10 < 3 || (y === l.y0 + 10 && (x - l.x0) % 10 < 6)) put(x, y, 0);
    return { w: W, h: H, data };
  };
  const lines = [line(1, 20), line(5, 30), line(7, 40)];
  const boxes = [{ ...title, paras: [{ text: long(20) }] }, box([long(30), long(40)])];
  test("a cover over each line, with its words, in the colour behind it", () => {
    const got = linesOnPicture(picture(lines), boxes)!;
    assert.deepEqual(got.map((r) => [r.says, r.cover]), [[[long(30)], "#ffffff"], [[long(40)], "#ffffff"]]);
    assert.ok(got[0].y * H <= 150 && (got[0].y + got[0].h) * H >= 171 && (got[0].y + got[0].h) * H < 210);
    assert.deepEqual(linesOnPicture(picture(lines, [50, 100, 950, 580]), boxes)!.map((r) => r.cover), ["#f5f5f5", "#f5f5f5"]);
  });
});

describe("opened from a script", () => {
  const paras = ["Granite cliffs erode slowly", "Sandstone wears away quickly", "Beaches shift along the coast"];
  const deck = { charts: [], slides: [{ n: 1, boxes: [{ title: true, paras: [{ text: "Coasts", level: 0, bullet: null }] }, { title: false, paras: paras.map((text) => ({ text, level: 0, bullet: true })) }], tables: [], pictures: 0, builds: false, diagrams: 0 }] };
  const options = (d: object) => optionsFor({ id: "c", kind: "slide", slide: 1, raw: "Slide 1", line: 1, pos: 0, from: 0, inline: false } as never, d as never);
  const reveal = (says: string[], i: number) => ({ id: `r${i}`, kind: "reveal", slide: 0, x: 0.1, y: 0.2 + i * 0.2, w: 0.8, h: 0.1, at: 1 + i * 1.5, drawSeconds: 0.5, cover: "#fff", says });
  const props = { slides: ["/a.png"], slideWords: [`Coasts\n${paras.join("\n")}`], slideSeconds: 8, extras: paras.map((t, i) => reveal([t], i)) };
  const say = (text: string) => text.split(" ").map((t, i) => ({ text: t, at: 10 + i, end: 10.4 + i }));
  const so = (n: number) => Array.from({ length: n }, (_, i) => `so${i}`).join(" ");
  const when = (words: ReturnType<typeof say>, until: number | null = null) => ({ timeline: "t", fps: 30, at: 10, until, words, exact: true });

  test("is offered after the whole slide, when there's more than one line", () => {
    const keys = options(deck).map((o) => o.key);
    assert.equal(keys.indexOf(LINES), keys.indexOf("fullSlide") + 1);
    const one = { ...deck, slides: [{ ...deck.slides[0], boxes: deck.slides[0].boxes.slice(0, 1) }] };
    assert.ok(!options(one).some((o) => o.key === LINES));
  });
  test("each comes in as it's said, and it stays for the last", () => {
    const words = say(`${so(5)} granite cliffs erode slowly ${so(10)} sandstone wears away quickly ${so(10)} beaches shift along the coast ${so(9)} end. ${so(20)}`);
    const p = timedAt("fullSlide", props, when(words));
    assert.deepEqual(p.extras.map((e: { at: number }) => e.at), [4.7, 18.7, 32.7]);
    assert.ok(p.slideSeconds > 37 && p.slideSeconds < 50, String(p.slideSeconds));
    const rows = markerTargets("fullSlide", p)!.plan([[], []], null).rows.filter((r) => r.group === "Extras on slides");
    assert.deepEqual(rows.map((r) => [r.said, r.at]), paras.map((t, i) => [t, [4.7, 18.7, 32.7][i]]));
  });
  test("not said, they come one after another, before the next graphic", () => {
    assert.deepEqual(timedAt("fullSlide", props, when([])).extras.map((e: { at: number }) => e.at), [1, 2.5, 4]);
    const p = timedAt("fullSlide", props, when([], 14));
    assert.ok(p.extras.every((e: { at: number }) => e.at <= p.slideSeconds - 1));
  });
});
