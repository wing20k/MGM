// Drawn shapes in the Slide Rebuilder: boxes, circles, arrows and the like from a deck (or
// SmartArt), drawn as SVG paths, with any words inside them. They keep the deck's own
// colours; the editor can change them. One path is used for the export, the layout editor
// and the chatbot's labelled picture (as a canvas Path2D), so all three match.

export type ShapeId =
  | "custom" // drawn by hand in PowerPoint: its own outline (`path`)
  | "rect" | "roundRect" | "round1Rect" | "round2SameRect" | "round2DiagRect" | "ellipse" | "triangle" | "rtTriangle" | "diamond" | "parallelogram" | "trapezoid"
  | "hexagon" | "octagon" | "rightArrow" | "leftArrow" | "upArrow" | "downArrow" | "chevron" | "homePlate";

export { presetAdj, shapeOf } from "./shapePresets.mjs";

const n = (v: number) => Math.round(v * 100) / 100;

/**
 * A hand-drawn outline, as fractions of its box: move, line, curve (cubic or quadratic),
 * arc (radii as fractions too) and close. Read from the deck's custGeom.
 */
export type PathCmd =
  | { c: "M" | "L"; p: [number, number] }
  | { c: "C"; p: [number, number, number, number, number, number] }
  | { c: "Q"; p: [number, number, number, number] }
  | { c: "A"; r: [number, number]; large: 0 | 1; sweep: 0 | 1; p: [number, number] }
  | { c: "Z" };

/** A hand-drawn outline in a box `w` × `h`. */
export const customPath = (cmds: PathCmd[], w: number, h: number) =>
  cmds
    .map((k) => {
      if (k.c === "Z") return "Z";
      if (k.c === "A") return `A${n(k.r[0] * w)} ${n(k.r[1] * h)} 0 ${k.large} ${k.sweep} ${n(k.p[0] * w)} ${n(k.p[1] * h)}`;
      return `${k.c}${k.p.map((v, i) => n(v * (i % 2 ? h : w))).join(" ")}`;
    })
    .join(" ");

/**
 * The outline of a shape in a box `w` × `h`, as an SVG path. `adj` are PowerPoint's
 * adjustments as fractions (rounding, an arrow's shaft and head), where it has them.
 */
export const shapePath = (shape: ShapeId | undefined, w: number, h: number, adj: number[] = [], path?: PathCmd[]): string => {
  if (shape === "custom" && path?.length) return customPath(path, w, h);
  const ss = Math.min(w, h);
  const a = (i: number, d: number) => (Number.isFinite(adj[i]) ? Math.max(0, adj[i]) : d);
  const poly = (pts: [number, number][]) => `M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join(" L")} Z`;
  switch (shape) {
    case "roundRect": {
      const r = Math.min(ss / 2, a(0, 0.16667) * ss);
      return `M${n(r)} 0 H${n(w - r)} A${n(r)} ${n(r)} 0 0 1 ${n(w)} ${n(r)} V${n(h - r)} A${n(r)} ${n(r)} 0 0 1 ${n(w - r)} ${n(h)} H${n(r)} A${n(r)} ${n(r)} 0 0 1 0 ${n(h - r)} V${n(r)} A${n(r)} ${n(r)} 0 0 1 ${n(r)} 0 Z`;
    }
    case "round1Rect":
    case "round2SameRect":
    case "round2DiagRect": {
      // Corners top-left, top-right, bottom-right, bottom-left, as PowerPoint rounds them.
      const r1 = Math.min(ss / 2, a(0, 0.16667) * ss);
      const r2 = Math.min(ss / 2, a(1, shape === "round2DiagRect" ? 0 : 0) * ss);
      const [tl, tr, br, bl] =
        shape === "round1Rect" ? [0, r1, 0, 0] : shape === "round2SameRect" ? [r1, r1, r2, r2] : [r1, r2, r1, r2];
      const arc = (r: number, x: number, y: number) => (r ? ` A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y)}` : "");
      return `M${n(tl)} 0 H${n(w - tr)}${arc(tr, w, tr)} V${n(h - br)}${arc(br, w - br, h)} H${n(bl)}${arc(bl, 0, h - bl)} V${n(tl)}${arc(tl, tl, 0)} Z`;
    }
    case "ellipse":
      return `M0 ${n(h / 2)} A${n(w / 2)} ${n(h / 2)} 0 1 1 ${n(w)} ${n(h / 2)} A${n(w / 2)} ${n(h / 2)} 0 1 1 0 ${n(h / 2)} Z`;
    case "triangle":
      return poly([[w * a(0, 0.5), 0], [w, h], [0, h]]);
    case "rtTriangle":
      return poly([[0, 0], [w, h], [0, h]]);
    case "diamond":
      return poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
    case "parallelogram": {
      const o = Math.min(w, a(0, 0.25) * ss);
      return poly([[o, 0], [w, 0], [w - o, h], [0, h]]);
    }
    case "trapezoid": {
      const o = Math.min(w / 2, a(0, 0.25) * ss);
      return poly([[0, h], [o, 0], [w - o, 0], [w, h]]);
    }
    case "hexagon": {
      const o = Math.min(w / 2, a(0, 0.25) * ss);
      return poly([[0, h / 2], [o, 0], [w - o, 0], [w, h / 2], [w - o, h], [o, h]]);
    }
    case "octagon": {
      const c = Math.min(ss / 2, a(0, 0.29289) * ss);
      return poly([[c, 0], [w - c, 0], [w, c], [w, h - c], [w - c, h], [c, h], [0, h - c], [0, c]]);
    }
    case "rightArrow":
    case "leftArrow": {
      const t = h * Math.min(1, a(0, 0.5));
      const hd = Math.min(w, a(1, 0.5) * ss);
      const pts: [number, number][] = [[0, (h - t) / 2], [w - hd, (h - t) / 2], [w - hd, 0], [w, h / 2], [w - hd, h], [w - hd, (h + t) / 2], [0, (h + t) / 2]];
      return poly(shape === "rightArrow" ? pts : pts.map(([x, y]) => [w - x, y]));
    }
    case "downArrow":
    case "upArrow": {
      const t = w * Math.min(1, a(0, 0.5));
      const hd = Math.min(h, a(1, 0.5) * ss);
      const pts: [number, number][] = [[(w - t) / 2, 0], [(w + t) / 2, 0], [(w + t) / 2, h - hd], [w, h - hd], [w / 2, h], [0, h - hd], [(w - t) / 2, h - hd]];
      return poly(shape === "downArrow" ? pts : pts.map(([x, y]) => [x, h - y]));
    }
    case "chevron": {
      const d = Math.min(w, a(0, 0.5) * ss);
      return poly([[0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h], [d, h / 2]]);
    }
    case "homePlate": {
      const d = Math.min(w, a(0, 0.5) * ss);
      return poly([[0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h]]);
    }
    default:
      return poly([[0, 0], [w, 0], [w, h], [0, h]]);
  }
};

/**
 * Where words go inside a shape (pixels in from each side of its box), so they stay in its
 * body: clear of a chevron's notch and point, inside a circle or diamond, along an arrow's shaft.
 */
export const wordsInset = (shape: ShapeId | undefined, w: number, h: number, adj: number[] = []) => {
  const ss = Math.min(w, h);
  const a = (i: number, d: number) => (Number.isFinite(adj[i]) ? Math.max(0, adj[i]) : d);
  switch (shape) {
    case "ellipse":
      return { l: w * 0.146, r: w * 0.146, t: h * 0.146, b: h * 0.146 };
    case "diamond":
      return { l: w * 0.25, r: w * 0.25, t: h * 0.25, b: h * 0.25 };
    case "triangle":
      return { l: w * 0.25, r: w * 0.25, t: h * 0.5, b: 0 };
    case "chevron": {
      const d = Math.min(w, a(0, 0.5) * ss);
      return { l: d, r: d, t: 0, b: 0 };
    }
    case "homePlate":
      return { l: 0, r: Math.min(w, a(0, 0.5) * ss), t: 0, b: 0 };
    case "rightArrow":
    case "leftArrow": {
      const t = h * Math.min(1, a(0, 0.5));
      const hd = Math.min(w, a(1, 0.5) * ss);
      return { l: shape === "leftArrow" ? hd : 0, r: shape === "rightArrow" ? hd : 0, t: (h - t) / 2, b: (h - t) / 2 };
    }
    case "upArrow":
    case "downArrow": {
      const t = w * Math.min(1, a(0, 0.5));
      const hd = Math.min(h, a(1, 0.5) * ss);
      return { l: (w - t) / 2, r: (w - t) / 2, t: shape === "upArrow" ? hd : 0, b: shape === "downArrow" ? hd : 0 };
    }
    default:
      return { l: 0, r: 0, t: 0, b: 0 };
  }
};

/** The shapes' names in the form. */
export const SHAPE_LABEL: Record<ShapeId, string> = {
  custom: "drawn shape",
  rect: "box",
  round1Rect: "rounded box",
  round2SameRect: "rounded box",
  round2DiagRect: "rounded box", roundRect: "rounded box", ellipse: "circle", triangle: "triangle", rtTriangle: "triangle", diamond: "diamond",
  parallelogram: "slanted box", trapezoid: "trapezoid", hexagon: "hexagon", octagon: "octagon", rightArrow: "arrow", leftArrow: "arrow",
  upArrow: "arrow", downArrow: "arrow", chevron: "chevron", homePlate: "arrow box",
};
