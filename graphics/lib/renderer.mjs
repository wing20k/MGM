// In-house MIT renderer: drives Electron's built-in Chromium or installed Google Chrome / Chromium
// over CDP in parallel worker tabs and pipes lossless PNG frames directly into ffmpeg.
// Supports ProRes 4444 (alpha), ProRes 422 HQ, H.264 MP4 (libx264 or macOS VideoToolbox), and PNG stills.
import { createFrameReuse } from "./frameReuse.mjs";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");

let customBackend = null;

/**
 * Registers an embedded browser render backend (used by the Electron desktop shell so exports
 * run on Electron's built-in Chromium with zero external Chrome install required).
 * Factory signature: `async () => ({ openWorker(renderUrl, { scale, transparent, width, height }), close() })`
 */
export const setRenderBackend = (factory) => {
  customBackend = typeof factory === "function" ? factory : null;
};

export const hasRenderBackend = () => Boolean(customBackend);

const CHROME_CANDIDATES = () =>
  [
    process.env.MGM_CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ].filter(Boolean);

const bundledBin = (name) => {
  const candidates = [];
  if (process.resourcesPath) candidates.push(path.join(process.resourcesPath, "bin", name));
  candidates.push(path.join(repoRoot, "desktop", "bin", name));
  return candidates;
};

export const findChrome = () => {
  for (const p of CHROME_CANDIDATES()) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
};

export const findFfmpeg = () => {
  const candidates = [
    process.env.MGM_FFMPEG,
    ...bundledBin("ffmpeg"),
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    "ffmpeg",
  ].filter(Boolean);
  for (const p of candidates) {
    if (p === "ffmpeg" || fs.existsSync(p)) return p;
  }
  return "ffmpeg";
};

export const findFfprobe = () => {
  const candidates = [
    process.env.MGM_FFPROBE,
    ...bundledBin("ffprobe"),
    "/opt/homebrew/bin/ffprobe",
    "/usr/local/bin/ffprobe",
    "ffprobe",
  ].filter(Boolean);
  for (const p of candidates) {
    if (p === "ffprobe" || fs.existsSync(p)) return p;
  }
  return "ffprobe";
};

const h264Cache = new Map();
export const detectH264Encoder = (ffmpegBin = findFfmpeg()) => {
  if (process.env.MGM_H264_ENCODER) return process.env.MGM_H264_ENCODER;
  if (h264Cache.has(ffmpegBin)) return h264Cache.get(ffmpegBin);
  let chosen = "libx264";
  try {
    const out = execFileSync(ffmpegBin, ["-hide_banner", "-encoders"], { encoding: "utf8", timeout: 5000 });
    const hasX264 = /\blibx264\b/.test(out);
    const hasVt = /\bh264_videotoolbox\b/.test(out);
    if (!hasX264 && hasVt) chosen = "h264_videotoolbox";
    else if (hasX264) chosen = "libx264";
    else if (hasVt) chosen = "h264_videotoolbox";
  } catch {}
  h264Cache.set(ffmpegBin, chosen);
  return chosen;
};

/* ---------------- Minimal CDP client over Node 22 native WebSocket ---------------- */

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`CDP ${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      }
    });
    ws.addEventListener("close", () => {
      for (const { reject } of this.pending.values()) reject(new Error("Chrome connection closed"));
      this.pending.clear();
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

/** Launches a clean headless Chrome instance and returns a connected CDP client + cleanup handle. */
export const launchChrome = async () => {
  const bin = findChrome();
  if (!bin) {
    throw new Error(
      "Google Chrome (or Chromium) wasn't found in /Applications. Install Google Chrome or set MGM_CHROME to its path.",
    );
  }
  const userDataDir = await fsp.mkdtemp(path.join(os.tmpdir(), "mgm-chrome-"));
  const proc = spawn(
    bin,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--hide-scrollbars",
      "--mute-audio",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--font-render-hinting=none",
      "--force-color-profile=srgb",
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = "";
    const timer = setTimeout(() => reject(new Error(`Chrome took too long to start.\n${stderr}`)), 15000);
    proc.stderr.on("data", (chunk) => {
      stderr += String(chunk);
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}).\n${stderr}`));
    });
    proc.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", () => reject(new Error("Could not connect to Chrome DevTools WebSocket")), { once: true });
  });

  const cdp = new CdpClient(ws);
  const close = async () => {
    cdp.close();
    try {
      proc.kill("SIGTERM");
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
    try {
      if (proc.exitCode === null) proc.kill("SIGKILL");
    } catch {}
    await fsp.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  };

  return { cdp, openWorker: (renderUrl, opts) => openWorker(cdp, renderUrl, opts), toPdf: (url) => toPdf(cdp, url), close };
};

/** A page printed as a PDF, at the paper size its own CSS gives, once it says it's ready (window.__MGM_READY__). */
const toPdf = async (cdp, url) => {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  try {
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    await cdp.send("Page.enable", {}, sessionId);
    await cdp.send("Page.navigate", { url }, sessionId);
    const start = Date.now();
    for (;;) {
      const r = await cdp.send("Runtime.evaluate", { expression: "Boolean(window.__MGM_READY__)", returnByValue: true }, sessionId);
      if (r?.result?.value === true) break;
      if (Date.now() - start > 60000) throw new Error("The page to print didn't finish loading.");
      await new Promise((r) => setTimeout(r, 50));
    }
    const { data } = await cdp.send("Page.printToPDF", { preferCSSPageSize: true, printBackground: true }, sessionId);
    return Buffer.from(data, "base64");
  } finally {
    await cdp.send("Target.closeTarget", { targetId }).catch(() => {});
  }
};

/** One browser for several stills and a PDF: the app's own, or Chrome. Close it after. */
export const openBrowser = async () => (customBackend ? customBackend() : launchChrome());

/** Opens one worker tab navigated to `/render.html`, sized to `width` × `height` (1920 × 1080, or 1080 × 1920 for a
 * podcast short) at `scale` (1 = 1080p, 2 = 4K). */
const openWorker = async (cdp, renderUrl, { scale = 1, transparent = false, width = 1920, height = 1080 }) => {
  // Give each worker its own headless window so Chrome's compositor ticks every worker in parallel.
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank", newWindow: true });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  await cdp.send("Page.enable", {}, sessionId);
  await cdp.send("Runtime.enable", {}, sessionId);
  await cdp.send(
    "Emulation.setDeviceMetricsOverride",
    { width, height, deviceScaleFactor: scale, mobile: false },
    sessionId,
  );
  if (transparent) {
    await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } }, sessionId);
  }
  await cdp.send("Page.navigate", { url: renderUrl }, sessionId);

  // Wait until render-entry.tsx sets window.__MGM_READY__ = true
  let ready = false;
  const start = Date.now();
  while (Date.now() - start < 20000) {
    const res = await cdp.send(
      "Runtime.evaluate",
      { expression: "Boolean(window.__MGM_READY__)", returnByValue: true },
      sessionId,
    );
    if (res?.result?.value === true) {
      ready = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  if (!ready) {
    await cdp.send("Target.closeTarget", { targetId }).catch(() => {});
    throw new Error(`Render page (${renderUrl}) did not finish loading within 20s.`);
  }

  let isPrepared = false;
  const prepare = async (type, props) => {
    const expr = `window.__MGM_PREPARE__(${JSON.stringify(type)}, ${JSON.stringify(props)})`;
    const evalRes = await cdp.send("Runtime.evaluate", { expression: expr, returnByValue: true }, sessionId);
    if (evalRes?.exceptionDetails) {
      const desc = evalRes.exceptionDetails.exception?.description || evalRes.exceptionDetails.text || "Prepare failed";
      throw new Error(desc);
    }
    isPrepared = true;
    return evalRes?.result?.value ?? { durationInFrames: 240, fps: 30 };
  };

  // `reuse` (lib/frameReuse.mjs): takes the picture, or gives back the same one from a frame before.
  const captureFrame = async (type, props, frame, reuse = (_, take) => take()) => {
    const expr = isPrepared
      ? `window.__MGM_RENDER_FRAME__(${Number(frame)}, ${Number(width)}, ${Number(height)})`
      : `window.__MGM_RENDER__(${JSON.stringify(type)}, ${JSON.stringify(props)}, ${Number(frame)}, ${Number(width)}, ${Number(height)})`;
    const evalRes = await cdp.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
    if (evalRes?.exceptionDetails) {
      const desc = evalRes.exceptionDetails.exception?.description || evalRes.exceptionDetails.text || "Frame render failed";
      throw new Error(desc);
    }
    return reuse(evalRes?.result?.value, async () => {
      const { data } = await cdp.send(
        "Page.captureScreenshot",
        { format: "png", fromSurface: true, optimizeForSpeed: true },
        sessionId,
      );
      return Buffer.from(data, "base64");
    });
  };

  const close = async () => {
    await cdp.send("Target.closeTarget", { targetId }).catch(() => {});
  };

  return { prepare, captureFrame, close };
};

const acquireBrowser = async (browser) => {
  if (browser) {
    return {
      own: false,
      openWorker: browser.openWorker ?? ((url, opts) => openWorker(browser.cdp, url, opts)),
      close: async () => {},
    };
  }
  if (customBackend) {
    const b = await customBackend();
    return { own: true, openWorker: b.openWorker, close: b.close };
  }
  const b = await launchChrome();
  return { own: true, openWorker: b.openWorker, close: b.close };
};

/**
 * Renders a single PNG still frame.
 * Optionally accepts an existing `{ cdp }` browser instance (used by `npm run check` to avoid relaunching Chrome).
 */
export const renderStillFrame = async ({
  renderUrl,
  type,
  props,
  frame,
  output,
  scale = 1,
  transparent = false,
  browser = null,
  width = 1920,
  height = 1080,
}) => {
  const host = await acquireBrowser(browser);
  try {
    const worker = await host.openWorker(renderUrl, { scale, transparent, width, height });
    try {
      const meta = await worker.prepare(type, props);
      const clampedFrame = Math.min(Math.max(0, meta.durationInFrames - 1), Math.max(0, Math.round(frame)));
      const png = await worker.captureFrame(type, props, clampedFrame);
      await fsp.mkdir(path.dirname(output), { recursive: true });
      await fsp.writeFile(output, png);
    } finally {
      await worker.close();
    }
  } finally {
    if (host.own) await host.close();
  }
};

/**
 * The frame rate as ffmpeg should write it: the NTSC rates (23.976, 29.97, 59.94) as their exact fractions
 * (24000/1001…), so editors read them as those rates and don't retime the clip; whole rates as they are.
 */
export const ffmpegRate = (fps) => {
  const n = Number(fps) || 30;
  const whole = Math.round(n * 1.001);
  if (!Number.isInteger(n) && Math.abs(n - (whole * 1000) / 1001) < 0.01) return `${whole * 1000}/1001`;
  return String(Math.round(n * 1000) / 1000);
};

/**
 * A sound to go under the picture, from `at`, silence either side, exactly as long as the video: uncompressed in ProRes,
 * AAC in an MP4. Its ends are eased by a few hundredths of a second, so one cut part way through doesn't click.
 */
export const soundArgs = ({ file, at = 0, from = 0, long }, seconds, format) => {
  const plays = Math.min(long, Math.max(0.1, seconds - at));
  const ease = Math.min(plays < long - 0.01 ? 0.4 : 0.03, plays / 4);
  const delay = Math.round(at * 1000);
  return [
    "-ss", String(from), "-t", plays.toFixed(3), "-i", file,
    "-map", "0:v:0", "-map", "1:a:0",
    "-af", `aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, plays - ease).toFixed(3)}:d=${ease.toFixed(3)},adelay=${delay}|${delay},apad`,
    ...(format === "mp4" ? ["-c:a", "aac", "-b:a", "320k"] : ["-c:a", "pcm_f32le"]),
    "-t", seconds.toFixed(6),
  ];
};

/**
 * Renders a full video (ProRes 4444, ProRes 422 HQ, or H.264 MP4) with parallel Chrome workers
 * feeding ordered PNG frames into ffmpeg. Supports AbortSignal cancellation and progress callbacks.
 */
export const renderVideo = async ({
  renderUrl,
  type,
  props,
  fps: givenFps,
  durationInFrames: givenFrames,
  output,
  scale = 1,
  overlay = false,
  format = "prores", // "prores" | "mp4" | "frames" (each frame a PNG in the folder `output`, numbered from 00000.png)
  comment = "",
  signal = null,
  onProgress = () => {},
  concurrency = Math.min(8, Math.max(2, os.cpus().length - 2)),
  browser = null, // an open browser to use (a podcast video's parts share one), as for renderStillFrame
  width = 1920, // the frame's size: 1080 × 1920 for a podcast short
  height = 1080,
  sound = null, // a clip card's: { file, at, from, long }, in seconds (src/mgm/clipPlan.mjs)
}) => {
  const checkCancelled = () => {
    if (signal?.aborted) {
      const err = new Error("Export cancelled");
      err.name = "AbortError";
      throw err;
    }
  };
  checkCancelled();

  const ffmpegBin = findFfmpeg();
  const toFiles = format === "frames";
  const transparent = overlay && (format === "prores" || toFiles);

  await fsp.mkdir(toFiles ? output : path.dirname(output), { recursive: true });
  const host = await acquireBrowser(browser);
  const firstWorker = await host.openWorker(renderUrl, { scale, transparent, width, height });
  let meta;
  try {
    meta = await firstWorker.prepare(type, props);
  } catch (err) {
    await firstWorker.close();
    if (host.own) await host.close();
    throw err;
  }
  const fps = givenFps || meta.fps || 30;
  const durationInFrames = Math.max(1, givenFrames || meta.durationInFrames || Math.round((props?.durationInSeconds || 8) * fps));

  const ffArgs = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "image2pipe",
    "-vcodec",
    "png",
    "-framerate",
    ffmpegRate(fps),
    "-i",
    "-",
    ...(sound ? soundArgs(sound, durationInFrames / fps, format) : []),
  ];

  const bt709Filter = "scale=out_color_matrix=bt709:out_range=tv,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv";

  if (format === "mp4") {
    const h264 = detectH264Encoder(ffmpegBin);
    ffArgs.push("-vf", bt709Filter, "-c:v", h264);
    if (h264 === "h264_videotoolbox") {
      ffArgs.push(
        "-profile:v",
        "high",
        "-b:v",
        scale >= 2 ? "24M" : "12M",
        "-allow_sw",
        "1",
      );
    } else {
      ffArgs.push("-crf", "16", "-preset", "medium");
    }
    ffArgs.push(
      "-pix_fmt",
      "yuv420p",
      "-color_range",
      "tv",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-movflags",
      "+faststart+write_colr",
    );
  } else if (overlay) {
    ffArgs.push(
      "-vf",
      bt709Filter,
      "-c:v",
      "prores_ks",
      "-profile:v",
      "4",
      "-vendor",
      "apl0",
      "-bits_per_mb",
      "8000",
      "-pix_fmt",
      "yuva444p10le",
      "-color_range",
      "tv",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-movflags",
      "+write_colr",
    );
  } else {
    ffArgs.push(
      "-vf",
      bt709Filter,
      "-c:v",
      "prores_ks",
      "-profile:v",
      "3",
      "-vendor",
      "apl0",
      "-pix_fmt",
      "yuv422p10le",
      "-color_range",
      "tv",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-movflags",
      "+write_colr",
    );
  }

  if (comment) ffArgs.push("-metadata", `comment=${comment}`);
  ffArgs.push(output);

  // Frames as files: no ffmpeg, each PNG written where it goes.
  const ff = toFiles
    ? { stdin: { write: () => true, end: () => {}, destroy: () => {}, once: () => {}, on: () => {} }, kill: () => {}, stderr: { on: () => {} }, once: () => {} }
    : spawn(ffmpegBin, ffArgs, { stdio: ["pipe", "ignore", "pipe"] });
  ff.stdin.on("error", () => {});
  let ffErr = "";
  ff.stderr.on("data", (d) => (ffErr += String(d)));

  let ffFailed = null;
  const ffDone = toFiles ? Promise.resolve() : new Promise((resolve, reject) => {
    ff.once("error", (err) => {
      ffFailed = new Error(`ffmpeg failed to start (${err.message}). Install ffmpeg (e.g. brew install ffmpeg).`);
      reject(ffFailed);
    });
    ff.once("close", (code) => {
      if (code === 0) resolve();
      else {
        ffFailed = new Error(`ffmpeg exited ${code}: ${ffErr.trim()}`);
        reject(ffFailed);
      }
    });
  });
  ffDone.catch(() => {});

  const onAbort = () => {
    try {
      ff.kill("SIGKILL");
    } catch {}
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  const workerCount = Math.min(concurrency, Math.max(1, durationInFrames));
  const workers = [firstWorker];
  try {
    if (workerCount > 1) {
      const extra = await Promise.all(
        Array.from({ length: workerCount - 1 }, async () => {
          const w = await host.openWorker(renderUrl, { scale, transparent, width, height });
          await w.prepare(type, props);
          return w;
        }),
      );
      workers.push(...extra);
    }

    // Reorder buffer so parallel workers can render out of order while ffmpeg receives frames 0..N-1 strictly in order.
    let nextToAssign = 0;
    let nextToWrite = 0;
    let completed = 0;
    const ready = new Map();
    const MAX_BUFFER = workerCount * 3;
    let flushing = false;
    // MGM_CAPTURE_ALL=1 captures every frame, to compare with.
    const { reuse } = process.env.MGM_CAPTURE_ALL === "1" ? {} : createFrameReuse();
    let fatal = null;

    const flush = async () => {
      if (flushing) return;
      flushing = true;
      try {
        while (ready.has(nextToWrite)) {
          checkCancelled();
          const buf = ready.get(nextToWrite);
          ready.delete(nextToWrite);
          if (toFiles) await fsp.writeFile(path.join(output, `${String(nextToWrite).padStart(5, "0")}.png`), buf);
          nextToWrite++;
          if (!ff.stdin.write(buf)) {
            await new Promise((r) => ff.stdin.once("drain", r));
          }
        }
      } finally {
        flushing = false;
      }
    };

    const runWorker = async (w) => {
      while (!fatal) {
        checkCancelled();
        if (ffFailed) throw ffFailed;
        // Backpressure so we don't hoard RAM if ffmpeg lags behind Chrome
        while (ready.size >= MAX_BUFFER && !fatal) {
          checkCancelled();
          if (ffFailed) throw ffFailed;
          await new Promise((r) => setTimeout(r, 15));
        }
        const f = nextToAssign++;
        if (f >= durationInFrames) return;
        const png = await w.captureFrame(type, props, f, reuse);
        ready.set(f, png);
        completed++;
        onProgress(Math.min(0.98, completed / durationInFrames));
        await flush();
      }
    };

    await Promise.all(
      workers.map((w) =>
        runWorker(w).catch((err) => {
          if (!fatal) fatal = err;
          throw err;
        }),
      ),
    );
    await flush();
    ff.stdin.end();
    await ffDone;
    onProgress(1);
  } catch (err) {
    try {
      ff.stdin.destroy();
      ff.kill("SIGKILL");
    } catch {}
    await fsp.rm(output, { force: true, recursive: toFiles }).catch(() => {});
    throw err;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    await Promise.all(workers.map((w) => w.close()));
    if (host.own) await host.close();
  }
};

/**
 * An open browser for several renders in a row (a podcast video's parts): the desktop app's own, or Chrome.
 * Pass it as `browser` to renderVideo and renderStillFrame; close it when done.
 */
export const openRenderBrowser = async () => {
  if (customBackend) {
    const b = await customBackend();
    return { openWorker: b.openWorker, close: b.close };
  }
  const b = await launchChrome();
  return { cdp: b.cdp, openWorker: b.openWorker, close: b.close };
};
