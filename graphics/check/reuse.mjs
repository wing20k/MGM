#!/usr/bin/env node
// Checks faster exports (lib/frameReuse.mjs): frames the render page says are the same must be the same picture. Every
// frame of each test graphic is captured, and those that share a signature are compared pixel for pixel, as they'd be
// seen (colour by opacity: Chrome writes any colour for a pixel that's all but see-through). A picture that has settled
// must be the same each time on one page, but for the smoothing of letter edges. Two pages can round the edge of a shape differently, which isn't reuse's
// doing (an export without it flickers between the two), so that's counted apart. Uses the
// pictures `npm run check` makes, so run that first.
//   npm run check:reuse                 a spread of the test graphics, about three minutes
//   npm run check:reuse -- --all        all of them, about 15 minutes
//   npm run check:reuse -- --only map   those whose names start with this
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { openRenderBrowser } from "../lib/renderer.mjs";
import { FIXTURES } from "./fixtures.mjs";
import { decodePng } from "./png.mjs";

const GRAPHICS = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pictures = path.join(GRAPHICS, "..", "output", "check", "pictures");
const latest = fs.existsSync(pictures) && fs.readdirSync(pictures).sort().pop();
if (!latest) throw new Error("Run npm run check first: it makes the test pictures.");
const args = process.argv.slice(2);
const only = args.includes("--only") ? (args[args.indexOf("--only") + 1] ?? "").split(",") : null;
const todo = only ? FIXTURES.filter((f) => only.some((o) => f.name.startsWith(o))) : args.includes("--all") ? [...FIXTURES] : FIXTURES.filter((_, i) => i % 6 === 0);

execFileSync("npx", ["vite", "build"], { cwd: GRAPHICS, stdio: "ignore" });
const app = express();
app.use("/check", express.static(path.join(pictures, latest)));
app.use("/maps", express.static(path.join(GRAPHICS, "maps", "data"), { setHeaders: (res) => res.set("Access-Control-Allow-Origin", "*") }));
app.use(express.static(path.join(GRAPHICS, "dist")));
const server = await new Promise((ok) => {
  const s = app.listen(0, "127.0.0.1", () => ok(s));
});
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await openRenderBrowser();
const total = { frames: 0, same: 0, wrong: 0, most: 0, between: 0, failed: 0 };

// `most`: the biggest difference; `faulty`: more than letter edges smoothed another way after words have moved, which
// changes a few hundred pixels by up to about a third. Something missing or out of place changes many, or a few fully.
const compare = (a, b) => {
  if (a.equals(b)) return { most: 0, faulty: false };
  const [x, y] = [decodePng(a).data, decodePng(b).data];
  let most = 0;
  let pixels = 0;
  for (let i = 0; i < x.length; i += 4) {
    let d = Math.abs(x[i + 3] - y[i + 3]);
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs((x[i + c] * x[i + 3] - y[i + c] * y[i + 3]) / 255));
    if (d > 6) pixels++;
    if (d > most) most = d;
  }
  return { most: Math.round(most * 10) / 10, faulty: most > 100 || pixels > 1000 };
};

let next = 0;
const run = async () => {
  while (next < todo.length) {
    const f = todo[next++];
    const props = { ...f.props, assetBase: origin };
    try {
      // Two pages share the frames out, as an export's do: each picture is compared with the other page's too.
      const pages = await Promise.all([0, 1].map(() => browser.openWorker(`${origin}/render.html`, { scale: 1, transparent: true })));
      const first = new Map(); // signature → the first picture of it on each page
      let between = 0; // the most the two pages differ
      let same = 0;
      let wrong = 0;
      let frames = 0;
      await Promise.all(
        pages.map(async (w, k) => {
          frames = (await w.prepare(f.type, props)).durationInFrames;
          for (let n = k; n < frames; n += 2) {
            let sig = null;
            const png = await w.captureFrame(f.type, props, n, (s, take) => ((sig = s), take()));
            if (!sig) continue;
            const had = first.get(sig) ?? [];
            first.set(sig, had);
            if (had.some(Boolean)) same++;
            if (!had[k]) {
              if (had[1 - k]) between = Math.max(between, compare(had[1 - k], png).most);
              had[k] = png;
            } else {
              const { most, faulty } = compare(had[k], png);
              total.most = Math.max(total.most, most);
              if (faulty) {
                wrong++;
                if (wrong < 4) console.log(`  ${f.name} frame ${n}: differs by up to ${most}`);
              }
            }
          }
        }),
      );
      await Promise.all(pages.map((w) => w.close()));
      total.frames += frames;
      total.same += same;
      total.wrong += wrong;
      total.between = Math.max(total.between, between);
      console.log(`${wrong ? "✗" : "✓"} ${f.name}: ${Math.round((same / frames) * 100)}% of ${frames} frames can be reused${wrong ? `, ${wrong} of them wrongly` : ""}${between ? ` (the two pages differ by up to ${between})` : ""}`);
    } catch (e) {
      total.failed++;
      console.log(`✗ ${f.name} failed: ${e.message.split("\n")[0]}`);
    }
  }
};
await Promise.all([run(), run(), run(), run()]);
await browser.close();
server.close();
console.log(`\n${todo.length} graphics, ${total.frames} frames: ${Math.round((total.same / total.frames) * 100)}% can be reused, ${total.wrong} wrongly (on one page, up to ${total.most} of 255), ${total.failed} graphics failed. Between pages: up to ${total.between}.`);
process.exit(total.wrong || total.failed ? 1 : 0);
