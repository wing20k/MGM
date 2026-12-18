// npm run check:podcast (18 Dec 2026): a podcast video made from start to finish, as the app makes one. A made-up
// 20-second episode (a tone with gaps, written here as a WAV) and a short SRT, with two quotes, a guest card and three
// chapters, through the real renderer and ffmpeg. Checks the video (H.264 and AAC, the right length), the files
// beside it, that a second export is _v02 and leaves _v01 alone (and reuses the drawn parts), a vertical short of
// it, captions along the bottom, a quote reel that loops, and that every background motion loops without a seam. Needs Chrome and ffmpeg.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { findFfprobe, launchChrome, renderStillFrame } from "../lib/renderer.mjs";
import { audioLevels, buildPodcast, buildReel, buildShort, ffmpegCanAssemble } from "../lib/podcast.mjs";
import { parseSrt } from "../src/mgm/srt.mjs";
import { LOOP_SECONDS, PODCAST_MOTIONS as MOTIONS } from "../src/mgm/podcastPlan.mjs";
import { reelProps } from "../src/mgm/podcastReel.mjs";
import { decodePng } from "./png.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const GRAPHICS = path.dirname(here);
const work = await fsp.mkdtemp(path.join(os.tmpdir(), "mgm-podcast-check-"));
const ok = (s) => console.log(`  ✔ ${s}`);

/** A mono 16-bit WAV: a 220 Hz tone, off for the second half of every two seconds, so the meter has something to show. */
const makeWav = (file, seconds, rate = 16000) => {
  const n = seconds * rate;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const on = Math.floor(i / rate) % 2 === 0;
    data.writeInt16LE(on ? Math.round(12000 * Math.sin((2 * Math.PI * 220 * i) / rate)) : 0, i * 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
};

const SRT = [
  ["00:00:00,500", "00:00:02,000", "<b>[MUSIC]</b>"],
  ["00:00:02,500", "00:00:04,000", "<b>Welcome to the show.</b>"],
  ["00:00:04,200", "00:00:06,000", "<b>I'm Sam Lee, a careers adviser.</b>"],
  ["00:00:06,500", "00:00:09,000", "<b>Your first job doesn't have to be perfect.</b>"],
  ["00:00:10,000", "00:00:13,000", "<b>Ask for help early, and ask often.</b>"],
  ["00:00:14,000", "00:00:18,000", "<b>Thanks for listening.</b>"],
]
  .map(([a, b, t], i) => `${i + 1}\n${a} --> ${b}\n${t}\n`)
  .join("\n");

const can = ffmpegCanAssemble();
if (!can.ok) {
  console.error(can.reason);
  process.exit(1);
}

console.log("Building the render page…");
execFileSync("npx", ["vite", "build", "--logLevel", "error"], { cwd: GRAPHICS, stdio: "inherit" });
const app = express();
app.use(express.static(path.join(GRAPHICS, "dist")));
const server = await new Promise((resolve) => {
  const s = app.listen(0, "127.0.0.1", () => resolve(s));
});
const origin = `http://127.0.0.1:${server.address().port}`;
const renderUrl = `${origin}/render.html`;

try {
  const audio = path.join(work, "episode.wav");
  makeWav(audio, 20);
  const out = path.join(work, "out");
  await fsp.mkdir(out);
  const project = {
    name: "Check episode",
    audio: { path: audio, name: "episode.wav", duration: 20 },
    cues: parseSrt(SRT),
    intro: { seconds: 4, title: "Check episode" },
    end: { seconds: 4, headline: "Book an appointment", url: "https://example.org/book", qr: true },
    items: [
      { id: "g", kind: "guest", at: 4.2, name: "Sam Lee", role: "Careers adviser" },
      { id: "c1", kind: "chapter", at: 0, title: "Welcome" },
      { id: "q1", kind: "quote", at: 6.5, text: "Your first job doesn't have to be perfect.", attribution: "Sam Lee", seconds: 3.5 },
      { id: "c2", kind: "chapter", at: 10, title: "Asking for help", seconds: 3 },
      { id: "c3", kind: "chapter", at: 14, title: "Thanks", seconds: 3 },
    ],
    shorts: [{ id: "sh", from: 2, to: 18, title: "Ask for help early" }],
  };
  const make = () => buildPodcast({ project, renderUrl, assetBase: origin, brand: null, ink: "#FFFFFF", folder: out, name: "check episode", cacheDir: path.join(work, "cache") });

  console.log("Making the video…");
  const t0 = Date.now();
  const first = await make();
  const firstSeconds = (Date.now() - t0) / 1000;
  assert.equal(path.basename(first.video), "Podcast_check-episode_v01.mp4");
  const probe = JSON.parse(execFileSync(findFfprobe(), ["-v", "error", "-show_entries", "stream=codec_name,width,height:format=duration", "-of", "json", first.video], { encoding: "utf8" }));
  assert.deepEqual(probe.streams.map((s) => s.codec_name).sort(), ["aac", "h264"]);
  assert.equal(probe.streams.find((s) => s.codec_name === "h264").width, 1920);
  assert.ok(Math.abs(Number(probe.format.duration) - 24) < 0.15, `length ${probe.format.duration}, wanted 24`);
  ok(`H.264 and AAC, 24 s long (${firstSeconds.toFixed(0)} s to make)`);

  assert.ok(fs.existsSync(first.captions) && fs.readFileSync(first.captions, "utf8").startsWith("1\n00:00:00,500 --> 00:00:02,000\n[MUSIC]\n"));
  assert.equal(fs.readFileSync(first.chapters, "utf8"), "0:00 Welcome\n0:10 Asking for help\n0:14 Thanks\n");
  assert.ok(decodePng(fs.readFileSync(first.thumbnail)).width === 1920);
  ok("captions, chapters and thumbnail beside it");
  assert.ok(first.notes.some((n) => /Sam Lee's card/.test(n)), "the guest card waits for the intro");
  ok(`notes: ${first.notes.join(" / ")}`);

  const before = fs.statSync(first.video).mtimeMs;
  const t1 = Date.now();
  const second = await make();
  const secondSeconds = (Date.now() - t1) / 1000;
  assert.equal(path.basename(second.video), "Podcast_check-episode_v02.mp4");
  assert.equal(fs.statSync(first.video).mtimeMs, before);
  assert.ok(secondSeconds < firstSeconds, "the second export reuses the drawn parts");
  ok(`a second export is _v02 and leaves _v01 alone (${secondSeconds.toFixed(0)} s, reusing the drawn parts)`);

  // Reading frames back needs an ffmpeg that decodes H.264: the bundled one doesn't (the app never needs it to).
  const reader = ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"].find((f) => fs.existsSync(f));

  // Captions along the bottom: there while words are said, not while the quote (the same words) is showing.
  const t3 = Date.now();
  const captioned = await buildPodcast({ project: { ...project, captions: true }, renderUrl, assetBase: origin, brand: null, ink: "#FFFFFF", folder: out, name: "check episode", cacheDir: path.join(work, "cache") });
  assert.equal(path.basename(captioned.video), "Podcast_check-episode_v03.mp4");
  if (!reader) ok("captions: made (no ffmpeg here that reads H.264 back, to look at them)");
  else {
    const strip = (video, at) =>
      execFileSync(reader, ["-loglevel", "error", "-ss", String(at), "-i", video, "-frames:v", "1", "-vf", "crop=1600:240:160:734", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 24 });
    const bottom = (at) => {
      const a = strip(second.video, at);
      const b = strip(captioned.video, at);
      let d = 0;
      for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]);
      return d / (a.length / 4);
    };
    const saying = bottom(7.5);
    const quoting = bottom(17.5);
    assert.ok(saying > 2, `a caption at 7.5 s (${saying.toFixed(2)} levels a pixel)`);
    assert.ok(quoting < 0.5, `no caption while the quote shows (${quoting.toFixed(2)} levels a pixel)`);
    ok(`captions: on while words are said, off under the quote (${((Date.now() - t3) / 1000).toFixed(0)} s to make)`);
  }

  // The quote reel: the quotes alone, no sound, and its last frame leads back to its first.
  const t4 = Date.now();
  const reel = await buildReel({ project, renderUrl, assetBase: origin, brand: null, folder: out, name: "check episode" });
  assert.equal(path.basename(reel.video), "PodcastReel_check-episode_v01.mp4");
  const rp = JSON.parse(execFileSync(findFfprobe(), ["-v", "error", "-show_entries", "stream=codec_type,width,height,nb_frames", "-of", "json", reel.video], { encoding: "utf8" }));
  assert.deepEqual(rp.streams.map((x) => x.codec_type), ["video"], "no sound");
  const frames = Number(rp.streams[0].nb_frames);
  assert.equal(frames, Math.round(reel.duration * 30));
  ok(`a quote reel: no sound, ${reel.duration} s (${((Date.now() - t4) / 1000).toFixed(0)} s to make)`);

  // A short: drawn whole at 1080 × 1920, with its stretch of the audio.
  const t2 = Date.now();
  const short = await buildShort({ project, shortId: "sh", levels: await audioLevels(audio, 30), renderUrl, assetBase: origin, brand: null, folder: out, name: "check episode" });
  assert.equal(path.basename(short.video), "PodcastShort_ask-for-help-early_v01.mp4");
  const sp = JSON.parse(execFileSync(findFfprobe(), ["-v", "error", "-show_entries", "stream=codec_name,width,height:format=duration", "-of", "json", short.video], { encoding: "utf8" }));
  const v = sp.streams.find((x) => x.codec_name === "h264");
  assert.ok(v && v.width === 1080 && v.height === 1920, "1080 × 1920 H.264");
  assert.ok(sp.streams.some((x) => x.codec_name === "aac"), "with its audio");
  assert.ok(Math.abs(Number(sp.format.duration) - 16) < 0.15, `length ${sp.format.duration}, wanted 16`);
  ok(`a short: 1080 × 1920, H.264 and AAC, 16 s (${((Date.now() - t2) / 1000).toFixed(0)} s to make)`);

  // The loop, for every background motion: from the last frame back to the first must be no bigger a step than one
  // frame to the next anywhere else, while a third of the way through it has moved away. MGM_PODCAST_STILLS=<folder>
  // keeps the frames, to look at.
  const keep = process.env.MGM_PODCAST_STILLS;
  if (keep) await fsp.mkdir(keep, { recursive: true });
  const browser = await launchChrome();
  try {
    const shot = async (motion, frame) => {
      const file = path.join(keep || work, `bg-${motion}-${frame}.png`);
      await renderStillFrame({ renderUrl, type: "podcastBackground", props: { colour: "midnight", motion, durationInSeconds: LOOP_SECONDS, assetBase: origin }, frame, output: file, browser });
      return decodePng(fs.readFileSync(file)).data;
    };
    const diff = (x, y) => {
      let d = 0;
      for (let i = 0; i < x.length; i += 4) d += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]);
      return d / (x.length / 4);
    };
    // The reel's seam, as Chrome draws it (H.264 makes its first frame, a keyframe, a little unlike the rest).
    const rprops = reelProps(project);
    const reelShot = async (frame) => {
      const file = path.join(keep || work, `reel-${frame}.png`);
      await renderStillFrame({ renderUrl, type: "podcastReel", props: { ...rprops, assetBase: origin }, frame, output: file, browser });
      return decodePng(fs.readFileSync(file)).data;
    };
    const N = rprops.durationInFrames;
    const reelSeam = diff(await reelShot(N - 1), await reelShot(0));
    const reelStep = diff(await reelShot(N - 2), await reelShot(N - 1));
    assert.ok(reelSeam <= reelStep * 1.5 + 0.05, `the reel's last frame to its first is ${reelSeam.toFixed(2)} levels a pixel, a frame's step ${reelStep.toFixed(2)}`);
    ok(`the quote reel loops without a seam (last frame to first ${reelSeam.toFixed(2)}, a frame's step ${reelStep.toFixed(2)})`);

    const L = LOOP_SECONDS * 30;
    for (const { id } of MOTIONS) {
      const first = await shot(id, 0);
      const last = await shot(id, L - 1);
      // A third of the way: a motion that goes round twice a loop is back where it started half way.
      const mid = await shot(id, Math.round(L / 3));
      const next = await shot(id, Math.round(L / 3) + 1);
      const seam = diff(last, first);
      const step = diff(mid, next);
      const half = diff(first, mid);
      if (id === "none") {
        assert.ok(seam === 0 && half === 0, "Still doesn't move");
        ok("Still: doesn't move");
        continue;
      }
      assert.ok(seam <= step * 1.5 + 0.05, `${id}: last frame to first is ${seam.toFixed(2)} levels a pixel, one frame to the next ${step.toFixed(2)}`);
      assert.ok(half > 0.05 && step > 0, `${id}: the background moves`);
      ok(`${id}: loops without a seam (last frame to first ${seam.toFixed(2)} levels a pixel, a frame's step ${step.toFixed(2)}, a third of the way ${half.toFixed(2)})`);
    }
  } finally {
    await browser.close();
  }
  console.log("Podcast check passed.");
} finally {
  server.close();
  await fsp.rm(work, { recursive: true, force: true });
}
