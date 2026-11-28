// Counting flashes, for the broadcast limit on flashing (Ofcom; WCAG's general flash
// threshold): no more than three flashes in any one second. A flash is a pair of opposite
// changes in brightness (relative luminance) of 0.1 or more, where the darker side is below
// 0.8, over a quarter of the screen or more. This is the app's own measure, to catch code that
// strobes; it isn't a certified check (a Harding test is), and it leaves out saturated red.

/** The most flashes allowed in any one second. */
export const FLASH_LIMIT = 3;
const CHANGE = 0.1; // the smallest change in brightness that counts
const DARKER_BELOW = 0.8; // a change between two bright levels doesn't count
const AREA = 0.25; // of the screen
const QUIET = 0.002; // a frame with less changing than this ends a run

// sRGB to linear light, per 8-bit value.
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** Each pixel's relative luminance, from RGBA pixels (already drawn over what's behind them). */
export const luminanceOf = (rgba: Uint8ClampedArray) => {
  const out = new Float32Array(rgba.length / 4);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = 0.2126 * LINEAR[rgba[j]] + 0.7152 * LINEAR[rgba[j + 1]] + 0.0722 * LINEAR[rgba[j + 2]];
  return out;
};

export type FlashResult = {
  /** The most flashes in any one second. */
  worst: number;
  /** Where that second's flashing starts and ends, in seconds. */
  from: number;
  to: number;
};

/**
 * The most flashes in any one second of `frames` (each frame's pixels' luminance, all the
 * same size). `share` is how much of the screen the frames cover (a card is less than all).
 */
export const findFlashes = (frames: Float32Array[], fps: number, share = 1): FlashResult => {
  const none = { worst: 0, from: 0, to: 0 };
  if (frames.length < 2) return none;
  const n = frames[0].length;
  // Each pixel: which way it's going (0 not yet known), how far it's got that way, and
  // before that, the lowest and highest it's been.
  const dir = new Int8Array(n);
  const reach = Float32Array.from(frames[0]);
  const lo = Float32Array.from(frames[0]);
  const hi = Float32Array.from(frames[0]);
  // A turn (a change of 0.1 or more since the last one, the other way) over a quarter of the
  // screen. A sky that brightens over two frames turns on the second: turns the same way on
  // frames next to each other are added up, so they count once.
  const turns: number[] = [];
  const run = { up: 0, down: 0, upDone: false, downDone: false };
  for (let k = 1; k < frames.length; k++) {
    const f = frames[k];
    let up = 0;
    let down = 0;
    for (let i = 0; i < n; i++) {
      const v = f[i];
      if (dir[i] === 0) {
        if (v < lo[i]) lo[i] = v;
        if (v > hi[i]) hi[i] = v;
        if (v - lo[i] >= CHANGE && lo[i] < DARKER_BELOW) (dir[i] = 1), (reach[i] = v), up++;
        else if (hi[i] - v >= CHANGE && v < DARKER_BELOW) (dir[i] = -1), (reach[i] = v), down++;
      } else if (dir[i] === 1) {
        if (v > reach[i]) reach[i] = v;
        else if (reach[i] - v >= CHANGE && v < DARKER_BELOW) (dir[i] = -1), (reach[i] = v), down++;
      } else {
        if (v < reach[i]) reach[i] = v;
        else if (v - reach[i] >= CHANGE && reach[i] < DARKER_BELOW) (dir[i] = 1), (reach[i] = v), up++;
      }
    }
    const a = (up / n) * share;
    const b = (down / n) * share;
    if (a < QUIET) (run.up = 0), (run.upDone = false);
    else if (((run.up += a), !run.upDone && run.up >= AREA)) (run.upDone = true), turns.push(k);
    if (b < QUIET) (run.down = 0), (run.downDone = false);
    else if (((run.down += b), !run.downDone && run.down >= AREA)) (run.downDone = true), turns.push(k);
  }
  // Two turns make a flash; an odd one out counts as one too, to be safe.
  let best = none;
  for (let i = 0; i < turns.length; i++) {
    let j = i;
    while (j + 1 < turns.length && turns[j + 1] - turns[i] < fps) j++;
    const worst = Math.ceil((j - i + 1) / 2);
    if (worst > best.worst) best = { worst, from: turns[i] / fps, to: turns[j] / fps };
  }
  return best;
};
