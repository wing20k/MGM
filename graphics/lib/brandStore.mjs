// Multi-brand profile store: local profiles (<DATA>/brands/) + optional Team Folder profiles (<team>/brands/),
// asset uploads (logos, watermarks, custom backgrounds, fonts), and .mgmbrand.zip export/import.
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";

const SAFE_ID = /^[a-z0-9][a-z0-9-_]{0,48}$/;
const ALLOWED_ASSET_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg", ".woff2", ".woff", ".ttf", ".otf"]);

export const slugify = (name) =>
  String(name ?? "brand")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "brand";

const writeJsonAtomic = async (file, data) => {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(`${file}.partial`, JSON.stringify(data, null, 2) + "\n");
  await fsp.rename(`${file}.partial`, file);
};

export const BUILTIN_BRAND = {
  id: "default",
  name: "Default Neutral",
  scope: "builtin",
  darkInk: "#1C1E21",
  colours: [
    { id: "midnight", name: "Midnight", hex: "#162032", ink: "auto" },
    { id: "ocean", name: "Ocean", hex: "#1B6B93", ink: "auto" },
    { id: "emerald", name: "Emerald", hex: "#146C53", ink: "auto" },
    { id: "terracotta", name: "Terracotta", hex: "#B84A32", ink: "auto" },
    { id: "ochre", name: "Ochre", hex: "#B97A1A", ink: "auto" },
    { id: "indigo", name: "Indigo", hex: "#433878", ink: "auto" },
    { id: "berry", name: "Berry", hex: "#8F2D56", ink: "auto" },
    { id: "graphite", name: "Graphite", hex: "#2D3138", ink: "auto" },
    { id: "sand", name: "Sand", hex: "#EFECE6", ink: "auto" },
    { id: "black", name: "Black", hex: "#000000", ink: "auto" },
    { id: "white", name: "White", hex: "#FFFFFF", ink: "auto" },
  ],
  fonts: {
    sans: '"Source Sans 3", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif',
    serif: '"Source Serif 4", Georgia, "Times New Roman", serif',
    files: [],
    favorites: [],
    includeSystemFonts: false,
  },
  backgrounds: {
    defaultStyle: "gradient",
    watermark: { file: null, corner: "bottomRight", widthPct: 12, opacity: 0.85 },
    customSets: [],
    custom: {},
  },
  logos: {
    primary: null,
    primaryLight: null,
    primaryMono: null,
    primaryMonoLight: null,
    secondary: null,
    secondaryLight: null,
    bug: null,
    bugLight: null,
  },
  supportContact: "",
};

export const brandStore = ({ localDir, getTeamDir }) => {
  const dirFor = (scope, id) => {
    if (!SAFE_ID.test(id)) throw new Error("Invalid brand id");
    const root = scope === "team" ? getTeamDir() : localDir;
    if (!root) throw new Error("Team folder isn't configured.");
    return path.join(root, id);
  };

  const readDirBrands = async (root, scope) => {
    if (!root || !fs.existsSync(root)) return [];
    const entries = await fsp.readdir(root, { withFileTypes: true }).catch(() => []);
    const out = [];
    for (const ent of entries) {
      if (!ent.isDirectory() || !SAFE_ID.test(ent.name)) continue;
      const jsonFile = path.join(root, ent.name, "brand.json");
      try {
        const data = JSON.parse(await fsp.readFile(jsonFile, "utf8"));
        if (data?.name && Array.isArray(data.colours) && data.colours.length) {
          out.push({
            ...BUILTIN_BRAND,
            ...data,
            fonts: { ...BUILTIN_BRAND.fonts, ...(data.fonts ?? {}) },
            id: ent.name,
            scope,
          });
        }
      } catch {}
    }
    return out;
  };

  const list = async () => {
    const local = await readDirBrands(localDir, "local");
    const team = await readDirBrands(getTeamDir(), "team");
    return [BUILTIN_BRAND, ...team, ...local];
  };

  const get = async (id, scope) => {
    if (!id || id === "default") return BUILTIN_BRAND;
    const all = await list();
    if (scope) return all.find((b) => b.id === id && b.scope === scope) ?? BUILTIN_BRAND;
    return all.find((b) => b.id === id) ?? BUILTIN_BRAND;
  };

  const save = async (profile, scope = "local") => {
    const id = SAFE_ID.test(profile.id ?? "") && profile.id !== "default" ? profile.id : `${slugify(profile.name)}-${crypto.randomBytes(2).toString("hex")}`;
    const clean = {
      ...BUILTIN_BRAND,
      ...profile,
      fonts: { ...BUILTIN_BRAND.fonts, ...(profile.fonts ?? {}) },
      id,
      scope,
      name: String(profile.name ?? "Untitled Brand").trim() || "Untitled Brand",
      colours: Array.isArray(profile.colours) && profile.colours.length ? profile.colours : BUILTIN_BRAND.colours,
    };
    const dir = dirFor(scope, id);
    await writeJsonAtomic(path.join(dir, "brand.json"), clean);
    return clean;
  };

  const remove = async (id, scope = "local") => {
    if (id === "default" || scope === "builtin") throw new Error("The built-in default brand can't be deleted.");
    const dir = dirFor(scope, id);
    if (scope === "team") {
      // Never permanently delete from shared drives: move to .history
      const history = path.join(path.dirname(dir), ".history", `${id}-${Date.now()}`);
      await fsp.mkdir(path.dirname(history), { recursive: true });
      await fsp.rename(dir, history);
    } else {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  };

  const saveAsset = async (id, scope, filename, buffer) => {
    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_ASSET_EXT.has(ext)) throw new Error(`Unsupported asset type: ${ext}`);
    const dir = path.join(dirFor(scope, id), "assets");
    await fsp.mkdir(dir, { recursive: true });
    const hash = crypto.createHash("sha1").update(buffer).digest("hex").slice(0, 10);
    const base = slugify(path.basename(filename, ext)).slice(0, 24);
    const outName = `${base}-${hash}${ext}`;
    await fsp.writeFile(path.join(dir, outName), buffer);
    return `/brand-assets/${scope}/${id}/${outName}`;
  };

  const assetPath = (scope, id, filename) => {
    if (!["local", "team"].includes(scope) || !SAFE_ID.test(id)) return null;
    if (!/^[a-z0-9._-]+$/i.test(filename) || filename.includes("..")) return null;
    const root = scope === "team" ? getTeamDir() : localDir;
    if (!root) return null;
    const full = path.join(root, id, "assets", filename);
    return fs.existsSync(full) ? full : null;
  };

  /** Exports a brand profile + its assets as a portable .mgmbrand.zip buffer. */
  const exportPack = async (id, scope) => {
    const brand = await get(id, scope);
    const zip = new JSZip();
    const portable = JSON.parse(JSON.stringify(brand));
    delete portable.scope;
    const assetsDir = brand.scope === "builtin" ? null : path.join(dirFor(brand.scope, brand.id), "assets");

    const rewriteUrls = (val) => {
      if (typeof val === "string") {
        const m = val.match(/^\/brand-assets\/(?:local|team)\/[^/]+\/([^/]+)$/);
        if (m) return `assets/${m[1]}`;
        return val;
      }
      if (Array.isArray(val)) return val.map(rewriteUrls);
      if (val && typeof val === "object") {
        const out = {};
        for (const [k, v] of Object.entries(val)) out[k] = rewriteUrls(v);
        return out;
      }
      return val;
    };

    zip.file("brand.json", JSON.stringify(rewriteUrls(portable), null, 2) + "\n");
    if (assetsDir && fs.existsSync(assetsDir)) {
      for (const f of await fsp.readdir(assetsDir)) {
        if (f.startsWith(".")) continue;
        zip.file(`assets/${f}`, await fsp.readFile(path.join(assetsDir, f)));
      }
    }
    return await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  };

  /** Imports a .mgmbrand.zip buffer into `scope` ("local" or "team"). */
  const importPack = async (buffer, scope = "local") => {
    const zip = await JSZip.loadAsync(buffer);
    const raw = await zip.file("brand.json")?.async("string");
    if (!raw) throw new Error("This file isn't a valid brand pack (missing brand.json).");
    const parsed = JSON.parse(raw);
    const id = SAFE_ID.test(parsed.id ?? "") && parsed.id !== "default" ? parsed.id : `${slugify(parsed.name)}-${crypto.randomBytes(2).toString("hex")}`;
    const dir = dirFor(scope, id);
    const assetsDir = path.join(dir, "assets");
    await fsp.mkdir(assetsDir, { recursive: true });

    const assetEntries = Object.values(zip.files).filter((f) => !f.dir && f.name.startsWith("assets/"));
    for (const f of assetEntries) {
      const name = path.basename(f.name);
      if (!/^[a-z0-9._-]+$/i.test(name) || !ALLOWED_ASSET_EXT.has(path.extname(name).toLowerCase())) continue;
      await fsp.writeFile(path.join(assetsDir, name), await f.async("nodebuffer"));
    }

    const restoreUrls = (val) => {
      if (typeof val === "string" && val.startsWith("assets/")) {
        return `/brand-assets/${scope}/${id}/${path.basename(val)}`;
      }
      if (Array.isArray(val)) return val.map(restoreUrls);
      if (val && typeof val === "object") {
        const out = {};
        for (const [k, v] of Object.entries(val)) out[k] = restoreUrls(v);
        return out;
      }
      return val;
    };

    const saved = await save({ ...restoreUrls(parsed), id }, scope);
    return saved;
  };

  return { list, get, save, remove, saveAsset, assetPath, exportPack, importPack };
};
