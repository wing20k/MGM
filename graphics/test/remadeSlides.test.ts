// A full-screen slide remade from its words (25 Nov 2026): its heading and bullets from the deck, kept with the slide,
// each bullet timed on the slide's clock.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { pictureGrid, remadeAt, remadeLines, remadePics, remadePlaces, remadeTimes } from "../src/mgm/templates";
import { fullSlideAsRebuilt } from "../src/mgm/asRebuilt";
import { besideWords, bulletsText, deckOfSlide, fromBulletsText, indentLines, remadeFromWords, slidePicturesFor, startingPictures } from "../ui/remade";
import { ITEMS, moveItem, removeItem } from "../ui/pictureLists";
import { editBeat } from "../ui/Beats";
import { markerTargets } from "../ui/ResolveMarkers";
import type { Extra } from "../src/mgm/extras";

const reveal = (id: string, y: number, at: number, slide = 0) => ({ id, kind: "reveal", slide, x: 0, y, w: 0.9, h: 0.2, at, cover: "#fff" }) as unknown as Extra;
const WORDS = "Generative AI is not a database\nA model doesn't look answers up.\nIt adjusts its parameters.\nIt predicts what comes next.";

describe("remaking a slide from its words", () => {
  test("the first line is the heading, the rest bullets", () => {
    const st = remadeFromWords(WORDS, [], 0);
    assert.equal(st.on, true);
    assert.equal(st.heading, "Generative AI is not a database");
    assert.deepEqual(st.bullets, ["A model doesn't look answers up.", "It adjusts its parameters.", "It predicts what comes next."]);
    assert.equal(st.at, undefined);
  });
  test("its picture's reveals give the bullets their times, top to bottom", () => {
    const three = [reveal("c", 0.7, 4), reveal("a", 0.2, 1), reveal("b", 0.45, 2.5), reveal("x", 0.2, 9, 1)];
    assert.deepEqual(remadeFromWords(WORDS, three, 0).at, [1, 2.5, 4]);
    // One for the heading too: the heading's is left out.
    assert.deepEqual(remadeFromWords(WORDS, [reveal("h", 0.05, 0.3), ...three], 0).at, [1, 2.5, 4]);
    // Counts that don't fit: they follow on.
    assert.equal(remadeFromWords(WORDS, [reveal("a", 0.2, 1)], 0).at, undefined);
  });
  test("bullets without a time follow on at the gap; empty lines don't count", () => {
    assert.deepEqual(remadeTimes({ bullets: ["a", "", "b", "c"] }), [0.5, 1.1, 1.7]);
    assert.deepEqual(remadeTimes({ bullets: ["a", "b", "c"], at: [1, null, 4] }), [1, 1.6, 4]);
  });
  test("only while it's on", () => {
    const p = { slideText: [{ on: false, heading: "x", bullets: ["y"] }, { on: true, bullets: ["z"] }] };
    assert.equal(remadeAt(p, 0), null);
    assert.deepEqual(remadeAt(p, 1)?.bullets, ["z"]);
  });
});

describe("its words go with the slide", () => {
  const props = { slides: ["a.png", "b.png", "c.png"], slideText: [null, { on: true, heading: "B", bullets: ["b1"] }, null], slideWords: ["A", "B\nb1", "C"] };
  test("moved", () => {
    const next = moveItem(props, ITEMS.slides, 1, 1);
    assert.deepEqual(next.slides, ["a.png", "c.png", "b.png"]);
    assert.equal(next.slideText[2].heading, "B");
    assert.equal(next.slideText[1], null);
  });
  test("removed", () => {
    const next = removeItem(props, ITEMS.slides, 0);
    assert.equal(next.slideText[0].heading, "B");
    assert.equal(next.slideText.length, 2);
  });
});

describe("a remade slide's bullet on the timeline", () => {
  const props = { slides: ["a.png", "b.png"], slideSeconds: 8, slideText: [null, { on: true, heading: "B", bullets: ["one", "two", "three"] }] };
  const beat = (k: number, at: number) => ({ at, label: "", kind: "item" as const, id: `stext:1:${k}` });
  test("dragged, it moves on the slide's clock; those after it follow on", () => {
    const next = editBeat(props, beat(1, 9.1), "move", 1, [], 16)!;
    assert.deepEqual(next.slideText[1].at, [0.5, 2.1, null]);
    assert.deepEqual(remadeTimes(next.slideText[1]), [0.5, 2.1, 2.7]);
    assert.equal(next.slideText[0], null);
  });
  test("never before the one ahead of it", () => {
    const next = editBeat(props, beat(2, 9.7), "start", -5, [], 16)!;
    assert.deepEqual(remadeTimes(next.slideText[1]), [0.5, 1.1, 1.1]);
  });
});

describe("a remade slide's bullets from Resolve markers", () => {
  const props = {
    slides: ["a.png", "b.png"],
    slideSeconds: 8,
    slideWords: ["A", WORDS],
    slideText: [null, { on: true, heading: "Generative AI is not a database", bullets: ["Looks nothing up", "Adjusts its parameters"] }],
    // The picture's reveals on the remade slide aren't drawn, so they get no markers.
    extras: [reveal("r1", 0.3, 1, 1), reveal("r2", 0.6, 2, 1)],
  };
  test("each bullet is a row, said by its words, in the slide's extras", () => {
    const rows = markerTargets("fullSlide", props)!.plan([[], []], null).rows.filter((r) => r.group === "Extras on slides");
    assert.deepEqual(rows.map((r) => r.said), ["Looks nothing up", "Adjusts its parameters"]);
  });
  test("a marker sets its time from the slide's start", () => {
    const m = (at: number) => ({ at, frame: 0, colour: "Said", name: "" });
    const plan = markerTargets("fullSlide", props)!.plan([[m(6)], [m(9), m(11.5)]], null);
    // The last slide stays on for its last bullet and three seconds more (5.5 + 0.45 + 3).
    assert.deepEqual(plan.patch.slideTimes, [6, 8.95]);
    assert.deepEqual(plan.patch.slideText[1].at, [3, 5.5]);
    assert.equal(plan.patch.slideText[0], null);
  });
});

describe("in the Slide Rebuilder", () => {
  test("a remade slide comes as its words, each bullet at its time", () => {
    const p = { fps: 30, durationInSeconds: 8, colour: "green", backgroundStyle: "plain", textScale: 1, assetBase: "", slides: ["b.png"], slideText: [{ on: true, heading: "Head", bullets: ["one", "two"], at: [1, 3] }] };
    const copy = fullSlideAsRebuilt(p as never, [null]);
    const names = copy.pieces!.map((q) => q.name);
    assert.ok(names.includes("slide-1-heading") && names.includes("slide-1-bullet-2") && names.includes("slide-1-marker-1"));
    assert.ok(!names.includes("slide-1"));
    const two = copy.pieces!.find((q) => q.name === "slide-1-bullet-2")!;
    assert.deepEqual(
      copy.steps!.filter((s) => s.piece === two.id).map((s) => [s.move, s.at]),
      [["fade-in", 3]],
    );
  });
});

describe("a picture beside a remade slide's words", () => {
  test("found from the slide's picture's name: its deck and slide number", () => {
    assert.deepEqual(deckOfSlide("/uploads/deck-3e0dcbfa2622-8.png"), { deck: "3e0dcbfa2622.pptx", n: 8 });
    assert.equal(deckOfSlide("/uploads/deck-3e0dcbfa2622-step-3.png"), null);
    assert.equal(deckOfSlide("/uploads/photo.jpg"), null);
  });
  test("the slide's biggest picture that isn't decoration, on the side it was on", () => {
    const pic = (url: string, x: number, w: number, decoration = false) => ({ url, crop: null, alt: "", decoration, place: { x, y: 0.1, w, h: 0.5 } });
    const list = slidePicturesFor([pic("logo", 0.9, 0.05, true), pic("small", 0.1, 0.1), pic("big", 0.55, 0.4)]);
    assert.deepEqual(list.map((p) => p.url), ["big", "small"]);
    assert.equal(besideWords(list[0]).src, "big");
  });
  test("the words take what the picture leaves; on the left, they move over", () => {
    const st = { on: true, heading: "H", bullets: ["one"] };
    const alone = remadePlaces(st, 1920, 1080, 1);
    const right = remadePlaces({ ...st, picture: { src: "p.jpg", side: "right" as const } }, 1920, 1080, 1, [{ w: 1000, h: 1000 }]);
    const left = remadePlaces({ ...st, picture: { src: "p.jpg", side: "left" as const } }, 1920, 1080, 1, [{ w: 1000, h: 1000 }]);
    assert.ok(right.textW < alone.textW * 0.6);
    assert.equal(right.x, alone.x);
    assert.ok(right.pictures[0].x > right.x + right.textW);
    assert.ok(left.x > left.pictures[0].x + left.pictures[0].w);
    // Square, it fits the column's width and sits in the middle of the area's height.
    assert.ok(Math.abs(right.pictures[0].w - right.pictures[0].h) < 0.01);
    assert.ok(Math.abs(right.pictures[0].y + right.pictures[0].h / 2 - (right.area.y + right.area.h / 2)) < 0.01);
  });
  test("in the Slide Rebuilder it's a piece, with the slide's words", () => {
    const p = { fps: 30, durationInSeconds: 8, colour: "green", backgroundStyle: "plain", textScale: 1, assetBase: "", slides: ["b.png"], slideText: [{ on: true, heading: "Head", bullets: ["one"], picture: { src: "p.jpg", side: "right" } }] };
    const copy = fullSlideAsRebuilt(p as never, [null, { w: 800, h: 600 }]);
    const piece = copy.pieces!.find((q) => q.name === "slide-1-picture")!;
    assert.equal(piece.src, "p.jpg");
    assert.ok(Math.abs((piece.w * 1920) / (piece.h * 1080) - 4 / 3) < 0.01);
  });
});

describe("several pictures beside a remade slide's words (26 Nov 2026)", () => {
  const pic = (url: string, x: number, y: number, w: number, h: number) => ({ url, crop: null, alt: "", decoration: false, place: { x, y, w, h } });
  test("the slide's biggest three, as they're read on it, on the side most of them were", () => {
    const list = slidePicturesFor([pic("tiny", 0.1, 0.1, 0.05, 0.05), pic("low", 0.6, 0.6, 0.3, 0.3), pic("top", 0.6, 0.1, 0.3, 0.3), pic("left", 0.05, 0.4, 0.2, 0.2)]);
    const s = startingPictures(list);
    assert.deepEqual(s.pictures.map((p) => p.src), ["top", "left", "low"]);
    assert.equal(s.side, "right");
  });
  test("3.12's one picture is read as the list, on its side", () => {
    const st = { on: true, bullets: ["a"], picture: { src: "p.jpg", side: "left" as const } };
    assert.deepEqual(remadePics(st).map((p) => p.src), ["p.jpg"]);
    assert.equal(remadePlaces(st, 1920, 1080, 1).pictures.length, 1);
    assert.deepEqual(remadePics({ ...st, pictures: [] }), []);
  });
  test("fitted together: two wide ones stack, two tall ones sit side by side, none overlapping or outside", () => {
    const wide = pictureGrid([{ w: 16, h: 9 }, { w: 16, h: 9 }], 600, 800, 20);
    assert.ok(wide[1].y > wide[0].y + wide[0].h - 0.01 && Math.abs(wide[0].x - wide[1].x) < 0.01);
    const tall = pictureGrid([{ w: 9, h: 16 }, { w: 9, h: 16 }], 600, 800, 20);
    assert.ok(tall[1].x > tall[0].x + tall[0].w - 0.01 && Math.abs(tall[0].y - tall[1].y) < 0.01);
    for (const boxes of [wide, tall, pictureGrid([{ w: 4, h: 3 }, { w: 1, h: 1 }, { w: 3, h: 4 }], 600, 800, 20)])
      for (const b of boxes) assert.ok(b.x >= -0.01 && b.y >= -0.01 && b.x + b.w <= 600.01 && b.y + b.h <= 800.01);
  });
  test("in the Slide Rebuilder, each a piece, sized from its own picture", () => {
    const p = { fps: 30, durationInSeconds: 8, colour: "green", backgroundStyle: "plain", textScale: 1, assetBase: "", slides: ["a.png", "b.png"], slideText: [{ on: true, bullets: ["x"], pictures: [{ src: "1.jpg" }] }, { on: true, heading: "H", bullets: ["one"], pictures: [{ src: "2.jpg" }, { src: "3.jpg" }], side: "left" }] };
    const copy = fullSlideAsRebuilt(p as never, [null, null, { w: 100, h: 100 }, { w: 1600, h: 900 }, { w: 900, h: 1600 }]);
    const ratio = (name: string) => {
      const q = copy.pieces!.find((x) => x.name === name)!;
      return (q.w * 1920) / (q.h * 1080);
    };
    assert.ok(Math.abs(ratio("slide-1-picture") - 1) < 0.01);
    assert.ok(Math.abs(ratio("slide-2-picture-1") - 16 / 9) < 0.01);
    assert.ok(Math.abs(ratio("slide-2-picture-2") - 9 / 16) < 0.01);
  });
});

describe("sub-bullets on a remade slide (26 Nov 2026)", () => {
  test("levels from the deck, by line; the heading's left out and the first bullet is never under another", () => {
    const st = remadeFromWords("Head\nOne\nUnder\nTwo", [], 0, [0, 0, 1, 0]);
    assert.deepEqual(st.levels, [0, 1, 0]);
    assert.equal(remadeFromWords("Head\nOne", [], 0, [0, 0]).levels, undefined);
    assert.deepEqual(remadeFromWords("Head\nOne\nTwo", [], 0, [0, 1, 1]).levels, [0, 1]);
    // Levels for other lines (the words were changed): left out.
    assert.equal(remadeFromWords("Head\nOne\nTwo", [], 0, [0, 1]).levels, undefined);
  });
  test("the box shows a tab in for each level, and reads them back (two spaces too)", () => {
    const st = { bullets: ["One", "Under", "Deeper", "Two"], levels: [0, 1, 2, 0] };
    assert.equal(bulletsText(st), "One\n\tUnder\n\t\tDeeper\nTwo");
    assert.deepEqual(fromBulletsText("One\n\tUnder\n    Deeper\nTwo"), st);
    assert.deepEqual(fromBulletsText("One\nTwo"), { bullets: ["One", "Two"], levels: undefined });
    assert.equal(fromBulletsText("a\n\t\t\tb").levels![1], 2);
  });
  test("Tab moves the lines in the selection in, Shift+Tab out, no further than two in", () => {
    const text = "One\nTwo\nThree";
    const one = indentLines(text, 5, 5, false);
    assert.equal(one.text, "One\n\tTwo\nThree");
    assert.equal(one.start, 6);
    const both = indentLines(text, 4, 10, false);
    assert.equal(both.text, "One\n\tTwo\n\tThree");
    assert.equal(indentLines("\t\tA", 2, 2, false).text, "\t\tA");
    assert.equal(indentLines(one.text, 6, 6, true).text, text);
  });
  test("each line keeps its own time; sub-bullets sit further in, smaller", () => {
    const st = { on: true, heading: "H", bullets: ["One", "Under one", "", "Two"], levels: [0, 1, 1, 0] };
    assert.deepEqual(remadeLines(st), [{ text: "One", level: 0 }, { text: "Under one", level: 1 }, { text: "Two", level: 0 }]);
    assert.equal(remadeTimes(st).length, 3);
    const p = { fps: 30, durationInSeconds: 8, colour: "green", backgroundStyle: "plain", textScale: 1, assetBase: "", slides: ["a.png"], slideText: [st] };
    const copy = fullSlideAsRebuilt(p as never, []);
    const piece = (k: number) => copy.pieces!.find((x) => x.name === `slide-1-bullet-${k}`)!;
    assert.ok(piece(2).x > piece(1).x);
    assert.ok(piece(2).textSize! < piece(1).textSize!);
    assert.equal(piece(3).x, piece(1).x);
    // Numbers count only the bullets: the one under the first has a dash, the second bullet is 2.
    const numbered = fullSlideAsRebuilt({ ...p, bulletStyle: "number" } as never, []);
    const mark = (k: number) => numbered.pieces!.find((x) => x.name === `slide-1-marker-${k}`)!.text;
    assert.deepEqual([mark(1), mark(2), mark(3)], ["1.", "–", "2."]);
  });
});
