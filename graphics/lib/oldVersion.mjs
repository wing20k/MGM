// Version 3, left in ~/Applications by its installer, moved to the Trash when someone's happy with version 4 (Settings ›
// Updates, 2 Dec 2026). Never automatic, and only that folder, only when it holds version 3 and it isn't running.
// Its data folder is version 4's too and stays; so do Resolve's titles it installed. Version 4 has already rewritten
// Resolve's scripts to open itself.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export const oldInstallDir = () => process.env.MGM_OLD_INSTALL_DIR || path.join(os.homedir(), "Applications", "Motion Graphics Maker");

/** Version 3 in `dir`, as { path, version }, or null. */
export const findOldVersion = (dir = oldInstallDir()) => {
  try {
    const { version } = JSON.parse(fs.readFileSync(path.join(dir, "app", "package.json"), "utf8"));
    if (!/^3\./.test(String(version))) return null;
    if (!fs.existsSync(path.join(dir, "Motion Graphics Maker.app"))) return null;
    return { path: dir, version: String(version) };
  } catch {
    return null;
  }
};

/** Whether anything is running from `dir` (version 3's server runs its own Node from there). */
export const oldVersionRunning = async (dir) => {
  try {
    await run("pgrep", ["-f", `${dir}/`]);
    return true;
  } catch {
    return false; // pgrep exits 1 when nothing matches
  }
};

/** Finder's Trash, for a copy that isn't the desktop app (which passes Electron's own). */
export const finderTrash = async (p) => {
  await run("osascript", ["-e", `tell application "Finder" to delete (POSIX file ${JSON.stringify(p)} as alias)`]);
};

/** Moves version 3 to the Trash. Returns { ok: true, version } or { ok: false, reason }. */
export const removeOldVersion = async ({ dir = oldInstallDir(), trash = finderTrash, running = oldVersionRunning } = {}) => {
  const old = findOldVersion(dir);
  if (!old) return { ok: false, reason: "Version 3 isn't installed here any more." };
  if (await running(dir)) return { ok: false, reason: "Version 3 is open. Quit it (Motion Graphics Maker › Quit in its window), then try again." };
  try {
    await trash(dir);
  } catch (err) {
    return { ok: false, reason: `Couldn't move it to the Trash: ${err?.message ?? err}` };
  }
  if (fs.existsSync(dir)) return { ok: false, reason: "It's still there after moving it to the Trash." };
  return { ok: true, version: old.version };
};
