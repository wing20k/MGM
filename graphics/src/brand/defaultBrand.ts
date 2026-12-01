import type { BrandProfile } from "./types";

/**
 * Shipped neutral default brand: clean editorial university palette using bundled open-source fonts
 * (Source Sans 3 + Source Serif 4) and generated Solid/Gradient backgrounds — ready out of the box
 * with zero proprietary assets.
 */
export const DEFAULT_DARK_INK = "#1C1E21";

export const DEFAULT_BRAND: BrandProfile = {
  id: "default",
  name: "Default Neutral",
  scope: "builtin",
  darkInk: DEFAULT_DARK_INK,
  colours: [
    { id: "midnight", name: "Midnight", hex: "#162032", ink: "auto" },
    { id: "ocean", name: "Ocean", hex: "#1B6B93", ink: "auto" },
    { id: "emerald", name: "Emerald", hex: "#146C53", ink: "auto" },
    { id: "terracotta", name: "Terracotta", hex: "#B84A32", ink: "auto" },
    { id: "ochre", name: "Ochre", hex: "#B97A1A", ink: "auto" },
    { id: "indigo", name: "Indigo", hex: "#433878", ink: "auto" },
    { id: "berry", name: "Berry", hex: "#8F2D56", ink: "auto" },
    { id: "graphite", name: "Graphite", hex: "#2D3138", ink: "auto" },
    { id: "sand", name: "Sand", hex: "#EFECE6", ink: "auto" },
    { id: "black", name: "Black", hex: "#000000", ink: "auto" },
    { id: "white", name: "White", hex: "#FFFFFF", ink: "auto" },
  ],
  fonts: {
    sans: '"Source Sans 3", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif',
    serif: '"Source Serif 4", Georgia, "Times New Roman", serif',
    files: [],
    favorites: [],
    includeSystemFonts: false,
  },
  backgrounds: {
    defaultStyle: "gradient",
    watermark: {
      file: null,
      corner: "bottomRight",
      widthPct: 12,
      opacity: 0.85,
    },
    customSets: [],
    custom: {},
  },
  logos: {
    primary: null,
    primaryLight: null,
    primaryMono: null,
    primaryMonoLight: null,
    secondary: null,
    secondaryLight: null,
    bug: null,
    bugLight: null,
  },
  supportContact: "",
};

/** Parses a 3- or 6-digit hex colour into [r, g, b], falling back to DEFAULT_DARK_INK. */
export const hexToRgb = (hex: string | undefined | null): [number, number, number] => {
  const clean = String(hex ?? DEFAULT_DARK_INK).replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.slice(0, 6);
  const n = parseInt(full, 16);
  if (!/^[0-9a-f]{6}$/i.test(full) || Number.isNaN(n)) return [28, 30, 33];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Normalises a valid 3- or 6-digit hex string to #RRGGBB, or returns fallback. */
export const normalizeBrandHex = (hex: string | undefined | null, fallback = DEFAULT_DARK_INK): string => {
  const clean = String(hex ?? "").replace("#", "").trim();
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return `#${clean.split("").map((c) => c + c).join("").toUpperCase()}`;
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  return fallback;
};

/** WCAG relative luminance (0 = black, 1 = white) for auto-contrast ink selection. */
export const hexLuminance = (hex: string): number => {
  const clean = String(hex ?? "#000000").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return 0;
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};

/** Whether a brand colour should draw dark ink (black text/lines) on top of it. */
export const isLightColour = (hex: string, ink: "auto" | "light" | "dark" = "auto"): boolean => {
  if (ink === "dark") return true;
  if (ink === "light") return false;
  return hexLuminance(hex) > 0.42;
};

/** Slightly lightens or darkens a hex colour by `amount` (-1..1) for subtle generated gradients. */
export const shiftHex = (hex: string, amount: number): string => {
  const clean = String(hex ?? "#000000").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return hex;
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((n >> 16) & 255) + 255 * amount);
  const g = clamp(((n >> 8) & 255) + 255 * amount);
  const b = clamp((n & 255) + 255 * amount);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
};
