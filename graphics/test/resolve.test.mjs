// Where an export goes on Resolve's timeline, and how the exports list says where it went.
// No Resolve needed: these are the rules the server applies to Resolve's answers.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { placedNote, placeOn, trackLabel } from "../lib/resolve.mjs";
import { timecodeAfter } from "../src/mgm/timecode.mjs";

const status = (timeline) => ({ ok: true, project: { id: "p", name: "P" }, folder: { id: "f", name: "F" }, ...(timeline ? { timeline } : {}) });
const tl = { id: "tl1", name: "Timeline 1", fps: 25, start: "01:00:00:00", playhead: 250 };

describe("placing on the timeline", () => {
  test("goes at the playhead when it wasn't timed from markers", () => {
    assert.deepEqual(placeOn({}, status(tl)), { timeline: "tl1", timelineName: "Timeline 1", fps: 25, start: "01:00:00:00", at: 250, from: "playhead" });
  });

  test("goes where its markers started, on the timeline they were on", () => {
    const p = placeOn({ resolveAt: { timeline: "tl1", frame: 900 } }, status(tl));
    assert.equal(p.at, 900);
    assert.equal(p.from, "markers");
  });

  test("markers from another timeline are ignored: the playhead it is", () => {
    const p = placeOn({ resolveAt: { timeline: "other", frame: 900 } }, status(tl));
    assert.equal(p.at, 250);
    assert.equal(p.from, "playhead");
  });

  test("no timeline open, or no playhead to go by, refuses before rendering", () => {
    assert.throws(() => placeOn({}, status(null)), /no timeline is open/);
    assert.throws(() => placeOn({}, status({ ...tl, playhead: null })), /playhead/);
    // Timed from markers on it, the playhead isn't needed.
    assert.equal(placeOn({ resolveAt: { timeline: "tl1", frame: 10 } }, status({ ...tl, playhead: null })).at, 10);
  });
});

describe("saying where it went", () => {
  test("timecodes count from the timeline's start", () => {
    assert.equal(timecodeAfter("01:00:00:00", 250, 25), "01:00:10:00");
    assert.equal(timecodeAfter("00:00:00:00", 234, 30), "00:00:07:24");
    assert.equal(timecodeAfter("00:59:59:29", 1, 29.97), "01:00:00:00");
  });

  test("tracks are named as the editor sees them", () => {
    assert.equal(trackLabel({ track: 2, trackName: "Video 2" }), "V2");
    assert.equal(trackLabel({ track: 4, trackName: "Graphics" }), "V4 (Graphics)");
    assert.equal(trackLabel({ track: 3, trackName: "" }), "V3");
  });

  test("the list's note: where, or why not, and nothing when it wasn't asked", () => {
    const place = placeOn({}, status(tl));
    assert.deepEqual(placedNote({ placed: { track: 4, trackName: "Graphics", at: 250 } }, place), {
      placed: { timeline: "Timeline 1", track: "V4 (Graphics)", at: "01:00:10:00" },
    });
    assert.deepEqual(placedNote({ placeReason: "A different timeline is open in Resolve now." }, place), {
      placeReason: "A different timeline is open in Resolve now.",
    });
    assert.deepEqual(placedNote({}, undefined), {});
    // A replaced earlier version is the note, whether or not it was to go on the timeline.
    const replaced = { count: 1, uses: 2, cut: 0, was: "Quote_a_v01.mov" };
    assert.deepEqual(placedNote({ replaced }, place), { replaced });
    assert.deepEqual(placedNote({ replaced }, undefined), { replaced });
    // Replaced in the media pool and placed too, when the timeline it was to go on didn't use it yet (21 Nov 2026).
    const both = placedNote({ replaced: { ...replaced, uses: 0 }, placed: { track: 3, trackName: "Video 3", at: 250 }, slid: 1 }, place);
    assert.deepEqual(both, { replaced: { ...replaced, uses: 0 }, placed: { timeline: "Timeline 1", track: "V3", at: "01:00:10:00" }, slid: 1 });
  });
});

describe("markers on the clip in the exports list's note", () => {
  test("says how many clips got the graphic's moments, placed or replaced", () => {
    const place = placeOn({}, status(tl));
    assert.equal(placedNote({ ok: true, placed: { track: 2, trackName: "Video 2", at: 0 }, marked: 1 }, place).marked, 1);
    assert.equal(placedNote({ ok: true, replaced: { count: 1, uses: 2, cut: 0, was: "x" }, marked: 2 }, undefined).marked, 2);
    assert.equal(placedNote({ ok: true, placed: { track: 2, trackName: "Video 2", at: 0 } }, place).marked, undefined);
  });
});
