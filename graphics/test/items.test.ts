// Moving and removing items (a slide, a picture, a stat, a chart…): everything that belongs to
// an item goes with it (CLAUDE.md's design rules; ITEMS in ui/pictureLists.ts).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ITEMS, moveItem, removeItem, withPicturesAdded } from "../ui/pictureLists";
import { renumberItems } from "../src/mgm/beats";
import { flowSteps, flowTimes } from "../src/mgm/flowchart";
import { type Deck, withPickedSlides } from "../ui/deck";

const crop = (n: number) => ({ t: n / 10, r: 0, b: 0, l: 0 });

describe("full-screen slides", () => {
  // Lists can be shorter than the slides (nothing set for the last ones).
  const props = {
    slides: ["a.png", "b.png", "c.png"],
    crops: [crop(1), null, crop(3)],
    slideTimes: [4, 6],
    captions: ["A", "B", "C"],
    slideWords: ["Words A", null, "Words C"],
    callouts: [
      { id: "x", slide: 0 },
      { id: "y", slide: 1 },
      { id: "z", slide: 2 },
    ],
  };

  test("moving one swaps everything of its own, and its callouts follow it", () => {
    const next = moveItem(props, ITEMS.slides, 0, 1);
    assert.deepEqual(next.slides, ["b.png", "a.png", "c.png"]);
    assert.deepEqual(next.crops, [null, crop(1), crop(3)]);
    assert.deepEqual(next.slideTimes, [6, 4, null]);
    assert.deepEqual(next.captions, ["B", "A", "C"]);
    assert.deepEqual(next.slideWords, [null, "Words A", "Words C"]);
    assert.deepEqual(next.callouts.map((c: { id: string; slide: number }) => [c.id, c.slide]), [["x", 1], ["y", 0], ["z", 2]]);
  });

  test("removing one takes what's its own and its callouts; later ones move up", () => {
    const next = removeItem(props, ITEMS.slides, 1);
    assert.deepEqual(next.slides, ["a.png", "c.png"]);
    assert.deepEqual(next.crops, [crop(1), crop(3)]);
    assert.deepEqual(next.slideTimes, [4, null]);
    assert.deepEqual(next.captions, ["A", "C"]);
    assert.deepEqual(next.callouts.map((c: { id: string; slide: number }) => [c.id, c.slide]), [["x", 0], ["z", 1]]);
  });

  test("lists a graphic doesn't have stay out", () => {
    const next = moveItem(props, ITEMS.slides, 1, 1);
    for (const k of ["slideZooms", "slideFocus", "slideMoves", "looks"]) assert.equal(k in next, false, k);
  });

  test("moving one back again puts everything back", () => {
    const there = { ...props, ...moveItem(props, ITEMS.slides, 1, 1) };
    const back = { ...there, ...moveItem(there, ITEMS.slides, 2, -1) };
    assert.deepEqual(back.slides, props.slides);
    assert.deepEqual(back.crops, props.crops);
    assert.deepEqual(back.callouts, props.callouts);
  });
});

describe("Pictures: times on the timeline go with the picture", () => {
  const props = {
    pictures: ["a.png", "b.png", "c.png"],
    captions: ["A", "B", "C"],
    itemTimes: { "pic:0": { at: 1 }, "pic:2": { at: 3, until: 5 }, title: { at: 0.5 } },
  };

  test("moving", () => {
    const next = moveItem(props, ITEMS.pictures, 1, 1);
    assert.deepEqual(next.pictures, ["a.png", "c.png", "b.png"]);
    assert.deepEqual(next.itemTimes, { "pic:0": { at: 1 }, "pic:1": { at: 3, until: 5 }, title: { at: 0.5 } });
  });

  test("removing", () => {
    const next = removeItem(props, ITEMS.pictures, 0);
    assert.deepEqual(next.pictures, ["b.png", "c.png"]);
    assert.deepEqual(next.captions, ["B", "C"]);
    assert.deepEqual(next.itemTimes, { "pic:1": { at: 3, until: 5 }, title: { at: 0.5 } });
  });
});

describe("the side panel's images", () => {
  const props = {
    panelImages: ["a.png", "b.png", "c.png"],
    panelCaptions: ["A", null, "C"],
    itemTimes: { "image:0": { at: 2, follows: true }, "image:1": { at: 4, follows: true }, "image:2": { at: 6, follows: true } },
  };

  test("their times stay in place when images move: they're moments in the video", () => {
    const next = moveItem(props, ITEMS.panelImages, 0, 2);
    assert.deepEqual(next.panelImages, ["c.png", "b.png", "a.png"]);
    assert.deepEqual(next.panelCaptions, ["C", null, "A"]);
    assert.equal("itemTimes" in next, false);
  });

  test("a removed image's time goes with it", () => {
    const next = removeItem(props, ITEMS.panelImages, 1);
    assert.deepEqual(next.panelImages, ["a.png", "c.png"]);
    assert.deepEqual(next.itemTimes, { "image:0": { at: 2, follows: true }, "image:1": { at: 6, follows: true } });
  });
});

describe("the carousel", () => {
  const props = { images: ["a", "b"], imageTimes: [3], crops: [crop(1), crop(2)], callouts: [{ id: "x", slide: 1 }] };

  test("moving keeps each image's time, crop and callouts", () => {
    const next = moveItem(props, ITEMS.carouselImages, 0, 1);
    assert.deepEqual(next.images, ["b", "a"]);
    assert.deepEqual(next.imageTimes, [null, 3]);
    assert.deepEqual(next.crops, [crop(2), crop(1)]);
    assert.equal(next.callouts[0].slide, 0);
  });

  test("removing the image with callouts takes them too", () => {
    assert.deepEqual(removeItem(props, ITEMS.carouselImages, 1).callouts, []);
  });
});

describe("stats, charts, eras and flowchart steps", () => {
  test("removing the first stat takes its colour, its time and its row", () => {
    const props = { stats: [{ value: 1 }, { value: 2 }], itemColours: ["red", "blue"], itemTimes: { "stat:0": { at: 1, follows: true }, "stat:1": { at: 2, follows: true, until: 4 } } };
    const next = removeItem(props, ITEMS.stats, 0);
    assert.deepEqual(next.stats, [{ value: 2 }]);
    assert.deepEqual(next.itemColours, ["blue"]);
    assert.deepEqual(next.itemTimes, { "stat:0": { at: 2, follows: true, until: 4 } });
  });

  test("the first chart's marker times are cleared when the first chart changes, and only then", () => {
    const marks = { "chart:0:bar:0": { at: 1, follows: true }, "chart:0:bar:1": { at: 2, follows: true }, "chart:0:title": { at: 0.5 } };
    const props = { charts: [{ title: "A" }, { title: "B" }, { title: "C" }], itemTimes: marks };
    // Dragged times (the title's) go with their chart; marker times go.
    assert.deepEqual(moveItem(props, ITEMS.charts, 0, 1).itemTimes, { "chart:1:title": { at: 0.5 } });
    assert.deepEqual(moveItem(props, ITEMS.charts, 1, -1).itemTimes, { "chart:1:title": { at: 0.5 } });
    assert.deepEqual(moveItem(props, ITEMS.charts, 1, 1).itemTimes, marks);
    assert.equal(removeItem(props, ITEMS.charts, 0).itemTimes, null);
    assert.deepEqual(removeItem(props, ITEMS.charts, 2).itemTimes, marks);
  });

  test("a chart's times, its own keys too, follow it", () => {
    const props = { charts: [{}, {}], itemTimes: { "chart:0": { at: 1 }, "chart:1:title": { at: 2 } } };
    assert.deepEqual(moveItem(props, ITEMS.charts, 0, 1).itemTimes, { "chart:1": { at: 1 }, "chart:0:title": { at: 2 } });
  });

  test("eras keep their colours", () => {
    const next = moveItem({ eras: [{ label: "A" }, { label: "B" }], itemColours: ["red"] }, ITEMS.eras, 0, 1);
    assert.deepEqual(next.itemColours, [null, "red"]);
  });

  test("flowchart steps keep their times; other prefixes aren't touched", () => {
    const props = { steps: [{ text: "1" }, { text: "2" }], itemTimes: { "fc:step:0": { at: 1 }, "fc:title": { at: 0 }, "step:0": { at: 9 } } };
    assert.deepEqual(removeItem(props, ITEMS.steps, 0).itemTimes, { "fc:title": { at: 0 }, "step:0": { at: 9 } });
  });

  test("an empty step in the middle of a flowchart isn't shown, and gets no time", () => {
    const p = { steps: [{ text: "One" }, { text: "  " }, { text: "Three", wait: 2 }], stagger: 1 };
    assert.deepEqual(flowSteps(p).map((s) => s.text), ["One", "Three"]);
    const at = flowTimes(p);
    assert.equal(at.length, 2);
    assert.equal(at[1] - at[0], 2);
  });
});

test("renumberItems leaves a list's other keys alone, and drops a removed item's", () => {
  const times = { "pic:0": { at: 1 }, "pic:10": { at: 2 }, "pic:1:caption": { at: 3 }, picture: { at: 4 } };
  assert.deepEqual(renumberItems(times, "pic", (n) => (n === 0 ? null : n - 1)), { "pic:9": { at: 2 }, "pic:0:caption": { at: 3 }, picture: { at: 4 } });
  assert.equal(renumberItems(null, "pic", (n) => n), null);
});

test("pictures added from a slide line up their crops and captions with the ones there", () => {
  const props = { pictures: ["a.png", "b.png"], crops: [crop(1)] };
  const next = withPicturesAdded(props, { list: "pictures", crops: "crops", captions: "captions", empty: ["looks"] }, [{ url: "c.png", crop: crop(3), alt: "A cat" }], true);
  assert.deepEqual(next.pictures, ["a.png", "b.png", "c.png"]);
  assert.deepEqual(next.crops, [crop(1), null, crop(3)]);
  assert.deepEqual(next.captions, [null, null, "A cat"]);
  assert.deepEqual(next.looks, [null, null, null]);
});

describe("extras pinned to slides (15 Nov)", () => {
  const props = { slides: ["a", "b", "c"], extras: [{ id: "x", kind: "box", slide: 0 }, { id: "y", kind: "box", slide: 2 }, { id: "f", kind: "box" }] } as Record<string, any>;
  test("they move with their slide; frame ones stay", () => {
    const next = moveItem(props, ITEMS.slides, 0, 1);
    assert.deepEqual(next.extras.map((e: any) => e.slide), [1, 2, undefined]);
  });
  test("they go with their slide; later ones move up", () => {
    const next = removeItem(props, ITEMS.slides, 0);
    assert.deepEqual(next.extras.map((e: any) => [e.id, e.slide]), [["y", 1], ["f", undefined]]);
  });
});


// Slides picked from a .pptx keep their words, for timing them to what's said (23 Nov 2026).
describe("slides picked from a deck", () => {
  const deck = {
    slides: [1, 2, 3].map((n) => ({ n, url: `s${n}.png` })),
    picked: [3, 1],
    builds: { 3: { kind: "steps", steps: ["s3a.png", "s3b.png"] } },
    as: "steps",
    fallback: "steps",
    text: null,
    textAs: "none",
    zoomed: [],
    words: { 1: "Introduction", 3: "Data protection" },
  } as unknown as Deck;

  test("keep their words by position, a build's on its first step", () => {
    const next = withPickedSlides({ slides: ["old.png"] }, deck);
    assert.deepEqual(next.slides, ["old.png", "s1.png", "s3a.png", "s3b.png"]);
    assert.deepEqual(next.slideWords, [null, "Introduction", "Data protection"]);
  });

  test("without words, nothing is added", () => {
    assert.equal(withPickedSlides({}, { ...deck, words: undefined }).slideWords, undefined);
  });
});
