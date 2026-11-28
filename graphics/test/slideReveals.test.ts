// A full-screen slide's text reveals are timed from what's said by the slide's own lines (23 Nov 2026).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { markerTargets, saidTimes } from "../ui/ResolveMarkers";

const reveal = (id: string, y: number, at: number) => ({ id, kind: "reveal", slide: 0, x: 0, y, w: 0.9, h: 0.2, at, cover: "#fff" });

describe("text reveals on a slide", () => {
  const props = {
    slides: ["a.png"],
    slideWords: ["Generative AI is not a database\nFirst line said\nSecond line said\nThird line said"],
    extras: [reveal("c", 0.7, 4), reveal("a", 0.2, 1), reveal("b", 0.45, 2.5)],
  };
  test("are its paragraphs top to bottom, after the title", () => {
    const rows = markerTargets("fullSlide", props)!.plan([[], []], null).rows.filter((r) => r.group === "Extras on slides");
    assert.deepEqual(rows.map((r) => r.said), ["First line said", "Second line said", "Third line said"]);
  });
  test("keep their own times when the lines don't fit them", () => {
    const rows = markerTargets("fullSlide", { ...props, slideWords: ["Just a title"] })!.plan([[], []], null).rows.filter((r) => r.group === "Extras on slides");
    assert.deepEqual(rows.map((r) => r.said), [undefined, undefined, undefined]);
  });
});

describe("a marked reveal after the last slide ends", () => {
  test("keeps the slide on for it, and three seconds more", () => {
    const props = { slides: ["a.png"], slideSeconds: 8, extras: [{ id: "a", kind: "reveal", slide: 0, x: 0, y: 0.2, w: 1, h: 0.2, at: 1, drawSeconds: 0.5 }] };
    const plan = markerTargets("fullSlide", props)!.plan([[], [{ at: 13.1, frame: 0, colour: "Said", name: "" }]], null);
    assert.deepEqual(plan.patch.slideTimes, [16.6]);
    assert.equal(plan.patch.extras[0].at, 13.1);
  });
  test("and a length from an earlier timing goes back to fit them", () => {
    const props = { slides: ["a.png"], slideSeconds: 8, slideTimes: [263.7], extras: [{ id: "a", kind: "reveal", slide: 0, x: 0, y: 0.2, w: 1, h: 0.2, at: 248, drawSeconds: 0.5 }] };
    const plan = markerTargets("fullSlide", props)!.plan([[], [{ at: 12.4, frame: 0, colour: "Said", name: "" }]], null);
    assert.deepEqual(plan.patch.slideTimes, [15.9]);
  });
});

describe("timed from what's said with the playhead well before the words", () => {
  const props = {
    slides: ["a.png"],
    slideWords: ["A title\nApples grow on trees\nBananas ripen quickly\nCherries need sunshine"],
    extras: [reveal("a", 0.2, 1), reveal("b", 0.45, 2.5), reveal("c", 0.7, 4)],
  };
  // Talk about something else for four minutes, then the slide's lines: a word a second.
  const filler = Array.from({ length: 240 }, (_, i) => ({ at: i, text: "chatter" }));
  const lines = "apples grow on trees then bananas ripen quickly and cherries need sunshine".split(" ").map((text, i) => ({ at: 240 + i, text }));
  test("the graphic starts a second before the first line, and goes on the timeline there", () => {
    const r = saidTimes("fullSlide", props, markerTargets("fullSlide", props)!, [...filler, ...lines]);
    assert.equal(r.shift, 239);
    assert.deepEqual(r.times.map((t) => t.at), [1, 6, 10]);
  });
  test("one not found before the first found comes its own time before it", () => {
    const missing = lines.slice(4); // "apples grow on trees" isn't said
    const r = saidTimes("fullSlide", props, markerTargets("fullSlide", props)!, [...filler, ...missing]);
    assert.deepEqual(r.times.map((t) => [t.at, !!t.phrase]), [[1, false], [2.5, true], [6.5, true]]);
  });
});
