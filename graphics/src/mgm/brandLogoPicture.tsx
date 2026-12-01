// Draws a brand logo source (`brand-logo:…`, logos.ts) filling its box: the brand's upload cut to its drawn area, or,
// until the brand has that logo, a dashed outline marked Logo, so the box can still be placed.
import React from "react";
import { useBrand } from "../brand";
import { Img } from "../engine";
import { brandLogoView } from "./logos";
import { cropView, inkA, onWhite } from "./shared";

export const BrandLogoPicture: React.FC<{ src: string; colour: string; assetBase?: string; style?: React.CSSProperties; plain?: boolean }> = ({
  src,
  colour,
  assetBase = "",
  style,
  plain,
}) => {
  const brand = useBrand();
  const view = brandLogoView(src, onWhite(colour), assetBase, brand);
  if (view) {
    const css: React.CSSProperties = { display: "block", width: "100%", height: "100%", objectFit: "fill", ...cropView(view.crop), ...style };
    // `plain`: an ordinary <img>, for the app's own editors.
    return plain ? <img src={view.url} alt="" draggable={false} style={css} /> : <Img src={view.url} style={css} />;
  }
  const ink = inkA(colour, 0.7);
  return (
    <svg width="100%" height="100%" viewBox="0 0 100 40" preserveAspectRatio="none" style={{ display: "block", ...style }}>
      <rect x="1" y="1" width="98" height="38" rx="4" fill="none" stroke={ink} strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
      <text x="50" y="25" textAnchor="middle" fontSize="13" fontWeight="600" fill={ink} fontFamily="sans-serif">
        Logo
      </text>
    </svg>
  );
};
