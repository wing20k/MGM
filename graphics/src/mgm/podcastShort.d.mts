// Types for podcastShort.mjs (plain JavaScript, so the server can read it).
import type { CueWord } from "./srt.mjs";
import type { PodcastProject } from "./podcastPlan.mjs";
export type CaptionWord = { at: number; end: number; text: string };
export type CaptionChunk = { at: number; end: number; words: CaptionWord[] };
export type PodcastShortItem = { id: string; from: number; to: number; title?: string };
export type ShortProps = {
  colour: string;
  backgroundStyle: string;
  motion: string;
  textScale: number;
  fps: number;
  durationInSeconds: number;
  artwork: string;
  episode: string;
  title: string;
  url: string;
  chunks: CaptionChunk[];
  levels: number[] | null;
};
export declare const SHORT: { width: number; height: number; min: number; max: number };
export declare const captionChunks: (words: CueWord[], from: number, to: number, o?: { chars?: number; most?: number; pause?: number; comma?: number }) => CaptionChunk[];
export declare const shortBounds: (from: number, to: number, duration?: number) => { from: number; to: number };
export declare const shortProblem: (short: PodcastShortItem | null | undefined) => string;
export declare const shortProps: (project: Partial<PodcastProject>, short: PodcastShortItem, words: CueWord[], levels: number[] | null) => ShortProps;
