// Draft markers: a graphic's parts put on the timeline, moved, and read back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIXTURES } from "../check/fixtures.mjs";
import { GRAPHICS, type GraphicType, upgradeProps } from "../src/mgm/registry";
import { type Draft, draftIdOf, draftMarks, partsOf, readDrafts, withDraftId } from "../ui/draftMarkers";
import { exportedAs, readyForNew } from "../ui/identity";
import type { Props } from "../ui/api";

const FPS = 30;
const T = "tl";
/** As they'd be read off the timeline, moved by `by` (frames). */
const onTimeline = (type: GraphicType, props: Props, start: number, by: (part: string) => number | null = () => 0): Draft[] => {
  const g = draftMarks(type, props, "A name", start, false)!;
  return g.marks.flatMap((m) => {
    const put = Math.round(m.at * FPS);
    const shift = by(m.part);
    return shift === null ? [] : [{ id: g.id, check: g.check, part: m.part, at: m.at, put, frame: put + shift, name: m.name }];
  });
};
const placedAt = (props: Props, start: number): Props => ({ ...withDraftId(props), resolveAt: { timeline: T, frame: start * FPS, timed: 1 } });
const read = (type: GraphicType, props: Props, drafts: Draft[]) => {
  const r = readDrafts(type, props, drafts, T, FPS, false);
  assert.equal(r.state, "ok");
  return r as Extract<typeof r, { state: "ok" }>;
};
const list = (FIXTURES as { name: string; type: GraphicType; props: Props }[])
  .filter((f) => GRAPHICS[f.type])
  .map((f) => ({ id: f.name, type: f.type, props: placedAt(upgradeProps(f.type, { ...GRAPHICS[f.type].defaults, ...f.props }), 100) }));
const { resolveAt: _r, ...panel } = placedAt({ ...GRAPHICS.sidePanel.defaults, heading: "Locks", bullets: ["Gates", "Paddles", "Sills"], durationInSeconds: 12 }, 0);
const side = placedAt(panel, 100);

test("every sample graphic: untouched it's the same, and moved whole only its place changes", () => {
  for (const f of list) {
    assert.equal(read(f.type, f.props, onTimeline(f.type, f.props, 100)).props, f.props, f.id);
    const { resolveAt, ...rest } = read(f.type, f.props, onTimeline(f.type, f.props, 100, () => 45)).props;
    const { resolveAt: _was, ...before } = f.props;
    assert.deepEqual(rest, before, f.id);
    assert.equal(resolveAt.frame, 3045, f.id);
  }
});

test("every sample graphic: its end moved, the rest stays where it is", () => {
  const wrong: string[] = [];
  assert.ok(list.length > 100);
  for (const f of list) {
    const was = partsOf(f.type, f.props, false).parts;
    if (was.at(-1)!.part !== "e") continue;
    const r = read(f.type, f.props, onTimeline(f.type, f.props, 100, (p) => (p === "e" ? 60 : 0)));
    const now = partsOf(f.type, r.props, false).parts;
    now.forEach((p, i) => Math.abs(p.at - was[i].at - (p.part === "e" ? 2 : 0)) < 0.06 || wrong.push(`${f.id} (${f.type}) ${p.label}: ${was[i].at} → ${p.at}`));
  }
  assert.deepEqual(wrong, []);
});

test("every sample graphic: its last thing and its end later, the ones before it stay", () => {
  const wrong: string[] = [];
  for (const f of list) {
    const was = partsOf(f.type, f.props, false).parts;
    const last = was.filter((p) => p.part.startsWith("r")).sort((a, b) => a.at - b.at).at(-1);
    if (!last) continue;
    const r = read(f.type, f.props, onTimeline(f.type, f.props, 100, (p) => (p === last.part || p === "e" ? 60 : 0)));
    partsOf(f.type, r.props, false).parts.forEach((p, i) => Math.abs(p.at - was[i].at - (p.part === last.part || p.part === "e" ? 2 : 0)) < 0.06 || wrong.push(`${f.id} (${f.type}) ${p.part} ${p.label}: ${was[i].at} → ${p.at}`));
  }
  assert.deepEqual(wrong, []);
});

test("one line dragged: only it moves", () => {
  const was = partsOf("sidePanel", side, false).parts;
  const r = read("sidePanel", side, onTimeline("sidePanel", side, 100, (p) => (p === "r1" ? 30 : 0)));
  assert.equal(r.moved, 1);
  const now = partsOf("sidePanel", r.props, false).parts;
  now.forEach((p, i) => assert.ok(Math.abs(p.at - was[i].at - (p.part === "r1" ? 1 : 0)) < 0.02, p.label));
  assert.equal(r.props.resolveAt.frame, 3000);
});

test("its start dragged earlier: what's in it stays where it is on the timeline", () => {
  const was = partsOf("sidePanel", side, false).parts;
  const r = read("sidePanel", side, onTimeline("sidePanel", side, 100, (p) => (p === "s" ? -30 : 0)));
  assert.equal(r.props.resolveAt.frame, 2970);
  partsOf("sidePanel", r.props, false).parts.slice(1).forEach((p, i) => assert.ok(Math.abs(p.at - was[i + 1].at - 1) < 0.02, p.label));
});

test("a marker that's gone is named, and goes with the graphic", () => {
  const was = partsOf("sidePanel", side, false).parts;
  const r = read("sidePanel", side, onTimeline("sidePanel", side, 100, (p) => (p === "r1" ? null : 60)));
  assert.deepEqual(r.gone, ["Paddles"]);
  assert.equal(r.props.resolveAt.frame, 3060);
  partsOf("sidePanel", r.props, false).parts.forEach((p, i) => assert.ok(Math.abs(p.at - was[i].at) < 0.02, p.label));
  // One dragged onto it, which is what deletes it: it stays put.
  const over = read("sidePanel", side, onTimeline("sidePanel", side, 100, (p) => (p === "r1" ? null : p === "r0" ? 15 : 0)));
  assert.ok(Math.abs(partsOf("sidePanel", over.props, false).parts[2].at - was[2].at) < 0.02);
});

test("a marker put beside a taken frame still stands for its own time", () => {
  const drafts = onTimeline("sidePanel", side, 100).map((d) => (d.part === "r0" ? { ...d, put: d.put + 2, frame: d.frame + 2 } : d));
  assert.equal(read("sidePanel", side, drafts).props, side);
});

test("changed since, or on another timeline", () => {
  const drafts = onTimeline("sidePanel", side, 100);
  assert.equal(readDrafts("sidePanel", { ...side, bullets: ["Gates", "Paddles"] }, drafts, T, FPS, false).state, "changed");
  assert.equal(readDrafts("sidePanel", side, [], T, FPS, false).state, "changed");
  const r = readDrafts("sidePanel", side, onTimeline("sidePanel", side, 100, () => 30), "other", FPS, false);
  assert.ok(r.state === "ok" && r.props.resolveAt.timeline === "other" && r.props.resolveAt.frame === 3030);
});

test("what comes in after the end is named", () => {
  const r = read("sidePanel", side, onTimeline("sidePanel", side, 100, (p) => (p === "r2" ? 900 : 0)));
  assert.deepEqual(r.late, ["Sills"]);
});

test("whose they are: a cue's, or its own, which the next graphic doesn't have", () => {
  assert.equal(draftIdOf({ fromScript: { set: "s1", cue: "c2", key: "k" } }), "c:s1/c2");
  const mine = withDraftId({ ...GRAPHICS.sidePanel.defaults, bullets: ["Gates"] });
  assert.equal(withDraftId(mine), mine);
  assert.equal(draftIdOf(readyForNew("sidePanel", mine, "x")), null);
  assert.equal(draftIdOf(readyForNew("sidePanel", { ...mine, graphicId: "g" }, "x")), null);
  assert.equal(draftIdOf(exportedAs(mine, "n", false, undefined)), mine.draftId);
});
