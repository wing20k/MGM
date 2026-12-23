// Podcast videos (18 Dec 2026): making the long video from a project, on the server. Chrome draws only the parts
// (the background loop, the intro, the corner picture, each card, the end card), each once and kept, so changing
// one quote redraws only that quote. ffmpeg then loops the background, lays the parts over it where they start,
// adds the audio meter (painted here from the audio's levels) and the episode's audio, and writes an H.264 MP4.
// Captions, if wanted, are drawn once each into a strip and fed in as they come and go. Beside it go the captions
// (.srt) for YouTube, the chapters for its description, and a thumbnail.
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { detectH264Encoder, ffmpegRate, findFfmpeg, findFfprobe, openRenderBrowser, renderStillFrame, renderVideo } from "./renderer.mjs";
import { exportBase, saveVersion } from "./versions.mjs";
import { decodePng } from "./png.mjs";
import { buildAssembleArgs, clock, fullProject, planPodcast, youtubeChapters } from "../src/mgm/podcastPlan.mjs";
import { levelsFromSamples, METER, meterBars, meterPlace, paintMeter, rgbaOf } from "../src/mgm/meter.mjs";
import { cuesToWords, writeSrt } from "../src/mgm/srt.mjs";
import { SHORT, shortProblem, shortProps } from "../src/mgm/podcastShort.mjs";
import { CAPTIONS, captionAt, captionPlace, podcastCaptions } from "../src/mgm/podcastCaptions.mjs";
import { reelProps } from "../src/mgm/podcastReel.mjs";

export const PODCAST_LABEL = "Podcast";
const CACHE_VERSION = 1; // bump when the parts draw differently, so kept parts are drawn again
const LEVEL_RATE = 8000; // samples a second read for the meter's levels

const cancelled = () => Object.assign(new Error("Export cancelled"), { name: "AbortError" });

const canCache = new Map();
/** Whether this ffmpeg can put a podcast video together (an older bundled one can't), and if not, why. */
export const ffmpegCanAssemble = (bin = findFfmpeg()) => {
  if (canCache.has(bin)) return canCache.get(bin);
  let r;
  try {
    const list = (what) => execFileSync(bin, ["-hide_banner", what], { encoding: "utf8", timeout: 5000 });
    const filters = list("-filters");
    const enc = list("-encoders");
    const dec = list("-decoders");
    const mux = list("-muxers");
    const missing = [
      ...["overlay", "apad", "adelay", "aresample", "setpts"].filter((f) => !new RegExp(`\\s${f}\\s`).test(filters)),
      ...(/\saac\s/.test(enc) ? [] : ["aac encoder"]),
      ...(/\smp3float\s|\smp3\s/.test(dec) ? [] : ["mp3 decoder"]),
      ...(/\srawvideo\s/.test(dec) ? [] : ["rawvideo decoder"]),
      ...(/\sf32le\s/.test(mux) ? [] : ["f32le muxer"]),
    ];
    r = missing.length ? { ok: false, reason: `This copy of ffmpeg can't make podcast videos (it has no ${missing.join(", ")}). Update the app.` } : { ok: true };
  } catch (e) {
    r = { ok: false, reason: `ffmpeg didn't run: ${e.message}` };
  }
  canCache.set(bin, r);
  return r;
};

/** The audio file's length in seconds. */
export const audioSeconds = async (file) => {
  const out = await runCapture(findFfprobe(), ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]);
  const s = Number(String(out.stdout).trim());
  if (!Number.isFinite(s) || s <= 0) throw new Error(`Couldn't read the length of ${path.basename(file)}: is it an audio file (mp3, wav, m4a, aiff or flac)?`);
  return s;
};

const runCapture = (bin, args, { signal } = {}) =>
  new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    const out = [];
    let err = "";
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => (err += String(d)));
    const abort = () => p.kill("SIGKILL");
    signal?.addEventListener("abort", abort, { once: true });
    p.once("error", reject);
    p.once("close", (code) => {
      signal?.removeEventListener("abort", abort);
      if (signal?.aborted) return reject(cancelled());
      if (code === 0) resolve({ stdout: Buffer.concat(out), stderr: err });
      else reject(new Error(`${path.basename(bin)} exited ${code}: ${err.trim().slice(0, 400)}`));
    });
  });

/** One level a frame for the meter, from the audio (mono, 8 kHz is plenty for loudness). */
export const audioLevels = async (file, fps, { signal, from = levelsFromSamples } = {}) => {
  const { stdout } = await runCapture(findFfmpeg(), ["-hide_banner", "-loglevel", "error", "-i", file, "-vn", "-ac", "1", "-ar", String(LEVEL_RATE), "-f", "f32le", "-c:a", "pcm_f32le", "-"], { signal });
  const samples = new Float32Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.byteLength / 4));
  return from(samples, LEVEL_RATE, fps);
};

/** A kept part's file name: from everything that changes how it looks, the app's version included (a new version may
 * draw a quote differently). */
export const partKey = (part, brand, scale, appVersion = "") =>
  crypto.createHash("sha1").update(JSON.stringify({ v: CACHE_VERSION, app: appVersion, type: part.type, props: part.props, brand, scale })).digest("hex").slice(0, 20);

/** Kept parts not used for two weeks are cleared away. */
const pruneCache = async (dir) => {
  const old = Date.now() - 14 * 24 * 3600 * 1000;
  for (const f of await fsp.readdir(dir).catch(() => [])) {
    const p = path.join(dir, f);
    const st = await fsp.stat(p).catch(() => null);
    if (st && st.atimeMs < old && st.mtimeMs < old) await fsp.rm(p, { force: true, recursive: true }); // a captions folder too
  }
};

/** A sidecar file beside the video, never over one already there. */
const writeBeside = async (file, data) => {
  try {
    await fsp.writeFile(file, data, { flag: "wx" });
    return file;
  } catch (e) {
    if (e.code === "EEXIST") return null;
    throw e;
  }
};

/**
 * Makes the video. `project`: the saved project. `renderUrl`, `assetBase` and `brand`: as for any export. `ink`:
 * the meter's colour (the graphic colour's ink, worked out on the page as the templates do). Calls `onProgress(share,
 * step)` as it goes. Returns the saved files and anything to mention.
 */
export const buildPodcast = async ({ project: input, renderUrl, assetBase, brand, ink = "#FFFFFF", folder, name, cacheDir, appVersion = "", signal = null, onProgress = () => {} }) => {
  const check = () => {
    if (signal?.aborted) throw cancelled();
  };
  const project = fullProject(input);
  if (!project.audio?.path) throw new Error("Choose the episode's audio first.");
  if (!fs.existsSync(project.audio.path)) throw new Error(`The episode's audio isn't there any more: ${project.audio.path}`);
  const can = ffmpegCanAssemble();
  if (!can.ok) throw new Error(can.reason);
  await fsp.mkdir(cacheDir, { recursive: true });
  void pruneCache(cacheDir);

  const duration = await audioSeconds(project.audio.path);
  const plan = planPodcast(project, { duration });
  const fps = plan.fps;
  const scale = 1;
  const parts = plan.parts;
  const captions = project.captions && project.cues.length ? podcastCaptions(plan, cuesToWords(project.cues)) : [];
  // Progress: the parts by frames drawn, then putting it together (which goes much faster a frame).
  const drawFrames = parts.reduce((n, p) => n + p.frames, 0) + captions.length;
  const weightDraw = drawFrames / (drawFrames + plan.total / 25);
  let drawn = 0;
  const say = (share, step) => onProgress(Math.min(0.99, share), step);

  check();
  say(0, "Reading the audio's levels");
  const levels = project.meter === "off" ? null : await audioLevels(project.audio.path, fps, { signal });

  const files = {};
  const browser = await openRenderBrowser();
  try {
    let n = 0;
    const cards = parts.filter((p) => p.item).length;
    for (const part of parts) {
      check();
      const file = path.join(cacheDir, `${partKey(part, brand, scale, appVersion)}.mov`);
      files[part.key] = file;
      const label =
        part.item ? `Drawing card ${++n} of ${cards}` : { background: "Drawing the background", intro: "Drawing the intro", corner: "Drawing the corner picture", end: "Drawing the end card" }[part.role];
      if (fs.existsSync(file)) {
        drawn += part.frames;
        say(weightDraw * (drawn / drawFrames), label);
        continue;
      }
      const tmp = `${file}.${process.pid}.partial.mov`;
      const before = drawn;
      await renderVideo({
        renderUrl,
        type: part.type,
        props: { ...part.props, assetBase, __brand: brand },
        output: tmp,
        scale,
        overlay: part.overlay,
        format: "prores",
        signal,
        browser,
        onProgress: (p) => say(weightDraw * ((before + p * part.frames) / drawFrames), label),
      });
      await fsp.rename(tmp, file);
      drawn += part.frames;
    }

    // The captions: one a frame, in a clear strip.
    if (captions.length) {
      check();
      const props = { colour: project.colour, textScale: project.textScale, lines: captions.map((c) => c.text), fps: 30, durationInSeconds: captions.length / 30 };
      // A folder of PNGs, caption k as k.png: read back here at assembly (this ffmpeg can't write raw frames).
      const file = path.join(cacheDir, `${partKey({ type: "podcastCaptions", props }, brand, scale, appVersion)}-captions`);
      files.captions = file;
      const before = drawn;
      if (!fs.existsSync(file)) {
        const tmp = `${file}.${process.pid}.partial`;
        await renderVideo({
          renderUrl,
          type: "podcastCaptions",
          props: { ...props, assetBase, __brand: brand },
          fps: 30,
          durationInFrames: captions.length,
          output: tmp,
          scale,
          overlay: true,
          format: "frames",
          width: CAPTIONS.width,
          height: CAPTIONS.height,
          signal,
          browser,
          onProgress: (p) => say(weightDraw * ((before + p * captions.length) / drawFrames), "Drawing the captions"),
        });
        await fsp.rename(tmp, file);
      }
      drawn += captions.length;
    }

    // The thumbnail: the intro with its picture and title in, on the background.
    check();
    const thumbTmp = path.join(os.tmpdir(), `mgm-podcast-thumb-${process.pid}-${Date.now()}.png`);
    const intro = parts.find((p) => p.role === "intro");
    await renderStillFrame({
      renderUrl,
      type: "podcastIntro",
      props: { ...intro.props, backdrop: true, assetBase, __brand: brand },
      frame: Math.min(intro.frames - 1, Math.round(2.5 * fps)),
      output: thumbTmp,
      browser,
    });
    files.thumbnail = thumbTmp;
  } finally {
    await browser.close();
  }

  // Putting it together.
  check();
  say(weightDraw, "Putting the video together");
  const tmpVideo = path.join(os.tmpdir(), `mgm-podcast-${process.pid}-${Date.now()}.mp4`);
  const ffmpegBin = findFfmpeg();
  const h264 = detectH264Encoder(ffmpegBin);
  const encoder = h264 === "h264_videotoolbox" ? ["-c:v", h264, "-profile:v", "high", "-b:v", "12M", "-allow_sw", "1"] : ["-c:v", h264, "-crf", "18", "-preset", "medium"];
  const place = meterPlace();
  const meter = levels ? { ...place, width: METER.width * scale, height: METER.height * scale } : null;
  const strip = files.captions ? { ...captionPlace(!!levels), fps: CAPTIONS.fps } : null;
  const { args } = buildAssembleArgs({ plan, files, audio: project.audio.path, meter, captions: strip, rate: ffmpegRate(fps), encoder, out: tmpVideo });
  try {
    await assemble(ffmpegBin, args, { plan, levels, ink, scale, signal, captions: strip && { list: captions, file: files.captions, ...strip }, onProgress: (p) => say(weightDraw + (1 - weightDraw) * p, "Putting the video together") });

    const base = exportBase(PODCAST_LABEL, name || project.name || "episode");
    const video = await saveVersion(tmpVideo, folder, base, ".mp4");
    const stem = video.replace(/\.mp4$/i, "");
    const notes = [...plan.warnings];
    const saved = { video };
    if (project.cues.length) saved.captions = await writeBeside(`${stem}.srt`, writeSrt(project.cues, project.offset));
    const chapters = youtubeChapters(project, plan);
    if (chapters.text) saved.chapters = await writeBeside(`${stem}_chapters.txt`, chapters.text);
    notes.push(...chapters.problems);
    saved.thumbnail = await writeBeside(`${stem}_thumbnail.png`, await fsp.readFile(files.thumbnail));
    for (const [what, file] of Object.entries(saved)) if (file === null) notes.push(`The ${what} file wasn't saved: one with its name is already in the folder.`);
    onProgress(1, "Done");
    return { ...saved, duration: plan.total / fps, notes };
  } finally {
    await fsp.rm(tmpVideo, { force: true });
    if (files.thumbnail) await fsp.rm(files.thumbnail, { force: true });
  }
};

/** Runs the assembly, feeding it the meter's frames and the captions', and reporting how far through the video it is. */
const assemble = (bin, args, { plan, levels, ink, scale, signal, captions = null, onProgress }) =>
  new Promise((resolve, reject) => {
    const ff = spawn(bin, args, { stdio: [levels ? "pipe" : "ignore", "ignore", "pipe", ...(captions ? ["pipe"] : [])] });
    if (captions) feedCaptions(ff.stdio[3], captions, plan, signal).catch((e) => {
      if (!signal?.aborted) ff.kill("SIGKILL");
      reject(e);
    });
    let err = "";
    let failed = false;
    ff.stderr.on("data", (d) => {
      const s = String(d);
      const m = s.match(/out_time_us=(\d+)/g);
      if (m) onProgress(Math.min(1, Number(m.at(-1).split("=")[1]) / 1e6 / (plan.total / plan.fps)));
      else err = (err + s).slice(-4000);
    });
    const abort = () => ff.kill("SIGKILL");
    signal?.addEventListener("abort", abort, { once: true });
    ff.once("error", (e) => {
      failed = true;
      reject(new Error(`ffmpeg failed to start (${e.message}).`));
    });
    ff.once("close", (code) => {
      signal?.removeEventListener("abort", abort);
      if (failed) return;
      if (signal?.aborted) return reject(cancelled());
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${err.trim().slice(-600)}`));
    });
    if (!levels) return;
    // The meter's frames, one a video frame, written as fast as ffmpeg takes them.
    ff.stdin.on("error", () => {});
    const rgba = rgbaOf(ink, 0.55);
    const buf = Buffer.alloc(Math.round(METER.width * scale) * Math.round(METER.height * scale) * 4);
    let frame = 0;
    const pump = () => {
      while (frame < plan.total) {
        if (signal?.aborted) return;
        const audioFrame = frame - plan.audioStart;
        const bars = audioFrame < 0 ? meterBars([], 0) : meterBars(levels, audioFrame);
        const ok = ff.stdin.write(Buffer.from(paintMeter(bars, rgba, scale, METER, buf)));
        frame++;
        if (!ok) return ff.stdin.once("drain", pump);
      }
      ff.stdin.end();
    };
    pump();
  });

/**
 * The captions' frames for ffmpeg, `fps` a second for the whole video: each caption's picture (`dir`/k.png, drawn by
 * Chrome) while it shows, and clear between.
 */
const feedCaptions = async (out, { list, file: dir, width, height, fps }, plan, signal) => {
  const size = width * height * 4;
  out.on("error", () => {});
  const clear = Buffer.alloc(size);
  let have = -1;
  let picture = clear;
  const frames = Math.ceil((plan.total / plan.fps) * fps);
  for (let j = 0; j < frames; j++) {
    if (signal?.aborted || out.destroyed) return;
    const k = captionAt(list, (j + 0.5) / fps);
    if (k >= 0 && k !== have) {
      const png = decodePng(await fsp.readFile(path.join(dir, `${String(k).padStart(5, "0")}.png`)));
      if (png.width !== width || png.height !== height) throw new Error(`A caption's picture is ${png.width} × ${png.height}, not ${width} × ${height}.`);
      picture = Buffer.from(png.data.buffer, png.data.byteOffset, png.data.length);
      have = k;
    }
    if (!out.write(k >= 0 ? picture : clear)) await new Promise((r) => out.once("drain", r));
  }
  out.end();
};

/**
 * Makes the quote reel (podcastReel.mjs): the quotes alone, large, then the end card, looping, with no sound. A
 * minute or two, so Chrome draws it whole. Saved as PodcastReel_<episode>_vNN.mp4.
 */
export const buildReel = async ({ project: input, renderUrl, assetBase, brand, folder, name, signal = null, onProgress = () => {} }) => {
  const project = fullProject(input);
  const props = reelProps(project);
  if (!props.quotes.length) throw new Error("The reel has no quotes: add quotes to the cards, or tick them in the reel.");
  const tmp = path.join(os.tmpdir(), `mgm-reel-${process.pid}-${Date.now()}.mp4`);
  try {
    await renderVideo({
      renderUrl,
      type: "podcastReel",
      props: { ...props, assetBase, __brand: brand },
      fps: props.fps,
      durationInFrames: props.durationInFrames,
      output: tmp,
      format: "mp4",
      signal,
      onProgress: (p) => onProgress(Math.min(0.99, p), "Drawing the reel"),
    });
    const video = await saveVersion(tmp, folder, exportBase(`${PODCAST_LABEL}Reel`, name || project.name || "episode"), ".mp4");
    onProgress(1, "Done");
    return { video, duration: props.durationInSeconds, notes: [] };
  } finally {
    await fsp.rm(tmp, { force: true });
  }
};

/**
 * Makes a short (podcastShort.mjs): a stretch of the episode as a vertical video with its words burned in. At most
 * 90 seconds, so Chrome draws it whole (meter and all, from `levels`: the episode's, a level a frame), then ffmpeg
 * adds that stretch of the audio, faded in and out a little. Saved as PodcastShort_<title>_vNN.mp4.
 */
export const buildShort = async ({ project: input, shortId, levels = null, renderUrl, assetBase, brand, folder, name, signal = null, onProgress = () => {} }) => {
  const project = fullProject(input);
  const short = project.shorts.find((s) => s.id === shortId);
  const problem = shortProblem(short);
  if (problem) throw new Error(problem);
  if (!project.audio?.path) throw new Error("Choose the episode's audio first.");
  if (!fs.existsSync(project.audio.path)) throw new Error(`The episode's audio isn't there any more: ${project.audio.path}`);
  const can = ffmpegCanAssemble();
  if (!can.ok) throw new Error(can.reason);
  const props = shortProps(project, short, cuesToWords(project.cues), levels);
  const seconds = props.durationInSeconds;
  const stamp = `${process.pid}-${Date.now()}`;
  const silent = path.join(os.tmpdir(), `mgm-short-${stamp}-silent.mp4`);
  const withAudio = path.join(os.tmpdir(), `mgm-short-${stamp}.mp4`);
  try {
    await renderVideo({
      renderUrl,
      type: "podcastShort",
      props: { ...props, assetBase, __brand: brand },
      output: silent,
      format: "mp4",
      width: SHORT.width,
      height: SHORT.height,
      signal,
      onProgress: (p) => onProgress(Math.min(0.95, p * 0.95), "Drawing the short"),
    });
    onProgress(0.95, "Adding the audio");
    const fade = Math.min(0.4, seconds / 4);
    await runCapture(findFfmpeg(), [
      "-y", "-hide_banner", "-loglevel", "error",
      "-i", silent,
      "-ss", String(short.from), "-t", String(seconds), "-i", project.audio.path,
      "-map", "0:v:0", "-map", "1:a:0",
      "-c:v", "copy",
      "-af", `aresample=48000,afade=t=in:d=0.15,afade=t=out:st=${Math.max(0, seconds - fade).toFixed(3)}:d=${fade.toFixed(3)}`,
      "-c:a", "aac", "-b:a", "192k",
      "-t", String(seconds),
      "-movflags", "+faststart",
      withAudio,
    ], { signal });
    // Named by its title (the file name keeps 40 letters of it), or the episode and where it starts.
    const label = short.title?.trim() || `${name || project.name || "episode"} ${clock(short.from)}`;
    const video = await saveVersion(withAudio, folder, exportBase(`${PODCAST_LABEL}Short`, label), ".mp4");
    onProgress(1, "Done");
    return { video, duration: seconds, notes: props.chunks.length ? [] : ["Nothing is said in this stretch of the transcript, so the short has no words on it."] };
  } finally {
    await fsp.rm(silent, { force: true });
    await fsp.rm(withAudio, { force: true });
  }
};
