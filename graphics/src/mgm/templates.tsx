// Core motion graphic templates: Side panel, Pop-up box, Lower third, and Slides.
// Layouts are sized at 1920×1080; every pixel value is multiplied by `u` so other frame
// sizes scale the same way.
import { MapSlot } from "./map";
import { joinFilters, lookAt, lookSize, type PictureLook, shapeShadow, TintFilters, tintFilter, tintHex } from "./pictureLook";
import { isMapSrc, mapHasShadow, mapNaturalSize } from "./mapSrc";
import React, { useEffect, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, Img, interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { accentOf, type Animation, BrandFill, colourById, type CommonProps, darkInk, darkInkA, edgeOfText, type TextEdge, inkA, inkOf, onWhite, exitRamp, fitText, FONT_SANS, FONT_SERIF, EASE_IN_OUT, EASE_OUT, hasIn, hasOut, moves, ramp, textLines, useNaturalSizes, cropView } from "./shared";
import { shiftHex } from "../brand";
import { type Beat, hasMarks, itemAt, itemBeat, itemLeft, listTimes, markedAt, outBeat, short, useBeats } from "./beats";
import { type ItemMoves, itemGoneAt, itemMoveStyle, itemOutTimes } from "./itemMoves";
import { type Callout, CALLOUT_KINDS, CalloutLayer, calloutsInCrop, calloutSpan, zoomStyle, alignAcross, type TextAlign } from "./callouts";
import { type Extra, PinnedExtras, pinnedBeat, pinnedCallouts, pinnedTo } from "./extras";

const useUnits = () => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  return { frame, fps, width, height, durationInFrames, u: width / 1920 };
};

/* ------------------------------------------------------------------ */
/* Side panel: bullets, and images, on a full-height panel.             */
/* ------------------------------------------------------------------ */

export type SidePanelProps = CommonProps & TextEdge & {
  side: "left" | "right";
  widthPct: number;
  // "panel" (if unset): bullets on the coloured side panel. "footage": floating bullets with no bar over video.
  backdrop?: "panel" | "footage";
  bullets: string[];
  bulletStyle: BulletStyle;
  stagger: number;
  // Optional so graphics saved before these existed still open.
  animation?: Animation;
  firstDelay?: number;
  heading?: string;
  // Before 12 Nov 2026: each bullet's start from Resolve markers, by position. Now in
  // `itemTimes` (`bullet:<n>`, following), moved there by upgradeTimes (registry.ts).
  bulletTimes?: number[] | null;
  // Images in one spot under the text, each replacing the last. Images, crops and
  // captions go together by position. With images, the text has no bullet markers.
  panelImages?: string[];
  panelCrops?: (Crop | null | undefined)[];
  panelCaptions?: (string | null | undefined)[];
  panelLooks?: (PictureLook | null | undefined)[]; // see-through pictures: colour, shadow; any: size
  // Before 12 Nov 2026: when each image comes in, by position. Now `itemTimes` `image:<n>`
  // (following: an image without one comes `imageGap` after the one before).
  panelImageTimes?: (number | null)[] | null;
  imageDelay?: number; // when the first comes in
  imageGap?: number;
  imageTransition?: SlideTransition | "move"; // move: each comes in and goes by `imageMoves`
  imageMoves?: ItemMoves;
  imageSizePct?: number; // the tallest an image can be, as % of the room under any heading (empty: all that's left)
  bulletReveal?: "rise" | "move"; // move: each bullet comes in by `bulletMoves` (empty: rise)
  bulletMoves?: ItemMoves;
};

/** The panel's bullets with words: timings go by this. */
export const sidePanelBullets = (p: Pick<SidePanelProps, "bullets">) => (p.bullets ?? []).filter((b) => b.trim());

export const bulletKey = (i: number) => `bullet:${i}`;
export const panelImageKey = (i: number) => `image:${i}`;

/**
 * When each side panel bullet starts: `chain` from marker times and an even gap, `at` with the
 * times set on the timeline too.
 */
export const sidePanelTimes = (count: number, p: Pick<SidePanelProps, "itemTimes" | "firstDelay" | "stagger">) =>
  listTimes(p.itemTimes, bulletKey, count, p.firstDelay ?? 0.5, p.stagger);

/** When each side panel image comes in: never before the one ahead of it. */
export const sidePanelImageTimes = (p: Pick<SidePanelProps, "panelImages" | "itemTimes" | "imageDelay" | "imageGap">) => {
  const gap = p.imageGap ?? 3;
  const times: number[] = [];
  (p.panelImages ?? []).forEach((_, i) => {
    const own = markedAt(p.itemTimes, panelImageKey(i));
    if (!i) times.push(typeof own === "number" ? own : (p.imageDelay ?? 0.3));
    else times.push(typeof own === "number" ? Math.max(times[i - 1] + 0.1, own) : times[i - 1] + gap);
  });
  return times;
};

/** The panel's sizes and its heading's, which the text and images fit around. */
const panelMeasure = (p: SidePanelProps, width: number, height: number) => {
  const u = width / 1920;
  const panelW = Math.round((width * p.widthPct) / 100);
  const pad = { top: 95 * u, right: 60 * u, bottom: 170 * u, left: 70 * u };
  const textW = panelW - pad.left - pad.right - 40 * u;
  const heading = (p.heading ?? "").trim();
  return { panelW, pad, textW, heading, ...headingFit(heading, textW, height, u, p.textScale) };
};

/**
 * A heading over bullets (the side panel's, and a full-screen slide remade from its words): larger and bolder, then a
 * short rule; the bullets fit the rest. Its size, the rule's thickness and the height it all takes.
 */
export const headingFit = (heading: string, textW: number, height: number, u: number, textScale: number) => {
  const headSize = heading ? fitText([heading], textW, height * 0.28, 66 * u * textScale, { lineHeight: 1.15, gapEm: 0 }) : 0;
  const ruleW = 5 * u;
  const headBlock = heading ? textLines(heading, textW, headSize) * headSize * 1.15 + headSize * 0.45 + ruleW + headSize * 0.75 : 0;
  return { headSize, ruleW, headBlock };
};

/** A heading and its rule, as `headingFit` measures them, over bullets `size` px (their gap is `size` × 0.8). */
export const WordsHeading: React.FC<{ heading: string; headSize: number; ruleW: number; size: number; u: number; ink: string; opacity?: number; rise?: number; ruleStyle?: React.CSSProperties }> = ({ heading, headSize, ruleW, size, u, ink, opacity = 1, rise = 0, ruleStyle }) => (
  <div style={{ opacity, translate: `0 ${rise}px`, marginBottom: headSize * 0.75 - size * 0.8 }}>
    <div style={{ fontSize: headSize, fontWeight: 700, lineHeight: 1.15, textWrap: "balance" } as React.CSSProperties}>{heading}</div>
    <div style={{ width: 90 * u, height: ruleW, marginTop: headSize * 0.45, background: ink, opacity: 0.85, ...ruleStyle }} />
  </div>
);

/** A bullet's marker, in the space `indent` ems wide that the words sit in from. */
export const BulletMarker: React.FC<{ marker: BulletStyle; indent: number; i: number }> = ({ marker, indent, i }) => (
  <span style={{ display: "inline-block", width: `${indent}em`, textIndent: 0 }}>
    {marker === "diamond" ? (
      // Drawn as a small rotated square so it renders consistently across every brand font.
      <span style={{ display: "inline-block", width: "0.3em", height: "0.3em", background: "currentColor", rotate: "45deg", verticalAlign: "0.22em", marginLeft: "0.05em" }} />
    ) : (
      bulletMark(marker, i)
    )}
  </span>
);

/** The largest an image can be: unless set, whatever the words leave. */
export const panelImageSizePct = (p: SidePanelProps) => p.imageSizePct ?? 100;

// px at 1080p: images give way before the words get smaller than this. Set by hand, an
// image can go on until they reach the smaller size.
const PANEL_WORDS_AUTO = 38;
const PANEL_WORDS_MIN = 30;

/**
 * The spot the images share, with room for two lines of caption if any image has one.
 * Each image fits the panel's column and the height allowed, keeping its shape, and the
 * spot is as tall as the tallest, so the text doesn't move.
 */
export const panelImageSlot = (p: SidePanelProps, natural: ({ w: number; h: number } | null)[], width: number, height: number) => {
  if (!p.panelImages?.length) return null;
  const u = width / 1920;
  const { panelW, pad, textW, headBlock } = panelMeasure(p, width, height);
  const colW = panelW - pad.left - pad.right;
  const room = height - pad.top - pad.bottom - headBlock;
  // Captions share a size: the largest at which each fits its two lines.
  const captions = p.panelImages.map((_, i) => (p.panelCaptions?.[i] ?? "").trim());
  const capMax = Math.round(32 * u * p.textScale);
  const capLines = capMax * 1.25 * 2;
  const capSize = captions.some(Boolean)
    ? Math.min(...captions.filter(Boolean).map((c) => fitText([c], colW, capLines, capMax, { lineHeight: 1.25, gapEm: 0 })))
    : 0;
  const capH = capSize ? capLines + 14 * u : 0;
  // The words' height at the smallest they should go, with the gap between them and the images.
  const words = sidePanelBullets(p);
  const least = ((p.imageSizePct == null ? PANEL_WORDS_AUTO : PANEL_WORDS_MIN) * width * p.textScale) / 1920;
  const wordsH = words.length ? words.reduce((h, b) => h + textLines(b, textW, least) * least * 1.2, 0) + words.length * least * 0.8 : 0;
  const maxH = Math.min((room * panelImageSizePct(p)) / 100, Math.max(room * 0.15, room - wordsH)) - capH;
  const boxes = p.panelImages.map((_, i) => {
    const nat = natural[i];
    if (!nat || !nat.w || !nat.h) return null;
    const k = p.panelCrops?.[i] ?? { t: 0, r: 0, b: 0, l: 0 };
    const w = nat.w * (1 - k.l - k.r);
    const h = nat.h * (1 - k.t - k.b);
    const f = Math.min(colW / w, maxH / h);
    return { w: w * f, h: h * f, f };
  });
  const known = boxes.filter((b) => b !== null);
  const imageH = known.length ? Math.max(...known.map((b) => b.h)) : maxH;
  return { colW, boxes, imageH, h: imageH + capH, captions, capSize, capGap: 10 * u };
};

/**
 * Where everything on a side panel is (pixels on the panel), for the template and for a Slide
 * Rebuilder copy: the heading, the bullets' text size, and the images' spot and each image's box.
 */
export const sidePanelPlaces = (p: SidePanelProps, natural: ({ w: number; h: number } | null)[], width: number, height: number) => {
  const u = width / 1920;
  const m = panelMeasure(p, width, height);
  const { pad, textW, headBlock } = m;
  const images = p.panelImages ?? [];
  const bullets = sidePanelBullets(p);
  const slot = panelImageSlot(p, natural, width, height);
  // The spot takes its height and a gap (which goes with the text size) to the text above it.
  const maxSize = 46 * u * p.textScale;
  const room = height - pad.top - pad.bottom - headBlock;
  const gaps = bullets.length ? 1 : 0;
  let size = fitText(bullets, textW, room, maxSize);
  if (slot) {
    size = 16;
    for (let s = Math.floor(maxSize); s > 16; s--) {
      if (fitText(bullets, textW, room - slot.h - s * 0.8 * gaps, s) === s) {
        size = s;
        break;
      }
    }
  }
  // Where the images' spot is: under the heading and the bullets (as the column lays them out).
  const bulletH = (b: string) => textLines(b, textW, size) * size * 1.2;
  const slotTop = pad.top + headBlock + bullets.reduce((h, b) => h + bulletH(b) + size * 0.8, 0);
  // Each image as drawn (its look's size too), centred in the spot.
  const imageBox = (i: number) => {
    const box = slot?.boxes[i];
    const s = lookSize(lookAt(p.panelLooks, i, images[i]));
    const w = (box?.w ?? slot?.colW ?? 0) * s;
    const h = (box?.h ?? slot?.imageH ?? 0) * s;
    return { x: pad.left + ((slot?.colW ?? 0) - w) / 2, y: slotTop + ((slot?.imageH ?? 0) - h) / 2, w, h };
  };
  // Each bullet's box, the text column's width.
  const bulletBox = (i: number) => {
    const y = pad.top + headBlock + bullets.slice(0, i).reduce((h, b) => h + bulletH(b) + size * 0.8, 0);
    return { x: pad.left, y, w: textW, h: bulletH(bullets[i] ?? "") };
  };
  return { ...m, images, bullets, slot, size, bulletH, slotTop, imageBox, bulletBox };
};

export const SidePanel: React.FC<SidePanelProps> = (p) => {
  const { frame, fps, width, height, durationInFrames, u } = useUnits();
  const images = p.panelImages ?? [];
  const natural = useNaturalSizes(images.map((src) => `${p.assetBase}${src}`));
  const { panelW, pad, heading, headSize, ruleW, bullets, slot, size, slotTop, imageBox: moveBox, bulletBox } = sidePanelPlaces(p, natural, width, height);
  const footage = p.backdrop === "footage";
  const { enter, exit } = moves(frame, fps, durationInFrames, p.animation);
  const offset = footage ? 0 : (1 - enter + exit) * panelW * (p.side === "left" ? -1 : 1);
  const outOpacity = footage ? 1 - exit : 1;
  const { words: wordsEdge, shapes: shapesEdge } = footage ? edgeOfText(p, size) : { words: {}, shapes: {} };
  const firstDelay = p.firstDelay ?? 0.5;

  const marker = images.length ? "" : p.bulletStyle;
  const indent = marker ? bulletIndent(marker, bullets.length) : 0; // em
  const imageAt = sidePanelImageTimes(p);
  const headAt = itemAt(p.itemTimes, "head", hasIn(p.animation) ? 0.3 : 0);
  const headIn = (hasIn(p.animation) || headAt > 0 ? ramp(frame, fps, headAt, 0.45) : 1) * itemLeft(p.itemTimes, "head", frame, fps);
  const times = sidePanelTimes(bullets.length, { ...p, firstDelay }).at;
  const own = (i: number) => markedAt(p.itemTimes, bulletKey(i)) !== undefined;
  const bulletAt = (i: number) => times[i];
  useBeats([
    ...(heading ? [{ at: headAt, label: short(heading), kind: "note", ...itemBeat(p.itemTimes, "head") } as Beat] : []),
    // A bullet with a time from Resolve markers drags that time; otherwise it gets one of its own.
    ...bullets.map((b, i): Beat => ({
      at: bulletAt(i),
      label: short(b),
      kind: "item",
      id: own(i) || i ? undefined : "bullet0",
      ...itemBeat(p.itemTimes, `bullet:${i}`),
    })),
    ...images.map((_, i): Beat => ({ at: imageAt[i], label: `Image ${i + 1}`, kind: "slide", id: `itime${i}`, lane: "Images", until: imageAt[i + 1] })),
    ...outBeat(durationInFrames, fps, p.animation),
  ]);

  // With a move, each bullet comes in by it and stays (they build up, as rising ones do).
  const bulletMove = p.bulletReveal === "move";
  const bulletEl = (b: string, i: number) => {
    const t = ramp(frame, fps, bulletAt(i), 0.45);
    const move = bulletMove ? itemMoveStyle(p.bulletMoves!, bulletBox(i), panelW, height, bulletAt(i), null, frame / fps) : null;
    return (
      <div
        key={i}
        style={{
          ...move,
          opacity: (move ? Number(move.opacity) : t) * itemLeft(p.itemTimes, `bullet:${i}`, frame, fps),
          translate: move ? undefined : `0 ${(1 - t) * 20 * u}px`,
          paddingLeft: `${indent}em`,
          textIndent: `-${indent}em`,
        }}
      >
        {marker && marker !== "none" ? <BulletMarker marker={marker} indent={indent} i={i} /> : null}
        {b}
      </div>
    );
  };

  // Images change as full-screen slides do: centred on the time, and sliding across the whole panel.
  // With a move, each comes in at its time by the move and goes by its own before the next.
  const moving = p.imageTransition === "move";
  const transition = moving ? "cut" : (p.imageTransition ?? "fade");
  const outAt = moving && slot ? itemOutTimes(p.imageMoves!, imageAt, moveBox, panelW, height) : [];
  const half = (0.6 * fps) / 2;
  const at = (k: number) => imageAt[k] * fps;
  const change = (k: number) => interpolate(frame, [at(k) - half, at(k) + half], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_IN_OUT });
  const imageEl = (src: string, i: number) => {
    if (!slot) return null;
    const last = i === images.length - 1;
    const from = !i ? at(0) : transition === "cut" ? at(i) : at(i) - half;
    const to = moving ? itemGoneAt(p.imageMoves!, moveBox(i), panelW, height, imageAt[i], outAt[i]) * fps : last ? Infinity : transition === "cut" ? at(i + 1) : at(i + 1) + half;
    if (frame < from || frame >= to) return null;
    const first = !i && !moving ? ramp(frame, fps, imageAt[0], 0.45) : 1;
    const opacity = first * (i && transition === "fade" ? change(i) : 1) * (!last && transition === "fade" ? 1 - change(i + 1) : 1);
    const x = transition === "slide" ? (i ? (1 - change(i)) * panelW : 0) - (last ? 0 : change(i + 1) * panelW) : 0;
    const look = lookAt(p.panelLooks, i, src);
    const s = lookSize(look);
    const box = slot.boxes[i];
    const k = p.panelCrops?.[i];
    // Smaller than its space, a picture stays in the middle of it.
    const boxW = (box?.w ?? slot.colW) * s;
    const boxH = (box?.h ?? slot.imageH) * s;
    const top = (slot.imageH - boxH) / 2;
    const caption = slot.captions[i];
    // The caption comes in just after its image. Fading, it goes first, so two never overlap.
    const capIn = ramp(frame, fps, imageAt[i] + 0.25, 0.4);
    const capOut = !last && transition === "fade" && !moving ? interpolate(frame, [at(i + 1) - half - 0.3 * fps, at(i + 1) - half], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
    // Moving, the picture and its caption go in a box at the picture's place, which the move moves.
    const mb = moveBox(i);
    const left = moving ? 0 : (slot.colW - boxW) / 2;
    const pTop = moving ? 0 : top;
    const content = (
      <>
        {isMapSrc(src) ? (
          <MapSlot
            src={src}
            assetBase={p.assetBase}
            seconds={frame / fps - imageAt[i]}
            width={boxW}
            height={boxH}
            u={u}
            style={{
              position: "absolute",
              left,
              top: pTop,
              opacity: moving ? 1 : opacity,
              translate: moving ? undefined : `${x}px ${(1 - first) * 20 * u}px`,
              boxShadow: mapHasShadow(src) ? `0 ${10 * u}px ${34 * u}px rgba(0,0,0,0.4)` : undefined,
            }}
          />
        ) : (
          <Img
            src={`${p.assetBase}${src}`}
            style={{
              position: "absolute",
              left,
              top: pTop,
              width: boxW,
              height: boxH,
              objectFit: box ? undefined : "contain",
              opacity: moving ? 1 : opacity,
              translate: moving ? undefined : `${x}px ${(1 - first) * 20 * u}px`,
              // A see-through picture has no box to shadow: its shadow follows its shape.
              boxShadow: look.cutout ? undefined : `0 ${10 * u}px ${34 * u}px rgba(0,0,0,0.4)`,
              filter: joinFilters(tintFilter(look, p.colour), shapeShadow(look, u)),
              // object-view-box crops the image and gives it the cropped shape.
              ...cropView(k),
            }}
          />
        )}
        {caption && (
          <div
            style={{
              position: "absolute",
              left: moving ? -(slot.colW - boxW) / 2 : 0,
              width: slot.colW,
              top: pTop + boxH + slot.capGap,
              textAlign: "center",
              fontSize: slot.capSize,
              lineHeight: 1.25,
              opacity: (i && transition === "fade" ? change(i) : 1) * capIn * (1 - capOut),
              translate: `${x}px ${(1 - capIn) * 12 * u}px`,
            }}
          >
            {caption}
          </div>
        )}
      </>
    );
    if (!moving) return <React.Fragment key={i}>{content}</React.Fragment>;
    return (
      <div key={i} style={{ position: "absolute", left: mb.x - pad.left, top: mb.y - slotTop, width: mb.w, height: mb.h, ...itemMoveStyle(p.imageMoves!, mb, panelW, height, imageAt[i], outAt[i], frame / fps) }}>
        {content}
      </div>
    );
  };

  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          width: panelW,
          [p.side]: 0,
          translate: offset ? `${offset}px 0` : undefined,
          opacity: outOpacity,
        }}
      >
        {!footage && <BrandFill colour={p.colour} style={p.backgroundStyle} assetBase={p.assetBase} frameWidth={width} frameHeight={height} showWatermark={p.showWatermark} />}
        <TintFilters hexes={images.map((src, i) => tintHex(lookAt(p.panelLooks, i, src), p.colour))} />
        <div
          style={{
            position: "absolute",
            inset: 0,
            padding: `${pad.top}px ${pad.right}px ${pad.bottom}px ${pad.left}px`,
            display: "flex",
            flexDirection: "column",
            gap: size * 0.8,
            fontFamily: FONT_SANS,
            fontWeight: 600,
            fontSize: size,
            lineHeight: 1.2,
            color: inkOf(p.colour),
            ...wordsEdge,
            // Moving bullets don't go past the panel's sides.
            clipPath: bulletMove && !footage ? `inset(${-height}px 0 ${-height}px 0)` : undefined,
          }}
        >
          {heading && <WordsHeading heading={heading} headSize={headSize} ruleW={ruleW} size={size} u={u} ink={inkOf(p.colour)} opacity={headIn} rise={(1 - headIn) * 16 * u} ruleStyle={shapesEdge} />}
          {bullets.map(bulletEl)}
          {slot && (
            // Clipped at the panel's edges, for images sliding across; the shadow still shows.
            <div
              style={{
                position: "relative",
                flex: "none",
                width: slot.colW,
                height: slot.h,
                // Moving, things can go off the top or bottom of the frame, but not past the panel's sides.
                clipPath: `inset(${(moving ? -height : -60) * u}px ${-pad.right}px ${(moving ? -height : -60) * u}px ${-pad.left}px)`,
              }}
            >
              {images.map(imageEl)}
            </div>
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ */
/* Pop-up box: rises from the bottom, text appears, all drops away.    */
/* ------------------------------------------------------------------ */

export type PopupBoxProps = CommonProps & {
  text: string;
  widthPct: number;
  heightPct: number;
  animation?: Animation;
  // Optional so graphics saved before these existed still open.
  heading?: string;
  headingAlign?: "left" | "center" | "right"; // against the text's edges
  textDelay?: number; // seconds until the text appears
  stagger?: number; // seconds between lines; 0: all together
  revealTimes?: (number | null)[] | null; // before 12 Nov 2026: lines' marker times, now `itemTimes` `line:<n>`
  lineReveal?: "fade" | "move"; // move: each line comes in by `lineMoves` (empty: fade)
  lineMoves?: ItemMoves;
};

const POPUP_HEADING = 1.25; // heading size, relative to the text

/** A pop-up box's sizes, words and timings, for the template and for a Slide Rebuilder copy. */
export const popupBoxPlan = (p: PopupBoxProps, width: number, height: number) => {
  const u = width / 1920;
  const boxW = Math.round((width * p.widthPct) / 100);
  const boxH = Math.round((height * p.heightPct) / 100);
  const textDelay = p.textDelay ?? 0.45;
  const stagger = p.stagger ?? 0;
  // Side padding is symmetric and wide enough to keep text clear of the logo.
  const padX = p.backgroundStyle === "solid" ? 70 * u : 190 * u;
  const padY = 26 * u;
  const lines = p.text.split("\n").filter((l) => l.trim());
  const textW = boxW - 2 * padX;
  const textH = boxH - 2 * padY;
  let size = fitText(lines, textW, textH, 60 * u * p.textScale, { gapEm: 0 });
  // A heading goes above the text, larger and bolder; both shrink together to fit.
  const heading = (p.heading ?? "").trim();
  if (heading) {
    const fits = (s: number) =>
      textLines(heading, textW, s * POPUP_HEADING) * s * POPUP_HEADING * 1.15 +
      s * 0.2 +
      lines.reduce((n, l) => n + textLines(l, textW, s), 0) * s * 1.2 <=
      textH;
    while (size > 16 && !fits(size)) size--;
  }
  // The heading first, then the lines, together or one after another (or at times of their own).
  const own = hasMarks(p.itemTimes, "line:");
  // Lines that come in together share one time.
  const apart = stagger > 0 || own;
  const lineKey = (i: number) => `line:${apart ? i : 0}`;
  const lineTimes = listTimes(p.itemTimes, lineKey, lines.length, textDelay + (heading ? 0.25 : 0), stagger).at;
  const lineAt = (i: number) => lineTimes[i];
  const headAt = itemAt(p.itemTimes, "head", textDelay);
  // Each line's box on the box (the words sit centred, the heading above them).
  const headH = heading ? textLines(heading, textW, size * POPUP_HEADING) * size * POPUP_HEADING * 1.15 + size * 0.2 : 0;
  const lineH = (l: string) => textLines(l, textW, size) * size * 1.2;
  const top = padY + (textH - headH - lines.reduce((h, l) => h + lineH(l), 0)) / 2 + headH;
  const lineBox = (i: number) => ({ x: padX, y: top + lines.slice(0, i).reduce((h, l) => h + lineH(l), 0), w: textW, h: lineH(lines[i] ?? "") });
  return { boxW, boxH, padX, padY, lines, textW, textH, size, heading, headSize: size * POPUP_HEADING, own, apart, lineKey, lineAt, headAt, lineBox };
};

export const PopupBox: React.FC<PopupBoxProps> = (p) => {
  const { frame, fps, width, height, durationInFrames, u } = useUnits();
  const { boxW, boxH, padX, padY, lines, size, heading, apart, lineKey, lineAt, headAt, lineBox } = popupBoxPlan(p, width, height);
  const { enter, exit } = moves(frame, fps, durationInFrames, p.animation);
  const offset = (1 - enter + exit) * (boxH + 10 * u);
  const headIn = ramp(frame, fps, headAt, 0.45) * itemLeft(p.itemTimes, "head", frame, fps);
  const lineIn = (i: number) => ramp(frame, fps, lineAt(i), 0.45) * itemLeft(p.itemTimes, lineKey(i), frame, fps);
  // With a move, each line comes in by it (lines that come in together move together) and stays.
  const lineStyle = (i: number): React.CSSProperties => {
    if (p.lineReveal !== "move") return { opacity: lineIn(i) };
    const move = itemMoveStyle(p.lineMoves!, lineBox(i), boxW, boxH, lineAt(i), null, frame / fps);
    return { ...move, opacity: Number(move.opacity) * itemLeft(p.itemTimes, lineKey(i), frame, fps) };
  };
  useBeats([
    ...(heading ? [{ at: headAt, label: short(heading), kind: "note", ...itemBeat(p.itemTimes, "head") } as Beat] : []),
    // Lines that come in together are one beat.
    ...(apart ? lines : lines.slice(0, 1)).map((l, i): Beat => ({
      at: lineAt(i),
      label: short(apart ? l : lines.join(" ")),
      kind: "item",
      ...itemBeat(p.itemTimes, lineKey(i)),
    })),
    ...outBeat(durationInFrames, fps, p.animation),
  ]);

  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: (width - boxW) / 2,
          width: boxW,
          height: boxH,
          translate: `0 ${offset}px`,
        }}
      >
        <BrandFill colour={p.colour} style={p.backgroundStyle} assetBase={p.assetBase} frameWidth={width} frameHeight={height} showWatermark={p.showWatermark} />
        <div
          style={{
            position: "absolute",
            inset: 0,
            padding: `${padY}px ${padX}px`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            textAlign: "center",
            // Moving lines stay inside the box.
            overflow: p.lineReveal === "move" ? "hidden" : undefined,
            fontFamily: FONT_SANS,
            fontWeight: 600,
            fontSize: size,
            lineHeight: 1.2,
            color: inkOf(p.colour),
          }}
        >
          {/* As wide as the widest line (or the heading), so a left or right heading
              lines up with the text's edge rather than the box's. */}
          <div style={{ display: "flex", flexDirection: "column", maxWidth: "100%" }}>
            {heading && (
              <div
                style={{
                  opacity: headIn,
                  fontSize: size * POPUP_HEADING,
                  fontWeight: 700,
                  lineHeight: 1.15,
                  marginBottom: size * 0.2,
                  textAlign: p.headingAlign ?? "center",
                  textWrap: "balance",
                } as React.CSSProperties}
              >
                {heading}
              </div>
            )}
            {lines.map((l, i) => (
              <div key={i} style={lineStyle(i)}>
                {l}
              </div>
            ))}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ */
/* Lower third: five styles (Accent bar, Two-tone, Modern card,        */
/* Editorial line, and classic Solid block), left or right aligned.   */
/* ------------------------------------------------------------------ */

export type LowerThirdStyle = "bar" | "split" | "pill" | "minimal" | "classic";

export const LOWER_THIRD_STYLES: [LowerThirdStyle, string][] = [
  ["bar", "Accent bar"],
  ["split", "Two-tone"],
  ["pill", "Modern card"],
  ["minimal", "Editorial line"],
  ["classic", "Solid block"],
];

export type LowerThirdProps = CommonProps & {
  name: string;
  line1: string;
  line2: string;
  widthPct: number;
  style?: LowerThirdStyle;
  side?: "left" | "right";
  animation?: Animation;
};

/** A lower third's panel and text sizes. Its lines don't wrap, so the form checks they fit `textW`. */
export const lowerThirdSizes = (p: Pick<LowerThirdProps, "name" | "line1" | "line2" | "widthPct" | "textScale" | "style">, width: number) => {
  const u = width / 1920;
  const style: LowerThirdStyle = p.style ?? "classic";
  const boxW = Math.round((width * p.widthPct) / 100);
  const padL = (style === "classic" ? 83 : style === "minimal" ? 12 : style === "bar" ? 38 : 34) * u;
  const padR = (style === "classic" ? 40 : style === "minimal" ? 12 : 34) * u;
  const textW = Math.max(120 * u, boxW - padL - padR);
  const nameSize = fitText([p.name], textW, 70 * u, (style === "classic" ? 58 : 54) * u * p.textScale, { lineHeight: 1 });
  const subSize = fitText([p.line1 || " ", p.line2 || " "], textW, 2 * 48 * u, (style === "classic" ? 41 : 34) * u * p.textScale, {
    lineHeight: 1.1,
    gapEm: 0,
  });
  return { boxW, padL, textW, nameSize, subSize };
};

export const LowerThird: React.FC<LowerThirdProps> = (p) => {
  const { frame, fps, width, height, durationInFrames, u } = useUnits();
  const style: LowerThirdStyle = p.style ?? "classic";
  const side = p.side ?? "left";
  const right = side === "right";
  const dir = right ? 1 : -1;
  const { boxW, padL, nameSize, subSize } = lowerThirdSizes(p, width);
  const { enter, exit } = moves(frame, fps, durationInFrames, p.animation);
  const subs = [p.line1, p.line2].filter((l) => l.trim());
  const textAt = (i: number) => itemAt(p.itemTimes, `line:${i}`, (style === "classic" ? 0.45 : 0.32) + i * 0.12);
  useBeats([
    ...[p.name || "Name", ...subs].map((t, i): Beat => ({ at: textAt(i), label: short(t), kind: "item", ...itemBeat(p.itemTimes, `line:${i}`) })),
    ...outBeat(durationInFrames, fps, p.animation),
  ]);

  const hex = colourById(p.colour).hex;
  const ink = inkOf(p.colour);
  const light = onWhite(p.colour);
  const lineOpacity = (i: number) => ramp(frame, fps, textAt(i), 0.38) * itemLeft(p.itemTimes, `line:${i}`, frame, fps);
  const safeX = Math.round(96 * u);
  const safeBottom = Math.round(height * 0.065);
  const animIn = hasIn(p.animation);
  const animOut = hasOut(p.animation);
  const outFade = 1 - exit;

  if (style === "bar") {
    const barIn = animIn ? ramp(frame, fps, 0, 0.28) : 1;
    const barOut = animOut ? exitRamp(frame, fps, durationInFrames, 0.35) : 0;
    const plateIn = animIn ? ramp(frame, fps, 0.14, 0.42) : 1;
    const plateOut = animOut ? exitRamp(frame, fps, durationInFrames, 0.48) : 0;
    const plateOpen = Math.max(0, Math.min(1, plateIn * (1 - plateOut)));
    const barScale = Math.max(0, Math.min(1, barIn * (1 - barOut)));
    const darkPlate = hex.toLowerCase() !== "#000000";
    const cardBg = darkPlate ? "rgba(15, 19, 26, 0.86)" : "rgba(255, 255, 255, 0.94)";
    const cardInk = darkPlate ? "#FFFFFF" : darkInk();
    const cardSub = darkPlate ? "rgba(255, 255, 255, 0.8)" : darkInkA(0.78);
    const barW = 10 * u;
    const clip = right
      ? `inset(0 0 0 ${(1 - plateOpen) * 100}%)`
      : `inset(0 ${(1 - plateOpen) * 100}% 0 0)`;
    return (
      <AbsoluteFill>
        <div
          style={{
            position: "absolute",
            [side]: safeX,
            bottom: safeBottom,
            maxWidth: boxW,
            display: "flex",
            flexDirection: right ? "row-reverse" : "row",
            alignItems: "stretch",
            filter: `drop-shadow(0 ${12 * u}px ${28 * u}px rgba(0,0,0,0.34))`,
          }}
        >
          <div
            style={{
              width: barW,
              flex: "none",
              backgroundColor: hex,
              borderRadius: `${3 * u}px`,
              transform: `scaleY(${barScale})`,
              transformOrigin: "center",
            }}
          />
          <div
            style={{
              backgroundColor: cardBg,
              border: `1px solid ${darkPlate ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)"}`,
              borderLeft: right ? undefined : "none",
              borderRight: right ? "none" : undefined,
              borderRadius: right ? `${10 * u}px 0 0 ${10 * u}px` : `0 ${10 * u}px ${10 * u}px 0`,
              padding: `${20 * u}px ${34 * u}px ${22 * u}px ${28 * u}px`,
              clipPath: clip,
              fontFamily: FONT_SANS,
              color: cardInk,
              textAlign: right ? "right" : "left",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              minWidth: Math.min(boxW - barW, 380 * u),
            }}
          >
            {[p.name, ...subs].map((t, i) => {
              const o = lineOpacity(i);
              return (
                <div
                  key={i}
                  style={{
                    fontSize: i === 0 ? nameSize : subSize,
                    fontWeight: i === 0 ? 700 : 400,
                    lineHeight: i === 0 ? 1.15 : 1.18,
                    marginTop: i === 1 ? 4 * u : 0,
                    color: i === 0 ? cardInk : cardSub,
                    opacity: o * outFade,
                    translate: `${(1 - o) * 14 * u * dir}px 0`,
                    whiteSpace: "nowrap",
                  }}
                >
                  {t}
                </div>
              );
            })}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  if (style === "split") {
    const topOpen = (animIn ? ramp(frame, fps, 0, 0.42) : 1) * (1 - exit);
    const botOpen = (animIn ? ramp(frame, fps, 0.14, 0.42) : 1) * (1 - exit);
    const wipe = (v: number) => (right ? `inset(0 0 0 ${(1 - v) * 100}%)` : `inset(0 ${(1 - v) * 100}% 0 0)`);
    const subBg = light ? darkInk() : "#FFFFFF";
    const subInk = light ? "#FFFFFF" : darkInk();
    return (
      <AbsoluteFill>
        <div
          style={{
            position: "absolute",
            [side]: safeX,
            bottom: safeBottom,
            width: "fit-content",
            maxWidth: boxW,
            display: "flex",
            flexDirection: "column",
            alignItems: "stretch",
            fontFamily: FONT_SANS,
            filter: `drop-shadow(0 ${10 * u}px ${26 * u}px rgba(0,0,0,0.32))`,
          }}
        >
          <div
            style={{
              backgroundColor: hex,
              color: ink,
              padding: `${16 * u}px ${34 * u}px`,
              clipPath: wipe(topOpen),
              boxSizing: "border-box",
              textAlign: right ? "right" : "left",
            }}
          >
            <div
              style={{
                fontSize: nameSize,
                fontWeight: 700,
                lineHeight: 1.12,
                opacity: lineOpacity(0),
                translate: `${(1 - lineOpacity(0)) * 12 * u * dir}px 0`,
                whiteSpace: "nowrap",
              }}
            >
              {p.name}
            </div>
          </div>
          {subs.length > 0 && (
            <div
              style={{
                backgroundColor: subBg,
                color: subInk,
                padding: `${12 * u}px ${34 * u}px ${14 * u}px`,
                clipPath: wipe(botOpen),
                boxSizing: "border-box",
                textAlign: right ? "right" : "left",
              }}
            >
              {subs.map((t, k) => {
                const o = lineOpacity(k + 1);
                return (
                  <div
                    key={k}
                    style={{
                      fontSize: subSize,
                      fontWeight: 500,
                      lineHeight: 1.2,
                      opacity: o,
                      translate: `${(1 - o) * 12 * u * dir}px 0`,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {t}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </AbsoluteFill>
    );
  }

  if (style === "pill") {
    const rise = (1 - enter) * 28 * u + exit * 20 * u;
    const alpha = enter * outFade;
    const bg = light
      ? `linear-gradient(135deg, ${shiftHex(hex, 0.03)} 0%, ${hex} 65%, ${shiftHex(hex, -0.05)} 100%)`
      : `linear-gradient(135deg, ${shiftHex(hex, 0.08)} 0%, ${hex} 60%, ${shiftHex(hex, -0.08)} 100%)`;
    return (
      <AbsoluteFill>
        <div
          style={{
            position: "absolute",
            [side]: safeX,
            bottom: safeBottom,
            maxWidth: boxW,
            padding: `${22 * u}px ${38 * u}px ${24 * u}px`,
            borderRadius: `${18 * u}px`,
            background: bg,
            border: `1px solid ${inkA(p.colour, 0.18)}`,
            boxShadow: `0 ${16 * u}px ${38 * u}px rgba(0,0,0,0.34)`,
            opacity: alpha,
            translate: `0 ${rise}px`,
            fontFamily: FONT_SANS,
            color: ink,
            textAlign: right ? "right" : "left",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          }}
        >
          {[p.name, ...subs].map((t, i) => {
            const o = lineOpacity(i);
            return (
              <div
                key={i}
                style={{
                  fontSize: i === 0 ? nameSize : subSize,
                  fontWeight: i === 0 ? 700 : 400,
                  lineHeight: i === 0 ? 1.15 : 1.18,
                  marginTop: i === 1 ? 5 * u : 0,
                  opacity: (i === 0 ? 1 : 0.86) * o,
                  translate: `0 ${(1 - o) * 10 * u}px`,
                  whiteSpace: "nowrap",
                }}
              >
                {t}
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    );
  }

  if (style === "minimal") {
    const ruleIn = animIn ? ramp(frame, fps, 0, 0.4) : 1;
    const ruleOut = animOut ? exitRamp(frame, fps, durationInFrames, 0.4) : 0;
    const ruleScale = Math.max(0, Math.min(1, ruleIn * (1 - ruleOut)));
    const textCol = light ? darkInk() : "#FFFFFF";
    const ruleCol = light ? darkInk() : hex;
    const shadow = light
      ? `0 ${2 * u}px ${14 * u}px rgba(255,255,255,0.65)`
      : `0 ${2 * u}px ${16 * u}px rgba(0,0,0,0.75), 0 0 ${6 * u}px rgba(0,0,0,0.55)`;
    const nameO = lineOpacity(0);
    return (
      <AbsoluteFill>
        <div
          style={{
            position: "absolute",
            [side]: safeX,
            bottom: safeBottom,
            maxWidth: boxW,
            fontFamily: FONT_SANS,
            color: textCol,
            textAlign: right ? "right" : "left",
            display: "flex",
            flexDirection: "column",
            alignItems: right ? "flex-end" : "flex-start",
            opacity: outFade,
          }}
        >
          <div style={{ overflow: "hidden", padding: `0 ${4 * u}px ${6 * u}px` }}>
            <div
              style={{
                fontSize: nameSize,
                fontWeight: 700,
                lineHeight: 1.12,
                textShadow: shadow,
                opacity: nameO,
                translate: `0 ${(1 - nameO) * 28 * u}px`,
                whiteSpace: "nowrap",
              }}
            >
              {p.name}
            </div>
          </div>
          <div
            style={{
              width: "100%",
              minWidth: Math.min(boxW, 240 * u),
              height: 4 * u,
              backgroundColor: ruleCol,
              borderRadius: 2 * u,
              boxShadow: `0 ${2 * u}px ${10 * u}px rgba(0,0,0,0.35)`,
              transform: `scaleX(${ruleScale})`,
              transformOrigin: right ? "right center" : "left center",
            }}
          />
          {subs.length > 0 && (
            <div style={{ overflow: "hidden", padding: `${8 * u}px ${4 * u}px 0` }}>
              {subs.map((t, k) => {
                const o = lineOpacity(k + 1);
                return (
                  <div
                    key={k}
                    style={{
                      fontSize: subSize,
                      fontWeight: 500,
                      lineHeight: 1.2,
                      textShadow: shadow,
                      opacity: o * 0.92,
                      translate: `0 ${(1 - o) * -22 * u}px`,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {t}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </AbsoluteFill>
    );
  }

  // "classic": solid full-bleed sliding block with editorial serif text.
  const offset = (1 - enter + exit) * boxW * dir;
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          [side]: 0,
          bottom: Math.round(height * 0.05),
          width: boxW,
          minHeight: 120 * u,
          padding: right
            ? `${20 * u}px ${padL}px ${24 * u}px ${40 * u}px`
            : `${20 * u}px ${40 * u}px ${24 * u}px ${padL}px`,
          backgroundColor: hex,
          translate: `${offset}px 0`,
          fontFamily: FONT_SERIF,
          color: ink,
          textAlign: right ? "right" : "left",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        }}
      >
        {[p.name, ...subs].map((t, i) => {
          const o = lineOpacity(i);
          return (
            <div
              key={i}
              style={{
                fontSize: i === 0 ? nameSize : subSize,
                lineHeight: i === 0 ? 1.15 : 1.12,
                opacity: o,
                translate: `${(1 - o) * 16 * u * dir}px 0`,
                whiteSpace: "nowrap",
              }}
            >
              {t}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ */
/* Full-screen slide: one or more slide images on a brand background.  */
/* ------------------------------------------------------------------ */

export type SlideTransition = "cut" | "fade" | "slide";
export type Crop = { t: number; r: number; b: number; l: number };
// "boxes" (per slide only) pans and zooms from a start box to an end box.
export type SlowZoom = "off" | "in" | "out" | "boxes";
export type Point = { x: number; y: number };
// A framing for a start → end box move: its centre, as fractions of the whole slide
// (like callouts), and its width as a fraction of the cropped view (1 = all of it).
// It always has the cropped view's shape, so the picture never stretches.
export type MoveBox = { x: number; y: number; s: number };
export type SlideMove = { from: MoveBox; to: MoveBox };

export type FullSlideProps = CommonProps & TextEdge & {
  // Straight over footage (27 Nov 2026): no background, an overlay, with Text's edge round everything (textEdge). Brand if unset.
  backdrop?: "brand" | "footage";
  slides?: string[];
  slideSeconds?: number;
  // Every caption's size, relative to the usual, and which side its words sit (2 Dec 2026). 1 and centred if unset.
  captionSize?: number;
  captionAlign?: TextAlign;
  transition?: SlideTransition | "move"; // move: each slide comes in and goes by `itemMoves`
  itemMoves?: ItemMoves;
  animation?: Animation;
  callouts?: Callout[];
  extras?: Extra[]; // on the frame, or pinned to a slide (`slide`): extras.tsx
  // Per slide, by position: how much to trim from each edge (fractions).
  crops?: (Crop | null | undefined)[];
  // Per slide, by position: its own time in seconds; empty uses slideSeconds.
  slideTimes?: (number | null | undefined)[];
  // A slow zoom across each slide's time, and per-slide overrides (empty: same as slowZoom).
  slowZoom?: SlowZoom;
  slideZooms?: (SlowZoom | null | undefined)[];
  // Per slide, by position: the spot a slow zoom moves towards or away from, as
  // fractions of the whole slide (like callouts); empty is the centre.
  slideFocus?: (Point | null | undefined)[];
  // Per slide, by position: the start and end boxes for a slide set to "boxes".
  slideMoves?: (SlideMove | null | undefined)[];
  // Per slide, by position: words under the slide (empty: none, and the slide keeps its full size).
  captions?: (string | null | undefined)[];
  looks?: (PictureLook | null | undefined)[]; // see-through slides (icons, cut-outs): colour, shadow; any: size
  // Per slide, by position: the slide's own words, from a .pptx, for timing it to what's said (23 Nov 2026). Not drawn.
  slideWords?: (string | null | undefined)[];
  // Per slide, by position: the slide remade from its words (25 Nov 2026), drawn instead of its picture when `on`.
  slideText?: (SlideText | null | undefined)[];
  bulletStyle?: BulletStyle; // a remade slide's bullet marker (empty: a dash)
  // Graphics saved before multiple slides: one image and a fade-out tick box.
  slideImage?: string;
  fadeOut?: boolean;
};

/**
 * A slide remade from its words (25 Nov 2026): a heading and bullets, as the side panel draws them, in place of the
 * slide's picture while `on` (off, they're kept for next time). `at`: when each bullet with words comes in, in seconds
 * from the slide's start (empty: `REMADE_GAP` after the one before, the first at `REMADE_FIRST`).
 */
export type SlideText = {
  on?: boolean;
  heading?: string;
  bullets?: string[];
  // Each bullet's level, by position in `bullets` (26 Nov 2026): 0 a bullet, 1 a sub-bullet, 2 one under that.
  levels?: (number | null | undefined)[];
  at?: (number | null | undefined)[];
  // The pictures beside the words (26 Nov 2026), on `side`: [] none; none yet (and no `picture`), the slide's own once read.
  pictures?: RemadePicture[];
  side?: "left" | "right";
  // From a PDF (24 Dec 2026): where the picture is on the slide's own page, which is what's cropped to show it.
  page?: Crop;
  // 3.12's one picture, read as `pictures` when there are none.
  picture?: RemadePicture | null;
};
/** A picture beside a remade slide's words (one of the slide's own, from its deck, or one chosen). */
export type RemadePicture = { src: string; crop?: Crop | null; side?: "left" | "right"; alt?: string };
/** The pictures beside a remade slide's words, older graphics' one picture too. */
export const remadePics = (st: SlideText | null | undefined): RemadePicture[] =>
  (st?.pictures ?? (st?.picture ? [st.picture] : [])).filter((p) => p?.src);
/** Which side a remade slide's pictures are on. */
export const remadeSide = (st: SlideText | null | undefined): "left" | "right" => st?.side ?? st?.picture?.side ?? "right";
export const REMADE_MAX_LEVEL = 2;
/** A remade slide's lines with words, each with its level: their times go by these, as `remadeBullets`. */
export const remadeLines = (st: SlideText | null | undefined) =>
  (st?.bullets ?? [])
    .map((text, k) => ({ text, level: Math.max(0, Math.min(REMADE_MAX_LEVEL, Math.round(Number(st?.levels?.[k]) || 0))) }))
    .filter((l) => l.text.trim());
export const REMADE_FIRST = 0.5;
export const REMADE_GAP = 0.6;

/** Slide `i`'s words, if it's remade from them. */
export const remadeAt = (p: Pick<FullSlideProps, "slideText">, i: number) => (p.slideText?.[i]?.on ? p.slideText[i]! : null);
/** A remade slide's bullets with words: their times go by these. */
export const remadeBullets = (st: SlideText | null | undefined) => (st?.bullets ?? []).filter((b) => b.trim());
/** When each of a remade slide's bullets comes in, from the slide's start. */
export const remadeTimes = (st: SlideText | null | undefined) => {
  const out: number[] = [];
  remadeBullets(st).forEach((_, k) => {
    const own = st?.at?.[k];
    out.push(typeof own === "number" ? own : k ? Math.round((out[k - 1] + REMADE_GAP) * 100) / 100 : REMADE_FIRST);
  });
  return out;
};
/** A remade slide's bullet's beat id (dragged on the timeline: `editBeat`). */
export const remadeBeatId = (slide: number, k: number) => `stext:${slide}:${k}`;

/** Slide list and timing, reading graphics saved in the older one-slide form too. */
export const slidePlan = (p: FullSlideProps) => {
  const list = p.slides ?? (p.slideImage ? [p.slideImage] : []);
  const slides = list.length ? list : [""];
  const fallback = p.slideSeconds ?? p.durationInSeconds;
  // Half a second at least, so a slide is never shorter than its transition.
  const times = slides.map((_, i) => {
    const t = p.slideTimes?.[i];
    return t && t > 0 ? Math.max(0.5, t) : fallback;
  });
  // starts[i] is when slide i begins; starts[n] is the total length.
  const starts = times.reduce((acc, t) => [...acc, acc[acc.length - 1] + t], [0]);
  return {
    slides,
    times,
    starts,
    transition: p.transition ?? "fade",
    animation: p.animation ?? (p.fadeOut === false ? "in" : "inOut"),
  };
};

const TRANSITION_LEN = 0.6; // seconds, centred on the change between slides

/** A slide caption's text size and the strip it takes from the bottom of the slide area (two lines). `captionSize`: the
 * graphic's own caption size, relative to the usual (2 Dec 2026). */
export const slideCaption = (u: number, textScale: number, captionSize = 1) => {
  const size = Math.round(38 * u * textScale * captionSize);
  return { size, h: size * 1.25 * 2 + 28 * u };
};

export const FullSlide: React.FC<FullSlideProps> = (p) => {
  const { frame, fps, width, height, durationInFrames, u } = useUnits();
  const plan = slidePlan(p);
  const n = plan.slides.length;
  const half = (TRANSITION_LEN * fps) / 2;
  const enter = hasIn(plan.animation) ? ramp(frame, fps, 0.15, 0.8) : 1;
  const exit = hasOut(plan.animation) ? exitRamp(frame, fps, durationInFrames, 0.45) : 0;
  useBeats([
    ...plan.slides.map((_, i): Beat => ({ at: plan.starts[i], label: `Slide ${i + 1}`, kind: "slide", id: `slide${i}`, lane: "Slides", until: plan.starts[i + 1] })),
    ...(p.callouts ?? [])
      .filter((c) => c.slide < n)
      .map((c): Beat => ({
        at: plan.starts[c.slide] + c.start,
        label: `Slide ${c.slide + 1}: ${c.kind === "label" ? short(c.text || "Label", 30) : CALLOUT_KINDS.find(([k]) => k === c.kind)?.[1] ?? c.kind}`,
        kind: "callout",
        id: `callout:${c.id}`,
        ...calloutSpan(c, plan.starts[c.slide], plan.starts[c.slide + 1]),
      })),
    // A remade slide's picture reveals aren't drawn: its bullets come in instead.
    ...(p.extras ?? []).filter((e) => typeof e.slide === "number" && e.slide < n && !(e.kind === "reveal" && remadeAt(p, e.slide))).map((e) => pinnedBeat(e, plan.starts[e.slide!], plan.starts[e.slide! + 1])),
    ...plan.slides.flatMap((_, i) => {
      const st = remadeAt(p, i);
      const times = remadeTimes(st);
      return remadeBullets(st).map((b, k): Beat => ({ at: plan.starts[i] + times[k], label: short(`Slide ${i + 1}: ${b}`, 40), kind: "item", id: remadeBeatId(i, k), until: plan.starts[i + 1] }));
    }),
    ...outBeat(durationInFrames, fps, plan.animation, 0.45),
  ]);
  // Progress (0 → 1) of the change into slide k, centred on when it starts.
  const at = (k: number) => plan.starts[k] * fps;
  const change = (k: number) =>
    interpolate(frame, [at(k) - half, at(k) + half], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: EASE_IN_OUT,
    });
  // With a move, each slide comes in by it when it starts (the first as the graphic comes in)
  // and goes by its own before the next. The move is worked out for the slide area.
  const moving = plan.transition === "move";
  const area = { x: width * 0.074, y: height * 0.073, w: width * AREA_W, h: height * AREA_H };
  const inAt = plan.slides.map((_, i) => (i ? plan.starts[i] : hasIn(plan.animation) ? 0.15 : -60));
  const outAt = moving ? itemOutTimes(p.itemMoves!, inAt, () => area, width, height) : [];

  // Over footage (27 Nov 2026): no background, and Text's edge round the slides and their words, as the other graphics.
  const footage = p.backdrop === "footage";
  return (
    <AbsoluteFill style={footage ? edgeOfText(p, 90 * u).shapes : undefined}>
      {!footage && <BrandFill colour={p.colour} style={p.backgroundStyle} assetBase={p.assetBase} frameWidth={width} frameHeight={height} showWatermark={p.showWatermark} />}
      <TintFilters hexes={plan.slides.map((src, i) => tintHex(lookAt(p.looks, i, src), p.colour))} />
      {plan.slides.map((src, i) => {
        const first = i === 0;
        const last = i === n - 1;
        // Only slides on screen or mid-transition are drawn.
        const from = first ? 0 : plan.transition === "cut" || moving ? at(i) : at(i) - half;
        const to = moving ? itemGoneAt(p.itemMoves!, area, width, height, inAt[i], outAt[i]) * fps : last ? Infinity : plan.transition === "cut" ? at(i + 1) : at(i + 1) + half;
        if (frame < from || frame >= to) return null;

        let opacity = 1;
        let x = 0;
        let scale = 1;
        if (first && !moving) {
          opacity = enter;
          scale = 0.94 + 0.06 * enter;
        }
        if (last) opacity *= 1 - exit;
        if (plan.transition === "fade" && !first) opacity *= change(i); // fades in over the slide before
        // A see-through slide, or one remade from its words, would show the one before through it, so that one fades out.
        if (plan.transition === "fade" && !last && (lookAt(p.looks, i + 1, plan.slides[i + 1]).cutout || remadeAt(p, i + 1))) opacity *= 1 - change(i + 1);
        if (plan.transition === "slide") {
          if (!first) x += (1 - change(i)) * width;
          if (!last) x -= change(i + 1) * width;
        }
        const st = remadeAt(p, i);
        const slide = st ? (
          <RemadeSlide
            key={i}
            text={st}
            opacity={opacity}
            x={x}
            scale={scale}
            u={u}
            width={width}
            height={height}
            t={(frame - at(i)) / fps}
            pinned={pinnedTo(p.extras, i).filter((e) => e.kind !== "reveal" && e.kind !== "zoom")}
            slideSeconds={plan.times[i]}
            half={TRANSITION_LEN / 2}
            hex={accentOf(p.colour)}
            ink={inkOf(p.colour)}
            textScale={p.textScale}
            bulletStyle={p.bulletStyle ?? "dash"}
            assetBase={p.assetBase}
            colour={p.colour}
          />
        ) : (
          <SlideImage
            key={i}
            src={src}
            assetBase={p.assetBase}
            opacity={opacity}
            x={x}
            scale={scale}
            u={u}
            width={width}
            height={height}
            callouts={(p.callouts ?? []).filter((c) => c.slide === i)}
            pinned={pinnedTo(p.extras, i)}
            index={i}
            crop={p.crops?.[i] ?? undefined}
            slowZoom={p.slideZooms?.[i] ?? p.slowZoom ?? "off"}
            focus={p.slideFocus?.[i] ?? undefined}
            move={p.slideMoves?.[i] ?? undefined}
            slideSeconds={plan.times[i]}
            half={TRANSITION_LEN / 2}
            t={(frame - at(i)) / fps}
            hex={accentOf(p.colour)}
            ink={inkOf(p.colour)}
            caption={(p.captions?.[i] ?? "").trim()}
            captionSize={p.captionSize}
            captionAlign={p.captionAlign}
            textScale={p.textScale}
            look={lookAt(p.looks, i, src)}
            colour={p.colour}
            // Fading, the next slide comes in over this one, so its caption fades out first.
            captionGoes={plan.transition === "fade" && !last ? plan.times[i] - TRANSITION_LEN / 2 : undefined}
          />
        );
        if (!moving) return slide;
        return (
          <AbsoluteFill key={i} style={itemMoveStyle(p.itemMoves!, area, width, height, inAt[i], outAt[i], frame / fps, { x: 0, y: 0 })}>
            {slide}
          </AbsoluteFill>
        );
      })}
    </AbsoluteFill>
  );
};

/**
 * Scale for a slow zoom: constant speed (about 1.2% a second, at most 12%)
 * from just before the slide appears until just after it goes, so it's
 * already moving through the transitions either side.
 */
export const kenBurns = (dir: SlowZoom, t: number, seconds: number, half: number) => {
  const amount = Math.min(0.12, 0.012 * seconds);
  const p = interpolate(t, [-half, seconds + half], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // Geometric, so the growth looks even.
  return Math.pow(1 + amount, dir === "in" ? p : 1 - p);
};

/** The smallest box a start → end move can use: at most about 6.7× enlargement. */
export const MOVE_MIN = 0.15;

/** A box's top-left corner and size in the cropped view (fractions), kept inside it. */
export const moveBoxInView = (b: MoveBox, crop?: Crop) => {
  const k = crop ?? { t: 0, r: 0, b: 0, l: 0 };
  const s = Math.min(1, Math.max(MOVE_MIN, b.s));
  const cx = Math.min(1 - s / 2, Math.max(s / 2, (b.x - k.l) / (1 - k.l - k.r)));
  const cy = Math.min(1 - s / 2, Math.max(s / 2, (b.y - k.t) / (1 - k.t - k.b)));
  return { left: cx - s / 2, top: cy - s / 2, s };
};

/**
 * Transform for a start → end box move, eased across the slide's time. The size
 * changes geometrically so the zoom looks even, and the position follows the
 * size, so zooming between boxes about the same spot keeps that spot still.
 */
export const boxMove = (move: SlideMove, crop: Crop | undefined, t: number, seconds: number) => {
  const e = interpolate(t, [0, seconds], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_IN_OUT });
  const a = moveBoxInView(move.from, crop);
  const b = moveBoxInView(move.to, crop);
  const s = Math.pow(a.s, 1 - e) * Math.pow(b.s, e);
  const f = Math.abs(a.s - b.s) > 1e-4 ? (a.s - s) / (a.s - b.s) : e;
  const left = a.left + (b.left - a.left) * f;
  const top = a.top + (b.top - a.top) * f;
  const S = 1 / s;
  return `translate(${-left * S * 100}%, ${-top * S * 100}%) scale(${S})`;
};

// Image sizes by URL, so each image is measured once. null: it didn't load.
const naturalSizes = new Map<string, { w: number; h: number } | null>();

/** The image's own pixel size; the render waits until it's known. */
export const useNaturalSize = (url: string | null) => {
  const map = url ? mapNaturalSize(url) : null;
  if (url && map) naturalSizes.set(url, map);
  const [, measured] = useState(0);
  const [handle] = useState(() => (url && !naturalSizes.has(url) ? delayRender(`Measuring ${url}`) : null));
  const waiting = useRef(handle !== null);
  const known = url !== null && naturalSizes.has(url);
  useEffect(() => {
    if (!url || naturalSizes.has(url)) return;
    const img = new Image();
    img.onload = () => {
      naturalSizes.set(url, { w: img.naturalWidth, h: img.naturalHeight });
      measured((n) => n + 1);
    };
    img.onerror = () => {
      naturalSizes.set(url, null);
      measured((n) => n + 1);
    };
    img.src = url;
  }, [url]);
  // Released after the measured size has been drawn, or when this goes away.
  useEffect(() => {
    if (handle !== null && waiting.current && (known || !url)) {
      waiting.current = false;
      continueRender(handle);
    }
  }, [handle, known, url]);
  useEffect(
    () => () => {
      if (handle !== null && waiting.current) {
        waiting.current = false;
        continueRender(handle);
      }
    },
    [handle],
  );
  return url ? (naturalSizes.get(url) ?? null) : null;
};

// The area a slide image fits in, as fractions of the frame (from the team's example).
const AREA_W = 0.835;
const AREA_H = 0.828;

/**
 * How wide the whole slide image (crop included) shows in the export, in 1080p
 * pixels. The callout editor uses it to draw labels at their exported size.
 */
export const wholeSlideWidth = (natural: { w: number; h: number }, crop?: Crop | null) => {
  const k = crop ?? { t: 0, r: 0, b: 0, l: 0 };
  const cw = 1 - k.l - k.r;
  const ch = 1 - k.t - k.b;
  return Math.min((1920 * AREA_W) / cw, (1080 * AREA_H * natural.w) / (natural.h * ch));
};

const SlideImage: React.FC<{
  src: string;
  assetBase: string;
  opacity: number;
  x: number;
  scale: number;
  u: number;
  width: number;
  height: number;
  callouts: Callout[];
  pinned?: Extra[]; // extras pinned to this slide (extras.tsx)
  index?: number; // its place in the list, so the preview's editor can find it
  t: number; // seconds into this slide
  hex: string;
  ink?: string; // the caption's colour
  crop?: Crop;
  slowZoom: SlowZoom;
  focus?: Point;
  move?: SlideMove;
  slideSeconds: number;
  half: number; // transition overlap either side, so the motion never stalls mid-fade
  caption?: string;
  captionSize?: number;
  captionAlign?: TextAlign;
  textScale?: number;
  captionGoes?: number; // seconds into the slide when its caption fades out (fading to the next slide)
  look?: PictureLook;
  colour?: string;
}> = ({ src, assetBase, opacity, x, scale, u, width, height, callouts: placed, pinned = [], index, t, hex, ink = "#FFFFFF", crop, slowZoom: chosenZoom, focus, move, slideSeconds, half, caption, captionSize = 1, captionAlign = "center", textScale = 1, captionGoes, look = {}, colour = "" }) => {
  // A map has its own camera, and no crop.
  const isMap = isMapSrc(src);
  const slowZoom = isMap ? "off" : chosenZoom;
  // A see-through slide (an icon or cut-out) has no box to shadow: its shadow follows its shape.
  const shadow = (isMap && !mapHasShadow(src)) || look.cutout ? undefined : `0 ${18 * u}px ${60 * u}px rgba(0,0,0,0.45)`;
  const sized = lookSize(look);
  const areaW = width * AREA_W;
  // A caption takes a strip from the bottom of the area; the slide fits above it.
  const cap = caption ? slideCaption(u, textScale, captionSize) : null;
  const areaH = height * AREA_H - (cap?.h ?? 0);
  // The caption comes in just after the slide arrives, and goes with it.
  const capIn = interpolate(t, [0.25, 0.75], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_OUT });
  const capOut = captionGoes === undefined ? 0 : interpolate(t, [captionGoes, captionGoes + 0.3], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // Callouts are placed on the whole slide; map them into the cropped view so
  // they stay on the same spot whatever the crop.
  const k = crop ?? { t: 0, r: 0, b: 0, l: 0 };
  const cw = 1 - k.l - k.r;
  const ch = 1 - k.t - k.b;
  // Callouts that stay until the slide changes last past its end, so they go with it.
  const staying = placed.map((c) =>
    c.untilEnd && c.kind !== "reveal" ? { ...c, length: Math.max(c.length, slideSeconds + 2 * half + 1 - c.start) } : c,
  );
  const callouts = calloutsInCrop(staying, crop);
  // Extras the callouts' code draws (labels, spotlights, zooms, reveals…), timed and placed the same way.
  const calls = calloutsInCrop(
    pinnedCallouts(pinned).map((c) => (c.untilEnd ? { ...c, length: Math.max(c.length, slideSeconds + 2 * half + 1 - c.start) } : c)),
    crop,
  );
  // The zoom's fixed point, in the cropped view. The frame clips, so zooming in about
  // any point inside it never shows past the slide's edges.
  const origin = focus
    ? `${Math.min(1, Math.max(0, (focus.x - k.l) / cw)) * 100}% ${Math.min(1, Math.max(0, (focus.y - k.t) / ch)) * 100}%`
    : undefined;
  // Fit the (cropped) image to the slide area, enlarging small ones too. Until its
  // size is known, max sizes at least keep big ones inside the area.
  const natural = useNaturalSize(src ? `${assetBase}${src}` : null);
  let fit: React.CSSProperties = {};
  if (natural && natural.w > 0 && natural.h > 0) {
    const w = natural.w * cw;
    const h = natural.h * ch;
    const f = Math.min(areaW / w, areaH / h) * sized;
    fit = { width: w * f, height: h * f };
  }
  return (
    <>
      {cap && (
        <div
          style={{
            position: "absolute",
            // Left or right, it lines up with the slide's own edge (2 Dec 2026); centred, it has the whole width.
            left: width * 0.074 + (captionAlign !== "center" && typeof fit.width === "number" ? (areaW - fit.width) / 2 : 0),
            top: height * 0.073 + areaH,
            width: captionAlign !== "center" && typeof fit.width === "number" ? fit.width : areaW,
            height: cap.h,
            display: "flex",
            alignItems: "center",
            justifyContent: alignAcross(captionAlign),
            textAlign: captionAlign,
            fontFamily: FONT_SANS,
            fontSize: cap.size,
            fontWeight: 600,
            lineHeight: 1.25,
            color: ink,
            opacity: opacity * capIn * (1 - capOut),
            translate: `${x}px ${(1 - capIn) * 12 * u}px`,
          }}
        >
          {caption}
        </div>
      )}
      {/* Slide area measured from the team's example: offset up and left so it clears the logo. */}
      <div
        style={{
          position: "absolute",
          left: width * 0.074,
          top: height * 0.073,
          width: areaW,
          height: areaH,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity,
          scale: `${scale}`,
          translate: `${x}px 0`,
        }}
      >
        {src ? (
          // The frame shrinks to the image, so callout fractions map onto the slide itself.
          // Zoom moves the inner layer; the frame clips it to the slide's edges.
          <div style={{ position: "relative", overflow: "hidden", boxShadow: shadow, lineHeight: 0, filter: isMap ? undefined : shapeShadow(look, u) }}>
            <div
              style={
                slowZoom === "boxes"
                  ? { transform: move ? boxMove(move, crop, t, slideSeconds) : undefined, transformOrigin: "0 0" }
                  : { transform: slowZoom === "off" ? undefined : `scale(${kenBurns(slowZoom, t, slideSeconds, half)})`, transformOrigin: origin }
              }
            >
              <div data-pin-slide={index} style={{ position: "relative", ...zoomStyle([...callouts, ...calls], t) }}>
                {isMap ? (
                  <MapSlot src={src} assetBase={assetBase} seconds={t} width={Number(fit.width) || areaW} height={Number(fit.height) || areaH} u={u} />
                ) : (
                  /* object-view-box crops the image and gives it the cropped shape, so it fits the area as-is. */
                  <Img
                    src={`${assetBase}${src}`}
                    style={{
                      display: "block",
                      maxWidth: areaW * sized,
                      maxHeight: areaH * sized,
                      ...fit,
                      filter: tintFilter(look, colour),
                      ...(crop ? cropView(k) : {}),
                    }}
                  />
                )}
                <CalloutLayer callouts={callouts} t={t} hex={hex} u={u} aspect={natural ? (natural.w * cw) / (natural.h * ch) : undefined} />
                <PinnedExtras list={pinned} t={t} w={Number(fit.width) || areaW} h={Number(fit.height) || areaH} u={u} crop={crop} calls={calls} hex={hex} assetBase={assetBase} colour={colour} />
              </div>
            </div>
          </div>
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              background: "#FFFFFF",
              boxShadow: shadow,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: FONT_SANS,
              fontSize: 48 * u,
              color: "#999",
            }}
          >
            Add a slide image
          </div>
        )}
      </div>
    </>
  );
};

const REMADE_PICTURE_SHARE = 0.42; // of the slide area's width, less its padding, for the pictures beside the words
const SUB_SCALE = 0.85; // a sub-bullet's size, of a bullet's
const SUB_GAP = 0.35; // the gap over a sub-bullet, in bullets' ems (a bullet's is 0.8)

/** A sub-bullet's marker: numbers count only the bullets, so the lines under one take a dash. */
export const subMarker = (style: BulletStyle): BulletStyle => (style === "number" ? "dash" : style);

/**
 * How a remade slide's line at `level` sits when bullets are `size` px (`count` bullets, for a number's width): its
 * size, how far in its marker starts and how wide the marker's space is (px), and the gap over it (after the first).
 */
export const remadeLine = (level: number, size: number, style: BulletStyle, count: number) => {
  const fontSize = level ? size * SUB_SCALE : size;
  const marker = level ? subMarker(style) : style;
  return { fontSize, marker, left: level * 1.1 * size, markerW: bulletIndent(marker, count) * fontSize, gap: (level ? SUB_GAP : 0.8) * size };
};

/** The bullets' size at which lines (with their levels) fit `width` × `height`, as the side panel's are fitted. */
const fitLines = (lines: { text: string; level: number }[], width: number, height: number, max: number, style: BulletStyle) => {
  const count = lines.filter((l) => !l.level).length;
  for (let size = Math.floor(max); size > 16; size--) {
    const h = lines.reduce((sum, l, k) => {
      const m = remadeLine(l.level, size, style, count);
      return sum + textLines(l.text, width - m.left - m.markerW, m.fontSize) * m.fontSize * 1.2 + (k ? m.gap : 0);
    }, 0);
    if (h <= height) return size;
  }
  return 16;
};

type Box = { x: number; y: number; w: number; h: number };

/**
 * Pictures (their shapes, `w` × `h`) in a column `colW` × `colH`, in the rows and columns that make them biggest: two
 * wide ones stack, two tall ones sit side by side. Each is fitted to its cell; the rows and the grid are centred.
 * Boxes from the column's top left.
 */
export const pictureGrid = (shapes: { w: number; h: number }[], colW: number, colH: number, gap: number): Box[] => {
  const n = shapes.length;
  if (!n) return [];
  let best: { area: number; boxes: Box[] } | null = null;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cw = (colW - (cols - 1) * gap) / cols;
    const ch = (colH - (rows - 1) * gap) / rows;
    if (cw <= 0 || ch <= 0) continue;
    const fitted = shapes.map((s) => {
      const f = Math.min(cw / s.w, ch / s.h);
      return { w: s.w * f, h: s.h * f };
    });
    const area = fitted.reduce((a, b) => a + b.w * b.h, 0);
    if (best && area <= best.area) continue;
    const boxes: Box[] = [];
    const rowH = Array.from({ length: rows }, (_, r) => Math.max(...fitted.slice(r * cols, r * cols + cols).map((b) => b.h)));
    let y = (colH - rowH.reduce((a, b) => a + b, 0) - (rows - 1) * gap) / 2;
    for (let r = 0; r < rows; r++) {
      const row = fitted.slice(r * cols, r * cols + cols);
      const rowW = row.reduce((a, b) => a + b.w, 0) + (row.length - 1) * gap;
      let x = (colW - rowW) / 2;
      for (const b of row) {
        boxes.push({ x, y: y + (rowH[r] - b.h) / 2, w: b.w, h: b.h });
        x += b.w + gap;
      }
      y += rowH[r] + gap;
    }
    best = { area, boxes };
  }
  return best?.boxes ?? [];
};

/**
 * Where a remade slide's words and pictures are, in the slide area (1080p px × `u`): the words' column (its left `x` and
 * width), the heading, the lines and their size, and each picture's box, the pictures fitted together in their column
 * (`natural`: their sizes in pixels, by position; one not known yet takes 4:3).
 */
export const remadePlaces = (st: SlideText, width: number, height: number, textScale: number, natural: ({ w: number; h: number } | null | undefined)[] = [], style: BulletStyle = "dash") => {
  const u = width / 1920;
  const pad = 40 * u;
  const gap = 60 * u;
  const area = { x: width * 0.074, y: height * 0.073, w: width * AREA_W, h: height * AREA_H };
  const pics = remadePics(st);
  const inner = area.w - 2 * pad;
  const colW = pics.length ? inner * REMADE_PICTURE_SHARE : 0;
  const textW = pics.length ? inner - colW - gap : inner;
  const right = remadeSide(st) !== "left";
  const x = area.x + pad + (pics.length && !right ? colW + gap : 0);
  const colX = right ? area.x + pad + textW + gap : area.x + pad;
  const colH = area.h - 2 * pad;
  const shapes = pics.map((p, i) => {
    const k = p.crop ?? { t: 0, r: 0, b: 0, l: 0 };
    const nat = natural[i];
    return nat && nat.w > 0 && nat.h > 0 ? { w: nat.w * (1 - k.l - k.r), h: nat.h * (1 - k.t - k.b) } : { w: 4, h: 3 };
  });
  const pictures = pictureGrid(shapes, colW, colH, 30 * u).map((b) => ({ ...b, x: colX + b.x, y: area.y + pad + b.y }));
  const heading = (st.heading ?? "").trim();
  const lines = remadeLines(st);
  const head = headingFit(heading, textW, height, u, textScale);
  const size = fitLines(lines, textW, area.h - 2 * pad - head.headBlock, 46 * u * textScale, style);
  return { area, pad, x, textW, heading, bullets: lines.map((l) => l.text), lines, size, pictures, ...head };
};

/** A slide remade from its words: the heading with the slide, then each line rising in at its time (`t`: the slide's clock). */
const RemadeSlide: React.FC<{
  text: SlideText;
  opacity: number;
  x: number;
  scale: number;
  u: number;
  width: number;
  height: number;
  t: number;
  pinned: Extra[];
  slideSeconds: number;
  half: number;
  hex: string;
  ink: string;
  textScale: number;
  bulletStyle: BulletStyle;
  assetBase: string;
  colour: string;
}> = ({ text, opacity, x, scale, u, width, height, t, pinned, slideSeconds, half, hex, ink, textScale, bulletStyle, assetBase, colour }) => {
  const pics = remadePics(text);
  const natural = useNaturalSizes(pics.map((p) => `${assetBase}${p.src}`));
  const { area, pad, x: wordsX, textW, heading, lines, size, headSize, ruleW, pictures } = remadePlaces(text, width, height, textScale, natural, bulletStyle);
  const times = remadeTimes(text);
  const count = lines.filter((l) => !l.level).length;
  const calls = calloutsInCrop(
    pinnedCallouts(pinned).map((c) => (c.untilEnd ? { ...c, length: Math.max(c.length, slideSeconds + 2 * half + 1 - c.start) } : c)),
    undefined,
  );
  let top = -1; // the bullets' count so far, for numbers
  return (
    <div style={{ position: "absolute", left: area.x, top: area.y, width: area.w, height: area.h, opacity, scale: `${scale}`, translate: `${x}px 0` }}>
      {pics.map((pic, i) => {
        const box = pictures[i];
        if (!box) return null;
        return (
          <Img
            key={`${pic.src}-${i}`}
            src={`${assetBase}${pic.src}`}
            style={{
              position: "absolute",
              left: box.x - area.x,
              top: box.y - area.y,
              width: box.w,
              height: box.h,
              objectFit: natural[i] ? undefined : "contain",
              boxShadow: `0 ${18 * u}px ${60 * u}px rgba(0,0,0,0.45)`,
              ...(pic.crop ? cropView(pic.crop) : {}),
            }}
          />
        );
      })}
      <div
        style={{
          position: "absolute",
          left: wordsX - area.x,
          top: 0,
          width: textW,
          paddingTop: pad,
          display: "flex",
          flexDirection: "column",
          gap: size * 0.8,
          fontFamily: FONT_SANS,
          fontWeight: 600,
          fontSize: size,
          lineHeight: 1.2,
          color: ink,
        }}
      >
        {heading && <WordsHeading heading={heading} headSize={headSize} ruleW={ruleW} size={size} u={u} ink={ink} />}
        {lines.map((l, k) => {
          const r = ramp(t, 1, times[k], 0.45);
          const m = remadeLine(l.level, size, bulletStyle, count);
          if (!l.level) top++;
          return (
            <div
              key={k}
              style={{
                opacity: r,
                translate: `0 ${(1 - r) * 20 * u}px`,
                fontSize: m.fontSize,
                marginTop: l.level && k ? m.gap - size * 0.8 : 0,
                paddingLeft: m.left + m.markerW,
                textIndent: -m.markerW,
              }}
            >
              {m.marker !== "none" ? (
                <span style={{ opacity: l.level ? 0.75 : 1 }}>
                  <BulletMarker marker={m.marker} indent={m.markerW / m.fontSize} i={Math.max(0, top)} />
                </span>
              ) : null}
              {l.text}
            </div>
          );
        })}
      </div>
      <PinnedExtras list={pinned} t={t} w={area.w} h={area.h} u={u} calls={calls} hex={hex} assetBase={assetBase} colour={colour} />
    </div>
  );
};

/** The side panel's bullet markers (numbers and diamond, 22 Nov 2026). */
export type BulletStyle = "dash" | "dot" | "number" | "diamond" | "none";

/** A bullet's marker as text (the diamond's is for the Slide Rebuilder's copy; the panel draws it). */
export const bulletMark = (style: BulletStyle | undefined, i: number) =>
  style === "dash" ? "–" : style === "dot" ? "•" : style === "number" ? `${i + 1}.` : style === "diamond" ? "◆" : "";

/** How far the words sit in from a marker, in ems: numbers need more, and two-figure numbers more again. */
export const bulletIndent = (style: BulletStyle | undefined, count: number) => (!style || style === "none" ? 0 : style === "number" ? (count > 9 ? 1.6 : 1.25) : 1.1);
