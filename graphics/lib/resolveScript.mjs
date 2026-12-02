// Edit in Motion Graphics Maker, Resolve's script (resolve-edit.lua), written by the desktop app each time it starts
// (2 Dec 2026), as install.command does: it names the app's own place, so it stays right when the app is moved or
// updated, and replaces one an older version's installer left pointing at that version.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const RESOLVE_APP = "/Applications/DaVinci Resolve/DaVinci Resolve.app";
export const SCRIPT_NAME = "Edit in Motion Graphics Maker.lua";
export const defaultScriptsDir = () =>
  path.join(os.homedir(), "Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Edit");

/** The script for an app at `appBundle` whose data folder is `dataDir`. */
export const resolveScript = (appBundle, dataDir, source = fs.readFileSync(path.join(here, "resolve-edit.lua"), "utf8")) =>
  source.replaceAll("__APP__", appBundle).replaceAll("__REQUEST__", path.join(dataDir, "edit-request.txt"));

/**
 * Writes the script into Resolve's Scripts/Edit folder if Resolve is installed (or `scriptsDir` is given, for tests)
 * and it isn't already that script. Returns "written", "same" or why not.
 */
export const writeResolveScript = ({ appBundle, dataDir, scriptsDir, resolveApp = RESOLVE_APP, source }) => {
  if (!appBundle || !appBundle.endsWith(".app")) return "not an app";
  if (!scriptsDir && !fs.existsSync(resolveApp)) return "no Resolve";
  const dir = scriptsDir || defaultScriptsDir();
  const file = path.join(dir, SCRIPT_NAME);
  const text = resolveScript(appBundle, dataDir, source);
  try {
    if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text) return "same";
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, text);
    return "written";
  } catch (err) {
    return `failed: ${err?.message ?? err}`;
  }
};
