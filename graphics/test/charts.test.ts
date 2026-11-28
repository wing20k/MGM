// The range chart, highlight one, a line across and people (21 Nov 2026): reading the data, the scale, which charts
// time their rows one by one, and how many people are drawn.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { chartLabels, rowsOneByOne } from "../src/mgm/chart";
import { numberOrTimeIn } from "../src/mgm/chartData";
import { minutesText, parseRanges, rangeMiddle, rangeNoteFor, rangeTicks } from "../src/mgm/rangeChart";
import { peopleCount } from "../src/mgm/stats";
import { markKeys } from "../src/mgm/registry";

describe("range chart data", () => {
  test("a label, a note, then the numbers, low to high", () => {
    const [r] = parseRanges("PGT programmes, 1,736 videos, 24, 4, 10.85, 7, 16");
    assert.equal(r.label, "PGT programmes");
    assert.equal(r.note, "1,736 videos");
    assert.deepEqual(r.values, [4, 7, 10.85, 16, 24]);
    assert.equal(rangeMiddle(r), 10.85);
  });

  test("no note, pasted from a spreadsheet, and times as m:ss", () => {
    const rows = parseRanges("Short\t2\t4:30\t6:13\nLong\t1:02:30");
    assert.equal(rows[0].note, "");
    assert.deepEqual(rows[0].values.map((v) => Math.round(v * 100) / 100), [2, 4.5, 6.22]);
    assert.equal(rows[1].values[0], 62.5);
  });

  test("one to five numbers; more are left out, and rows without a number are dropped", () => {
    const rows = parseRanges("A, 1\nB, 1, 2, 3, 4, 5, 6, 7\nC, words only\n\nD, 3, 1");
    assert.deepEqual(rows.map((r) => r.label), ["A", "B", "D"]);
    assert.equal(rows[1].values.length, 5);
    assert.equal(rangeMiddle(rows[2]), null); // two numbers: a bar, no mark
  });

  test("numbers and times", () => {
    assert.equal(numberOrTimeIn("10:51"), 10 + 51 / 60);
    assert.equal(numberOrTimeIn("£1,200"), 1200);
    assert.equal(numberOrTimeIn("videos"), null);
    assert.equal(minutesText(10.85), "10:51");
    assert.equal(minutesText(62.5), "1:02:30");
    assert.equal(minutesText(0.5), "0:30");
  });

  test("the note to start from fits the numbers there are", () => {
    assert.match(rangeNoteFor(parseRanges("A, 1, 2, 3, 4, 5")), /middle half.*middle value/);
    assert.match(rangeNoteFor(parseRanges("A, 1, 2, 3")), /mark is the middle/);
    assert.equal(rangeNoteFor([]), "");
  });

  test("the scale steps are round", () => {
    assert.deepEqual(rangeTicks(0, 30), [0, 5, 10, 15, 20, 25, 30]);
    assert.deepEqual(rangeTicks(0, 40), [0, 10, 20, 30, 40]);
    assert.deepEqual(rangeTicks(0, 25), [0, 5, 10, 15, 20, 25]);
  });
});

describe("rows one by one", () => {
  test("a range chart's rows come one by one unless together is chosen; bars only when chosen", () => {
    assert.equal(rowsOneByOne("range", undefined), true);
    assert.equal(rowsOneByOne("range", "together"), false);
    assert.equal(rowsOneByOne("bar", undefined), false);
    assert.equal(rowsOneByOne(undefined, "oneByOne"), true);
    assert.equal(rowsOneByOne("line", "oneByOne"), false);
  });

  test("Resolve markers time a range chart's rows, by the same keys as bars", () => {
    const props = { charts: [{ chartType: "range", dataText: "A, 1, 2, 3\nB, 2, 3, 4" }] };
    assert.equal(markKeys("chart", props)!.key(1), "chart:0:bar:1");
    assert.equal(markKeys("chart", { ...props, grow: "together" })!.key(1), "chart:0");
  });

  test("a chart's labels, for Highlight: range rows, several series' labels, or plain lines", () => {
    assert.deepEqual(chartLabels({ chartType: "range", dataText: "A, note, 1, 2\nB, 3" }), ["A", "B"]);
    assert.deepEqual(chartLabels({ chartType: "bar", dataText: "Year, Home, Away\n2023, 1, 2\n2024, 3, 4" }), ["2023", "2024"]);
    assert.deepEqual(chartLabels({ chartType: "pie", dataText: "Yes, 60\nNo, 40" }), ["Yes", "No"]);
  });
});

describe("people", () => {
  test("out of up to 100 draws that many; anything else draws ten", () => {
    assert.equal(peopleCount({ outOf: 10 }), 10);
    assert.equal(peopleCount({}), 100);
    assert.equal(peopleCount({ outOf: 1000 }), 10);
    assert.equal(peopleCount({ outOf: 7.5 }), 10);
  });
});

// Short numbers (22 Nov 2026).
import { shortNumber } from "../src/mgm/chart";

test("numbers in short", () => {
  assert.equal(shortNumber(950), "950");
  assert.equal(shortNumber(12400), "12.4k");
  assert.equal(shortNumber(12000), "12k");
  assert.equal(shortNumber(250000), "250k");
  assert.equal(shortNumber(1240000), "1.2m");
  assert.equal(shortNumber(3100000000), "3.1bn");
  assert.equal(shortNumber(999950), "1m"); // not 1,000k
  assert.equal(shortNumber(-4500), "-4.5k");
  assert.equal(shortNumber(0), "0");
});
