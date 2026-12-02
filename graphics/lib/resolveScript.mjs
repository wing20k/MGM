// Resolve's Workspace › Scripts menu, written by the desktop app each time it starts (2 Dec 2026), as install.command
// does: Motion Graphics Maker (opens the app) and Edit in Motion Graphics Maker (resolve-edit.lua, opens the graphic a
// clip was made from). They name the app's own place, so they stay right when the app is moved or updated, and replace
// the ones an older version's installer left pointing at that version. They go in Scripts/Utility, where version 3 put
// them, so they're on every page and keyboard shortcuts set for them keep working.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const RESOLVE_APP = "/Applications/DaVinci Resolve/DaVinci Resolve.app";
export const SCRIPT_NAME = "Edit in Motion Graphics Maker.lua";
export const OPEN_NAME = "Motion Graphics Maker.lua";
const scriptsRoot = () => path.join(os.homedir(), "Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts");
export const defaultScriptsDir = () => path.join(scriptsRoot(), "Utility");
// Where 4.0.0-beta.1 put the edit script: tidied away if it's the app's own.
const oldScriptsDir = () => path.join(scriptsRoot(), "Edit");

/** The edit script for an app at `appBundle` whose data folder is `dataDir`. */
export const resolveScript = (appBundle, dataDir, source = fs.readFileSync(path.join(here, "resolve-edit.lua"), "utf8")) =>
  source.replaceAll("__APP__", appBundle).replaceAll("__REQUEST__", path.join(dataDir, "edit-request.txt"));

/** The script that opens the app. */
export const openScript = (appBundle) => `-- Opens the Motion Graphics Maker. Written by the app each time it starts.
local app = [[${appBundle}]]
-- LuaJIT gives back the exit status (0 is success); newer Luas give true.
local status = os.execute('open "' .. app .. '"')
if status ~= 0 and status ~= true then
  print("Motion Graphics Maker isn't at " .. app .. ". Open it from Applications once, then restart Resolve.")
end
`;

/**
 * Why an app at `appBundle` shouldn't name itself in Resolve's scripts, or null if it should: a copy that won't stay
 * where it is (a mounted installer, macOS's App Translocation for an app not yet approved, or a build folder).
 */
export const notLasting = (appBundle) => {
  if (!appBundle || !appBundle.endsWith(".app")) return "not an app";
  if (appBundle.startsWith("/Volumes/")) return "running from a disk image";
  if (appBundle.includes("/AppTranslocation/")) return "running from macOS's temporary copy";
  if (/\/output\/release\/mac[^/]*\//.test(appBundle)) return "running from a build folder";
  return null;
};

/**
 * Writes both scripts into Resolve's Scripts/Utility folder if Resolve is installed (or `scriptsDir` is given, for
 * tests), unless they're already those, and removes the edit script an earlier beta put in Scripts/Edit. Returns
 * "written", "same" or why not.
 */
export const writeResolveScript = ({ appBundle, dataDir, scriptsDir, oldDir, resolveApp = RESOLVE_APP, source }) => {
  const why = notLasting(appBundle);
  if (why) return why;
  if (!scriptsDir && !fs.existsSync(resolveApp)) return "no Resolve";
  const dir = scriptsDir || defaultScriptsDir();
  const files = [
    [path.join(dir, SCRIPT_NAME), resolveScript(appBundle, dataDir, source)],
    [path.join(dir, OPEN_NAME), openScript(appBundle)],
  ];
  try {
    let wrote = false;
    for (const [file, text] of files) {
      if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text) continue;
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, text);
      wrote = true;
    }
    const old = path.join(oldDir ?? (scriptsDir ? "" : oldScriptsDir()), SCRIPT_NAME);
    if ((oldDir || !scriptsDir) && fs.existsSync(old) && /^local REQUEST = \[\[.*edit-request\.txt\]\]$/m.test(fs.readFileSync(old, "utf8"))) {
      fs.rmSync(old);
      wrote = true;
    }
    return wrote ? "written" : "same";
  } catch (err) {
    return `failed: ${err?.message ?? err}`;
  }
};
