// The podcast video's audio meter (18 Dec 2026): a row of bars that moves with the voice. Its levels are worked out
// from the audio once, a level a frame, so the meter is the same every time it's drawn. The bars' shapes are one
// function, drawn as boxes in the preview and painted into raw frames for ffmpeg at export, so both match.
// Plain JavaScript, shared by the page and the server.

export const METER = { width: 336, height: 64, bars: 21, gap: 8 };

const FLOOR_DB = -48; // quieter than this is no bar
const TOP_DB = -12; // this loud or louder is a full bar
const FALL = 0.82; // a level falls to this share of itself each frame, so bars settle rather than flicker

/**
 * One level a frame, 0 to 1, from mono samples: each frame's loudness (RMS in decibels, from FLOOR_DB to TOP_DB),
 * rising at once and falling gently. Rounded to three places, so it saves small and reads back the same.
 */
export const levelsFromSamples = (samples, sampleRate, fps, frames = Math.ceil((samples.length / sampleRate) * fps)) => settle(loudness(samples, sampleRate, fps, frames), FLOOR_DB, TOP_DB);

/**
 * A clip's: from its own loudness, as music is louder and steadier than a voice and would fill the meter throughout. Its
 * loudest moments are full bars, and how far it falls below them sets the rest.
 */
export const clipLevels = (samples, sampleRate, fps) => {
  const db = loudness(samples, sampleRate, fps, Math.ceil((samples.length / sampleRate) * fps));
  const heard = db.filter((d) => d > -60).sort((a, b) => a - b);
  if (!heard.length) return db.map(() => 0);
  const at = (share) => heard[Math.min(heard.length - 1, Math.floor(heard.length * share))];
  const top = at(0.97);
  // Half the time it's under the middle of the meter, within reason.
  const floor = top - Math.min(36, Math.max(8, 2 * (top - at(0.5))));
  return settle(db, floor, top);
};

/** Each frame's loudness, in decibels. */
const loudness = (samples, sampleRate, fps, frames) => {
  const out = new Array(frames);
  for (let k = 0; k < frames; k++) {
    const a = Math.floor((k * sampleRate) / fps);
    const b = Math.min(samples.length, Math.floor(((k + 1) * sampleRate) / fps));
    let sum = 0;
    for (let i = a; i < b; i++) sum += samples[i] * samples[i];
    const rms = b > a ? Math.sqrt(sum / (b - a)) : 0;
    out[k] = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
  }
  return out;
};
const settle = (dbs, floor, top) => {
  let held = 0;
  return dbs.map((db) => {
    held = Math.max(Math.min(1, Math.max(0, (db - floor) / (top - floor))), held * FALL);
    return Math.round(held * 1000) / 1000;
  });
};

/**
 * The bars at a frame, as boxes in the meter's own pixels at 1080p: the middle bar shows this frame's level and each
 * bar further out shows a frame earlier, so the voice ripples outwards. Quiet bars are dots.
 */
export const meterBars = (levels, frame, m = METER) => {
  const barW = (m.width - (m.bars - 1) * m.gap) / m.bars;
  const mid = (m.bars - 1) / 2;
  const boxes = [];
  for (let i = 0; i < m.bars; i++) {
    const away = Math.abs(i - mid);
    const level = levels[Math.max(0, frame - Math.round(away * 1.5))] ?? 0;
    const shape = 1 - (away / (mid + 1)) * 0.45; // the middle a little taller
    const h = Math.max(Math.round(barW), Math.round(level * shape * m.height));
    boxes.push({ x: Math.round(i * (barW + m.gap)), y: Math.round((m.height - h) / 2), w: Math.round(barW), h });
  }
  return boxes;
};

/** A clip card's levels, 30 a second whatever the graphic's frame rate, a letter each so they save small (0 to 61). */
export const SOUND_FPS = 30;
const LETTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
export const packLevels = (levels) => levels.map((v) => LETTERS[Math.round(Math.min(1, Math.max(0, v)) * 61)]).join("");
export const unpackLevels = (text) => Array.from(String(text ?? ""), (c) => Math.max(0, LETTERS.indexOf(c)) / 61);

/** "#RRGGBB" (or "rgba(r,g,b,a)") and an opacity as [r, g, b, a] bytes. */
export const rgbaOf = (colour, opacity = 1) => {
  const hex = String(colour).match(/^#?([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, Math.round(255 * opacity)];
  }
  const m = String(colour).match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/i);
  if (m) return [+m[1], +m[2], +m[3], Math.round(255 * opacity * (m[4] === undefined ? 1 : +m[4]))];
  return [255, 255, 255, Math.round(255 * opacity)];
};

/**
 * One raw RGBA frame of the meter, `scale` times its 1080p size (2 at 4K): the boxes filled with `rgba`, the rest
 * clear. `into`: a buffer to reuse.
 */
export const paintMeter = (boxes, rgba, scale = 1, m = METER, into = null) => {
  const W = Math.round(m.width * scale);
  const H = Math.round(m.height * scale);
  const buf = into && into.length === W * H * 4 ? into.fill(0) : Buffer.alloc(W * H * 4);
  for (const b of boxes) {
    const x0 = Math.round(b.x * scale);
    const x1 = Math.min(W, Math.round((b.x + b.w) * scale));
    const y0 = Math.max(0, Math.round(b.y * scale));
    const y1 = Math.min(H, Math.round((b.y + b.h) * scale));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const o = (y * W + x) * 4;
        buf[o] = rgba[0];
        buf[o + 1] = rgba[1];
        buf[o + 2] = rgba[2];
        buf[o + 3] = rgba[3];
      }
    }
  }
  return buf;
};

/** Where the meter sits at 1080p: centred, near the bottom, under the quotes. */
export const meterPlace = (m = METER) => ({ x: Math.round((1920 - m.width) / 2), y: 1080 - m.height - 28 });
