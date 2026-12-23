#!/usr/bin/env node
// Pixel-diff export check using our MIT Chrome renderer (zero Remotion dependency).
//   npm run check                compare with HEAD if src/ has changes, otherwise with main
//   npm run check -- <ref>       compare with a commit, branch or tag
//   npm run check -- --only text,quote
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { launchChrome, renderStillFrame } from "../lib/renderer.mjs";
import { decodePng, encodePng } from "./png.mjs";
import { FIXTURES, MOMENTS } from "./fixtures.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const GRAPHICS = path.dirname(here);
const REPO = path.dirname(GRAPHICS);
const OUT = path.join(REPO, "output", "check");
const PICTURES_VERSION = 2;
const TINY_PIXELS = 20;
const TINY_LEVELS = 8;
const isTiny = (x) => x.pixels <= TINY_PIXELS && x.most <= TINY_LEVELS;

const git = (...args) => execFileSync("git", args, { cwd: REPO, encoding: "utf8" }).trim();

const args = process.argv.slice(2);
const onlyAt = args.indexOf("--only");
const only = onlyAt >= 0 ? (args[onlyAt + 1] ?? "").split(",").filter(Boolean) : [];
const refArg = args.find((a, i) => !a.startsWith("--") && !(onlyAt >= 0 && i === onlyAt + 1));
const hasCommits = (() => {
  try {
    git("rev-parse", "--verify", "HEAD");
    return true;
  } catch {
    return false;
  }
})();

const fixtures = FIXTURES.filter((f) => !only.length || only.some((o) => f.name.startsWith(o)));
if (!fixtures.length) {
  console.error(`No test graphics start with ${only.join(", ")}.`);
  process.exit(1);
}

/* ---------------- test pictures ---------------- */

const makePicture = (w, h, hue) => {
  const data = new Uint8Array(w * h * 4);
  const cx = w * 0.62;
  const cy = h * 0.4;
  const r = Math.min(w, h) * 0.22;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const t = x / w;
      const s = y / h;
      let rr = 40 + 160 * t;
      let gg = 40 + 120 * s;
      let bb = 60 + hue * (1 - t);
      if (x % 100 < 3 || y % 100 < 3) rr = gg = bb = 235;
      const d = Math.hypot(x - cx, y - cy);
      if (Math.abs(d - r) < 12) [rr, gg, bb] = [250, 200, 40];
      data[i] = rr;
      data[i + 1] = gg;
      data[i + 2] = bb;
      data[i + 3] = 255;
    }
  }
  return encodePng({ width: w, height: h, data });
};

const makeCode = (n = 29, cell = 20) => {
  const w = n * cell;
  const data = new Uint8Array(w * w * 4).fill(255);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const finder = (x, y) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);
  const finderOn = (x, y) => {
    const [fx, fy] = x < 7 && y < 7 ? [0, 0] : x >= n - 7 ? [n - 7, 0] : [0, n - 7];
    const d = Math.max(Math.abs(x - fx - 3), Math.abs(y - fy - 3));
    return d !== 2;
  };
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const on = finder(x, y) ? finderOn(x, y) : rand() < 0.5;
      if (!on) continue;
      for (let yy = 0; yy < cell; yy++)
        for (let xx = 0; xx < cell; xx++) {
          const i = ((y * cell + yy) * w + x * cell + xx) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
    }
  return encodePng({ width: w, height: w, data });
};

const makeLogo = (w = 1200, h = 400) => {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inBlock = (x > 40 && x < 360 && y > 40 && y < 360) || (x > 420 && x < 1160 && ((y > 80 && y < 160) || (y > 240 && y < 320)));
      if (!inBlock) continue;
      data[i] = 0;
      data[i + 1] = 60 + (x % 120);
      data[i + 2] = 100;
      data[i + 3] = 255;
    }
  return encodePng({ width: w, height: h, data });
};

const PICTURES = { landscape: [1600, 900, 160], portrait: [900, 1200, 60], square: [1000, 1000, 220], wide: [2400, 800, 120] };
const picturesDir = path.join(OUT, "pictures", `v${PICTURES_VERSION}`);
for (const [name, make] of Object.entries({
  ...Object.fromEntries(Object.entries(PICTURES).map(([n, [w, h, hue]]) => [n, () => makePicture(w, h, hue)])),
  code: () => makeCode(),
  logo: () => makeLogo(),
})) {
  const file = path.join(picturesDir, `${name}.png`);
  if (!fs.existsSync(file)) {
    await fsp.mkdir(picturesDir, { recursive: true });
    await fsp.writeFile(file, make());
  }
}

const SVGS = {
  apple: `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg"><path fill="#d42" d="M48 30c-10-8-34-6-34 22 0 20 14 36 24 36 5 0 7-2 10-2s5 2 10 2c10 0 24-16 24-36 0-28-24-30-34-22z"/><path fill="#3a3" d="M50 28c2-12 10-18 20-18-2 10-8 16-20 18z"/></svg>`,
  icon: `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg"><path fill="#404040" d="M20 14h56v68H20zM26 20v56h44V20zM34 30h28v4H34zM34 44h28v4H34zM34 58h20v4H34z"/></svg>`,
  bulb: `<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg"><circle cx="48" cy="40" r="26" fill="#fc3"/><rect x="36" y="66" width="24" height="16" rx="4" fill="#666"/></svg>`,
};
for (const [name, svg] of Object.entries(SVGS)) {
  const file = path.join(picturesDir, `${name}.svg`);
  if (!fs.existsSync(file)) await fsp.writeFile(file, svg);
}

const frameFile = (dir, f, moment) => path.join(dir, `${f.name}@${moment}.png`);

const renderAll = async (label, tree, dir) => {
  await fsp.mkdir(dir, { recursive: true });
  const todo = fixtures.filter((f) => MOMENTS.some((m) => !fs.existsSync(frameFile(dir, f, m))));
  if (!todo.length) return console.log(`${label}: already rendered.`);

  // Build render harness with Vite
  execFileSync("npx", ["vite", "build"], { cwd: path.join(tree, "graphics"), stdio: "inherit" });
  const app = express();
  app.use("/check", express.static(picturesDir));
  app.use("/maps", express.static(path.join(tree, "graphics", "maps", "data"), { setHeaders: (res) => res.set("Access-Control-Allow-Origin", "*") }));
  app.use(express.static(path.join(tree, "graphics", "dist")));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const renderUrl = `${origin}/render.html`;
  const browser = await launchChrome();
  try {
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const f = todo[next++];
        const inputProps = { ...f.props, assetBase: origin };
        try {
          const totalFrames = Math.max(1, Math.round((inputProps.durationInSeconds ?? 8) * (inputProps.fps ?? 30)));
          for (const m of MOMENTS) {
            const frame = Math.min(totalFrames - 1, Math.round(m * (totalFrames - 1)));
            await renderStillFrame({ renderUrl, type: f.type, props: inputProps, frame, output: frameFile(dir, f, m), transparent: true, browser });
          }
          console.log(`${label}: ${f.name}`);
        } catch (err) {
          await fsp.writeFile(path.join(dir, `${f.name}.error.txt`), String(err?.stack ?? err));
          console.log(`${label}: ${f.name} failed (${String(err?.message ?? err).split("\n")[0]})`);
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  } finally {
    await browser.close();
    server.close();
  }
};

if (!hasCommits) {
  console.log(`Smoke-rendering ${fixtures.length} fixtures (no git commits yet to compare against).`);
  const outDir = path.join(OUT, "smoke");
  await fsp.rm(outDir, { recursive: true, force: true });
  await renderAll("Smoke", REPO, outDir);
  const failed = fixtures.filter((f) => fs.existsSync(path.join(outDir, `${f.name}.error.txt`)));
  if (failed.length) {
    console.error(`\n${failed.length} fixture(s) failed to render.`);
    process.exit(1);
  }
  console.log(`\nAll ${fixtures.length} fixtures rendered cleanly.`);
  process.exit(0);
}

const changed = git("status", "--porcelain", "--", "graphics/src") !== "";
const ref = refArg ?? (changed ? "HEAD" : "main");
const sha = git("rev-parse", "--verify", `${ref}^{commit}`);
const key = crypto.createHash("sha1").update(await fsp.readFile(path.join(here, "fixtures.mjs"))).update(String(PICTURES_VERSION)).digest("hex").slice(0, 8);
const beforeDir = path.join(OUT, "cache", `${sha.slice(0, 12)}-${key}`);
const tree = path.join(os.tmpdir(), `mgm-check-${sha.slice(0, 12)}`);
if (fixtures.some((f) => MOMENTS.some((m) => !fs.existsSync(frameFile(beforeDir, f, m))))) {
  if (fs.existsSync(tree)) git("worktree", "remove", "--force", tree);
  git("worktree", "add", "--detach", tree, sha);
  try {
    await fsp.symlink(path.join(GRAPHICS, "node_modules"), path.join(tree, "graphics", "node_modules"));
    await renderAll("Before", tree, beforeDir);
  } finally {
    git("worktree", "remove", "--force", tree);
  }
}

const afterDir = path.join(OUT, "after");
await fsp.rm(afterDir, { recursive: true, force: true });
await renderAll("After", REPO, afterDir);

const diffDir = path.join(OUT, "differences");
await fsp.rm(diffDir, { recursive: true, force: true });
await fsp.mkdir(diffDir, { recursive: true });
let differs = 0;
const newer = [];
for (const f of fixtures) {
  const drawn = (dir) => MOMENTS.every((m) => fs.existsSync(frameFile(dir, f, m)));
  if (!drawn(afterDir)) {
    differs++;
    console.log(`  ${f.name}: couldn't be drawn (${path.join(afterDir, `${f.name}.error.txt`)})`);
    continue;
  }
  // A graphic the older version doesn't have: nothing to compare with, so look at its pictures.
  if (!drawn(beforeDir)) {
    newer.push(f.name);
    continue;
  }
  for (const m of MOMENTS) {
    const aBuf = await fsp.readFile(frameFile(beforeDir, f, m));
    const bBuf = await fsp.readFile(frameFile(afterDir, f, m));
    if (aBuf.equals(bBuf)) continue;
    const a = decodePng(aBuf);
    const b = decodePng(bBuf);
    let pixels = 0;
    let most = 0;
    for (let i = 0; i < a.width * a.height; i++) {
      let d = 0;
      for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a.data[i * 4 + c] - b.data[i * 4 + c]));
      if (d) {
        pixels++;
        most = Math.max(most, d);
      }
    }
    if (pixels && !isTiny({ pixels, most })) {
      differs++;
      console.log(`  ${f.name}@${m}: ${pixels} pixels differ (max ${most})`);
    }
  }
}
if (newer.length) console.log(`\nNew, with nothing to compare: ${newer.join(", ")}. Their pictures are in ${afterDir}.`);
console.log(differs ? `\n${differs} frame(s) differ.` : `\nAll ${fixtures.length - newer.length} fixtures match pixel for pixel.`);
process.exit(differs ? 1 : 0);
