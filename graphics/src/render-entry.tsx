// Frame render harness loaded by headless Chrome at /render.html.
// Exposes window.__MGM_PREPARE__(type, props) and window.__MGM_RENDER__(type, props, frame, w, h).
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/source-sans-3/400.css";
import "@fontsource/source-sans-3/600.css";
import "@fontsource/source-sans-3/700.css";
import "@fontsource/source-sans-3/400-italic.css";
import "@fontsource/source-serif-4/400.css";
import "@fontsource/source-serif-4/600.css";
import "@fontsource/source-serif-4/700.css";
import { FrameProvider, resetRenderGates, setRenderingMode, waitForRenderGates } from "./engine";
import { BrandProvider, DEFAULT_BRAND, setActiveBrand, setActiveFontOverride, type BrandProfile } from "./brand";
import { durationInFrames, GRAPHICS, type GraphicType, upgradeProps } from "./mgm/registry";
import { isPodcastPart, PODCAST_PARTS } from "./mgm/podcast";

setRenderingMode(true);

type Job = {
  type: GraphicType;
  merged: Record<string, any>;
  brand: BrandProfile;
  fps: number;
  frames: number;
  frame: number;
  width: number;
  height: number;
  seq: number;
};

declare global {
  interface Window {
    __MGM_READY__?: boolean;
    __MGM_PREPARE__?: (type: GraphicType, props: Record<string, any>) => { durationInFrames: number; fps: number };
    __MGM_RENDER__?: (type: GraphicType, props: Record<string, any>, frame: number, width?: number, height?: number) => Promise<string | null>;
    __MGM_RENDER_FRAME__?: (frame: number, width?: number, height?: number) => Promise<string | null>;
  }
}

let pushJob: ((job: Job) => void) | null = null;
let onCommitted: (() => void) | null = null;
let seq = 0;
let prepared: { type: GraphicType; merged: Record<string, any>; brand: BrandProfile; fps: number; frames: number; renderedCount: number } | null = null;

// A graphic, or one of the podcast video's own parts (podcast.tsx), which aren't graphics people pick.
const partOf = (type: GraphicType) => (isPodcastPart(type) ? PODCAST_PARTS[type] : GRAPHICS[type]);

const mergeProps = (type: GraphicType, props: Record<string, any>) => {
  if (isPodcastPart(type)) return { ...PODCAST_PARTS[type].defaults, ...props } as Record<string, any>;
  const g = GRAPHICS[type];
  if (!g) throw new Error(`Unknown graphic type: ${type}`);
  return { ...g.defaults, ...upgradeProps(type, props) } as Record<string, any>;
};

const Harness: React.FC = () => {
  const [job, setJob] = useState<Job | null>(null);
  pushJob = setJob;

  useEffect(() => {
    if (job && onCommitted) {
      const done = onCommitted;
      onCommitted = null;
      done();
    }
  }, [job]);

  if (!job) return null;
  const Comp = partOf(job.type).component;

  return (
    <BrandProvider brand={job.brand} assetBase={job.merged.assetBase ?? ""} fontOverride={job.merged.fontOverride ?? ""}>
      <FrameProvider value={{ frame: job.frame, fps: job.fps, durationInFrames: job.frames, width: job.width, height: job.height, rendering: true }}>
        <div style={{ position: "relative", width: job.width, height: job.height, overflow: "hidden", background: "transparent" }}>
          <Comp {...job.merged} />
        </div>
      </FrameProvider>
    </BrandProvider>
  );
};

createRoot(document.getElementById("root")!).render(<Harness />);

/**
 * What's drawn, as a short signature: the same one means the same picture, so the export can use it again
 * (lib/frameReuse.mjs). Everything the graphics draw is in the page's elements and their styles, as CSS never animates
 * them; what isn't (Custom's canvas, a video, a frame, a GIF, which may move) gives null: always captured. SHA-256, so two
 * different frames can't share one.
 */
const signature = async (): Promise<string | null> => {
  const root = document.getElementById("root");
  if (!root || !crypto.subtle || root.querySelector("canvas, video, iframe, object, embed")) return null;
  const html = root.innerHTML;
  if (/\.gif\b|data:image\/gif/i.test(html)) return null;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(html) as BufferSource));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
};

window.__MGM_PREPARE__ = (type, props) => {
  const brand: BrandProfile = props?.__brand ?? DEFAULT_BRAND;
  setActiveBrand(brand);
  const merged = mergeProps(type, props);
  setActiveFontOverride(merged.fontOverride ?? "");
  const fps = merged.fps ?? 30;
  const frames = durationInFrames(merged as { durationInSeconds: number; fps: number });
  prepared = { type, merged, brand, fps, frames, renderedCount: 0 };
  return { durationInFrames: frames, fps };
};

window.__MGM_RENDER_FRAME__ = async (frame, width = 1920, height = 1080) => {
  if (!prepared) throw new Error("Render worker not prepared.");
  const fast = prepared.renderedCount > 0;
  prepared.renderedCount++;
  resetRenderGates();
  await new Promise<void>((resolve) => {
    onCommitted = resolve;
    pushJob?.({
      type: prepared!.type,
      merged: prepared!.merged,
      brand: prepared!.brand,
      fps: prepared!.fps,
      frames: prepared!.frames,
      frame,
      width,
      height,
      seq: ++seq,
    });
  });
  await waitForRenderGates(25000, fast);
  return signature();
};

window.__MGM_RENDER__ = async (type, props, frame, width = 1920, height = 1080) => {
  window.__MGM_PREPARE__!(type, props);
  return window.__MGM_RENDER_FRAME__!(frame, width, height);
};

window.__MGM_READY__ = true;
