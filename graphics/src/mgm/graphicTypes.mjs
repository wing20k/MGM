// The graphic types, with what the server needs to know about each: the label
// that starts its file names and whether it exports as an overlay (ProRes 4444
// with alpha) or full screen (422 HQ). Plain JavaScript, so the server reads the
// same list as the templates (`registry.ts` adds the rest: names, components,
// defaults). A new type goes here first.

/** Full screen straight over footage (quote, stats and charts, 16 Nov 2026). */
const fullOverFootage = (p) => (p?.layout ?? "full") === "full" && p?.backdrop === "footage";
/** Quote and stats choose a layout: anything but full screen is an overlay, and full screen over footage. */
export const layoutIsOverlay = (p) => (p?.layout ?? "full") !== "full" || fullOverFootage(p);
/** Table, timeline and chart are full screen or on a side panel (an overlay). */
export const panelIsOverlay = (p) => p?.layout === "panel";
/** Text over footage is an overlay; on the brand background it's full screen. */
export const framedIsOverlay = (p) => (p?.backdrop ?? "footage") !== "brand";
/** Custom and the Slide Rebuilder: on the brand background they're full screen; over footage, an overlay. */
export const footageIsOverlay = (p) => p?.backdrop === "footage";
/** Chart, table, timeline and flowchart: a side panel, or full screen straight over footage (27 Nov 2026), is an overlay. */
export const panelOrFootageIsOverlay = (p) => panelIsOverlay(p) || (p?.layout !== "panel" && p?.backdrop === "footage");

export const GRAPHIC_KINDS = {
  sidePanel: { fileLabel: "SidePanel", overlay: true },
  popupBox: { fileLabel: "PopupBox", overlay: true },
  lowerThird: { fileLabel: "LowerThird", overlay: true },
  // Slides was the Full-screen slide until 27 Nov 2026: its old exports start FullSlide (OLD_FILE_LABELS).
  fullSlide: { fileLabel: "Slides", overlay: footageIsOverlay },
  quote: { fileLabel: "Quote", overlay: layoutIsOverlay },
  stats: { fileLabel: "Stats", overlay: layoutIsOverlay },
  kinetic: { fileLabel: "Kinetic", overlay: false },
  framed: { fileLabel: "Text", overlay: framedIsOverlay },
  callout: { fileLabel: "Callout", overlay: true },
  chart: { fileLabel: "Chart", overlay: panelOrFootageIsOverlay },
  table: { fileLabel: "Table", overlay: panelOrFootageIsOverlay },
  timeline: { fileLabel: "Timeline", overlay: panelOrFootageIsOverlay },
  flowchart: { fileLabel: "Flowchart", overlay: panelOrFootageIsOverlay },
  eras: { fileLabel: "EraTimeline", overlay: footageIsOverlay },
  carousel: { fileLabel: "Carousel", overlay: footageIsOverlay },
  pictures: { fileLabel: "Pictures", overlay: footageIsOverlay },
  logo: { fileLabel: "Logo", overlay: (p) => p?.place === "corner" },
  rebuilt: { fileLabel: "SlideRebuilder", overlay: (p) => p?.layout === "panel" || footageIsOverlay(p) },
  custom: { fileLabel: "Custom", overlay: footageIsOverlay },
};

/** Labels older exports start with, and their types: Text was Framed, Slides was FullSlide. */
export const OLD_FILE_LABELS = { Framed: "framed", FullSlide: "fullSlide" };

/** Whether this graphic exports as an overlay (ProRes 4444 with alpha). */
export const isOverlay = (type, props) => {
  const o = GRAPHIC_KINDS[type].overlay;
  return typeof o === "function" ? o(props) : o;
};

/**
 * A graphic's side panel, for sliding the footage under it in Resolve (21 Nov 2026): its side and its share of the
 * frame's width, or null if it has none. Every panel slides in and out the same way (`moves()` in shared.tsx).
 */
export const panelOf = (type, p) => {
  if (type === "sidePanel") return p?.backdrop === "footage" ? null : { side: p?.side ?? "left", share: (p?.widthPct ?? 36) / 100 };
  if (p?.layout !== "panel" || !["quote", "stats", "chart", "table", "timeline", "flowchart", "rebuilt"].includes(type)) return null;
  // The Slide Rebuilder keeps its panel between 20% and 100% (frameWidth in rebuilt.tsx).
  const pct = type === "rebuilt" ? Math.min(100, Math.max(20, p?.panelWidthPct ?? 36)) : p?.panelWidthPct ?? 36;
  return { side: p?.side ?? "left", share: pct / 100 };
};
