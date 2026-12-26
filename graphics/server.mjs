// Motion Graphics Maker — local server.
//
// Serves the editor UI (prebuilt static dist/ when installed, Vite HMR in dev),
// Brand Profiles, uploads, deck imports, optional Team Folder sharing, optional
// DaVinci Resolve integration, and runs a serial render queue powered by
// headless Chrome + ffmpeg (ProRes 4444, ProRes 422 HQ, H.264 MP4, PNG stills).

import express from "express";
import { execFile, spawn } from "node:child_process";
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { brandStore } from "./lib/brandStore.mjs";
import { newer, parseChangelog } from "./lib/changelog.mjs";
import { CONVERT_IMAGE, convertToPng, gifIsAnimated, KEEP_IMAGE } from "./lib/convert-image.mjs";
import { deckImages } from "./lib/deck-images.mjs";
import { readPdfDeck } from "./lib/pdfDeck.mjs";
import { findMade, keepMade, madeIndex, readEditRequest, tidyMade } from "./lib/made.mjs";
import { slideKeys } from "./lib/panelSlide.mjs";
import { chooseFile, chooseFolder, DEFAULT_DATA_DIR, getOsVersion, listSystemFonts, openAppWindow, openFileOrUrl, revealInFileManager } from "./lib/platform/mac.mjs";
import { backUpOlderData } from "./lib/dataBackup.mjs";
import { readDocx } from "./lib/docx.mjs";
import { writeResolveScript } from "./lib/resolveScript.mjs";
import { createTranscriber, getLanguage, macSupport } from "./lib/transcribe.mjs";
import { findOldVersion, oldInstallDir, oldVersionRunning, removeOldVersion } from "./lib/oldVersion.mjs";
import { readCharts, readDeck, readSlides } from "./lib/pptx.mjs";
import { createPremiere, premiereNote, sizeOf } from "./lib/premiere.mjs";
import { pruneUploads } from "./lib/prune-uploads.mjs";
import { setStore } from "./lib/sets.mjs";
import { clipPlan } from "./src/mgm/clipPlan.mjs";
import { fileKind, filesIn, pathIn, takePicture, takeSound } from "./lib/scriptFiles.mjs";
import { findChrome, findFfmpeg, findFfprobe, hasRenderBackend, renderStillFrame, renderVideo } from "./lib/renderer.mjs";
import {
  addToResolve,
  placedNote,
  placeOn,
  removeResolveDrafts, removeResolveMarkers, resolveDrafts, putResolveDrafts,
  resolveClipMoments,
  resolveFrame,
  resolveGoTo,
  resolveMarkers,
  resolveReplaceClip,
  resolveStatus,
  resolveTimeline,
  resolveClipFiles,
  resolveSetTranscript,
  resolveTranscribe,
  resolveTranscript,
} from "./lib/resolve.mjs";
import { clearDevShared, firstName, sharedStore } from "./lib/shared.mjs";
import { pictureCounts, picturesOnSlides, slidePictures } from "./lib/slide-pictures.mjs";
import { slideScene } from "./lib/slide-scene.mjs";
import { templateStore } from "./lib/templates.mjs";
import { checkClips } from "./lib/timelineCheck.mjs";
import { earlierVersions, exportBase, laterVersions, sameGraphic, saveVersion, slug } from "./lib/versions.mjs";
import { cleanSheet, makeSheet } from "./lib/reviewSheet.mjs";
import { audioLevels, audioSeconds, buildPodcast, buildReel, buildShort, ffmpegCanAssemble } from "./lib/podcast.mjs";
import { clock, fullProject } from "./src/mgm/podcastPlan.mjs";
import { shortProblem } from "./src/mgm/podcastShort.mjs";
import { reelProps } from "./src/mgm/podcastReel.mjs";
import { GRAPHIC_KINDS, isOverlay, OLD_FILE_LABELS, panelOf } from "./src/mgm/graphicTypes.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
process.chdir(here);

const INSTALL = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(here, "..", "installed.json"), "utf8"));
  } catch {
    return null;
  }
})();

const ELECTRON = process.env.MGM_ELECTRON === "1";
const DEV = !INSTALL && !ELECTRON && process.env.MGM_INSTALLED !== "1";
let PORT = Number(process.env.PORT ?? process.env.MGM_PORT ?? (DEV ? 3211 : 3210));
let ORIGIN = `http://127.0.0.1:${PORT}`;
const DIST = path.join(here, "dist");
const USE_DIST = (!DEV || process.env.MGM_USE_DIST === "1") && fs.existsSync(path.join(DIST, "index.html"));

let desktopHooks = {};
export const setDesktopHooks = (hooks = {}) => {
  desktopHooks = { ...desktopHooks, ...hooks };
};

const DATA = process.env.MGM_DATA_DIR ?? (DEV ? path.join(here, "dev-data") : DEFAULT_DATA_DIR);
const UPLOADS = path.join(DATA, "uploads");
const DECKS = path.join(DATA, "decks");
const SETS = path.join(DATA, "sets");
const sets = setStore(SETS);
const LIBRARY = path.join(DATA, "library");
const MADE = path.join(DATA, "made");
const BRANDS = path.join(DATA, "brands");
const EDIT_REQUEST = path.join(DATA, "edit-request.txt");
const SETTINGS = path.join(DATA, "settings.json");
const DRAFT = path.join(DATA, "draft.json");
const USAGE = path.join(DATA, "usage.json");
const MY_TEMPLATES = path.join(DATA, "templates");
const TO_SHARE = path.join(DATA, "to-share");
const NO_OPEN_ONCE = path.join(DATA, ".no-open-once");

const run = promisify(execFile);
const ROOT_PKG = JSON.parse(fs.readFileSync(path.join(here, "..", "package.json"), "utf8"));
const VERSION = ROOT_PKG.version;
const DEFAULT_GITHUB_REPO = (() => {
  const explicit = ROOT_PKG.mgm?.githubRepo;
  if (typeof explicit === "string" && /^[^/\s]+\/[^/\s]+$/.test(explicit.trim())) return explicit.trim();
  const repoUrl = typeof ROOT_PKG.repository === "string" ? ROOT_PKG.repository : ROOT_PKG.repository?.url ?? "";
  const m = String(repoUrl).match(/github\.com[:/]([^/\s]+\/[^/\s.]+?)(?:\.git)?$/i);
  return m ? m[1] : "";
})();
const TYPES = GRAPHIC_KINDS;

// An installed copy keeps a copy of an older version's data before using it (dataBackup.mjs); the desktop app has
// already done this before its browser wrote there.
if (!DEV) backUpOlderData(DATA);
await fsp.mkdir(DATA, { recursive: true });
await fsp.mkdir(UPLOADS, { recursive: true });
await fsp.mkdir(DECKS, { recursive: true });
await fsp.mkdir(LIBRARY, { recursive: true });
await fsp.mkdir(BRANDS, { recursive: true });

/* ---------------- settings ---------------- */

const writeJson = async (file, data) => {
  await fsp.writeFile(`${file}.partial`, JSON.stringify(data, null, 2));
  await fsp.rename(`${file}.partial`, file);
};

const readUsage = async () => {
  try {
    const u = JSON.parse(await fsp.readFile(USAGE, "utf8"));
    if (u && typeof u.byType === "object") return u;
  } catch {}
  return { since: new Date().toISOString(), byType: {} };
};
const countExport = async (type) => {
  const u = await readUsage();
  const now = new Date().toISOString();
  u.byType[type] = { exports: (u.byType[type]?.exports ?? 0) + 1, last: now };
  await writeJson(USAGE, u);
};

const DEFAULT_SETTINGS = {
  recentFolders: [],
  recentColours: [],
  recentDecks: [],
  recentTemplates: [],
  activeBrandId: "default",
  activeBrandScope: "builtin",
  defaultFonts: null,
  teamFolder: "",
  defaultExportFolder: "",
  defaultFormat: "prores", // "prores" | "mp4"
  defaultSize: "4k", // "4k" | "1080p"
  defaultFps: 30,
  resolveEnabled: "auto", // "auto" | "off"
  premiereEnabled: false, // Premiere Pro's options (markers files), off until ticked
  updateSource: "github", // "github" | "team" | "off"
  githubRepo: "",
  skippedVersion: "",
  supportContact: "",
};

const readSettings = async () => {
  let text;
  try {
    text = await fsp.readFile(SETTINGS, "utf8");
    return { ...DEFAULT_SETTINGS, ...JSON.parse(text) };
  } catch (err) {
    if (text !== undefined) {
      console.error(`settings.json can't be read (${err.message}); a copy is in settings.damaged.json`);
      await fsp.writeFile(path.join(DATA, "settings.damaged.json"), text).catch(() => {});
    }
    return { ...DEFAULT_SETTINGS };
  }
};

let settingsChain = Promise.resolve();
const updateSettings = (change) => {
  const done = settingsChain.then(async () => {
    const s = await readSettings();
    const result = await change(s);
    await writeJson(SETTINGS, s);
    return result;
  });
  settingsChain = done.catch(() => {});
  return done;
};

let cachedSettings = await readSettings();

// The desktop app writes Resolve's Edit in Motion Graphics Maker script at each start, pointing at itself
// (resolveScript.mjs), unless Resolve is turned off in Settings.
if (process.env.MGM_APP_BUNDLE && cachedSettings.resolveEnabled !== "off") {
  const done = writeResolveScript({ appBundle: process.env.MGM_APP_BUNDLE, dataDir: DATA, scriptsDir: process.env.MGM_RESOLVE_SCRIPTS });
  if (done !== "same" && done !== "no Resolve") console.log(`Resolve script: ${done}`);
}
const refreshSettings = async () => {
  cachedSettings = await readSettings();
  return cachedSettings;
};

const teamRoot = () => {
  const env = process.env.MGM_TEAM_FOLDER;
  const configured = env || cachedSettings.teamFolder || INSTALL?.releaseDir || "";
  return configured ? configured : null;
};

const teamTemplatesDir = () => {
  if (process.env.MGM_TEAM_TEMPLATES) return process.env.MGM_TEAM_TEMPLATES;
  const r = teamRoot();
  return r ? path.join(r, "templates") : null;
};

const sharedGraphicsDir = () => {
  if (process.env.MGM_SHARED_GRAPHICS) return process.env.MGM_SHARED_GRAPHICS;
  const r = teamRoot();
  return r ? path.join(r, "graphics") : null;
};

const teamBrandsDir = () => {
  const r = teamRoot();
  return r ? path.join(r, "brands") : null;
};

const rememberFolder = (folder) =>
  updateSettings((s) => {
    s.recentFolders = [folder, ...(s.recentFolders ?? []).filter((f) => f !== folder)].slice(0, 8);
  }).then(refreshSettings);

const rememberColour = (hex) =>
  updateSettings((s) => {
    s.recentColours = [hex, ...(s.recentColours ?? []).filter((c) => c !== hex)].slice(0, 8);
    return s.recentColours;
  });

/* ---------------- decks & upload pruning ---------------- */

const RECENT_DECKS = 8;
const DECK_EXTS = [".pptx", ".ppt", ".key", ".pdf"];
const DECK_ID = /^[0-9a-f]{12}\.(pptx|ppt|key|pdf)$/;

const storeDeck = async (buffer, name) => {
  const ext = path.extname(name).toLowerCase();
  if (!DECK_EXTS.includes(ext)) throw new Error("Use a PowerPoint (.pptx), Keynote or PDF file.");
  const file = `${crypto.createHash("sha1").update(buffer).digest("hex").slice(0, 12)}${ext}`;
  const dest = path.join(DECKS, file);
  if (!fs.existsSync(dest)) await fsp.writeFile(`${dest}.partial`, buffer).then(() => fsp.rename(`${dest}.partial`, dest));
  return file;
};
const deckOf = async (req) => {
  const id = String(req.query.deck ?? "");
  if (!DECK_ID.test(id)) throw new Error("Bad deck name");
  try {
    return await fsp.readFile(path.join(DECKS, id));
  } catch {
    throw new Error("DECK_GONE");
  }
};
const rememberDeck = async (buffer, name) => {
  if (!DECK_EXTS.includes(path.extname(name).toLowerCase())) return;
  const file = await storeDeck(buffer, name);
  const dropped = await updateSettings((s) => {
    const list = [{ name: path.basename(name), file, at: Date.now() }, ...(s.recentDecks ?? []).filter((d) => d.file !== file)];
    s.recentDecks = list.slice(0, RECENT_DECKS);
    return list.slice(RECENT_DECKS);
  });
  const inSets = await sets.decks();
  for (const d of dropped) if (!inSets.has(d.file)) await fsp.rm(path.join(DECKS, d.file), { force: true });
};

await tidyMade(MADE).catch((e) => console.error(`Tidying kept exports failed: ${e.message}`));
const tidied = await pruneUploads({
  uploads: UPLOADS,
  library: LIBRARY,
  made: MADE,
  templates: MY_TEMPLATES,
  draft: DRAFT,
  podcasts: path.join(DATA, "podcasts"),
  sets: SETS,
  recentDecks: cachedSettings.recentDecks ?? [],
  dryRun: !!process.env.MGM_PRUNE_DRY,
}).catch((e) => (console.error(`Tidying uploads failed: ${e.message}`), null));
if (tidied?.removed) {
  const mb = (tidied.bytes / 1e6).toFixed(0);
  console.log(`${process.env.MGM_PRUNE_DRY ? "Would remove" : "Removed"} ${tidied.removed} unused uploads (${mb} MB)`);
}

/* ---------------- helpers ---------------- */

const checkWritable = async (folder) => {
  let st;
  try {
    st = await fsp.stat(folder);
  } catch {
    throw new Error(`Folder not found: ${folder}. Check the drive or folder path.`);
  }
  if (!st.isDirectory()) throw new Error(`Not a folder: ${folder}`);
  const probe = path.join(folder, `.mgm-write-test-${crypto.randomUUID()}`);
  try {
    await fsp.writeFile(probe, "");
    await fsp.unlink(probe);
  } catch {
    throw new Error(`Can't write to ${folder}. Check folder permissions.`);
  }
};

const renderError = (err) => String(err?.message ?? err).slice(0, 500);

/* ---------------- dev status ---------------- */

const STARTED = Date.now();
const devStart = DEV
  ? Promise.all([
      run("git", ["rev-parse", "--short", "HEAD"], { cwd: here }).then((r) => r.stdout.trim()).catch(() => ""),
      run("git", ["status", "--porcelain"], { cwd: here }).then((r) => r.stdout.trim() !== "").catch(() => false),
    ]).then(([commit, changes]) => ({ commit, changes }))
  : null;
const changedSinceStart = async () => {
  const files = [path.join(here, "server.mjs")];
  const walk = async (dir) => {
    for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else files.push(p);
    }
  };
  await walk(path.join(here, "lib"));
  for (const f of files) {
    const st = await fsp.stat(f).catch(() => null);
    if (st && st.mtimeMs > STARTED) return true;
  }
  return false;
};

/* ---------------- user, brands, templates, shared graphics ---------------- */

const USER = await (async () => {
  const id = os.userInfo().username;
  try {
    return { id, name: (await run("id", ["-F"])).stdout.trim() || id };
  } catch {
    return { id, name: id };
  }
})();

const readComment = async (file) => {
  try {
    const { stdout } = await run(
      findFfprobe(),
      ["-v", "error", "-show_entries", "format_tags=comment", "-of", "default=nw=1:nk=1", file],
      { timeout: 10_000 },
    );
    return stdout.trim() || null;
  } catch {
    return null;
  }
};

const brands = brandStore({ localDir: BRANDS, getTeamDir: teamBrandsDir });

const applyDefaultFonts = (brand, s) => {
  if (!brand || brand.scope !== "builtin" || !s?.defaultFonts) return brand;
  return { ...brand, fonts: { ...brand.fonts, ...s.defaultFonts } };
};

const activeBrandForRender = async (props) => {
  if (props?.__brand) return props.__brand;
  const s = await readSettings();
  return applyDefaultFonts(await brands.get(s.activeBrandId, s.activeBrandScope), s);
};

let shared;
let templates;
const rebuildTeamStores = () => {
  const sDir = sharedGraphicsDir();
  shared = sharedStore({
    root: sDir ?? path.join(DATA, ".no-shared"),
    available: () => Boolean(sDir && fs.existsSync(path.dirname(sDir))),
    queue: TO_SHARE,
    uploads: UPLOADS,
    by: firstName(USER.name),
    readComment,
  });
  const tDir = teamTemplatesDir();
  templates = templateStore({
    mine: MY_TEMPLATES,
    team: tDir ?? path.join(DATA, ".no-team-templates"),
    teamAvailable: () => Boolean(tDir && fs.existsSync(path.dirname(tDir))),
    uploads: UPLOADS,
    user: USER,
    isAdmin: async () => (await readSettings()).admin === true,
  });
};
rebuildTeamStores();
void shared.sync();
setInterval(() => void shared.sync(), 5 * 60_000).unref();

/* ---------------- render queue ---------------- */

const sizeScale = (size) => (size === "4k" ? 2 : 1);
const renderUrl = () => `${ORIGIN}/render.html`;

const jobs = [];
let busy = false;
// Which panel files this app ships, so a panel installed from older ones is noticed (it reports its build).
const premiereBuild = (() => {
  try {
    const h = crypto.createHash("sha1");
    for (const f of ["manifest.json", "index.html", "main.js", "panel.js"]) h.update(fs.readFileSync(path.join(here, "premiere", f)));
    return h.digest("hex").slice(0, 12);
  } catch {
    return "";
  }
})();
const premiere = createPremiere({ build: premiereBuild });

const ownEarlier = async (file, props) => {
  const earlier = await earlierVersions(file);
  if (!earlier.length || !props?.graphicId) return earlier;
  const fromShared = await shared.finder();
  return sameGraphic(
    earlier,
    props.graphicId,
    async (f) => ((await findMade([f], { library: LIBRARY, made: MADE }))?.entry ?? (await fromShared(f)))?.props?.graphicId ?? null,
  );
};

const pump = async () => {
  if (busy) return;
  const job = jobs.findLast((j) => j.status === "queued");
  if (!job) return;
  busy = true;
  const format = job.format === "mp4" ? "mp4" : "prores";
  const ext = format === "mp4" ? ".mp4" : ".mov";
  const tmp = path.join(os.tmpdir(), `mgm-${job.id}${ext}`);
  const controller = new AbortController();
  job.status = "rendering";
  job.progress = 0;
  Object.defineProperty(job, "cancel", { value: () => controller.abort(), configurable: true });
  try {
    await checkWritable(job.folder);
    if (job.kind === "podcast") {
      await runPodcast(job, controller.signal);
      return;
    }
    const kind = TYPES[job.type];
    const overlay = isOverlay(job.type, job.props);
    const brand = await activeBrandForRender(job.props);
    const inputProps = { ...job.props, assetBase: ORIGIN, __brand: brand };
    const started = Date.now();
    await renderVideo({
      renderUrl: renderUrl(),
      type: job.type,
      props: inputProps,
      output: tmp,
      scale: sizeScale(job.size),
      overlay,
      format,
      sound: soundFor(job),
      comment: `mgm graphic=${job.props?.graphicId ?? ""} export=${job.id}`,
      signal: controller.signal,
      onProgress: (p) => {
        job.progress = p;
        desktopHooks.onExportProgress?.(p);
      },
    });
    desktopHooks.onExportProgress?.(-1);
    job.renderSeconds = Math.round((Date.now() - started) / 100) / 10;
    if (job.cancelled) throw new Error("cancelled");

    job.status = "copying";
    await checkWritable(job.folder);
    const dest = await saveVersion(tmp, job.folder, exportBase(kind.fileLabel, job.name, job.size), ext);
    job.file = dest;
    job.progress = 1;

    const entry = {
      id: job.id,
      type: job.type,
      name: job.name,
      props: job.props,
      file: dest,
      format,
      ...(job.moments?.length ? { moments: job.moments } : {}),
      renderSeconds: job.renderSeconds,
      ...(job.size === "4k" ? { size: "4k" } : {}),
      createdAt: new Date().toISOString(),
    };
    await writeJson(path.join(LIBRARY, `${job.id}.json`), entry);
    await keepMade(MADE, entry).catch((e) => console.error(`Keeping a copy of the export failed: ${e.message}`));
    if (sharedGraphicsDir()) void shared.add(entry);
    await countExport(job.type).catch((e) => console.error(`Counting the export failed: ${e.message}`));

    if (job.resolveTarget) {
      job.status = "adding";
      const { place, replace, slide, markers } = job.resolveTarget;
      const earlier = replace ? await ownEarlier(dest, job.props) : [];
      const r = await addToResolve(
        dest,
        { project: job.resolveTarget.project.id, folder: job.resolveTarget.folder.id },
        place,
        earlier,
        slide,
        { moments: job.moments, on: !!markers },
        job.type === "clip",
      );
      entry.resolve = r.ok
        ? { added: true, project: r.project.name, folder: r.folder.name, at: new Date().toISOString(), ...placedNote(r, place) }
        : { added: false, reason: r.reason, project: job.resolveTarget.project.name, folder: job.resolveTarget.folder.name };
      await writeJson(path.join(LIBRARY, `${job.id}.json`), entry);
    }
    if (job.premiereTarget) {
      // The panel in Premiere takes it at its next check-in; its report goes in the entry (/api/premiere/done).
      const { place, at, seconds } = job.premiereTarget;
      entry.premiere = { waiting: true };
      await writeJson(path.join(LIBRARY, `${job.id}.json`), entry);
      // An older panel would put a clip card's sound over what's on A1, so it only goes in the bin.
      const sound = job.type === "clip";
      premiere.add({ id: job.id, file: dest, ...(sound ? { sound } : {}), place: !!place && !(sound && premiere.status().outOfDate), at: typeof at === "number" ? at : null, seconds, ...sizeOf(job.size) });
    }
    job.status = "done";
    console.log(`Exported ${dest} (${job.renderSeconds}s render)`);
  } catch (err) {
    job.status = "failed";
    job.error = job.cancelled ? "Cancelled. Nothing was saved." : renderError(err);
    if (job.cancelled) job.wasCancelled = true;
    console.error(`Export ${job.cancelled ? "cancelled" : `failed: ${job.error}`}`);
  } finally {
    desktopHooks.onExportProgress?.(-1);
    delete job.cancel;
    delete job.cancelled;
    await fsp.rm(tmp, { force: true });
    busy = false;
    pump();
  }
};

/* ---------------- podcast videos (18 Dec 2026) ---------------- */

// A project is the episode's audio (by its place on this Mac: it's too big to copy), its transcript and what's
// picked from it, saved as data/podcasts/<id>.json. The parts Chrome draws are kept in podcast-cache, so a change
// redraws only what changed.
const PODCASTS = path.join(DATA, "podcasts");
const PODCAST_CACHE = path.join(DATA, "podcast-cache");
const podcastId = (id) => (typeof id === "string" && /^[a-z0-9-]{6,40}$/.test(id) ? id : null);
const podcastFile = (id) => path.join(PODCASTS, `${id}.json`);
const readPodcast = async (id) => {
  if (!podcastId(id)) return null;
  try {
    return fullProject(JSON.parse(await fsp.readFile(podcastFile(id), "utf8")));
  } catch {
    return null;
  }
};

/** The audio's levels for the meter, a level a frame, worked out once for each audio file. */
const podcastLevels = async (p, signal = null) => {
  const st = await fsp.stat(p.audio.path);
  const key = crypto.createHash("sha1").update(JSON.stringify([p.audio.path, st.size, st.mtimeMs, p.fps])).digest("hex").slice(0, 20);
  const file = path.join(PODCAST_CACHE, `levels-${key}.json`);
  try {
    return JSON.parse(await fsp.readFile(file, "utf8")).levels;
  } catch {}
  const levels = await audioLevels(p.audio.path, p.fps, { signal });
  await fsp.mkdir(PODCAST_CACHE, { recursive: true });
  await fsp.writeFile(file, JSON.stringify({ fps: p.fps, levels }));
  return levels;
};

/** A short (one of the project's vertical clips): drawn whole, with its stretch of the audio. */
// A short or the quote reel: drawn whole by Chrome.
const runPodcastShort = async (job, project, signal) => {
  const brand = await activeBrandForRender(null);
  const started = Date.now();
  let levels = null;
  if (!job.reel) {
    job.step = "Reading the audio's levels";
    levels = project.meter === "off" ? null : await podcastLevels(project, signal);
  }
  const r = await (job.reel ? buildReel : buildShort)({
    project,
    shortId: job.shortId,
    levels,
    renderUrl: renderUrl(),
    assetBase: ORIGIN,
    brand,
    folder: job.folder,
    name: project.name,
    signal,
    onProgress: (p, step) => {
      job.progress = p;
      job.step = step;
      desktopHooks.onExportProgress?.(p);
    },
  });
  if (job.cancelled) throw new Error("cancelled");
  job.renderSeconds = Math.round((Date.now() - started) / 100) / 10;
  job.file = r.video;
  job.notes = r.notes;
  await writeJson(path.join(LIBRARY, `${job.id}.json`), {
    id: job.id,
    type: "podcast",
    name: job.name,
    props: job.props,
    file: r.video,
    notes: r.notes,
    format: "mp4",
    renderSeconds: job.renderSeconds,
    createdAt: new Date().toISOString(),
  });
  await countExport(job.reel ? "podcastReel" : "podcastShort").catch((e) => console.error(`Counting the export failed: ${e.message}`));
  job.status = "done";
  console.log(`Exported ${r.video} (${job.renderSeconds}s)`);
};

const runPodcast = async (job, signal) => {
  const project = await readPodcast(job.projectId);
  if (!project) throw new Error("That podcast project isn't saved any more.");
  if (job.shortId || job.reel) return runPodcastShort(job, project, signal);
  const brand = await activeBrandForRender(null);
  const started = Date.now();
  const r = await buildPodcast({
    project,
    renderUrl: renderUrl(),
    assetBase: ORIGIN,
    brand,
    ink: job.ink,
    folder: job.folder,
    name: job.name,
    cacheDir: PODCAST_CACHE,
    appVersion: DEV ? `${VERSION}-${STARTED}` : VERSION, // a dev copy's drawing can change without a new version
    signal,
    onProgress: (p, step) => {
      job.progress = p;
      job.step = step;
      desktopHooks.onExportProgress?.(p);
    },
  });
  if (job.cancelled) throw new Error("cancelled");
  job.renderSeconds = Math.round((Date.now() - started) / 100) / 10;
  job.file = r.video;
  job.notes = r.notes;
  const entry = {
    id: job.id,
    type: "podcast",
    name: job.name,
    props: { projectId: job.projectId },
    file: r.video,
    files: { captions: r.captions ?? null, chapters: r.chapters ?? null, thumbnail: r.thumbnail ?? null },
    notes: r.notes,
    format: "mp4",
    renderSeconds: job.renderSeconds,
    createdAt: new Date().toISOString(),
  };
  await writeJson(path.join(LIBRARY, `${job.id}.json`), entry);
  await countExport("podcast").catch((e) => console.error(`Counting the export failed: ${e.message}`));
  job.status = "done";
  console.log(`Exported ${r.video} (${job.renderSeconds}s)`);
};

const queuePodcast = async ({ projectId, shortId, reel, folder, name, ink }) => {
  const project = await readPodcast(projectId);
  if (!project) throw new Error("Save the podcast project first.");
  const short = shortId ? project.shorts.find((s) => s.id === shortId) : null;
  if (shortId) {
    const problem = shortProblem(short);
    if (problem) throw new Error(problem);
  }
  if (reel && !reelProps(project).quotes.length) throw new Error("The reel has no quotes: add quotes to the cards, or tick them in the reel.");
  if (!reel && !project.audio?.path) throw new Error("Choose the episode's audio first.");
  if (!folder) throw new Error("Choose an export folder first.");
  const can = ffmpegCanAssemble();
  if (!can.ok) throw new Error(can.reason);
  await checkWritable(folder);
  await rememberFolder(folder);
  const job = {
    id: `${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
    kind: "podcast",
    type: "podcast",
    projectId,
    episode: String(name || project.name || "episode").slice(0, 80), // the name as given, for Retry
    name: `${String(name || project.name || "episode").slice(0, 80)}${short ? ` · ${short.title?.trim() || `from ${clock(short.from)}`}` : reel ? " · quote reel" : ""}`,
    ...(short ? { shortId: short.id } : {}),
    ...(reel ? { reel: true } : {}),
    folder,
    format: "mp4",
    ink: /^#[0-9a-f]{6}$/i.test(ink ?? "") ? ink : "#FFFFFF",
    props: short ? { projectId, shortId: short.id } : reel ? { projectId, reel: true } : { projectId },
    status: "queued",
    progress: 0,
    createdAt: new Date().toISOString(),
  };
  jobs.unshift(job);
  pump();
  return job;
};

/* ---------------- HTTP ---------------- */

const app = express();

const isOwnHost = (host) => host === `127.0.0.1:${PORT}` || host === `localhost:${PORT}`;
const FOR_EXPORTS = /^\/(brand-assets|maps|uploads|decks)\//;
app.use((req, res, next) => {
  if (!isOwnHost(req.headers.host)) return res.status(403).json({ error: "Not allowed." });
  const origin = req.headers.origin;
  const fromAPage = origin
    ? !isOwnHost(origin.replace(/^http:\/\//, ""))
    : !["same-origin", "none", undefined].includes(req.headers["sec-fetch-site"]);
  const reads = req.method === "GET" || req.method === "HEAD";
  if (fromAPage && !(reads && FOR_EXPORTS.test(req.path))) return res.status(403).json({ error: "Not allowed." });
  next();
});

const caught = (handler) => (req, res, next) => {
  try {
    return Promise.resolve(handler(req, res, next)).catch(next);
  } catch (err) {
    next(err);
  }
};
for (const method of ["get", "post", "delete"]) {
  const add = app[method].bind(app);
  app[method] = (route, ...handlers) => (handlers.length ? add(route, ...handlers.map(caught)) : add(route));
}
process.on("unhandledRejection", (err) => console.error("Unhandled:", err));

app.use("/api/sets", express.json({ limit: "50mb" })); // every graphic of a lecture
app.use("/api/review-sheet", express.json({ limit: "50mb" }));
app.use(express.json({ limit: "4mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true, version: VERSION }));

app.use("/maps", express.static(path.join(here, "maps/data"), { fallthrough: false, setHeaders: (res) => res.set("Access-Control-Allow-Origin", "*") }));

const LOCAL_PAGE = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
app.use("/uploads", (req, res, next) => {
  const origin = req.headers.origin;
  if (req.method === "GET" && origin && LOCAL_PAGE.test(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  next();
});
app.use(
  "/uploads",
  express.static(UPLOADS, {
    fallthrough: false,
    setHeaders: (res, file) => file.endsWith(".svg") && res.setHeader("Content-Security-Policy", "script-src 'none'"),
  }),
);
app.use("/decks", express.static(DECKS, { fallthrough: false }));

// Brand assets (uploaded logos, watermarks, custom backgrounds, fonts)
app.get("/brand-assets/:scope/:id/:file", (req, res) => {
  const file = brands.assetPath(req.params.scope, req.params.id, req.params.file);
  if (!file) return res.status(404).end();
  if (file.endsWith(".svg")) res.setHeader("Content-Security-Policy", "script-src 'none'");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.sendFile(file);
});

// Tidy orphan decks
{
  const keep = new Set([...(cachedSettings.recentDecks ?? []).map((d) => d.file), ...(await sets.decks())]);
  for (const f of await fsp.readdir(DECKS)) if (!keep.has(f)) await fsp.rm(path.join(DECKS, f), { force: true }).catch(() => {});
}

/* ---------------- Brand Profile & Settings APIs ---------------- */

app.get("/api/settings", async (_req, res) => {
  const s = await refreshSettings();
  res.json({
    activeBrandId: s.activeBrandId,
    activeBrandScope: s.activeBrandScope,
    teamFolder: s.teamFolder,
    teamAvailable: Boolean(teamRoot() && fs.existsSync(teamRoot())),
    defaultExportFolder: s.defaultExportFolder,
    defaultFormat: s.defaultFormat,
    defaultSize: s.defaultSize,
    defaultFps: s.defaultFps,
    resolveEnabled: s.resolveEnabled,
    premiereEnabled: s.premiereEnabled === true,
    updateSource: s.updateSource,
    githubRepo: s.githubRepo || DEFAULT_GITHUB_REPO,
    skippedVersion: s.skippedVersion || "",
    supportContact: s.supportContact,
  });
});

app.post("/api/settings", async (req, res) => {
  const b = req.body ?? {};
  const allowed = [
    "activeBrandId",
    "activeBrandScope",
    "defaultFonts",
    "teamFolder",
    "defaultExportFolder",
    "defaultFormat",
    "defaultSize",
    "defaultFps",
    "resolveEnabled",
    "premiereEnabled",
    "updateSource",
    "githubRepo",
    "skippedVersion",
    "supportContact",
  ];
  await updateSettings((s) => {
    for (const k of allowed) {
      if (k in b) s[k] = b[k];
    }
  });
  await refreshSettings();
  rebuildTeamStores();
  if (sharedGraphicsDir()) void shared.sync();
  res.json({ ok: true, teamAvailable: Boolean(teamRoot() && fs.existsSync(teamRoot())) });
});

app.get("/api/system-fonts", async (_req, res) => {
  res.json({ fonts: await listSystemFonts() });
});

app.get("/api/brands", async (_req, res) => {
  const s = await refreshSettings();
  const list = (await brands.list()).map((b) => applyDefaultFonts(b, s));
  const active = applyDefaultFonts(await brands.get(s.activeBrandId, s.activeBrandScope), s);
  res.json({ brands: list, active, teamAvailable: Boolean(teamRoot() && fs.existsSync(teamRoot())) });
});

app.post("/api/brands", async (req, res) => {
  try {
    const scope = req.body?.scope === "team" ? "team" : "local";
    const saved = await brands.save(req.body?.brand ?? {}, scope);
    if (req.body?.activate) {
      await updateSettings((s) => {
        s.activeBrandId = saved.id;
        s.activeBrandScope = saved.scope;
      });
      await refreshSettings();
    }
    res.json({ brand: saved });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete("/api/brands/:scope/:id", async (req, res) => {
  try {
    await brands.remove(req.params.id, req.params.scope);
    const s = await refreshSettings();
    if (s.activeBrandId === req.params.id && (!s.activeBrandScope || s.activeBrandScope === req.params.scope)) {
      await updateSettings((cur) => {
        cur.activeBrandId = "default";
        cur.activeBrandScope = "builtin";
      });
      await refreshSettings();
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/brands/:scope/:id/asset", express.raw({ type: "*/*", limit: "25mb" }), async (req, res) => {
  try {
    const name = String(req.query.name ?? "asset.png");
    const url = await brands.saveAsset(req.params.id, req.params.scope, name, req.body);
    res.json({ url });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get("/api/brands/:scope/:id/export", async (req, res) => {
  try {
    const buf = await brands.exportPack(req.params.id, req.params.scope);
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${req.params.id}.mgmbrand.zip"`);
    res.send(buf);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Share with team (2 Dec 2026): a brand on this Mac copied into the Team Folder (or its team copy brought up to date),
// as its pack would be, without going through a file. The brand in use doesn't change.
app.post("/api/brands/local/:id/share", async (req, res) => {
  try {
    if (!(teamRoot() && fs.existsSync(teamRoot()))) throw new Error("The Team Folder isn't reachable. Check Settings › Team Folder.");
    const saved = await brands.importPack(await brands.exportPack(req.params.id, "local"), "team");
    res.json({ brand: saved });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/brands/import", express.raw({ type: "*/*", limit: "50mb" }), async (req, res) => {
  try {
    const scope = req.query.scope === "team" ? "team" : "local";
    const saved = await brands.importPack(req.body, scope);
    await updateSettings((s) => {
      s.activeBrandId = saved.id;
      s.activeBrandScope = saved.scope;
    });
    await refreshSettings();
    res.json({ brand: saved });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/* ---------------- Config, debug info, draft, colours ---------------- */

app.post("/api/deck", express.raw({ type: "*/*", limit: "500mb" }), async (req, res) => {
  try {
    res.json({ deck: await storeDeck(req.body, String(req.query.name ?? "")) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// A lecture script (22 Dec 2026): a Word document's paragraphs, for the page to find its cues in.
app.post("/api/script", express.raw({ type: "*/*", limit: "100mb" }), async (req, res) => {
  try {
    res.json({ lines: await readDocx(req.body) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Chosen in the Mac's own window, a script's folder is known, so the pictures and clips beside it can be found (23 Dec 2026).
app.post("/api/script/choose", async (_req, res) => {
  const last = (await readSettings()).scriptFolder;
  const start = [last, os.homedir()].find((f) => f && fs.existsSync(f));
  const file = desktopHooks.chooseFile
    ? await desktopHooks.chooseFile(start, "Choose a script", ["docx", "txt", "md"], "Scripts")
    : await chooseFile(start, "Choose a script (Word or text):", ["org.openxmlformats.wordprocessingml.document", "public.plain-text", "net.daringfireball.markdown"]);
  if (!file) return res.json({ script: null });
  try {
    const word = /\.docx$/i.test(file);
    if (!word && !/\.(txt|md)$/i.test(file)) throw new Error("Use a Word document (.docx) or a text file, or paste the words in.");
    const folder = path.dirname(file);
    const read = word ? { lines: await readDocx(await fsp.readFile(file)) } : { text: await fsp.readFile(file, "utf8") };
    await updateSettings((s) => void (s.scriptFolder = folder));
    res.json({ script: { name: path.basename(file), ...read, folder, files: await filesIn(folder).catch(() => []) } });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.post("/api/script/choose-folder", async (req, res) => {
  const start = [req.body?.current, (await readSettings()).scriptFolder, os.homedir()].find((f) => f && fs.existsSync(f));
  const folder = await (desktopHooks.chooseFolder ?? chooseFolder)(start, "Choose the folder with the script's pictures and clips:");
  res.json(folder ? { folder, files: await filesIn(folder) } : { folder: null });
});
app.post("/api/script/files", async (req, res) => {
  const folder = String(req.body?.folder ?? "");
  if (!path.isAbsolute(folder) || !fs.existsSync(folder)) return res.status(404).json({ error: `The folder isn't there any more: ${folder}. Choose it again.` });
  res.json({ folder, files: await filesIn(folder) });
});
// One a cue asks for, copied into uploads: a picture's URL, or a clip's sound.
app.post("/api/script/take", async (req, res) => {
  const { folder, name } = req.body ?? {};
  const file = pathIn(folder, name);
  if (!file) return res.status(404).json({ error: `${name} isn't in the script's folder any more.` });
  try {
    res.json(fileKind(file) === "picture" ? { url: await takePicture(file, UPLOADS) } : { sound: await takeSound(file, UPLOADS) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
// A clip dropped in, or chosen in the form: only its sound is kept.
app.post("/api/clip", async (req, res) => {
  const name = path.basename(String(req.query.name ?? "clip"));
  if (!["sound", "video"].includes(fileKind(name))) return res.status(400).json({ error: "Use a sound file (WAV, MP3, M4A, AIFF or FLAC) or a video (MP4 or MOV)." });
  const tmp = path.join(os.tmpdir(), `mgm-clip-${crypto.randomUUID()}${path.extname(name).toLowerCase()}`);
  try {
    await pipeline(req, fs.createWriteStream(tmp));
    res.json({ sound: await takeSound(tmp, UPLOADS, name) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  } finally {
    await fsp.rm(tmp, { force: true }).catch(() => {});
  }
});

app.get("/api/recent-decks", async (_req, res) => {
  const list = (await readSettings()).recentDecks ?? [];
  res.json({ decks: list.filter((d) => fs.existsSync(path.join(DECKS, d.file))) });
});

const ownNotes = () => {
  try {
    return parseChangelog(fs.readFileSync(path.join(here, "..", "CHANGELOG.md"), "utf8"));
  } catch {
    return {};
  }
};

// Settings › About (2 Dec 2026): the version, the licence's words, and where help comes from.
app.get("/api/about", async (_req, res) => {
  const s = await refreshSettings();
  const brand = await brands.get(s.activeBrandId, s.activeBrandScope);
  let licence = "";
  try {
    licence = await fsp.readFile(path.join(here, "..", "LICENSE"), "utf8");
  } catch {}
  res.json({ version: VERSION, dev: DEV, licence, githubRepo: effectiveGithubRepo(s), supportContact: brand?.supportContact ?? "", brandName: brand?.name ?? "" });
});

app.get("/api/config", async (_req, res) => {
  const s = await refreshSettings();
  const activeBrand = await brands.get(s.activeBrandId, s.activeBrandScope);
  res.json({
    version: VERSION,
    dev: DEV,
    notes: ownNotes()[VERSION] ?? [],
    recentFolders: s.recentFolders ?? [],
    defaultExportFolder: s.defaultExportFolder || "",
    defaultFormat: s.defaultFormat || "prores",
    defaultSize: s.defaultSize || "4k",
    defaultFps: s.defaultFps || 30,
    resolveEnabled: s.resolveEnabled !== "off",
    premiereEnabled: s.premiereEnabled === true,
    teamConfigured: Boolean(teamRoot()),
    teamAvailable: Boolean(teamRoot() && fs.existsSync(teamRoot())),
    supportContact: s.supportContact || activeBrand.supportContact || "",
  });
});

app.get("/api/dev", async (_req, res) => {
  if (!DEV) return res.json({});
  res.json({ ...(await devStart), startedAt: STARTED, restart: await changedSinceStart() });
});

app.get("/api/debug-info", async (_req, res) => {
  const tail = async (file, n) => {
    try {
      return (await fsp.readFile(file, "utf8")).trimEnd().split("\n").slice(-n).join("\n");
    } catch {
      return null;
    }
  };
  const osVer = await getOsVersion();
  const s = await refreshSettings();
  const resolve =
    s.resolveEnabled === "off"
      ? { ok: false, reason: "disabled in Settings", state: "off" }
      : await Promise.race([resolveStatus(), new Promise((r) => setTimeout(() => r(null), 8000))]).catch(() => null);
  const failed = jobs.filter((j) => j.status === "failed" && !j.wasCancelled).slice(-3);
  const log = DEV ? null : await tail(path.join(here, "..", "app.log"), 30);
  const lines = [
    `Version: ${VERSION}${DEV ? " (dev copy)" : ""}`,
    `OS: ${osVer} (${os.arch()}), Node ${process.versions.node}`,
    `Chrome: ${hasRenderBackend() ? "Built-in Chromium (Electron)" : findChrome() ?? "not found"}`,
    `ffmpeg: ${findFfmpeg()}`,
    `Resolve: ${!resolve ? "didn't answer" : resolve.ok ? `connected${resolve.project ? `, project "${resolve.project.name}"` : ""}` : `${resolve.reason} (${resolve.state})`}`,
    `Team folder: ${teamRoot() ? (fs.existsSync(teamRoot()) ? "connected" : "not reachable") : "not configured"}`,
    `Exports this run: ${jobs.length}, ${jobs.filter((j) => j.status === "failed" && !j.wasCancelled).length} failed`,
    ...failed.map((j) => `  Failed: ${j.type}: ${j.error}`),
    "",
    DEV ? "app.log: none (dev copy)" : log ? `Last lines of app.log:\n${log}` : "app.log: couldn't be read",
  ];
  res.type("text/plain").send(lines.join("\n"));
});

let draftChain = Promise.resolve();
app.get("/api/draft", async (_req, res) => {
  await draftChain;
  try {
    res.json({ draft: JSON.parse(await fsp.readFile(DRAFT, "utf8")) });
  } catch {
    res.json({ draft: null });
  }
});
app.post("/api/draft", async (req, res) => {
  if (!req.body?.propsByType) return res.status(400).json({ error: "Not a draft." });
  const done = draftChain.then(() => writeJson(DRAFT, req.body));
  draftChain = done.catch(() => {});
  await done;
  res.json({ ok: true });
});

app.get("/api/colours", async (_req, res) => {
  res.json({ recent: (await readSettings()).recentColours ?? [] });
});
app.post("/api/colours", async (req, res) => {
  const hex = String(req.body?.colour ?? "").toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(hex)) return res.status(400).json({ error: "Not a colour." });
  res.json({ recent: await rememberColour(hex) });
});

/* ---------------- templates ---------------- */

const rememberTemplate = (key) =>
  updateSettings((s) => {
    s.recentTemplates = [key, ...(s.recentTemplates ?? []).filter((k) => k !== key)].slice(0, 30);
  });

const thumbs = new Map();
let thumbChain = Promise.resolve();
const renderThumb = (scope, id, type, props) => {
  const key = `${scope}:${id}`;
  if (thumbs.has(key)) return thumbs.get(key);
  const p = (thumbChain = thumbChain
    .then(async () => {
      const file = await templates.thumbFile(scope, id);
      if (!file || fs.existsSync(file)) return;
      const brand = await activeBrandForRender(props);
      const inputProps = { ...props, assetBase: ORIGIN, __brand: brand };
      const fps = props.fps ?? 30;
      const total = Math.max(1, Math.round((props.durationInSeconds ?? 8) * fps));
      const middle = type === "fullSlide" && props.slideSeconds ? (props.slideSeconds * fps) / 2 : total / 2;
      const tmp = path.join(os.tmpdir(), `mgm-thumb-${id}-${process.pid}.png`);
      await renderStillFrame({
        renderUrl: renderUrl(),
        type,
        props: inputProps,
        frame: Math.min(total - 1, Math.round(middle)),
        output: tmp,
        scale: 0.25,
        transparent: isOverlay(type, props),
      });
      await fsp.copyFile(tmp, `${file}.partial`);
      await fsp.rename(`${file}.partial`, file);
      await fsp.rm(tmp, { force: true });
    })
    .catch((e) => console.error(`Template picture failed: ${e.message}`))
    .finally(() => thumbs.delete(key)));
  thumbs.set(key, p);
  return p;
};

app.get("/api/templates", async (_req, res) => {
  res.json({ ...(await templates.list()), recent: (await readSettings()).recentTemplates ?? [] });
});
app.post("/api/templates", async (req, res) => {
  const { previewProps, ...b } = req.body ?? {};
  if (!TYPES[b.type]) return res.status(400).json({ error: "Unknown graphic type." });
  try {
    const r = await templates.save(b);
    res.json(r);
    if (r.template && previewProps) renderThumb(r.template.scope, r.template.id, r.template.type, previewProps);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.post("/api/templates/thumb", async (req, res) => {
  const { scope, id, type, props } = req.body ?? {};
  if (!TYPES[type] || !props) return res.status(400).json({ error: "Bad request." });
  await renderThumb(scope, String(id ?? ""), type, props);
  const file = await templates.thumbFile(scope, String(id ?? ""));
  res.json({ ok: !!file && fs.existsSync(file) });
});
app.get("/api/templates/thumb", async (req, res) => {
  const file = await templates.thumbFile(String(req.query.scope), String(req.query.id ?? ""));
  if (!file || !fs.existsSync(file)) return res.status(404).end();
  res.sendFile(file);
});
app.post("/api/templates/use", async (req, res) => {
  try {
    const template = await templates.use(req.body?.scope, String(req.body?.id ?? ""));
    await rememberTemplate(`${template.scope}:${template.id}`);
    res.json({ template });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.post("/api/templates/edit", async (req, res) => {
  try {
    res.json({ template: await templates.edit(req.body?.scope, String(req.body?.id ?? ""), { name: req.body?.name, folder: req.body?.folder }) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.get("/api/templates/deleted", async (req, res) => {
  try {
    res.json({ deleted: await templates.deleted(req.query.scope === "team" ? "team" : "mine") });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.post("/api/templates/restore", async (req, res) => {
  try {
    res.json({ template: await templates.restore(req.body?.scope, String(req.body?.entry ?? "")) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.post("/api/templates/delete", async (req, res) => {
  try {
    await templates.remove(req.body?.scope, String(req.body?.id ?? ""));
    res.json({ ok: true });
  } catch (err) {
    res.status(403).json({ error: err.message });
  }
});

/* ---------------- uploads & deck imports ---------------- */

app.post("/api/upload", express.raw({ type: "*/*", limit: "100mb" }), async (req, res) => {
  const ext = path.extname(String(req.query.name ?? "")).toLowerCase();
  if (CONVERT_IMAGE.has(ext)) {
    try {
      const file = await convertToPng(req.body, ext, UPLOADS);
      return res.json({ url: `/uploads/${file}`, ...(ext === ".gif" && gifIsAnimated(req.body) ? { animated: true } : {}) });
    } catch {
      return res.status(400).json({ error: `Couldn't read ${path.basename(String(req.query.name))} as a picture.` });
    }
  }
  if (!KEEP_IMAGE.has(ext) && !(ext === ".svg" && req.query.svg)) {
    return res.status(400).json({ error: "Use a PNG, JPEG, WebP, HEIC, GIF, TIFF or BMP image." });
  }
  const hash = crypto.createHash("sha1").update(req.body).digest("hex").slice(0, 12);
  await fsp.writeFile(path.join(UPLOADS, `${hash}${ext}`), req.body);
  res.json({ url: `/uploads/${hash}${ext}` });
});

app.post("/api/pptx-charts", async (req, res) => {
  try {
    res.json({ charts: await readCharts(await deckOf(req)) });
  } catch (err) {
    res.status(400).json({ error: `Couldn't read that file as a .pptx (${err.message})` });
  }
});

app.post("/api/pptx-deck", async (req, res) => {
  try {
    const body = await deckOf(req);
    if (/\.pdf$/.test(String(req.query.deck))) {
      const slides = await readPdfDeck(body);
      res.json({ slides, charts: [] });
      if (req.query.name) await rememberDeck(body, String(req.query.name)).catch(() => {});
      return;
    }
    const counts = await pictureCounts(body).catch(() => []);
    const real = Object.fromEntries(counts.map((c) => [c.n, { realPictures: c.total - c.decoration, alts: c.alts, notes: c.notes }]));
    // A picture filling a slide with nothing else on it is the slide, not its background.
    const whole = new Set(counts.filter((c) => c.sole).map((c) => c.n));
    const slides = (await readDeck(body)).map((s) => ({ ...s, realPictures: 0, ...real[s.n], ...(whole.has(s.n) && !s.boxes.length && !s.tables.length ? { realPictures: 1 } : {}) }));
    res.json({ slides, charts: await readCharts(body) });
    if (req.query.name) await rememberDeck(body, String(req.query.name)).catch(() => {});
  } catch (err) {
    res.status(400).json({ error: `Couldn't read that ${/\.pdf$/.test(String(req.query.deck)) ? "PDF" : "file as a .pptx"} (${err.message})` });
  }
});

app.post("/api/pptx-pictures", async (req, res) => {
  try {
    const body = await deckOf(req);
    if (req.query.slides) {
      const slides = String(req.query.slides).split(",").map((n) => Math.max(1, Number(n) || 1));
      return res.json({ slides: await picturesOnSlides(body, slides, UPLOADS) });
    }
    if (!req.query.slide) return res.json({ counts: await pictureCounts(body) });
    res.json(await slidePictures(body, Math.max(1, Number(req.query.slide) || 1), UPLOADS));
  } catch (err) {
    res.status(400).json({ error: `Couldn't read the pictures on that slide (${err.message})` });
  }
});

app.post("/api/pptx-scene", async (req, res) => {
  try {
    res.json(await slideScene(await deckOf(req), Math.max(1, Number(req.query.slide) || 1), UPLOADS));
  } catch (err) {
    res.status(400).json({ error: `Couldn't take that slide apart (${err.message})` });
  }
});

app.post("/api/pptx", async (req, res) => {
  try {
    res.json({ slides: await readSlides(await deckOf(req)) });
  } catch (err) {
    res.status(400).json({ error: `Couldn't read that file as a .pptx (${err.message})` });
  }
});

app.post("/api/deck-images", async (req, res) => {
  const ext = path.extname(String(req.query.name ?? "")).toLowerCase();
  if (![".pptx", ".ppt", ".key", ".pdf"].includes(ext)) {
    return res.status(400).json({ error: "Use a PowerPoint (.pptx), Keynote or PDF file." });
  }
  try {
    const body = await deckOf(req);
    res.json(await deckImages(body, ext, UPLOADS));
    await rememberDeck(body, String(req.query.name)).catch(() => {});
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/choose-folder", async (req, res) => {
  const s = await readSettings();
  const start = [req.body?.current, s.defaultExportFolder, os.homedir()].find((f) => f && fs.existsSync(f));
  const folder = await (desktopHooks.chooseFolder ?? chooseFolder)(start, String(req.body?.prompt || "Choose folder:"));
  res.json({ folder });
});

/* ---------------- saved sets ---------------- */

app.get("/api/sets", async (_req, res) => res.json({ sets: await sets.list() }));
app.get("/api/sets/:id", async (req, res) => {
  const s = await sets.read(req.params.id);
  if (!s) return res.status(404).json({ error: "That script isn't saved here." });
  res.json(s);
});
app.post("/api/sets", async (req, res) => {
  try {
    res.json(await sets.save(req.body));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
// A clip beside a script, for the page to take a frame of: only one the saved set names.
app.get("/api/sets/:id/file", async (req, res) => {
  const s = await sets.read(req.params.id);
  const name = String(req.query.name ?? "");
  const file = s?.files?.some((f) => f?.name === name) ? pathIn(s.folder, name) : null;
  if (!file) return res.status(404).end();
  res.sendFile(file, { dotfiles: "allow" });
});
app.post("/api/sets/remove", async (req, res) => {
  if (!(await sets.remove(req.body?.id))) return res.status(404).json({ error: "That script isn't saved here." });
  res.json({ ok: true });
});

/* ---------------- podcast projects ---------------- */

app.get("/api/podcasts", async (_req, res) => {
  const names = (await fsp.readdir(PODCASTS).catch(() => [])).filter((f) => f.endsWith(".json"));
  const list = [];
  for (const f of names) {
    const p = await readPodcast(f.replace(/\.json$/, ""));
    if (p) list.push({ id: p.id, name: p.name, updatedAt: p.updatedAt ?? "", audio: p.audio?.name ?? "", items: p.items.length });
  }
  list.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  res.json({ projects: list, ...ffmpegCanAssemble() });
});

app.get("/api/podcasts/:id", async (req, res) => {
  const p = await readPodcast(req.params.id);
  if (!p) return res.status(404).json({ error: "That podcast project isn't saved here." });
  res.json(p);
});

app.post("/api/podcasts", async (req, res) => {
  const body = req.body ?? {};
  const id = podcastId(body.id) ?? `${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
  const project = { ...fullProject(body), id, updatedAt: new Date().toISOString() };
  await fsp.mkdir(PODCASTS, { recursive: true });
  await writeJson(podcastFile(id), project);
  res.json({ id, updatedAt: project.updatedAt });
});

// Removed projects go to podcasts/removed, not away: they can be put back by hand.
app.post("/api/podcasts/remove", async (req, res) => {
  const id = podcastId(req.body?.id);
  if (!id || !fs.existsSync(podcastFile(id))) return res.status(404).json({ error: "That podcast project isn't saved here." });
  await fsp.mkdir(path.join(PODCASTS, "removed"), { recursive: true });
  await fsp.rename(podcastFile(id), path.join(PODCASTS, "removed", `${id}.json`));
  res.json({ ok: true });
});

const AUDIO_EXTS = ["mp3", "wav", "m4a", "aac", "aif", "aiff", "flac"];
app.post("/api/podcasts/choose-audio", async (req, res) => {
  const start = [req.body?.current && path.dirname(req.body.current), os.homedir()].find((f) => f && fs.existsSync(f));
  const file = desktopHooks.chooseFile
    ? await desktopHooks.chooseFile(start, "Choose the episode's audio", AUDIO_EXTS)
    : await chooseFile(start, "Choose the episode's audio:", ["public.audio"]);
  if (!file) return res.json({ audio: null });
  try {
    res.json({ audio: { path: file, name: path.basename(file), duration: await audioSeconds(file) } });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// The episode's audio, for listening in the workspace: only the file a saved project names.
app.get("/api/podcasts/:id/audio", async (req, res) => {
  const p = await readPodcast(req.params.id);
  if (!p?.audio?.path || !fs.existsSync(p.audio.path)) return res.status(404).end();
  res.sendFile(p.audio.path, { dotfiles: "allow" });
});

// The meter's levels for the preview (and a short's export), worked out once for each audio file and kept beside the
// drawn parts.
app.get("/api/podcasts/:id/levels", async (req, res) => {
  const p = await readPodcast(req.params.id);
  if (!p?.audio?.path || !fs.existsSync(p.audio.path)) return res.status(404).json({ error: "The episode's audio isn't there." });
  try {
    res.json({ fps: p.fps, levels: await podcastLevels(p) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/podcasts/export", async (req, res) => {
  try {
    const job = await queuePodcast(req.body ?? {});
    res.json({ id: job.id });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/* ---------------- rendering & exports list ---------------- */

const appLabels = () => [...new Set([...Object.values(TYPES).map((k) => k.fileLabel), ...Object.keys(OLD_FILE_LABELS)])];

const slideFor = (type, props, on) => {
  const panel = panelOf(type, props);
  if (!panel) return null;
  const fps = props.fps || 30;
  const keys = slideKeys({ frames: Math.max(1, Math.round((props.durationInSeconds || 5) * fps)), fps, side: panel.side, share: panel.share, animation: props.animation });
  return { keys, on: !!on, labels: appLabels() };
};

const cleanMoments = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((m) => Number.isFinite(m?.at) && m.at >= 0 && m.at < 3600)
    .slice(0, 200)
    .map((m) => ({ at: Math.round(m.at * 1000) / 1000, label: String(m.label ?? "").slice(0, 80), ...(typeof m.kind === "string" ? { kind: m.kind.slice(0, 20) } : {}) }));

/** A clip card's sound, for its export: the app's copy of it, and when it plays. */
const soundFor = (job) => {
  if (job.type !== "clip") return null;
  const name = String(job.props?.sound?.url ?? "").match(/^\/uploads\/([a-f0-9]{12}\.(?:wav|mp3|m4a|flac))$/)?.[1];
  const file = name && path.join(UPLOADS, name);
  if (!file || !fs.existsSync(file)) throw new Error("The clip's sound isn't there any more. Choose the clip again.");
  const { at, from, long } = clipPlan(job.props);
  return { file, at, from, long };
};

const queueJob = async ({ type, props, folder, name, size, format, addToResolve: add, onTimeline, replaceEarlier, slideFootage, resolveTarget, moments, markers, premiere: toPremiere }) => {
  if (!TYPES[type]) throw new Error(`Unknown graphic type: ${type}`);
  if (!folder) throw new Error("Choose an export folder first.");
  await checkWritable(folder);
  await rememberFolder(folder);
  const s = await readSettings();
  const resolveAllowed = s.resolveEnabled !== "off";
  if (add && resolveAllowed && !resolveTarget) {
    const r = await resolveStatus();
    if (!r.ok) throw new Error(`Can't add to Resolve: ${r.reason} Untick "Add to Resolve" to export anyway.`);
    resolveTarget = {
      project: r.project,
      folder: r.folder,
      ...(onTimeline ? { place: placeOn(props, r) } : {}),
      ...(replaceEarlier ? { replace: true } : {}),
      ...(markers ? { markers: true } : {}),
      slide: slideFor(type, props, slideFootage && onTimeline),
    };
  }
  let premiereTarget = null;
  if (toPremiere && s.premiereEnabled === true) {
    if (!premiere.connected()) throw new Error(`Can't add to Premiere: its panel isn't connected. Is Premiere open, with the Motion Graphics Maker panel installed? Untick "Add to Premiere" to export anyway.`);
    if (!premiere.status().project) throw new Error(`Can't add to Premiere: no project is open there. Open one, or untick "Add to Premiere" to export anyway.`);
    const seconds = Number(toPremiere.seconds);
    premiereTarget = {
      place: !!toPremiere.place,
      at: Number.isFinite(toPremiere.at) && toPremiere.at >= 0 ? toPremiere.at : null,
      seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : null,
    };
  }
  const job = {
    id: `${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
    type,
    name: name || type,
    folder,
    format: format === "mp4" ? "mp4" : "prores",
    ...(size === "4k" ? { size: "4k" } : {}),
    props: { ...props, assetBase: "" },
    moments: cleanMoments(moments),
    status: "queued",
    progress: 0,
    createdAt: new Date().toISOString(),
    ...(resolveTarget ? { resolveTarget } : {}),
    ...(premiereTarget ? { premiereTarget } : {}),
  };
  jobs.unshift(job);
  pump();
  return job;
};

app.post("/api/render", async (req, res) => {
  try {
    const job = await queueJob(req.body ?? {});
    res.json({ id: job.id });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

let stillChain = Promise.resolve();
app.post("/api/still", async (req, res) => {
  const { type, props, folder, name, size } = req.body ?? {};
  const done = (stillChain = stillChain.then(async () => {
    if (!TYPES[type]) throw new Error(`Unknown graphic type: ${type}`);
    if (!folder) throw new Error("Choose an export folder first.");
    await checkWritable(folder);
    await rememberFolder(folder);
    const brand = await activeBrandForRender(props);
    const inputProps = { ...props, assetBase: ORIGIN, __brand: brand };
    const frame = Math.max(0, Math.round(Number(req.body?.frame) || 0));
    const tmp = path.join(os.tmpdir(), `mgm-still-${process.pid}-${Date.now()}.png`);
    try {
      await renderStillFrame({
        renderUrl: renderUrl(),
        type,
        props: inputProps,
        frame,
        output: tmp,
        scale: sizeScale(size),
        transparent: isOverlay(type, props),
      });
      return await saveVersion(tmp, folder, exportBase(TYPES[type].fileLabel, name || type, size), ".png");
    } finally {
      await fsp.rm(tmp, { force: true });
    }
  }));
  stillChain = done.catch(() => {});
  try {
    res.json({ file: await done });
  } catch (err) {
    res.status(400).json({ error: `Couldn't save the still. ${renderError(err)}` });
  }
});

/* ---------------- the review sheet ---------------- */

// The sheet being printed: its page and stills, only while the PDF's made.
const printing = new Map();
app.get("/api/review-sheet/:id", (req, res) => {
  const page = printing.get(req.params.id);
  if (!page) return res.status(404).end();
  res.type("html").send(page.html);
});
app.get("/api/review-sheet/:id/:i/:j", (req, res) => {
  const png = printing.get(req.params.id)?.pictures[req.params.i]?.[req.params.j];
  if (!png) return res.status(404).end();
  res.type("png").send(png);
});
const serveSheet = (pictures, html) => {
  const id = crypto.randomUUID();
  printing.set(id, { pictures, html: html((i, j) => `/api/review-sheet/${id}/${i}/${j}`) });
  return { url: `${ORIGIN}/api/review-sheet/${id}`, done: () => printing.delete(id) };
};
app.post("/api/review-sheet", async (req, res) => {
  const folder = String(req.body?.folder ?? "");
  const sheet = cleanSheet(req.body, (t) => Object.hasOwn(TYPES, t));
  if (!folder) return res.status(400).json({ error: "Choose a folder for it first." });
  if (!sheet.items.length) return res.status(400).json({ error: "There are no graphics to put in it." });
  const done = (stillChain = stillChain.then(async () => {
    await checkWritable(folder);
    const { pdf, failed } = await makeSheet(sheet, {
      renderUrl: renderUrl(),
      propsFor: async (g) => ({ ...g.props, assetBase: ORIGIN, __brand: await activeBrandForRender(g.props) }),
      overlay: (g) => isOverlay(g.type, g.props),
      serve: serveSheet,
      on: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    });
    const tmp = path.join(os.tmpdir(), `mgm-sheet-${process.pid}-${Date.now()}.pdf`);
    try {
      await fsp.writeFile(tmp, pdf);
      return { file: await saveVersion(tmp, folder, `Review_${slug(sheet.title)}`, ".pdf"), failed };
    } finally {
      await fsp.rm(tmp, { force: true });
    }
  }));
  stillChain = done.catch(() => {});
  try {
    res.json(await done);
  } catch (err) {
    res.status(400).json({ error: `Couldn't make the review sheet. ${renderError(err)}` });
  }
});

/* ---------------- the on-screen text file ---------------- */

app.post("/api/on-screen-text", async (req, res) => {
  const folder = String(req.body?.folder ?? "");
  const text = String(req.body?.text ?? "");
  if (!folder) return res.status(400).json({ error: "Choose a folder for it first." });
  if (!text.trim()) return res.status(400).json({ error: "There's nothing to save." });
  const tmp = path.join(os.tmpdir(), `mgm-text-${process.pid}-${crypto.randomUUID()}.txt`);
  try {
    await checkWritable(folder);
    await fsp.writeFile(tmp, text);
    res.json({ file: await saveVersion(tmp, folder, `OnScreenText_${slug(req.body?.title)}`, ".txt") });
  } catch (err) {
    res.status(400).json({ error: `Couldn't save the on-screen text. ${err.message}` });
  } finally {
    await fsp.rm(tmp, { force: true });
  }
});

const unreadable = new Set();
const readLibrary = async () => {
  const files = (await fsp.readdir(LIBRARY)).filter((f) => f.endsWith(".json"));
  const entries = await Promise.all(
    files.map(async (f) => {
      try {
        const entry = JSON.parse(await fsp.readFile(path.join(LIBRARY, f), "utf8"));
        if (typeof entry?.createdAt !== "string") throw new Error("not a saved export");
        return entry;
      } catch (err) {
        if (!unreadable.has(f)) console.error(`Leaving ${f} out of the exports list: ${err.message}`);
        unreadable.add(f);
        return null;
      }
    }),
  );
  return entries.filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};

app.get("/api/usage", async (_req, res) => res.json(await readUsage()));

app.get("/api/items", async (req, res) => {
  const pending = jobs.filter((j) => j.status !== "done");
  const busyIds = new Set(pending.map((j) => j.id));
  const saved = (await readLibrary()).filter((e) => !busyIds.has(e.id)).map((e) => ({ ...e, status: "done" }));
  const all = [...pending, ...saved];
  res.json({ items: req.query.all === "1" ? all : all.slice(0, 100), total: all.length });
});

const isBusy = (j) => ["rendering", "copying", "adding"].includes(j.status);
const exporting = () => jobs.some((j) => j.status === "queued" || isBusy(j));
const libraryFile = (id) => path.join(LIBRARY, `${id}.json`);

app.post("/api/items/remove", async (req, res) => {
  const id = String(req.body?.id ?? "");
  if (!/^[a-z0-9-]+$/.test(id)) return res.status(400).json({ error: "Bad id" });
  const job = jobs.find((j) => j.id === id);
  if (job && isBusy(job)) return res.status(409).json({ error: "Wait for this export to finish first." });
  if (job) jobs.splice(jobs.indexOf(job), 1);
  await fsp.rm(libraryFile(id), { force: true });
  res.json({ ok: true });
});

app.post("/api/items/cancel", async (req, res) => {
  const job = jobs.find((j) => j.id === req.body?.id);
  if (!job || job.status === "done" || job.status === "failed") return res.status(409).json({ error: "It isn't exporting any more." });
  if (!["queued", "rendering"].includes(job.status)) return res.status(409).json({ error: "It's being saved now, so it will finish." });
  if (job.status === "queued") {
    job.status = "failed";
    job.error = "Cancelled before it started.";
    job.wasCancelled = true;
  } else {
    job.cancelled = true;
    job.cancel?.();
  }
  res.json({ ok: true });
});

app.post("/api/items/clear", async (_req, res) => {
  for (let i = jobs.length - 1; i >= 0; i--) if (!isBusy(jobs[i]) && jobs[i].status !== "queued") jobs.splice(i, 1);
  const files = (await fsp.readdir(LIBRARY)).filter((f) => f.endsWith(".json"));
  await Promise.all(files.map((f) => fsp.rm(path.join(LIBRARY, f), { force: true })));
  res.json({ ok: true });
});

app.post("/api/items/retry", async (req, res) => {
  const failed = jobs.find((j) => j.id === req.body?.id && j.status === "failed");
  if (!failed) return res.status(404).json({ error: "That export isn't in the failed list any more." });
  try {
    await (failed.kind === "podcast" ? queuePodcast({ ...failed, name: failed.episode ?? failed.name }) : queueJob(failed));
    jobs.splice(jobs.indexOf(failed), 1);
    res.json({ ok: true });
  } catch (err) {
    failed.error = err.message;
    res.status(400).json({ error: err.message });
  }
});

/* ---------------- Optional DaVinci Resolve & Shared Graphics ---------------- */

app.get("/api/resolve/edit-request", async (_req, res) => {
  if (!fs.existsSync(EDIT_REQUEST)) return res.json({});
  const files = await readEditRequest(EDIT_REQUEST);
  if (!files) return res.json({});
  if (!files.length) return res.json({ error: "Nothing to edit: in Resolve, select a graphic's clip (or put the playhead over it), then choose Edit in Motion Graphics Maker." });
  const found = await findMade(files, { library: LIBRARY, made: MADE });
  if (found) return res.json(found);
  const fromShared = await shared.finder();
  for (const f of files) {
    const entry = await fromShared(f);
    if (entry) {
      await shared.fetchPictures(entry);
      return res.json({ entry, from: "shared" });
    }
  }
  const names = files.slice(0, 3).map((f) => path.basename(f)).join(", ");
  res.json({
    error: `Nothing the app made is selected or under the playhead in Resolve (${names}).${
      teamRoot() && fs.existsSync(teamRoot())
        ? " Graphics made before sharing began open from the exports list on the machine that made them."
        : " Connect your Team Folder in Settings to open graphics made by teammates."
    }`,
  });
});

/* ---------------- Premiere Pro (its panel checks in; see lib/premiere.mjs) ---------------- */

// Notes a graphic's result in its exports list entry.
const notePremiere = async (id, note) => {
  const file = libraryFile(id);
  try {
    const entry = JSON.parse(await fsp.readFile(file, "utf8"));
    await writeJson(file, { ...entry, premiere: note });
  } catch (err) {
    console.error(`Noting the Premiere result for ${id} failed: ${err.message}`);
  }
};

app.post("/api/premiere/checkin", async (req, res) => {
  const s = await readSettings();
  if (s.premiereEnabled !== true) return res.json({ off: true, jobs: [] });
  const b = req.body ?? {};
  const { jobs: ready, dropped, asks } = premiere.checkin({ sequence: b.sequence, project: b.project, version: b.version, build: b.build });
  for (const d of dropped) void notePremiere(d.id, { added: false, reason: "Premiere's panel didn't take it within two minutes." });
  res.json({ app: VERSION, jobs: ready, asks });
});

// The panel's answers to the app's questions (premiere.ask).
app.post("/api/premiere/answer", (req, res) => res.json({ ok: premiere.answer(req.body ?? {}) }));

// The open sequence's markers, from the panel: { sequence, fps, playhead (seconds), markers: [{ seconds, name, colour }] }.
const OUT_OF_DATE = "The Premiere panel is out of date: click Install the Premiere panel in Settings › Integrations.";
app.post("/api/premiere/markers", async (_req, res) => {
  try {
    if (premiere.status().outOfDate) throw new Error(OUT_OF_DATE);
    res.json(await premiere.ask("markers"));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Removes the markers a graphic was timed from (`markers`: [{ seconds, colour }]) from the sequence they're on.
app.post("/api/premiere/markers/remove", async (req, res) => {
  try {
    if (premiere.status().outOfDate) throw new Error(OUT_OF_DATE);
    res.json(await premiere.ask("removeMarkers", { sequence: String(req.body?.sequence ?? ""), markers: req.body?.markers ?? [] }));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/premiere/done", async (req, res) => {
  const b = req.body ?? {};
  const item = premiere.done(String(b.id ?? ""));
  if (!item) return res.json({ ok: false });
  await notePremiere(item.id, premiereNote(b));
  console.log(b.ok ? `Added ${item.file} to Premiere${Number.isInteger(b.track) ? ` on V${b.track + 1}` : ""}` : `Premiere couldn't add ${item.file}: ${b.reason}`);
  res.json({ ok: true });
});

app.get("/api/premiere", (_req, res) => res.json(premiere.status()));

// Installs (or updates) the panel in Premiere with Adobe's own installer, from the panel's files in graphics/premiere.
const UPIA = "/Library/Application Support/Adobe/Adobe Desktop Common/RemoteComponents/UPI/UnifiedPluginInstallerAgent/UnifiedPluginInstallerAgent.app/Contents/MacOS/UnifiedPluginInstallerAgent";
app.post("/api/premiere/install", async (_req, res) => {
  if (!fs.existsSync(UPIA)) return res.status(400).json({ error: "Adobe's plugin installer wasn't found. Is Premiere Pro (or the Creative Cloud app) installed?" });
  const dir = path.join(here, "premiere");
  const ccx = path.join(os.tmpdir(), `mgm-premiere-${process.pid}-${Date.now()}.ccx`);
  try {
    // build.txt says which files it was installed from, so an out-of-date panel shows (premiere.status().outOfDate).
    const stamp = path.join(os.tmpdir(), `mgm-premiere-build-${process.pid}`);
    await fsp.mkdir(stamp, { recursive: true });
    await fsp.writeFile(path.join(stamp, "build.txt"), premiereBuild);
    await run("/usr/bin/zip", ["-q", "-X", "-j", ccx, ...["manifest.json", "index.html", "main.js", "panel.js"].map((f) => path.join(dir, f)), path.join(stamp, "build.txt")]);
    await fsp.rm(stamp, { recursive: true, force: true });
    // Adobe's installer says it worked but keeps the old files when the version is the same, so the old panel goes
    // first (nothing to remove is fine).
    await run(UPIA, ["--remove", "Motion Graphics Maker"]).catch(() => {});
    const { stdout } = await run(UPIA, ["--install", ccx]);
    if (!/Successful/i.test(stdout)) throw new Error(stdout.trim().split("\n").pop() || "the installer didn't say it worked");
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: `Couldn't install the panel: ${err.message}` });
  } finally {
    await fsp.rm(ccx, { force: true });
  }
});

// Removes the panel from Premiere (Adobe's installer again); Premiere drops it when it next opens.
app.post("/api/premiere/uninstall", async (_req, res) => {
  if (!fs.existsSync(UPIA)) return res.status(400).json({ error: "Adobe's plugin installer wasn't found." });
  try {
    const { stdout } = await run(UPIA, ["--remove", "Motion Graphics Maker"]);
    if (!/Successful/i.test(stdout)) throw new Error(stdout.trim().split("\n").pop() || "the installer didn't say it worked");
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: `Couldn't remove the panel: ${err.message}` });
  }
});

app.get("/api/resolve", async (_req, res) => {
  const s = await readSettings();
  if (s.resolveEnabled === "off") return res.json({ ok: false, state: "off", reason: "Disabled in Settings." });
  res.json(await resolveStatus());
});

// A script's own clip, as it is, onto the timeline: the file the set names, on free tracks (23 Dec 2026).
app.post("/api/resolve/clip", async (req, res) => {
  const { set, name, timeline, frame } = req.body ?? {};
  const s = await sets.read(set);
  const file = s?.files?.some((f) => f?.name === name) ? pathIn(s.folder, name) : null;
  if (!file) return res.status(404).json({ error: `${name} isn't in the script's folder any more.` });
  if (typeof timeline !== "string" || !Number.isFinite(frame)) return res.status(400).json({ error: "Read the timeline again first." });
  const r = await addToResolve(file, undefined, { timeline, at: frame }, [], null, null, true);
  if (!r.ok) return res.status(400).json({ error: r.reason });
  if (!r.placed) return res.status(400).json({ error: `It's in the media pool, but not on the timeline. ${r.placeReason ?? ""}` });
  res.json({ track: r.placed.track, ...(r.soundReason ? { warning: r.soundReason } : {}) });
});

app.post("/api/resolve/add", async (req, res) => {
  const id = String(req.body?.id ?? "");
  if (!/^[a-z0-9-]+$/.test(id)) return res.status(400).json({ error: "Bad id" });
  let entry;
  try {
    entry = JSON.parse(await fsp.readFile(libraryFile(id), "utf8"));
  } catch {
    return res.status(404).json({ error: "That export isn't in the list any more." });
  }
  if (!fs.existsSync(entry.file)) return res.status(400).json({ error: `The file isn't there: ${entry.file}.` });
  let place;
  if (req.body?.onTimeline) {
    const now = await resolveStatus();
    if (!now.ok) return res.status(400).json({ error: now.reason });
    try {
      place = placeOn(entry.props, now);
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
  }
  const r = await addToResolve(
    entry.file,
    undefined,
    place,
    req.body?.replaceEarlier ? await ownEarlier(entry.file, entry.props) : [],
    slideFor(entry.type, entry.props, req.body?.slideFootage && place),
    { moments: entry.moments, on: false },
    entry.type === "clip",
  );
  if (!r.ok) return res.status(400).json({ error: r.reason });
  entry.resolve = { added: true, project: r.project.name, folder: r.folder.name, at: new Date().toISOString(), ...placedNote(r, place) };
  await writeJson(libraryFile(id), entry);
  res.json({ ok: true, resolve: entry.resolve });
});

app.post("/api/resolve/frame", async (_req, res) => {
  const tmp = path.join(os.tmpdir(), `mgm-frame-${crypto.randomBytes(4).toString("hex")}.jpg`);
  try {
    const r = await resolveFrame(tmp, appLabels());
    if (!r.ok) return res.status(400).json({ error: r.reason });
    const body = await fsp.readFile(tmp);
    const name = `${crypto.createHash("sha1").update(body).digest("hex").slice(0, 12)}.jpg`;
    await fsp.writeFile(path.join(UPLOADS, name), body);
    res.json({ url: `/uploads/${name}`, hidden: r.hidden });
  } catch (e) {
    res.status(400).json({ error: `Couldn't get the frame from Resolve: ${e.message}` });
  } finally {
    await fsp.rm(tmp, { force: true });
  }
});

app.get("/api/resolve/transcript", async (req, res) => {
  const seconds = Math.min(900, Math.max(5, Number(req.query.seconds) || 900));
  const back = Math.min(60, Math.max(0, Number(req.query.back) || 0));
  const r = await resolveTranscript(appLabels(), seconds, { fromIn: req.query.from === "in", back, whole: req.query.whole === "1" });
  if (!r.ok) return res.status(400).json({ error: r.reason });
  res.json({ ...r, mac: r.untranscribed.length ? await macSupport() : undefined });
});

const clipIds = (body) => (Array.isArray(body?.ids) ? body.ids.filter((x) => typeof x === "string" && /^[\w-]+$/.test(x)) : []);
// On this Mac (lib/transcribe.mjs): a queue that carries on if the dialog's closed, as the words are kept on the clips.
const transcriber = createTranscriber({ clipFiles: resolveClipFiles, write: resolveSetTranscript });
app.get("/api/transcribe", (_req, res) => res.json({ jobs: transcriber.list() }));
app.post("/api/transcribe", async (req, res) => {
  const ids = clipIds(req.body);
  if (!ids.length) return res.status(400).json({ error: "No clips to transcribe." });
  try {
    await transcriber.start(ids, req.body.again === true);
    res.json({ jobs: transcriber.list() });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
app.post("/api/transcribe/language", async (_req, res) => {
  try {
    await getLanguage();
    res.json(await macSupport());
  } catch (e) {
    res.status(400).json({ error: `Couldn't get the language from Apple: ${e.message}` });
  }
});

app.post("/api/resolve/transcribe", async (req, res) => {
  const ids = clipIds(req.body);
  if (!ids.length) return res.status(400).json({ error: "No clips to transcribe." });
  const r = await resolveTranscribe(ids);
  if (!r.ok) return res.status(400).json({ error: r.reason });
  res.json({ transcribed: r.transcribed });
});

const admin = async () => (await readSettings()).admin === true;
app.get("/api/shared/list", async (_req, res) => {
  const me = firstName(USER.name);
  const list = await shared.list({ me, admin: await admin() });
  res.json({ reachable: list !== null, list: list ?? [], me, dev: DEV, waiting: await shared.waiting() });
});

app.post("/api/shared/hide", async (req, res) => {
  const graphicId = String(req.body?.graphicId ?? "");
  const me = firstName(USER.name);
  const it = ((await shared.list({ me, admin: await admin() })) ?? []).find((g) => g.graphicId === graphicId);
  if (!it) return res.status(404).json({ error: "That graphic isn't in the team list (or Team Folder isn't reachable)." });
  if (!it.canHide) return res.status(403).json({ error: `Only ${it.by ?? "whoever made it"} can hide that graphic.` });
  await shared.hide(graphicId, me);
  res.json({ ok: true });
});

app.post("/api/shared/clear-dev", async (_req, res) => {
  if (!DEV) return res.status(403).json({ error: "Only the dev copy can clear its shared graphics." });
  const root = sharedGraphicsDir();
  if (!root) return res.json({ cleared: 0 });
  try {
    res.json({ cleared: await clearDevShared({ root, queue: TO_SHARE, dataDir: DATA }) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/shared/open", async (req, res) => {
  const entry = await shared.byExport(String(req.body?.id ?? ""));
  if (!entry) return res.status(404).json({ error: teamRoot() && fs.existsSync(teamRoot()) ? "That graphic isn't in the shared graphics." : "Team Folder isn't reachable." });
  const missing = await shared.fetchPictures(entry);
  res.json({ entry, missing });
});

app.post("/api/resolve/replace-clip", async (req, res) => {
  const file = String(req.body?.file ?? "");
  const newerFile = String(req.body?.with ?? "");
  const ours = (f) => /^[A-Za-z]+_.+_v\d+\.(mov|mp4)$/i.test(path.basename(f));
  if (!ours(file) || !ours(newerFile)) return res.status(400).json({ error: "Only the app's own exports can be swapped." });
  if (!fs.existsSync(newerFile)) return res.status(400).json({ error: `The newer version isn't there: ${newerFile}.` });
  const entry = (await madeIndex({ library: LIBRARY, made: MADE }))(newerFile) ?? (await (await shared.finder())(newerFile));
  const r = await resolveReplaceClip(file, newerFile, entry ? slideFor(entry.type, entry.props, false) : null, entry?.moments ?? []);
  if (!r.ok) return res.status(400).json({ error: r.reason });
  res.json({ replaced: r.replaced });
});

app.get("/api/resolve/timeline-check", async (_req, res) => {
  const r = await resolveTimeline(appLabels());
  if (!r.ok) return res.status(400).json({ error: r.reason });
  const mine = await madeIndex({ library: LIBRARY, made: MADE });
  const fromShared = await shared.finder();
  const made = async (f) => mine(f) ?? (await fromShared(f).then((e) => (e ? { ...e, shared: true } : null)));
  const exportsOf = (graphicId) => {
    const seen = new Map();
    for (const e of [...mine.entries, ...fromShared.entries]) if (e.props?.graphicId === graphicId && !seen.has(e.file)) seen.set(e.file, e);
    return [...seen.values()];
  };
  const rows = await checkClips(r.timeline, r.clips, { made, later: laterVersions, exists: (f) => fs.existsSync(f), me: firstName(USER.name), exportsOf });
  res.json({ project: r.project, timeline: r.timeline, rows });
});

app.post("/api/resolve/clip-markers", async (req, res) => {
  const timeline = String(req.body?.timeline ?? "");
  const track = Math.round(Number(req.body?.track));
  const start = Math.round(Number(req.body?.start));
  const file = String(req.body?.file ?? "");
  if (!timeline || !(track >= 1) || !(start >= 0)) return res.status(400).json({ error: "Which clip?" });
  let moments = [];
  if (req.body?.add) {
    const entry = (await madeIndex({ library: LIBRARY, made: MADE }))(file) ?? (await (await shared.finder())(file));
    moments = entry?.moments ?? [];
    if (!moments.length) return res.status(400).json({ error: "This clip's export doesn't have saved moments. Export it again to add markers." });
  }
  const r = await resolveClipMoments({ timeline, track, start }, moments);
  if (!r.ok) return res.status(400).json({ error: r.reason });
  res.json({ done: r.done });
});

app.post("/api/resolve/playhead", async (req, res) => {
  const timeline = String(req.body?.timeline ?? "");
  const frame = Number(req.body?.frame);
  if (!timeline || !Number.isFinite(frame)) return res.status(400).json({ error: "No place to go to." });
  const r = await resolveGoTo(timeline, frame);
  if (!r.ok) return res.status(400).json({ error: r.reason });
  res.json({ ok: true });
});

app.get("/api/resolve/markers", async (_req, res) => {
  const r = await resolveMarkers();
  if (!r.ok) return res.status(400).json({ error: r.reason });
  res.json(r);
});

app.post("/api/resolve/markers/remove", async (req, res) => {
  const timeline = String(req.body?.timeline ?? "");
  const markers = (Array.isArray(req.body?.markers) ? req.body.markers : [])
    .map((m) => ({ frame: Math.round(Number(m?.frame)), colour: String(m?.colour ?? "") }))
    .filter((m) => Number.isFinite(m.frame) && m.frame >= 0 && /^[A-Za-z]+$/.test(m.colour));
  if (!timeline || !markers.length) return res.status(400).json({ error: "No markers to remove" });
  const r = await removeResolveMarkers(timeline, markers);
  if (!r.ok) return res.status(400).json({ error: r.reason });
  res.json({ ok: true, removed: r.removed });
});

// A graphic's draft markers: put on the open timeline to drag, read back, and taken away.
app.get("/api/resolve/drafts", async (_req, res) => {
  const r = await resolveDrafts();
  if (!r.ok) return res.status(400).json({ error: r.reason });
  res.json(r);
});

app.post("/api/resolve/drafts", async (req, res) => {
  const text = (v, max) => (typeof v === "string" && v && v.length <= max ? v : null);
  const timeline = text(req.body?.timeline, 100);
  const fps = Number(req.body?.fps);
  const graphics = (Array.isArray(req.body?.graphics) ? req.body.graphics : []).slice(0, 200).flatMap((g) => {
    const id = text(g?.id, 300);
    const check = text(g?.check, 20);
    const marks = (Array.isArray(g?.marks) ? g.marks : [])
      .slice(0, 200)
      .map((m) => ({ part: String(m?.part ?? ""), at: Number(m?.at), name: String(m?.name ?? "") }))
      .filter((m) => /^[a-z0-9]{1,6}$/.test(m.part) && Number.isFinite(m.at) && m.at >= 0);
    return id && check && /^[a-z0-9]+$/.test(check) && marks.length ? [{ id, check, marks }] : [];
  });
  if (!timeline || !(fps > 0) || !graphics.length) return res.status(400).json({ error: "No markers to put in" });
  const r = await putResolveDrafts(timeline, fps, graphics);
  if (!r.ok) return res.status(400).json({ error: r.reason });
  res.json(r);
});

app.post("/api/resolve/drafts/remove", async (req, res) => {
  const timeline = String(req.body?.timeline ?? "");
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).filter((i) => typeof i === "string" && i);
  if (!timeline || !ids.length) return res.status(400).json({ error: "No markers to remove" });
  const r = await removeResolveDrafts(timeline, ids);
  if (!r.ok) return res.status(400).json({ error: r.reason });
  res.json({ ok: true, removed: r.removed });
});

app.post("/api/reveal", async (req, res) => {
  const file = String(req.body?.file ?? "");
  if (!file || !fs.existsSync(file)) return res.status(404).json({ error: "File not found" });
  await revealInFileManager(file);
  res.json({ ok: true });
});

/* ---------------- quit, window, and updates ---------------- */

let quitting = false;
const quit = async (reason) => {
  if (quitting) return;
  quitting = true;
  console.log(`\n${reason}`);
  const deadline = Date.now() + 120_000;
  while (jobs.some((j) => j.status === "copying" || j.status === "adding") && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 250));
  }
  if (desktopHooks.onQuit) {
    await desktopHooks.onQuit(reason);
    return;
  }
  process.exit(0);
};
export const isExporting = () => exporting();
export const stopServer = (reason = "Stopping.") => quit(reason);
if (!ELECTRON) {
  process.on("SIGHUP", () => quit("Terminal window closed: stopping."));
  process.on("SIGTERM", () => quit("Stopping."));
  process.on("SIGINT", () => quit("Stopping."));
}

const QUIT_ON_CLOSE = (!DEV && !ELECTRON) || process.env.MGM_QUIT_ON_CLOSE === "1";
const GRACE = 15_000;
let pages = 0;
let closeTimer = null;
const quitIfClosed = () => {
  closeTimer = null;
  if (pages > 0 || quitting) return;
  if (exporting()) {
    closeTimer = setTimeout(quitIfClosed, 2000);
    return;
  }
  quit("Window closed: stopping.");
};
const quitIfNoPage = (ms) => {
  if (!QUIT_ON_CLOSE) return;
  clearTimeout(closeTimer);
  closeTimer = setTimeout(quitIfClosed, ms);
};
quitIfNoPage(5 * 60_000);

app.get("/api/presence", (req, res) => {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  res.write(": open\n\n");
  pages++;
  clearTimeout(closeTimer);
  const ping = setInterval(() => res.write(": ping\n\n"), 30_000);
  req.on("close", () => {
    clearInterval(ping);
    pages--;
    if (!pages) quitIfNoPage(GRACE);
  });
});

app.post("/api/show", (_req, res) => {
  if (desktopHooks.showWindow) desktopHooks.showWindow();
  else openAppWindow(ORIGIN, pages > 0);
  res.json({ ok: true });
});

app.post("/api/quit", (req, res) => {
  if (exporting() && !req.body?.force) return res.status(409).json({ error: "An export is still running." });
  res.json({ ok: true });
  setTimeout(() => quit("Quit from the page."), 100);
});

const GITHUB_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const effectiveGithubRepo = (s) => {
  const raw = String(s?.githubRepo || DEFAULT_GITHUB_REPO || "").trim();
  return GITHUB_REPO_RE.test(raw) ? raw : "";
};

const pickDmgAsset = (assets) => {
  if (!Array.isArray(assets)) return null;
  const dmgs = assets.filter((a) => typeof a?.name === "string" && /\.dmg$/i.test(a.name) && typeof a?.browser_download_url === "string");
  return dmgs.find((a) => /arm64/i.test(a.name)) ?? dmgs[0] ?? null;
};

let updateDownload = {
  active: false,
  version: null,
  file: null,
  received: 0,
  total: 0,
  done: false,
  error: null,
};

const readLatest = async (opts = {}) => {
  const s = await readSettings();
  const source = opts.source ?? s.updateSource;
  if (source === "off") return null;
  if (source === "team") {
    const dir = INSTALL?.releaseDir || teamRoot();
    if (!dir) return null;
    try {
      return JSON.parse(await fsp.readFile(path.join(dir, "latest.json"), "utf8"));
    } catch {
      return null;
    }
  }
  if (source === "github") {
    const repo = effectiveGithubRepo(s);
    if (!repo) return null;
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "MotionGraphicsMaker" },
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) return null;
      const rel = await r.json();
      const version = String(rel.tag_name ?? "").replace(/^v/i, "").trim();
      if (!/^\d+\.\d+\.\d+/.test(version)) return null;
      const lines = String(rel.body ?? "")
        .split("\n")
        .map((l) => l.replace(/^[-*#>\s]+/, "").trim())
        .filter(Boolean)
        .slice(0, 12);
      const dmg = pickDmgAsset(rel.assets);
      return {
        version,
        notes: { [version]: lines },
        url: typeof rel.html_url === "string" ? rel.html_url : `https://github.com/${repo}/releases`,
        downloadUrl: dmg?.browser_download_url ?? null,
        downloadName: dmg?.name ?? null,
        downloadSize: typeof dmg?.size === "number" ? dmg.size : 0,
      };
    } catch {
      return null;
    }
  }
  return null;
};

const previousVersion = () => {
  if (!INSTALL) return null;
  const dir = path.join(INSTALL.installDir, "app-previous");
  try {
    if (!fs.existsSync(path.join(dir, "installed.json"))) return null;
    const { version } = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    return newer(VERSION, version) ? version : null;
  } catch {
    return null;
  }
};

app.get("/api/update", async (req, res) => {
  const s = await refreshSettings();
  const includeSkipped = req.query.includeSkipped === "1";
  const repo = effectiveGithubRepo(s);
  const latest = await readLatest();
  const notes = Object.entries(latest?.notes ?? {})
    .filter(([v]) => newer(v, VERSION) && !newer(v, latest.version))
    .sort(([a], [b]) => (newer(a, b) ? -1 : 1))
    .map(([version, lines]) => ({ version, lines }));
  const isNewer = Boolean(latest && newer(latest.version, VERSION));
  const skipped = Boolean(latest?.version && s.skippedVersion === latest.version);
  res.json({
    installed: Boolean(INSTALL),
    source: s.updateSource,
    githubRepo: repo,
    configured: s.updateSource === "github" ? Boolean(repo) : s.updateSource === "team" ? Boolean(INSTALL?.releaseDir || teamRoot()) : false,
    current: VERSION,
    latest: latest?.version ?? null,
    available: isNewer && (includeSkipped || !skipped),
    skipped,
    skippedVersion: s.skippedVersion || "",
    notes,
    url: latest?.url ?? null,
    downloadUrl: latest?.downloadUrl ?? null,
    downloadName: latest?.downloadName ?? null,
    downloadSize: latest?.downloadSize ?? 0,
    canInAppUpdate: Boolean(INSTALL?.releaseDir && s.updateSource === "team"),
    download: updateDownload,
    previous: previousVersion(),
  });
});

app.get("/api/update/status", (_req, res) => {
  res.json({ download: updateDownload });
});

// Version 3, still in ~/Applications after the switch (oldVersion.mjs): offered for the Trash in Settings › Updates.
// Not from the dev copy (unless MGM_OLD_INSTALL_DIR says where to look), nor if this copy is the one there.
const oldVersionDir = () =>
  (DEV && !process.env.MGM_OLD_INSTALL_DIR) || (INSTALL && path.resolve(INSTALL.installDir) === path.resolve(oldInstallDir())) ? null : oldInstallDir();
app.get("/api/old-version", async (_req, res) => {
  const dir = oldVersionDir();
  const found = dir ? findOldVersion(dir) : null;
  res.json({ found, running: found ? await oldVersionRunning(dir) : false });
});
app.post("/api/old-version/remove", async (_req, res) => {
  const dir = oldVersionDir();
  if (!dir) return res.status(400).json({ error: "Version 3 isn't installed here." });
  const r = await removeOldVersion({ dir, ...(desktopHooks.trashItem ? { trash: desktopHooks.trashItem } : {}) });
  if (!r.ok) return res.status(400).json({ error: r.reason });
  res.json(r);
});

app.post("/api/update/skip", async (req, res) => {
  const version = String(req.body?.version ?? "").trim();
  await updateSettings((s) => {
    s.skippedVersion = version;
  });
  await refreshSettings();
  res.json({ ok: true, skippedVersion: version });
});

app.post("/api/update/download", async (req, res) => {
  if (updateDownload.active) return res.json({ ok: true, download: updateDownload });
  const latest = await readLatest({ source: "github" });
  if (!latest || !newer(latest.version, VERSION)) {
    return res.status(400).json({ error: "No newer GitHub release found." });
  }
  if (!latest.downloadUrl || !/^https:\/\/(github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)\//i.test(latest.downloadUrl)) {
    if (latest.url) await openFileOrUrl(latest.url).catch(() => {});
    return res.json({ ok: true, openedUrl: latest.url ?? null });
  }
  const safeName = path.basename(latest.downloadName || `Motion-Graphics-Maker-${latest.version}.dmg`).replace(/[^a-z0-9._ -]/gi, "-");
  const downloadsDir = path.join(os.homedir(), "Downloads");
  await fsp.mkdir(downloadsDir, { recursive: true });
  let dest = path.join(downloadsDir, safeName);
  if (fs.existsSync(dest)) {
    const ext = path.extname(safeName);
    const stem = safeName.slice(0, -ext.length);
    dest = path.join(downloadsDir, `${stem}-${Date.now()}${ext}`);
  }
  updateDownload = {
    active: true,
    version: latest.version,
    file: dest,
    received: 0,
    total: latest.downloadSize || 0,
    done: false,
    error: null,
  };
  res.json({ ok: true, download: updateDownload });

  (async () => {
    const part = `${dest}.partial`;
    try {
      const r = await fetch(latest.downloadUrl, {
        headers: { "User-Agent": "MotionGraphicsMaker" },
        redirect: "follow",
      });
      if (!r.ok || !r.body) throw new Error(`Download failed (HTTP ${r.status}).`);
      const total = Number(r.headers.get("content-length") || 0) || latest.downloadSize || 0;
      updateDownload.total = total;
      const out = fs.createWriteStream(part);
      for await (const chunk of r.body) {
        updateDownload.received += chunk.length;
        if (!out.write(chunk)) await new Promise((resolve) => out.once("drain", resolve));
      }
      await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
      await fsp.rename(part, dest);
      updateDownload = { ...updateDownload, active: false, done: true, error: null };
      await openFileOrUrl(dest).catch(() => revealInFileManager(dest).catch(() => {}));
    } catch (err) {
      await fsp.rm(part, { force: true }).catch(() => {});
      updateDownload = { ...updateDownload, active: false, done: false, error: err.message || "Download failed." };
    }
  })();
});

app.post("/api/update/open", async (req, res) => {
  const file = String(req.body?.file ?? updateDownload.file ?? "");
  if (file && fs.existsSync(file)) {
    await openFileOrUrl(file).catch(() => revealInFileManager(file).catch(() => {}));
    return res.json({ ok: true });
  }
  const url = String(req.body?.url ?? "");
  if (/^https:\/\/github\.com\//i.test(url)) {
    await openFileOrUrl(url).catch(() => {});
    return res.json({ ok: true });
  }
  res.status(400).json({ error: "Nothing to open." });
});

app.post("/api/update", async (_req, res) => {
  if (!INSTALL?.releaseDir) return res.status(400).json({ error: "Install the latest release from GitHub Releases to update." });
  if (exporting()) return res.status(409).json({ error: "Wait for the exports to finish first." });
  const latest = await readLatest();
  if (!latest || !newer(latest.version, VERSION)) return res.status(400).json({ error: "No newer version found." });
  const installer = path.join(INSTALL.releaseDir, "Install Motion Graphics Maker.command");
  if (!fs.existsSync(installer)) return res.status(400).json({ error: "Installer not found in the release folder." });
  const log = fs.openSync(path.join(INSTALL.installDir, "update.log"), "w");
  spawn("/usr/bin/arch", ["-arm64", "/bin/bash", installer], {
    detached: true,
    stdio: ["ignore", log, log],
    env: { ...process.env, MGM_UPDATE: "1", MGM_INSTALL_DIR: INSTALL.installDir, MGM_RELEASE_DIR: INSTALL.releaseDir, MGM_PORT: String(PORT) },
  }).unref();
  await fsp.writeFile(NO_OPEN_ONCE, "");
  res.json({ ok: true, version: latest.version });
  setTimeout(() => quit(`Updating to ${latest.version}: this window can be closed.`), 100);
});

const GO_BACK = `
for _ in $(seq 1 120); do lsof -nP -iTCP:"$MGM_PORT" -sTCP:LISTEN >/dev/null 2>&1 || break; sleep 1; done
cd "$MGM_INSTALL_DIR" || exit 1
APP="$MGM_INSTALL_DIR/Motion Graphics Maker.app"
if ! mv app app-swap; then open "$APP"; exit 1; fi
if ! mv app-previous app; then mv app-swap app; open "$APP"; exit 1; fi
mv app-swap app-previous
open "$APP"
`;

app.post("/api/go-back", async (_req, res) => {
  const previous = previousVersion();
  if (!previous) return res.status(400).json({ error: "There's no earlier version to go back to." });
  if (exporting()) return res.status(409).json({ error: "Wait for the exports to finish first." });
  const log = fs.openSync(path.join(INSTALL.installDir, "update.log"), "w");
  spawn("/usr/bin/arch", ["-arm64", "/bin/bash", "-c", GO_BACK], {
    detached: true,
    stdio: ["ignore", log, log],
    env: { ...process.env, MGM_INSTALL_DIR: INSTALL.installDir, MGM_PORT: String(PORT), MGM_TO: previous },
  }).unref();
  await fsp.writeFile(NO_OPEN_ONCE, "");
  res.json({ ok: true, version: previous });
  setTimeout(() => quit(`Going back to ${previous}: this window can be closed.`), 100);
});

app.use((err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status ?? err.statusCode ?? 500;
  if (status >= 500) console.error(`Request failed: ${err.stack ?? err}`);
  const full = err.code === "ENOSPC" ? "The disk is full. Free some space and try again." : null;
  res.status(status).json({ error: full ?? (status >= 500 ? `Something went wrong: ${err.message}` : err.message) });
});

/* ---------------- UI serving (static dist/ in production, Vite HMR in dev) ---------------- */

const server = http.createServer(app);
if (USE_DIST) {
  app.use(express.static(DIST));
  app.get("*", (_req, res) => res.sendFile(path.join(DIST, "index.html")));
} else {
  const [{ createServer: createVite }, { default: react }] = await Promise.all([
    import("vite"),
    import("@vitejs/plugin-react"),
  ]);
  const vite = await createVite({
    root: path.join(here, "ui"),
    plugins: [react()],
    appType: "mpa",
    server: { middlewareMode: true, hmr: { server }, fs: { allow: [here] } },
    logLevel: "warn",
  });
  app.use(vite.middlewares);
}

export const serverReady = new Promise((resolve, reject) => {
  const onListening = () => {
    const addr = server.address();
    if (addr && typeof addr === "object") {
      PORT = addr.port;
      ORIGIN = `http://127.0.0.1:${PORT}`;
    }
    console.log(`Motion Graphics Maker running at ${ORIGIN}${USE_DIST ? " (prebuilt)" : " (dev)"}`);
    const reopened = fs.existsSync(NO_OPEN_ONCE);
    fs.rmSync(NO_OPEN_ONCE, { force: true });
    if (!process.env.NO_OPEN && !ELECTRON && !reopened) openAppWindow(ORIGIN, pages > 0);
    resolve({ port: PORT, origin: ORIGIN });
  };
  server.once("listening", onListening);
  server.once("error", (err) => {
    if (err.code === "EADDRINUSE" && ELECTRON && PORT !== 0) {
      server.listen(0, "127.0.0.1");
    } else {
      reject(err);
    }
  });
  server.listen(PORT, "127.0.0.1");
});
