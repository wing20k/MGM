// A new slide after an export is a new graphic, and Export as new makes one too (22 Dec 2026).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { asLastGraphic, asNewGraphic, exportedAs } from "../ui/identity";

const place = { timeline: "t1", frame: 300, timed: 1 };
const exported = { heading: "One", colour: "blue", graphicId: "a", resolveAt: place, premiereAt: { sequence: "S", seconds: 10 } };

describe("a new graphic over an exported one", () => {
  test("keeps the settings, but not which one it is or where it went", () => {
    const next = asNewGraphic(exported, "slide-1");
    assert.equal(next.colour, "blue");
    for (const k of ["graphicId", "resolveAt", "premiereAt"]) assert.equal(k in next, false);
  });
  test("one not exported yet is as it was, with the place it's just been timed to", () => {
    const fresh = { heading: "One", resolveAt: place };
    assert.equal(asNewGraphic(fresh, "x"), fresh);
  });
  test("Replace it instead goes back to being that one, in its place", () => {
    const back = asLastGraphic({ ...asNewGraphic(exported, "slide-1"), heading: "Two" });
    assert.equal(back.graphicId, "a");
    assert.deepEqual(back.resolveAt, place);
    assert.equal(back.heading, "Two");
    assert.equal(back.lastGraphic, undefined);
  });
  test("unless it's been timed since", () => {
    const moved = { ...place, frame: 900 };
    assert.deepEqual(asLastGraphic({ ...asNewGraphic(exported, "slide-1"), resolveAt: moved }).resolveAt, moved);
  });
});

describe("what an export is sent with", () => {
  test("its first export gives it the id and keeps its place", () => {
    const sent = exportedAs({ heading: "One", resolveAt: place, lastGraphic: { graphicId: "z", name: "z" } }, "new", true, undefined);
    assert.equal(sent.graphicId, "new");
    assert.deepEqual(sent.resolveAt, place);
    assert.equal("lastGraphic" in sent, false);
  });
  test("a new version keeps its id and place", () => {
    const sent = exportedAs(exported, "new", false, exported);
    assert.equal(sent.graphicId, "a");
    assert.deepEqual(sent.resolveAt, place);
  });
  test("as new, the old place goes", () => {
    const sent = exportedAs(exported, "new", true, exported);
    assert.equal(sent.graphicId, "new");
    assert.equal(sent.resolveAt, undefined);
    assert.equal(sent.premiereAt, undefined);
  });
  test("as new, a place it's been timed to since the last export is kept, even the same frame", () => {
    const again = { ...place, timed: 2 };
    const sent = exportedAs({ ...exported, resolveAt: again }, "new", true, exported);
    assert.deepEqual(sent.resolveAt, again);
    assert.equal(sent.premiereAt, undefined);
  });
  test("as new, when its last export isn't known, it doesn't risk the old place", () => {
    assert.equal(exportedAs(exported, "new", true, undefined).resolveAt, undefined);
  });
});
