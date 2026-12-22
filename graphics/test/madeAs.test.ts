import assert from "node:assert/strict";
import { test } from "node:test";
import { gridColumns, picturesLayout } from "../src/mgm/pictures";
import { GRAPHICS, hasContent } from "../src/mgm/registry";
import { madeAs, madeAsOptions, typeOfKey } from "../ui/madeAs";

const fresh = (t: string) => ({ ...(GRAPHICS as any)[t].defaults });
const make = (key: any, type: any, p: any) => madeAs(key, type, p, fresh(typeOfKey(key)), true);

test("pictures keep their crops, captions, background and place whichever way they're shown", () => {
  const p = { ...fresh("pictures"), title: "Boats", pictures: ["a", "b", "c", "d"], crops: [null, { t: 0.1, r: 0, b: 0, l: 0 }, null, null], captions: ["One", null, null, null], colour: "berry", backgroundStyle: "solid", resolveAt: { timeline: "t", frame: 9 } };
  const { now, options } = madeAsOptions("pictures", p)!;
  assert.equal(now, "pictures");
  assert.deepEqual(options.map((o) => o.key), ["fullSlide", "pictures", "grid", "carousel", "sidePanel"]);
  const c = make("carousel", "pictures", p);
  assert.deepEqual([c.images, c.crops, c.captions, c.title], [p.pictures, p.crops, p.captions, "Boats"]);
  assert.deepEqual([c.colour, c.backgroundStyle, c.resolveAt], ["berry", "solid", p.resolveAt]);
  const panel = make("sidePanel", "carousel", c);
  assert.deepEqual([panel.heading, panel.panelImages, panel.panelCaptions], ["Boats", p.pictures, p.captions]);
  assert.deepEqual(make("grid", "sidePanel", panel).pictures, p.pictures);
});

test("a side panel's words become a full screen a line at a time, and come back the same", () => {
  const p = { ...fresh("sidePanel"), heading: "Beds", bullets: ["Sand", "Clay", "Silt"] };
  assert.deepEqual(madeAsOptions("sidePanel", p)!.options.map((o) => o.key), ["sidePanel", "rebuilt", "framed", "quote", "popupBox"]);
  const full = make("rebuilt", "sidePanel", p);
  assert.equal(full.layout, "full");
  assert.equal(full.steps[0].byLine, true);
  const back = make("sidePanel", "rebuilt", full);
  assert.deepEqual([back.heading, back.bullets], ["Beds", ["Sand", "Clay", "Silt"]]);
  for (const o of madeAsOptions("sidePanel", p)!.options) assert.ok(hasContent(typeOfKey(o.key), make(o.key, "sidePanel", p)), o.key);
  assert.equal(madeAsOptions("sidePanel", fresh("sidePanel")), null);
  assert.equal(madeAsOptions("chart", fresh("chart")), null);
});

test("going back to a graphic with the same content keeps its times; changed content doesn't", () => {
  const panel = { ...fresh("sidePanel"), heading: "Beds", bullets: ["Sand", "Clay"], itemTimes: { "bullet:1": { at: 4 } } };
  const full = make("rebuilt", "sidePanel", panel);
  assert.deepEqual(madeAs("sidePanel", "rebuilt", full, panel, false).itemTimes, panel.itemTimes);
  const changed = { ...full, pieces: full.pieces.map((q: any) => (q.name === "text" ? { ...q, text: "Sand\nGravel" } : q)) };
  const next = madeAs("sidePanel", "rebuilt", changed, panel, false);
  assert.deepEqual([next.bullets, next.itemTimes ?? null], [["Sand", "Gravel"], (GRAPHICS.sidePanel.defaults as any).itemTimes ?? null]);
});

test("a grid is near square, inside its area, and filled boxes are one size with pictures cropped to fit", () => {
  assert.deepEqual([2, 3, 4, 5, 6, 9].map((n) => gridColumns(n)), [2, 2, 2, 3, 3, 3]);
  const area = { width: 1600, height: 900, u: 1 };
  const base = { textScale: 1, arrange: "grid", crops: [], captions: [] };
  const wide = { w: 1600, h: 900 };
  const four = picturesLayout({ ...base, pictures: ["a", "b", "c", "d"] } as never, [wide, wide, wide, wide], area);
  assert.equal(four.spots[0].x, four.spots[2].x);
  assert.ok(four.boxes[0].w > 700);
  four.spots.forEach((s, i) => assert.ok(s.x >= -0.01 && s.y >= -0.01 && s.x + four.boxes[i].w <= 1600.01 && s.y + four.boxH <= 900.01));
  const fill = picturesLayout({ ...base, gridFit: "fill", pictures: ["a", "b", "c", "d"] } as never, [wide, { w: 600, h: 900 }, wide, wide], area);
  fill.crops.forEach((c: any, i) => {
    const nat = i === 1 ? { w: 600, h: 900 } : wide;
    const shape = (nat.w * (1 - c.l - c.r)) / (nat.h * (1 - c.t - c.b));
    assert.ok(Math.abs(shape - fill.boxes[i].w / fill.boxes[i].h) < 0.001);
  });
});
