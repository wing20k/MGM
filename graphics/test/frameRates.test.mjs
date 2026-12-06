// Frame rates (6 Dec 2026): the NTSC rates go to ffmpeg as exact fractions, so editors don't retime the clip.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ffmpegRate } from "../lib/renderer.mjs";

describe("frame rates for ffmpeg", () => {
  test("NTSC rates as fractions, whole rates as they are", () => {
    assert.equal(ffmpegRate(23.976), "24000/1001");
    assert.equal(ffmpegRate(29.97), "30000/1001");
    assert.equal(ffmpegRate(59.94), "60000/1001");
    assert.equal(ffmpegRate(24), "24");
    assert.equal(ffmpegRate(25), "25");
    assert.equal(ffmpegRate(30), "30");
    assert.equal(ffmpegRate(60), "60");
    assert.equal(ffmpegRate(undefined), "30");
  });
});
