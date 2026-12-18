// Podcast videos (18 Dec 2026; plan in the shared notes): an episode's audio and transcript, with pull quotes, a guest
// card and chapter cards picked from it, made into one long branded video without drawing every frame in Chrome.
// Chrome draws the parts: a short background that loops, the intro, each card as a short clip with alpha, the end
// card. ffmpeg loops the background, lays each part over it where it's said, and adds the audio. Plain JavaScript,
// so the page (preview, timeline) and the server (export) work from the same plan.

/** A new project: what the Podcast workspace starts from. Every field may be missing in a saved one. */
export const PODCAST_DEFAULTS = {
  version: 1,
  name: "",
  fps: 30,
  audio: null, // { path, name, duration }
  srtName: "",
  cues: [],
  artwork: "", // the episode's or show's square picture, an upload's address
  colour: "midnight",
  backgroundStyle: "gradient",
  motion: "glow", // what moves on the background: glow, shapes, lines, waves, dots or none (podcastMotion.tsx)
  textScale: 1.15, // bigger than the graphics' own: the video plays on silent screens too
  intro: { seconds: 6, title: "" },
  end: { seconds: 15, headline: "", url: "", qr: true },
  meter: "bars", // the audio meter, or "off"
  captions: false, // what's said along the bottom (podcastCaptions.mjs), with the meter or instead of it
  offset: 0, // seconds of video before the audio starts
  shorts: [],
  reel: { hold: 9, skip: [] }, // the quote reel (podcastReel.mjs): the least time a quote shows, and quotes left out
  exportFolder: "", // where this episode's videos go, once chosen (the folder last used until then)
  items: [], // { id, kind: "quote" | "guest" | "chapter", at (seconds into the audio), seconds?, text, attribution, role, name, title }
};

/** What can move on the background, for the workspace's menu (drawn by podcastMotion.tsx). */
export const PODCAST_MOTIONS = [
  { id: "glow", label: "Soft light" },
  { id: "shapes", label: "Floating shapes" },
  { id: "lines", label: "Drawing lines" },
  { id: "waves", label: "Waves" },
  { id: "dots", label: "Dot ripple" },
  { id: "none", label: "Still" },
];

export const LOOP_SECONDS = 20; // the background's loop; its motions all repeat in this time
export const GAP_SECONDS = 0.5; // the least time between one card going and the next coming
const MOVED = 0.5; // a card moved by more than this is mentioned

/** A project with every field there: saved ones from older versions, or with fields missing. */
export const fullProject = (p = {}) => ({
  ...PODCAST_DEFAULTS,
  ...p,
  intro: { ...PODCAST_DEFAULTS.intro, ...(p.intro ?? {}) },
  end: { ...PODCAST_DEFAULTS.end, ...(p.end ?? {}) },
  reel: { ...PODCAST_DEFAULTS.reel, ...(p.reel ?? {}), skip: Array.isArray(p.reel?.skip) ? p.reel.skip : [] },
  items: Array.isArray(p.items) ? p.items : [],
  cues: Array.isArray(p.cues) ? p.cues : [],
  shorts: Array.isArray(p.shorts) ? p.shorts : [], // vertical clips (podcastShort.mjs): { id, from, to, title }
});

const wordCount = (s) => String(s ?? "").split(/\s+/).filter(Boolean).length;

/** How long a quote stays: time to read it slowly (a silent screen across a room), in and out, from 6 to 16 s. */
export const quoteSeconds = (text) => Math.min(16, Math.max(6, Math.round((2.5 + wordCount(text) * 0.42) * 2) / 2));

/** How long a card stays if it hasn't its own length. */
export const itemSeconds = (item) =>
  Number.isFinite(item?.seconds) && item.seconds > 0 ? item.seconds : item?.kind === "quote" ? quoteSeconds(item.text) : item?.kind === "chapter" ? 5 : 6;

/** "m:ss", or "h:mm:ss" past an hour: as YouTube writes chapter times. */
export const clock = (s) => {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor(t / 60) % 60;
  const ss = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

/** Whether a card has what it needs to be shown. */
export const itemReady = (item) =>
  item?.kind === "quote" ? !!String(item.text ?? "").trim() : item?.kind === "guest" ? !!String(item.name ?? "").trim() : item?.kind === "chapter" ? !!String(item.title ?? "").trim() : false;

const itemLabel = (item) =>
  item.kind === "quote" ? `The quote "${String(item.text).slice(0, 40)}${String(item.text).length > 40 ? "…" : ""}"` : item.kind === "guest" ? `${item.name}'s card` : `The chapter "${item.title}"`;

// What each part is drawn as. The cards are the app's own graphics, so they look as the brand's other graphics do.
const look = (p) => ({ colour: p.colour, backgroundStyle: p.backgroundStyle, fps: p.fps, assetBase: "" });

const cardProps = (p, item, seconds) => {
  const base = { ...look(p), durationInSeconds: seconds, animation: "inOut" };
  if (item.kind === "quote")
    return {
      type: "quote",
      props: { ...base, quote: item.text, attribution: item.attribution ?? "", role: item.role ?? "", layout: "full", backdrop: "footage", textEdge: "none", reveal: "whole", textScale: p.textScale },
    };
  if (item.kind === "guest")
    return { type: "lowerThird", props: { ...base, name: item.name, line1: item.role ?? "", line2: "", style: "bar", side: "left", textScale: Math.max(1, p.textScale) } };
  return {
    type: "framed",
    props: { ...base, text: item.title, kind: "section", eyebrow: item.eyebrow ?? "", backdrop: "footage", place: "center", textEdge: "none", textScale: p.textScale },
  };
};

/**
 * The parts of the video, in frames, and what's wrong. `duration`: the audio's length in seconds.
 *
 * The intro plays over the start (from 0); the cards go one at a time between the intro and the end card, each from
 * where it's said (moved later if the one before is still showing, or the intro is); the end card follows the audio.
 * The corner picture (the intro's last look) stays from the intro's end.
 */
export const planPodcast = (project, { duration }) => {
  const p = fullProject(project);
  const fps = Number(p.fps) || 30;
  const f = (s) => Math.round(s * fps);
  const warnings = [];
  const introFrames = Math.max(1, f(p.intro.seconds));
  const audioStart = f(p.offset);
  const endStart = audioStart + f(duration);
  const endFrames = Math.max(1, f(p.end.seconds));
  const total = endStart + endFrames;
  const visual = { ...look(p), textScale: p.textScale, motion: p.motion };

  const parts = [
    { key: "background", role: "background", type: "podcastBackground", props: { ...visual, durationInSeconds: LOOP_SECONDS }, start: 0, frames: f(LOOP_SECONDS), overlay: false },
    {
      key: "intro",
      role: "intro",
      type: "podcastIntro",
      props: { ...visual, durationInSeconds: introFrames / fps, artwork: p.artwork, title: p.intro.title || p.name },
      start: 0,
      frames: introFrames,
      overlay: true,
    },
    // One frame: the corner picture as the intro leaves it, held to the end.
    {
      key: "corner",
      role: "corner",
      type: "podcastIntro",
      props: { ...visual, durationInSeconds: 1 / fps, artwork: p.artwork, title: "", cornerOnly: true },
      start: introFrames,
      frames: 1,
      overlay: true,
    },
  ];

  let free = introFrames;
  const items = p.items.filter(itemReady).sort((a, b) => a.at - b.at);
  for (const item of items) {
    const want = audioStart + f(item.at);
    const start = Math.max(want, free);
    let frames = f(itemSeconds(item));
    if (start >= endStart) {
      warnings.push(`${itemLabel(item)} is left out: there's no room for it before the end card.`);
      continue;
    }
    if (start + frames > endStart) {
      if (endStart - start < f(3)) {
        warnings.push(`${itemLabel(item)} is left out: there's no room for it before the end card.`);
        continue;
      }
      frames = endStart - start;
      warnings.push(`${itemLabel(item)} is shorter, to end before the end card.`);
    }
    if (start - want > f(MOVED)) warnings.push(`${itemLabel(item)} comes ${Math.round((start - want) / fps)} s after it's said: ${start === introFrames ? "the intro" : "the card before"} is still showing.`);
    const { type, props } = cardProps(p, item, frames / fps);
    parts.push({ key: `item-${item.id}`, role: item.kind, item: item.id, type, props, start, frames, overlay: true });
    free = start + frames + f(GAP_SECONDS);
  }

  parts.push({
    key: "end",
    role: "end",
    type: "podcastEnd",
    props: { ...visual, durationInSeconds: endFrames / fps, artwork: p.artwork, headline: p.end.headline, url: p.end.url, qr: p.end.qr !== false && !!String(p.end.url ?? "").trim() },
    start: endStart,
    frames: endFrames,
    overlay: false,
  });
  return { fps, total, introFrames, audioStart, endStart, parts, warnings };
};

/**
 * The chapters for the video's YouTube description, and what YouTube will refuse. Each is where its topic starts in
 * the episode (where it's said, in the video's time), whether or not its card had room to show. YouTube wants the
 * first at 0:00, three or more, each at least 10 seconds: so one at 0:00 is added (the episode's name, or
 * "Introduction") if the first starts later.
 */
export const youtubeChapters = (project, plan) => {
  const p = fullProject(project);
  const fps = plan.fps;
  const end = plan.total / fps;
  const list = p.items
    .filter((i) => i.kind === "chapter" && itemReady(i))
    .map((i) => ({ at: Math.round(plan.audioStart + i.at * fps) / fps, title: String(i.title).trim() }))
    .filter((c) => c.at < end)
    .sort((a, b) => a.at - b.at);
  if (!list.length) return { text: "", problems: [] };
  if (list[0].at >= 1) list.unshift({ at: 0, title: p.intro.title || p.name || "Introduction" });
  else list[0].at = 0;
  const problems = [];
  if (list.length < 3) problems.push("YouTube shows chapters only when there are three or more.");
  const ends = [...list.slice(1).map((c) => c.at), end];
  list.forEach((c, k) => {
    if (ends[k] - c.at < 10) problems.push(`"${c.title}" is under 10 seconds long, so YouTube won't show the chapters.`);
  });
  return { text: list.map((c) => `${clock(c.at)} ${c.title}`).join("\n") + "\n", problems };
};

/**
 * ffmpeg's arguments to put the video together. `files`: the part files by key (background, intro, corner, end and
 * each card), `audio`, `meter` ({ x, y, width, height } of the meter's raw RGBA frames on stdin) or null, and
 * `captions` ({ x, y, width, height, fps } of the captions' raw RGBA frames on pipe 3) or null.
 * `rate`: the frame rate as ffmpeg writes it ("30", "30000/1001"). `encoder`: the H.264 encoder's arguments.
 */
export const buildAssembleArgs = ({ plan, files, audio, meter = null, captions = null, rate, encoder, out }) => {
  const args = ["-y", "-hide_banner", "-loglevel", "error", "-progress", "pipe:2", "-nostats"];
  const inputs = [];
  const add = (opts, file) => {
    args.push(...opts, "-i", file);
    return inputs.push(file) - 1;
  };
  const bg = add(["-stream_loop", "-1"], files.background);
  const au = add([], audio);
  const mt = meter ? add(["-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${meter.width}x${meter.height}`, "-framerate", rate], "-") : -1;
  // The captions' strip: raw RGBA frames on the fourth pipe, a few a second (they change no faster).
  const cp = captions ? add(["-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${captions.width}x${captions.height}`, "-framerate", String(captions.fps)], "pipe:3") : -1;

  const at = (frame) => `${frame}/(${rate})`;
  const chain = [`[${bg}:v]setpts=PTS-STARTPTS,format=yuv444p10le[v0]`];
  let v = 0;
  const lay = (input, frame, how = "", pos = "") => {
    chain.push(`[${input}:v]setpts=PTS-STARTPTS+${at(frame)}/TB[p${v}]`);
    chain.push(`[v${v}][p${v}]overlay=${pos}${pos ? ":" : ""}format=yuv444p10${how}[v${v + 1}]`);
    v++;
  };
  if (meter) lay(mt, 0, ":eof_action=pass", `x=${meter.x}:y=${meter.y}`);
  if (captions) lay(cp, 0, ":eof_action=pass", `x=${captions.x}:y=${captions.y}`);
  // Cards over the meter, the corner picture and intro over those, the end card over everything.
  const order = ["quote", "guest", "chapter", "corner", "intro", "end"];
  const parts = plan.parts.filter((x) => x.role !== "background" && files[x.key]).sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || a.start - b.start);
  for (const part of parts) {
    const input = add([], files[part.key]);
    // The corner picture and the end card stay on their last frame; the rest go when they end.
    lay(input, part.start, part.role === "corner" || part.role === "end" ? ":eof_action=repeat" : ":eof_action=pass");
  }
  chain.push(`[v${v}]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[vout]`);
  const delay = Math.round((plan.audioStart / evalRate(rate)) * 1000);
  chain.push(`[${au}:a]aresample=48000,${delay > 0 ? `adelay=${delay}:all=1,` : ""}apad[aout]`);
  args.push(
    "-filter_complex",
    chain.join(";"),
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-r",
    rate,
    "-t",
    (plan.total / evalRate(rate)).toFixed(3),
    ...encoder,
    "-pix_fmt",
    "yuv420p",
    "-color_range",
    "tv",
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart+write_colr",
    out,
  );
  return { args, inputs };
};

const evalRate = (rate) => {
  const [a, b] = String(rate).split("/").map(Number);
  return b ? a / b : a;
};
