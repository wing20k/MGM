// Picture quality in the forms: each image's own size, read in the browser, and
// a badge on its thumbnail when the export enlarges it enough to look soft.
import React, { useEffect, useState } from "react";
import { mapNaturalSize } from "../src/mgm/mapSrc";
import { BLURRY, type Size, SOFT } from "../src/mgm/quality";

// Sizes already read, shared by every form on the page.
const known = new Map<string, Size | null>();

/** The pixel size of each image (null until it has loaded, or if it can't). */
export const useImageSizes = (urls: string[]) => {
  for (const u of urls) {
    const map = mapNaturalSize(u);
    if (map) known.set(u, map);
  }
  const [, redraw] = useState(0);
  const key = urls.join("\n");
  useEffect(() => {
    let live = true;
    for (const u of urls) {
      if (known.has(u)) continue;
      const img = new Image();
      img.onload = () => (known.set(u, { w: img.naturalWidth, h: img.naturalHeight }), live && redraw((x) => x + 1));
      img.onerror = () => known.set(u, null);
      img.src = u;
    }
    return () => void (live = false);
    // Runs again only when the list of images changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return urls.map((u) => known.get(u) ?? null);
};

/** Over a thumbnail: nothing if it's fine, "Low res" if it may look soft, "Blurry" past BLURRY. */
export const QualityBadge: React.FC<{ enlarge: number | null; size: Size | null }> = ({ enlarge, size }) => {
  if (enlarge === null || !size || enlarge <= SOFT) return null;
  const bad = enlarge > BLURRY;
  return (
    <span
      className={`quality-badge${bad ? " bad" : ""}`}
      title={`${size.w} × ${size.h} pixels, enlarged ${enlarge.toFixed(1)}× in the export, so it ${bad ? "will look blurry" : "may look soft"}. A bigger original (ask for it, or find it) would look sharper.`}
    >
      {bad ? "Blurry" : "Low res"}
    </span>
  );
};
