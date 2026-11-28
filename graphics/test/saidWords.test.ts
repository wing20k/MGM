// Words timed to what's said, a few at a time: how a phrase splits into runs, as subtitles do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { wordRuns } from "../src/mgm/kinetic";

const say = (text: string, gap = 0.3) => text.split(" ").map((t, i) => ({ text: t, at: i * gap }));

test("runs of about five words", () => {
  const runs = wordRuns(say("one two three four five six seven eight nine ten eleven"), 5);
  assert.deepEqual(runs, [[0, 4], [5, 9], [10, 10]]);
});

test("a run ends early at a comma or full stop once it's half full", () => {
  const runs = wordRuns(say("If you are lucky enough to have musicians to conduct, then I encourage you"), 5);
  // "to conduct," ends the second run at the comma, not after "then".
  assert.deepEqual(runs[1], [5, 9]);
  const early = wordRuns(say("Yes, it is a truly interdisciplinary field"), 5);
  assert.deepEqual(early[0], [0, 4]); // "Yes," alone is too short to end a run
});

test("a run ends before a pause", () => {
  const w = say("serve them but also serve yourself");
  w[4].at += 1.5;
  w[5].at += 1.5;
  assert.deepEqual(wordRuns(w, 8), [[0, 3], [4, 5]]);
});
