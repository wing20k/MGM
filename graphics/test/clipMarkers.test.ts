// A graphic's moments as markers on its clip in Resolve (25 Nov 2026): which beats become markers, and how they're
// handed to Resolve's script.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Beat } from "../src/mgm/beats";
import { momentsOf } from "../ui/Beats";
// @ts-expect-error plain JS
import { momentLines } from "../lib/resolve.mjs";

const beats: Beat[] = [
  { at: 2.4, label: "Second point", kind: "item" },
  { at: 0.3, label: "The chart's title", kind: "note" },
  { at: 0.8, label: "First point", kind: "item" },
  { at: 5.5, label: "Out animation", kind: "out", id: "out" },
  { at: 1.5, label: "Slide 2", kind: "slide", lane: "Slides" },
];

describe("a graphic's moments", () => {
  test("every beat but notes, in time order, named as on the preview's timeline", () => {
    assert.deepEqual(
      momentsOf(beats).map((m) => [m.at, m.label]),
      [
        [0.8, "First point"],
        [1.5, "Slide 2"],
        [2.4, "Second point"],
        [5.5, "Out animation"],
      ],
    );
  });

  test("a moment before the start or without a time isn't one", () => {
    assert.deepEqual(momentsOf([{ at: -0.2, label: "x", kind: "item" }, { at: NaN, label: "y", kind: "item" }]), []);
  });
});

describe("the moments for Resolve's script", () => {
  test("one a line, seconds then name, in order; tabs and line breaks in names become spaces", () => {
    assert.equal(momentLines([{ at: 2, label: "Two\tthings\nhere" }, { at: 0.5, label: "One" }]), "0.5\tOne\n2\tTwo things here");
  });
  test("nothing for an export without moments (one from before 3.12)", () => {
    assert.equal(momentLines(undefined), "");
    assert.equal(momentLines([{ at: -1, label: "x" }]), "");
  });
  test("a moment with no name is still a marker", () => {
    assert.equal(momentLines([{ at: 1, label: "" }]), "1\tMoment");
  });
});
