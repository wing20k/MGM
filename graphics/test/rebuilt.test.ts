// The Slide Rebuilder on a side panel: the frame is the panel, and switching to or from it, or a
// new panel width, keeps the pieces' arrangement (src/mgm/rebuilt.tsx).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { frameWidth, piecesAt, refitTo, type RebuiltProps } from "../src/mgm/rebuilt";
import { isOverlay } from "../src/mgm/graphicTypes.mjs";
import { PAGE_RULES } from "../src/mgm/registry";

const full: RebuiltProps = {
  pieces: [
    { id: "a", name: "a", kind: "text", text: "Words", x: 0.1, y: 0.2, w: 0.4, h: 0.1 },
    { id: "b", name: "b", kind: "shape", shape: "rect", lineW: 4, x: 0.6, y: 0.5, w: 0.3, h: 0.4 },
  ],
  steps: [{ id: "s", piece: "a", move: "move", at: 1, to: { x: 0.5, y: 0.5 } }],
} as RebuiltProps;
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.001, `${a} ≈ ${b}`);

describe("the Slide Rebuilder on a side panel", () => {
  test("the frame is the panel's width, 20% to 100%", () => {
    assert.equal(frameWidth({}), 1920);
    assert.equal(frameWidth({ layout: "panel" }), Math.round(1920 * 0.36));
    assert.equal(frameWidth({ layout: "panel", panelWidthPct: 5 }), 384);
  });

  test("it goes over footage with its own background", () => {
    assert.equal(isOverlay("rebuilt", { layout: "panel" }), true);
    assert.equal(isOverlay("rebuilt", {}), false);
    assert.equal(PAGE_RULES.rebuilt.background({ layout: "panel", backdrop: "footage" }), true);
  });

  test("switching scales the pieces to fit the panel's width, centred up and down, keeping their shape", () => {
    const panel = { ...full, layout: "panel" as const, ...refitTo(full, { layout: "panel" }) };
    const fw = frameWidth(panel);
    const k = fw / 1920;
    const [a, b] = panel.pieces!;
    // Same fraction across (the frame narrowed with them); heights shrink by the same amount.
    close(a.x, 0.1);
    close(a.w, 0.4);
    close(a.h, 0.1 * k);
    close(a.y, 0.2 * k + (1 - k) / 2);
    // A piece's shape on screen is kept.
    close((b.w * fw) / (b.h * 1080), (0.3 * 1920) / (0.4 * 1080));
    close(b.lineW!, 4 * k);
    // A step's point moves with them.
    const to = panel.steps![0].to as { x: number; y: number };
    close(to.x, 0.5);
    close(to.y, 0.5);
  });

  test("switching back puts them where they were", () => {
    const panel = { ...full, layout: "panel" as const, ...refitTo(full, { layout: "panel" }) };
    const back = refitTo(panel, { layout: "full" });
    back.pieces!.forEach((q, i) => {
      const was = full.pieces![i];
      for (const k of ["x", "y", "w", "h"] as const) close(q[k], was[k]);
    });
  });

  test("a new panel width keeps each piece's size, centred across", () => {
    const panel = { ...full, layout: "panel" as const, panelWidthPct: 30, ...refitTo(full, { layout: "panel", panelWidthPct: 30 }) };
    const wider = refitTo(panel, { layout: "panel", panelWidthPct: 40 });
    const [w0, w1] = [frameWidth(panel), frameWidth({ layout: "panel", panelWidthPct: 40 })];
    const [a0, a1] = [panel.pieces![0], wider.pieces![0]];
    close(a1.w * w1, a0.w * w0);
    close(a1.h, a0.h);
    close(a1.x * w1, a0.x * w0 + (w1 - w0) / 2);
  });

  test("a piece flying in from the left starts just off the panel, not off the picture", () => {
    const p = { layout: "panel", pieces: [{ id: "a", name: "a", kind: "text", text: "x", x: 0.1, y: 0.1, w: 0.5, h: 0.1 }], steps: [{ id: "s", piece: "a", move: "fly-in", at: 0, from: "right" }] } as RebuiltProps;
    const fw = frameWidth(p);
    const [{ st }] = piecesAt(p, 0);
    assert.ok(st.cx > fw && st.cx < fw + 0.5 * fw, `starts at ${st.cx}, just past the panel's ${fw}`);
  });
});
