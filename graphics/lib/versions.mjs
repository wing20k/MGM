// Export file names and versions: <Graphic>_<name>_v01.mov, and the next free version
// in a folder. Exports are never overwritten: network share deletes can't be undone.
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

/** A name as it goes in a file name: lower case, dashes, at most 40 characters. */
export const slug = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "graphic";

/** <Graphic>_<name>, with _4K at 4K: the file name before its version. */
export const exportBase = (fileLabel, name, size) => `${fileLabel}_${slug(name)}${size === "4k" ? "_4K" : ""}`;

/** Next free <base>_vNN<ext> in the folder (.mov for exports, .png for stills). One being copied counts. */
export const nextVersionPath = async (folder, base, ext = ".mov") => {
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}_v(\\d+)\\${ext}(?:\\.partial)?$`, "i");
  const used = (await fsp.readdir(folder)).map((f) => f.match(re)?.[1]).filter(Boolean).map(Number);
  const v = (used.length ? Math.max(...used) : 0) + 1;
  return path.join(folder, `${base}_v${String(v).padStart(2, "0")}${ext}`);
};

/**
 * Copies a finished render into the folder under the next free version. Other Macs can
 * be saving to the same folder, so a version is claimed first by creating its .partial,
 * which only one can do. If the finished file is there by then (another Mac got there
 * first), it moves on to the next. A failed copy leaves nothing behind.
 */
export const saveVersion = async (tmp, folder, base, ext) => {
  for (let tries = 0; tries < 50; tries++) {
    const dest = await nextVersionPath(folder, base, ext);
    const partial = `${dest}.partial`;
    try {
      await (await fsp.open(partial, "wx")).close();
    } catch (err) {
      if (err.code === "EEXIST") continue;
      throw err;
    }
    const letGo = () => fsp.rm(partial, { force: true }).catch(() => {});
    if (fs.existsSync(dest)) {
      await letGo();
      continue;
    }
    try {
      await fsp.copyFile(tmp, partial);
      await fsp.rename(partial, dest);
      return dest;
    } catch (err) {
      await letGo();
      throw err;
    }
  }
  throw new Error(`Couldn't find a free version for ${base} in ${folder}.`);
};

/**
 * The earlier versions of an export that are still in its folder (`.../X_v03.mov` →
 * `X_v02.mov`, `X_v01.mov`), newest first: what a new version replaces in Resolve.
 */
export const earlierVersions = async (file) => {
  const m = path.basename(file).match(/^(.*)_v(\d+)(\.[a-z0-9]+)$/i);
  if (!m) return [];
  const [, base, v, ext] = m;
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}_v(\\d+)${ext.replace(".", "\\.")}$`, "i");
  const folder = path.dirname(file);
  const names = await fsp.readdir(folder).catch(() => []);
  return names
    .map((f) => ({ f, n: Number(f.match(re)?.[1]) }))
    .filter(({ n }) => n && n < Number(v))
    .sort((a, b) => b.n - a.n)
    .map(({ f }) => path.join(folder, f));
};

/**
 * Of `files` (earlier versions by name), those made from the same graphic (23 Nov 2026): a graphic is given its own
 * `graphicId` on its first export, so two graphics that happen to share a name (one slide, then the next) aren't
 * versions of each other. `idOf(file)` is the id the file was made with (from the exports list or the kept copies),
 * or null when it isn't known or was made before ids: those are counted as earlier versions, as they were. Without an
 * id of its own, all of them are.
 */
export const sameGraphic = async (files, graphicId, idOf) => {
  if (!graphicId) return files;
  const out = [];
  for (const f of files) {
    const id = await idOf(f);
    if (!id || id === graphicId) out.push(f);
  }
  return out;
};

/** The later versions of an export (same name, higher `_v`, same folder), newest first. */
export const laterVersions = async (file) => {
  const m = path.basename(file).match(/^(.*)_v(\d+)(\.[a-z0-9]+)$/i);
  if (!m) return [];
  const [, base, v, ext] = m;
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}_v(\\d+)${ext.replace(".", "\\.")}$`, "i");
  const folder = path.dirname(file);
  const names = await fsp.readdir(folder).catch(() => []);
  return names
    .map((f) => ({ f, n: Number(f.match(re)?.[1]) }))
    .filter(({ n }) => n && n > Number(v))
    .sort((a, b) => b.n - a.n)
    .map(({ f }) => path.join(folder, f));
};
