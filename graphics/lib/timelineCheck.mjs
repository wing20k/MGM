// The timeline check (24 Nov 2026): each of the app's clips on the open timeline, with what to look at. The clips come
// from Resolve (resolveTimeline in resolve.mjs); what each was made from comes from the exports list or the kept copies.
// A clip made on another Mac is known only by its file name (`Label_name_v01.mov`): its type, its name, and whether
// it's a side panel; a later file of its name might be another graphic, so that's said as a maybe.
import path from "node:path";
import { GRAPHIC_KINDS, OLD_FILE_LABELS, panelOf } from "../src/mgm/graphicTypes.mjs";

/** How a frame size reads: 4K, 1080p, or its pixels. */
export const sizeName = (w, h) => (w === 3840 && h === 2160 ? "4K" : w === 1920 && h === 1080 ? "1080p" : w && h ? `${w} × ${h}` : "?");

/** What a file's name says: its type (by the label it starts with, or an old one: OLD_FILE_LABELS) and the name between. */
export const fromFileName = (file) => {
  const m = path.basename(file).match(/^([A-Za-z]+)_(.+?)(?:_4K)?_v\d+\.[a-z0-9]+$/i);
  if (!m) return { type: null, name: "" };
  const type = OLD_FILE_LABELS[m[1]] ?? (Object.entries(GRAPHIC_KINDS).find(([, k]) => k.fileLabel === m[1])?.[0] ?? null);
  return { type, name: m[2].replace(/-/g, " ") };
};

/**
 * The rows, in time order: each clip with its graphic (`entry`, when this Mac made it), its `type` and `name` (from
 * the file name otherwise) and `flags`, each { kind, text, info? } (info: worth knowing, not a problem).
 * `look.made(file)` → the exports list's or kept copy's entry, or a shared one (with `by`), or null; `look.later(file)`
 * → later versions of the file, newest first; `look.exists(file)`; `look.me`: this Mac's user's first name;
 * `look.exportsOf(graphicId)`: that graphic's exports anywhere (this Mac's and the shared ones), for a newer version
 * saved in another folder.
 */
export const checkClips = async (timeline, clips, look) => {
  const onTimeline = new Set(clips.map((c) => c.file));
  const rows = [];
  for (const c of [...clips].sort((a, b) => a.start - b.start || a.track - b.track)) {
    const entry = await look.made(c.file);
    const named = fromFileName(c.file);
    const type = entry?.type ?? named.type;
    const flags = [];
    if (!look.exists(c.file)) flags.push({ kind: "offline", text: "The file isn't there: moved, renamed, or on a drive that isn't mounted." });
    // A later version is this graphic's for sure when both were made here with the same id. One whose graphic isn't
    // known (or this clip's isn't) may be another graphic that shares the name: said as a maybe. One made here from
    // another graphic isn't one.
    const id = entry?.props?.graphicId;
    let sure = null;
    let maybe = null;
    let followed = false; // a later version of this graphic is on the timeline already
    for (const f of await look.later(c.file)) {
      const other = await look.made(f);
      const otherId = other?.props?.graphicId;
      const same = !!id && otherId === id;
      const another = (!!id && !!otherId && otherId !== id) || (!!id && !!other && !otherId);
      if (onTimeline.has(f)) {
        if (same || (!another && !id)) followed = true;
        continue;
      }
      if (!look.exists(f)) continue;
      if (same) sure ??= f;
      else if (!another) maybe ??= f;
    }
    // Exported again somewhere else (another folder, or another Mac's export of it: B's graphic saved on B's Mac, then
    // exported into the project folder): the newest of this graphic's exports made after this one.
    if (id && entry?.createdAt && look.exportsOf) {
      const after = (await look.exportsOf(id)).filter((e) => e.file !== c.file && String(e.createdAt ?? "") > entry.createdAt);
      if (after.some((e) => onTimeline.has(e.file))) followed = true;
      const elsewhere = after.filter((e) => !onTimeline.has(e.file) && look.exists(e.file)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
      const sureAt = sure ? String((await look.made(sure))?.createdAt ?? "") : "";
      if (elsewhere && (!sure || String(elsewhere.createdAt) > sureAt)) sure = elsewhere.file;
    }
    const moved = sure && path.dirname(sure) !== path.dirname(c.file);
    if (sure && !followed)
      flags.push({
        kind: "newer",
        text: moved
          ? `A newer version is in another folder: ${path.basename(sure)} (in ${path.basename(path.dirname(sure))}).`
          : `A newer version isn't on this timeline: ${path.basename(sure)}.`,
        file: sure,
      });
    else if (maybe && !sure && !followed) flags.push({ kind: "maybe-newer", text: `A later file with this name is in its folder: ${path.basename(maybe)} (it may be another graphic).`, info: true, file: maybe });
    if (c.fps && timeline.fps && Math.abs(c.fps - timeline.fps) > 0.01) flags.push({ kind: "fps", text: `${c.fps} fps on a ${timeline.fps} fps timeline: Resolve retimes it.` });
    if (c.width && timeline.width && (c.width !== timeline.width || c.height !== timeline.height))
      flags.push({ kind: "size", text: `${sizeName(c.width, c.height)} on a ${sizeName(timeline.width, timeline.height)} timeline.` });
    const panel = entry ? !!panelOf(entry.type, entry.props) : type === "sidePanel";
    if (panel && !c.slid) flags.push({ kind: "slide", text: "A side panel with no footage sliding under it." });
    if (!c.enabled) flags.push({ kind: "off", text: "Switched off on the timeline, or its track is." });
    if (!entry) flags.push({ kind: "unknown", text: "Not made on this Mac or shared (made before sharing began), so Edit can't open it here.", info: true });
    else if (entry.by && look.me && entry.by !== look.me) flags.push({ kind: "by", text: `${entry.by}'s graphic: Edit opens it here, and exporting it makes a new version of it.`, info: true });
    rows.push({ ...c, entry: entry ?? null, type, name: entry?.name ?? named.name, flags });
  }
  return rows;
};
