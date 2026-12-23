// Types for meter.mjs (plain JavaScript, so the server can read it).
export type MeterSize = { width: number; height: number; bars: number; gap: number };
export type MeterBox = { x: number; y: number; w: number; h: number };
export declare const METER: MeterSize;
export declare const levelsFromSamples: (samples: Float32Array, sampleRate: number, fps: number, frames?: number) => number[];
export declare const clipLevels: (samples: Float32Array, sampleRate: number, fps: number) => number[];
export declare const meterBars: (levels: number[], frame: number, m?: MeterSize) => MeterBox[];
export declare const SOUND_FPS: number;
export declare const packLevels: (levels: number[]) => string;
export declare const unpackLevels: (text: string | null | undefined) => number[];
export declare const rgbaOf: (colour: string, opacity?: number) => [number, number, number, number];
export declare const paintMeter: (boxes: MeterBox[], rgba: number[], scale?: number, m?: Pick<MeterSize, "width" | "height">, into?: Uint8Array | null) => Uint8Array;
export declare const meterPlace: (m?: MeterSize) => { x: number; y: number };
