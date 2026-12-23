// Tidies this Mac's uploads folder, which otherwise only grows (slide images,
// dropped pictures, preview stills and deck pages). Run once when the app starts,
// before any page can be holding an unsaved graphic.
//
// A file is kept if any of these holds:
//  - a saved export (library/*.json) mentions it, so Open and Retry still work, or the copy kept of one after it left
//    the list (made/*.json, for Edit in Motion Graphics Maker in Resolve; kept a year);
//  - one of this Mac's own templates mentions it, including replaced and deleted ones
//    in .history: they use the picture here (only Team templates keep their own copies);
//  - the work in progress (draft.json) mentions it, as it comes back when the app opens;
//  - a podcast project (podcasts/*.json, removed ones too) mentions it: an episode's picture;
//  - a script's saved set (sets/*.json, removed ones too) mentions it;
//  - it belongs to a deck in Recent decks (deck-<hash>…, the same hash as the
//    copy in decks/), so reopening one stays instant;
//  - it was written in the last KEEP_DAYS days, which covers a graphic still
//    being worked on, or a page left open across an update;
//  - its name isn't one the app makes (left alone, whatever it is).
// Only the app's own copies are removed; exported files are never touched.
import fsp from "node:fs/promises";
import path from "node:path";

const KEEP_DAYS = 14;
const OURS = /^(?:[a-f0-9]{12}\.(?:png|jpe?g|webp|svg|wav|mp3|m4a|flac)|deck-[a-f0-9]{12}(?:-step)?-\d+\.png|deck-[a-f0-9]{12}(?:-steps)?\.json)$/i;
const DECK = /^deck-([a-f0-9]{12})/i;

/** Every .json file under `dir`, at any depth. No folder yet means none. */
const jsonFiles = async (dir) => {
  const entries = await fsp.readdir(dir, { withFileTypes: true }).catch((err) => {
    if (err.code === "ENOENT") return [];
    throw err;
  });
  const out = [];
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await jsonFiles(p)));
    else if (e.name.endsWith(".json")) out.push(p);
  }
  return out;
};

/** → { removed, bytes } (or what would go, with dryRun). */
export const pruneUploads = async ({ uploads, library, made, templates, draft, podcasts = null, sets = null, recentDecks, now = Date.now(), dryRun = false }) => {
  // If the saved exports, templates or draft can't be read, nothing can be known to be unused: stop.
  const used = new Set();
  const noFile = (err) => {
    if (err.code === "ENOENT") return "";
    throw err;
  };
  for (const f of [...(await jsonFiles(library)), ...(made ? await jsonFiles(made) : []), ...(await jsonFiles(templates)), ...(podcasts ? await jsonFiles(podcasts) : []), ...(sets ? await jsonFiles(sets) : []), draft]) {
    const text = await fsp.readFile(f, "utf8").catch(noFile);
    for (const m of text.matchAll(/\/uploads\/([\w.-]+)/g)) used.add(m[1]);
  }
  const decks = new Set(recentDecks.map((d) => String(d.file ?? "").slice(0, 12)));
  const cutoff = now - KEEP_DAYS * 24 * 3600 * 1000;

  let removed = 0;
  let bytes = 0;
  for (const name of await fsp.readdir(uploads)) {
    if (!OURS.test(name) || used.has(name)) continue;
    const deck = name.match(DECK);
    if (deck && decks.has(deck[1])) continue;
    const file = path.join(uploads, name);
    const st = await fsp.stat(file).catch(() => null);
    if (!st?.isFile() || st.mtimeMs > cutoff) continue;
    if (!dryRun) await fsp.rm(file, { force: true });
    removed++;
    bytes += st.size;
  }
  return { removed, bytes };
};
