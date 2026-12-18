// The Podcast workspace's preview (18 Dec 2026): the video at one frame, drawn from the same plan and the same
// parts as the export: the background at its place in the loop, the intro or the corner picture, the card that's
// showing, the meter, the end card. Each part gets its own frame and length, as it has when it's drawn for export.
import React, { useEffect, useRef, useState } from "react";
import { FrameProvider } from "../src/engine";
import { meterBars, meterPlace, METER } from "../src/mgm/meter.mjs";
import { CaptionText, isPodcastPart, PODCAST_PARTS, PodcastShort } from "../src/mgm/podcast";
import { captionAt, captionPlace, type PodcastCaption } from "../src/mgm/podcastCaptions.mjs";
import { SHORT, type ShortProps } from "../src/mgm/podcastShort.mjs";
import type { PodcastPart, PodcastPlan } from "../src/mgm/podcastPlan.mjs";
import { GRAPHICS, type GraphicType, upgradeProps } from "../src/mgm/registry";
import { inkOf } from "../src/mgm/shared";

const Part: React.FC<{ part: PodcastPart; frame: number; fps: number }> = ({ part, frame, fps }) => {
  const own = isPodcastPart(part.type);
  const Comp = own ? PODCAST_PARTS[part.type].component : GRAPHICS[part.type as GraphicType].component;
  const props = own ? { ...PODCAST_PARTS[part.type].defaults, ...part.props } : { ...GRAPHICS[part.type as GraphicType].defaults, ...upgradeProps(part.type as GraphicType, part.props) };
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <FrameProvider value={{ frame, fps, durationInFrames: part.frames, width: 1920, height: 1080 }}>
        <Comp {...props} />
      </FrameProvider>
    </div>
  );
};

/** What shows at `frame`, bottom to top, each with its own frame. */
export const partsAt = (plan: PodcastPlan, frame: number) => {
  const out: { part: PodcastPart; frame: number }[] = [];
  const bg = plan.parts.find((p) => p.role === "background")!;
  out.push({ part: bg, frame: frame % bg.frames });
  for (const p of plan.parts) {
    if (p.role === "background") continue;
    if (p.role === "corner" ? frame >= p.start : p.role === "end" ? frame >= p.start : frame >= p.start && frame < p.start + p.frames)
      out.push({ part: p, frame: Math.min(p.frames - 1, frame - p.start) });
  }
  const order = ["background", "quote", "guest", "chapter", "corner", "intro", "end"];
  return out.sort((a, b) => order.indexOf(a.part.role) - order.indexOf(b.part.role));
};

export const PodcastStage: React.FC<{
  plan: PodcastPlan;
  frame: number;
  levels: number[] | null;
  colour: string;
  meter: boolean;
  captions?: PodcastCaption[] | null;
  textScale?: number;
}> = ({ plan, frame, levels, colour, meter, captions = null, textScale = 1 }) => {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1920));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const layers = partsAt(plan, frame);
  const audioFrame = frame - plan.audioStart;
  const bars = meter ? meterBars(levels && audioFrame >= 0 ? levels : [], Math.max(0, audioFrame)) : [];
  const place = meterPlace();
  const endShown = frame >= plan.endStart;
  const ink = inkOf(colour);
  const caption = captions ? captions[captionAt(captions, frame / plan.fps)] : undefined;
  const strip = captionPlace(meter);
  return (
    <div ref={box} className="podcast-stage" style={{ aspectRatio: "16 / 9" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: 1920, height: 1080, transform: `scale(${scale})`, transformOrigin: "0 0", overflow: "hidden" }}>
        {layers.map(({ part, frame: f }) => (
          <React.Fragment key={part.key}>
            <Part part={part} frame={f} fps={plan.fps} />
            {part.role === "background" && meter && !endShown && (
              <div style={{ position: "absolute", left: place.x, top: place.y, width: METER.width, height: METER.height, opacity: 0.55 }}>
                {bars.map((b, i) => (
                  <div key={i} style={{ position: "absolute", left: b.x, top: b.y, width: b.w, height: b.h, background: ink }} />
                ))}
              </div>
            )}
            {part.role === "background" && caption && (
              <div style={{ position: "absolute", left: strip.x, top: strip.y, width: strip.width, height: strip.height }}>
                <CaptionText text={caption.text} colour={colour} textScale={textScale} />
              </div>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};

/** A short (1080 × 1920) at one frame, fitted to the height there is. */
export const ShortStage: React.FC<{ props: ShortProps; frame: number }> = ({ props, frame }) => {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / SHORT.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const frames = Math.max(1, Math.round(props.durationInSeconds * props.fps));
  return (
    <div ref={box} className="podcast-stage podcast-short-stage" style={{ aspectRatio: "9 / 16" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: SHORT.width, height: SHORT.height, transform: `scale(${scale})`, transformOrigin: "0 0", overflow: "hidden" }}>
        <FrameProvider value={{ frame: Math.max(0, Math.min(frames - 1, frame)), fps: props.fps, durationInFrames: frames, width: SHORT.width, height: SHORT.height }}>
          <PodcastShort {...PODCAST_PARTS.podcastShort.defaults} assetBase="" {...props} />
        </FrameProvider>
      </div>
    </div>
  );
};
