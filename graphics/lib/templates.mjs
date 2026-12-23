// Templates: a graphic's settings saved under a name, as a starting point.
// "Mine" are in this machine's data folder; "Team" are in the configured shared Team Folder. Each
// template is its own JSON file (<root>/<type>/<id>.json), so two people saving
// at once never write the same file. Replaced and deleted templates move to
// <root>/.history instead of going permanently.
// Pictures (/uploads/… in the props) are copied into <root>/images, so a team
// template opens on any Mac, and copied back into this Mac's uploads on use.
// Each template's preview picture is <id>.thumb.png beside its file.
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const ID = /^[a-z0-9-]+$/;
// Any picture (or clip card's sound) in the uploads: dropped or chosen (<hash>.png, .svg, .gif…) and slides from a deck
// (deck-<hash>-3.png, deck-<hash>-step-3.png). Names only, never a path.
const IMAGE = /^\/uploads\/((?:deck-)?[a-f0-9]+(?:-step)?(?:-\d+)?\.(?:png|jpe?g|webp|gif|svg|wav|mp3|m4a|flac))$/i;

// A deleted template in .history: <id>-<when>-deleted.json.
const DELETED = /^([a-z0-9-]+)-(\d+)-deleted\.json$/;
const newId = () => `${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;

/** Every string in `v` passed through `f` (props are plain JSON). */
const mapStrings = (v, f) =>
  typeof v === "string" ? f(v) : Array.isArray(v) ? v.map((x) => mapStrings(x, f)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapStrings(x, f)])) : v;

const collectImages = (props) => {
  const found = new Set();
  mapStrings(props, (s) => {
    const m = s.match(IMAGE);
    if (m) found.add(m[1]);
    return s;
  });
  return [...found];
};

/** Writes as .partial, then renames, so a half-written file is never read. */
const writeJson = async (file, data) => {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(`${file}.partial`, JSON.stringify(data, null, 2));
  await fsp.rename(`${file}.partial`, file);
};

const readAll = async (root, scope) => {
  if (!fs.existsSync(root)) return [];
  const out = [];
  for (const type of await fsp.readdir(root)) {
    if (type.startsWith(".") || type === "images") continue;
    const dir = path.join(root, type);
    if (!(await fsp.stat(dir)).isDirectory()) continue;
    for (const f of await fsp.readdir(dir)) {
      if (!f.endsWith(".json")) continue;
      try {
        out.push({ ...JSON.parse(await fsp.readFile(path.join(dir, f), "utf8")), scope });
      } catch {} // half-copied or broken: skip it
    }
  }
  return out;
};

/** "Name", "Name v2"… : the first free one. */
const nextVersionName = (name, taken) => {
  const base = name.replace(/\s+v\d+$/i, "");
  for (let n = 2; ; n++) if (!taken.has(`${base} v${n}`.toLowerCase())) return `${base} v${n}`;
};

/**
 * mine: this machine's folder. team: the shared Team Folder (or null when unset/offline).
 * uploads: this machine's uploads folder. user: { id, name }.
 */
export const templateStore = ({ mine, team, teamAvailable, uploads, user, isAdmin }) => {
  const rootOf = (scope) => (scope === "team" ? team : mine);
  const usable = (scope) => scope === "mine" || teamAvailable();
  const fileOf = (t) => path.join(rootOf(t.scope), t.type, `${t.id}.json`);
  const thumbOf = (t) => path.join(rootOf(t.scope), t.type, `${t.id}.thumb.png`);
  const keep = async (t, why) => {
    const root = rootOf(t.scope);
    const to = path.join(root, ".history", `${t.id}-${Date.now()}-${why}.json`);
    await fsp.mkdir(path.dirname(to), { recursive: true });
    await fsp.rename(fileOf(t), to);
    // Its picture goes with it, so a replacement never shows the old one.
    if (fs.existsSync(thumbOf(t))) await fsp.rename(thumbOf(t), to.replace(/\.json$/, ".thumb.png"));
  };
  /** One template by id: looks for <type>/<id>.json, reading only that file (not every template). */
  // Your own, or anyone's with the admin setting (Mine are always yours).
  const mayChange = async (t) => t.scope === "mine" || t.owner === user.id || (await isAdmin());
  const find = async (scope, id) => {
    if (!ID.test(id)) return undefined;
    const root = rootOf(scope);
    if (!fs.existsSync(root)) return undefined;
    for (const type of await fsp.readdir(root)) {
      if (type.startsWith(".") || type === "images") continue;
      const file = path.join(root, type, `${id}.json`);
      if (!fs.existsSync(file)) continue;
      try {
        const t = { ...JSON.parse(await fsp.readFile(file, "utf8")), scope };
        if (t.id === id) return t;
      } catch {} // half-copied or broken: as if it weren't there, as in the list
    }
    return undefined;
  };

  return {
    list: async () => {
      // The share can drop at any moment: then it's as if it weren't mounted.
      const shared = usable("team") ? await readAll(team, "team").catch(() => null) : null;
      return {
        templates: [...(await readAll(mine, "mine")), ...(shared ?? [])].map((t) => ({
          ...t,
          thumb: fs.existsSync(thumbOf(t)),
        })),
        teamAvailable: shared !== null,
        user,
        admin: await isAdmin(),
      };
    },

    /**
     * Saves a template. If one of that type, scope and folder has the name, gives
     * back { exists } unless `mode` is "replace" (it takes the old one's place,
     * the old one kept in .history) or "version" (saved as "Name v2"…).
     */
    save: async ({ type, name, folder = "", scope, includesText, props, mode }) => {
      if (!["mine", "team"].includes(scope)) throw new Error("Choose Team or Mine.");
      if (!usable(scope)) throw new Error("Team folder isn't available, so team templates can't be saved.");
      name = String(name ?? "").trim();
      folder = String(folder ?? "").trim();
      if (!name) throw new Error("Give the template a name.");
      const all = (await readAll(rootOf(scope), scope)).filter((t) => t.type === type && (t.folder ?? "") === folder);
      const same = all.find((t) => t.name.toLowerCase() === name.toLowerCase());
      if (same && !mode) return { exists: { name: same.name, ownerName: same.ownerName, folder } };
      if (same && mode === "version") name = nextVersionName(name, new Set(all.map((t) => t.name.toLowerCase())));

      // Pictures go with a team template.
      if (scope === "team") {
        const images = path.join(team, "images");
        await fsp.mkdir(images, { recursive: true });
        for (const f of collectImages(props)) {
          const to = path.join(images, f);
          if (!fs.existsSync(to) && fs.existsSync(path.join(uploads, f))) {
            await fsp.copyFile(path.join(uploads, f), `${to}.partial`);
            await fsp.rename(`${to}.partial`, to);
          }
        }
      }
      const now = new Date().toISOString();
      const t = {
        id: same && mode === "replace" ? same.id : newId(),
        type,
        name,
        folder,
        includesText: !!includesText,
        props,
        owner: user.id,
        ownerName: user.name,
        createdAt: same && mode === "replace" ? same.createdAt : now,
        updatedAt: now,
        scope,
      };
      if (same && mode === "replace") await keep(same, "replaced");
      const { scope: _, ...file } = t;
      await writeJson(fileOf(t), file);
      return { template: t };
    },

    /** A template's props, its pictures copied into this Mac's uploads first. */
    use: async (scope, id) => {
      if (!ID.test(id) || !usable(scope)) throw new Error("That template can't be opened.");
      const t = await find(scope, id);
      if (!t) throw new Error("That template has gone. Someone may have deleted it.");
      if (scope === "team") {
        for (const f of collectImages(t.props)) {
          const from = path.join(team, "images", f);
          if (!fs.existsSync(path.join(uploads, f)) && fs.existsSync(from)) await fsp.copyFile(from, path.join(uploads, f));
        }
      }
      return t;
    },

    /** Where a template's preview picture is (or goes), if the template exists. */
    thumbFile: async (scope, id) => {
      if (!ID.test(id) || !usable(scope)) return null;
      const t = await find(scope, id);
      return t ? thumbOf(t) : null;
    },

    /** Your own, or anyone's with the admin setting. Kept in .history, not deleted. */
    remove: async (scope, id) => {
      if (!ID.test(id) || !usable(scope)) throw new Error("That template can't be deleted.");
      const t = await find(scope, id);
      if (!t) return;
      if (!(await mayChange(t))) throw new Error(`Only ${t.ownerName} can delete this template.`);
      await keep(t, "deleted");
    },

    /**
     * A new name or folder, for whoever may delete it. The template as it was is copied to
     * .history first. A name already in that folder is refused.
     */
    edit: async (scope, id, { name, folder = "" }) => {
      if (!ID.test(id) || !usable(scope)) throw new Error("That template can't be changed.");
      const t = await find(scope, id);
      if (!t) throw new Error("That template has gone. Someone may have deleted it.");
      if (!(await mayChange(t))) throw new Error(`Only ${t.ownerName} can change this template.`);
      name = String(name ?? "").trim();
      folder = String(folder ?? "").trim();
      if (!name) throw new Error("A template needs a name.");
      const clash = (await readAll(rootOf(scope), scope)).find((o) => o.id !== id && o.type === t.type && (o.folder ?? "") === folder && o.name.toLowerCase() === name.toLowerCase());
      if (clash) throw new Error(`There's already a template called “${clash.name}”${folder ? ` in ${folder}` : ""}.`);
      const history = path.join(rootOf(scope), ".history");
      await fsp.mkdir(history, { recursive: true });
      await fsp.copyFile(fileOf(t), path.join(history, `${t.id}-${Date.now()}-edited.json`));
      const next = { ...t, name, folder, updatedAt: new Date().toISOString() };
      const { scope: _, ...file } = next;
      await writeJson(fileOf(next), file);
      return next;
    },

    /** Deleted templates in .history (the latest of each, if it hasn't come back since), newest first. */
    deleted: async (scope) => {
      if (!usable(scope)) return [];
      const history = path.join(rootOf(scope), ".history");
      if (!fs.existsSync(history)) return [];
      const live = new Set((await readAll(rootOf(scope), scope)).map((t) => t.id));
      const latest = new Map();
      for (const f of await fsp.readdir(history)) {
        const m = f.match(DELETED);
        if (!m || live.has(m[1])) continue;
        if ((latest.get(m[1])?.at ?? 0) < Number(m[2])) latest.set(m[1], { entry: f.replace(/\.json$/, ""), at: Number(m[2]) });
      }
      const out = [];
      for (const { entry, at } of latest.values()) {
        try {
          const t = JSON.parse(await fsp.readFile(path.join(history, `${entry}.json`), "utf8"));
          out.push({ entry, id: t.id, type: t.type, name: t.name, folder: t.folder ?? "", owner: t.owner, ownerName: t.ownerName, includesText: !!t.includesText, deletedAt: new Date(at).toISOString(), scope });
        } catch {
          // A file that can't be read is left where it is.
        }
      }
      return out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    },

    /**
     * A deleted template back where it was (moved, not copied, with its preview picture). If its
     * name has been taken in its folder since, it comes back as the next version ("Name v2").
     */
    restore: async (scope, entry) => {
      const m = `${entry}.json`.match(DELETED);
      if (!m || !usable(scope)) throw new Error("That template can't be brought back.");
      const from = path.join(rootOf(scope), ".history", `${entry}.json`);
      if (!fs.existsSync(from)) throw new Error("That template isn't in the deleted list any more.");
      const t = { ...JSON.parse(await fsp.readFile(from, "utf8")), scope };
      if (!(await mayChange(t))) throw new Error(`Only ${t.ownerName} can bring this template back.`);
      if (await find(scope, t.id)) throw new Error("That template is already back.");
      const taken = new Set((await readAll(rootOf(scope), scope)).filter((o) => o.type === t.type && (o.folder ?? "") === (t.folder ?? "")).map((o) => o.name.toLowerCase()));
      const name = taken.has(t.name.toLowerCase()) ? nextVersionName(t.name, taken) : t.name;
      await fsp.mkdir(path.dirname(fileOf(t)), { recursive: true });
      await fsp.rename(from, fileOf(t));
      const thumb = from.replace(/\.json$/, ".thumb.png");
      if (fs.existsSync(thumb)) await fsp.rename(thumb, thumbOf(t));
      if (name !== t.name) {
        const { scope: _, ...file } = { ...t, name };
        await writeJson(fileOf(t), file);
      }
      return { ...t, name };
    },
  };
};
