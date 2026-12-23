// A script's words beside a slide's picture (23 Dec 2026), as pieces for the Slide Rebuilder: the picture on the left, the
// words on the right, so either can be moved, sized or timed there.
import type { Crop } from "../src/mgm/templates";
import type { Piece, Step } from "../src/mgm/rebuilt";
import { fitText } from "../src/mgm/shared";
import { ESTIMATE, type Measure } from "../src/mgm/asRebuilt";
import { newId, type Props } from "./api";

type Picture = { url: string; name: string; alt?: string; crop: Crop | null; aspect: number }; // width over height, as cropped
const [W, H] = [1920, 1080];
const LEFT = { x: 0.05, y: 0.12, w: 0.41, h: 0.76 };
const RIGHT = { x: 0.51, w: 0.43 };
const TALL = 0.66; // the most of the frame's height the words take, without who said them
const BASE = 44; // a piece's words at Text size 1

/** The picture that says most of what a slide shows: its biggest that isn't decoration. */
export const mainPicture = <P extends { decoration: boolean; place: { w: number; h: number } | null }>(pics: P[]): P | undefined => {
  const size = (p: P) => (p.place ? p.place.w * p.place.h : 0);
  return pics.filter((p) => !p.decoration).sort((a, b) => size(b) - size(a))[0];
};

export const besidePicture = (pic: Picture, words: string, source?: string, m: Measure = ESTIMATE): Props => {
  // A quotation has its marks.
  const lines = (source ? `“${words.trim().replace(/^[“"]|[”"]$/g, "")}”` : words).split("\n").map((l) => l.trim()).filter(Boolean);
  const w = Math.min(LEFT.w, (LEFT.h * H * pic.aspect) / W);
  const h = (w * W) / pic.aspect / H;
  const picture: Piece = { id: newId(), name: "picture", kind: "picture", src: pic.url, crop: pic.crop, x: LEFT.x + (LEFT.w - w) / 2, y: LEFT.y + (LEFT.h - h) / 2, w, h, ...(pic.alt ? { about: pic.alt } : {}) };
  // As big as fits, then the words and who said them sit in the middle together.
  const [lead, gap] = [1.25, 0.4];
  const width = RIGHT.w * W;
  const size = Math.floor(fitText(lines, width, TALL * H, 60, { lineHeight: lead, gapEm: gap, min: 22 }));
  const tall = (t: string[], s: number, weight: number) => t.reduce((n, l) => n + m.lines(l, width, s, weight), 0) * s * lead + (t.length - 1) * gap * s;
  const wordsH = Math.min(0.72, (tall(lines, size, 600) + size * 0.5) / H);
  const small = Math.max(22, Math.min(30, Math.round(size * 0.6)));
  const by = source ? `– ${source.replace(/^[-–—]\s*/, "")}` : "";
  const byH = by ? (tall([by], small, 400) + small * 0.5) / H : 0;
  const between = by ? 0.025 : 0;
  const top = Math.max(0.05, (1 - wordsH - between - byH) / 2);
  const text = (name: string, t: string, y: number, height: number, px: number, more: Partial<Piece>): Piece => ({ id: newId(), name, kind: "text", text: t, x: RIGHT.x, y, w: RIGHT.w, h: height, lineHeight: lead, paraGap: gap, textSize: Math.round((px / BASE) * 100) / 100, ...more });
  const said = text(source || lines.length < 2 ? "quote" : "words", lines.join("\n"), top, wordsH, size, { weight: 600 });
  const who = by ? text("source", by, top + wordsH + between, byH, small, {}) : null;
  const steps: Step[] = [
    { id: newId(), piece: said.id, move: "fade-in", at: 0.5, ...(lines.length > 1 ? { byLine: true } : {}) },
    ...(who ? [{ id: newId(), piece: who.id, move: "fade-in" as const, at: 1.5 }] : []),
  ];
  return { layout: "full", pieces: [picture, said, ...(who ? [who] : [])], steps, aspect: W / H, slideImage: undefined, notes: undefined, leftOut: undefined, itemTimes: {}, durationInSeconds: 8 };
};
