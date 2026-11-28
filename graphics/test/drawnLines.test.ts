// The clean hand-drawn circle and drawn arrows (27 Nov 2026): where the circle's arrow runs, and the curve's shape.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { circleArrowEnds, cleanCirclePoints, curvePoints, openHead } from "../src/mgm/extras";

const box = { x: 800, y: 400, w: 200, h: 200 };

describe("the clean circle's arrow", () => {
  test("ends just off the circle's edge, towards the tail", () => {
    const r = circleArrowEnds(box, 0, [400, 500], 20)!;
    assert.deepEqual(r.s, [400, 500]);
    // Straight left of the middle (900, 500): the edge is at 104 px, plus the gap.
    assert.ok(Math.abs(r.e[0] - (900 - 124)) < 0.01 && Math.abs(r.e[1] - 500) < 0.01);
  });
  test("starts at the edge of the words at its tail", () => {
    const r = circleArrowEnds(box, 0, [400, 500], 20, { w: 200, h: 60 })!;
    assert.ok(Math.abs(r.s[0] - (400 + 100 + 16)) < 0.01);
  });
  test("follows a turned, squashed circle", () => {
    const wide = { x: 700, y: 450, w: 400, h: 100 };
    // Unturned, the circle is narrow straight up; turned a quarter, it's wide that way.
    const flat = circleArrowEnds(wide, 0, [900, 100], 0)!;
    const turned = circleArrowEnds(wide, 90, [900, 100], 0)!;
    assert.ok(Math.abs(flat.e[1] - (500 - 52)) < 0.01);
    assert.ok(Math.abs(turned.e[1] - (500 - 208)) < 0.01);
  });
  test("isn't drawn with its tail inside the circle", () => {
    assert.equal(circleArrowEnds(box, 0, [920, 510], 20), null);
  });
});

describe("drawn lines", () => {
  test("a curve runs end to end, bowing to the side its sign says", () => {
    const pts = curvePoints([0, 0], [100, 0], 0.5);
    assert.deepEqual(pts[0], [0, 0]);
    assert.deepEqual(pts[pts.length - 1], [100, 0]);
    assert.ok(pts[20][1] > 5);
    assert.ok(curvePoints([0, 0], [100, 0], -0.5)[20][1] < -5);
    assert.ok(curvePoints([0, 0], [100, 0], 0).every(([, y]) => Math.abs(y) < 1e-9));
  });
  test("an open head points back from the tip", () => {
    const [a, tip, b] = openHead(curvePoints([0, 0], [100, 0], 0), 30);
    assert.deepEqual(tip, [100, 0]);
    assert.ok(a[0] < 100 && b[0] < 100 && Math.sign(a[1]) === -Math.sign(b[1]));
  });
  test("a clean circle goes a little past once round, the same each time for its id", () => {
    const pts = cleanCirclePoints("x", 200, 100);
    assert.deepEqual(pts, cleanCirclePoints("x", 200, 100));
    assert.notDeepEqual(pts, cleanCirclePoints("y", 200, 100));
    // Its ends pass each other but don't meet: the end is further out than the start.
    const r = ([x, y]: number[]) => Math.hypot((x - 100) / 100, (y - 50) / 50);
    assert.ok(r(pts[pts.length - 1]) > r(pts[0]));
    assert.ok(cleanCirclePoints("x", 200, 100, 0.5, 2).length > pts.length * 1.8);
  });
});
