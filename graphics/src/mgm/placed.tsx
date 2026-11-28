// Place it (14 Nov 2026): a graphic that floats over footage can be moved and sized from where its
// layout puts it. `placed` is the move (fractions of the frame), the size, and the point it's sized
// about (the middle of what it drew, as first placed). The same wrapper draws it in the preview and
// the export, so they can't differ. Without `placed`, nothing is wrapped: it draws as it always has.
import React from "react";
import { AbsoluteFill } from "../engine/index";
import { framedIsOverlay } from "./graphicTypes.mjs";

// rot: degrees, turned about (ox, oy). bw, bh: the size of what it drew when first placed (fractions of the frame),
// so the preview's box can be drawn turned (14 Nov 2026).
export type Placed = { x: number; y: number; scale: number; ox: number; oy: number; rot?: number; bw?: number; bh?: number };

/** Whether a graphic floats over footage, so it can be moved and sized: not on the brand background, not on a side panel. */
export const placeable = (type: string, p: Record<string, any>): boolean => {
  if (type === "framed") return framedIsOverlay(p);
  if (type === "popupBox" || type === "lowerThird") return true;
  if (type === "quote" || type === "stats") return p.layout === "box" || ((p.layout ?? "full") === "full" && p.backdrop === "footage");
  // Charts, tables, timelines, flowcharts and era timelines full screen straight over footage (27 Nov 2026 for all but charts).
  if (type === "chart" || type === "table" || type === "timeline" || type === "flowchart" || type === "eras") return p.layout !== "panel" && p.backdrop === "footage";
  if (type === "logo") return p.place === "corner";
  if (type === "custom") return !!p.freeRein && p.backdrop === "footage" && !p.noCard;
  return false;
};

/** Its move and size, if it has one and can be moved now. */
export const placedOf = (type: string, p: Record<string, any>): Placed | null => {
  const pl = p.placed as Placed | null | undefined;
  return pl && placeable(type, p) && (pl.x || pl.y || pl.scale !== 1 || pl.rot) ? pl : null;
};

/** The graphic, moved and sized if it's been placed. */
export const withPlace = <P extends Record<string, any>>(type: string, Graphic: React.FC<P>): React.FC<P> => {
  const Placed: React.FC<P> = (p) => {
    const pl = placedOf(type, p);
    if (!pl) return <Graphic {...p} />;
    return (
      <AbsoluteFill style={{ transform: `translate(${pl.x * 100}%, ${pl.y * 100}%) rotate(${pl.rot ?? 0}deg) scale(${pl.scale})`, transformOrigin: `${pl.ox * 100}% ${pl.oy * 100}%` }}>
        <Graphic {...p} />
      </AbsoluteFill>
    );
  };
  Placed.displayName = `Placed(${type})`;
  return Placed;
};
