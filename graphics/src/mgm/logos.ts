// The brand's logo as a picture (4.0, which dropped the Logo graphic): an Extras picture or a Slide Rebuilder piece
// whose source is `brand-logo:primary` or `brand-logo:secondary`, optionally `:light` or `:dark` for the background
// it's for. Without one, it follows the graphic's colour. It's drawn from the active brand's uploads, cut to the
// logo's measured drawn area, so its box is the logo itself and a brand change carries through.
import type { BrandLogoSlot, BrandProfile } from "../brand";
import { getActiveBrand } from "../brand";
import type { Crop } from "./templates";

const PREFIX = "brand-logo:";

export type LogoWhich = "primary" | "secondary";
export type LogoOn = "auto" | "light" | "dark";

export const isBrandLogoSrc = (src: unknown): src is string => typeof src === "string" && src.startsWith(PREFIX);

export const brandLogoSrc = (which: LogoWhich, on: LogoOn = "auto") => `${PREFIX}${which}${on === "auto" ? "" : `:${on}`}`;

export const readBrandLogoSrc = (src: string): { which: LogoWhich; on: LogoOn } => {
  const [which, on] = src.slice(PREFIX.length).split(":");
  return { which: which === "secondary" ? "secondary" : "primary", on: on === "light" || on === "dark" ? on : "auto" };
};

/** Width over height of the logo's drawn area. */
export const logoAspect = (f: BrandLogoSlot) =>
  f.box.h > 0 && f.height > 0 ? (f.width * f.box.w) / (f.height * f.box.h) : 1;

export const logoUrl = (assetBase: string, f: BrandLogoSlot) =>
  f.file.startsWith("http") || f.file.startsWith("data:") ? f.file : `${assetBase}${f.file}`;

/** The uploaded file for `which` on a light or dark background, falling back to the other version. */
export const pickBrandLogo = (brand: BrandProfile, which: LogoWhich, onLightBg: boolean): BrandLogoSlot | null => {
  const l = brand.logos ?? {};
  if (which === "primary") return (onLightBg ? l.primary ?? l.primaryLight : l.primaryLight ?? l.primary) ?? null;
  return (onLightBg ? l.secondary ?? l.secondaryLight : l.secondaryLight ?? l.secondary) ?? null;
};

/** Which of the brand's logos it has: for the add buttons. */
export const brandHasLogo = (brand: BrandProfile, which: LogoWhich) => !!pickBrandLogo(brand, which, true);

/**
 * The file a brand logo source draws, for a graphic whose colour is light (`lightBg`) or not, or null if the brand
 * hasn't that logo: its address, the crop to its drawn area, and that area's shape.
 */
export const brandLogoView = (src: string, lightBg: boolean, assetBase = "", brand: BrandProfile = getActiveBrand()) => {
  const { which, on } = readBrandLogoSrc(src);
  const f = pickBrandLogo(brand, which, on === "auto" ? lightBg : on === "light");
  if (!f) return null;
  const crop: Crop = { l: f.box.l, t: f.box.t, r: Math.max(0, 1 - f.box.l - f.box.w), b: Math.max(0, 1 - f.box.t - f.box.h) };
  return { url: logoUrl(assetBase, f), crop, aspect: logoAspect(f) };
};
