// One place for every thing's own times (itemTimes, 12 Nov 2026): marker times `follow` (those
// after them without a time follow on), times set on the timeline are the thing's alone, and
// graphics saved with the older lists (bulletTimes, revealTimes, panelImageTimes) keep their times.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { hasTimelineTimes, listTimes, onlyMarks, setMarks, turnTimes, withMarks } from "../src/mgm/beats";
import { quotesOf, quoteTurns } from "../src/mgm/quote";
import { GRAPHICS, markKeys, upgradeProps, upgradeTimes } from "../src/mgm/registry";
import { popupBoxPlan, sidePanelImageTimes, sidePanelTimes } from "../src/mgm/templates";
import { framedTimes, textItems } from "../src/mgm/framed";
import { editBeat } from "../ui/Beats";
import { markedProps, markersUsed, markerTargets } from "../ui/ResolveMarkers";
import { picturesPlan } from "../src/mgm/pictures";
import { carouselPlan } from "../src/mgm/carousel";
import { FIXTURES } from "../check/fixtures.mjs";

const key = (i: number) => `line:${i}`;
const fixture = (name: string): Record<string, any> => {
  const f = (FIXTURES as { name: string; type: keyof typeof GRAPHICS; props: Record<string, any> }[]).find((x) => x.name === name)!;
  return upgradeProps(f.type, { ...GRAPHICS[f.type].defaults, ...f.props });
};

describe("the rule", () => {
  test("after a marker time, those without one follow on at the gap; a timeline time is its alone", () => {
    const times = { "line:1": { at: 5, follows: true }, "line:3": { at: 20 } };
    const { chain, at } = listTimes(times, key, 5, 1, 2);
    assert.deepEqual(chain, [1, 5, 7, 9, 11]);
    assert.deepEqual(at, [1, 5, 7, 20, 11]);
  });

  test("the markers dialog replaces a list's marker times, and a marker beats a dragged start", () => {
    const times = { "line:0": { at: 1, follows: true, until: 9 }, "line:2": { at: 4 }, "line:5": { at: 8, follows: true }, head: { at: 0.2 } };
    assert.deepEqual(setMarks(times, key, [2, null, 6], "line:"), {
      "line:0": { at: 2, follows: true, until: 9 },
      "line:2": { at: 6, follows: true },
      head: { at: 0.2 },
    });
  });

  test("Clear times set on the timeline keeps marker times only", () => {
    const times = { "stat:0": { at: 1, follows: true, until: 3 }, "stat:1": { at: 2 } };
    assert.equal(hasTimelineTimes(times), true);
    assert.deepEqual(onlyMarks(times), { "stat:0": { at: 1, follows: true } });
    assert.equal(hasTimelineTimes(onlyMarks(times)), false);
  });

  test("an older list by position becomes marker times; nulls stay out", () => {
    assert.deepEqual(withMarks({ "line:1": { until: 4 } }, [1, 2, null], key), { "line:0": { at: 1, follows: true }, "line:1": { at: 2, follows: true, until: 4 } });
    assert.deepEqual(withMarks(null, [null], key), null);
  });
});

describe("older graphics keep their times", () => {
  test("side panel bullets and images", () => {
    const p = fixture("times-sidePanel-bullets");
    assert.equal("bulletTimes" in p, false);
    assert.deepEqual(sidePanelTimes(4, p as never).at, [0.8, 2.9, 3.5, 6.8]);
    assert.equal(p.itemTimes["bullet:0"].until, 8);
    assert.deepEqual(sidePanelImageTimes(fixture("times-sidePanel-images") as never), [0.5, 2.5, 6.2]);
  });

  test("pop-up box lines", () => {
    const plan = popupBoxPlan(fixture("times-popupBox") as never, 1920, 1080);
    assert.equal(plan.apart, true);
    assert.deepEqual([0, 1, 2].map(plan.lineAt), [0.9, 2.8, 3.8]);
  });

  test("a Text's start", () => {
    assert.equal(framedTimes(fixture("times-text") as never).start, 1.8);
  });

  test("where each graphic's marker times go", () => {
    const keys = (type: keyof typeof GRAPHICS, props: Record<string, any>) => Object.keys(upgradeTimes(type, props).itemTimes ?? {});
    assert.deepEqual(keys("stats", { revealTimes: [1, null, 3] }), ["stat:0", "stat:2"]);
    assert.deepEqual(keys("table", { revealTimes: [1, 2] }), ["table:0:step:0", "table:0:step:1"]);
    assert.deepEqual(keys("chart", { grow: "oneByOne", charts: [{ chartType: "bar" }], revealTimes: [1, 2] }), ["chart:0:bar:0", "chart:0:bar:1"]);
    assert.deepEqual(keys("chart", { charts: [{ chartType: "pie" }], revealTimes: [1, 2] }), ["chart:0"]);
    for (const t of ["quote", "framed", "kinetic"] as const) assert.deepEqual(keys(t, { revealTimes: [2] }), ["start"]);
    assert.equal(markKeys("custom", {}), null);
  });

  test("converting twice changes nothing more", () => {
    const once = upgradeTimes("popupBox", { revealTimes: [1, 2] });
    assert.equal(upgradeTimes("popupBox", once), once);
  });
});

describe("timeline drags", () => {
  const beat = (key: string, at: number) => ({ at, label: key, kind: "item" as const, key });

  test("dragging a marker-timed thing keeps it a marker time", () => {
    const props = { itemTimes: { "bullet:1": { at: 3, follows: true } } };
    const next = editBeat(props, beat("bullet:1", 3), "move", 1, [beat("bullet:0", 1), beat("bullet:1", 3), beat("bullet:2", 5)], 10);
    assert.deepEqual(next?.itemTimes, { "bullet:1": { at: 4, follows: true } });
  });

  test("a drag stops short of the next thing in its list", () => {
    const props = { itemTimes: { "bullet:1": { at: 3, follows: true } } };
    const next = editBeat(props, beat("bullet:1", 3), "move", 1, [beat("bullet:1", 3), beat("bullet:2", 3.6)], 10);
    assert.deepEqual(next?.itemTimes, { "bullet:1": { at: 3.57, follows: true } });
  });

  test("dragging any other thing gives it a time of its own only", () => {
    const next = editBeat({ itemTimes: null }, beat("bullet:2", 3.6), "move", 1, [beat("bullet:1", 3), beat("bullet:2", 3.6)], 10);
    assert.deepEqual(next?.itemTimes, { "bullet:2": { at: 4.6 } });
  });

  test("dragging a quote's start moves the start, and its line's own end with it", () => {
    const b = { ...beat("start", 2), endKey: "quote:0:line:0" };
    const next = editBeat({ itemTimes: { start: { at: 2, follows: true }, "quote:0:line:0": { until: 6 } } }, b, "move", 1, [b], 10);
    assert.deepEqual(next?.itemTimes, { start: { at: 3, follows: true }, "quote:0:line:0": { until: 7 } });
  });
});

describe("Pictures from Resolve markers", () => {
  const mark = (at: number) => ({ at, frame: 0, colour: "Blue", name: "" });
  const pics = { pictures: ["a.png", "b.png", "c.png"], animation: "inOut", durationInSeconds: 6 };

  test("one after another: a marker each, and those without one follow at the time between", () => {
    const props = { ...pics, comeIn: "turn", between: 1 };
    const { rows, patch } = markerTargets("pictures", props)!.plan([[mark(2), mark(4.5)]], null);
    assert.deepEqual(rows.map((r) => r.at), [2, 4.5, 5.5]);
    assert.deepEqual(picturesPlan({ ...props, ...patch } as never).at, [2, 4.5, 5.5]);
    assert.equal(patch.durationInSeconds, 8.5);
  });

  test("all together: one marker, and they all come in at it", () => {
    const { rows, patch } = markerTargets("pictures", pics)!.plan([[mark(3)]], null);
    assert.deepEqual(rows.map((r) => r.label), ["The pictures"]);
    assert.deepEqual(picturesPlan({ ...pics, ...patch } as never).at, [3, 3, 3]);
  });

  test("with no marker times, they're evenly spaced as before", () => {
    assert.deepEqual(picturesPlan({ ...pics, comeIn: "turn", between: 1 } as never).at, [0.3, 1.3, 2.3]);
  });
});

describe("one after another (14 Nov)", () => {
  const stat = (i: number) => `stat:${i}`;

  test("turns share the time evenly, from the first to the end", () => {
    assert.deepEqual(turnTimes(null, stat, 3, 0.3, 9.3), [0.3, 3.3, 6.3]);
  });

  test("a marker starts its turn, the ones after it follow at the even gap, and none starts before the one ahead", () => {
    assert.deepEqual(turnTimes({ "stat:1": { at: 5, follows: true } }, stat, 3, 0.3, 9.3), [0.3, 5, 8]);
    // Dragged on the timeline, a start is its alone: the next keeps its even place.
    assert.deepEqual(turnTimes({ "stat:1": { at: 0.1 } }, stat, 3, 0.3, 9.3), [0.3, 0.4, 6.3]);
  });

  test("quotes one after another show on a panel too, side by side only full screen", () => {
    const q = { quote: "One", attribution: "", layout: "panel", more: [{ quote: "Two", attribution: "" }] } as never;
    assert.equal(quotesOf(q).length, 1);
    assert.equal(quotesOf({ ...(q as object), arrange: "inTurn" } as never).length, 2);
  });

  test("a quote's turn is its own time, else an even share; dragging it on the timeline sets its own", () => {
    const p = { quote: "One", attribution: "", layout: "full", animation: "inOut", durationInSeconds: 10.6, arrange: "inTurn", more: [{ quote: "Two", attribution: "" }, { quote: "Three", attribution: "" }] } as Record<string, any>;
    const [a, b, c] = quoteTurns(p as never, 10.6);
    assert.equal(a, 0.3);
    assert.ok(Math.abs(b - 3.567) < 0.01 && Math.abs(c - 6.833) < 0.01);
    const next = editBeat(p, { at: b, id: "more0", kind: "item", label: "" }, "move", 1, [], 10.6);
    assert.equal(next?.more[0].at, Math.round((b + 1) * 100) / 100);
  });
});

describe("Text with several lines of any kind (14 Nov)", () => {
  test("every line is the graphic's kind; one with no kind (from before) shows only on a statement graphic", () => {
    const more = [{ text: "Second" }, { text: "Third", kind: "question" as const }];
    assert.deepEqual(textItems({ text: "First", more }).map((x) => [x.kind, x.text]), [["statement", "First"], ["statement", "Second"], ["statement", "Third"]]);
    assert.deepEqual(textItems({ text: "First", kind: "question", more }).map((x) => [x.kind, x.text]), [["question", "First"], ["question", ""], ["question", "Third"]]);
  });

  test("the small line above is the first's, and an answer shows with one line only", () => {
    const one = textItems({ text: "Q", kind: "question", eyebrow: "Think", detail: "A" });
    assert.deepEqual([one[0].eyebrow, one[0].detail], ["Think", "A"]);
    const two = textItems({ text: "Q", kind: "question", eyebrow: "Think", detail: "A", more: [{ text: "Q2", kind: "question" }] });
    assert.deepEqual(two.map((x) => [x.eyebrow, x.detail]), [["Think", ""], ["", ""]]);
  });

  test("statements alone keep their old times", () => {
    const p = { text: "One", between: 1.7, animation: "inOut", more: [{ text: "Two" }, { text: "Three" }] } as never;
    const t = framedTimes(p);
    const allIn = t.wordsIn + t.wordsLen;
    assert.equal(t.list[1].at, allIn + 1.7);
    assert.equal(t.list[2].at, t.list[1].at + 0.35 + 1.7);
  });
});

describe("dragging an extra pinned to a slide (15 Nov)", () => {
  const props = { extras: [{ id: "x", kind: "box", slide: 1, at: 0.5 }] } as Record<string, any>;
  test("moving it shifts its time from the slide's start", () => {
    const next = editBeat(props, { at: 6.5, id: "pinned:x", kind: "callout", label: "", until: 10 }, "move", 1, [], 12);
    assert.equal(next?.extras[0].at, 1.5);
  });
  test("dragging its end gives it an end of its own, from the slide's start", () => {
    const next = editBeat(props, { at: 6.5, id: "pinned:x", kind: "callout", label: "", until: 10 }, "end", -1, [], 12);
    assert.equal(next?.extras[0].until, 3);
  });
});


describe("Resolve markers for extras (16 Nov 2026)", () => {
  const mark = (at: number, colour = "Blue") => ({ at, frame: 0, colour, name: "" });
  const box = (id: string) => ({ id, kind: "box", x: 0.1, y: 0.1, w: 0.2, h: 0.2 });

  test("on a graphic with its own markers, extras are a group of their own, each keeping its length", () => {
    const props = { pictures: ["a.png"], durationInSeconds: 6, extras: [box("a"), box("b")], itemTimes: { "extra:b": { at: 1, until: 3 } } };
    const t = markerTargets("pictures", props)!;
    assert.deepEqual(t.groups.map((g) => g.key), ["main", "extras"]);
    const { rows, patch } = t.plan([[mark(2)], [mark(1.5, "Red"), mark(4, "Red")]], null);
    // In the order they come in: a at 0.5 s (unset), then b at 1 s.
    assert.deepEqual(rows.map((r) => r.group), ["Markers", "Extras", "Extras"]);
    assert.equal(patch.itemTimes["extra:a"].at, 1.5);
    assert.deepEqual(patch.itemTimes["extra:b"], { at: 4, until: 6 });
    // The picture's own marker time is kept beside them.
    assert.equal(patch.itemTimes["pic:0"].at, 2);
  });

  test("on a graphic with nothing else to time, extras take all the markers", () => {
    const props = { durationInSeconds: 5, code: "x", extras: [box("a")] };
    const t = markerTargets("custom", props)!;
    assert.deepEqual(t.groups.map((g) => g.label), ["Extras"]);
    const { patch } = t.plan([[mark(4)]], null);
    assert.equal(patch.itemTimes["extra:a"].at, 4);
    // Long enough to see it.
    assert.ok(patch.durationInSeconds >= 6);
  });

  test("no markers of the extras' colour leaves their times alone", () => {
    const props = { pictures: ["a.png"], durationInSeconds: 6, extras: [box("a")], itemTimes: { "extra:a": { at: 2 } } };
    const { patch } = markerTargets("pictures", props)!.plan([[mark(2)], []], null);
    assert.equal(patch.itemTimes["extra:a"].at, 2);
  });

  test("a carousel's extras pinned to images go to the image in the centre at their marker", () => {
    const props = { images: ["a.png", "b.png"], hold: 3, turn: 1, extras: [{ ...box("p"), slide: 1, at: 0.5, until: 2 }] };
    const t = markerTargets("carousel", props)!;
    assert.deepEqual(t.groups.map((g) => g.label), ["Images", "Extras on images"]);
    const arriveB = carouselPlan(props as never).arrive[1];
    const { rows, patch } = t.plan([[], [mark(arriveB + 1.2, "Red")]], null);
    assert.equal(patch.extras[0].at, 1.2);
    assert.equal(patch.extras[0].until, 2.7);
    assert.equal(rows.find((r) => r.group === "Extras on images")?.label, "Image 2: Box");
  });
});

describe("Use in the markers dialog (16 Nov 2026)", () => {
  const mark = (at: number) => ({ at, frame: 0, colour: "Blue", name: "" });
  test("keeps the times the markers gave in itemTimes", () => {
    const t = markerTargets("pictures", { pictures: ["a.png"], durationInSeconds: 6 })!;
    const set = markedProps(t.plan([[mark(2)]], null).patch);
    assert.equal(set.itemTimes["pic:0"].at, 2);
    // A plan with no itemTimes of its own still clears dragged ones.
    assert.deepEqual(markedProps({ slideTimes: [2] }), { itemTimes: null, slideTimes: [2] });
  });

  test("a single slide with a start and an end marker can be used (10 Dec 2026)", () => {
    const t = markerTargets("fullSlide", { slides: ["a.png"] })!;
    const start = { ...mark(10), frame: 250 };
    const out = { ...mark(16), frame: 400 };
    // The dialog times the rest from the start: the end is 6 s after it, and nothing's left for slide changes.
    const plan = t.plan([[]], { ...out, at: 6 });
    assert.deepEqual(plan.rows.map((r) => !!r.first), [true]);
    assert.ok(plan.patch.slideTimes?.[0] > 5.9);
    assert.equal(markersUsed(plan, start, { ...out, at: 6 }).length, 2);
    assert.equal(markersUsed(plan, null, out).length, 1);
    // No markers at all: nothing to use.
    assert.deepEqual(markersUsed(t.plan([[]], null), null, null), []);
  });
});
