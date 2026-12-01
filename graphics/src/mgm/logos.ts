// Dynamic Logo helpers backed by the active Brand Profile's uploaded logos:
// - `primary` / `secondary` / `bug`: dark or full-colour artwork for light backgrounds (White, Sand, etc.)
// - `primaryLight` / `secondaryLight` / `bugLight`: light/white artwork for dark backgrounds
// - `primaryMono` / `primaryMonoLight`: optional dedicated monochrome artwork (dark / white)
import type { BrandLogoSlot, BrandProfile } from "../brand";

export type LogoSlotKind = "primary" | "secondary" | "both" | "bug";

export const logoAspect = (f: BrandLogoSlot) =>
  f.box.h > 0 && f.height > 0 ? (f.width * f.box.w) / (f.height * f.box.h) : 1;

export const logoUrl = (assetBase: string, f: BrandLogoSlot) =>
  f.file.startsWith("http") || f.file.startsWith("data:") ? f.file : `${assetBase}${f.file}`;

export type PickedLogo = {
  slot: BrandLogoSlot;
  filter?: string;
};

/** Picks the best uploaded logo file for `slot` given whether the background is light or dark. */
export const pickBrandLogo = (
  brand: BrandProfile,
  slot: "primary" | "secondary" | "bug",
  onLightBg: boolean,
): BrandLogoSlot | null => {
  const l = brand.logos ?? {};
  if (slot === "primary") return (onLightBg ? l.primary ?? l.primaryLight : l.primaryLight ?? l.primary) ?? null;
  if (slot === "secondary") return (onLightBg ? l.secondary ?? l.secondaryLight : l.secondaryLight ?? l.secondary) ?? null;
  return (onLightBg ? l.bug ?? l.bugLight ?? l.primary : l.bugLight ?? l.bug ?? l.primaryLight ?? l.primary) ?? null;
};

/**
 * Picks the best uploaded logo and CSS filter for monochrome rendering.
 * Prefers dedicated monochrome slots (`primaryMono` / `primaryMonoLight`) without destructive filters;
 * falls back to `grayscale(1)` on full-colour logos so solid-interior crests keep their detail instead
 * of collapsing into solid black or white silhouettes.
 */
export const pickBrandLogoForMode = (
  brand: BrandProfile,
  slot: "primary" | "secondary",
  onLightBg: boolean,
  mono: boolean,
): PickedLogo | null => {
  const l = brand.logos ?? {};
  if (!mono) {
    const f = pickBrandLogo(brand, slot, onLightBg);
    return f ? { slot: f } : null;
  }
  if (slot === "primary") {
    const monoDark = l.primaryMono ?? l.bug ?? null;
    const monoWhite = l.primaryMonoLight ?? l.bugLight ?? null;
    if (onLightBg) {
      if (monoDark) return { slot: monoDark };
      if (monoWhite) return { slot: monoWhite, filter: "brightness(0)" };
    } else {
      if (monoWhite) return { slot: monoWhite };
      if (monoDark) return { slot: monoDark, filter: "brightness(0) invert(1)" };
    }
    const fallback = pickBrandLogo(brand, "primary", onLightBg);
    return fallback ? { slot: fallback, filter: "grayscale(1)" } : null;
  }
  const sec = pickBrandLogo(brand, "secondary", onLightBg);
  return sec ? { slot: sec, filter: "grayscale(1)" } : null;
};

/** Picks the best uploaded logo and CSS filter for Corner bug mode. */
export const pickBrandBug = (
  brand: BrandProfile,
  ink: "white" | "black" | "full",
): PickedLogo | null => {
  const l = brand.logos ?? {};
  if (ink === "full") {
    const f = l.primaryLight ?? l.primary ?? l.bugLight ?? l.bug ?? null;
    return f ? { slot: f } : null;
  }
  if (ink === "white") {
    const nativeWhite = l.bugLight ?? l.primaryMonoLight ?? null;
    if (nativeWhite) return { slot: nativeWhite };
    const monoDark = l.bug ?? l.primaryMono ?? null;
    if (monoDark) return { slot: monoDark, filter: "brightness(0) invert(1)" };
    const full = l.primaryLight ?? l.primary ?? null;
    return full ? { slot: full, filter: "grayscale(1)" } : null;
  }
  const nativeBlack = l.bug ?? l.primaryMono ?? null;
  if (nativeBlack) return { slot: nativeBlack };
  const monoWhite = l.bugLight ?? l.primaryMonoLight ?? null;
  if (monoWhite) return { slot: monoWhite, filter: "brightness(0)" };
  const full = l.primary ?? l.primaryLight ?? null;
  return full ? { slot: full, filter: "grayscale(1)" } : null;
};
