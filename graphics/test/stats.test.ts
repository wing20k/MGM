// Stats from an old value to the new (22 Nov 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { statAt } from "../src/mgm/stats";

test("a stat counts from its old value to the new", () => {
  const s = { from: 12, value: 18, label: "" };
  assert.equal(statAt(s, 0), 12);
  assert.equal(statAt(s, 0.5), 15);
  assert.equal(statAt(s, 1), 18);
  assert.equal(statAt({ from: 340, value: 210, label: "" }, 0.5), 275); // down too
  assert.equal(statAt({ value: 18, label: "" }, 0.5), 9); // without one, from nothing as before
});
