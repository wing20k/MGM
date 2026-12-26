// Shared primitives for all graphic templates: active brand colours, auto-contrast ink helpers,
// fonts, generated Solid/Gradient/Custom BrandFill with optional watermark, house easing curves,
// timing helpers, text fitting, and natural image sizing.
import React, { useEffect, useState } from "react";
import { continueRender, delayRender, Easing, Img, interpolate } from "../engine";
import {
  brandColourById,
  brandColours,
  brandCustomBgImage,
  brandDarkInk,
  brandIsLight,
  brandSansFont,
  brandSerifFont,
  DEFAULT_BRAND,
  DEFAULT_DARK_INK,
  getActiveBrand,
  hexToRgb,
  normalizeBackgroundStyle,
  shiftHex,
  useBrand,
} from "../brand";
import { mapNaturalSize } from "./mapSrc";

// Live list of colours for the active brand (also keeps DEFAULT_BRAND.colours as fallback).
export const COLOURS = DEFAULT_BRAND.colours;
export const activeColours = () => brandColours();

export type ColourId = string;
export const colourById = (id: string) => brandColourById(id);

// What a graphic draws its words, lines and shapes in on its background: white on dark colours,
// or the active brand's dark text colour (default #1C1E21) on light colours.
export const BRAND_BLACK = DEFAULT_DARK_INK;
export const darkInk = () => brandDarkInk();
export const darkInkA = (a: number) => {
  const [r, g, b] = hexToRgb(darkInk());
  return `rgba(${r},${g},${b},${a})`;
};
export const onWhite = (colour: string) => brandIsLight(colour);
export const inkOf = (colour: string) => (onWhite(colour) ? darkInk() : "#FFFFFF");
export const inkA = (colour: string, a: number) => (onWhite(colour) ? darkInkA(a) : `rgba(255,255,255,${a})`);
export const edgeOf = (colour: string) => inkA(colour, 0.85);
/** The brand colour where something is drawn in it (a callout, a highlight): dark ink on light backgrounds. */
export const accentOf = (colour: string) => (onWhite(colour) ? darkInk() : colourById(colour).hex);

// How colourful a hex is (0 grey, 1 fully saturated) and how light (0 to 1).
const hsl = (hex: string) => {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  return { s, l };
};
const uniqueHex = (list: string[]) => [...new Set(list.map((h) => h.toLowerCase()))];

/**
 * The active brand's colourful colours (not white, black or greys), in the brand's order, for
 * the swatches an editor offers and the colour it gives a new pin, route or highlight.
 */
export const brandAccents = (): string[] =>
  uniqueHex(brandColours().map((c) => c.hex).filter((h) => {
    const { s, l } = hsl(h);
    return s > 0.25 && l > 0.12 && l < 0.85;
  }));

/** The first of them, or a neutral orange when the brand has none. */
export const brandAccent = (): string => brandAccents()[0] ?? "#f28c28";

/** The brand's dark colours (for cards behind things), darkest first. */
export const brandDarks = (): string[] =>
  uniqueHex(brandColours().map((c) => c.hex).filter((h) => hsl(h).l < 0.3 && hsl(h).l > 0.02))
    .sort((a, b) => hsl(a).l - hsl(b).l);

/** Swatches: some fixed neutrals, then the brand's own colours, without repeats. */
export const withBrand = (neutrals: string[], brand: string[]) => uniqueHex([...neutrals, ...brand]);

// Background styles: "gradient" (subtle depth from the brand colour), "solid" (flat colour),
// "custom" or "custom:<set-id>" (named custom background image sets), plus legacy "plain"/"circles".
export type BackgroundStyle = "gradient" | "solid" | "custom" | "plain" | "circles" | (string & {});

/** Custom background image URL from the active Brand Profile, or "" when using generated Solid/Gradient. */
export const bgImageUrl = (assetBase: string, colour: string, style: BackgroundStyle): string => {
  const brand = getActiveBrand();
  const c = colourById(colour);
  const file = brandCustomBgImage(brand, c.id, style);
  if (!file) return "";
  return file.startsWith("http") || file.startsWith("data:") ? file : `${assetBase}${file}`;
};

// Default sans/serif font stacks (bundled open-source Source Sans 3 & Source Serif 4; overridden by Brand Profile CSS vars).
export const FONT_SANS = `var(--mgm-font-sans, ${DEFAULT_BRAND.fonts.sans})`;
export const FONT_SERIF = `var(--mgm-font-serif, ${DEFAULT_BRAND.fonts.serif})`;
export const fontSans = () => brandSansFont();
export const fontSerif = () => brandSerifFont();

export type CommonProps = {
  itemTimes?: import("./beats").ItemTimes | null;
  fps: number;
  durationInSeconds: number;
  colour: ColourId;
  backgroundStyle: BackgroundStyle;
  showWatermark?: boolean;
  fontOverride?: string;
  textScale: number;
  assetBase: string;
  __brand?: import("../brand").BrandProfile;
  // Lines that are read out as they show (timed from what's said), and when each has been, for the too quick warning.
  readOut?: { text: string; until: number }[];
};

/** Text's edge, for words and shapes that go over footage: none (if unset), an outline or a soft shadow. */
export type TextEdge = { textEdge?: "none" | "outline" | "shadow"; edgeColour?: string | null; edgeAmount?: number };

export const edgeOfText = (p: TextEdge, size: number) => {
  const edge = p.textEdge ?? "none";
  const colour = p.edgeColour ?? "#000000";
  const amount = p.edgeAmount ?? 1;
  const outlineW = size * 0.022 * amount;
  const blur = size * 0.11 * amount;
  const words: React.CSSProperties =
    edge === "outline"
      ? { WebkitTextStroke: `${outlineW * 2}px ${colour}`, paintOrder: "stroke fill" }
      : edge === "shadow"
        ? { textShadow: `0 0 ${blur}px ${colour}, 0 0 ${blur / 2}px ${colour}, 0 0 ${blur / 2}px ${colour}` }
        : {};
  const shapes: React.CSSProperties =
    edge === "outline"
      ? { filter: [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => `drop-shadow(${x * outlineW}px ${y * outlineW}px 0 ${colour})`).join(" ") }
      : edge === "shadow"
        ? { filter: `drop-shadow(0 0 ${blur / 2}px ${colour}) drop-shadow(0 0 ${blur / 4}px ${colour})` }
        : {};
  return { edge, outlineW, blur, words, shapes };
};

// Shared house easing curves across every graphic.
export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const EASE_IN = Easing.bezier(0.7, 0, 0.84, 0);
export const EASE_IN_OUT = Easing.bezier(0.65, 0, 0.35, 1);
export const EASE_POP = Easing.bezier(0.34, 1.56, 0.64, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** 0 → 1 over `len` seconds starting at `start` seconds. */
export const ramp = (frame: number, fps: number, start: number, len: number) =>
  interpolate(frame, [start * fps, (start + len) * fps], [0, 1], { ...clamp, easing: EASE_OUT });

/** 0 → 1 over the final `len` seconds — everything leaves together. */
export const exitRamp = (frame: number, fps: number, durationInFrames: number, len = 0.5) =>
  interpolate(frame, [durationInFrames - 1 - len * fps, durationInFrames - 1], [0, 1], {
    ...clamp,
    easing: EASE_IN,
  });

export type Animation = "inOut" | "in" | "out" | "none";
export const hasIn = (a: Animation = "inOut") => a === "inOut" || a === "in";
export const hasOut = (a: Animation = "inOut") => a === "inOut" || a === "out";

export const moves = (
  frame: number,
  fps: number,
  durationInFrames: number,
  animation: Animation = "inOut",
  enterLen = 0.6,
) => ({
  enter: hasIn(animation) ? ramp(frame, fps, 0, enterLen) : 1,
  exit: hasOut(animation) ? exitRamp(frame, fps, durationInFrames) : 0,
});

export const BehindContext = React.createContext<React.ReactNode>(null);

const resolveAsset = (assetBase: string, url: string) =>
  url.startsWith("http") || url.startsWith("data:") ? url : `${assetBase}${url}`;

/**
 * Generated or custom brand fill for full-screen graphics, panels, and boxes.
 * Supports Solid, subtle Gradient, optional uploaded Custom background image,
 * and an optional uploaded Corner Watermark from the active Brand Profile.
 */
export const BrandFill: React.FC<{
  colour: string;
  style: BackgroundStyle;
  assetBase: string;
  frameWidth: number;
  frameHeight: number;
  showWatermark?: boolean;
}> = ({ colour, style, assetBase, frameWidth, frameHeight, showWatermark = true }) => {
  const behind = React.useContext(BehindContext);
  const brand = useBrand() || getActiveBrand();
  const c = colourById(colour);
  const light = onWhite(colour);
  const mode = normalizeBackgroundStyle(style, brand);
  const customFile = brandCustomBgImage(brand, c.id, mode);
  const watermark = brand.backgrounds?.watermark;

  const background =
    mode === "solid"
      ? c.hex
      : light
        ? `radial-gradient(ellipse at 20% 15%, ${shiftHex(c.hex, 0.03)} 0%, ${c.hex} 58%, ${shiftHex(c.hex, -0.05)} 100%)`
        : `radial-gradient(ellipse at 18% 14%, ${shiftHex(c.hex, 0.08)} 0%, ${c.hex} 55%, ${shiftHex(c.hex, -0.09)} 100%)`;

  const wmPos = (corner: string, pad: number): React.CSSProperties => ({
    position: "absolute",
    ...(corner.startsWith("top") ? { top: pad } : { bottom: pad }),
    ...(corner.endsWith("Left") ? { left: pad } : { right: pad }),
  });

  const fill = (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", backgroundColor: c.hex, background }}>
      {customFile && (
        <Img
          src={resolveAsset(assetBase, customFile)}
          style={{
            position: "absolute",
            right: 0,
            bottom: 0,
            width: frameWidth,
            height: frameHeight,
            objectFit: "cover",
            objectPosition: "right bottom",
          }}
        />
      )}
      {showWatermark && mode !== "solid" && watermark?.file && (
        <Img
          src={resolveAsset(assetBase, watermark.file)}
          style={{
            ...wmPos(watermark.corner ?? "bottomRight", Math.round(frameHeight * 0.038)),
            width: Math.round(frameWidth * ((watermark.widthPct ?? 12) / 100)),
            height: "auto",
            opacity: watermark.opacity ?? 0.85,
            pointerEvents: "none",
          }}
        />
      )}
    </div>
  );
  return behind ? (
    <>
      {fill}
      {behind}
    </>
  ) : (
    fill
  );
};

// Average glyph width as a fraction of font size.
const CHAR_EM = 0.5;

const wrappedLines = (text: string, charsPerLine: number) => {
  let lines = 1;
  let len = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const add = len === 0 ? word.length : word.length + 1;
    if (len + add > charsPerLine && len > 0) {
      lines += Math.ceil(word.length / charsPerLine);
      len = word.length % charsPerLine;
    } else {
      len += add;
    }
  }
  return lines;
};

export const textLines = (text: string, width: number, size: number) =>
  wrappedLines(text, Math.max(1, Math.floor(width / (size * CHAR_EM))));

export const fitText = (
  paragraphs: string[],
  width: number,
  height: number,
  max: number,
  { lineHeight = 1.2, gapEm = 0.8, min = 16 } = {},
) => {
  const paras = paragraphs.length ? paragraphs : [""];
  for (let size = Math.floor(max); size > min; size--) {
    const cpl = Math.max(1, Math.floor(width / (size * CHAR_EM)));
    const lines = paras.reduce((n, p) => n + wrappedLines(p, cpl), 0);
    const h = lines * size * lineHeight + (paras.length - 1) * size * gapEm;
    if (h <= height) return size;
  }
  return min;
};

export const wrapText = (text: string, width: number, size: number) => {
  const cpl = Math.max(1, Math.floor(width / (size * CHAR_EM)));
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > cpl) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
};

// Image sizes by URL; the render waits until every image is measured.
const sizes = new Map<string, { w: number; h: number } | null>();
export const useNaturalSizes = (urls: string[]) => {
  for (const u of urls) {
    const map = mapNaturalSize(u);
    if (map) sizes.set(u, map);
  }
  const [, measured] = useState(0);
  const missing = urls.filter((u) => !sizes.has(u));
  const [handle] = useState(() => (missing.length ? delayRender(`Measuring ${missing.length} images`) : null));
  const key = missing.join("\n");
  useEffect(() => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      measured((x) => x + 1);
      if (handle !== null) continueRender(handle);
    };
    if (!missing.length) return finish();
    let left = missing.length;
    for (const u of missing) {
      const img = new Image();
      const one = (size: { w: number; h: number } | null) => {
        sizes.set(u, size);
        if (--left === 0) finish();
      };
      img.onload = () => one({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => one(null);
      img.src = u;
    }
    return finish;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return urls.map((u) => sizes.get(u) ?? null);
};

export const titleBlock = (title: string, w: number, u: number, textScale: number, below: number, scale = 1, maxLines = 2) => {
  const size = Math.round(62 * u * textScale * scale);
  const lines = title ? wrapText(title, w, size).slice(0, maxLines) : [];
  return { size, lines, h: lines.length ? lines.length * size * 1.15 + below * u : 0 };
};

export const TitleLines: React.FC<{ lines: string[]; size: number; style?: React.CSSProperties }> = ({ lines, size, style }) =>
  lines.length ? (
    <div style={{ fontSize: size, fontWeight: 700, lineHeight: 1.15, ...style }}>
      {lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  ) : null;

export const cropView = (k: { t: number; r: number; b: number; l: number } | null | undefined): React.CSSProperties =>
  k ? ({ objectViewBox: `inset(${k.t * 100}% ${k.r * 100}% ${k.b * 100}% ${k.l * 100}%)` } as React.CSSProperties) : {};
