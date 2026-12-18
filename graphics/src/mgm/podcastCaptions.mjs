// Captions on the long podcast video (18 Dec 2026): what's said, a line or two at a time, along the bottom, under
// the meter's place or instead of it. Chrome draws each caption once, one a frame, into a strip (`CAPTIONS` big);
// at export Node feeds that strip's frames to ffmpeg at `CAPTIONS.fps` as the captions come and go, so a 45-minute
// episode never goes through Chrome frame by frame. Plain JavaScript, shared by the page (the preview) and the server.
import { captionChunks } from "./podcastShort.mjs";
import { meterPlace } from "./meter.mjs";

export const CAPTIONS = { width: 1600, height: 240, fps: 10 };

/** The captions' strip at 1080p: centred, its bottom just above the meter (with both) or near the foot of the frame. */
export const captionPlace = (withMeter) => {
  const bottom = withMeter ? meterPlace().y - 14 : 1080 - 44;
  return { x: Math.round((1920 - CAPTIONS.width) / 2), y: bottom - CAPTIONS.height, width: CAPTIONS.width, height: CAPTIONS.height };
};

/**
 * The captions in the video's time, seconds: `{ at, end, text }`, from the words (srt.mjs cuesToWords). Two lines
 * at most. None while the intro, a quote (it's what's being said, on screen already) or a guest card (along the
 * bottom too) shows, or once the end card comes.
 */
export const podcastCaptions = (plan, words) => {
  const fps = plan.fps;
  const start = plan.audioStart / fps;
  const hide = plan.parts
    .filter((x) => x.role === "intro" || x.role === "quote" || x.role === "guest")
    .map((x) => [x.start / fps, (x.start + x.frames) / fps])
    .concat([[plan.endStart / fps, Infinity]])
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const c of captionChunks(words, 0, Infinity, { chars: 84, most: 16, pause: 0.8, comma: 8 })) {
    const at = start + c.at;
    let end = start + c.end;
    if (hide.some(([a, b]) => at >= a - 0.05 && at < b)) continue;
    const next = hide.find(([a]) => a > at);
    if (next) end = Math.min(end, next[0]);
    if (end - at < 0.3) continue;
    out.push({ at: Math.round(at * 1000) / 1000, end: Math.round(end * 1000) / 1000, text: c.words.map((w) => w.text).join(" ") });
  }
  return out;
};

/** The caption showing at `t` seconds into the video, as an index into `list`, or -1. */
export const captionAt = (list, t) => {
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].end <= t) lo = mid + 1;
    else if (list[mid].at > t) hi = mid - 1;
    else return mid;
  }
  return -1;
};
