// macOS platform helpers isolated cleanly so Windows/Linux support can plug in later
// without touching the HTTP routes, templates, or editor UI.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export const DEFAULT_DATA_DIR = path.join(os.homedir(), "Library/Application Support/Motion Graphics Maker");

export const findChromeApp = () =>
  ["/Applications/Google Chrome.app", path.join(os.homedir(), "Applications/Google Chrome.app")].find((p) =>
    fs.existsSync(p),
  ) ?? null;

export const getOsVersion = async () => {
  if (process.platform !== "darwin") return `${process.platform} ${os.release()}`;
  return run("sw_vers", ["-productVersion"])
    .then((r) => `macOS ${r.stdout.trim()}`)
    .catch(() => `macOS ${os.release()}`);
};

export const chooseFolder = async (startFolder, prompt = "Choose folder:") => {
  const start = startFolder && fs.existsSync(startFolder) ? startFolder : os.homedir();
  const script = `POSIX path of (choose folder with prompt ${JSON.stringify(prompt)} default location (POSIX file ${JSON.stringify(start)}))`;
  try {
    const { stdout } = await run("osascript", ["-e", script]);
    return stdout.trim().replace(/\/$/, "");
  } catch {
    return null;
  }
};

/** One file, of the given kinds (Uniform Type Identifiers such as "public.audio"), or null if none was chosen. */
export const chooseFile = async (startFolder, prompt = "Choose a file:", types = []) => {
  const start = startFolder && fs.existsSync(startFolder) ? startFolder : os.homedir();
  const ofType = types.length ? ` of type {${types.map((t) => JSON.stringify(t)).join(", ")}}` : "";
  const script = `POSIX path of (choose file with prompt ${JSON.stringify(prompt)}${ofType} default location (POSIX file ${JSON.stringify(start)}))`;
  try {
    const { stdout } = await run("osascript", ["-e", script]);
    return stdout.trim();
  } catch {
    return null;
  }
};

export const revealInFileManager = async (file) => {
  await run("open", ["-R", file]);
};

export const openFileOrUrl = async (target) => {
  await run("open", [target]);
};

const FALLBACK_MAC_FONTS = [
  "American Typewriter",
  "Arial",
  "Avenir",
  "Avenir Next",
  "Baskerville",
  "Charter",
  "Courier New",
  "Didot",
  "Futura",
  "Georgia",
  "Gill Sans",
  "Helvetica",
  "Helvetica Neue",
  "Hoefler Text",
  "Impact",
  "Iowan Old Style",
  "Lucida Grande",
  "Menlo",
  "Optima",
  "Palatino",
  "Rockwell",
  "SF Pro",
  "Times New Roman",
  "Trebuchet MS",
  "Verdana",
];

let cachedSystemFonts = null;
export const listSystemFonts = async () => {
  if (cachedSystemFonts) return cachedSystemFonts;
  if (process.platform !== "darwin") return (cachedSystemFonts = FALLBACK_MAC_FONTS);
  try {
    const jxa =
      'ObjC.import("AppKit"); const f = ObjC.deepUnwrap($.NSFontManager.sharedFontManager.availableFontFamilies); JSON.stringify(f.filter(n => n && !n.startsWith(".")).sort((a, b) => a.localeCompare(b)))';
    const { stdout } = await run("osascript", ["-l", "JavaScript", "-e", jxa], { timeout: 5000 });
    const parsed = JSON.parse(stdout.trim());
    if (Array.isArray(parsed) && parsed.length) {
      cachedSystemFonts = [...new Set(parsed.map(String))];
      return cachedSystemFonts;
    }
  } catch {}
  cachedSystemFonts = FALLBACK_MAC_FONTS;
  return cachedSystemFonts;
};

export const openAppWindow = (origin, hasOpenPages) => {
  const chrome = findChromeApp();
  if (!chrome) return execFile("open", [origin]);
  execFile("open", hasOpenPages ? ["-a", chrome] : ["-na", chrome, "--args", `--app=${origin}/?window=app`]);
};
