// A new slide after an export is a new graphic, and Export as new makes one too (22 Dec 2026).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { GRAPHICS } from "../src/mgm/registry";
import { asLastGraphic, asNewGraphic, exportedAs, readyForNew, withoutTimesOf } from "../ui/identity";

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

describe("new content's timings", () => {
  const d = GRAPHICS.sidePanel.defaults as Record<string, any>;
  const timed = { ...d, bullets: ["One", "Two"], stagger: 1.5, colour: "ocean", itemTimes: { "bullet:0": { at: 4, follows: true }, "bullet:1": { at: 40 } }, durationInSeconds: 78.73, resolveAt: place };
  test("are the defaults, not the last slide's, exported or not", () => {
    for (const p of [timed, { ...timed, graphicId: "a" }]) {
      const next = readyForNew("sidePanel", p, "x");
      assert.equal(next.itemTimes ?? null, null);
      assert.equal(next.durationInSeconds, d.durationInSeconds);
      assert.equal(next.resolveAt, undefined);
      assert.equal(next.colour, "ocean"); // the look stays, the pace set by hand with it
      assert.equal(next.stagger, 1.5);
    }
  });
  test("a length set before the first slide is loaded stays", () => {
    const empty = { ...d, bullets: [], heading: "", durationInSeconds: 20 };
    assert.equal(readyForNew("sidePanel", empty, "x"), empty);
  });
  test("Replace it instead brings the last one's back, unless it's been timed since", () => {
    const next = { ...readyForNew("sidePanel", { ...timed, graphicId: "a" }, "x"), bullets: ["One", "Three"] };
    const back = asLastGraphic(next);
    assert.deepEqual(back.itemTimes, timed.itemTimes);
    assert.equal(back.durationInSeconds, 78.73);
    const own = { "bullet:0": { at: 2 } };
    assert.deepEqual(asLastGraphic({ ...next, itemTimes: own }).itemTimes, own);
  });
  test("cover slides' and images' times, a quote's attribution and a chart's highlight", () => {
    assert.equal(readyForNew("fullSlide", { ...GRAPHICS.fullSlide.defaults, slides: [], slideTimes: [30] }, "x").slideTimes ?? null, null);
    assert.equal(readyForNew("quote", { ...GRAPHICS.quote.defaults, quote: "Hi", attributionDelay: 9 }, "x").attributionDelay, 0.4);
    const chart = readyForNew("chart", { ...GRAPHICS.chart.defaults, charts: [{ chartType: "bar", dataText: "A, 1", at: 5, highlightAt: "time" }] }, "x");
    assert.deepEqual(chart.charts, [{ chartType: "bar", dataText: "A, 1" }]);
  });
  test("one of several charts loses only its own", () => {
    const t = { "chart:1": { at: 1 }, "chart:1:bar:0": { at: 2 }, "chart:10": { at: 3 }, "chart:0:bar:0": { at: 4 } };
    assert.deepEqual(withoutTimesOf(t, "chart:1"), { "chart:10": { at: 3 }, "chart:0:bar:0": { at: 4 } });
  });
});
