// In-house MIT renderer: drives installed Google Chrome / Chromium over native WebSocket CDP
// in parallel worker tabs and pipes lossless PNG frames directly into ffmpeg.
// Supports ProRes 4444 (alpha), ProRes 422 HQ, H.264 MP4, and single PNG stills — zero Remotion dependency.
import { spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const CHROME_CANDIDATES = [
  process.env.MGM_CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
].filter(Boolean);

const FFMPEG_CANDIDATES = [
  process.env.MGM_FFMPEG,
  "/opt/homebrew/bin/ffmpeg",
  "/usr/local/bin/ffmpeg",
  "ffmpeg",
].filter(Boolean);

const FFPROBE_CANDIDATES = [
  process.env.MGM_FFPROBE,
  "/opt/homebrew/bin/ffprobe",
  "/usr/local/bin/ffprobe",
  "ffprobe",
].filter(Boolean);

export const findChrome = () => {
  for (const p of CHROME_CANDIDATES) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
};

export const findFfmpeg = () => {
  for (const p of FFMPEG_CANDIDATES) {
    if (!p) continue;
    if (p === "ffmpeg" || fs.existsSync(p)) return p;
  }
  return "ffmpeg";
};

export const findFfprobe = () => {
  for (const p of FFPROBE_CANDIDATES) {
    if (!p) continue;
    if (p === "ffprobe" || fs.existsSync(p)) return p;
  }
  return "ffprobe";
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

  return { cdp, close };
};

/** Opens one worker tab navigated to `/render.html`, sized to 1920x1080 at `scale` (1 = 1080p, 2 = 4K). */
const openWorker = async (cdp, renderUrl, { scale = 1, transparent = false }) => {
  // Give each worker its own headless window so Chrome's compositor ticks every worker in parallel.
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank", newWindow: true });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  await cdp.send("Page.enable", {}, sessionId);
  await cdp.send("Runtime.enable", {}, sessionId);
  await cdp.send(
    "Emulation.setDeviceMetricsOverride",
    { width: 1920, height: 1080, deviceScaleFactor: scale, mobile: false },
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

  const captureFrame = async (type, props, frame) => {
    const expr = isPrepared
      ? `window.__MGM_RENDER_FRAME__(${Number(frame)}, 1920, 1080)`
      : `window.__MGM_RENDER__(${JSON.stringify(type)}, ${JSON.stringify(props)}, ${Number(frame)}, 1920, 1080)`;
    const evalRes = await cdp.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
    if (evalRes?.exceptionDetails) {
      const desc = evalRes.exceptionDetails.exception?.description || evalRes.exceptionDetails.text || "Frame render failed";
      throw new Error(desc);
    }
    const { data } = await cdp.send(
      "Page.captureScreenshot",
      { format: "png", fromSurface: true, optimizeForSpeed: true },
      sessionId,
    );
    return Buffer.from(data, "base64");
  };

  const close = async () => {
    await cdp.send("Target.closeTarget", { targetId }).catch(() => {});
  };

  return { prepare, captureFrame, close };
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
}) => {
  const own = !browser;
  const chrome = browser ?? (await launchChrome());
  try {
    const worker = await openWorker(chrome.cdp, renderUrl, { scale, transparent });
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
    if (own) await chrome.close();
  }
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
  format = "prores", // "prores" | "mp4"
  comment = "",
  signal = null,
  onProgress = () => {},
  concurrency = Math.min(8, Math.max(2, os.cpus().length - 2)),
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
  const transparent = overlay && format === "prores";

  await fsp.mkdir(path.dirname(output), { recursive: true });
  const chrome = await launchChrome();
  const firstWorker = await openWorker(chrome.cdp, renderUrl, { scale, transparent });
  let meta;
  try {
    meta = await firstWorker.prepare(type, props);
  } catch (err) {
    await firstWorker.close();
    await chrome.close();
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
    String(fps),
    "-i",
    "-",
  ];

  const bt709Filter = "scale=out_color_matrix=bt709:out_range=tv,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv";

  if (format === "mp4") {
    ffArgs.push(
      "-vf",
      bt709Filter,
      "-c:v",
      "libx264",
      "-crf",
      "16",
      "-preset",
      "medium",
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

  const ff = spawn(ffmpegBin, ffArgs, { stdio: ["pipe", "ignore", "pipe"] });
  let ffErr = "";
  ff.stderr.on("data", (d) => (ffErr += String(d)));

  const ffDone = new Promise((resolve, reject) => {
    ff.once("error", (err) => reject(new Error(`ffmpeg failed to start (${err.message}). Install ffmpeg (e.g. brew install ffmpeg).`)));
    ff.once("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${ffErr.trim()}`))));
  });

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
          const w = await openWorker(chrome.cdp, renderUrl, { scale, transparent });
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
    let fatal = null;

    const flush = async () => {
      if (flushing) return;
      flushing = true;
      try {
        while (ready.has(nextToWrite)) {
          checkCancelled();
          const buf = ready.get(nextToWrite);
          ready.delete(nextToWrite);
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
        // Backpressure so we don't hoard RAM if ffmpeg lags behind Chrome
        while (ready.size >= MAX_BUFFER && !fatal) {
          checkCancelled();
          await new Promise((r) => setTimeout(r, 15));
        }
        const f = nextToAssign++;
        if (f >= durationInFrames) return;
        const png = await w.captureFrame(type, props, f);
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
    await fsp.rm(output, { force: true }).catch(() => {});
    throw err;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    await Promise.all(workers.map((w) => w.close()));
    await chrome.close();
  }
};
