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
import { BrandProvider, DEFAULT_BRAND, setActiveBrand, type BrandProfile } from "./brand";
import { durationInFrames, GRAPHICS, type GraphicType, upgradeProps } from "./mgm/registry";

setRenderingMode(true);

type Job = {
  type: GraphicType;
  props: Record<string, any>;
  brand: BrandProfile;
  frame: number;
  width: number;
  height: number;
  seq: number;
};

declare global {
  interface Window {
    __MGM_READY__?: boolean;
    __MGM_PREPARE__?: (type: GraphicType, props: Record<string, any>) => { durationInFrames: number; fps: number };
    __MGM_RENDER__?: (type: GraphicType, props: Record<string, any>, frame: number, width?: number, height?: number) => Promise<void>;
  }
}

let pushJob: ((job: Job) => void) | null = null;
let onCommitted: (() => void) | null = null;
let seq = 0;

const mergeProps = (type: GraphicType, props: Record<string, any>) => {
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
  const g = GRAPHICS[job.type];
  const merged = mergeProps(job.type, job.props);
  const fps = merged.fps ?? 30;
  const frames = durationInFrames(merged as { durationInSeconds: number; fps: number });
  const Comp = g.component;

  return (
    <BrandProvider brand={job.brand} assetBase={merged.assetBase ?? ""}>
      <FrameProvider value={{ frame: job.frame, fps, durationInFrames: frames, width: job.width, height: job.height, rendering: true }}>
        <div style={{ position: "relative", width: job.width, height: job.height, overflow: "hidden", background: "transparent" }}>
          <Comp {...merged} />
        </div>
      </FrameProvider>
    </BrandProvider>
  );
};

createRoot(document.getElementById("root")!).render(<Harness />);

window.__MGM_PREPARE__ = (type, props) => {
  if (props?.__brand) setActiveBrand(props.__brand);
  const merged = mergeProps(type, props);
  return {
    durationInFrames: durationInFrames(merged as { durationInSeconds: number; fps: number }),
    fps: merged.fps ?? 30,
  };
};

window.__MGM_RENDER__ = async (type, props, frame, width = 1920, height = 1080) => {
  const brand: BrandProfile = props?.__brand ?? DEFAULT_BRAND;
  setActiveBrand(brand);
  resetRenderGates();
  await new Promise<void>((resolve) => {
    onCommitted = resolve;
    pushJob?.({ type, props, brand, frame, width, height, seq: ++seq });
  });
  await waitForRenderGates(25000);
};

window.__MGM_READY__ = true;
