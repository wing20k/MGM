// The quote reel (18 Dec 2026): for screens with no sound, the episode's quotes alone, large and held long, one
// after another, then the end card, looping without a seam (each quote fades in from the background and the end
// card fades back to it, and the background's motion goes round a whole number of times). A minute or two long,
// so Chrome draws it whole. Plain JavaScript, shared by the page (the preview) and the server (the export).
import { fullProject, itemReady, LOOP_SECONDS, quoteSeconds } from "./podcastPlan.mjs";

export const REEL = { hold: 9, min: 5, max: 20, end: 8, bigger: 1.25 };

/** The quotes in the reel: every quote with words, in the order they're said, less those left out of it. */
export const reelQuotes = (project) => {
  const p = fullProject(project);
  const skip = new Set(p.reel.skip ?? []);
  return p.items.filter((i) => i.kind === "quote" && itemReady(i) && !skip.has(i.id)).sort((a, b) => a.at - b.at);
};

/** How long a quote shows in the reel: at least the reel's hold, longer if it takes longer to read. */
export const reelSeconds = (text, hold = REEL.hold) => Math.max(hold, quoteSeconds(text));

/** What the reel is drawn from: the look, each quote with when it starts, the end card, and how it loops. */
export const reelProps = (project) => {
  const p = fullProject(project);
  const fps = Number(p.fps) || 30;
  const hold = Math.min(REEL.max, Math.max(REEL.min, Number(p.reel.hold) || REEL.hold));
  let at = 0;
  const quotes = reelQuotes(p).map((q) => {
    const frames = Math.round(reelSeconds(q.text, hold) * fps);
    const one = { id: q.id, text: String(q.text).trim(), attribution: q.attribution ?? "", role: q.role ?? "", start: at, frames };
    at += frames;
    return one;
  });
  const endFrames = Math.round(REEL.end * fps);
  const total = at + endFrames;
  // The background goes round once about every LOOP_SECONDS, a whole number of times in the reel.
  const loops = Math.max(1, Math.round(total / (LOOP_SECONDS * fps)));
  return {
    colour: p.colour,
    backgroundStyle: p.backgroundStyle,
    motion: p.motion,
    textScale: Math.round(p.textScale * REEL.bigger * 100) / 100,
    fps,
    durationInSeconds: total / fps,
    durationInFrames: total,
    loopFrames: total / loops,
    artwork: p.artwork,
    quotes,
    endStart: at,
    headline: p.end.headline,
    url: p.end.url,
    qr: p.end.qr !== false && !!String(p.end.url ?? "").trim(),
  };
};
