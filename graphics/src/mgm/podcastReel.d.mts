// Types for podcastReel.mjs (plain JavaScript, so the server can read it).
import type { PodcastItem, PodcastProject } from "./podcastPlan.mjs";
export type ReelQuote = { id: string; text: string; attribution: string; role: string; start: number; frames: number };
export type ReelProps = {
  colour: string;
  backgroundStyle: string;
  motion: string;
  textScale: number;
  fps: number;
  durationInSeconds: number;
  durationInFrames: number;
  loopFrames: number;
  artwork: string;
  quotes: ReelQuote[];
  endStart: number;
  headline: string;
  url: string;
  qr: boolean;
};
export declare const REEL: { hold: number; min: number; max: number; end: number; bigger: number };
export declare const reelQuotes: (project: Partial<PodcastProject>) => PodcastItem[];
export declare const reelSeconds: (text: string, hold?: number) => number;
export declare const reelProps: (project: Partial<PodcastProject>) => ReelProps;
