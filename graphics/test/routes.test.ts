// Routes on maps (src/mgm/mapRoutes.tsx): the path, going along it, and staying on its places.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { pointOfPlace } from "../src/mgm/map";
import { alongPath, routePath, routeProgress } from "../src/mgm/mapRoutes";
import { type MapRoute, mapSeconds, type MapSpec } from "../src/mgm/mapSrc";

const W = 1600;
const H = 900;
// A plain world map for the shapes of paths: longitude across, latitude up.
const flat = (p: [number, number]): [number, number] => [((p[0] + 180) / 360) * W, ((90 - p[1]) / 180) * H];
const route = (r: Partial<MapRoute>): MapRoute => ({ from: { lon: -3.2, lat: 55.95, name: "Edinburgh" }, to: { lon: 12.5, lat: 41.9, name: "Rome" }, at: 1, seconds: 3, ...r });
const last = <T,>(list: T[]) => list[list.length - 1];
const near = (a: number[], b: number[], by = 0.01) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < by, `${a} vs ${b}`);

describe("a route's path", () => {
  test("starts and ends on its places, whatever its path", () => {
    for (const path of ["curve", "straight", "great"] as const) {
      const runs = routePath(route({ path }), flat, W);
      near(runs[0][0], flat([-3.2, 55.95]));
      near(last(last(runs)), flat([12.5, 41.9]));
    }
  });

  test("a curve bows north (up) unless it's bent the other way", () => {
    const mid = (bend?: number) => routePath(route({ bend }), flat, W)[0][24];
    const chord = (flat([-3.2, 55.95])[1] + flat([12.5, 41.9])[1]) / 2;
    assert.ok(mid()[1] < chord - 10, "default bows up");
    assert.ok(mid(-0.2)[1] > chord + 10, "negative bows down");
    // Going west, it still bows up.
    const west = routePath(route({ from: { lon: 12.5, lat: 41.9 }, to: { lon: -3.2, lat: 55.95 } }), flat, W)[0][24];
    assert.ok(west[1] < chord - 10);
  });

  test("a great circle across the Pacific splits where it leaves one side and comes in at the other", () => {
    const runs = routePath(route({ path: "great", from: { lon: -74, lat: 40.7 }, to: { lon: 151.2, lat: -33.9 } }), flat, W);
    assert.equal(runs.length, 2);
    // Along it, nothing jumps across the map.
    for (const r of runs) for (let i = 1; i < r.length; i++) assert.ok(Math.abs(r[i][0] - r[i - 1][0]) < W / 2);
  });
});

describe("going along it", () => {
  test("by distance, facing the way it goes", () => {
    const runs = [[[0, 0], [100, 0]]] as [number, number][][];
    near(alongPath(runs, 0)!.at, [0, 0]);
    near(alongPath(runs, 0.5)!.at, [50, 0]);
    near(alongPath(runs, 1)!.at, [100, 0]);
    assert.equal(alongPath(runs, 0.5)!.angle, 0);
    assert.equal(alongPath([[[0, 0], [0, 100]]], 0.5)!.angle, Math.PI / 2);
    // What's drawn is the line up to it.
    assert.deepEqual(alongPath(runs, 0.5)!.drawn, [[[0, 0], [50, 0]]]);
  });

  test("across a split, the drawn line is in two runs", () => {
    const runs = [[[0, 0], [100, 0]], [[500, 0], [600, 0]]] as [number, number][][];
    const r = alongPath(runs, 0.75)!;
    near(r.at, [550, 0]);
    assert.equal(r.drawn.length, 2);
  });

  test("eased, or at one speed", () => {
    const r = route({ at: 1, seconds: 4 });
    assert.equal(routeProgress(r, 0), 0);
    assert.equal(routeProgress(r, 5), 1);
    assert.ok(routeProgress(r, 1.5) < 0.125, "eased: slow to start");
    assert.equal(routeProgress({ ...r, ease: false }, 2), 0.25);
  });
});

describe("routes on a map", () => {
  const spec: MapSpec = {
    shots: [{ frame: "world", at: 0, name: "World" }, { frame: [-12, 35, 33, 62], at: 4, move: 3, name: "Europe" }],
    groups: [],
    marks: [],
    routes: [route({ at: 2, seconds: 5 })],
  };

  test("its ends sit on the places through a zoom, as pins do", () => {
    for (const t of [0, 1.5, 2.5, 3.2, 4, 6]) {
      const project = (p: [number, number]) => pointOfPlace(spec, t, W, H, p[0], p[1]);
      const runs = routePath(spec.routes![0], project, W);
      near(runs[0][0], pointOfPlace(spec, t, W, H, -3.2, 55.95)!);
      near(last(last(runs)), pointOfPlace(spec, t, W, H, 12.5, 41.9)!);
    }
  });

  test("the map lasts until the last route arrives; a map with none is as it was", () => {
    assert.equal(mapSeconds(spec), 7);
    assert.equal(mapSeconds({ ...spec, routes: undefined }), 4);
  });
});
