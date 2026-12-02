// The sliders' −/+ and typed values (2 Dec 2026): steps land on round values, and a number typed in the units a slider
// shows comes back as its value, whatever the slider's format.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { onStep, shownRatio, typedValue } from "../ui/controls";

const pct = (v: number) => `${Math.round(v * 100)}%`;

describe("slider steps", () => {
  test("round, on the step, within the ends", () => {
    assert.equal(onStep(0.1 + 0.2, 0, 1, 0.1), 0.3);
    assert.equal(onStep(0.92 + 0.01, 0.5, 2, 0.01), 0.93);
    assert.equal(onStep(37.4, 10, 90, 1), 37);
    assert.equal(onStep(120, 10, 90, 1), 90);
    assert.equal(onStep(-3, 0, 5, 0.5), 0);
    assert.equal(onStep(1.26, 0.5, 2, 0.05), 1.25);
  });
});

describe("typing a slider's value", () => {
  test("in the units it shows", () => {
    assert.equal(typedValue("85", pct, 0.5, 2, 0.01), 0.85);
    assert.equal(typedValue("85%", pct, 0.5, 2, 0.01), 0.85);
    assert.equal(typedValue("36", (v) => `${v}%`, 10, 90, 1), 36);
    assert.equal(typedValue("2.5", (v) => `${v.toFixed(1)}s`, 0, 10, 0.1), 2.5);
    assert.equal(typedValue("1,200", (v) => `${v} px`, 0, 2000, 10), 1200);
  });

  test("kept within the slider, on its steps", () => {
    assert.equal(typedValue("500", pct, 0.5, 2, 0.01), 2);
    assert.equal(typedValue("2.37", (v) => `${v.toFixed(1)}s`, 0, 10, 0.1), 2.4);
  });

  test("words at one end don't confuse it; words only can't be typed", () => {
    const solid = (v: number) => (v === 1 ? "Solid" : `${Math.round(v * 100)}%`);
    assert.equal(shownRatio(solid, 0, 1, 0.05), 100);
    assert.equal(typedValue("40", solid, 0, 1, 0.05), 0.4);
    const full = (v: number) => (v === 100 ? "Full screen" : `${v}%`);
    assert.equal(typedValue("64", full, 20, 100, 1), 64);
    const rough = (v: number) => (v < 0.15 ? "Neat" : v < 0.6 ? "A little" : "Very");
    assert.equal(shownRatio(rough, 0, 1, 0.05), null);
    assert.equal(typedValue("0.5", rough, 0, 1, 0.05), null);
    assert.equal(typedValue("lots", pct, 0.5, 2, 0.01), null);
  });
});
