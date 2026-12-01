// Active Brand Profile store + React Context + custom @font-face loader.
// Keeps a module-level reference in sync so pure helpers (colourById, inkOf, onWhite) and React
// components always agree, in both the live editor preview and headless Chrome renders.
import React, { createContext, useContext, useSyncExternalStore } from "react";
import { DEFAULT_BRAND, DEFAULT_DARK_INK, isLightColour, normalizeBrandHex } from "./defaultBrand";
import type { BrandBackgroundSet, BrandColour, BrandProfile } from "./types";

export * from "./types";
export { DEFAULT_BRAND, DEFAULT_DARK_INK, hexLuminance, hexToRgb, isLightColour, normalizeBrandHex, shiftHex } from "./defaultBrand";

let activeBrand: BrandProfile = DEFAULT_BRAND;
let activeFontOverride = "";
const listeners = new Set<() => void>();

export const BUNDLED_FONTS = [
  { family: "Source Sans 3", kind: "sans" as const },
  { family: "Source Serif 4", kind: "serif" as const },
];

/** Extracts the leading font family name from a CSS font-family stack. */
export const primaryFontFamily = (stack: string | undefined | null): string => {
  const first = String(stack ?? "").split(",")[0]?.trim() ?? "";
  return first.replace(/^["']|["']$/g, "").trim();
};

/** Quotes a font family safely and appends a standard sans or serif fallback stack. */
export const makeFontStack = (family: string, kind: "sans" | "serif" = "sans", fallback?: string): string => {
  const clean = family.trim().replace(/^["']|["']$/g, "");
  if (!clean) return fallback || (kind === "serif" ? DEFAULT_BRAND.fonts.serif : DEFAULT_BRAND.fonts.sans);
  const quoted = /^[a-z-]+$/i.test(clean) ? clean : JSON.stringify(clean);
  const tail = fallback || (kind === "serif" ? DEFAULT_BRAND.fonts.serif : DEFAULT_BRAND.fonts.sans);
  return `${quoted}, ${tail}`;
};

/** Favourite font families pinned at the top of the graphic Font picker (backwards-compatible with allowedFonts). */
export const brandFavoriteFonts = (brand: BrandProfile): string[] => {
  const raw = brand.fonts?.favorites ?? brand.fonts?.allowedFonts ?? [];
  return [...new Set(raw.map((f) => String(f ?? "").trim()).filter(Boolean))];
};

/** Whether the active brand includes all installed Mac system fonts below Defaults & Favourites. */
export const brandIncludesSystemFonts = (brand: BrandProfile): boolean =>
  brand.fonts?.includeSystemFonts !== undefined
    ? Boolean(brand.fonts.includeSystemFonts)
    : brand.fonts?.pickerMode === "all";

/** Unique font families defined by a brand (uploaded fonts + configured sans/serif defaults). */
export const brandFontFamilies = (brand: BrandProfile): string[] => {
  const seen = new Set<string>();
  const add = (f: string) => {
    const clean = f.trim();
    if (clean && !seen.has(clean)) seen.add(clean);
  };
  for (const f of brand.fonts?.files ?? []) add(f.family);
  add(primaryFontFamily(brand.fonts?.sans));
  add(primaryFontFamily(brand.fonts?.serif));
  return [...seen];
};

export const getActiveBrand = (): BrandProfile => activeBrand;
export const getActiveFontOverride = (): string => activeFontOverride;

export const setActiveBrand = (brand: BrandProfile | null | undefined) => {
  activeBrand = brand && brand.colours?.length ? brand : DEFAULT_BRAND;
  listeners.forEach((fn) => fn());
};

export const setActiveFontOverride = (family: string | null | undefined) => {
  const next = String(family ?? "").trim();
  if (next === activeFontOverride) return;
  activeFontOverride = next;
  listeners.forEach((fn) => fn());
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useActiveBrand = (): BrandProfile => useSyncExternalStore(subscribe, getActiveBrand, getActiveBrand);

const BrandContext = createContext<BrandProfile>(DEFAULT_BRAND);

export const BrandProvider: React.FC<{
  brand: BrandProfile;
  assetBase?: string;
  fontOverride?: string | null;
  children: React.ReactNode;
}> = ({ brand, assetBase = "", fontOverride = "", children }) => {
  if (brand && brand !== activeBrand) activeBrand = brand;
  const cleanOverride = String(fontOverride ?? "").trim();
  if (cleanOverride !== activeFontOverride) activeFontOverride = cleanOverride;
  return (
    <BrandContext.Provider value={brand}>
      <BrandFontFaces brand={brand} assetBase={assetBase} fontOverride={cleanOverride} />
      {children}
    </BrandContext.Provider>
  );
};

export const useBrand = (): BrandProfile => useContext(BrandContext) || useActiveBrand();

/** Injects CSS custom properties for active brand fonts plus @font-face rules for uploaded font files. */
export const BrandFontFaces: React.FC<{ brand: BrandProfile; assetBase?: string; fontOverride?: string }> = ({
  brand,
  assetBase = "",
  fontOverride = "",
}) => {
  const files = brand.fonts?.files ?? [];
  const baseSans = brand.fonts?.sans || DEFAULT_BRAND.fonts.sans;
  const baseSerif = brand.fonts?.serif || DEFAULT_BRAND.fonts.serif;
  const sans = fontOverride ? makeFontStack(fontOverride, "sans", baseSans) : baseSans;
  const serif = fontOverride ? makeFontStack(fontOverride, "serif", baseSerif) : baseSerif;
  const faces = files
    .map((f) => {
      const url = f.file.startsWith("http") || f.file.startsWith("data:") ? f.file : `${assetBase}${f.file}`;
      return `@font-face { font-family: ${JSON.stringify(f.family)}; src: url(${JSON.stringify(url)}); font-weight: ${f.weight ?? "400"}; font-style: ${f.style ?? "normal"}; font-display: swap; }`;
    })
    .join("\n");
  const vars = `:root { --mgm-font-sans: ${sans}; --mgm-font-serif: ${serif}; }`;
  return <style>{faces ? `${vars}\n${faces}` : vars}</style>;
};

export const brandColours = (): BrandColour[] => (activeBrand.colours?.length ? activeBrand.colours : DEFAULT_BRAND.colours);

export const brandColourById = (id: string): BrandColour => {
  const list = brandColours();
  return list.find((c) => c.id === id) ?? list[0];
};

export const brandIsLight = (id: string): boolean => {
  const c = brandColourById(id);
  return isLightColour(c.hex, c.ink);
};

export const brandSansFont = (): string => {
  const base = activeBrand.fonts?.sans || DEFAULT_BRAND.fonts.sans;
  return activeFontOverride ? makeFontStack(activeFontOverride, "sans", base) : base;
};

export const brandSerifFont = (): string => {
  const base = activeBrand.fonts?.serif || DEFAULT_BRAND.fonts.serif;
  return activeFontOverride ? makeFontStack(activeFontOverride, "serif", base) : base;
};

/** Dark text/line colour used on White and other light brand colours. */
export const brandDarkInk = (brand: BrandProfile = activeBrand): string =>
  normalizeBrandHex(brand?.darkInk, DEFAULT_DARK_INK);

/** Value stored in `backgroundStyle` for a given custom background set. */
export const bgStyleForSet = (set: Pick<BrandBackgroundSet, "id">): string =>
  set.id === "custom" ? "custom" : `custom:${set.id}`;

const hasImages = (images: Record<string, string> | undefined | null): boolean =>
  Boolean(images && Object.values(images).some((v) => typeof v === "string" && v.trim() !== ""));

/**
 * All configured custom background sets for `brand` (normalises legacy `backgrounds.custom`
 * into a single set so existing brand packs keep working seamlessly).
 */
export const brandCustomBackgroundSets = (brand: BrandProfile = activeBrand): BrandBackgroundSet[] => {
  const sets = brand?.backgrounds?.customSets;
  if (Array.isArray(sets) && sets.length > 0) {
    return sets
      .filter((s) => s && typeof s.id === "string" && s.id.trim() !== "")
      .map((s) => ({
        id: s.id.trim(),
        name: String(s.name ?? s.id).trim() || "Custom image",
        images: s.images && typeof s.images === "object" ? s.images : {},
      }));
  }
  const legacy = brand?.backgrounds?.custom;
  if (hasImages(legacy)) {
    return [{ id: "custom", name: "Custom image", images: legacy! }];
  }
  return [];
};

/** Only custom background sets that actually have at least one uploaded image. */
export const brandUsableBackgroundSets = (brand: BrandProfile = activeBrand): BrandBackgroundSet[] =>
  brandCustomBackgroundSets(brand).filter((s) => hasImages(s.images));

/** Whether a backgroundStyle refers to a custom background set rather than solid or gradient. */
export const isCustomBackgroundStyle = (style: string | undefined | null): boolean =>
  Boolean(style && (style === "custom" || style.startsWith("custom:")));

/** Finds the custom background set matching `style` ("custom", "custom:<id>", or legacy set id), if any. */
export const resolveCustomBackgroundSet = (
  brand: BrandProfile,
  style: string | undefined | null,
): BrandBackgroundSet | null => {
  const usable = brandUsableBackgroundSets(brand);
  if (!usable.length || !style || style === "solid" || style === "gradient") return null;
  if (style === "custom") return usable[0];
  if (style.startsWith("custom:")) {
    const id = style.slice("custom:".length);
    return usable.find((s) => s.id === id) ?? usable[0];
  }
  // Legacy "plain" / "circles" styles match if the brand defines a set with that id.
  return usable.find((s) => s.id === style) ?? null;
};

/** Resolves the custom background image URL for a given brand colour and backgroundStyle, or null. */
export const brandCustomBgImage = (
  brand: BrandProfile,
  colourId: string,
  style: string | undefined | null,
): string | null => {
  const set = resolveCustomBackgroundSet(brand, style);
  if (!set) return null;
  const c = (brand.colours?.length ? brand.colours : DEFAULT_BRAND.colours).find((x) => x.id === colourId) ?? brand.colours?.[0];
  const file = (c ? set.images[c.id] : undefined) || set.images[colourId] || set.images._default || "";
  return file || null;
};

/** Normalises a brand's `defaultStyle` to a valid backgroundStyle value for the current brand. */
export const brandDefaultBackgroundStyle = (brand: BrandProfile = activeBrand): string => {
  const raw = String(brand?.backgrounds?.defaultStyle ?? "gradient").trim();
  if (raw === "solid" || raw === "gradient") return raw;
  const set = resolveCustomBackgroundSet(brand, raw);
  if (set) return bgStyleForSet(set);
  return "gradient";
};

/** Normalises any graphic's `backgroundStyle` against the active brand's available options. */
export const normalizeBackgroundStyle = (
  style: string | undefined | null,
  brand: BrandProfile = activeBrand,
): string => {
  if (style === "solid" || style === "gradient") return style;
  const set = resolveCustomBackgroundSet(brand, style);
  if (set) return bgStyleForSet(set);
  if (style === "plain" || style === "circles") return "gradient";
  return brandDefaultBackgroundStyle(brand);
};
