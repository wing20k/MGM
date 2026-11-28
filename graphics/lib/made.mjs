// What each export was made from (21 Nov 2026), for Edit in Motion Graphics Maker in Resolve: the exports list's entry
// for it (library/<id>.json) or, once that's been removed or the list cleared, the copy kept here (made/<id>.json). The
// copies go after a year; their pictures are kept as long as they are (prune-uploads.mjs). Only settings, on this Mac.
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const KEEP_DAYS = 365;

const readJson = async (file) => JSON.parse(await fsp.readFile(file, "utf8"));
const jsonIn = async (dir) => (await fsp.readdir(dir).catch(() => [])).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, f));

/** The request Resolve's script leaves (a first line, then a file a line), or null if there isn't one or it's old. */
export const readEditRequest = async (file, now = Date.now()) => {
  let text;
  try {
    const stat = await fsp.stat(file);
    text = await fsp.readFile(file, "utf8");
    await fsp.rm(file, { force: true });
    // One left from long ago (the app wasn't running, and was opened another way much later) is ignored.
    if (now - stat.mtimeMs > 10 * 60 * 1000) return null;
  } catch {
    return null;
  }
  const [head, ...lines] = text.split("\n");
  if (head.trim() !== "mgm-edit-request") return null;
  return lines.map((l) => l.trim()).filter(Boolean);
};

/**
 * The export made as the first of `files` that the app made on this Mac: { entry, from: "list" | "kept" }, or null.
 * The list's own entry first; else the kept copy.
 */
export const findMade = async (files, { library, made }) => {
  const byFile = async (dir) => {
    const out = new Map();
    for (const f of await jsonIn(dir)) {
      const e = await readJson(f).catch(() => null);
      if (e?.file && e.type && e.props) out.set(e.file, e);
    }
    return out;
  };
  const listed = await byFile(library);
  const kept = await byFile(made);
  for (const f of files) {
    if (listed.has(f)) return { entry: listed.get(f), from: "list" };
    if (kept.has(f)) return { entry: kept.get(f), from: "kept" };
  }
  return null;
};

/** Every graphic this Mac made, by file, read once: the exports list's first, then the kept copies (as findMade).
 * The lookup's `entries` are all of them. */
export const madeIndex = async ({ library, made }) => {
  const out = new Map();
  for (const dir of [made, library]) {
    for (const f of await jsonIn(dir)) {
      const e = await readJson(f).catch(() => null);
      if (e?.file && e.type && e.props) out.set(e.file, e);
    }
  }
  const find = (file) => out.get(file) ?? null;
  find.entries = [...out.values()]; // all of them (the timeline check looks for a graphic's other exports)
  return find;
};

/** Keeps a copy of a finished export's entry. */
export const keepMade = async (made, entry) => {
  await fsp.mkdir(made, { recursive: true });
  const file = path.join(made, `${entry.id}.json`);
  await fsp.writeFile(`${file}.tmp`, JSON.stringify(entry, null, 2));
  await fsp.rename(`${file}.tmp`, file);
};

/** Removes kept copies more than a year old. → how many went. */
export const tidyMade = async (made, now = Date.now()) => {
  if (!fs.existsSync(made)) return 0;
  let gone = 0;
  for (const f of await jsonIn(made)) {
    const stat = await fsp.stat(f).catch(() => null);
    if (stat && now - stat.mtimeMs > KEEP_DAYS * 86400e3) {
      await fsp.rm(f, { force: true });
      gone++;
    }
  }
  return gone;
};
