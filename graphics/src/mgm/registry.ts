// One entry per graphic type. The UI, the Remotion root and the server all
// read this, so a type's id, file-name label, defaults and export format are
// defined once.
import { paletteIdOf } from "./colours";
import React from "react";
import { bulletKey, FullSlide, type FullSlideProps, LowerThird, panelImageKey, PopupBox, SidePanel, slidePlan } from "./templates";
import type { CommonProps } from "./shared";
import { LAYOUT_DEFAULTS } from "./layouts";
import { Quote } from "./quote";
import { Stats } from "./stats";
import { Kinetic } from "./kinetic";
import { CalloutGraphic } from "./calloutGraphic";
import { Framed, isKineticStyle } from "./framed";
import { withPlace } from "./placed";
import { upgradeCallouts, withExtras } from "./extras";
import { type Example, MORE_EXAMPLES } from "./examples.mjs";
import { Chart, chartLabels, type ChartProps, chartSpecs, rowsOneByOne } from "./chart";
import { parseTable, Table, type TableProps, tablesOf } from "./table";
import { Timeline, timelinePoints } from "./timeline";
import { Flowchart, flowSteps } from "./flowchart";
import { Eras } from "./eras";
import { Carousel, carouselPlan, type CarouselProps } from "./carousel";
import { MAX_GRID, Pictures } from "./pictures";
import { Rebuilt } from "./rebuilt";
import { ClipCard } from "./clipCard";
import { Custom } from "./custom";
import { GRAPHIC_KINDS, type GraphicType, isOverlay } from "./graphicTypes.mjs";
import { type ItemTimes, withMarks } from "./beats";

// The list of types, file labels and export formats is in graphicTypes.mjs, shared with the server.
export type { GraphicType };

const common: CommonProps = {
  fps: 30,
  durationInSeconds: 8,
  colour: "midnight",
  backgroundStyle: "gradient",
  textScale: 1,
  assetBase: "",
};

export const GRAPHICS: Record<
  GraphicType,
  {
    label: string;
    fileLabel: string;
    // Overlays export ProRes 4444 with alpha; full-screen exports 422 HQ. Graphics
    // with a choice of layout decide from their props.
    overlay: boolean | ((props: Record<string, any>) => boolean);
    component: React.FC<any>;
    // Settings only: a new graphic starts with no words, data or pictures.
    defaults: Record<string, unknown>;
    // Made-up words and data, for a look-only template's picture, and for Show example.
    example?: Record<string, unknown>;
    exampleButton?: boolean;
  }
> = {
  sidePanel: {
    label: "Side panel",
    ...GRAPHIC_KINDS.sidePanel,
    component: withExtras("sidePanel", SidePanel),
    defaults: {
      ...common,
      durationInSeconds: 10,
      side: "left",
      widthPct: 36,
      heading: "",
      bullets: [],
      bulletStyle: "dash",
      animation: "inOut",
      firstDelay: 0.5,
      stagger: 0.6,
    },
    example: {
      bullets: [
        "Use the model for brainstorming document formats, enterprise questions, or alternative explanations",
        "Ask it to produce multiple versions of an answer for comparison",
        "Use it to translate expert knowledge into clearer language accessible by non-experts",
      ],
    },
    exampleButton: true,
  },
  popupBox: {
    label: "Pop-up box",
    ...GRAPHIC_KINDS.popupBox,
    component: withExtras("popupBox", withPlace("popupBox", PopupBox)),
    defaults: {
      ...common,
      durationInSeconds: 5,
      text: "",
      widthPct: 70,
      heightPct: 20,
      animation: "inOut",
    },
    example: { text: "1. Think of AI as a Collaborator" },
    exampleButton: true,
  },
  lowerThird: {
    label: "Lower third",
    ...GRAPHIC_KINDS.lowerThird,
    component: withExtras("lowerThird", withPlace("lowerThird", LowerThird)),
    defaults: {
      ...common,
      durationInSeconds: 6,
      backgroundStyle: "solid",
      style: "bar",
      side: "left",
      name: "",
      line1: "",
      line2: "",
      widthPct: 56,
      animation: "inOut",
    },
    example: { name: "Name", line1: "Job title", line2: "Organisation" },
    exampleButton: true,
  },
  fullSlide: {
    label: "Slides", // the Full-screen slide until 27 Nov 2026
    ...GRAPHIC_KINDS.fullSlide,
    component: withExtras("fullSlide", FullSlide),
    defaults: {
      ...common,
      colour: "ocean",
      backgroundStyle: "gradient",
      slides: [],
      slideSeconds: 8,
      transition: "fade",
      animation: "inOut",
      callouts: [],
      slowZoom: "off",
    },
  },
  quote: {
    label: "Quote",
    ...GRAPHIC_KINDS.quote,
    component: withExtras("quote", withPlace("quote", Quote)),
    defaults: {
      ...common,
      ...LAYOUT_DEFAULTS,
      quote: "",
      attribution: "",
      role: "",
      marks: "around",
      markSize: 1.6,
      reveal: "whole",
      attributionDelay: 0.4,
      between: 1,
    },
    example: { quote: "A short quote goes here, in the speaker's own words.", attribution: "Name" },
  },
  stats: {
    label: "Stats",
    ...GRAPHIC_KINDS.stats,
    component: withExtras("stats", withPlace("stats", Stats)),
    defaults: {
      ...common,
      ...LAYOUT_DEFAULTS,
      // One to start, as the chart does; Add a stat goes up to three.
      stats: [{ label: "", visual: "ring" }],
      count: "up",
      countSeconds: 2,
      stagger: 0.8,
    },
    example: { stats: [{ value: 18, suffix: "%", label: "less energy used since 2023", visual: "ring" }] },
    exampleButton: true,
  },
  // Now part of Text (below): kept so older exports and templates can still be read and made.
  kinetic: {
    label: "Kinetic text",
    ...GRAPHIC_KINDS.kinetic,
    component: withExtras("kinetic", Kinetic),
    defaults: {
      ...common,
      durationInSeconds: 6,
      text: "",
      style: "words",
      align: "center",
      between: 2,
      animation: "inOut",
    },
    example: { text: "Every great story\nstarts with a *question*" },
  },
  framed: {
    label: "Text",
    ...GRAPHIC_KINDS.framed,
    component: withExtras("framed", withPlace("framed", Framed)),
    defaults: {
      ...common,
      text: "",
      tag: "",
      bar: "",
      between: 1.7,
      barDelay: 0.9,
      backdrop: "footage",
      place: "center",
      mark: "bold",
      animation: "inOut",
    },
    example: {
      text: "Asking the *question*",
      more: [{ text: "Testing the *idea*" }, { text: "The *bigger* picture" }],
      tag: "New",
      bar: "research across the university",
    },
    exampleButton: true,
  },
  callout: {
    label: "Callout",
    ...GRAPHIC_KINDS.callout,
    component: withExtras("callout", CalloutGraphic),
    defaults: { ...common, callouts: [], frameStill: "" },
  },
  chart: {
    label: "Chart",
    ...GRAPHIC_KINDS.chart,
    component: withExtras("chart", withPlace("chart", Chart)),
    defaults: {
      ...common,
      title: "",
      charts: [{ chartType: "bar", dataText: "" }],
      stagger: 0.6,
      showValues: true,
      grow: "together",
      growSeconds: 2,
      reveal: "up",
      revealDelay: 0.3,
      revealSeconds: 1.5,
      animation: "inOut",
      layout: "full", // or "panel"
      side: "left",
      panelWidthPct: 36,
    },
    example: {
      title: "Where our students come from",
      charts: [
        { chartType: "bar", dataText: "Home region, 38\nRest of country, 27\nEurope, 12\nNorth America, 14\nRest of world, 9", suffix: "%" },
      ],
    },
    exampleButton: true,
  },
  table: {
    label: "Table",
    ...GRAPHIC_KINDS.table,
    component: withExtras("table", withPlace("table", Table)),
    defaults: {
      ...common,
      durationInSeconds: 10,
      title: "",
      dataText: "",
      header: true,
      boldFirst: true,
      reveal: "rows",
      stagger: 0.6,
      tableStyle: "lines",
      between: 0.8,
      animation: "inOut",
      layout: "full", // or "panel"
      side: "left",
      panelWidthPct: 36,
    },
    example: {
      title: "Three ways to collect the data",
      dataText: "Method\tWhat it shows\tWatch out for\nSurvey\tHow common something is\tQuestions that lead the answer\nInterviews\tWhy people act as they do\tA small, chosen sample\nObservation\tWhat people actually do\tYour presence changing it",
    },
    exampleButton: true,
  },
  timeline: {
    label: "Timeline",
    ...GRAPHIC_KINDS.timeline,
    component: withExtras("timeline", withPlace("timeline", Timeline)),
    defaults: {
      ...common,
      durationInSeconds: 10,
      title: "",
      points: [{ date: "", label: "" }],
      direction: "across",
      note: "",
      stagger: 0.9,
      between: 0.8,
      colours: "white",
      animation: "inOut",
      layout: "full", // or "panel"
      side: "left",
      panelWidthPct: 36,
    },
    example: {
      title: "How the project grew",
      points: [
        { date: "2019", label: "The project begins" },
        { date: "2021", label: "First results are published" },
        { date: "2023", label: "The findings are tested" },
        { date: "2025", label: "The policy changes" },
      ],
    },
    exampleButton: true,
  },
  flowchart: {
    label: "Flowchart",
    ...GRAPHIC_KINDS.flowchart,
    component: withExtras("flowchart", withPlace("flowchart", Flowchart)),
    defaults: {
      ...common,
      durationInSeconds: 10,
      title: "",
      steps: [{ text: "" }],
      direction: "across",
      play: "build",
      highlight: "moves",
      boxStyle: "solid",
      stagger: 1.2,
      animation: "inOut",
      layout: "full", // or "panel"
      side: "left",
      panelWidthPct: 36,
    },
    example: {
      title: "How a study comes together",
      steps: [
        { text: "Question", note: "What am I asking?" },
        { text: "Design", note: "How will I find out?" },
        { text: "Data and sampling", note: "What will I use?" },
        { text: "Analysis and inference", note: "What may I conclude?" },
      ],
    },
    exampleButton: true,
  },
  eras: {
    label: "Era timeline",
    ...GRAPHIC_KINDS.eras,
    component: withExtras("eras", withPlace("eras", Eras)),
    defaults: {
      ...common,
      durationInSeconds: 10,
      title: "",
      eras: [{ range: "", name: "", events: [{ date: "", label: "" }] }],
      palette: "bright",
      stagger: 0.6,
      between: 0.8,
      animation: "inOut",
    },
    example: {
      title: "How the field developed",
      eras: [
        { range: "1950 > 1980", name: "Early ideas", events: [{ date: "1957", label: "The first theory is published" }, { date: "1966", label: "Funding is cut" }] },
        { range: "1980 > 2000", name: "New methods", events: [{ date: "1985", label: "Networks appear" }, { date: "1997", label: "Models gain a memory" }] },
        { range: "2000 > Today", name: "The modern era", events: [{ date: "2013", label: "Large datasets" }, { date: "2017", label: "A breakthrough paper" }, { date: "2023", label: "In everyday use" }] },
      ],
    },
    exampleButton: true,
  },
  carousel: {
    label: "Carousel",
    ...GRAPHIC_KINDS.carousel,
    component: withExtras("carousel", Carousel),
    defaults: {
      ...common,
      title: "",
      images: [],
      hold: 3,
      turn: 0.8,
      carousel: "row",
      ending: "last",
      slowZoom: false,
      animation: "inOut",
    },
  },
  pictures: {
    label: "Pictures",
    ...GRAPHIC_KINDS.pictures,
    component: withExtras("pictures", Pictures),
    defaults: {
      ...common,
      title: "",
      pictures: [],
      comeIn: "together",
      between: 0.8,
      reveal: "fade",
      revealSeconds: 0.8,
      animation: "inOut",
    },
  },
  rebuilt: {
    label: "Slide Rebuilder",
    ...GRAPHIC_KINDS.rebuilt,
    component: withExtras("rebuilt", Rebuilt),
    defaults: {
      ...common,
      durationInSeconds: 8,
      pieces: [],
      steps: [],
      animation: "inOut",
    },
  },
  clip: {
    label: "Clip card",
    ...GRAPHIC_KINDS.clip,
    component: withExtras("clip", ClipCard),
    defaults: {
      ...common,
      sound: null,
      title: "",
      detail: "",
      pictures: [],
      arrange: "beside",
      meter: true,
      animation: "inOut",
    },
  },
  custom: {
    label: "Custom",
    ...GRAPHIC_KINDS.custom,
    component: withExtras("custom", withPlace("custom", Custom)),
    defaults: {
      ...common,
      durationInSeconds: 6,
      backdrop: "brand",
      freeRein: true, // new ones paint their own scene; older ones (no freeRein) keep the brand-drawn look
      code: "",
      pictures: [],
      animation: "inOut",
    },
  },
};

/** Whether this graphic exports as an overlay (ProRes 4444 with alpha). */
export { isOverlay };

export const GRAPHIC_TYPES = Object.keys(GRAPHICS) as GraphicType[];

// A full-screen slide runs for the sum of its slides' times, and a carousel for
// its images' holds and turns; everything else (and slides saved before
// multi-slide) uses its duration.
export const durationInFrames = (props: Record<string, any> & { durationInSeconds: number; fps: number }) => {
  const starts = props.slideSeconds != null ? slidePlan(props as FullSlideProps).starts : null;
  const seconds = starts ? starts[starts.length - 1] : Array.isArray(props.images) ? carouselPlan(props as CarouselProps).total : props.durationInSeconds;
  return Math.max(1, Math.round(seconds * props.fps));
};

/**
 * Kinetic text is now part of Text. An older Kinetic graphic, export or template opens there:
 * the same style, on the brand background, marked the way it was.
 */
export const asText = (type: GraphicType, props: Record<string, any>): { type: GraphicType; props: Record<string, any> } =>
  type === "kinetic" ? { type: "framed", props: { ...props, style: props.style ?? "words", backdrop: "brand", mark: props.mark ?? "highlight" } } : { type, props };

/**
 * Where the markers dialog's times go in `itemTimes`, for the graphics whose list of things it
 * times (stats, pop-up box lines, the first table's steps, the first chart's bars or the whole
 * chart, a quote's or statement's start): each one's key, and what all their keys start with.
 * The side panel's bullets and images have keys of their own (`bulletKey`, `panelImageKey`).
 */
export const markKeys = (type: GraphicType, props: Record<string, any>): { key: (i: number) => string; prefix: string } | null => {
  if (type === "popupBox") return { key: (i) => `line:${i}`, prefix: "line:" };
  if (type === "stats") return { key: (i) => `stat:${i}`, prefix: "stat:" };
  if (type === "table") return { key: (k) => `table:0:step:${k}`, prefix: "table:0:step:" };
  if (type === "chart") {
    const c: Record<string, any> = { ...props, ...chartSpecs(props as ChartProps)[0] };
    const bars = rowsOneByOne(c.chartType, c.grow);
    return bars ? { key: (i) => `chart:0:bar:${i}`, prefix: "chart:0:bar:" } : { key: () => "chart:0", prefix: "chart:0" };
  }
  if (type === "quote" || type === "framed" || type === "kinetic") return { key: () => "start", prefix: "start" };
  // Pictures: each picture's start; all together, the first's, which the rest follow at no gap.
  if (type === "pictures") return { key: (i) => `pic:${i}`, prefix: "pic:" };
  return null;
};

/**
 * Marker times from before 12 Nov 2026, in lists by position (`bulletTimes`, `revealTimes`,
 * `panelImageTimes`), moved into `itemTimes` under each thing's own key, as `follows` times.
 * Every graphic's component runs it too (below), so an older graphic looks the same however it
 * arrives. Graphics with none are returned as they are.
 */
export const upgradeTimes = (type: GraphicType, props: Record<string, any>) => {
  const { bulletTimes, revealTimes, panelImageTimes } = props;
  if (bulletTimes == null && revealTimes == null && panelImageTimes == null) return props;
  let times: ItemTimes | null | undefined = props.itemTimes;
  if (type === "sidePanel") {
    times = withMarks(times, bulletTimes, bulletKey);
    times = withMarks(times, panelImageTimes, panelImageKey);
  }
  const marks = markKeys(type, props);
  // One time only where there's one thing: the whole chart, or the start.
  if (marks) times = withMarks(times, marks.key(1) === marks.key(0) ? revealTimes?.slice(0, 1) : revealTimes, marks.key);
  const { bulletTimes: _b, revealTimes: _r, panelImageTimes: _p, ...rest } = props;
  return { ...rest, itemTimes: times && Object.keys(times).length ? times : null };
};

// Every graphic draws from its props with older marker times moved into itemTimes, and older callouts
// made extras, in the export and the preview alike.
for (const t of GRAPHIC_TYPES) {
  const Inner = GRAPHICS[t].component;
  const Outer: React.FC<any> = (p) => React.createElement(Inner, upgradeCallouts(t, upgradeTimes(t, p)));
  Outer.displayName = Inner.displayName ?? Inner.name;
  GRAPHICS[t].component = Outer;
}

/** Brings graphics saved by older versions up to the current props. */
export const upgradeProps = (type: GraphicType, input: Record<string, any>) => {
  // Callouts became extras (15 Nov 2026).
  const props = upgradeCallouts(type, upgradeTimes(type, input));
  // Lower thirds made before multiple styles existed keep the classic solid block style.
  if (type === "lowerThird" && props.style === undefined) return { ...props, style: "classic" };
  // Custom graphics made before Free rein drew on the background: they keep doing so.
  if (type === "custom" && props.freeRein === undefined) return { ...props, freeRein: false };
  // MGM 3.x's own brand palette ("standrews") is the Brand palette here, on a chart, each of its charts, or stats.
  const pal = <T extends Record<string, any>>(c: T): T => (c.palette && paletteIdOf(c.palette) !== c.palette ? { ...c, palette: paletteIdOf(c.palette) } : c);
  if (type === "stats") return pal(props);
  // Charts made before there could be several kept one chart's fields at the top.
  if (type === "chart") {
    const p = pal(props.charts?.length ? props : { ...props, charts: chartSpecs(props as ChartProps) });
    return p.charts.some((c: Record<string, any>) => pal(c) !== c) ? { ...p, charts: p.charts.map(pal) } : p;
  }
  // Timelines first kept their points in one box of lines.
  if (type === "timeline") {
    if (props.points || props.pointsText === undefined) return props;
    const { pointsText, ...rest } = props;
    return { ...rest, points: timelinePoints({ pointsText }) };
  }
  if (type !== "fullSlide" || props.slides) return props;
  const { slideImage, fadeOut, ...rest } = props;
  return {
    ...rest,
    slides: slideImage ? [slideImage] : [],
    slideSeconds: props.durationInSeconds,
    animation: fadeOut === false ? "in" : "inOut",
  };
};

/** What the page needs to know about each type, kept here rather than in `type === …` chains. */
export type PageRules = {
  // The words a file name is suggested from (the first four are used).
  name: (p: Record<string, any>) => unknown;
  // What dropping files on the window does.
  drop: string;
  // Its list of pictures, for cropping, adding and deck pictures: the list, its crops, what
  // one's called in the crop editor, and how many it takes.
  pictures?: { list: string; crops: string; noun: "slide" | "image"; max?: number };
  // Whether the Look section has Background and Text size (by its props).
  background: (p: Record<string, any>) => boolean;
  textSize: boolean | ((p: Record<string, any>) => boolean);
  // Why an empty one can't export.
  empty: string;
};

/** Whether the Look section has Text size for this graphic as it is (a full-screen slide: once one is remade from its words). */
export const showsTextSize = (type: GraphicType, p: Record<string, any>) => {
  const t = PAGE_RULES[type].textSize;
  return typeof t === "function" ? t(p) : t;
};

const said2 = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const firstSaid = (list: unknown) => (Array.isArray(list) ? list.map((x) => said2(typeof x === "string" ? x : x?.text)).find(Boolean) : undefined);
const TEXT_DROP = "Drop a .pptx to import its text";
const PAGE: Partial<PageRules> = { drop: TEXT_DROP, background: () => true, textSize: true, empty: "Nothing to export yet: fill in the content first." };
export const NO_PICTURE = "Add an image to export.";
const page = (r: Partial<PageRules> & Pick<PageRules, "name">): PageRules => ({ ...(PAGE as PageRules), ...r });
const overFootage = (p: Record<string, any>) => p.backdrop !== "footage";
// Quote, stats and charts full screen straight over footage have no background to choose.
const fullOnBrand = (p: Record<string, any>) => !((p.layout ?? "full") === "full" && p.backdrop === "footage");
// Table, timeline and flowchart, as charts: full screen or a side panel, and full screen over footage.
const panelOrFullOnBrand = (p: Record<string, any>) => fullOnBrand({ ...p, layout: p.layout === "panel" ? "panel" : "full" });

export const PAGE_RULES: Record<GraphicType, PageRules> = {
  sidePanel: page({
    name: (p) => said2(p.heading) || firstSaid(p.bullets) || firstSaid(p.panelCaptions),
    drop: "Drop images to add them, or a .pptx to import its text",
    pictures: { list: "panelImages", crops: "panelCrops", noun: "image" },
    background: overFootage,
  }),
  popupBox: page({ name: (p) => p.text }),
  lowerThird: page({ name: (p) => p.name || p.line1, drop: "Nothing to drop here", background: () => false }),
  fullSlide: page({ name: () => "slide", drop: "Drop slide images, or a .pptx, Keynote or PDF", pictures: { list: "slides", crops: "crops", noun: "slide" }, textSize: (p) => !!p.slideText?.some((t: { on?: boolean } | null) => t?.on), empty: NO_PICTURE, background: overFootage }),
  quote: page({ name: (p) => `${p.attribution ?? ""} ${p.quote ?? ""}`, background: fullOnBrand }),
  stats: page({ name: (p) => p.stats?.[0]?.label, background: fullOnBrand }),
  kinetic: page({ name: (p) => String(p.text ?? "").replace(/\*/g, "") }),
  callout: page({ name: (p) => firstSaid(p.callouts) || "callout", drop: "Drop a still to draw on", background: () => false, textSize: false }),
  framed: page({ name: (p) => String(p.text ?? "").replace(/\*/g, ""), background: (p) => p.backdrop === "brand" }),
  chart: page({ name: (p) => said2(p.title) || "chart", background: panelOrFullOnBrand, drop: "Drop a .pptx with a chart, or a picture or PDF of one" }),
  table: page({ name: (p) => said2(p.title) || "table", drop: "Drop a .pptx with a table in it", background: panelOrFullOnBrand }),
  timeline: page({ name: (p) => said2(p.title) || "timeline", background: panelOrFullOnBrand }),
  eras: page({ name: (p) => said2(p.title) || "era timeline", background: overFootage }),
  flowchart: page({ name: (p) => said2(p.title) || firstSaid(p.steps) || "flowchart", background: panelOrFullOnBrand }),
  carousel: page({ name: (p) => said2(p.title) || firstSaid(p.captions) || "carousel", drop: "Drop images, or a .pptx, Keynote or PDF", pictures: { list: "images", crops: "crops", noun: "slide" }, empty: NO_PICTURE, background: overFootage }),
  pictures: page({
    name: (p) => said2(p.title) || firstSaid(p.captions) || "pictures",
    drop: "Drop images, or a .pptx, Keynote or PDF",
    pictures: { list: "pictures", crops: "crops", noun: "image", max: MAX_GRID },
    empty: NO_PICTURE,
    background: overFootage,
  }),
  rebuilt: page({ name: (p) => p.pieces?.find((q: { role?: string }) => q.role === "title")?.text || p.pieces?.[0]?.name || "slide", drop: "Drop a .pptx to rebuild one of its slides, or pictures to add as pieces", background: (p) => p.layout === "panel" || overFootage(p) }),
  clip: page({ name: (p) => said2(p.title) || said2(p.sound?.name) || "clip", drop: "Drop a sound or video clip, or a picture for the card", pictures: { list: "pictures", crops: "crops", noun: "image", max: 1 }, empty: "Choose the clip first." }),
  custom: page({ name: (p) => said2(p.title) || said2(p.description) || "custom", drop: "Nothing to drop here: add its pictures and photos in the form", background: overFootage }),
};

/** A file name suggested from a graphic's words: its first four. */
export const suggestedName = (type: GraphicType, p: Record<string, any>) =>
  String(PAGE_RULES[type].name(p) ?? "").trim().split(/\s+/).slice(0, 4).join(" ");

/**
 * The words and pictures of each type: what a template leaves out when it keeps
 * only the look. Keep in step with the props each type has.
 */
const CONTENT_KEYS: Record<GraphicType, string[]> = {
  sidePanel: ["extras", "deckWords", "itemTimes", "heading", "bullets", "bulletTimes", "panelImages", "panelCrops", "panelCaptions", "panelImageTimes", "panelLooks"],
  popupBox: ["extras", "itemTimes", "heading", "text", "revealTimes"],
  lowerThird: ["extras", "itemTimes", "name", "line1", "line2"],
  fullSlide: ["extras", "deckWords", "itemTimes", "slides", "crops", "slideTimes", "slideZooms", "slideFocus", "slideMoves", "callouts", "captions", "looks", "slideWords", "slideText"],
  quote: ["extras", "itemTimes", "quote", "attribution", "role", "more", "revealTimes"],
  stats: ["extras", "itemTimes", "stats", "revealTimes"],
  kinetic: ["extras", "itemTimes", "text", "more", "revealTimes"],
  callout: ["extras", "callouts", "frameStill"],
  framed: ["extras", "itemTimes", "text", "more", "tag", "bar", "eyebrow", "detail", "revealTimes", "closePicture", "closeLine"],
  chart: ["extras", "itemTimes", "title", "charts", "chartType", "dataText", "horizontal", "prefix", "suffix", "decimals", "image", "reveal", "revealTimes"],
  table: ["extras", "itemTimes", "title", "dataText", "heading", "more", "revealTimes"],
  timeline: ["extras", "itemTimes", "title", "points", "pointsText", "note", "heading", "more"],
  eras: ["extras", "itemTimes", "title", "eras"],
  flowchart: ["extras", "itemTimes", "title", "steps"],
  carousel: ["extras", "deckWords", "itemTimes", "title", "images", "crops", "captions", "imageTimes", "callouts", "looks"],
  pictures: ["extras", "deckWords", "itemTimes", "title", "pictures", "crops", "captions", "looks"],
  rebuilt: ["extras", "itemTimes", "pieces", "steps", "aspect", "slideImage", "notes", "leftOut"],
  clip: ["extras", "itemTimes", "sound", "soundFrom", "soundFor", "title", "detail", "pictures", "crops"],
  custom: ["extras", "itemTimes", "title", "description", "heard", "code", "pictures", "photos", "codeSettings"],
};
// A chart's own look, kept per chart when the rest of it is left out.
const CHART_LOOK = ["colours", "chartColour", "palette", "itemColours", "fillStyle", "doughnut", "pieLabels", "pieValues", "panelWidth", "imageScale", "slowZoom", "noShadow"];

/** Props without their words and pictures, for a look-only template. */
export const lookOnly = (type: GraphicType, props: Record<string, any>) => {
  const out = Object.fromEntries(Object.entries(props).filter(([k]) => !CONTENT_KEYS[type].includes(k)));
  if (type === "chart") {
    out.chartLooks = chartSpecs(props as ChartProps).map((c) =>
      Object.fromEntries(Object.entries(c).filter(([k]) => CHART_LOOK.includes(k))),
    );
  }
  return out;
};

/** A look-only template laid over what's there now: the words and pictures stay. */
export const applyLook = (type: GraphicType, current: Record<string, any>, look: Record<string, any>) => {
  const { chartLooks, ...rest } = look;
  const next = { ...current, ...rest };
  for (const k of CONTENT_KEYS[type]) if (k in current) next[k] = current[k];
  if (type === "chart" && Array.isArray(chartLooks)) {
    next.charts = chartSpecs(current as ChartProps).map((c, i) => ({ ...c, ...(chartLooks[i] ?? {}) }));
  }
  return next;
};

/** A graphic's words and pictures, without its settings. */
export const contentOf = (type: GraphicType, props: Record<string, any>) =>
  Object.fromEntries(Object.entries(props).filter(([k, v]) => CONTENT_KEYS[type].includes(k) && v !== undefined));

/** The same settings with other words and pictures. */
export const withContent = (type: GraphicType, props: Record<string, any>, content: Record<string, unknown>) => ({
  ...Object.fromEntries(Object.entries(props).filter(([k]) => !CONTENT_KEYS[type].includes(k))),
  ...content,
});

/**
 * Show me (16 Nov 2026): a graphic's examples, the simplest (its `example`) first, then those showing off more
 * (examples.ts). Only graphics with a Show example button, or more examples, offer any.
 */
export const examplesOf = (type: GraphicType): Example[] => {
  const g = GRAPHICS[type];
  const more = MORE_EXAMPLES[type] ?? [];
  // A graphic with no basic example (Custom) can still have more.
  if (!g.example) return more;
  if (!g.exampleButton && !more.length) return [];
  return [{ name: "The basics", about: "The simplest version, with made-up words.", props: g.example }, ...more];
};

const filled = (v: unknown) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length) && !(typeof v === "object" && !Array.isArray(v) && !Object.keys(v as object).length);

/** Whether one of the type's examples is showing, its words and data untouched (settings may have been changed).
 *  Words or pictures of your own beside it (a Custom photo set) make it yours. */
export const showsExample = (type: GraphicType, props: Record<string, any>) =>
  [GRAPHICS[type].example, ...(MORE_EXAMPLES[type] ?? []).map((x) => x.props)].some((example) => {
    if (!example) return false;
    const words = Object.entries(example).filter(([k]) => CONTENT_KEYS[type].includes(k));
    const own = CONTENT_KEYS[type].filter((k) => !(k in example) && filled(props[k]) && JSON.stringify(props[k]) !== JSON.stringify((GRAPHICS[type].defaults as Record<string, unknown>)[k]));
    return words.length > 0 && !own.length && words.every(([k, v]) => JSON.stringify(props[k]) === JSON.stringify(v));
  });

const said = (v: unknown) => typeof v === "string" && v.trim() !== "";

/** Whether there's anything to show yet: empty graphics can't be exported. */
export const hasContent = (type: GraphicType, p: Record<string, any>): boolean => {
  const more: Record<string, any>[] = p.more ?? [];
  if (type === "sidePanel") return said(p.heading) || (p.bullets ?? []).some(said) || !!p.panelImages?.length;
  if (type === "popupBox") return said(p.heading) || said(p.text);
  if (type === "lowerThird") return said(p.name) || said(p.line1) || said(p.line2);
  if (type === "fullSlide") return !!p.slides?.length || !!p.slideImage;
  if (type === "quote") return said(p.quote) || more.some((m) => said(m.quote));
  if (type === "stats") return (p.stats ?? []).some((s: Record<string, any>) => said(s.label) || Number.isFinite(s.value));
  if (type === "kinetic") return said(p.text) || more.some((m) => said(m.text));
  if (type === "framed") {
    // Only what this kind and style shows: a field from another kind stays out of sight.
    const kind = isKineticStyle(p.style) ? "statement" : p.kind ?? "statement";
    // Items after the first with a kind of their own show whatever the first is.
    if (more.some((m) => m.kind && said(m.text))) return true;
    if (kind === "statement") return said(p.text) || more.some((m) => said(m.text)) || (!isKineticStyle(p.style) && (said(p.tag) || said(p.bar)));
    return said(p.text) || (kind !== "keyTerm" && said(p.eyebrow)) || (kind !== "section" && said(p.detail));
  }
  if (type === "callout") return !!p.callouts?.length || !!p.extras?.length;
  if (type === "chart")
    return chartSpecs(p as ChartProps).some((c) =>
      c.chartType === "stat" ? said(c.label) || Number.isFinite(c.value) : c.chartType === "picture" ? !!c.image : chartLabels(c).length > 0,
    );
  if (type === "table") return tablesOf(p as TableProps).some((t) => parseTable(t.dataText).length > 0);
  if (type === "timeline") {
    const words = (q: Record<string, any>) => said(q.date) || said(q.label);
    return timelinePoints(p as Parameters<typeof timelinePoints>[0]).some(words) || more.some((m) => (m.points ?? []).some(words));
  }
  if (type === "flowchart") return flowSteps(p).length > 0;
  if (type === "eras")
    return (p.eras ?? []).some((e: Record<string, any>) => said(e.range) || said(e.name) || (e.events ?? []).some((v: Record<string, any>) => said(v.date) || said(v.label)));
  if (type === "pictures") return !!p.pictures?.length;
  if (type === "rebuilt") return !!p.pieces?.length;
  if (type === "clip") return !!p.sound;
  if (type === "custom") return !!String(p.code ?? "").trim();
  return !!p.images?.length;
};
