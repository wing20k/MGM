// A row added to a script's list by hand: every kind can be opened, with its words in it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { GRAPHIC_TYPES, GRAPHICS } from "../src/mgm/registry";
import { askFor, ownRow, ROW_KINDS, type RowKind } from "../ui/ownRow";
import { optionsFor } from "../ui/scriptGraphics";
import { freshSet, stateOf } from "../ui/scriptSet";
import { videosOf } from "../ui/slideSet";

const kinds = ROW_KINDS.flatMap(([, t]) => t);
const first = (k: RowKind, text: string) => optionsFor(ownRow(k, text), null)[0] as { key: string; ask?: string; patch?: Record<string, any> };

test("each kind there is opens as itself, with words or without", () => {
  assert.deepEqual(GRAPHIC_TYPES.filter((t) => !kinds.includes(t)), ["kinetic"]);
  for (const k of kinds) {
    assert.equal(first(k, "Canal locks").key, k, k);
    assert.equal(first(k, "  ").key, k, `${k}, empty`);
    assert.ok(askFor(k).label);
  }
});

test("its words go where they belong", () => {
  assert.deepEqual(first("lowerThird", "Ada Brook\nReader in Waterways").patch, { name: "Ada Brook", line1: "Reader in Waterways", line2: "" });
  assert.deepEqual(first("sidePanel", "Gates\n\n Paddles ").patch!.bullets, ["Gates", "Paddles"]);
  assert.equal(first("chart", "Miles dug").patch!.title, "Miles dug");
  assert.equal(first("custom", "Water filling a chamber").ask, "Water filling a chamber");
  const q = first("quote", "“We moved the hills and never saw the boats” – A navvy").patch!;
  assert.deepEqual([q.quote, q.attribution], ["We moved the hills and never saw the boats", "A navvy"]);
});

test("a note has nothing to open", () => assert.equal(optionsFor(ownRow("note", "Trim the start"), null).length, 0));

test("it's in its video, in a list with nothing else", () => {
  const cue = ownRow("framed", "Canals");
  const s = { ...freshSet("x", []), bare: true as const };
  const [v] = videosOf(s);
  assert.deepEqual(videosOf({ ...s, added: { [v.id]: [cue] } })[0].cues, [cue]);
});

test("opened with nothing in it, it isn't ready", () => {
  const g = (more: object) => ({ key: "chart", type: "chart" as const, props: { ...GRAPHICS.chart.defaults, ...more } });
  assert.equal(stateOf(g({}), [], true), "empty");
  assert.equal(stateOf(g({ charts: [{ chartType: "bar", dataText: "1800\t12\n1830\t40" }] }), [], true), "ready");
});
