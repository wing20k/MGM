// Place it on the preview (14 Nov 2026): a dashed box round what the graphic draws, to drag (move)
// or drag by a corner (size, keeping its shape). It snaps to the safe areas and the middle; ⌥ places
// it freely. The box is measured from the player's own drawing, paused where the graphic is in.
import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { PlayerRef } from "../src/engine/Player";
import type { Placed } from "../src/mgm/placed";
import type { Props } from "./api";

// Whether the preview is in Move and size, shared by the Stage card's button and the preview.
let on = false;
const subs = new Set<() => void>();
export const placing = {
  get: () => on,
  set: (v: boolean) => {
    on = v;
    subs.forEach((f) => f());
  },
  sub: (f: () => void) => {
    subs.add(f);
    return () => void subs.delete(f);
  },
};
export const usePlacing = () => useSyncExternalStore(placing.sub, placing.get);

type Box = { l: number; t: number; w: number; h: number };

/** The area the graphic draws in, as fractions of the frame, from the player's own elements. */
const measure = (container: HTMLElement | null): Box | null => {
  const root = container?.matches?.(".mgm-player") ? container : container?.querySelector<HTMLElement>(".mgm-player") ?? null;
  if (!root) return null;
  const R = root.getBoundingClientRect();
  if (!R.width || !R.height) return null;
  let l = Infinity;
  let t = Infinity;
  let r = -Infinity;
  let b = -Infinity;
  const shown = (el: Element) => {
    for (let e: Element | null = el; e && e !== root; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.02) return false;
    }
    return true;
  };
  for (const el of root.querySelectorAll("*")) {
    const rc = el.getBoundingClientRect();
    if (rc.width < 0.5 && rc.height < 0.5) continue;
    // Whole-frame layers hold the graphic; they aren't it.
    if (rc.width >= R.width * 0.9 && rc.height >= R.height * 0.9) continue;
    const tag = el.tagName.toLowerCase();
    const cs = getComputedStyle(el);
    const drawn =
      /^(img|canvas|video|path|rect|circle|ellipse|line|polyline|polygon|text|image)$/.test(tag) ||
      [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()) ||
      !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(cs.backgroundColor) ||
      cs.backgroundImage !== "none" ||
      parseFloat(cs.borderTopWidth) > 0;
    if (!drawn || !shown(el)) continue;
    l = Math.min(l, rc.left);
    t = Math.min(t, rc.top);
    r = Math.max(r, rc.right);
    b = Math.max(b, rc.bottom);
  }
  if (!Number.isFinite(l)) return null;
  const f = (v: number, from: number, size: number) => Math.min(1, Math.max(0, (v - from) / size));
  const box = { l: f(l, R.left, R.width), t: f(t, R.top, R.height), w: 0, h: 0 };
  box.w = f(r, R.left, R.width) - box.l;
  box.h = f(b, R.top, R.height) - box.t;
  return box.w > 0.005 && box.h > 0.005 ? box : null;
};

// Lines it snaps to: action safe (3.5%), title safe (5%) and the middle, across and down.
const LINES = [0.035, 0.05, 0.5, 0.95, 0.965];
const SNAP = 0.01;
/**
 * The nearest line to any of `edges` (a box's start, middle, end), within reach: how far to move, and the line. `more`:
 * other lines to snap to as well, such as other extras' edges and middles (2 Dec 2026).
 */
export const snapTo = (edges: number[], more: number[] = []) => {
  let best: { by: number; line: number } | null = null;
  for (const e of edges)
    for (const line of more.length ? [...LINES, ...more] : LINES) {
      const by = line - e;
      if (Math.abs(by) <= SNAP && (!best || Math.abs(by) < Math.abs(best.by))) best = { by, line };
    }
  return best;
};

/** An angle settled on a near quarter or a multiple of 15°, unless ⌥ is held. */
export const snapAngle = (deg: number, free: boolean) => {
  let d = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (!free) {
    const near = Math.round(d / 15) * 15;
    if (Math.abs(d - near) < 3) d = near;
  }
  return Math.round(d * 10) / 10;
};

// What's being dragged: the box, a corner (size) or the handle (turn), and how things were when it began.
type Drag = { mode: "move" | "size" | "turn"; x: number; y: number; placed: Placed; cx: number; cy: number; w: number; h: number };

export const PlaceEditor: React.FC<{ props: Props; player: React.RefObject<PlayerRef | null>; frames: number; onPatch: (patch: Props) => void }> = ({ props, player, frames, onPatch }) => {
  const [measured, setMeasured] = useState<Box | null>(null);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const layer = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const placed = (props.placed as Placed | null | undefined) ?? null;
  const remeasure = () => setTimeout(() => setMeasured(measure(player.current?.getContainerNode() ?? null)), 120);

  // Paused halfway, where the graphic is in, to measure and move it.
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    p.pause();
    p.seekTo(Math.round(frames * 0.5));
    const t = setTimeout(() => setMeasured(measure(p.getContainerNode())), 250);
    return () => clearTimeout(t);
    // Once, on coming into Move and size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // When the words or settings change, the drawing does: measure again (not while dragging).
  useEffect(() => {
    if (drag.current) return;
    const t = setTimeout(() => setMeasured(measure(player.current?.getContainerNode() ?? null)), 250);
    return () => clearTimeout(t);
  }, [props, player]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && placing.set(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);

  // The box: from the size kept when it was first placed, so it can be drawn turned; else as measured.
  const box = (() => {
    if (placed?.bw && placed.bh) return { cx: placed.ox + placed.x, cy: placed.oy + placed.y, w: placed.bw * placed.scale, h: placed.bh * placed.scale, rot: placed.rot ?? 0 };
    if (!measured) return null;
    return { cx: measured.l + measured.w / 2, cy: measured.t + measured.h / 2, w: measured.w, h: measured.h, rot: placed?.rot ?? 0 };
  })();

  const start = (mode: Drag["mode"]) => (e: React.PointerEvent) => {
    if (!box) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    // Placed for the first time: sized and turned about the middle of what it draws, and that size kept.
    const unscaled = placed ? placed.scale : 1;
    const base: Placed = placed ?? { x: 0, y: 0, scale: 1, ox: box.cx, oy: box.cy };
    drag.current = { mode, x: e.clientX, y: e.clientY, placed: { ...base, bw: base.bw ?? box.w / unscaled, bh: base.bh ?? box.h / unscaled }, cx: box.cx, cy: box.cy, w: box.w, h: box.h };
  };
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const area = layer.current?.getBoundingClientRect();
    if (!d || !area) return;
    const px = (cx: number, cy: number) => ({ x: area.left + cx * area.width, y: area.top + cy * area.height });
    if (d.mode === "move") {
      let cx = d.cx + (e.clientX - d.x) / area.width;
      let cy = d.cy + (e.clientY - d.y) / area.height;
      const g: { x?: number; y?: number } = {};
      // Kept on the frame by its middle; straight, it snaps by its edges too, turned by its middle only.
      cx = Math.min(1, Math.max(0, cx));
      cy = Math.min(1, Math.max(0, cy));
      if (!e.altKey) {
        const straight = !(d.placed.rot ?? 0);
        const sx = snapTo(straight ? [cx - d.w / 2, cx, cx + d.w / 2] : [cx]);
        const sy = snapTo(straight ? [cy - d.h / 2, cy, cy + d.h / 2] : [cy]);
        if (sx) (cx += sx.by), (g.x = sx.line);
        if (sy) (cy += sy.by), (g.y = sy.line);
      }
      setGuides(g);
      onPatch({ placed: { ...d.placed, x: r4(cx - d.placed.ox), y: r4(cy - d.placed.oy) } });
      return;
    }
    const c = px(d.cx, d.cy);
    if (d.mode === "turn") {
      const a0 = Math.atan2(d.y - c.y, d.x - c.x);
      const a1 = Math.atan2(e.clientY - c.y, e.clientX - c.x);
      setGuides({});
      onPatch({ placed: { ...d.placed, rot: snapAngle((d.placed.rot ?? 0) + ((a1 - a0) * 180) / Math.PI, e.altKey) } });
      return;
    }
    // A corner: bigger or smaller about the middle, as far as the pointer is from it.
    const from = Math.hypot(d.x - c.x, d.y - c.y) || 1;
    let scale = Math.min(3, Math.max(0.3, (d.placed.scale * Math.hypot(e.clientX - c.x, e.clientY - c.y)) / from));
    // It settles on its own size when near it.
    if (!e.altKey && Math.abs(scale - 1) < 0.03) scale = 1;
    setGuides({});
    onPatch({ placed: { ...d.placed, scale: Math.round(scale * 1000) / 1000 } });
  };
  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    setGuides({});
    remeasure();
  };

  const pct = (v: number) => `${v * 100}%`;
  return (
    <div ref={layer} className="place-layer" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      {guides.x !== undefined && <div className="place-guide across" style={{ left: pct(guides.x) }} />}
      {guides.y !== undefined && <div className="place-guide down" style={{ top: pct(guides.y) }} />}
      {box ? (
        <div
          className="place-box"
          style={{ left: pct(box.cx - box.w / 2), top: pct(box.cy - box.h / 2), width: pct(box.w), height: pct(box.h), rotate: `${box.rot}deg` }}
          onPointerDown={start("move")}
          title="Drag to move it"
        >
          <span className="place-turn" onPointerDown={start("turn")} title="Drag to turn it (⌥ for any angle)" />
          {(["tl", "tr", "bl", "br"] as const).map((c) => (
            <span key={c} className={`place-corner ${c}`} onPointerDown={start("size")} title="Drag to make it bigger or smaller" />
          ))}
        </div>
      ) : (
        <p className="place-note">Nothing to move at this moment: play to where the graphic is in, then try again.</p>
      )}
    </div>
  );
};
