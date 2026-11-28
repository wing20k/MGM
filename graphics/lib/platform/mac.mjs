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

export const revealInFileManager = async (file) => {
  await run("open", ["-R", file]);
};

export const openAppWindow = (origin, hasOpenPages) => {
  const chrome = findChromeApp();
  if (!chrome) return execFile("open", [origin]);
  execFile("open", hasOpenPages ? ["-a", chrome] : ["-na", chrome, "--args", `--app=${origin}/?window=app`]);
};
