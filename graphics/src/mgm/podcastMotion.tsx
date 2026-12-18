// What moves on the podcast video's background (18 Dec 2026): soft light, floating shapes, lines drawing themselves,
// waves or a ripple through a field of dots. Each is a pure function of where the frame is in the loop (t, 0 → 1),
// and everything in it repeats a whole number of times per loop, so the last frame leads straight back to the first
// and the background loops without a seam however long the episode is. Drawn in the brand colour's own ink, faint
// enough for quotes to read over it.
import React from "react";
import { inkA } from "./shared";

type Motion = "glow" | "shapes" | "lines" | "waves" | "dots" | "none"; // as PODCAST_MOTIONS in podcastPlan.mjs

const TAU = Math.PI * 2;
const frac = (x: number) => x - Math.floor(x);

/** The same "random" numbers every time, so every frame (and every export) puts the shapes in the same places. */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

type Look = { colour: string; t: number; width: number; height: number; u: number };

const Glow: React.FC<Look> = ({ colour, t, width, height, u }) => {
  const blobs = [
    { cx: 0.22, cy: 0.3, ax: 0.08, ay: 0.06, kx: 1, ky: 1, ph: 0, size: 1100, a: 0.07 },
    { cx: 0.78, cy: 0.72, ax: 0.07, ay: 0.08, kx: 1, ky: 2, ph: 0.35, size: 1300, a: 0.06 },
    { cx: 0.6, cy: 0.18, ax: 0.1, ay: 0.05, kx: 2, ky: 1, ph: 0.7, size: 800, a: 0.05 },
  ];
  return (
    <>
      {blobs.map((b, i) => {
        const x = (b.cx + b.ax * Math.cos(TAU * (t * b.kx + b.ph))) * width;
        const y = (b.cy + b.ay * Math.sin(TAU * (t * b.ky + b.ph))) * height;
        const s = b.size * u * (1 + 0.06 * Math.sin(TAU * (t + b.ph)));
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x - s / 2,
              top: y - s / 2,
              width: s,
              height: s,
              borderRadius: "50%",
              background: `radial-gradient(circle, ${inkA(colour, b.a)} 0%, ${inkA(colour, 0)} 70%)`,
            }}
          />
        );
      })}
    </>
  );
};

// Shapes rise once across the screen per loop (in from below, out at the top), swaying and turning a whole number
// of times. Bigger ones are fainter, as if further off.
const SHAPES = (() => {
  const rand = seeded(11);
  const kinds = ["ring", "disc", "square", "triangle", "plus", "ring", "square", "triangle"] as const;
  return Array.from({ length: 16 }, (_, i) => {
    const size = 50 + rand() * 150;
    return {
      kind: kinds[i % kinds.length],
      x: (i + 0.2 + rand() * 0.6) / 16, // spread across, a little off a strict grid
      y: rand(),
      size,
      sway: 0.01 + rand() * 0.02,
      swayK: 1 + Math.floor(rand() * 2),
      ph: rand(),
      spin: (rand() < 0.5 ? -1 : 1) * (rand() < 0.4 ? 2 : 1),
      rot: rand() * 360,
      a: 0.16 - (size / 200) * 0.09,
    };
  });
})();

const Shapes: React.FC<Look> = ({ colour, t, width, height, u }) => {
  const margin = 220 * u;
  const span = height + margin * 2;
  return (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
      {SHAPES.map((s, i) => {
        const r = (s.size * u) / 2;
        const cx = (s.x + s.sway * Math.sin(TAU * (t * s.swayK + s.ph))) * width;
        const cy = height + margin - frac(s.y + t) * span;
        const line = { fill: "none", stroke: inkA(colour, s.a), strokeWidth: 3 * u, strokeLinejoin: "round" as const };
        const turn = `rotate(${s.rot + 360 * s.spin * t} ${cx} ${cy})`;
        if (s.kind === "disc") return <circle key={i} cx={cx} cy={cy} r={r * 0.6} fill={inkA(colour, s.a * 0.7)} />;
        if (s.kind === "ring") return <circle key={i} cx={cx} cy={cy} r={r} {...line} />;
        if (s.kind === "square") return <rect key={i} x={cx - r * 0.8} y={cy - r * 0.8} width={r * 1.6} height={r * 1.6} rx={r * 0.2} transform={turn} {...line} />;
        if (s.kind === "triangle") {
          const pts = [0, 1, 2].map((k) => `${cx + r * Math.sin((TAU * k) / 3)},${cy - r * Math.cos((TAU * k) / 3)}`).join(" ");
          return <polygon key={i} points={pts} transform={turn} {...line} />;
        }
        const a = r * 0.55;
        return <path key={i} d={`M${cx - a} ${cy}H${cx + a}M${cx} ${cy - a}V${cy + a}`} transform={turn} {...line} strokeLinecap="round" />;
      })}
    </svg>
  );
};

// Gentle curves across the screen, each drawing itself from left to right and then rubbing itself out, twice a
// loop, over a fainter track of itself; the curves sway as they go.
const CURVES = [
  { y: 0.2, amp: 0.05, waves: 1, ph: 0, k: 2, a: 0.14 },
  { y: 0.36, amp: 0.07, waves: 1.5, ph: 0.4, k: 2, a: 0.1 },
  { y: 0.55, amp: 0.04, waves: 2, ph: 0.15, k: 2, a: 0.12 },
  { y: 0.7, amp: 0.06, waves: 1, ph: 0.7, k: 2, a: 0.1 },
  { y: 0.86, amp: 0.05, waves: 1.5, ph: 0.55, k: 2, a: 0.13 },
];

const Lines: React.FC<Look> = ({ colour, t, width, height, u }) => (
  <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
    {CURVES.map((c, i) => {
      const pts = Array.from({ length: 49 }, (_, n) => {
        const x = n / 48;
        const y = c.y + c.amp * Math.sin(TAU * (x * c.waves + c.ph + t)) + 0.015 * Math.sin(TAU * (x * 3 - t));
        return `${(x * 1.1 - 0.05) * width},${y * height}`;
      });
      const d = `M${pts.join("L")}`;
      // pathLength 1 and dashes of 1 on, 1 off: an offset of 1 shows none of it, 0 all of it, −1 none again.
      const offset = 1 - 2 * frac(t * c.k + c.ph);
      return (
        <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={d} stroke={inkA(colour, c.a * 0.3)} strokeWidth={2 * u} />
          <path d={d} stroke={inkA(colour, c.a)} strokeWidth={3.5 * u} pathLength={1} strokeDasharray="1 1" strokeDashoffset={offset} />
        </g>
      );
    })}
  </svg>
);

// Layered waves along the bottom, each rolling sideways a whole number of wavelengths per loop.
const WAVES = [
  { y: 0.62, amp: 0.035, waves: 1, k: 1, a: 0.035 },
  { y: 0.7, amp: 0.03, waves: 2, k: -1, a: 0.03 },
  { y: 0.78, amp: 0.04, waves: 1, k: 2, a: 0.03 },
  { y: 0.87, amp: 0.025, waves: 3, k: -2, a: 0.03 },
];

const Waves: React.FC<Look> = ({ colour, t, width, height, u }) => (
  <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
    {WAVES.map((w, i) => {
      const pts = Array.from({ length: 61 }, (_, n) => {
        const x = n / 60;
        const y = w.y + w.amp * Math.sin(TAU * (x * w.waves - t * w.k + i * 0.23));
        return `${x * width},${y * height}`;
      });
      return (
        <g key={i}>
          <path d={`M0,${height}L${pts.join("L")}L${width},${height}Z`} fill={inkA(colour, w.a)} />
          <path d={`M${pts.join("L")}`} fill="none" stroke={inkA(colour, 0.1)} strokeWidth={2 * u} />
        </g>
      );
    })}
  </svg>
);

// A field of small dots with rings of light spreading through it from the lower left, twice a loop.
const Dots: React.FC<Look> = ({ colour, t, width, height, u }) => {
  const gap = 48 * u;
  const cols = Math.ceil(width / gap) + 1;
  const rows = Math.ceil(height / gap) + 1;
  const from = { x: -0.1 * width, y: 1.15 * height };
  const wave = 700 * u;
  const dots: React.ReactNode[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * gap - gap / 2 + ((width - (cols - 1) * gap) / 2);
      const y = (r + 0.5) * gap - gap / 2 + ((height - (rows - 1) * gap) / 2);
      const d = Math.hypot(x - from.x, y - from.y);
      const lit = Math.pow(Math.max(0, Math.cos(TAU * (d / wave - t * 2))), 6);
      dots.push(<circle key={`${r}-${c}`} cx={x} cy={y} r={(2.4 + 1.6 * lit) * u} fill={inkA(colour, 0.07 + 0.2 * lit)} />);
    }
  return (
    <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
      {dots}
    </svg>
  );
};

const DRAW: Record<Motion, React.FC<Look> | null> = { glow: Glow, shapes: Shapes, lines: Lines, waves: Waves, dots: Dots, none: null };

/** What moves on the background, `t` of the way through its loop. Unknown names get the soft light. */
export const BackgroundMotion: React.FC<Look & { motion?: string }> = ({ motion, ...look }) => {
  const Draw = motion && motion in DRAW ? DRAW[motion as Motion] : Glow;
  return Draw ? <Draw {...look} /> : null;
};
