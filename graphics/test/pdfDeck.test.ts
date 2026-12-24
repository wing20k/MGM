import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DRAWN, drawnParts, pagePictures, pageWords, pdfSlides } from "../lib/pdfDeck.mjs";
import { byNumber, joinedOptions, optionsFor, timedAt, type DeckRead } from "../ui/scriptGraphics";
import { bareSlides, buildsOf, placesOf, rejoined, videosOf } from "../ui/slideSet";
import { freshSet } from "../ui/scriptSet";

type Line = { text: string; x: number; y: number; w: number; h: number; size: number };
const line = (text: string, x: number, y: number, size = 0.043, w = text.length * size * 0.28): Line => ({ text, x, y, w, h: size, size });
const bullet = (text: string, x: number, y: number, size = 0.043): Line => ({ ...line(`▷ ${text}`, x, y - 0.02, size), h: size + 0.02 });
const title = (text: string) => line(text, 0.02, 0.037, 0.056);
const words = (lines: Line[]) => pageWords(lines) as { boxes: { title: boolean; paras: { text: string; level: number; bullet: boolean | null }[] }[]; labels: string[]; marks: number; maths: boolean };
const said = (lines: Line[]) => words(lines).boxes.map((b) => b.paras.map((p) => p.text));

describe("a PDF page's words", () => {
  it("title, bullets joined where they wrap, and the page number left out", () => {
    const page = [title("Rivers"), bullet("water moves from the hills to the sea and", 0.06, 0.15), line("carries sand", 0.09, 0.2), bullet("floods", 0.06, 0.27), line("7", 0.97, 0.95, 0.02)];
    assert.deepEqual(said(page), [["Rivers"], ["water moves from the hills to the sea and carries sand", "floods"]]);
    assert.equal(words(page).boxes[0].title, true);
  });
  it("ligatures and maths letters are plain ones", () => {
    assert.deepEqual(said([title("E\ufb00icient \u{1D465}")]), [["Efficient x"]]);
  });
  it("bullets under bullets are a level down", () => {
    const [, body] = words([title("Clouds"), bullet("high ones", 0.06, 0.15), bullet("thin and icy", 0.11, 0.22, 0.039), bullet("low ones", 0.06, 0.29)]).boxes;
    assert.deepEqual(body.paras.map((p) => p.level), [0, 1, 0]);
  });
  it("a chart's small labels are kept apart, and a source left out", () => {
    const w = words([title("Rainfall"), bullet("wetter in the west", 0.06, 0.15), line("Millimetres", 0.5, 0.5, 0.018), line("100", 0.5, 0.4, 0.018), line("A Person, A long title about the weather, 2020", 0.06, 0.9, 0.023)]);
    assert.deepEqual(w.labels, ["Millimetres"]);
    assert.equal(w.marks, 1);
  });
  it("lines that aren't full don't run together; ones that are do", () => {
    const page = [title("Why?"), line("One short line.", 0.06, 0.2), line("Another one, which is a good deal longer than the first was and", 0.06, 0.253, 0.043, 0.8), line("goes on here.", 0.06, 0.306)];
    assert.deepEqual(said(page)[1], ["One short line.", "Another one, which is a good deal longer than the first was and goes on here."]);
  });
  it("a title over two lines is one", () => {
    assert.deepEqual(said([line("The Water Cycle:", 0.2, 0.2, 0.097), line("An Introduction", 0.2, 0.317, 0.097), line("A Speaker", 0.4, 0.5, 0.056)]), [["The Water Cycle: An Introduction"], ["A Speaker"]]);
  });
  it("a formula is noticed", () => {
    assert.equal(words([title("Energy"), line("E = mc", 0.4, 0.4)]).maths, true);
    assert.equal(words([title("Energy"), bullet("it's never lost", 0.06, 0.2)]).maths, false);
  });
  it("nothing on it: nothing to say", () => assert.deepEqual(words([]).boxes, []));
});

const picture = (paint: (x: number, y: number) => number[] | null) => {
  const [width, height] = [100, 50];
  const data = new Uint8Array(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const c = paint(x, y); if (c) data.set([...c, 255], (y * width + x) * 4); }
  return { width, height, data };
};
describe("what's on a page besides words", () => {
  const band = (_: number, y: number) => (y < 5 ? [120, 0, 0] : null);
  const photo = (x: number, y: number) => band(x, y) ?? (x > 60 && y > 20 ? [0, 90, 200] : null);
  it("a picture counts; what's on every page, and the words themselves, don't", () => {
    const pages = [1, 2, 3, 4, 5].map((n) => ({ label: String(n), lines: [{ text: "x", x: 0.1, y: 0.4, w: 0.2, h: 0.2, size: 0.1 }] }));
    const inked = (x: number, y: number) => band(x, y) ?? (x >= 10 && x < 30 && y >= 20 && y < 30 ? [0, 0, 0] : null);
    const parts = drawnParts([picture(inked), picture(band), picture(photo), picture(band), picture(band)], pages);
    assert.deepEqual(parts.map((p: number) => p > DRAWN), [false, false, true, false, false]);
  });
});

const page = (label: string, lines: Line[]) => ({ label, lines });
const deck = (pages: { label: string; lines: Line[] }[], drawn: number[] = []): DeckRead => ({ slides: pdfSlides(pages, pages.map((_, i) => (drawn.includes(i + 1) ? 0.2 : 0))) as DeckRead["slides"], charts: [] });
const talk = deck(
  [
    page("1", [title("Weather and climate")]),
    page("2", [title("Clouds"), bullet("cumulus clouds look like cotton", 0.06, 0.15), bullet("cirrus clouds are ice", 0.06, 0.22)]),
    page("3", [title("Volcanoes"), bullet("magma rises through the crust", 0.06, 0.15)]),
    page("3", [title("Volcanoes"), bullet("magma rises through the crust", 0.06, 0.15), bullet("ash settles over farmland", 0.06, 0.22)]),
    page("4", [title("Glaciers"), bullet("compacted snow turns into glacier ice", 0.06, 0.15)]),
  ],
  [3, 4],
);
const slide = (n: number) => ({ id: `slide:${n}`, kind: "slide" as const, slide: n, raw: `Slide ${n}`, line: n, pos: 0, from: 0, inline: false });

describe("a PDF as a deck", () => {
  it("pages with one number are a slide building up", () => {
    assert.deepEqual(buildsOf(talk), { "slide:4": "slide:3" });
    assert.deepEqual(bareSlides(talk).map((s) => s.title), ["Weather and climate", "Clouds", "Volcanoes", "Volcanoes", "Glaciers"]);
    const set = { ...freshSet("t.pdf", []), bare: true, slides: bareSlides(talk), joined: buildsOf(talk) };
    assert.equal(videosOf(set)[0].cues.length, 5);
    assert.equal(joinedOptions([3, 4], talk)[0].kind, "slides");
  });
  it("changing the deck drops the last one's joins, and keeps the pictures'", () => {
    assert.deepEqual(rejoined({ "slide:2": "slide:1", "file:b.png": "file:a.png" }, talk), { "file:b.png": "file:a.png", "slide:4": "slide:3" });
  });
  it("one with no page numbers of its own has no builds", () => assert.deepEqual(buildsOf(deck([page("", []), page("", [])])), {}));
  it("a script's slide 4 is the one numbered 4, and slide 3 is its last page", () => {
    const by = byNumber(talk);
    assert.deepEqual(by.slides.map((s) => [s.n, s.page!.n]), [[1, 1], [2, 2], [3, 4], [4, 5]]);
    const whole = optionsFor(slide(4), by).find((o) => o.kind === "slide");
    assert.equal(whole?.kind === "slide" && whole.page, 5);
    const both = joinedOptions([3, 4], by)[0];
    assert.deepEqual(both.kind === "slides" && both.about.map((a) => a.page), [4, 5]);
  });
  it("without builds its pages are its slides", () => {
    const plain = deck([page("i", []), page("ii", [])]);
    assert.equal(byNumber(plain), plain);
  });
  it("a few short points are a side panel; one with a picture is the page; neither is taken apart", () => {
    assert.equal(optionsFor(slide(2), talk)[0].key, "sidePanel");
    assert.equal(optionsFor(slide(3), talk)[0].kind, "slide");
    for (const n of [1, 2, 3, 4, 5]) assert.ok(optionsFor(slide(n), talk).every((o) => o.kind !== "rebuild"));
    assert.ok(optionsFor(slide(3), talk).some((o) => o.key === "rebuilt" && o.kind === "patch"));
  });
  it("a scanned page can still be shown", () => assert.deepEqual(optionsFor(slide(1), deck([page("1", [])], [1])).map((o) => o.kind), ["slide"]));
  it("each step of a build is placed by the words it adds", () => {
    const speech = "Hello everyone and welcome back to the course today. So first the cumulus clouds look like cotton in summer skies. And cirrus clouds are ice way up high. Now think about volcanoes for a while with me. The magma rises through the crust slowly over many years. After that the ash settles over farmland and makes it fertile. Finally glaciers where compacted snow turns into glacier ice over centuries.";
    const spoken = speech.split(" ").map((text, i) => ({ text, at: i * 0.5, end: i * 0.5 + 0.4 }));
    const found = placesOf([1, 2, 3, 4, 5].map(slide), talk, spoken, "t");
    const at = (w: string) => spoken.findIndex((x) => x.text === w) * 0.5;
    const near = (n: number, t: number) => assert.ok(Math.abs((found.get(`slide:${n}`)!.at ?? -99) - t) <= 6, `slide ${n} at ${found.get(`slide:${n}`)!.at}, not ${t}`);
    near(3, at("magma"));
    near(4, at("ash"));
    near(5, at("glaciers"));
  });
});

describe("a PDF page's picture", () => {
  const [W, H] = [320, 180];
  /** A white page with solid boxes on it (parts of the page), as the small picture of one. */
  const drawn = (...boxes: [number, number, number, number][]) => {
    const data = new Uint8Array(W * H * 4).fill(255);
    for (const [x, y, w, h] of boxes)
      for (let v = Math.round(y * H); v < Math.round((y + h) * H); v++) for (let u = Math.round(x * W); u < Math.round((x + w) * W); u++) data.set([20, 60, 120, 255], (v * W + u) * 4);
    return { width: W, height: H, data };
  };
  const points = [title("Tides"), bullet("the moon pulls the sea", 0.55, 0.3), bullet("twice a day", 0.55, 0.4)];
  const boxOf = (pic: ReturnType<typeof drawn>, lines: Line[]) => pagePictures([pic], [{ label: "", lines }])[0].box as { x: number; y: number; w: number; h: number } | null;
  const holds = (b: { x: number; y: number; w: number; h: number } | null, [x, y, w, h]: number[]) => !!b && b.x <= x + 0.005 && b.y <= y + 0.005 && b.x + b.w >= x + w - 0.005 && b.y + b.h >= y + h - 0.005;

  it("is found with the labels round it, and without the bullets", () => {
    const b = boxOf(drawn([0.1, 0.3, 0.3, 0.4]), [...points, line("height of water", 0.18, 0.72, 0.02)]);
    assert.ok(holds(b, [0.1, 0.3, 0.3, 0.44]), JSON.stringify(b));
    assert.ok(b!.x + b!.w < 0.5 && b!.y > 0.2);
  });
  it("two graphs are one picture", () => assert.ok(holds(boxOf(drawn([0.05, 0.6, 0.3, 0.25], [0.6, 0.6, 0.3, 0.25]), points), [0.05, 0.6, 0.85, 0.25])));
  it("a source and the line over it aren't in it", () => {
    const b = boxOf(drawn([0.1, 0.3, 0.3, 0.45], [0.06, 0.8, 0.35, 0.006]), [...points, line("A. Writer et al., Seas, 2020", 0.06, 0.82, 0.024)]);
    assert.ok(b && b.y + b.h < 0.79, JSON.stringify(b));
  });
  it("one with bullets over it isn't offered, nor a page with only words", () => {
    assert.equal(boxOf(drawn([0.5, 0.2, 0.45, 0.6]), points), null);
    assert.equal(boxOf(drawn(), points), null);
  });

  const sea = (over: Partial<{ x: number; y: number; w: number; h: number }> = {}, lines = points): DeckRead => ({ slides: pdfSlides([page("1", []), page("2", lines)], [0, 0.2], [null, { x: 0.1, y: 0.3, w: 0.3, h: 0.4, ...over }]) as DeckRead["slides"], charts: [] });
  it("goes beside the points first, on its side, cropped to it", () => {
    const o = optionsFor(slide(2), sea())[0];
    assert.ok(o.kind === "remade");
    assert.deepEqual(o.text, { on: true, heading: "Tides", bullets: ["the moon pulls the sea", "twice a day"], side: "left", page: { t: 0.3, l: 0.1, b: 0.3, r: 0.6 } });
  });
  it("a very wide one, or points with a formula, start as the page", () => {
    for (const d of [sea({ w: 0.9, h: 0.2 }), sea({}, [title("Tides"), bullet("height = pull ∗ depth", 0.55, 0.3), bullet("twice a day", 0.55, 0.4)])])
      assert.deepEqual(optionsFor(slide(2), d).slice(0, 2).map((o) => o.kind), ["slide", "remade"]);
  });
  it("a page with no title has no heading, not its bullets again", () => {
    const all = optionsFor(slide(2), sea({}, points.slice(1)));
    const o = all[0];
    assert.ok(o.kind === "remade");
    assert.deepEqual([o.text.heading, o.text.bullets], ["", ["the moon pulls the sea", "twice a day"]]);
    const panel = all.find((x) => x.key === "sidePanel");
    assert.equal(panel?.kind === "patch" && panel.patch.bullets.length, 2);
  });
  it("a slide that builds up has it from its last page", () => {
    const d: DeckRead = { slides: pdfSlides([page("1", []), page("2", points.slice(0, 2)), page("2", points)], [0, 0.2, 0.2], [null, null, { x: 0.1, y: 0.3, w: 0.3, h: 0.4 }]) as DeckRead["slides"], charts: [] };
    const o = joinedOptions([2, 3], d);
    assert.deepEqual(o.map((x) => x.kind), ["slides", "remade"]);
    assert.equal(o[1].kind === "remade" && o[1].slide, 3);
  });
  it("its points come in as they're said", () => {
    const o = optionsFor(slide(2), sea())[0];
    assert.ok(o.kind === "remade");
    const spoken = "so think about how the moon pulls the sea towards it and that happens twice a day on most coasts".split(" ").map((text, i) => ({ text, at: 10 + i * 0.5, end: 10.4 + i * 0.5 }));
    const p = timedAt("fullSlide", { slides: ["/a.png"], slideText: [o.text], slideSeconds: 8 }, { timeline: "t", fps: 25, at: 10, until: 40, words: spoken });
    const at = p.slideText[0].at as number[];
    const heard = (w: string) => spoken.find((x) => x.text === w)!.at - 9.5 - 0.3;
    assert.ok(Math.abs(at[0] - heard("moon")) < 0.6 && Math.abs(at[1] - heard("twice")) < 0.1, JSON.stringify(at));
    assert.ok(p.slideSeconds >= at[1] + 3);
    // With little room and the last not said, it still comes before the slide goes.
    const tight = timedAt("fullSlide", { slides: ["/a.png"], slideText: [{ ...o.text, bullets: [...o.text.bullets!, "purple walrus"] }], slideSeconds: 8 }, { timeline: "t", fps: 25, at: 10, until: 18, words: spoken });
    assert.ok(tight.slideText[0].at.every((t: number) => t <= tight.slideSeconds - 1 + 0.01), JSON.stringify([tight.slideText[0].at, tight.slideSeconds]));
  });
});
