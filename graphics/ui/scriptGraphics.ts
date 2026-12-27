// The graphics a script's cue could be (22 Dec 2026), the likeliest first, and timing one to where it's said.
import { durationInFrames, type GraphicType } from "../src/mgm/registry";
import { timelineSeconds, parsePoints } from "../src/mgm/timeline";
import { canGoByLine, LINE_GAP, type Piece, type Step, wordLines } from "../src/mgm/rebuilt";
import { REMADE_FIRST, REMADE_GAP, remadeTimes, type SlideText } from "../src/mgm/templates";
import { newId, type Props } from "./api";
import { cleanLine, type DeckChart, slideProps, tableText } from "./deck";
import { linesOf, markedProps, markerTargets, SAID_OUT, saidTimes } from "./ResolveMarkers";
import type { Extra } from "../src/mgm/extras";
import { framedTimes } from "../src/mgm/framed";
import { goesAt, type Line, pictureGoesAt, strayMatch } from "./stays";
import type { LineBox } from "./slideLines";
import type { Area } from "./textItems";
import { type Cue, type Term, termsOf } from "./script";
import { heardFrom } from "./heard";
import { onFullScreen } from "./madeAs";
import { cueCaption, type Found, pictureOf, plainName, type ScriptFile } from "./scriptFiles";
import { clipPlan } from "../src/mgm/clipPlan.mjs";
import { type DeckInfo, type DeckPara, slideTitle, suggestFor } from "./suggest";
import { MAX_GRID, MAX_PICTURES } from "../src/mgm/pictures";
import { parseKinetic, wordKey } from "../src/mgm/kinetic";
import { fillTimes, findReading, matchSaid, matchWords, readLines, type SaidWord, wordsOf } from "./transcriptMatch";

export type ScriptOption = { key: string; label: string } & (
  | { kind: "patch"; type: GraphicType; patch: Props }
  | { kind: "chart"; chart: DeckChart }
  | { kind: "rebuild"; slide: number }
  | { kind: "slide"; slide: number; page?: number; alt?: string; notes?: string; words?: string; lines?: { boxes?: LineBox[]; pictures?: Area[] } } // with what the deck says about its picture, and the words on it. `lines`: a line at a time, with where a PDF's words are
  | { kind: "remade"; slide: number; page?: number; text: SlideText; notes?: string } // a PDF page's picture beside its points; `text.page` says where it is
  | { kind: "pictures"; as: "fullSlide" | "pictures" | "carousel"; slide: number; grid?: boolean; slides?: number[] } // `slides`: of several, made one graphic
  | { kind: "slides"; slide: number; slides: number[]; about: { slide: number; page?: number; alt?: string; notes?: string }[] }
  | { kind: "beside"; slide: number; words: string; source?: string }
  | { kind: "ask"; ask: string; name?: string } // Custom: a chatbot writes it from what the script asks for
  | { kind: "files"; as: "fullSlide" | "pictures" | "carousel"; pics: FilePic[]; grid?: boolean } // pictures from the script's folder
  | { kind: "fileBeside"; pic: FilePic; words: string; source?: string }
  | { kind: "clip"; file: ScriptFile; picture?: string } // a card that plays it
  | { kind: "footage"; file: ScriptFile } // the clip itself, put on the timeline
  | { kind: "none" } // for the editor to deal with
);
/** `of`: which of the cues made one graphic it's from. */
export type FilePic = { name: string; url: string; caption?: string; of: number };
export const NOTHING = "note"; // the key of one that isn't to be made
export const LINES = "fullSlide:lines"; // the key of a slide's picture, a line at a time
export type DeckRead = { slides: DeckInfo[]; charts: DeckChart[] };

/**
 * A PDF's slides as a script means them: by the numbers on them, which its pages stop matching once a slide builds up
 * over several. The last page of each is the slide, finished.
 */
export const byNumber = (deck: DeckRead): DeckRead => {
  const { slides } = deck;
  if (!slides.some((s) => s.page?.step) || !slides.every((s) => /^\d+$/.test(s.page?.label ?? ""))) return deck;
  const last = slides.filter((s, i) => !slides[i + 1]?.page?.step);
  const numbers = last.map((s) => Number(s.page!.label));
  if (new Set(numbers).size < numbers.length) return deck;
  return { ...deck, slides: last.map((s, i) => ({ ...s, n: numbers[i], page: { ...s.page!, step: undefined, n: s.n } })) };
};

const count = (s: string) => wordsOf(s).length;
/** A few short points sit beside the speaker; more, or longer ones, need the whole screen. */
export const PANEL_POINTS = 4;
export const PANEL_WORDS = 9;
/** Words on screen by themselves. Several lines, or questions one after another, build up as each is said. */
const statement = (words: string) => {
  const asked = words.split(/(?<=\?["”’)]*)\s+(?=["“‘(]?\p{Lu})/u);
  const lines = words.includes("\n") || !asked.every((q) => /\?["”’)]*$/.test(q.trim())) ? words.split("\n") : asked;
  const patch = slideProps("framed", lines.map((l) => l.trim()).filter(Boolean)).patch!;
  return { ...patch, ...(patch.more?.length ? { style: "plain", arrange: "stacked" } : { style: "words", arrange: undefined }), backdrop: "brand", mark: "highlight" };
};

/** A request's terms as a name for its file: "Warm front and cold front". */
const named = (terms: Term[]) => {
  const s = terms.slice(0, 2).map((t) => t.name.toLowerCase()).join(" and ");
  return s[0].toUpperCase() + s.slice(1);
};

/** A cue's pictures from the script's folder that have been taken, with the caption it gives (one picture's only). */
export const picsOf = (cue: Cue, files: ScriptFile[], of = 0): FilePic[] => {
  const caption = cue.kind === "picture" ? cueCaption(cue.raw.replace(/^\[|\]$/g, "")) : "";
  return files.flatMap((f) => (f.url ? [{ name: f.name, url: f.url, of, ...(caption && files.length === 1 ? { caption } : {}) }] : []));
};
/** What pictures from files can be. `joined`: from several cues made one graphic. Other pictures would be another graphic, so its key has their names. */
export const fileOptions = (pics: FilePic[], joined = false): ScriptOption[] => {
  const n = pics.length;
  const names = pics.map((p) => p.name).join("|");
  const to = (as: "fullSlide" | "pictures" | "carousel", label: string, grid = false): ScriptOption => ({ key: `${joined ? "joined" : "files"}:${grid ? "grid" : as}:${names}`, label, kind: "files", as, pics, ...(grid ? { grid } : {}) });
  if (!n) return [];
  if (n === 1) return [to("fullSlide", "Full screen"), to("pictures", "Pictures, with a title")];
  return [
    to("fullSlide", `${n} pictures: one at a time`),
    to("pictures", n > MAX_PICTURES ? `The first ${MAX_PICTURES} pictures: side by side` : `${n} pictures: side by side`),
    ...(n > 2 ? [to("pictures", n > MAX_GRID ? `The first ${MAX_GRID} pictures: grid` : `${n} pictures: grid`, true)] : []),
    to("carousel", `${n} pictures: carousel`),
  ];
};
const clipOptions = (file: ScriptFile, files: ScriptFile[]): ScriptOption[] => {
  const own = file.kind === "video" && file.path !== null;
  const card = file.sound ? [{ key: `clip:${file.name}`, label: "Clip card", kind: "clip" as const, file, picture: pictureOf(file, files)?.url ?? file.still }] : [];
  const itself = own ? [{ key: `footage:${file.name}`, label: "The video itself", kind: "footage" as const, file }] : [];
  // Footage is worth seeing; one still behind a sound is better on a card.
  return [
    ...(file.moves ? [...itself, ...card] : [...card, ...itself]),
    { key: NOTHING, label: "Just a note", kind: "none" },
  ];
};

/** What the script's files offer a cue: the ones it means, all of them, and the pictures of the cues either side. */
export type Beside = { found: Found; files: ScriptFile[]; near: ScriptFile[] };

/** A slide's heading. A PDF's page with no title has none: its first words would be said twice. */
const headingOf = (info: DeckInfo) => (info.page && !info.boxes.some((b) => b.title) ? "" : slideTitle(info));
const POINTS = 9; // the most that can be read beside a picture
const WIDE = 3; // a picture this many times as wide as it's tall is small beside words
const SOURCE = /https?:|www\.|\bet al\b|\((?:19|20)\d\d\)/;
/** A PDF page's picture beside its points (24 Dec 2026), and whether that's likely what's wanted; null if it hasn't both. */
export const remadePage = (info: DeckInfo): { option: ScriptOption; likely: boolean } | null => {
  const pic = info.page?.picture;
  if (!pic) return null;
  const heading = headingOf(info);
  const points: DeckPara[] = info.boxes.flatMap((b) => (b.title ? [] : b.paras)).map((q) => ({ ...q, text: cleanLine(q.text.trim()) })).filter((q) => q.text && q.text !== heading && !SOURCE.test(q.text));
  if (!points.length || points.length > POINTS) return null;
  // On the side it was; one over or under them goes on the right.
  const words = info.boxes.filter((b) => !b.title && b.x !== undefined);
  const left = words.length > 0 && words.every((b) => pic.x + pic.w / 2 < b.x!);
  const r4 = (v: number) => Math.max(0, Math.round(v * 10000) / 10000);
  const text: SlideText = {
    on: true,
    heading,
    bullets: points.map((q) => q.text),
    ...(points.some((q) => q.level) ? { levels: points.map((q, i) => (i ? q.level : 0)) } : {}),
    side: left ? "left" : "right",
    page: { t: r4(pic.y), l: r4(pic.x), b: r4(1 - pic.y - pic.h), r: r4(1 - pic.x - pic.w) },
  };
  const n = info.page!.n;
  return {
    option: { key: "remade", label: "Full screen: picture and bullets", kind: "remade", slide: info.n, ...(n ? { page: n } : {}), text, notes: info.notes },
    likely: info.n > 1 && !info.page!.maths && (points.length > 1 || !!points[0].bullet) && (pic.w * 16) / (pic.h * 9) < WIDE,
  };
};

/** What a cue could be made as. `near`: the slides asked for either side of it, whose picture its words could go beside. None: it's for the editor (a note, a picture to find) or its slide isn't there. */
export const optionsFor = (cue: Cue, deck: DeckRead | null, near: number[] = [], beside?: Beside): ScriptOption[] => {
  const out: ScriptOption[] = [];
  const add = (label: string, type: GraphicType, patch: Props) => out.push({ key: `${type}`, label, kind: "patch", type, patch });
  if (cue.kind === "made") return (cue.make ?? []).map((m) => ({ key: m.type, label: m.label, kind: "patch", type: m.type, patch: m.patch }));
  if (cue.kind === "clip") return beside?.found.files[0] ? clipOptions(beside.found.files[0], beside.files) : out;
  if (cue.kind === "picture") return beside ? fileOptions(picsOf(cue, beside.found.files)) : out;
  if (cue.kind === "request") {
    out.push({ key: "custom", label: "Custom, with a chatbot", kind: "ask", ask: cue.ask!, ...(cue.terms ? { name: named(cue.terms) } : {}) });
    if (cue.terms) {
      const lines = cue.terms.map((t: Term) => (t.is ? `${t.name}: ${t.is}` : t.name));
      add("Full screen: Slide Rebuilder", "rebuilt", onFullScreen({ heading: "", lines, source: "" }));
      add("Text", "framed", statement(lines.join("\n")));
    }
    out.push({ key: NOTHING, label: "Just a note", kind: "none" });
    return out;
  }
  const list = () => cue.items && cue.items.length > 1 && add(`Side panel: the script's ${cue.items.length} lines`, "sidePanel", { heading: "", bullets: cue.items });
  if (cue.kind === "words" || cue.kind === "list") {
    list();
    if (cue.words) {
      const quote = () => add("Quote", "quote", { quote: cue.words!.replace(/\n/g, " "), attribution: cue.source ?? "" });
      const text = () => add("Text", "framed", statement(cue.words!));
      if (cue.source || count(cue.words) > 40) (quote(), text());
      else (text(), quote());
      if (!cue.items?.length || cue.items.length < 2) add("Side panel", "sidePanel", { heading: "", bullets: cue.words.split("\n") });
      add("Pop-up box", "popupBox", { text: cue.words.replace(/\n/g, " ") });
    }
    const words = cue.words ?? cue.items?.join("\n");
    const nearFiles = beside?.near ?? [];
    const slides = [...new Set([...(cue.beside ? [cue.beside] : []), ...near])].flatMap((n): ScriptOption[] => {
      const pics = deck?.slides.find((s) => s.n === n)?.realPictures ?? 0;
      return words && pics ? [{ key: `beside:${n}`, label: `Beside slide ${n}'s ${pics > 1 ? "biggest " : ""}picture`, kind: "beside", slide: n, words, ...(cue.source ? { source: cue.source } : {}) }] : [];
    });
    for (const f of nearFiles) if (words && f.url && !out.some((o) => o.key === `beside:${f.name}`)) out.push({ key: `beside:${f.name}`, label: `Beside ${plainName(f.name)}`, kind: "fileBeside", pic: { name: f.name, url: f.url, of: 0 }, words, ...(cue.source ? { source: cue.source } : {}) });
    // First, if the script asks for it.
    const asked = slides.filter((o) => o.key === `beside:${cue.beside}`);
    if (cue.as) out.sort((a, b) => Number(b.key === cue.as) - Number(a.key === cue.as));
    out.unshift(...asked);
    out.push(...slides.filter((o) => !asked.includes(o)));
    return out;
  }
  const info = cue.kind === "slide" ? deck?.slides.find((s) => s.n === cue.slide) : undefined;
  // No deck, or no such slide in it: a picture of the slide, if there's one.
  if (!info) return cue.kind === "slide" ? (out.push(...fileOptions(beside ? picsOf(cue, beside.found.files) : [])), list(), out) : out;
  const charts = deck!.charts.map((c, index) => ({ c, index })).filter((x) => x.c.slide === info.n);
  const page = info.page;
  const heading = headingOf(info);
  const lines = info.boxes.flatMap((b) => b.paras.map((q) => cleanLine(q.text.trim()))).filter((t) => t && t !== heading);
  const whole: ScriptOption = { key: "fullSlide", label: "Full screen: the slide's picture", kind: "slide", slide: info.n, ...(page?.n ? { page: page.n } : {}), ...(info.alts?.length === 1 && !page ? { alt: info.alts[0] } : {}), notes: info.notes, ...(lines.length ? { words: [heading, ...lines].join("\n") } : {}) };
  // Each thing on it as it's said (27 Dec 2026). A .pptx's boxes are read as it opens, as the deck's own say where they inherit their place from.
  const placed = info.boxes.filter((b) => b.x !== undefined).map((b) => ({ x: b.x!, y: b.y!, w: b.w!, h: b.h!, title: b.title, paras: b.paras }));
  const byLine: ScriptOption[] = whole.kind === "slide" && lines.length > 1 ? [{ ...whole, key: LINES, label: "Full screen: the slide's picture, a line at a time", lines: page ? { boxes: placed, pictures: page.picture ? [page.picture] : [] } : {} }] : [];
  // A PDF's page can't be taken apart, but its words can be put on screen. As it is, if they aren't all there is.
  const typed: ScriptOption[] = page && lines.length && lines.length <= 12 ? [{ key: "rebuilt", label: "Full screen: its words", kind: "patch", type: "rebuilt", patch: onFullScreen({ heading, lines, source: "" }) }] : [];
  const remade = page ? remadePage(info) : null;
  const full: ScriptOption[] = remade
    ? remade.likely ? [remade.option, whole, ...byLine, ...typed] : [whole, remade.option, ...byLine, ...typed]
    : page
    ? page.drawn || info.n === 1 ? [whole, ...byLine, ...typed] : [...typed, whole, ...byLine]
    : [{ key: "rebuilt", label: "Full screen: Slide Rebuilder", kind: "rebuild", slide: info.n }, whole, ...byLine];
  // Its pictures without the slide round them, laid out another way.
  const n = info.realPictures ?? 0;
  const pics = (as: "fullSlide" | "pictures" | "carousel", label: string): ScriptOption => ({ key: `pictures:${as}`, label, kind: "pictures", as, slide: info.n });
  if (n === 1) full.push(pics("fullSlide", "Full screen: just its picture"));
  if (n > 1)
    full.push(
      pics("fullSlide", `Its ${n} pictures: one at a time`),
      pics("pictures", n > MAX_PICTURES ? `Its first ${MAX_PICTURES} pictures: side by side` : `Its ${n} pictures: side by side`),
      ...(n > 2 ? [{ ...pics("pictures", n > MAX_GRID ? `Its first ${MAX_GRID} pictures: grid` : `Its ${n} pictures: grid`), key: "pictures:grid", grid: true } as ScriptOption] : []),
      pics("carousel", `Its ${n} pictures: carousel`),
    );
  let short = false;
  for (const s of suggestFor(info, charts.map((x) => ({ index: x.index, title: x.c.title })))) {
    if (s.kind === "chart") out.push({ key: `chart${s.chart}`, label: s.label, kind: "chart", chart: deck!.charts[s.chart] });
    else if (s.kind === "table") add(s.label, "table", { title: s.title, dataText: tableText(s.rows), more: undefined });
    else if (s.kind === "timeline") {
      const next = { title: s.title, points: parsePoints(s.lines.join("\n")), pointsText: undefined, itemColours: undefined };
      add(s.label, "timeline", { ...next, durationInSeconds: Math.max(10, Math.ceil(timelineSeconds(next as never) + 1.5)) });
    } else if (s.kind === "text") {
      const bullets = s.lines.slice(1).map(cleanLine);
      const r = s.type === "sidePanel" ? { heading: s.lines[0], bullets } : s.type === "framed" ? statement(s.lines.join("\n")) : slideProps(s.type, s.lines).patch;
      if (!r) continue;
      if (s.type === "sidePanel") short = !info.realPictures && !page?.drawn && bullets.length <= PANEL_POINTS && bullets.every((b) => count(b) <= PANEL_WORDS);
      add(s.label, s.type, r);
    }
  }
  if (cue.items && !out.some((o) => o.key === "sidePanel")) list();
  // Its words beside the speaker, however the slide's laid out.
  if (!out.some((o) => o.key === "sidePanel")) {
    if (lines.length && lines.length <= 10) add(`Side panel: heading and ${lines.length} line${lines.length === 1 ? "" : "s"}`, "sidePanel", { heading, bullets: lines });
  }
  // First what the slide is: a chart or table; a few short points as a side panel; anything else the slide itself.
  const first = out.find((o) => o.kind === "chart" || o.key === "table") ?? (short ? out.find((o) => o.key === "sidePanel") : undefined);
  return first ? [first, ...full, ...out.filter((o) => o !== first)] : [...full, ...out];
};

/** What several slides can be as one graphic: their pictures, or the whole slides one after another. */
export const joinedOptions = (slides: number[], deck: DeckRead | null): ScriptOption[] => {
  const infos = slides.flatMap((n) => deck?.slides.find((s) => s.n === n) ?? []);
  if (!infos.length || infos.length < slides.length) return [];
  const list = slides.join("-");
  const n = infos.reduce((t, s) => t + (s.realPictures ?? 0), 0);
  const pics = (as: "fullSlide" | "pictures" | "carousel", label: string, grid = false): ScriptOption => ({ key: `joined:${grid ? "grid" : as}:${list}`, label, kind: "pictures", as, slide: slides[0], slides, ...(grid ? { grid } : {}) });
  const whole: ScriptOption = {
    key: `joined:slides:${list}`,
    label: `The ${slides.length} slides, one after another`,
    kind: "slides",
    slide: slides[0],
    slides,
    about: infos.map((s) => ({ slide: s.n, ...(s.page?.n ? { page: s.page.n } : {}), ...(s.alts?.length === 1 && !s.page ? { alt: s.alts[0] } : {}), notes: s.notes })),
  };
  // One slide building up over its pages: the last has it all, so its points can come in beside its picture.
  const last = infos.at(-1)!;
  const built = infos.slice(1).every((s) => s.page?.step === infos[0].n) ? remadePage(last)?.option : undefined;
  if (n < 2) return built ? [whole, { ...built, key: `joined:remade:${list}` }] : [whole];
  const made = [
    pics("fullSlide", `Their ${n} pictures: one at a time`),
    pics("pictures", n > MAX_PICTURES ? `Their first ${MAX_PICTURES} pictures: side by side` : `Their ${n} pictures: side by side`),
    ...(n > 2 ? [pics("pictures", n > MAX_GRID ? `Their first ${MAX_GRID} pictures: grid` : `Their ${n} pictures: grid`, true)] : []),
    pics("carousel", `Their ${n} pictures: carousel`),
  ];
  // Pictures first, if every slide has one: otherwise some would be missing.
  return infos.every((s) => s.realPictures) ? [...made, whole] : [whole, ...made];
};
/** The same kind of graphic for other slides, when one's added to them. */
export const sameJoined = (key: string, options: ScriptOption[]): ScriptOption | undefined => {
  const kind = key.match(/^(?:joined|files):(\w+)/)?.[1];
  return options.find((o) => o.key.startsWith(`joined:${kind}:`)) ?? options[0];
};

/** Steps that bring a slide's lists in a line at a time, top to bottom, for a slide without animation of its own. */
export const linesInTurn = (pieces: Piece[]): Step[] => {
  let at = 0.5;
  return pieces
    .filter((q) => canGoByLine(q, "fade-in"))
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((q) => {
      const step: Step = { id: newId(), piece: q.id, move: "fade-in", at, byLine: true };
      at += wordLines(q).length * LINE_GAP;
      return step;
    });
};

/** Where a cue's graphic goes: `at` and `until` (when the next comes) and the words, in seconds from the timeline's start. */
export type When = { timeline: string; fps: number; at: number; until: number | null; words: SaidWord[]; each?: { slide: number; at: number }[]; passage?: { text: string; end: number }; exact?: boolean }; // `each`: when each of several slides comes; `passage`: the paragraph it goes with, and when that's been said; `exact`: put on that frame, so with no lead
const OWN_LINES = new Set<GraphicType>(["sidePanel", "popupBox", "table", "chart", "stats", "timeline", "rebuilt"]);
export const LEAD = 0.5; // comes in this long before its time, for its way in
/** When one that belongs at `at` starts. */
export const startOf = (at: number, exact?: boolean) => Math.max(0, at - (exact ? 0 : LEAD));
const r2 = (v: number) => Math.round(v * 100) / 100;
const ASKED_HOLD = 1.5; // a chatbot's stays this long after its passage, for its last moment to be seen
const LAST = 2.4; // the last thing to come in is up at least this long
const QUOTE_IN = 1.5; // about how long a quote takes to come in, before the next one's wait
/** Its length, from when it starts to go. */
const lengthTo = (goes: number) => Math.ceil(r2(goes + SAID_OUT) * 10) / 10;
const oneLine = (t: unknown) => String(t ?? "").replace(/[*]/g, "").replace(/\s+/g, " ").trim();

/** Several slides' pictures (`from`: the slide each is from), each coming when its slide does. Asked for all together, they share the time as before. */
export const timedEach = (type: GraphicType, props: Props, when: When, from: number[]): Props => {
  const timed = timedAt(type, props, when);
  const start = startOf(when.at, when.exact);
  const slides = [...new Set(from)];
  const at = slides.map((n) => when.each?.find((e) => e.slide === n)?.at);
  if (slides.length < 2 || at.some((t, i) => t === undefined || (i > 0 && t < at[i - 1]! + 1))) return timed;
  const begins = at.map((t, i) => (i ? Math.max(0, t! - LEAD - start) : 0));
  const room = when.until === null ? Infinity : when.until - LEAD - start;
  const last = begins.at(-1)!;
  // The most the last slide stays, with nothing else coming: longer if it has several pictures to get through.
  const LAST = Math.max(8, 4 * from.filter((n) => n === slides.at(-1)).length);
  const end = Math.max(last + 2, Math.min(room, last + LAST));
  // A slide with several pictures shares its time between them.
  const starts = from.map((n, i) => {
    const k = slides.indexOf(n);
    const of = from.filter((x) => x === n).length;
    return begins[k] + (((begins[k + 1] ?? end) - begins[k]) * (i - from.indexOf(n))) / of;
  });
  const lasts = starts.map((s, i) => (starts[i + 1] ?? end) - s);
  if (type === "fullSlide") return { ...timed, slideTimes: lasts.map((t) => r2(Math.max(0.5, t))) };
  if (type === "carousel") return { ...timed, imageTimes: lasts.map((t, i) => r2(Math.max(0.5, i < lasts.length - 1 ? t - (props.turn ?? 0.8) : t))) };
  if (type !== "pictures") return timed;
  const own = Object.fromEntries(starts.slice(1).map((s, i) => [`pic:${i + 1}`, { at: r2(s) }]));
  return { ...timed, itemTimes: { ...props.itemTimes, ...own }, durationInSeconds: r2(end) };
};

/** When each of several lines comes in: as it's said, and one that isn't found just after the one before. */
const inTurn = (found: ({ at: number } | null)[], room: number | null): number[] => {
  const at: number[] = [];
  found.forEach((m, k) => {
    const next = found.slice(k).find(Boolean);
    const t = m ? m.at - 0.3 : k ? Math.min(at[k - 1] + REMADE_GAP, next ? next.at - 0.3 : Infinity) : Math.min(REMADE_FIRST, next!.at - 0.3);
    at.push(r2(Math.max(k ? at[k - 1] : 0, Math.min(t, (room ?? Infinity) - 1)))); // on screen before it goes
  });
  return at;
};

/** The graphic put in its place, its lines timed to where they're said before the next one comes. */
export const timedAt = (type: GraphicType, props: Props, when: When): Props => {
  const start = startOf(when.at, when.exact);
  const room = when.until === null ? null : when.until - LEAD - start;
  const placed: Props = { ...props, resolveAt: { timeline: when.timeline, frame: Math.round(start * when.fps), timed: Date.now() } };
  // Words read out stay for as long as they take to say, and a moment after.
  const words = when.words
    .filter((w) => w.at >= start && w.at < start + (room ?? 120))
    .map((w) => ({ ...w, at: r2(w.at - start), end: r2((w.end ?? w.at + 0.3) - start) }));
  // A chatbot's: on screen for the passage it goes with, and told what's said and when. One with its code keeps its length.
  if (type === "custom") {
    if (!when.passage) return placed;
    const said = Math.min(120, Math.max(5, when.passage.end - start + ASKED_HOLD + SAID_OUT));
    const seconds = props.code ? props.durationInSeconds : Math.floor((room !== null && room >= 5 ? Math.min(said, room) : said) * 10) / 10;
    const heard = heardFrom(when.passage.text, words.filter((w) => w.at < Math.min(seconds, when.passage!.end - start)), termsOf(String(props.description ?? "")).map((t) => t.name));
    return { ...placed, durationInSeconds: seconds, heard: { ...heard, frame: placed.resolveAt.frame, ...(props.heard?.off ? { off: true } : {}), ...(props.heard?.moments && props.code ? { moments: props.heard.moments } : {}) } };
  }
  // A clip card starts where it's put, with nothing said over it, and lasts as long as its clip.
  if (type === "clip") return { ...placed, resolveAt: { ...placed.resolveAt, frame: Math.round(when.at * when.fps) }, durationInSeconds: clipPlan(props).needs || props.durationInSeconds };
  const read = readLines(linesOf(type, props), words);
  placed.readOut = read.length ? read : undefined; // so they aren't said to be too quick to read
  if (type === "quote" || type === "framed") {
    // Each comes in where it's said. The first is there from the start, unless it's said a while after.
    const more: Props[] = props.more ?? [];
    const first = String((type === "quote" ? props.quote : props.text) ?? "");
    const found = matchSaid([first, ...more.map((m) => String((type === "quote" ? m.quote : m.text) ?? ""))].map((t) => t.replace(/[*]/g, "")), words);
    const at = (t: number) => r2(Math.max(0, t - 0.3));
    // Word by word: each as it's said.
    const spoken = type === "framed" && props.style === "words" && !more.length ? findReading(first, words) : null;
    const typed = parseKinetic(first).flat().map((w) => w.text + (w.tail ?? ""));
    const heard = spoken && words.slice(spoken[0], spoken[1] + 1);
    const wordAt = heard && fillTimes(matchWords(typed, heard), heard);
    const timed: Props = {
      ...placed,
      ...(wordAt
        ? { itemTimes: { ...props.itemTimes, ...Object.fromEntries(wordAt.map((t, k) => [wordKey(0, k), { at: r2(Math.max(0, t - 0.1)) }])) } }
        : found[0] && found[0].at > LEAD + 1 ? { itemTimes: { ...props.itemTimes, start: { at: at(found[0].at), follows: true } } } : {}),
      ...(more.length ? { more: more.map((m, i) => (found[i + 1] ? { ...m, at: at(found[i + 1]!.at) } : m)) } : {}),
    };
    // Each with when it comes in: Text's from its own plan, which leaves out what its kind doesn't show.
    const plan = type === "framed" ? framedTimes(timed as never) : null;
    const single = plan?.list.length === 1;
    let last = timed.itemTimes?.start?.at ?? 0;
    const parts: Line[] = plan
      ? [
          ...plan.list.flatMap((t) => [{ text: oneLine(t.eyebrow), at: t.at }, { text: oneLine(t.text), at: t.at }, { text: oneLine(t.detail), at: t.detailAt }]),
          ...(single ? [{ text: oneLine(props.tag), at: plan.tagAt }, { text: oneLine(props.bar), at: plan.barAt }] : []),
        ]
      : [{ text: oneLine(first), at: last }, ...(timed.more ?? []).map((m: Props) => ({ text: oneLine(m.quote), at: (last = Math.max(last, m.at ?? last + QUOTE_IN + (m.wait ?? props.between ?? 1))) }))];
    const latest = Math.max(0, ...parts.filter((l) => l.text).map((l) => l.at));
    const shown = parts.filter((l) => l.text).length;
    const seconds = shown ? lengthTo(goesAt(parts, read, words, shown > 1 ? latest + LAST : 0)) : props.durationInSeconds ?? 8;
    return { ...timed, durationInSeconds: room !== null && room >= 3 ? r2(Math.min(seconds, room)) : seconds };
  }
  // Slides and pictures share the time there is, if it's less than they'd take.
  if (type === "fullSlide" || type === "carousel") {
    const n = Math.max(1, (props.slides ?? props.images ?? []).length);
    // Remade from its words: each point comes in as it's said.
    const st: SlideText | null | undefined = type === "fullSlide" && n === 1 ? props.slideText?.[0] : null;
    if (st?.on) {
      const points = (st.bullets ?? []).filter((b) => b.trim());
      const found = matchSaid(points, words, { before: st.heading });
      if (found.some(Boolean) && !strayMatch(found)) {
        const at = inTurn(found, room);
        const parts = [{ text: oneLine(st.heading), at: 0 }, ...points.map((t, k) => ({ text: oneLine(t), at: at[k] }))];
        const need = lengthTo(goesAt(parts, read, words, at.at(-1)! + LAST));
        return { ...placed, slideText: [{ ...st, at }], slideSeconds: r2(Math.max(2, Math.min(need, room ?? Infinity))) };
      }
    }
    // A line at a time: each reveal as its line's said, or one after another.
    const reveals = type === "fullSlide" && n === 1 && !st?.on ? ((props.extras ?? []) as Extra[]).filter((e) => e.kind === "reveal" && e.slide === 0 && e.says?.length) : [];
    if (reveals.length) {
      const says = (e: Extra) => e.says!.map(oneLine);
      const lines = linesOf(type, props);
      const found = matchSaid(reveals.map((e) => says(e).join(" ")), words, { before: lines.find((l) => !reveals.some((e) => says(e).includes(l))) });
      const at = found.some(Boolean) && !strayMatch(found) ? inTurn(found, room) : reveals.map((e) => r2(Math.max(0, Math.min(e.at ?? 0.5, (room ?? Infinity) - 1))));
      const parts = lines.map((text) => ({ text, at: at[reveals.findIndex((e) => says(e).includes(text))] ?? 0 }));
      const need = lengthTo(goesAt(parts, read, words, at.at(-1)! + LAST));
      const extras = (props.extras as Extra[]).map((e) => (reveals.includes(e) ? { ...e, at: at[reveals.indexOf(e)] } : e));
      return { ...placed, extras, slideSeconds: r2(Math.max(2, Math.min(need, room ?? Infinity))) };
    }
    // One slide's picture: its words are all there from the start, but aren't done with until they've been talked about.
    if (type === "fullSlide" && n === 1) {
      const lines = linesOf(type, props);
      const times = st?.on ? remadeTimes(st) : null;
      // A script's slide with no title has an empty line where it would be.
      const titled = !/^\s*\n/.test(props.slideWords?.[0] ?? "");
      const points = titled ? lines.slice(1) : lines;
      const found = times ? [] : matchSaid(points, words, titled ? { before: lines[0] } : {});
      const stray = strayMatch(found);
      const parts: Line[] = times
        ? [{ text: oneLine(st!.heading), at: 0 }, ...(st!.bullets ?? []).filter((b) => b.trim()).map((b, i) => ({ text: oneLine(b), at: times[i] ?? 0 }))].filter((l) => l.text)
        : [...(titled ? lines.slice(0, 1).map((text) => ({ text, at: 0 })) : []), ...points.map((text, i) => ({ text, at: (stray ? 0 : found[i]?.at) ?? 0 }))];
      const goes = parts.length ? goesAt(parts, read, words) : pictureGoesAt(words);
      const seconds = goes === null ? props.slideSeconds ?? 8 : lengthTo(goes);
      return { ...placed, slideSeconds: r2(Math.max(2, Math.min(seconds, room ?? Infinity))) };
    }
    if (room === null) return placed;
    if (type === "fullSlide") return { ...placed, slideSeconds: r2(Math.max(2, Math.min(props.slideSeconds ?? 8, room / n))) };
    const turn = props.turn ?? 0.8;
    return { ...placed, hold: r2(Math.max(1, Math.min(props.hold ?? 3, room / n - turn))) };
  }
  if (type === "pictures") {
    const goes = (props.pictures ?? []).length === 1 ? pictureGoesAt(words) : null;
    const seconds = goes === null ? props.durationInSeconds ?? 8 : lengthTo(goes);
    return goes !== null || (room !== null && room >= 3) ? { ...placed, durationInSeconds: r2(room !== null && room >= 3 ? Math.min(seconds, room) : seconds) } : placed;
  }
  // The rest of the types work out their times from the graphic on screen, which this isn't yet.
  const target = OWN_LINES.has(type) ? markerTargets(type, props) : null;
  const said = target ? saidTimes(type, props, target, words) : null;
  const lines = linesOf(type, props);
  const heard = !!said?.times.some((t) => t.phrase) && !(lines.length && strayMatch(said.found));
  const lists = target && heard ? target.groups.map((_, g) => said!.times.filter((t) => t.list === g).map((t) => ({ at: r2(t.at + said!.shift), frame: 0, colour: "Said", name: "" }))) : [];
  const next: Props = heard ? { ...placed, ...markedProps(target!.plan(lists, null).patch) } : placed;
  const last = Math.max(0, ...lists.flat().map((m) => m.at));
  const own = durationInFrames(next as never) / (next.fps ?? 30);
  if (!lines.length) {
    if (type === "rebuilt" && !next.steps?.length) {
      const goes = pictureGoesAt(words);
      return { ...next, durationInSeconds: r2(Math.min(goes === null ? 8 : lengthTo(goes), room !== null && room >= 3 ? room : Infinity)) };
    }
    // A chart, a table or pictures coming in turn keep the length they have, if there's room.
    if (heard && room !== null && !target!.noOut && own > room && last < room - 2) return { ...placed, ...markedProps(target!.plan(lists, { at: r2(room), frame: 0, colour: "Said", name: "" }).patch) };
    return next;
  }
  // Each line, when it comes in: with its row, or from the start.
  const now = target ? markerTargets(type, next)! : null;
  const rows = now ? now.plan(now.groups.map(() => []), null).rows.map((r) => ({ text: wordsOf(r.said ?? r.label).join(" "), at: r.at })) : [];
  const parts = lines.map((text) => {
    const t = wordsOf(text).join(" ");
    return { text, at: rows.find((r) => r.text && (` ${r.text} `.includes(` ${t} `) || t.startsWith(r.text)))?.at ?? 0 };
  });
  const latest = Math.max(0, ...rows.map((r) => r.at));
  // Extras on the frame have ends of their own.
  const least = Math.max(rows.length ? latest + LAST : 0, props.extras?.length ? own - SAID_OUT : 0);
  const seconds = lengthTo(goesAt(parts, read, words, least));
  // It's gone when the next comes, if that leaves its last line a moment on screen.
  return { ...next, durationInSeconds: r2(room === null ? seconds : Math.min(seconds, latest < room - 2 ? room : latest + LAST + SAID_OUT)) };
};
