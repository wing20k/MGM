// Edit in Slide Rebuilder on Slides (2 Dec 2026): a slide from a deck comes across taken apart, its pieces where the
// slide shows them, in place of its picture; other slides stay pictures.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fullSlideAsRebuilt, type SlideScene } from "../src/mgm/asRebuilt";
import type { FullSlideProps } from "../src/mgm/templates";

const slides = (n: number) => Array.from({ length: n }, (_, i) => `/uploads/deck-0123456789ab-${i + 1}.png`);
const base = (n: number, more: Partial<FullSlideProps> = {}): FullSlideProps =>
  ({ colour: "ocean", textScale: 1, durationInSeconds: 16, fps: 30, slides: slides(n), slideSeconds: 8, transition: "fade", animation: "inOut", ...more }) as FullSlideProps;
const scene: SlideScene = {
  aspect: 16 / 9,
  pieces: [
    { kind: "text", name: "title", text: "A title", x: 0.1, y: 0.1, w: 0.8, h: 0.15, group: "item-1" },
    { kind: "shape", name: "box", shape: "rect", fill: "#123456", lineW: 4, x: 0.1, y: 0.4, w: 0.3, h: 0.3 },
    { kind: "picture", name: "photo", src: "/uploads/p.png", x: 0.9, y: 0.8, w: 0.1, h: 0.2 },
  ],
};

describe("a deck slide taken apart", () => {
  test("its pieces in place of its picture, inside the slide's place", () => {
    const copy = fullSlideAsRebuilt(base(2), [{ w: 1920, h: 1080 }, { w: 1920, h: 1080 }], undefined, [scene, null]);
    const names = (copy.pieces ?? []).map((p) => p.name);
    assert.ok(names.includes("slide-1-title") && names.includes("slide-1-box") && names.includes("slide-1-photo"));
    assert.ok(!names.includes("slide-1"), "slide 1's picture is replaced");
    assert.ok(names.includes("slide-2"), "slide 2 stays a picture");
    // The slide area is 83.5% wide from 7.4%; a 16:9 slide fits it by its height.
    const title = copy.pieces!.find((p) => p.name === "slide-1-title")!;
    const area = { x: 0.074, y: 0.073, w: 0.835, h: 0.828 };
    assert.ok(title.x > area.x && title.x + title.w < area.x + area.w);
    assert.ok(title.y > area.y && title.y + title.h < area.y + area.h);
    assert.equal(title.group, "slide-1-item-1");
    // Outlines in pixels shrink with the slide.
    const box = copy.pieces!.find((p) => p.name === "slide-1-box")!;
    assert.ok(box.lineW! < 4 && box.lineW! > 2);
    // Each piece comes and goes as the slide does: the second slide fades in over the first, which then goes.
    const steps = (copy.steps ?? []).filter((s) => s.piece === title.id);
    assert.ok(steps.some((s) => s.move === "disappear" || s.move === "fade-out"));
  });

  test("a crop keeps only what's in it, stretched to fill the slide's place", () => {
    const cropped = base(1, { crops: [{ l: 0, t: 0, r: 0, b: 0.5 }] });
    const copy = fullSlideAsRebuilt(cropped, [{ w: 1920, h: 1080 }], undefined, [scene]);
    const names = (copy.pieces ?? []).map((p) => p.name);
    assert.ok(names.includes("slide-1-title"));
    assert.ok(names.includes("slide-1-box"), "the box starts inside the top half");
    assert.ok(!names.includes("slide-1-photo"), "the photo is in the cropped-away half");
  });

  test("no scene: the slide is its picture, as before", () => {
    const copy = fullSlideAsRebuilt(base(1), [{ w: 1920, h: 1080 }]);
    assert.deepEqual((copy.pieces ?? []).map((p) => p.name), ["slide-1"]);
  });
});
