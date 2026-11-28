// Types for panelSlide.mjs (plain JavaScript, so the server can read it).
export declare const bezier: (x1: number, y1: number, x2: number, y2: number) => (x: number) => number;
export declare const slideKeys: (o: { frames: number; fps: number; side: "left" | "right"; share: number; animation?: string }) => [number, number][];
