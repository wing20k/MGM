// Types for shapePresets.mjs (plain JavaScript, so the server can read it).
import type { ShapeId } from "./shapes";
export declare const PRESETS: Record<string, ShapeId>;
export declare const shapeOf: (prst: string | undefined) => ShapeId | null;
export declare const presetAdj: (prst: string | undefined) => number[] | undefined;
export declare const LINES: Set<string>;
