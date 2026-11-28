// Callout: callouts over footage, on a see-through frame, to point at something in a video.
// They're drawn on a still in the callout editor; the still is only a guide, and isn't exported.
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, short, useBeats } from "./beats";
import { type Callout, CALLOUT_KINDS, CalloutLayer, calloutSpan } from "./callouts";
import { colourById, type CommonProps } from "./shared";

export type CalloutGraphicProps = CommonProps & {
  callouts?: Callout[];
  frameStill?: string; // the still they're drawn on
};

/** What a callout is called on the timeline. */
export const calloutName = (c: Callout) =>
  c.kind === "label" ? short(c.text || "Label", 30) : c.kind === "box" && c.text?.trim() ? short(c.text, 30) : c.kind === "box" && c.shape === "ellipse" ? "Highlight circle" : CALLOUT_KINDS.find(([k]) => k === c.kind)?.[1] ?? c.kind;

export const CalloutGraphic: React.FC<CalloutGraphicProps> = (p) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const seconds = durationInFrames / fps;
  // Staying to the end: it goes as the graphic ends.
  const callouts = (p.callouts ?? []).map((c) => (c.untilEnd ? { ...c, length: Math.max(c.length, seconds + 1 - c.start) } : c));
  useBeats(
    (p.callouts ?? []).map((c): Beat => ({
      at: c.start,
      label: calloutName(c),
      kind: "callout",
      id: `callout:${c.id}`,
      ...calloutSpan(c, 0, seconds),
    })),
  );
  return (
    <AbsoluteFill>
      <CalloutLayer callouts={callouts} t={frame / fps} hex={colourById(p.colour).hex} u={width / 1920} aspect={width / height} />
    </AbsoluteFill>
  );
};
