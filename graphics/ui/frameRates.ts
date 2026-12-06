// The frame rates an export can have (6 Dec 2026): the NTSC rates (23.976, 29.97, 59.94) as well as the whole ones,
// since it's for any team, not only ones at 30 fps. The renderer writes the NTSC ones as exact fractions
// (`ffmpegRate` in lib/renderer.mjs).
export const FRAME_RATES = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60];

export const rateLabel = (fps: number) => `${fps} fps`;

/** The rate in the list an editor's timeline or sequence runs at (Resolve says 29.97, Premiere 29.970…), or null. */
export const matchRate = (fps: number | null | undefined): number | null => {
  if (!fps || !Number.isFinite(fps)) return null;
  return FRAME_RATES.find((r) => Math.abs(r - fps) < 0.01) ?? null;
};
