// Edit in Slide Rebuilder: a copy whose timings run past the graphic's end is made longer to fit,
// with nothing left out and the closing steps at the new end (src/mgm/asRebuilt.ts).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { rebuildLonger, sidePanelAsRebuilt } from "../src/mgm/asRebuilt";
import { MOVES } from "../src/mgm/rebuilt";
import type { SidePanelProps } from "../src/mgm/templates";

// Five images at 3 s each (the last in at 12.3 s), growing in and fading out, as found on 20 Nov.
const panel = (durationInSeconds: number) =>
  ({
    fps: 30,
    durationInSeconds,
    colour: "dark-green",
    backgroundStyle: "plain",
    textScale: 1,
    assetBase: "",
    side: "left",
    widthPct: 36,
    heading: "",
    bullets: [],
    bulletStyle: "dash",
    animation: "inOut",
    firstDelay: 0.5,
    stagger: 0.6,
    itemTimes: null,
    panelImages: ["/a.png", "/b.png", "/c.png", "/d.png", "/e.png"],
    imageTransition: "move",
    imageMoves: { in: "grow-in", from: "centre", out: "fade-out", to: "centre" },
  }) as unknown as SidePanelProps;

describe("a Slide Rebuilder copy too long for its graphic", () => {
  test("is made long enough for the last image, which comes in before the panel goes", () => {
    const copy = sidePanelAsRebuilt(panel(10), []);
    assert.equal(copy.durationInSeconds, 16);
    assert.equal(rebuildLonger("sidePanel", panel(10) as never), 16);
    const end = 16 - 0.5 - 1 / 30;
    for (const q of copy.pieces!) {
      const steps = copy.steps!.filter((s) => s.piece === q.id).sort((a, b) => a.at - b.at);
      // Every picture comes in before anything takes it off, so none is there from the start.
      if (q.kind === "picture" && q.name.startsWith("image-")) assert.equal(MOVES[steps[0].move].kind, "in", q.name);
      const last = steps[steps.length - 1];
      assert.equal(last.move, "fly-out", q.name);
      assert.ok(Math.abs(last.at - end) < 0.01, `${q.name} flies out at ${last.at}`);
      for (const s of steps) assert.ok(s.at <= last.at, `${q.name}: ${s.move} at ${s.at} is after it flies out`);
    }
    assert.equal(copy.pieces!.filter((q) => q.name.startsWith("image-")).length, 5);
  });

  test("a graphic long enough for its timings is copied at its own length", () => {
    assert.equal(sidePanelAsRebuilt(panel(16), []).durationInSeconds, 16);
    assert.equal(sidePanelAsRebuilt(panel(20), []).durationInSeconds, 20);
    assert.equal(rebuildLonger("sidePanel", panel(16) as never), null);
  });
});

describe("a Slide Rebuilder copy of a graphic over footage", () => {
  test("goes over footage too, and on the background otherwise", async () => {
    const { rebuildOf } = await import("../src/mgm/asRebuilt");
    const base = { fps: 30, durationInSeconds: 6, colour: "darkGreen", backgroundStyle: "circles", textScale: 1, assetBase: "" };
    for (const [type, props] of [
      ["quote", { ...base, quote: "Words", attribution: "Name" }],
      ["pictures", { ...base, pictures: ["/a.png"] }],
      ["fullSlide", { ...base, slides: ["/a.png"] }],
    ] as const) {
      assert.equal(rebuildOf(type, { ...props, backdrop: "footage" }).backdrop, "footage", type);
      assert.equal(rebuildOf(type, props).backdrop, "brand", type);
    }
  });
});
