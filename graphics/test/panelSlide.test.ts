// Sliding the footage with a side panel (21 Nov 2026): the keyframes follow the panel exactly as the app draws it, and
// every graphic with a side panel has one.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Easing, interpolate } from "../src/engine/index";
import { slideKeys } from "../lib/panelSlide.mjs";
import { panelOf } from "../src/mgm/graphicTypes.mjs";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
// The panel's offset as moves() in shared.tsx gives it: in over 0.6 s ease-out, out over the last 0.5 s ease-in.
const appCentre = (f: number, frames: number, fps: number, shift: number) => {
  const enter = interpolate(f, [0, 0.6 * fps], [0, 1], { ...clamp, easing: Easing.bezier(0.16, 1, 0.3, 1) });
  const exit = interpolate(f, [frames - 1 - 0.5 * fps, frames - 1], [0, 1], { ...clamp, easing: Easing.bezier(0.7, 0, 0.84, 0) });
  return 0.5 + shift * (enter - exit);
};

describe("the footage slide's keyframes", () => {
  for (const [fps, seconds, side] of [[30, 14.7, "left"], [25, 8, "right"], [50, 5, "left"]] as const) {
    test(`match the app's panel frame for frame (${fps} fps, ${seconds} s, ${side})`, () => {
      const frames = Math.round(seconds * fps);
      const keys = slideKeys({ frames, fps, side, share: 0.36 });
      const shift = side === "left" ? 0.18 : -0.18;
      // Every key is where the app's panel is at that moment.
      for (const [sec, x] of keys) assert.ok(Math.abs(x - appCentre(Math.round(sec * fps), frames, fps, shift)) < 1e-5, `${sec}s`);
      // From the middle, over by half the panel, and back.
      assert.equal(keys[0][1], 0.5);
      assert.equal(keys[keys.length - 1][1], 0.5);
      assert.ok(Math.abs(Math.max(...keys.map(([, x]) => Math.abs(x - 0.5))) - 0.18) < 1e-6);
      // Few keys: only where it moves (the hold is two).
      assert.ok(keys.length < 0.6 * fps + 0.5 * fps + 6);
    });
  }

  test("in only or out only", () => {
    const inOnly = slideKeys({ frames: 150, fps: 30, side: "left", share: 0.4, animation: "in" });
    assert.equal(inOnly[inOnly.length - 1][1], 0.7);
    const outOnly = slideKeys({ frames: 150, fps: 30, side: "left", share: 0.4, animation: "out" });
    assert.equal(outOnly[0][1], 0.7);
    assert.equal(outOnly[outOnly.length - 1][1], 0.5);
  });
});

describe("which graphics have a side panel", () => {
  test("the Side panel always; others on their panel layout", () => {
    assert.deepEqual(panelOf("sidePanel", { side: "right", widthPct: 40 }), { side: "right", share: 0.4 });
    assert.deepEqual(panelOf("sidePanel", {}), { side: "left", share: 0.36 });
    assert.equal(panelOf("sidePanel", { backdrop: "footage", widthPct: 40 }), null);
    assert.deepEqual(panelOf("chart", { layout: "panel", panelWidthPct: 30 }), { side: "left", share: 0.3 });
    assert.equal(panelOf("chart", { layout: "full" }), null);
    assert.equal(panelOf("quote", { layout: "box" }), null);
    assert.equal(panelOf("lowerThird", { layout: "panel" }), null);
    // The Slide Rebuilder keeps its panel between 20% and 100%.
    assert.deepEqual(panelOf("rebuilt", { layout: "panel", panelWidthPct: 10 }), { side: "left", share: 0.2 });
  });
});
