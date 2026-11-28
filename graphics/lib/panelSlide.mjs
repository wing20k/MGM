// Sliding the footage with a side panel (21 Nov 2026): where the footage's centre is through the panel's life, as
// keyframes, so the shot moves by half the panel's width in step with the panel's slide in and out, on the same
// curves the app draws the panel with (moves() in src/mgm/shared.tsx: in over 0.6 s ease-out, out over the last
// 0.5 s ease-in).

/** A cubic-bezier easing, as CSS and Remotion's Easing.bezier define it. */
export const bezier = (x1, y1, x2, y2) => {
  const a = (p1, p2) => 1 - 3 * p2 + 3 * p1;
  const b = (p1, p2) => 3 * p2 - 6 * p1;
  const c = (p1) => 3 * p1;
  const at = (t, p1, p2) => ((a(p1, p2) * t + b(p1, p2)) * t + c(p1)) * t;
  const slope = (t, p1, p2) => 3 * a(p1, p2) * t * t + 2 * b(p1, p2) * t + c(p1);
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    // Newton's method, then halving if it doesn't settle.
    let t = x;
    for (let i = 0; i < 8; i++) {
      const s = slope(t, x1, x2);
      if (Math.abs(s) < 1e-7) break;
      const d = at(t, x1, x2) - x;
      if (Math.abs(d) < 1e-9) return at(t, y1, y2);
      t -= d / s;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 60 && hi - lo > 1e-10; i++) {
      const v = at(t, x1, x2);
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return at(t, y1, y2);
  };
};

const EASE_OUT = bezier(0.16, 1, 0.3, 1);
const EASE_IN = bezier(0.7, 0, 0.84, 0);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * The footage's centre X (0–1 of the frame) at each frame of a panel graphic `frames` long at `fps`: from the middle,
 * over by half the panel's `share` away from its `side`, and back. Only the frames where it changes (and those either
 * side), as [seconds, x] from the graphic's start.
 */
export const slideKeys = ({ frames, fps, side, share, animation = "inOut" }) => {
  const hasIn = animation === "inOut" || animation === "in";
  const hasOut = animation === "inOut" || animation === "out";
  const shift = (side === "right" ? -1 : 1) * (share / 2);
  const xs = [];
  for (let f = 0; f < frames; f++) {
    const enter = hasIn ? EASE_OUT(clamp01(f / (0.6 * fps))) : 1;
    const exit = hasOut ? EASE_IN(clamp01((f - (frames - 1 - 0.5 * fps)) / (0.5 * fps))) : 0;
    xs.push(Math.round((0.5 + shift * (enter - exit)) * 1e6) / 1e6);
  }
  return xs.flatMap((x, f) => (f === 0 || f === frames - 1 || x !== xs[f - 1] || x !== xs[f + 1] ? [[Math.round((f / fps) * 1e5) / 1e5, x]] : []));
};
