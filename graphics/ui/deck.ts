// What comes in from decks (slides, charts, tables, builds) and how it turns into
// a graphic's props. No React here: the pickers are in DeckPickers.tsx.

import { MAX_STATEMENTS } from "../src/mgm/kinetic";
import type { GraphicType } from "../src/mgm/registry";
import { type ChartProps, type ChartSpec, chartSpecs, type Point } from "../src/mgm/chart";
import type { Stat } from "../src/mgm/stats";
import type { Extra } from "../src/mgm/extras";
import { parsePoints } from "../src/mgm/timeline";
import { BUILD_FIRST, BUILD_GAP, buildReveals, buildSeconds, type Reveal, type SlideBuilds } from "./builds";
import { DATE } from "./suggest";
import { newId, type Props } from "./api";

type Area = { x: number; y: number; w: number; h: number };
// A .pptx slide's paragraphs; for text reveals, where its pictures, charts and tables
// and its text boxes are (fractions of the slide), and how many paragraphs are outside
// the charts and tables. Servers before 3.1 send only the paragraphs.
export type Slide = { n: number; lines: string[]; levels?: number[]; pictures?: Area[]; shapes?: Area[]; textBoxes?: (Area & { title?: boolean; paras?: { text: string; bullet?: boolean | null }[] })[]; textLines?: number };
// A real chart found in a .pptx, with its numbers (see lib/pptx.mjs).
export type DeckChart = { slide: number; kind: "bar" | "line" | "pie"; horizontal: boolean; doughnut?: boolean; title: string; series: string; seriesCount: number; percent: boolean; points: Point[]; names?: string[]; rows?: { label: string; values: (number | null)[] }[] };
export type DeckSlide = { n: number; url: string };
export type RecentDeck = { name: string; file: string; at: number };
// A real table in a deck: its slide, the slide's title and the rows of cell text.
export type DeckTable = { slide: number; title: string; rows: string[][] };
export const tableText = (rows: string[][]) => rows.map((r) => r.join("\t")).join("\n");
// How slides with builds come in: reveals over the finished slide, a slide per
// build step, or the finished slide alone. `fallback` is for slides reveals can't do.
export type BuildMode = "reveals" | "steps" | "final";
export type Deck = {
  slides: DeckSlide[];
  picked: number[];
  // By slide number; null while they're being worked out. Slides without builds aren't listed.
  builds: Record<number, SlideBuilds> | null;
  buildsNote?: string;
  as: BuildMode;
  fallback: Exclude<BuildMode, "reveals">;
  // Reveals for each slide's text (bullets, paragraphs), by slide number; null while being found.
  text: Record<number, Reveal[]> | null;
  // Whether slides without builds get them.
  textAs: "none" | "reveals";
  // Each slide's own words, by slide number, from a .pptx: kept on the slides for timing them to what's said.
  words?: Record<number, string>;
  // Slides to come in with a slow zoom (picked from a suggestion).
  zoomed: number[];
  // A .pptx keeps each picture on a slide separately: the file (to read them from)
  // and how many each slide has, by slide number (null while being counted).
  file?: File;
  pictures?: Record<number, { total: number; decoration: number }> | null;
};

/** A picture taken out of a .pptx slide (see lib/slide-pictures.mjs). */
export type SlidePicture = {
  url: string;
  name: string;
  alt: string;
  place: { x: number; y: number; w: number; h: number } | null;
  crop: { t: number; r: number; b: number; l: number } | null;
  decoration: boolean;
  why: string | null;
  notes?: string; // its slide's notes
  slide?: number; // when pictures from several slides are shown together
};

/**
 * Several slides' pictures as one list, in slide order. The same picture with the
 * same crop on a later slide is left out, counted in `repeats`. A slide's only
 * picture isn't decoration for filling the slide: that slide was picked for it.
 */
export const combinePictures = (slides: { n: number; pictures: SlidePicture[]; skipped: { name: string; why: string }[]; notes?: string }[]) => {
  const seen = new Set<string>();
  const pictures: SlidePicture[] = [];
  let repeats = 0;
  for (const { n, pictures: list, notes } of slides) {
    for (const p of list) {
      const key = `${p.url}|${JSON.stringify(p.crop)}`;
      if (seen.has(key)) repeats++;
      else {
        seen.add(key);
        const fills = list.length === 1 && p.why?.startsWith("fills");
        pictures.push({ ...p, slide: n, notes, ...(fills ? { decoration: false, why: null } : {}) });
      }
    }
  }
  const skipped = slides.flatMap(({ n, skipped: list }) => list.map((s) => ({ ...s, name: `slide ${n}, ${s.name}` })));
  return { pictures, skipped, repeats };
};

// Strip leading "-", "•" etc. from imported lines; the template draws its own markers.
export const cleanLine = (l: string) => l.replace(/^\s*[-–—•*▪●◦]\s*/, "");

/** A slide's lines → that graphic's props, as when picking the slide on its tab. */
export const slideProps = (t: GraphicType, raw: string[]): { patch: Props; error?: undefined } | { patch?: undefined; error: string } => {
  const lines = raw.map(cleanLine).filter(Boolean);
  if (t === "popupBox") return { patch: { text: lines[0] ?? "" } };
  // One statement per line, up to the most it can hold.
  if (t === "framed") return { patch: { text: lines[0] ?? "", more: lines.slice(1, MAX_STATEMENTS).map((text) => ({ text })) } };
  if (t === "quote") {
    // A last line starting with a dash is the attribution.
    const last = raw[raw.length - 1] ?? "";
    const attributed = raw.length > 1 && /^\s*[-–—]/.test(last);
    return {
      patch: {
        quote: (attributed ? raw.slice(0, -1) : raw).join(" "),
        ...(attributed ? { attribution: last.replace(/^\s*[-–—]\s*/, "") } : {}),
      },
    };
  }
  if (t === "stats") {
    // Lines that start with a number ("18% less energy") become stats.
    const found = lines
      .map((l) => l.match(/^\s*([£$€]?)\s*(-?[\d,]*\.?\d+)\s*(%|k|m|bn)?\s+(.+)$/i))
      .filter((m): m is RegExpMatchArray => m !== null)
      .slice(0, 3)
      .map((m): Stat => {
        const decimals = (m[2].split(".")[1] ?? "").length;
        return { prefix: m[1], value: Number(m[2].replace(/,/g, "")), decimals, suffix: m[3] ?? "", label: m[4], visual: m[3] === "%" ? "ring" : "none" };
      });
    return found.length ? { patch: { stats: found } } : { error: "No lines on that slide start with a number." };
  }
  if (t === "timeline" || t === "eras") {
    // Lines starting with a date become points; a date on its own takes the next line as its label.
    const points: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const m = l.match(/^((?:c\.\s*)?\d{3,4}s?(?:\s*[–—-]\s*\d{2,4}s?)?)[,:.]?\s+(\D.*)$/);
      if (DATE.test(l) && lines[i + 1] && !DATE.test(lines[i + 1])) points.push(`${l} | ${lines[++i]}`);
      else if (m) points.push(`${m[1]} | ${m[2]}`);
    }
    if (!points.length) return { error: "No lines on that slide start with a date." };
    const parsed = parsePoints(points.join("\n"));
    // An era timeline gets them as one era's events, to split into eras in the form.
    if (t === "eras") return { patch: { eras: [{ range: "", name: "", events: parsed.map((q) => ({ date: q.date, label: q.label })) }], itemColours: undefined } };
    return { patch: { points: parsed, pointsText: undefined, itemColours: undefined } };
  }
  // A slide's first line is nearly always its title.
  return { patch: { heading: lines[0] ?? "", bullets: lines.slice(1) } };
};

/** A real chart from a deck → the chart graphic's props, into chart `target`. */
export const chartFromDeck = (p: ChartProps, target: number, c: DeckChart): Props => {
  const specs = chartSpecs(p);
  const spec = specs[target] ?? {};
  const title = c.title || c.series || "";
  const patch: Partial<ChartSpec> = {
    chartType: c.kind === "line" ? "line" : c.kind === "pie" ? "pie" : "bar",
    horizontal: c.kind === "bar" && c.horizontal,
    doughnut: c.kind === "pie" && !!c.doughnut,
    // Bars and lines with several series bring them all, as a table with their names on the first line (tabs, so a
    // comma in a name or label stays); a pie, and older readings, the first.
    dataText:
      c.kind !== "pie" && c.names && c.names.length > 1 && c.rows?.length
        ? [["", ...c.names].join("\t"), ...c.rows.map((r) => [r.label, ...r.values.map((v) => (v === null ? "" : String(v)))].join("\t"))].join("\n")
        : c.points.map((pt) => `${pt.label}, ${pt.value}`).join("\n"),
    // With one chart its title is the main title; with more, each has its own.
    ...(specs.length > 1 ? { title } : {}),
    // Percentages get a %; anything else loses one left from before.
    ...(c.percent ? { suffix: "%", prefix: "" } : spec.suffix === "%" ? { suffix: "" } : {}),
  };
  return { charts: specs.map((x, k) => (k === target ? { ...x, ...patch } : x)), ...(specs.length === 1 ? { title } : {}) };
};

/** How a picked slide comes in, from the picker's choices and what its builds allow. */
export const buildMode = (d: Deck, n: number): BuildMode => {
  const b = d.builds?.[n];
  if (!b) return "final";
  return b.kind === "steps" && d.as === "reveals" ? d.fallback : d.as;
};

/** The full-screen slide's props with the deck's picked slides added at the end, in deck order. */
export const withPickedSlides = (p: Props, deck: Deck): Props => {
  const slides = [...(p.slides ?? [])];
  const extras: Extra[] = [...(p.extras ?? [])];
  const times: (number | null)[] = [...(p.slideTimes ?? [])];
  const zooms: (string | null)[] = [...(p.slideZooms ?? [])];
  const words: (string | null)[] = [...(p.slideWords ?? [])];
  const said = (i: number, w: string | undefined) => {
    if (!w) return;
    while (words.length < i) words.push(null);
    words[i] = w;
  };
  const slideSeconds = p.slideSeconds ?? 8;
  const time = (i: number, t: number | null) => {
    while (times.length < i) times.push(null);
    times[i] = t;
  };
  for (const n of [...deck.picked].sort((a, b) => a - b)) {
    const b = deck.builds?.[n];
    const mode = buildMode(deck, n);
    if (b && mode === "steps") {
      // Each step for a build's length; the last (the finished slide) for the usual time. The words go on the first.
      said(slides.length, deck.words?.[n]);
      b.steps.forEach((url, k) => {
        if (k < b.steps.length - 1) time(slides.length, k === 0 ? BUILD_FIRST : BUILD_GAP);
        slides.push(url);
      });
      continue;
    }
    // Reveals from the deck's builds, or for the text of a slide without builds.
    const text = !b && deck.textAs === "reveals" ? deck.text?.[n] : undefined;
    const reveals = b?.kind === "reveals" && mode === "reveals" ? b.reveals : text;
    if (reveals?.length) {
      extras.push(...buildReveals({ reveals }, slides.length, newId));
      const needed = buildSeconds(Math.max(...reveals.map((r) => r.step)) + 1);
      if (needed > slideSeconds) time(slides.length, Math.ceil(needed * 2) / 2);
    }
    if (deck.zoomed.includes(n)) {
      while (zooms.length < slides.length) zooms.push(null);
      zooms[slides.length] = "in";
    }
    said(slides.length, deck.words?.[n]);
    slides.push(deck.slides[n - 1].url);
  }
  return {
    ...p,
    slides,
    extras,
    ...(times.length ? { slideTimes: times } : {}),
    ...(zooms.length ? { slideZooms: zooms } : {}),
    ...(words.length ? { slideWords: words } : {}),
  };
};
