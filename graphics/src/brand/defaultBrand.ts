import type { BrandProfile } from "./types";

/**
 * Shipped neutral default brand: clean editorial university palette using bundled open-source fonts
 * (Source Sans 3 + Source Serif 4) and generated Solid/Gradient backgrounds — ready out of the box
 * with zero proprietary assets.
 */
export const DEFAULT_BRAND: BrandProfile = {
  id: "default",
  name: "Default Neutral",
  scope: "builtin",
  colours: [
    { id: "navy", name: "Navy", hex: "#1B365D", ink: "auto" },
    { id: "cobalt", name: "Cobalt", hex: "#1D5FA7", ink: "auto" },
    { id: "teal", name: "Teal", hex: "#0E6B6B", ink: "auto" },
    { id: "forest", name: "Forest", hex: "#1E5631", ink: "auto" },
    { id: "slate", name: "Slate", hex: "#2C3E50", ink: "auto" },
    { id: "plum", name: "Plum", hex: "#5B3278", ink: "auto" },
    { id: "crimson", name: "Crimson", hex: "#A61C3C", ink: "auto" },
    { id: "amber", name: "Amber", hex: "#C86D1F", ink: "auto" },
    { id: "charcoal", name: "Charcoal", hex: "#232529", ink: "auto" },
    { id: "black", name: "Black", hex: "#000000", ink: "auto" },
    { id: "white", name: "White", hex: "#FFFFFF", ink: "auto" },
  ],
  fonts: {
    sans: '"Source Sans 3", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif',
    serif: '"Source Serif 4", Georgia, "Times New Roman", serif',
    files: [],
  },
  backgrounds: {
    defaultStyle: "gradient",
    watermark: {
      file: null,
      corner: "bottomRight",
      widthPct: 12,
      opacity: 0.85,
    },
    custom: {},
  },
  logos: {
    primary: null,
    primaryLight: null,
    secondary: null,
    secondaryLight: null,
    bug: null,
    bugLight: null,
  },
  supportContact: "",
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
