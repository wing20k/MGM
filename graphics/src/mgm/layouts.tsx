// Where a graphic sits: full screen on the brand background, on a side panel, or
// in a pop-up box. The quote and stats graphics offer all three; the panel and
// box match the Side panel and Pop-up box graphics' sizes and moves.
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "../engine/index";
import { outBeat, useBeats } from "./beats";
import { type Animation, BrandFill, type CommonProps, edgeOfText, fitText, hasIn, moves, type TextEdge, titleBlock, wrapText } from "./shared";

export type Layout = "full" | "panel" | "box";

export type LayoutProps = {
  layout?: Layout;
  side?: "left" | "right"; // panel
  panelWidthPct?: number;
  boxWidthPct?: number;
  boxHeightPct?: number;
  animation?: Animation;
  // Full screen straight over footage (16 Nov 2026): no background, an overlay, with Text's edge
  // round everything so it shows up on a shot. Brand background if unset. Quote, stats and charts.
  backdrop?: "brand" | "footage";
} & TextEdge;

/** Whether a quote, stats or chart goes straight over footage: full screen, on no background. */
export const overFootage = (p: { layout?: Layout; backdrop?: string }) => (p.layout ?? "full") === "full" && p.backdrop === "footage";

export const LAYOUT_DEFAULTS = {
  layout: "full" as Layout,
  side: "left",
  panelWidthPct: 36,
  boxWidthPct: 70,
  boxHeightPct: 26,
  animation: "inOut" as Animation,
};

/** Full screen has no alpha; the panel and box are overlays. */
export { layoutIsOverlay } from "./graphicTypes.mjs";

/** When the content may start moving in a layout: once its frame has arrived. */
export const areaStart = (layout: Layout, animation?: Animation) => (hasIn(animation) ? (layout === "full" ? 0.3 : 0.45) : 0);

/** The space the content gets, and when it may start moving (after the frame arrives). */
/** The full-screen area, as fractions of the frame: the Full-screen slide's, which clears the logo. */
export const FULL_AREA = { x: 0.074, y: 0.073, w: 0.835, h: 0.828 };

export type Area = { width: number; height: number; start: number; layout: Layout; u: number };

/**
 * Draws the frame and hands the content its area. The frame's move (in, out)
 * follows `animation`; on full screen the background is always there (there's
 * no alpha) and the content itself fades and rises in and fades out.
 */
export const LayoutFrame: React.FC<CommonProps & LayoutProps & { noFill?: boolean; footage?: boolean; children: (area: Area) => React.ReactNode }> = (p) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const u = width / 1920;
  const layout = p.layout ?? "full";
  const { enter, exit } = moves(frame, fps, durationInFrames, p.animation);
  const arrive = areaStart("panel", p.animation);
  useBeats(outBeat(durationInFrames, fps, p.animation));
  // No background at all when it's going over footage.
  const fill = p.noFill || p.footage ? null : (
    <BrandFill colour={p.colour} style={p.backgroundStyle} assetBase={p.assetBase} frameWidth={width} frameHeight={height} showWatermark={p.showWatermark} />
  );

  if (layout === "panel") {
    const panelW = Math.round((width * (p.panelWidthPct ?? 36)) / 100);
    const side = p.side ?? "left";
    const offset = (1 - enter + exit) * panelW * (side === "left" ? -1 : 1);
    // As the Side panel: clear of the logo at the bottom.
    const pad = { top: 95 * u, right: 60 * u, bottom: 170 * u, left: 70 * u };
    return (
      <AbsoluteFill>
        <div style={{ position: "absolute", top: 0, bottom: 0, width: panelW, [side]: 0, translate: `${offset}px 0` }}>
          {fill}
          <div style={{ position: "absolute", left: pad.left, top: pad.top, right: pad.right, bottom: pad.bottom }}>
            {p.children({ width: panelW - pad.left - pad.right, height: height - pad.top - pad.bottom, start: arrive, layout, u })}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  if (layout === "box") {
    const boxW = Math.round((width * (p.boxWidthPct ?? 70)) / 100);
    const boxH = Math.round((height * (p.boxHeightPct ?? 26)) / 100);
    const offset = (1 - enter + exit) * (boxH + 10 * u);
    // As the Pop-up box: symmetric side padding, wide enough to clear the logo.
    const padX = p.backgroundStyle === "solid" ? 70 * u : 190 * u;
    const padY = 26 * u;
    return (
      <AbsoluteFill>
        <div style={{ position: "absolute", bottom: 0, left: (width - boxW) / 2, width: boxW, height: boxH, translate: `0 ${offset}px` }}>
          {fill}
          <div style={{ position: "absolute", left: padX, right: padX, top: padY, bottom: padY }}>
            {p.children({ width: boxW - 2 * padX, height: boxH - 2 * padY, start: arrive, layout, u })}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // Full screen: the Full-screen slide's area, which clears the logo.
  const areaW = width * FULL_AREA.w;
  const areaH = height * FULL_AREA.h;
  return (
    <AbsoluteFill>
      {fill}
      <div
        style={{
          position: "absolute",
          left: width * FULL_AREA.x,
          top: height * FULL_AREA.y,
          width: areaW,
          height: areaH,
          opacity: enter * (1 - exit),
          translate: `0 ${(1 - enter) * 30 * u}px`,
          // Over footage, Text's edge round everything in it, sized as for 90 px words.
          ...(p.footage ? edgeOfText(p, 90 * u).shapes : {}),
        }}
      >
        {p.children({ width: areaW, height: areaH, start: areaStart("full", p.animation), layout, u })}
      </div>
    </AbsoluteFill>
  );
};

/**
 * A graphic's title in its area: full screen, `titleBlock` (62 px, up to two lines);
 * on a side panel, sized as the Side panel's heading is (up to 66 px, smaller to fit
 * its width in a little over a quarter of the frame's height). `below`: the gap under it, at 1080p.
 */
export const areaTitle = (title: string, area: Area, textScale: number, below: number, scale = 1) => {
  if (area.layout !== "panel") return titleBlock(title, area.width, area.u, textScale, below, scale);
  const { width: w, u } = area;
  const size = title ? Math.round(fitText([title], w, 1080 * u * 0.28 * scale, 66 * u * textScale * scale, { lineHeight: 1.15, gapEm: 0 })) : 0;
  const lines = title ? wrapText(title, w, size) : [];
  return { size, lines, h: lines.length ? lines.length * size * 1.15 + below * u : 0 };
};

/** Full screen or a side panel, for the graphics that offer only those two. */
export const panelOrFull = (layout: Layout | undefined): Layout => (layout === "panel" ? "panel" : "full");

/** A reveal for one piece of content: fades and rises in from `start` seconds. */
export const rise = (t: number, u: number, distance = 20): React.CSSProperties => ({
  opacity: t,
  translate: `0 ${(1 - t) * distance * u}px`,
});
