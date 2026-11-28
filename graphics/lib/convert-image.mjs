// Pictures the templates can't count on (HEIC, GIF, TIFF, BMP) become PNGs in uploads,
// with macOS's own sips, so nothing extra needs installing. Named by the original's hash,
// so the same picture is only converted once.
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export const KEEP_IMAGE = new Set([".png", ".jpg", ".jpeg", ".webp"]);
export const CONVERT_IMAGE = new Set([".gif", ".tif", ".tiff", ".bmp", ".heic", ".heif"]);

/** A picture's bytes → its file name in uploads, as a PNG. Throws if it can't be converted. */
export const convertToPng = async (data, ext, uploads) => {
  const hash = crypto.createHash("sha1").update(data).digest("hex").slice(0, 12);
  const out = `${hash}.png`;
  const dest = path.join(uploads, out);
  if (fs.existsSync(dest)) return out;
  const id = crypto.randomUUID();
  const tmp = path.join(os.tmpdir(), `mgm-pic-${id}${ext}`);
  // Beside the final file, then renamed, so a half-written picture is never served.
  const partial = path.join(uploads, `.converting-${id}.png`);
  try {
    await fsp.writeFile(tmp, data);
    await run("sips", ["-s", "format", "png", tmp, "--out", partial]);
    await fsp.rename(partial, dest);
    return out;
  } finally {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    await fsp.rm(partial, { force: true }).catch(() => {});
  }
};

/**
 * Whether a GIF has more than one frame: each frame's control block starts 21 F9 04, then
 * has four bytes and a 00, and the frame or the next block follows it. Only the first
 * frame comes through, so the page says so.
 */
export const gifIsAnimated = (data) => {
  let frames = 0;
  for (let i = 0; i + 8 < data.length && frames < 2; i++) {
    if (data[i] === 0x21 && data[i + 1] === 0xf9 && data[i + 2] === 0x04 && data[i + 7] === 0x00 && (data[i + 8] === 0x2c || data[i + 8] === 0x21)) frames++;
  }
  return frames > 1;
};
