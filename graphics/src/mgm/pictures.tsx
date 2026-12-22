// Pictures: full screen, one to four pictures side by side at a shared height (or up to nine in a grid), each
// keeping its own shape (after any crop), with an optional title above and a caption
// under each. They come in together or one after another, by a fade, a cut or a wipe.
import { MapSlot } from "./map";
import { isMapSrc, mapHasShadow } from "./mapSrc";
import { joinFilters, lookAt, lookSize, type PictureLook, shapeShadow, TintFilters, tintFilter, tintHex } from "./pictureLook";
import React from "react";
import { Img, interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, itemBeat, itemLeft, leaving, listTimes, short, useBeats } from "./beats";
import { type Area, LayoutFrame, rise } from "./layouts";
import { type Animation, type CommonProps, EASE_IN_OUT, FONT_SANS, inkOf, hasIn, hasOut, ramp, useNaturalSizes, wrapText, titleBlock, TitleLines, cropView } from "./shared";
import type { Crop } from "./templates";
import { DEFAULT_ITEM_MOVES, type ItemMoves, itemMoveStyle } from "./itemMoves";

export const MAX_PICTURES = 4; // in a row
export const MAX_GRID = 9;
/** How many it can show, by its layout. */
export const maxPictures = (p: { arrange?: "row" | "grid" }) => (p.arrange === "grid" ? MAX_GRID : MAX_PICTURES);
/** A grid's columns: chosen, or as near square as the count allows (4 are 2 × 2, 9 are 3 × 3). */
export const gridColumns = (n: number, columns?: number | null) => Math.max(1, Math.min(n, columns || Math.ceil(Math.sqrt(n))));

export type PicturesReveal = "fade" | "cut" | "up" | "right" | "down" | "left" | "move";

export type PicturesProps = CommonProps & {
  // Straight over footage (27 Nov 2026): no background, an overlay, with Text's edge round everything (textEdge). Brand if unset.
  backdrop?: "brand" | "footage";
  title?: string;
  // In a row (as they always were), or a grid (22 Dec 2026): rows of `columns` (unset: worked out), whole or filling equal boxes.
  arrange?: "row" | "grid";
  columns?: number | null;
  gridFit?: "whole" | "fill";
  // Per picture, by position: the picture, its crop and its caption.
  pictures?: string[];
  crops?: (Crop | null | undefined)[];
  captions?: (string | null | undefined)[];
  looks?: (PictureLook | null | undefined)[]; // see-through pictures: colour, shadow; any: size
  comeIn?: "together" | "turn";
  between?: number; // seconds between pictures, when they come in one after another
  reveal?: PicturesReveal;
  revealSeconds?: number; // how long a fade or wipe takes
  itemMoves?: ItemMoves; // reveal "move": each comes in by this move (they stay, so only its way in)
  animation?: Animation;
};

const CAPTION_LINES = 2;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** When each picture starts to come in, and how long it all takes to arrive and be seen. */
export const picturesPlan = (p: PicturesProps) => {
  const n = Math.min(maxPictures(p), (p.pictures ?? []).length);
  const start = hasIn(p.animation) ? 0.3 : 0;
  const between = p.comeIn === "turn" ? (p.between ?? 0.8) : 0;
  // Evenly spaced, or from Resolve markers (`pic:<n>`, following on at the time between).
  const at = listTimes(p.itemTimes, (i) => `pic:${i}`, n, start, between).chain;
  const len = p.reveal === "cut" ? 0 : p.reveal === "move" ? 0.8 : (p.revealSeconds ?? 0.8);
  // The last one in, a moment to look at them all, then any out animation.
  const needs = (at[n - 1] ?? start) + len + 1.5 + (hasOut(p.animation) ? 0.5 : 0);
  return { n, at, len, needs };
};

/**
 * The title and caption space, and each picture's size: a shared height, its own
 * shape, and all of them scaled down together if the row is too wide for the area.
 * Shared with the quality check, which compares it with each picture's pixels.
 */
export const picturesLayout = (p: PicturesProps, natural: ({ w: number; h: number } | null)[], area: Pick<Area, "width" | "height" | "u">) => {
  const { width: w, height: h, u } = area;
  const images = (p.pictures ?? []).slice(0, maxPictures(p));
  const title = (p.title ?? "").trim();
  const { size: titleSize, lines: titleLines, h: titleH } = titleBlock(title, w, u, p.textScale, 40);
  const cols = p.arrange === "grid" ? gridColumns(images.length, p.columns) : Math.max(1, images.length);
  const rowCount = Math.max(1, Math.ceil(images.length / cols));
  const gap = (p.arrange === "grid" ? 36 : 60) * u;
  const captionSize = Math.round((rowCount > 2 ? 28 : 36) * u * p.textScale);
  const inRow = <T,>(list: T[], r: number) => list.slice(r * cols, (r + 1) * cols);
  const lineH = captionSize * 1.25;
  const said = images.map((_, i) => (p.captions?.[i] ?? "").trim());

  const fit = (captionRows: number) => {
    const captionH = captionRows ? captionRows * lineH + 22 * u : 0;
    const aspects = images.map((_, i) => {
      const k = p.crops?.[i] ?? { t: 0, r: 0, b: 0, l: 0 };
      const nat = natural[i];
      return nat && nat.w > 0 && nat.h > 0 ? (nat.w * (1 - k.l - k.r)) / (nat.h * (1 - k.t - k.b)) : 3 / 4;
    });
    const stage = (h - titleH - gap * (rowCount - 1)) / rowCount - captionH;
    if (p.arrange === "grid" && p.gridFit === "fill") {
      const boxW = (w - gap * (cols - 1)) / cols;
      return { boxes: aspects.map(() => ({ w: boxW, h: stage })), captionH, boxH: stage };
    }
    // Whole: every picture at one height, the most that fits the widest row.
    const widest = Array.from({ length: rowCount }, (_, r) => {
      const row = inRow(aspects, r);
      return (w - gap * Math.max(0, row.length - 1)) / Math.max(0.01, row.reduce((a, b) => a + b, 0));
    });
    const boxH = Math.min(stage, ...widest);
    return { boxes: aspects.map((a) => ({ w: boxH * a, h: boxH })), captionH, boxH };
  };

  // Captions wrap to their own picture's width, which depends on the room they leave:
  // fit with two lines kept for them, then again with only the lines they need.
  const wrapAll = (boxes: { w: number }[]) => said.map((c, i) => (c ? wrapText(c, boxes[i].w, captionSize) : []));
  const first = fit(said.some(Boolean) ? CAPTION_LINES : 0);
  const rows = Math.min(CAPTION_LINES, Math.max(0, ...wrapAll(first.boxes).map((l) => l.length)));
  const { boxes, captionH, boxH } = fit(rows);
  const wrapped = wrapAll(boxes);
  // Where each is in the area, its rows centred across and the lot centred under the title.
  const top = titleH + (h - titleH - (boxH + captionH) * rowCount - gap * (rowCount - 1)) / 2;
  const spots = boxes.map((_, i) => {
    const r = Math.floor(i / cols);
    const row = inRow(boxes, r);
    const rowW = row.reduce((a, b) => a + b.w, 0) + gap * Math.max(0, row.length - 1);
    return { x: (w - rowW) / 2 + row.slice(0, i - r * cols).reduce((a, b) => a + b.w + gap, 0), y: top + r * (boxH + captionH + gap) };
  });
  // Filling its box, a picture is cropped evenly to the box's shape, inside its own crop.
  const crops = images.map((src, i): Crop | null => {
    const k = p.crops?.[i] ?? null;
    const nat = natural[i];
    if (p.arrange !== "grid" || p.gridFit !== "fill" || isMapSrc(src) || !nat?.w || !nat.h) return k;
    const c = k ?? { t: 0, r: 0, b: 0, l: 0 };
    const [cw, ch] = [1 - c.l - c.r, 1 - c.t - c.b];
    const by = (nat.w * cw) / (nat.h * ch) / (boxes[i].w / boxes[i].h);
    const [dx, dy] = by > 1 ? [(cw - cw / by) / 2, 0] : [0, (ch - ch * by) / 2];
    return { t: c.t + dy, r: c.r + dx, b: c.b + dy, l: c.l + dx };
  });
  return {
    cols,
    spots,
    crops,
    titleSize,
    titleLines,
    titleH,
    gap,
    captionSize,
    lineH,
    captionH,
    boxH,
    boxes,
    captions: wrapped.map((l) => l.slice(0, CAPTION_LINES)),
    // Captions too long for two lines lose their end, and the form says so.
    captionCut: wrapped.map((l) => l.length > CAPTION_LINES),
  };
};

const PicturesContent: React.FC<{ p: PicturesProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { width: w, height: h, u } = area;
  const images = (p.pictures ?? []).slice(0, maxPictures(p));
  const natural = useNaturalSizes(images.map((src) => `${p.assetBase}${src}`));
  const { titleSize, titleLines, titleH, gap, captionSize, lineH, captionH, boxH, boxes, captions, cols, spots, crops } = picturesLayout(p, natural, area);
  const plan = picturesPlan(p);
  const at = plan.at.map((t, i) => itemAt(p.itemTimes, `pic:${i}`, t));
  const { len } = plan;
  const titleAt = itemAt(p.itemTimes, "title", area.start);
  const reveal = p.reveal ?? "fade";
  const title = (p.title ?? "").trim();

  useBeats([
    ...(title ? [{ at: titleAt, label: short(title), kind: "note", ...itemBeat(p.itemTimes, "title") } as Beat] : []),
    ...images.map((_, i): Beat => ({
      at: at[i],
      label: short(`Picture ${i + 1}${captions[i].length ? `: ${captions[i].join(" ")}` : ""}`),
      kind: "item",
      ...itemBeat(p.itemTimes, `pic:${i}`),
    })),
  ]);

  const stageH = h - titleH;
  // Each picture's box on the frame, for a move: the row is centred in the area, which sits
  // where the layout puts it (as the Full-screen slide's).
  const { width: fw, height: fh } = useVideoConfig();
  const onFrame = (i: number) => {
    const s = lookSize(lookAt(p.looks, i, images[i]));
    const x = fw * 0.074 + spots[i].x;
    const y = fh * 0.073 + spots[i].y;
    // Smaller than its space, it sits on its caption (or in the middle).
    const sw = boxes[i].w * s;
    const sh = boxH * s;
    // The picture as drawn, and the column it's in (with its caption), which the move goes on.
    return { box: { x: x + (boxes[i].w - sw) / 2, y: y + (captionH > 0 ? boxH - sh : (boxH - sh) / 2), w: sw, h: sh }, el: { x, y } };
  };
  const rowsOf = (cells: React.ReactNode[]) =>
    cells.length <= cols
      ? cells
      : Array.from({ length: Math.ceil(cells.length / cols) }, (_, r) => (
          <div key={r} style={{ display: "flex", justifyContent: "center", columnGap: gap }}>
            {cells.slice(r * cols, (r + 1) * cols)}
          </div>
        ));
  return (
    <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
      <TintFilters hexes={images.map((src, i) => tintHex(lookAt(p.looks, i, src), p.colour))} />
      <TitleLines lines={titleLines} size={titleSize} style={{ position: "absolute", left: 0, right: 0, top: 0, ...leaving(rise(ramp(frame, fps, titleAt, 0.6), u), itemLeft(p.itemTimes, "title", frame, fps)) }} />
      {images.length === 0 && (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44 * u, opacity: 0.7 }}>
          Add some pictures
        </div>
      )}
      <div style={{ position: "absolute", left: 0, right: 0, top: titleH, height: stageH, display: "flex", alignItems: "center", justifyContent: "center", columnGap: gap, ...(images.length > cols ? { flexDirection: "column", rowGap: gap } : {}) }}>
        {rowsOf(images.map((src, i) => {
          const box = boxes[i];
          const k = crops[i];
          const r = reveal === "cut" || reveal === "move"
            ? (frame / fps >= at[i] ? 1 : 0)
            : interpolate(frame, [at[i] * fps, (at[i] + len) * fps], [0, 1], { ...clamp, easing: EASE_IN_OUT });
          const cut = (1 - r) * 100;
          const clip =
            reveal === "up" ? `inset(${cut}% 0 0 0)` :
            reveal === "down" ? `inset(0 0 ${cut}% 0)` :
            reveal === "right" ? `inset(0 ${cut}% 0 0)` :
            reveal === "left" ? `inset(0 0 0 ${cut}%)` :
            undefined;
          const captionIn = ramp(frame, fps, at[i] + len * 0.5, 0.45);
          const look = lookAt(p.looks, i, src);
          const size = lookSize(look);
          const shadow = isMapSrc(src) && !mapHasShadow(src)
            ? {}
            : look.cutout
              ? { filter: shapeShadow(look, u) }
              : clip
                ? { filter: `drop-shadow(0 ${18 * u}px ${30 * u}px rgba(0,0,0,0.45))` }
                : { boxShadow: `0 ${18 * u}px ${60 * u}px rgba(0,0,0,0.45)` };
          // The picture and its caption move together, about the picture.
          const moved = reveal === "move" ? itemMoveStyle(p.itemMoves ?? DEFAULT_ITEM_MOVES, onFrame(i).box, fw, fh, at[i], null, frame / fps, onFrame(i).el) : {};
          return (
            <div
              key={i}
              style={{
                width: box.w,
                flex: "none",
                ...moved,
                opacity: Number(moved.opacity ?? 1) * itemLeft(p.itemTimes, `pic:${i}`, frame, fps),
              }}
            >
              {/* In a wipe the shadow follows what's been uncovered, so there's no empty card ahead of it. */}
              <div
                style={{
                  width: box.w,
                  height: boxH,
                  lineHeight: 0,
                  ...shadow,
                  // Smaller than its space, a picture sits on its caption (or in the middle, with none).
                  ...(size < 1 ? { scale: String(size), transformOrigin: captionH > 0 ? "50% 100%" : "50% 50%" } : {}),
                  ...(reveal === "fade" ? rise(r, u) : reveal === "cut" ? { opacity: r } : {}),
                }}
              >
                {isMapSrc(src) ? (
                  <MapSlot src={src} assetBase={p.assetBase} seconds={frame / fps - at[i]} width={box.w} height={boxH} u={u} style={{ clipPath: clip }} />
                ) : (
                <Img
                  src={`${p.assetBase}${src}`}
                  style={{
                    display: "block",
                    width: "100%",
                    height: "100%",
                    clipPath: clip,
                    filter: joinFilters(tintFilter(look, p.colour)),
                    ...cropView(k),
                  }}
                />
                )}
              </div>
              {captionH > 0 && (
                <div style={{ height: captionH, paddingTop: 22 * u, boxSizing: "border-box", textAlign: "center", fontSize: captionSize, fontWeight: 600, lineHeight: `${lineH}px`, ...rise(captionIn, u, 12) }}>
                  {captions[i].map((l, j) => (
                    <div key={j}>{l}</div>
                  ))}
                </div>
              )}
            </div>
          );
        }))}
      </div>
    </div>
  );
};

export const Pictures: React.FC<PicturesProps> = (p) => (
  <LayoutFrame {...p} layout="full" footage={p.backdrop === "footage"}>
    {(area) => <PicturesContent p={p} area={area} />}
  </LayoutFrame>
);
