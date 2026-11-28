// Counting flashes (src/mgm/flashes.ts): the broadcast limit is three in any one second.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findFlashes, luminanceOf } from "../src/mgm/flashes";

const FPS = 30;
/** `seconds` of frames of `n` pixels, each frame's pixels from `at(t, i)`. */
const clip = (seconds: number, at: (t: number, i: number) => number, n = 10) =>
  Array.from({ length: Math.round(seconds * FPS) }, (_, k) => Float32Array.from({ length: n }, (_, i) => at(k / FPS, i)));
/** Dark, with a bright frame or two at each of `times`. */
const pulses = (times: number[], bright = 0.4, frames = 2) => (t: number) =>
  times.some((s) => t >= s && t < s + frames / FPS) ? bright : 0.02;

describe("flashes", () => {
  test("nothing changing is no flashes", () => assert.equal(findFlashes(clip(3, () => 0.05), FPS).worst, 0));

  test("each pulse is a flash, counted in any one second", () => {
    assert.equal(findFlashes(clip(4, pulses([1, 1.2])), FPS).worst, 2);
    const r = findFlashes(clip(4, pulses([1, 1.2, 1.4, 1.6])), FPS);
    assert.equal(r.worst, 4);
    assert.ok(r.from >= 1 && r.from < 1.1 && r.to > 1.6 && r.to < 1.8, `${r.from}–${r.to}`);
  });

  test("pulses more than a second apart don't add up", () =>
    assert.equal(findFlashes(clip(6, pulses([1, 1.2, 2.5, 2.7, 4, 4.2])), FPS).worst, 2));

  test("small changes, and changes between bright levels, aren't flashes", () => {
    assert.equal(findFlashes(clip(3, pulses([1, 1.2, 1.4, 1.6], 0.09)), FPS).worst, 0);
    assert.equal(findFlashes(clip(3, (t) => (pulses([1, 1.2, 1.4, 1.6])(t) > 0.1 ? 1 : 0.85)), FPS).worst, 0);
  });

  test("it has to cover a quarter of the screen", () => {
    const half = (t: number, i: number) => (i < 5 ? pulses([1, 1.2, 1.4, 1.6])(t) : 0.02);
    assert.equal(findFlashes(clip(3, half), FPS).worst, 4); // half the frame
    assert.equal(findFlashes(clip(3, half), FPS, 0.4).worst, 0); // a card on 40% of the screen: 20%
  });

  test("a sky that brightens over a few frames, a bit at a time, flashes once", () => {
    // Each pixel rises 0.04 a frame, from a frame of its own, for four frames, then drops.
    const slow = (t: number, i: number) => {
      const k = Math.round(t * FPS) - 30 - (i % 3);
      return k < 0 || k > 6 ? 0.02 : 0.02 + 0.04 * Math.min(k, 4);
    };
    assert.equal(findFlashes(clip(3, slow), FPS).worst, 1);
  });

  test("brightness from pixels", () => {
    const l = luminanceOf(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 128, 128, 128, 255]));
    assert.ok(Math.abs(l[0] - 1) < 1e-6 && l[1] === 0 && Math.abs(l[2] - 0.2158) < 0.001);
  });
});
