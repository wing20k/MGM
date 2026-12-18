// Types for srt.mjs (plain JavaScript, so the server can read it).
export type Cue = { i: number; start: number; end: number; text: string; speaker?: string; sound?: true };
export type CueWord = { at: number; end: number; text: string; cue: number; speaker?: string };
export declare const isSoundNote: (text: string) => boolean;
export declare const parseSrt: (input: string) => Cue[];
export declare const cuesToWords: (cues: Cue[]) => CueWord[];
export declare const srtTime: (seconds: number) => string;
export declare const writeSrt: (cues: Cue[], offset?: number) => string;
export declare const speakersOf: (cues: Cue[]) => { name: string; at: number }[];
