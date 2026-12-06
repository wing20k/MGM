// Premiere Pro (6 Dec 2026): the Export bar follows the open sequence's size and frame rate.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fpsForSequence, sizeForSequence } from "../ui/premiere";

const seq = (fps: number, height = 1080) => ({ name: "Sequence 01", fps, width: (height * 16) / 9, height });

describe("following the Premiere sequence", () => {
  test("frame rate: the sequence's own", () => {
    assert.equal(fpsForSequence(seq(23.976)), 23.976);
    assert.equal(fpsForSequence(seq(23.976023976)), 23.976);
    assert.equal(fpsForSequence(seq(24)), 24);
    assert.equal(fpsForSequence(seq(25)), 25);
    assert.equal(fpsForSequence(seq(29.97)), 29.97);
    assert.equal(fpsForSequence(seq(59.94)), 59.94);
    assert.equal(fpsForSequence(seq(60)), 60);
    assert.equal(fpsForSequence(seq(15)), null);
    assert.equal(fpsForSequence(null), null);
  });
  test("size", () => {
    assert.equal(sizeForSequence(seq(25)), "1080");
    assert.equal(sizeForSequence(seq(25, 720)), "1080");
    assert.equal(sizeForSequence(seq(25, 2160)), "4k");
    assert.equal(sizeForSequence(null), null);
  });
});
