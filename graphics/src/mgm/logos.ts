// Dynamic Logo helpers backed by the active Brand Profile's uploaded logos
// (Primary, Secondary, and Corner Bug, each with optional light-on-dark variant).
import type { BrandLogoSlot, BrandProfile } from "../brand";

export type LogoSlotKind = "primary" | "secondary" | "both" | "bug";

export const logoAspect = (f: BrandLogoSlot) =>
  f.box.h > 0 && f.height > 0 ? (f.width * f.box.w) / (f.height * f.box.h) : 1;

export const logoUrl = (assetBase: string, f: BrandLogoSlot) =>
  f.file.startsWith("http") || f.file.startsWith("data:") ? f.file : `${assetBase}${f.file}`;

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
