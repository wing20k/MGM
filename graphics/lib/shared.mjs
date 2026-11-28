// Graphics shared in the Team Folder: every export's settings and the
// pictures it uses, so anyone on the team can open a graphic someone else made.
//
// On this Mac first: each export leaves a note in `queue` (<export id>.json, the exports list's entry with who made
// it). Copying up takes each note, copies its pictures into <root>/images (named by their contents, so each is stored
// once) and the entry to <root>/<yyyy-mm>/<export id>.json, then removes the note. Written as .partial and renamed, so
// a half-written file is never read. It only adds: nothing in the Team Folder is changed or deleted, and an entry already
// there is left as it is. While the Team Folder isn't mounted the notes wait, and go up the next time it is.
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

// A picture in this Mac's uploads, as props name it: /uploads/<name>, a name only (never a path).
const UPLOAD = /^\/uploads\/([A-Za-z0-9][\w.-]*)$/;

/** Every string in `v` (props are plain JSON). */
const strings = (v, out = []) => {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out));
  return out;
};
/** The uploads a graphic's props use, by name. */
export const picturesOf = (props) => [...new Set(strings(props).flatMap((s) => s.match(UPLOAD)?.[1] ?? []))];

/** The first name of whoever's using this Mac (e.g. Alex, Jordan, Sam), from their full name. */
export const firstName = (fullName) => String(fullName ?? "").trim().split(/\s+/)[0] || "";

const writeNew = async (file, data) => {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(`${file}.partial`, typeof data === "string" ? data : JSON.stringify(data, null, 2));
  await fsp.rename(`${file}.partial`, file);
};
const copyNew = async (from, to) => {
  if (fs.existsSync(to)) return false;
  await fsp.mkdir(path.dirname(to), { recursive: true });
  await fsp.copyFile(from, `${to}.partial`);
  await fsp.rename(`${to}.partial`, to);
  return true;
};

/**
 * root: the shared folder (in the Team Folder, or the dev copy's own folder in dev); available(): whether it can be reached;
 * queue: this Mac's notes of exports still to copy up; uploads: this Mac's uploads; by: who's
 * sharing (a first name); readComment(file): an export's .mov comment, or null (for finding it by the ids in it).
 */
export const sharedStore = ({ root, available, queue, uploads, by, readComment = async () => null }) => {
  const monthOf = (entry) => String(entry.createdAt ?? new Date().toISOString()).slice(0, 7);
  const fileOf = (entry) => path.join(root, monthOf(entry), `${entry.id}.json`);
  let syncing = null;

  /** Copies one export up: its pictures (missing ones are skipped, not fatal), then its entry. */
  const shareOne = async (entry) => {
    for (const name of picturesOf(entry.props)) {
      const from = path.join(uploads, name);
      if (fs.existsSync(from)) await copyNew(from, path.join(root, "images", name));
    }
    const to = fileOf(entry);
    if (!fs.existsSync(to)) await writeNew(to, entry);
  };

  // Looking up (step 4): every shared entry by export id and by the path it was saved to, read once and kept; a month
  // folder is read again only when it's changed (a new export in it).
  const months = new Map(); // folder name → { mtime, entries }
  const index = async () => {
    const byId = new Map();
    const byFile = new Map();
    if (!available()) return { byId, byFile };
    for (const m of (await fsp.readdir(root).catch(() => [])).filter((x) => /^\d{4}-\d{2}$/.test(x))) {
      const dir = path.join(root, m);
      const mtime = (await fsp.stat(dir).catch(() => null))?.mtimeMs ?? 0;
      let had = months.get(m);
      if (!had || had.mtime !== mtime) {
        const entries = [];
        for (const f of (await fsp.readdir(dir).catch(() => [])).filter((x) => x.endsWith(".json"))) {
          try {
            const e = JSON.parse(await fsp.readFile(path.join(dir, f), "utf8"));
            if (e?.id && e.type && e.props) entries.push(e);
          } catch {
            // Unreadable: skipped.
          }
        }
        had = { mtime, entries };
        months.set(m, had);
      }
      for (const e of had.entries) {
        byId.set(e.id, e);
        if (e.file) byFile.set(e.file, e);
      }
    }
    return { byId, byFile };
  };

  return {
    /** A lookup for export files (read the shared folder once, then look up as many as needed): the shared entry a
     * file came from, by the ids in its comment (any copy of it, wherever it's gone), else by the path it was saved to
     * (a file that's offline here) → the entry, or null. Its `entries` are every shared export. */
    finder: async () => {
      const none = async () => null;
      none.entries = [];
      if (!available()) return none;
      const { byId, byFile } = await index();
      const find = async (file) => {
        const ids = fs.existsSync(file) ? idsInComment(await readComment(file).catch(() => null)) : null;
        return (ids && byId.get(ids.exportId)) ?? byFile.get(file) ?? null;
      };
      find.entries = [...byId.values()]; // every shared export
      return find;
    },
    /**
     * The team list (step 8): each shared graphic once, as its newest export, newest first, without the hidden ones →
     * [{ graphicId, latest: { id, type, name, by, createdAt, file }, versions, by: whoever made its first export,
     * canHide }], or null when the shared folder can't be reached. `me`: this Mac's user's first name; `admin`: may
     * hide anyone's.
     */
    list: async ({ me, admin = false } = {}) => {
      if (!available()) return null;
      const { byId } = await index();
      const hidden = new Set((await fsp.readdir(path.join(root, ".hidden")).catch(() => [])).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)));
      const groups = new Map();
      for (const e of byId.values()) {
        const key = e.props?.graphicId ?? e.id;
        if (hidden.has(key)) continue;
        groups.set(key, [...(groups.get(key) ?? []), e]);
      }
      const at = (e) => String(e.createdAt ?? "");
      return [...groups.entries()]
        .map(([graphicId, all]) => {
          const sorted = [...all].sort((a, b) => at(b).localeCompare(at(a)));
          const latest = sorted[0];
          const first = sorted[sorted.length - 1];
          return {
            graphicId,
            latest: { id: latest.id, type: latest.type, name: latest.name, by: latest.by, createdAt: latest.createdAt, file: latest.file },
            versions: all.length,
            by: first.by,
            canHide: admin || (!!me && all.some((e) => e.by === me)),
          };
        })
        .sort((a, b) => at(b.latest).localeCompare(at(a.latest)));
    },
    /** Hides a graphic from the team list: a marker in .hidden (who and when), nothing moved or deleted, so its clips
     * still open from Resolve. → false when it can't be reached. */
    hide: async (graphicId, who) => {
      if (!available() || !/^[\w-]+$/.test(graphicId)) return false;
      const marker = path.join(root, ".hidden", `${graphicId}.json`);
      if (!fs.existsSync(marker)) await writeNew(marker, { graphicId, by: who, at: new Date().toISOString() });
      return true;
    },
    /** A shared export by its id, or null. */
    byExport: async (id) => (available() ? ((await index()).byId.get(id) ?? null) : null),
    /** Copies a shared graphic's pictures into this Mac's uploads, where they're missing, before it's opened → how many
     * couldn't be found. */
    fetchPictures: async (entry) => {
      let missing = 0;
      for (const name of picturesOf(entry.props)) {
        const to = path.join(uploads, name);
        if (fs.existsSync(to)) continue;
        const from = path.join(root, "images", name);
        if (fs.existsSync(from)) await copyNew(from, to);
        else missing++;
      }
      return missing;
    },
    /** Notes an export to be copied up (with who made it), then copies up what's waiting → how many went up. The
     * export doesn't wait for it. Never throws. */
    add: async (entry) => {
      try {
        await writeNew(path.join(queue, `${entry.id}.json`), { ...entry, by });
      } catch (e) {
        console.error(`Noting an export to share failed: ${e.message}`);
      }
      return syncAll();
    },
    /** Copies up what's waiting, if the shared folder can be reached → how many went up. One at a time. */
    sync: () => syncAll(),
    /** How many exports are waiting to go up. */
    waiting: async () => (await fsp.readdir(queue).catch(() => [])).filter((f) => f.endsWith(".json")).length,
  };

  async function syncAll() {
    if (syncing) return syncing;
    syncing = (async () => {
      let done = 0;
      if (!available()) return done;
      for (const f of (await fsp.readdir(queue).catch(() => [])).filter((x) => x.endsWith(".json"))) {
        const note = path.join(queue, f);
        try {
          const entry = JSON.parse(await fsp.readFile(note, "utf8"));
          await shareOne(entry);
          await fsp.rm(note, { force: true });
          done++;
        } catch (e) {
          // Left for next time (Team Folder went offline mid-copy, say).
          console.error(`Sharing ${f} failed: ${e.message}`);
        }
      }
      return done;
    })();
    try {
      return await syncing;
    } finally {
      syncing = null;
    }
  }
};

/** The graphic and export ids an export carries in its comment ("Made with Remotion …; mgm graphic=… export=…"), or
 * null when it has none (made before shared graphics, or not by the app). */
export const idsInComment = (comment) => {
  const m = String(comment ?? "").match(/mgm graphic=([\w-]*) export=([\w-]+)/);
  return m ? { graphicId: m[1] || null, exportId: m[2] } : null;
};

/** Empties a dev copy's shared folder and its queue of exports still to share (clearing test graphics). Only
 * for a folder inside the dev copy's own data folder: the server checks that too, and never touches the Team Folder. */
export const clearDevShared = async ({ root, queue, dataDir }) => {
  const inside = (p) => {
    const rel = path.relative(path.resolve(dataDir), path.resolve(p));
    return rel && !rel.startsWith("..") && !path.isAbsolute(rel);
  };
  if (!inside(root) || !inside(queue)) throw new Error("Only the dev copy's own shared folder can be cleared.");
  let gone = 0;
  for (const dir of [root, queue]) {
    for (const f of await fsp.readdir(dir).catch(() => [])) {
      await fsp.rm(path.join(dir, f), { recursive: true, force: true });
      gone++;
    }
  }
  return gone;
};
