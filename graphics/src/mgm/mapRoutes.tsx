// Routes on a map: a plane, ship, train or car (or a dot, an arrow head, or just the line)
// travelling from one place to another. Like pins, each frame they're worked out afresh from
// where their places are on the map, so they stay on them through a zoom. The path is found on
// screen (a curve or a straight line between the two places' points) or along the globe (the
// great circle, its points each put on the map), and the traveller goes along it by distance.
import React from "react";
import { interpolate } from "../engine/index";
import { geoInterpolate } from "d3-geo";
import type { MapRoute, MapTraveller } from "./mapSrc";
import { EASE_IN_OUT } from "./shared";

type XY = [number, number];
type Project = (p: [number, number]) => XY | null;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const ROUTE_BEND = 0.2; // a curve bows by a fifth of its length unless told otherwise
export const ROUTE_WIDTH = 4;
export const ROUTE_SIZE = 56;

/**
 * The route's path on screen as runs of points (a great circle can leave one side of a world
 * map and come in at the other, which splits it). Curves bow north (up) when `bend` is
 * positive: of the two sides of the line, the one higher on screen.
 */
export const routePath = (route: MapRoute, project: Project, width: number): XY[][] => {
  const a = project([route.from.lon, route.from.lat]);
  const b = project([route.to.lon, route.to.lat]);
  if (!a || !b) return [];
  const path = route.path ?? "curve";
  if (path === "great") {
    const at = geoInterpolate([route.from.lon, route.from.lat], [route.to.lon, route.to.lat]);
    const runs: XY[][] = [[]];
    for (let i = 0; i <= 96; i++) {
      const xy = project(at(i / 96) as [number, number]);
      if (!xy) continue;
      const run = runs[runs.length - 1];
      const last = run[run.length - 1];
      if (last && Math.abs(xy[0] - last[0]) > width / 2) runs.push([xy]);
      else run.push(xy);
    }
    return runs.filter((r) => r.length > 1);
  }
  if (path === "straight") return [[a, b]];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return [[a, b]];
  // The side that's up on screen (for a line straight up or down, the left).
  const n: XY = dx > 1e-9 ? [dy / len, -dx / len] : dx < -1e-9 ? [-dy / len, dx / len] : [-1, 0];
  const k = 2 * (route.bend ?? ROUTE_BEND) * len;
  const c: XY = [(a[0] + b[0]) / 2 + n[0] * k, (a[1] + b[1]) / 2 + n[1] * k];
  const pts: XY[] = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const s = 1 - t;
    pts.push([s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]]);
  }
  return [pts];
};

/** The point `p` (0–1) of the way along the runs by distance, the way it's heading, and the runs up to it. */
export const alongPath = (runs: XY[][], p: number) => {
  const lengths = runs.map((r) => r.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - r[i][0], q[1] - r[i][1]), 0));
  const total = lengths.reduce((a, b) => a + b, 0);
  let left = Math.max(0, Math.min(1, p)) * total;
  const drawn: XY[][] = [];
  for (let k = 0; k < runs.length; k++) {
    const r = runs[k];
    const run: XY[] = [r[0]];
    for (let i = 1; i < r.length; i++) {
      const seg = Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
      const angle = Math.atan2(r[i][1] - r[i - 1][1], r[i][0] - r[i - 1][0]);
      if (left <= seg || (k === runs.length - 1 && i === r.length - 1)) {
        const f = seg > 0 ? Math.min(1, left / seg) : 1;
        const at: XY = [r[i - 1][0] + (r[i][0] - r[i - 1][0]) * f, r[i - 1][1] + (r[i][1] - r[i - 1][1]) * f];
        run.push(at);
        drawn.push(run);
        return { at, angle, drawn };
      }
      left -= seg;
      run.push(r[i]);
    }
    drawn.push(run);
  }
  return null;
};

/** How far along it is (0–1) at a moment, eased unless it's told not to be. */
export const routeProgress = (route: MapRoute, seconds: number) => {
  const p = interpolate(seconds, [route.at, route.at + Math.max(route.seconds, 0.01)], [0, 1], clamp);
  return route.ease === false ? p : EASE_IN_OUT(p);
};

// The travellers, seen from above, 100 long and facing right (east), centred on the origin.
// `detail` is drawn darker over the body.
const SHAPES: Record<Exclude<MapTraveller, "dot" | "none">, { body: string; detail?: string }> = {
  plane: {
    body: "M48,0 C48,-4 44,-6 38,-6 L8,-6 L-12,-46 L-22,-46 L-8,-6 L-34,-6 L-42,-18 L-48,-18 L-44,-5 L-46,0 L-44,5 L-48,18 L-42,18 L-34,6 L-8,6 L-22,46 L-12,46 L8,6 L38,6 C44,6 48,4 48,0 Z",
    detail: "M40,-3 C43,-2 43,2 40,3 L36,3 L36,-3 Z",
  },
  ship: {
    body: "M50,0 C42,-10 30,-15 18,-15 L-46,-15 Q-50,-15 -50,-11 L-50,11 Q-50,15 -46,15 L18,15 C30,15 42,10 50,0 Z",
    detail: "M-36,-9 L-16,-9 L-16,9 L-36,9 Z M-10,-9 L6,-9 L6,9 L-10,9 Z M10,-9 L22,-9 L22,9 L10,9 Z",
  },
  train: {
    body: "M50,0 C50,-9 44,-12 36,-12 L-50,-12 L-50,12 L36,12 C44,12 50,9 50,0 Z",
    detail: "M40,-8 C46,-6 46,6 40,8 L34,8 L34,-8 Z M-44,-3 L26,-3 L26,3 L-44,3 Z M-6,-12 L-3,-12 L-3,12 L-6,12 Z",
  },
  car: {
    body: "M-38,-22 L34,-22 Q50,-22 50,-8 L50,8 Q50,22 34,22 L-38,22 Q-50,22 -50,10 L-50,-10 Q-50,-22 -38,-22 Z",
    detail: "M12,-17 L26,-14 L26,14 L12,17 Z M-28,-15 L-38,-13 L-38,13 L-28,15 Z",
  },
  arrow: { body: "M50,0 L-30,-32 L-14,0 L-30,32 Z" },
};

const Traveller: React.FC<{ kind: MapTraveller; at: XY; angle: number; size: number; colour: string; opacity: number; u: number }> = ({ kind, at, angle, size, colour, opacity, u }) => {
  if (kind === "none" || opacity <= 0) return null;
  if (kind === "dot") return <circle cx={at[0]} cy={at[1]} r={size * 0.2} fill={colour} stroke="rgba(255,255,255,0.7)" strokeWidth={size * 0.07} opacity={opacity} />;
  const shape = SHAPES[kind];
  const k = (kind === "arrow" ? size * 0.55 : size) / 100;
  const turn = (angle * 180) / Math.PI;
  return (
    <g opacity={opacity}>
      {/* A soft shadow below and behind, so it reads over busy land. */}
      <path d={shape.body} transform={`translate(${at[0] + 3 * u},${at[1] + 5 * u}) rotate(${turn}) scale(${k})`} fill="rgba(0,0,0,0.3)" />
      <g transform={`translate(${at[0]},${at[1]}) rotate(${turn}) scale(${k})`}>
        <path d={shape.body} fill={colour} stroke="rgba(0,0,0,0.35)" strokeWidth={2.5} strokeLinejoin="round" />
        {shape.detail && <path d={shape.detail} fill="rgba(0,0,0,0.28)" />}
      </g>
    </g>
  );
};

/** One route at a moment, in the map's own pixels. */
export const RouteDraw: React.FC<{ route: MapRoute; seconds: number; project: Project; width: number; u: number }> = ({ route, seconds, project, width, u }) => {
  if (seconds < route.at) return null;
  const runs = routePath(route, project, width);
  const here = runs.length ? alongPath(runs, routeProgress(route, seconds)) : null;
  if (!here) return null;
  const arrived = route.at + route.seconds;
  const gone = route.until != null ? interpolate(seconds, [route.until, route.until + 0.5], [1, 0], clamp) : 1;
  const landed = interpolate(seconds, [arrived, arrived + 0.4], [1, 0], clamp);
  const lineAlpha = gone * (route.stays === false ? landed : 1);
  const travellerAlpha = gone * interpolate(seconds, [route.at, route.at + 0.25], [0, 1], clamp) * (route.parks ? 1 : landed);
  const w = (route.width ?? ROUTE_WIDTH) * u;
  const line = route.line ?? "dashed";
  const colour = route.colour ?? "#ffffff";
  const dash = line === "dashed" ? `${w * 3} ${w * 2.2}` : line === "dotted" ? `0 ${w * 2.4}` : undefined;
  return (
    <g>
      {line !== "none" &&
        lineAlpha > 0 &&
        here.drawn.map((run, i) => (
          <polyline
            key={i}
            points={run.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" ")}
            fill="none"
            stroke={colour}
            strokeWidth={w}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={dash}
            opacity={lineAlpha}
          />
        ))}
      <Traveller kind={route.traveller ?? "plane"} at={here.at} angle={here.angle} size={(route.size ?? ROUTE_SIZE) * u} colour={route.travellerColour ?? colour} opacity={travellerAlpha} u={u} />
    </g>
  );
};
