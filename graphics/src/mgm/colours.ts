// Colours for charts: preset palettes + dynamic Brand palette built from the active Brand Profile.
import type React from "react";
import { hexLuminance } from "../brand";
import { activeColours, darkInk, onWhite } from "./shared";

export type ChartColours = "white" | "one" | "multi";
export type FillStyle = "solid" | "outline";
export type PaletteId = "bright" | "soft" | "brand";

// The brand's colours that show as bars on its backgrounds: not the light ones (they'd be lost on White) and not
// the near-blacks (lost on the dark colours). For a brand made from MGM 3.x's colours, that's its seven, in order,
// as 3.x's own palette was.
const NEAR_BLACK = 0.04;
const brandPaletteColours = () => {
  const cols = activeColours()
    .filter((c) => !onWhite(c.id) && hexLuminance(c.hex) >= NEAR_BLACK)
    .map((c) => c.hex);
  return cols.length ? cols : ["#1B6B93", "#146C53", "#B84A32", "#B97A1A", "#433878", "#8F2D56"];
};

// MGM 3.x's palette of its own brand colours ("standrews"): the Brand palette here.
const OLD_PALETTES: Record<string, PaletteId> = { standrews: "brand" };
export const paletteIdOf = (id?: string) => (id && OLD_PALETTES[id]) || id;

export const PALETTES: { id: PaletteId; name: string; colours: string[] }[] = [
  { id: "bright", name: "Bright", colours: ["#3BA3D8", "#45C06E", "#E0AE2A", "#A97BE0", "#E06A6A", "#3CC8C0", "#F2903A", "#E46FB4"] },
  { id: "soft", name: "Soft", colours: ["#9FD3EE", "#A8E2B8", "#F3DA8E", "#CFB8F1", "#F2AAAA", "#9EE3DE", "#F8C69A", "#F2B5DA"] },
  { id: "brand", name: "Brand", colours: brandPaletteColours() },
];

export const paletteById = (rawId?: string) => {
  const id = paletteIdOf(rawId);
  if (id === "brand") return { id: "brand" as PaletteId, name: "Brand", colours: brandPaletteColours() };
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
};

/** "#abc" or "#aabbcc" (with or without the #) as "#AABBCC", or null. */
export const normaliseHex = (s: string): string | null => {
  const m = s.trim().replace(/^#/, "").match(/^([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return `#${h.toUpperCase()}`;
};

const rgb = (hex: string) => {
  const h = normaliseHex(hex) ?? "#FFFFFF";
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
};

export const withAlpha = (hex: string, a: number) => {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};

export const lighten = (hex: string, f: number) => {
  const [r, g, b] = rgb(hex).map((v) => Math.round(v + (255 - v) * f));
  return `rgb(${r},${g},${b})`;
};

export const darken = (hex: string, f: number) => {
  const [r, g, b] = rgb(hex).map((v) => Math.round(v * (1 - f)));
  return `rgb(${r},${g},${b})`;
};

export const closeTo = (hex: string, bg: string) => {
  const a = rgb(hex);
  const b = rgb(bg);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 110;
};

export const textOnBox = (box: string, brand: string) => {
  const [r, g, b] = rgb(box);
  if ((0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.62) return "#FFFFFF";
  return closeTo(box, brand) ? darkInk() : brand;
};

export const itemColour = (
  s: { colours?: ChartColours; chartColour?: string; palette?: string; itemColours?: (string | null)[] },
  i: number,
  fallback: ChartColours = "white",
  white = "#FFFFFF",
) => {
  const mode = s.colours ?? fallback;
  const pal = paletteById(s.palette).colours;
  if (mode === "one") return s.chartColour ?? pal[0];
  if (mode === "multi") return s.itemColours?.[i] ?? pal[i % pal.length];
  return white;
};

export const paint = (c: string, style: FillStyle | undefined, edged: boolean, u: number, edgeColour = "rgba(255,255,255,0.85)"): React.CSSProperties => {
  const edge = edged ? `inset 0 0 0 ${3 * u}px ${edgeColour}` : null;
  if (style === "outline") {
    return { background: withAlpha(c, 0.7), boxShadow: `inset 0 0 0 ${4 * u}px ${edge ? edgeColour : lighten(c, 0.35)}` };
  }
  return { background: c, ...(edge ? { boxShadow: edge } : {}) };
};
