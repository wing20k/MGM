// A presentation (.pptx, .key or .pdf) → one PNG per slide, for full-screen
// slides. Keynote turns the deck into a PDF (PowerPoint's scripting stalls on
// a file-access prompt), then macOS's PDFKit draws each page at full width.
// Results are cached by file hash, so reopening a deck is instant. Decks with
// builds also give every build step as a page (see `deckImages`).
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { hasBuilds } from "./pptx.mjs";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const WIDTH = 2400; // the slide area is ~1600 px wide at 1080p; extra for sharpness

// Keynote's own "open" command returns nothing for some PowerPoint files even
// though the import works, so the deck is opened like a double-click and the
// script waits for the document (named after the file) to appear. It exports
// the slides, and/or every build step as its own page ("all stages"); an empty
// path skips that export.
const EXPORT_PDF = `
on run argv
  set docName to item 1 of argv
  tell application "Keynote"
    repeat 180 times
      if exists document docName then exit repeat
      delay 1
    end repeat
    set d to document docName
    if item 2 of argv is not "" then export d to POSIX file (item 2 of argv) as PDF with properties {PDF image quality:Best}
    if item 3 of argv is not "" then export d to POSIX file (item 3 of argv) as PDF with properties {PDF image quality:Best, all stages:true}
    close d saving no
  end tell
end run`;

const toPdf = async (src, pdf, stepsPdf) => {
  await run("open", ["-g", "-a", "Keynote", src]);
  try {
    await run("osascript", ["-e", EXPORT_PDF, path.parse(src).name, pdf ?? "", stepsPdf ?? ""], { timeout: 300_000 });
  } catch (err) {
    throw new Error(keynoteError(String(err.stderr || err.message).trim()));
  }
};

/**
 * What to tell the team when Keynote fails. Open a long time, it can stop answering about its documents ("doesn't
 * understand the exists message", -1708, 26 Nov 2026) while still running; quitting it fixes that.
 */
export const keynoteError = (detail) =>
  /\(-1708\)/.test(detail)
    ? `Keynote has stopped responding to the app (this can happen when it's been open a long time). Quit Keynote (⌘Q), then import the deck again: the app opens Keynote itself. (${detail})`
    : `Keynote couldn't convert the deck: ${detail}`;

const pages = async (pdf, outDir, prefix) => {
  const { stdout } = await run("osascript", ["-l", "JavaScript", path.join(here, "pdf-pages.js"), pdf, outDir, prefix, String(WIDTH)]);
  return Array.from({ length: Number(stdout.trim()) }, (_, i) => ({ n: i + 1, url: `/uploads/${prefix}-${i + 1}.png` }));
};

let queue = Promise.resolve(); // one conversion at a time: Keynote is a single app

/**
 * → { slides, steps }. `steps` is every build step as a page, in deck order
 * (a slide's last step looks the same as the slide), or [] when nothing in the
 * deck builds. PDFs have no builds. A .pptx is checked for animations first, so
 * decks without them only go through Keynote once; a Keynote or old .ppt deck
 * can't be checked, so its steps are always exported.
 */
export const deckImages = (buffer, ext, outDir) => {
  const job = queue.then(async () => {
    const hash = crypto.createHash("sha1").update(buffer).digest("hex").slice(0, 12);
    const index = path.join(outDir, `deck-${hash}.json`);
    const stepsIndex = path.join(outDir, `deck-${hash}-steps.json`);
    const read = async (p) => (fs.existsSync(p) ? JSON.parse(await fsp.readFile(p, "utf8")) : null);
    let slides = await read(index);
    let steps = ext === ".pdf" ? [] : await read(stepsIndex);
    if (steps === null && ext === ".pptx" && !(await hasBuilds(buffer).catch(() => true))) steps = [];
    if (slides && steps) return { slides, steps };

    const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "mgm-deck-"));
    try {
      const src = path.join(tmp, `mgm-deck-${hash}${ext}`); // unique Keynote document name
      await fsp.writeFile(src, buffer);
      let pdf = src;
      const stepsPdf = steps ? null : path.join(tmp, "steps.pdf");
      if (ext !== ".pdf") {
        pdf = slides ? null : path.join(tmp, "deck.pdf");
        await toPdf(src, pdf, stepsPdf);
      }
      if (!slides) {
        slides = await pages(pdf, outDir, `deck-${hash}`);
        await fsp.writeFile(index, JSON.stringify(slides));
      }
      if (!steps) {
        steps = await pages(stepsPdf, outDir, `deck-${hash}-step`);
        // As many steps as slides: nothing builds, so the step images aren't needed.
        if (steps.length <= slides.length) {
          for (const s of steps) await fsp.rm(path.join(outDir, path.basename(s.url)), { force: true });
          steps = [];
        }
        await fsp.writeFile(stepsIndex, JSON.stringify(steps));
      }
      return { slides, steps };
    } finally {
      await fsp.rm(tmp, { recursive: true, force: true });
    }
  });
  queue = job.catch(() => {});
  return job;
};
