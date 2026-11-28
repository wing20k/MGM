// Active Brand Profile store + React Context + custom @font-face loader.
// Keeps a module-level reference in sync so pure helpers (colourById, inkOf, onWhite) and React
// components always agree, in both the live editor preview and headless Chrome renders.
import React, { createContext, useContext, useSyncExternalStore } from "react";
import { DEFAULT_BRAND, isLightColour } from "./defaultBrand";
import type { BrandColour, BrandProfile } from "./types";

export * from "./types";
export { DEFAULT_BRAND, hexLuminance, isLightColour, shiftHex } from "./defaultBrand";

let activeBrand: BrandProfile = DEFAULT_BRAND;
const listeners = new Set<() => void>();

export const getActiveBrand = (): BrandProfile => activeBrand;

export const setActiveBrand = (brand: BrandProfile | null | undefined) => {
  activeBrand = brand && brand.colours?.length ? brand : DEFAULT_BRAND;
  listeners.forEach((fn) => fn());
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useActiveBrand = (): BrandProfile => useSyncExternalStore(subscribe, getActiveBrand, getActiveBrand);

const BrandContext = createContext<BrandProfile>(DEFAULT_BRAND);

export const BrandProvider: React.FC<{ brand: BrandProfile; assetBase?: string; children: React.ReactNode }> = ({
  brand,
  assetBase = "",
  children,
}) => {
  if (brand && brand !== activeBrand) activeBrand = brand;
  return (
    <BrandContext.Provider value={brand}>
      <BrandFontFaces brand={brand} assetBase={assetBase} />
      {children}
    </BrandContext.Provider>
  );
};

export const useBrand = (): BrandProfile => useContext(BrandContext) || useActiveBrand();

/** Injects CSS custom properties for active brand fonts plus @font-face rules for uploaded font files. */
export const BrandFontFaces: React.FC<{ brand: BrandProfile; assetBase?: string }> = ({ brand, assetBase = "" }) => {
  const files = brand.fonts?.files ?? [];
  const sans = brand.fonts?.sans || DEFAULT_BRAND.fonts.sans;
  const serif = brand.fonts?.serif || DEFAULT_BRAND.fonts.serif;
  const faces = files
    .map((f) => {
      const url = f.file.startsWith("http") || f.file.startsWith("data:") ? f.file : `${assetBase}${f.file}`;
      return `@font-face { font-family: ${JSON.stringify(f.family)}; src: url(${JSON.stringify(url)}); font-weight: ${f.weight ?? "400"}; font-style: ${f.style ?? "normal"}; font-display: swap; }`;
    })
    .join("\n");
  const vars = `:root { --mgm-font-sans: ${sans}; --mgm-font-serif: ${serif}; }`;
  return <style>{faces ? `${vars}\n${faces}` : vars}</style>;
};

export const brandColours = (): BrandColour[] => activeBrand.colours?.length ? activeBrand.colours : DEFAULT_BRAND.colours;

export const brandColourById = (id: string): BrandColour => {
  const list = brandColours();
  return list.find((c) => c.id === id) ?? list[0];
};

export const brandIsLight = (id: string): boolean => {
  const c = brandColourById(id);
  return isLightColour(c.hex, c.ink);
};

export const brandSansFont = (): string => activeBrand.fonts?.sans || DEFAULT_BRAND.fonts.sans;
export const brandSerifFont = (): string => activeBrand.fonts?.serif || DEFAULT_BRAND.fonts.serif;
