// Podcast shorts (18 Dec 2026): a stretch of the episode, 15 to 90 seconds, as a vertical video (1080 × 1920) for
// YouTube Shorts, Reels and TikTok, with the words burned in as they're said. Unlike the long video it's short
// enough to draw whole in Chrome; ffmpeg then adds that stretch of the audio. Plain JavaScript, shared by the page
// (the preview) and the server (the export).
import { fullProject } from "./podcastPlan.mjs";

export const SHORT = { width: 1080, height: 1920, min: 15, max: 90 };

const FILLERS = new Set(["um", "uh", "erm", "er", "hmm", "mm", "ah"]);
const bare = (t) => String(t).toLowerCase().replace(/[^a-z']/g, "");
const isNote = (t) => /^[[(].*[\])]$/.test(String(t).trim());

/**
 * The words from `from` to `to` seconds as captions: a few words at a time (at most `chars` letters, `most` words,
 * stretched a little so a sentence's last word or two aren't left on their own), breaking where a sentence ends,
 * after a comma once there are `comma` words, or at a pause. Times are from the
 * short's start. Fillers and sound notes ("[MUSIC]") are left out.
 */
export const captionChunks = (words, from, to, { chars = 30, most = 6, pause = 0.5, comma = 3 } = {}) => {
  const said = words.filter((w) => w.at >= from - 0.05 && w.at < to && !isNote(w.text) && !FILLERS.has(bare(w.text)));
  const chunks = [];
  let cur = null;
  let len = 0;
  for (let i = 0; i < said.length; i++) {
    const w = said[i];
    const prev = said[i - 1];
    const text = w.text.trim();
    const ends = (k) => /[.!?…]["”’)]*$/.test(said[k].text) || /[,;:]$/.test(said[k].text) || !said[k + 1] || said[k + 1].at - (said[k].end ?? said[k].at) >= pause;
    // The last word or two before a stop stay with the words before them, if they nearly fit (no "bakery." alone).
    const tail = () => {
      let n = 0;
      let extra = 0;
      for (let k = i; k < said.length && n < 3; k++) {
        n++;
        extra += 1 + said[k].text.trim().length;
        if (ends(k)) return n <= 2 && len + extra <= chars + 10 && cur.words.length + n <= most + 2;
      }
      return false;
    };
    const breakHere =
      !cur ||
      /[.!?…]["”’)]*$/.test(prev.text) ||
      (/[,;:]$/.test(prev.text) && cur.words.length >= comma) ||
      w.at - (prev.end ?? prev.at) >= pause ||
      ((len + 1 + text.length > chars || cur.words.length >= most) && !tail());
    if (breakHere) {
      cur = { at: Math.max(0, w.at - from), end: 0, words: [] };
      chunks.push(cur);
      len = 0;
    }
    cur.words.push({ at: Math.max(0, w.at - from), end: Math.min(to, w.end ?? w.at + 0.3) - from, text });
    len += (len ? 1 : 0) + text.length;
  }
  // Each stays until the next comes in, or briefly after its last word (and not past the end).
  chunks.forEach((c, k) => {
    const last = c.words[c.words.length - 1].end;
    const next = chunks[k + 1]?.at ?? Infinity;
    c.end = Math.min(next, last + 0.6, to - from);
  });
  return chunks;
};

/** A short's start and end tidied: in the episode, at least SHORT.min and at most SHORT.max seconds. */
export const shortBounds = (from, to, duration = Infinity) => {
  let a = Math.max(0, Number(from) || 0);
  let b = Math.min(duration, Number(to) || 0);
  if (b - a > SHORT.max) b = a + SHORT.max;
  if (b - a < SHORT.min) b = Math.min(duration, a + SHORT.min);
  if (b - a < SHORT.min) a = Math.max(0, b - SHORT.min);
  return { from: Math.round(a * 100) / 100, to: Math.round(b * 100) / 100 };
};

/** Why a short can't be made yet, or "". */
export const shortProblem = (short) => {
  if (!short) return "That short isn't in the project any more.";
  if (!(short.to - short.from >= SHORT.min - 0.01)) return `A short must be at least ${SHORT.min} seconds long.`;
  if (short.to - short.from > SHORT.max + 0.01) return `A short can be at most ${SHORT.max} seconds long.`;
  return "";
};

/**
 * What the podcastShort part is drawn from: the project's look, the short's title, its captions and its stretch of
 * the meter's levels (`levels`: the whole episode's, a level a frame; null for no meter).
 */
export const shortProps = (project, short, words, levels) => {
  const p = fullProject(project);
  const fps = Number(p.fps) || 30;
  const seconds = short.to - short.from;
  const a = Math.round(short.from * fps);
  return {
    colour: p.colour,
    backgroundStyle: p.backgroundStyle,
    motion: p.motion,
    textScale: p.textScale,
    fps,
    durationInSeconds: Math.round(seconds * fps) / fps,
    artwork: p.artwork,
    episode: (p.intro.title || p.name || "").trim(),
    title: String(short.title ?? "").trim(),
    url: String(p.end.url ?? "").trim(),
    chunks: captionChunks(words, short.from, short.to),
    levels: levels && p.meter !== "off" ? levels.slice(a, a + Math.round(seconds * fps) + 1) : null,
  };
};
