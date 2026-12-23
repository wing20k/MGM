// The pictures and clips beside a script (23 Dec 2026): what's in its folder, and taking the ones a cue asks for into
// uploads, so a graphic made with one doesn't mind the folder moving. Only names are read until one's wanted.
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { clipLevels, packLevels, SOUND_FPS } from "../src/mgm/meter.mjs";
import { CONVERT_IMAGE, convertToPng, KEEP_IMAGE } from "./convert-image.mjs";
import { audioLevels, audioSeconds } from "./podcast.mjs";
import { findFfmpeg, findFfprobe } from "./renderer.mjs";

const run = promisify(execFile);

export const SOUND_EXTS = [".wav", ".mp3", ".m4a", ".aac", ".aif", ".aiff", ".flac"];
export const VIDEO_EXTS = [".mp4", ".mov", ".m4v"];
export const MOST_FILES = 400;
export const LONGEST_SOUND = 600; // seconds: a card is drawn frame by frame
const BIGGEST_PICTURE = 100 * 1024 * 1024;

export const fileKind = (name) => {
  const ext = path.extname(name).toLowerCase();
  if (KEEP_IMAGE.has(ext) || CONVERT_IMAGE.has(ext)) return "picture";
  return SOUND_EXTS.includes(ext) ? "sound" : VIDEO_EXTS.includes(ext) ? "video" : null;
};

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

/** The pictures and clips in `folder` and the folders straight inside it, by name (`images/6.1.jpg`). */
export const filesIn = async (folder) => {
  const found = [];
  const look = async (dir, under) => {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      if (/^[.~]/.test(e.name)) continue;
      if (e.isDirectory()) {
        if (!under) await look(path.join(dir, e.name), `${e.name}/`).catch(() => {});
      } else if (e.isFile() && fileKind(e.name)) found.push({ name: under + e.name, kind: fileKind(e.name) });
    }
  };
  await look(folder, "");
  // The folder's own first, if there are too many to list.
  const deep = (f) => (f.name.includes("/") ? 1 : 0);
  return found.sort((a, b) => deep(a) - deep(b) || byName(a, b)).slice(0, MOST_FILES);
};

/** The full path of a file `filesIn` named, or null if it isn't one in there. */
export const pathIn = (folder, name) => {
  if (typeof folder !== "string" || !path.isAbsolute(folder) || typeof name !== "string" || !fileKind(name)) return null;
  const file = path.resolve(folder, name);
  const parts = path.relative(path.resolve(folder), file).split(path.sep);
  return parts[0] !== ".." && parts.length <= 2 && fs.existsSync(file) ? file : null;
};

const hashOf = async (file) => {
  const hash = crypto.createHash("sha1");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex").slice(0, 12);
};

/** A picture's copy in uploads → its URL. */
export const takePicture = async (file, uploads) => {
  const ext = path.extname(file).toLowerCase();
  if ((await fsp.stat(file)).size > BIGGEST_PICTURE) throw new Error(`${path.basename(file)} is over 100 MB.`);
  const data = await fsp.readFile(file);
  if (CONVERT_IMAGE.has(ext)) return `/uploads/${await convertToPng(data, ext, uploads)}`;
  const name = `${crypto.createHash("sha1").update(data).digest("hex").slice(0, 12)}${ext}`;
  await fsp.writeFile(path.join(uploads, name), data);
  return `/uploads/${name}`;
};

// Kept as they are: the page can play them.
const AS_IT_IS = { ".wav": ".wav", ".mp3": ".mp3", ".m4a": ".m4a", ".flac": ".flac" };

/** A clip's sound, copied into uploads → { url, seconds, levels }. Kept as it was recorded where it can be. */
export const takeSound = async (file, uploads, called = path.basename(file)) => {
  const { stdout } = await run(findFfprobe(), ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=codec_name", "-of", "default=nw=1:nk=1", file]).catch(() => ({ stdout: "" }));
  const codec = stdout.trim().split(/\s/)[0];
  if (!codec) throw new Error(`${called} has no sound in it that can be read.`);
  const seconds = await audioSeconds(file);
  if (seconds > LONGEST_SOUND) throw new Error(`${called} is ${Math.round(seconds / 60)} minutes long. A clip card takes up to ${LONGEST_SOUND / 60}.`);
  const same = AS_IT_IS[path.extname(file).toLowerCase()];
  const name = `${await hashOf(file)}${same ?? ".m4a"}`;
  const dest = path.join(uploads, name);
  if (!fs.existsSync(dest)) {
    const partial = path.join(uploads, `.taking-${crypto.randomUUID()}${same ?? ".m4a"}`);
    try {
      if (same) await fsp.copyFile(file, partial);
      else await run(findFfmpeg(), ["-y", "-hide_banner", "-loglevel", "error", "-i", file, "-map", "0:a:0", "-vn", ...(codec === "aac" ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "320k"]), "-f", "mp4", partial]);
      await fsp.rename(partial, dest);
    } finally {
      await fsp.rm(partial, { force: true }).catch(() => {});
    }
  }
  return { url: `/uploads/${name}`, seconds: Math.round(seconds * 1000) / 1000, levels: packLevels(await audioLevels(dest, SOUND_FPS, { from: clipLevels })) };
};
