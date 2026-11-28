// PowerPoint's preset shapes the Slide Rebuilder draws (src/mgm/shapes.tsx), and others
// that look the same. Plain JavaScript, so the slide reader (lib/slide-scene.mjs) uses the
// same list. A shape not here comes in as a plain box.

export const PRESETS = {
  rect: "rect", roundRect: "roundRect", ellipse: "ellipse", triangle: "triangle", rtTriangle: "rtTriangle", diamond: "diamond",
  parallelogram: "parallelogram", trapezoid: "trapezoid", hexagon: "hexagon", octagon: "octagon",
  rightArrow: "rightArrow", leftArrow: "leftArrow", upArrow: "upArrow", downArrow: "downArrow", chevron: "chevron", homePlate: "homePlate",
  flowChartProcess: "rect", flowChartAlternateProcess: "roundRect", flowChartDecision: "diamond", flowChartConnector: "ellipse",
  flowChartInputOutput: "parallelogram", flowChartPreparation: "hexagon", flowChartTerminator: "roundRect", square: "rect", circle: "ellipse",
  round1Rect: "round1Rect", round2SameRect: "round2SameRect", round2DiagRect: "round2DiagRect", snip1Rect: "rect", snip2SameRect: "rect",
  snip2DiagRect: "rect", plaque: "roundRect", flowChartPunchedCard: "rect", flowChartManualOperation: "trapezoid", pentagon: "homePlate",
};

/** Preset shapes that are lines, not areas: they come in with the lines (not yet). */
export const LINES = new Set(["line", "lineInv", "straightConnector1", "bentConnector2", "bentConnector3", "curvedConnector3", "arc"]);

/** The app's shape for a PowerPoint preset name, or null if it's drawn as a plain box. */
export const shapeOf = (prst) => (prst ? (PRESETS[prst] ?? null) : null);

/** A pill (PowerPoint's terminator) is a rounded box with the most rounding. */
export const presetAdj = (prst) => (prst === "flowChartTerminator" ? [0.5] : undefined);
