// Types for podcastCaptions.mjs (plain JavaScript, so the server can read it).
import type { CueWord } from "./srt.mjs";
import type { PodcastPlan } from "./podcastPlan.mjs";
export type PodcastCaption = { at: number; end: number; text: string };
export declare const CAPTIONS: { width: number; height: number; fps: number };
export declare const captionPlace: (withMeter: boolean) => { x: number; y: number; width: number; height: number };
export declare const podcastCaptions: (plan: PodcastPlan, words: CueWord[]) => PodcastCaption[];
export declare const captionAt: (list: PodcastCaption[], t: number) => number;
