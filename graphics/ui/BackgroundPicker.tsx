import React from "react";
import { bgStyleForSet, brandUsableBackgroundSets, type BrandProfile, normalizeBackgroundStyle } from "../src/brand";
import type { Props } from "./api";

/** The brand's backgrounds, to choose one. */
export const BackgroundOptions: React.FC<{ brand: BrandProfile }> = ({ brand }) => (
  <>
    <option value="gradient">Subtle gradient</option>
    <option value="solid">Solid colour</option>
    {brandUsableBackgroundSets(brand).map((s) => (
      <option key={s.id} value={bgStyleForSet(s)}>{s.name}</option>
    ))}
  </>
);

/** A colour and background for a whole set of graphics. */
export const BackgroundPicker: React.FC<{ brand: BrandProfile; look: Props; onChange: (patch: Props) => void }> = ({ brand, look, onChange }) => (
  <>
    <div className="swatches script-swatches" role="radiogroup" aria-label="Colour">
      {brand.colours.map((c) => (
        <button key={c.id} title={c.name} role="radio" aria-checked={look.colour === c.id} className={look.colour === c.id ? "on" : ""} style={{ background: c.hex }} onClick={() => onChange({ colour: c.id })} />
      ))}
    </div>
    <select aria-label="Background" value={normalizeBackgroundStyle(look.backgroundStyle, brand)} onChange={(e) => onChange({ backgroundStyle: e.target.value })}>
      <BackgroundOptions brand={brand} />
    </select>
    {brand.backgrounds?.watermark?.file && (
      <label className="check">
        <input type="checkbox" checked={look.showWatermark !== false} onChange={(e) => onChange({ showWatermark: e.target.checked })} />
        <span>Watermark</span>
      </label>
    )}
  </>
);
