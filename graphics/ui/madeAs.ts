// Made as (22 Dec 2026): what a graphic could be made as instead, keeping what's in it. Pictures can be one at a time, side
// by side, a grid, a carousel or beside the speaker; words a side panel, a full screen, Text, a quote or a pop-up box.
// (A graphic opened from a script is made again from the script instead: scriptGraphics.ts.)
import { GRAPHICS, type GraphicType } from "../src/mgm/registry";
import { gridColumns, MAX_GRID, MAX_PICTURES } from "../src/mgm/pictures";
import type { Piece } from "../src/mgm/rebuilt";
import type { Props } from "./api";
import { linesInTurn } from "./scriptGraphics";
import { pieceCaption, pieceWords } from "./deckWords";

export type MadeKey = "sidePanel" | "rebuilt" | "framed" | "quote" | "popupBox" | "fullSlide" | "pictures" | "grid" | "carousel";
export const typeOfKey = (key: MadeKey): GraphicType => (key === "grid" ? "pictures" : key);
const keyOf = (type: GraphicType, p: Props) => (type === "pictures" && p.arrange === "grid" ? "grid" : type) as MadeKey;

type Pics = { list: string[]; crops: unknown[]; captions: unknown[]; looks: unknown[]; title: string };
type Words = { heading: string; lines: string[]; source: string };
const plain = (s: unknown) => String(s ?? "").replace(/\*/g, "").trim();
const lined = (s: unknown) => plain(s).split("\n").map((l) => l.trim()).filter(Boolean);

/** Where each graphic keeps its pictures. */
const LISTS: Partial<Record<GraphicType, [list: string, crops: string, captions: string, looks: string]>> = {
  fullSlide: ["slides", "crops", "captions", "looks"],
  pictures: ["pictures", "crops", "captions", "looks"],
  carousel: ["images", "crops", "captions", "looks"],
  sidePanel: ["panelImages", "panelCrops", "panelCaptions", "panelLooks"],
};
const isTitle = (q: Piece) => q.role === "title" || q.name === "heading";
const textPieces = (p: Props) => ((p.pieces ?? []) as Piece[]).filter((q) => q.kind === "text" && plain(q.text) && !q.id.startsWith("caption-of-"));

const picsOf = (type: GraphicType, p: Props): Pics | null => {
  if (type === "rebuilt") {
    const found = ((p.pieces ?? []) as Piece[]).filter((q) => q.kind === "picture" && q.src && q.name !== "panel");
    const title = plain(textPieces(p).find(isTitle)?.text).replace(/\n/g, " ");
    return { list: found.map((q) => q.src!), crops: found.map((q) => q.crop ?? null), captions: found.map((q) => pieceCaption(p, q)?.text ?? null), looks: found.map(() => null), title };
  }
  const keys = LISTS[type];
  if (!keys) return null;
  const list: string[] = p[keys[0]] ?? [];
  const at = (key: string) => list.map((_, i) => p[key]?.[i] ?? null);
  return { list, crops: at(keys[1]), captions: at(keys[2]), looks: at(keys[3]), title: plain(type === "sidePanel" ? p.heading : p.title) };
};

const wordsIn = (type: GraphicType, p: Props): Words | null => {
  if (type === "sidePanel") return { heading: plain(p.heading), lines: (p.bullets ?? []).map(plain).filter(Boolean), source: "" };
  if (type === "popupBox") return { heading: plain(p.heading), lines: lined(p.text), source: "" };
  if (type === "quote") return { heading: "", lines: [p, ...(p.more ?? [])].map((m: Props) => plain(m.quote)).filter(Boolean), source: plain(p.attribution) };
  if (type === "framed") return { heading: "", lines: [p, ...(p.more ?? [])].flatMap((m: Props) => lined(m.text)), source: "" };
  if (type === "rebuilt") {
    const found = textPieces(p);
    const title = found.find(isTitle);
    return { heading: plain(title?.text).replace(/\n/g, " "), lines: found.filter((q) => q !== title).sort((a, b) => a.y - b.y || a.x - b.x).flatMap((q) => lined(q.text)), source: "" };
  }
  return null;
};

/** What it could be, with what it is; none if there's nothing else to make of it. */
export const madeAsOptions = (type: GraphicType, p: Props): { now: MadeKey; options: { key: MadeKey; label: string }[] } | null => {
  const now = keyOf(type, p);
  const out: { key: MadeKey; label: string }[] = [];
  const add = (key: MadeKey, label: string) => !out.some((o) => o.key === key) && out.push({ key, label });
  const n = picsOf(type, p)?.list.length ?? 0;
  if (n > 0) {
    if (type === "rebuilt") add("rebuilt", "Slide Rebuilder");
    if (n > 1 || type === "fullSlide") add("fullSlide", n > 1 ? "Pictures one at a time" : "Slides");
    if (n > 1 || type === "pictures") add("pictures", n > MAX_PICTURES ? `The first ${MAX_PICTURES} side by side` : n > 1 ? "Pictures side by side" : "Pictures");
    if (n > 2 || now === "grid") add("grid", `${n > MAX_GRID ? `The first ${MAX_GRID} in a grid` : "Pictures in a grid"}${n > 1 ? ` (${gridColumns(Math.min(n, MAX_GRID), now === "grid" ? p.columns : null)} across)` : ""}`);
    if (n > 1 || type === "carousel") add("carousel", "Carousel");
    if (type !== "rebuilt") add("sidePanel", "Side panel");
  }
  const w = wordsIn(type, p);
  if (w && (type !== "sidePanel" || !n) && (w.lines.length || (w.heading && type !== "rebuilt"))) {
    add("sidePanel", "Side panel");
    add("rebuilt", type === "rebuilt" ? "Slide Rebuilder" : "Full screen: Slide Rebuilder");
    add("framed", "Text");
    add("quote", "Quote");
    add("popupBox", "Pop-up box");
  }
  return out.length > 1 && out.some((o) => o.key === now) ? { now, options: out } : null;
};

const piece = (id: string, q: Partial<Piece>) => ({ id, name: id, kind: "text", x: 0.074, w: 0.835, ...q }) as Piece;
/** A heading and its lines on a full screen, for the Slide Rebuilder: the lines come in one at a time. */
export const onFullScreen = ({ heading, lines, source }: Words): Props => {
  const all = source ? [...lines, `– ${source}`] : lines;
  const top = heading ? 0.28 : 0.12;
  // As big as the lines they wrap to leave room for.
  const rows = (perLine: number) => all.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
  const size = rows(42) <= 5 ? 1.6 : rows(56) <= 8 ? 1.2 : 1;
  const body = piece("text", { text: all.join("\n"), y: top, h: 0.88 - top, textSize: size, weight: 600 });
  const pieces = [...(heading ? [piece("heading", { role: "title", text: heading, bold: true, y: 0.09, h: 0.15, textSize: heading.length > 34 ? 1.5 : 2 })] : []), ...(all.length ? [body] : [])];
  const steps = linesInTurn(pieces);
  return { layout: "full", pieces, steps, slideImage: undefined, notes: undefined, leftOut: undefined, durationInSeconds: Math.max(8, Math.ceil(all.length * 1.5 + 4)) };
};

/** What changes on `key`'s graphic to hold what's in this one. */
const contentFor = (key: MadeKey, type: GraphicType, p: Props): Props => {
  const to = typeOfKey(key);
  const pics = picsOf(type, p);
  const lists = LISTS[to];
  if (lists && pics?.list.length && (to !== "sidePanel" || type !== "rebuilt")) {
    const some = (list: unknown[]) => (list.some((x) => x != null) ? list : undefined);
    const words = to === "sidePanel" ? { heading: pics.title, bullets: [] } : to === "fullSlide" ? {} : { title: pics.title };
    return { ...words, ...(to === "pictures" ? { arrange: key === "grid" ? "grid" : "row" } : {}), [lists[0]]: pics.list, [lists[1]]: some(pics.crops), [lists[2]]: some(pics.captions), [lists[3]]: some(pics.looks) };
  }
  const w = wordsIn(type, p) ?? { heading: "", lines: [], source: "" };
  const said = w.lines.length ? w.lines : [w.heading];
  if (to === "sidePanel") return { heading: w.heading, bullets: w.source ? [...w.lines, `– ${w.source}`] : w.lines, panelImages: undefined };
  if (to === "rebuilt") return onFullScreen(w);
  if (to === "quote") return { quote: said.join(" "), attribution: w.source, more: undefined };
  if (to === "popupBox") return { heading: w.lines.length ? w.heading : "", text: said.join("\n") };
  return { text: [w.heading, ...w.lines, ...(w.source ? [`– ${w.source}`] : [])].filter(Boolean).join("\n"), more: undefined };
};

/** Times and places that belong to what was in it before. */
const ITS_TIMES = ["itemTimes", "slideTimes", "slideZooms", "slideFocus", "slideMoves", "slideText", "slideWords", "imageTimes", "panelImageTimes", "bulletTimes", "revealTimes", "callouts", "extras"];
/** How a graphic looks, whatever it's made as. */
export const lookOf = (p: Props): Props => Object.fromEntries(["colour", "backgroundStyle", "showWatermark", "fontOverride"].map((k) => [k, p[k]]));

/**
 * `target` (that kind's settings) with what's in this graphic, its look and its place on the timeline. What's there already
 * keeps its times.
 */
export const madeAs = (key: MadeKey, type: GraphicType, p: Props, target: Props, fresh: boolean): Props => {
  const to = typeOfKey(key);
  const content = contentFor(key, type, p);
  const same = !fresh && Object.entries(content).every(([k, v]) => ["arrange", "steps", "pieces", "durationInSeconds"].includes(k) || JSON.stringify(v ?? null) === JSON.stringify(target[k] ?? null));
  // The Slide Rebuilder's pieces, moved about since, are kept if its words are the ones it had.
  const kept = to === "rebuilt" && !fresh && JSON.stringify(wordsIn(to, target)) === JSON.stringify(wordsIn(to, { ...target, ...content }));
  const cleared = same || kept ? {} : Object.fromEntries(ITS_TIMES.filter((k) => k in target).map((k) => [k, (GRAPHICS[to].defaults as Props)[k]]));
  // Text starts as the script's and a deck's does, not straight over footage.
  const text = to === "framed" && fresh ? { style: "words", backdrop: "brand", mark: "highlight", kind: undefined } : {};
  const deckWords = type === "rebuilt" ? Object.fromEntries(pieceWords(p).filter((x) => x.words.length).map(({ piece: q, words }) => [q.src, words])) : p.deckWords;
  return { ...target, ...cleared, ...text, ...(LISTS[to] && deckWords ? { deckWords: { ...target.deckWords, ...deckWords } } : {}), ...(kept ? {} : content), ...lookOf(p), resolveAt: p.resolveAt, premiereAt: p.premiereAt };
};
