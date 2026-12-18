#!/usr/bin/env node
// Builds a tiny, self-contained, 100% LGPL-2.1+ Apple Silicon (arm64) ffmpeg + ffprobe
// directly from official ffmpeg.org source — zero GPL, zero Homebrew dylib dependencies.
// Output: desktop/bin/ffmpeg and desktop/bin/ffprobe (reused automatically if already valid).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const binDir = path.join(root, "desktop", "bin");
const ffmpegOut = path.join(binDir, "ffmpeg");
const ffprobeOut = path.join(binDir, "ffprobe");
const FFMPEG_VERSION = process.env.MGM_FFMPEG_VERSION || "7.1.1";
const FORCE = process.argv.includes("--force");
// What putting a podcast video together needs (lib/podcast.mjs checks the same with ffmpegCanAssemble).
const ASSEMBLE_FILTERS = ["scale", "setparams", "format", "null", "copy", "overlay", "setpts", "trim", "atrim", "adelay", "apad", "aresample", "aformat", "anull", "fade", "afade", "anullsink", "nullsink"];

const run = (cmd, args, opts = {}) => {
  console.log(`> ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { stdio: "inherit", ...opts });
};

const verifyBinaries = () => {
  if (!fs.existsSync(ffmpegOut) || !fs.existsSync(ffprobeOut)) return false;
  try {
    const ver = execFileSync(ffmpegOut, ["-version"], { encoding: "utf8" });
    if (/--enable-gpl\b|--enable-nonfree\b/i.test(ver)) {
      console.error("Existing ffmpeg binary has GPL/nonfree enabled; rebuilding pure LGPL...");
      return false;
    }
    const enc = execFileSync(ffmpegOut, ["-hide_banner", "-encoders"], { encoding: "utf8" });
    if (!/\bprores_ks\b/.test(enc) || !/\bh264_videotoolbox\b/.test(enc)) return false;
    const dec = execFileSync(ffmpegOut, ["-hide_banner", "-decoders"], { encoding: "utf8" });
    if (!/\bpng\b/.test(dec)) return false;
    const filt = execFileSync(ffmpegOut, ["-hide_banner", "-filters"], { encoding: "utf8" });
    if (!ASSEMBLE_FILTERS.every((f) => new RegExp(`\\s${f}\\s`).test(filt))) return false;
    if (!/\baac\b/.test(enc) || !/\bmp3float\b/.test(dec) || !/\brawvideo\b/.test(dec)) return false;
    const mux = execFileSync(ffmpegOut, ["-hide_banner", "-muxers"], { encoding: "utf8" });
    if (!/\sf32le\s/.test(mux)) return false;
    const protos = execFileSync(ffmpegOut, ["-hide_banner", "-protocols"], { encoding: "utf8" });
    if (!/\bfd\b/.test(protos) || !/\bpipe\b/.test(protos)) return false;
    execFileSync(ffprobeOut, ["-version"], { encoding: "utf8" });
    if (process.platform === "darwin") {
      for (const bin of [ffmpegOut, ffprobeOut]) {
        const libs = execFileSync("otool", ["-L", bin], { encoding: "utf8" });
        if (/\/opt\/homebrew|\/usr\/local/i.test(libs)) {
          console.error(`${path.basename(bin)} links non-system dylibs; rebuilding...`);
          return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
};

if (!FORCE && verifyBinaries()) {
  console.log(`LGPL arm64 ffmpeg + ffprobe already ready in ${binDir}`);
  process.exit(0);
}

if (process.platform !== "darwin" || process.arch !== "arm64") {
  console.error("scripts/build-ffmpeg.mjs builds Apple Silicon (darwin/arm64) binaries.");
  process.exit(1);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), "mgm-ffmpeg-"));
try {
  const tarName = `ffmpeg-${FFMPEG_VERSION}.tar.xz`;
  const tarPath = process.env.MGM_FFMPEG_TAR || path.join(work, tarName);
  const url = `https://ffmpeg.org/releases/${tarName}`;
  if (!fs.existsSync(tarPath)) {
    console.log(`Downloading official FFmpeg ${FFMPEG_VERSION} source (LGPL)...`);
    run("curl", ["-fsSL", url, "-o", tarPath]);
  }
  run("tar", ["-xJf", tarPath, "-C", work]);

  const srcDir = path.join(work, `ffmpeg-${FFMPEG_VERSION}`);
  const configureArgs = [
    "--arch=arm64",
    "--target-os=darwin",
    "--disable-gpl",
    "--disable-nonfree",
    "--disable-doc",
    "--disable-debug",
    "--disable-ffplay",
    "--disable-network",
    "--disable-autodetect",
    "--disable-everything",
    "--enable-static",
    "--disable-shared",
    "--enable-small",
    "--enable-zlib",
    "--enable-videotoolbox",
    "--enable-ffmpeg",
    "--enable-ffprobe",
    "--enable-protocol=file,pipe,fd",
    // Podcast videos (18 Dec 2026): the episode's audio in (mp3, wav, aiff, flac, m4a), its levels out as raw samples,
    // the audio meter in as raw frames, and the parts laid over the looped background (overlay), all still LGPL.
    `--enable-demuxer=${["image2pipe", "mov", "png_pipe", "mp3", "wav", "aiff", "flac", "rawvideo"].join(",")}`,
    `--enable-muxer=${["mov", "mp4", "image2", "pcm_f32le", "null"].join(",")}`,
    `--enable-decoder=${["png", "prores", "rawvideo", "mp3float", "mp3", "aac", "flac", "pcm_s16le", "pcm_s24le", "pcm_s32le", "pcm_f32le", "pcm_s16be", "pcm_s24be", "pcm_s32be", "pcm_f32be"].join(",")}`,
    `--enable-encoder=${["prores_ks", "h264_videotoolbox", "png", "aac", "pcm_f32le", "wrapped_avframe"].join(",")}`,
    `--enable-parser=${["png", "mpegaudio", "aac", "flac"].join(",")}`,
    "--enable-bsf=h264_mp4toannexb",
    `--enable-filter=${ASSEMBLE_FILTERS.join(",")}`,
    "--extra-cflags=-mmacosx-version-min=13.0",
    "--extra-ldflags=-mmacosx-version-min=13.0",
  ];

  run("./configure", configureArgs, { cwd: srcDir });
  run("make", [`-j${Math.max(2, os.cpus().length)}`], { cwd: srcDir });

  fs.mkdirSync(binDir, { recursive: true });
  fs.copyFileSync(path.join(srcDir, "ffmpeg"), ffmpegOut);
  fs.copyFileSync(path.join(srcDir, "ffprobe"), ffprobeOut);
  fs.chmodSync(ffmpegOut, 0o755);
  fs.chmodSync(ffprobeOut, 0o755);

  if (!verifyBinaries()) {
    throw new Error("Built ffmpeg/ffprobe failed LGPL or codec verification.");
  }

  const ffSize = (fs.statSync(ffmpegOut).size / (1024 * 1024)).toFixed(1);
  const fpSize = (fs.statSync(ffprobeOut).size / (1024 * 1024)).toFixed(1);
  console.log(`\nBuilt pure LGPL arm64 binaries successfully:`);
  console.log(`  ${ffmpegOut} (${ffSize} MB)`);
  console.log(`  ${ffprobeOut} (${fpSize} MB)`);
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
