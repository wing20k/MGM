// Captions from the deck (23 Dec 2026): a picture's alt text, and what its slide's notes say about where it's from. They're
// kept with the graphic (`deckWords`, by picture), to choose from under each caption. Neither goes in by itself: alt text
// is often a web page's title, and notes are often for the speaker.
import type { Piece, Step } from "../src/mgm/rebuilt";
import { newId, type Props } from "./api";

export type DeckWords = { from: "alt" | "notes"; text: string };

const tidy = (s: string) => s.replace(/[^\S\n]+/g, " ").trim();
/** Alt text worth offering: not what PowerPoint says when it has none, a file's name, or its own guess's label. */
export const cleanAlt = (alt = ""): string => {
  const t = tidy(alt.replace(/\s*(?:Description|Alt text) automatically generated.*$/is, "").replace(/\n+/g, " "));
  return /^(?:visually searched image|no alt(?:ernative)? text\b.*|image|picture|photo|graphic)?\s*\d*\.?$/i.test(t) || /^\S+\.(?:png|jpe?g|gif|svg|webp|tiff?|bmp|heic)$/i.test(t) ? "" : t;
};

const CREDIT = /©|\(c\)|https?:\/\/|\b(?:images?|pictures?|photos?|photographs?|figures?|credits?|sources?|courtesy|copyright|licen[cs]ed?|attribution|creative commons|CC[ -]BY\w*|public domain|wikimedia|getty|shutterstock|unsplash)\b/i;
const MOST_WORDS = 40;
const count = (s: string) => s.split(/\s+/).filter(Boolean).length;
/** The lines of a slide's notes that could be a caption: ones that credit a picture, or all of it if it's short. */
export const captionsInNotes = (notes = ""): string[] => {
  const lines = notes.split("\n").map(tidy).filter((l) => l && !/^\d{1,3}$/.test(l));
  const credits = lines.filter((l) => CREDIT.test(l) && count(l) <= MOST_WORDS);
  const some = credits.length ? credits : lines.length && count(lines.join(" ")) <= 25 ? [lines.join(" ")] : [];
  // "Image: “Its title” by someone": the label's for whoever reads the notes.
  return [...new Set(some.map((l) => l.replace(/^(?:images?|pictures?|photos?|figures?)\s*:\s*/i, "")).filter(Boolean))].slice(0, 4);
};

export const wordsFor = (alt?: string, notes?: string): DeckWords[] => {
  const a = cleanAlt(alt);
  return [...(a ? [{ from: "alt" as const, text: a }] : []), ...captionsInNotes(notes).filter((t) => t !== a).map((text) => ({ from: "notes" as const, text }))];
};

/** The graphic's `deckWords` with these pictures' added. */
export const withDeckWords = (was: Props["deckWords"], pics: { url: string; alt?: string; notes?: string }[]): Record<string, DeckWords[]> | undefined => {
  const next = { ...was, ...Object.fromEntries(pics.map((p) => [p.url, wordsFor(p.alt, p.notes)] as const).filter(([, w]) => w.length)) };
  return Object.keys(next).length ? next : undefined;
};

/** A rebuilt slide's pictures that could have a caption (not its icons, unless the deck describes them), with what the deck says about each. */
export const pieceWords = (p: Props): { piece: Piece; words: DeckWords[] }[] =>
  ((p.pieces ?? []) as Piece[])
    .filter((q) => q.kind === "picture" && q.name !== "panel")
    .map((piece) => ({ piece, words: wordsFor(piece.about, p.notes) }))
    .filter((x) => x.words.length || x.piece.w * x.piece.h > 0.06 || pieceCaption(p, x.piece));

const CAPTION_H = 0.07;
const captionId = (q: Piece) => `caption-of-${q.id}`;
export const pieceCaption = (p: Props, q: Piece) => ((p.pieces ?? []) as Piece[]).find((x) => x.id === captionId(q));
/** A caption under one of the Slide Rebuilder's pictures, coming in with it, or without the one it had (""). */
export const withPieceCaption = (p: Props, id: string, text: string): Props => {
  const pieces = (p.pieces ?? []) as Piece[];
  const steps = (p.steps ?? []) as Step[];
  const q = pieces.find((x) => x.id === id);
  if (!q) return {};
  const mine = captionId(q);
  if (!text) return { pieces: pieces.filter((x) => x.id !== mine), steps: steps.filter((s) => s.piece !== mine) };
  if (pieces.some((x) => x.id === mine)) return { pieces: pieces.map((x) => (x.id === mine ? { ...x, text } : x)) };
  // A picture that reaches the bottom gets smaller, to leave it room.
  const most = 0.97 - CAPTION_H;
  const s = q.y + q.h > most ? Math.max(0.3, (most - q.y) / q.h) : 1;
  const pic = s < 1 ? { ...q, x: q.x + (q.w * (1 - s)) / 2, w: q.w * s, h: q.h * s } : q;
  // Wide enough to read under a narrow picture, and on the frame.
  const w = Math.min(0.96, Math.max(pic.w, 0.2));
  const x = Math.min(0.98 - w, Math.max(0.02, pic.x + pic.w / 2 - w / 2));
  const caption: Piece = { id: mine, name: `${q.name} caption`, kind: "text", text, align: "center", textSize: 0.6, x, y: pic.y + pic.h + 0.012, w, h: CAPTION_H - 0.012 };
  const enters = steps.find((t) => t.piece === id);
  return {
    pieces: pieces.flatMap((x2) => (x2.id === id ? [pic, caption] : [x2])),
    ...(enters && /(?:-in|appear)$/.test(enters.move) ? { steps: steps.flatMap((t) => (t === enters ? [t, { id: newId(), piece: mine, move: "fade-in" as const, at: t.at }] : [t])) } : {}),
  };
};
