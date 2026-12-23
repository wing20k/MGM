// The separate pictures on a .pptx slide, taken out at full quality: PowerPoint
// keeps each picture as its own file, with its place on the slide and its crop
// recorded separately. Each picture is saved into uploads (named by its hash, so
// the same picture is kept once) and listed with its place, its crop (fractions
// of the whole picture, as the app's crops are), its alt text, and whether it
// looks like decoration (tiny, the same picture on many slides, or filling the
// whole slide like a background), which the picker starts unticked.
// Icons and clip art come out as the SVG the deck keeps beside its PNG stand-in.
// What can't be taken out is listed as skipped, with why.
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { CONVERT_IMAGE as CONVERT, convertToPng, KEEP_IMAGE as KEEP } from "./convert-image.mjs";
import { decode, relsMap, resolve, slideOrder } from "./pptx.mjs";
import { notesText } from "./slide-scene.mjs";

const SMALL = 0.015; // a picture under 1.5% of the slide's area looks like a logo or icon

const attr = (xml, name) => xml.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];

/** A shape's box from its <a:xfrm> (off and ext), in slide units, or null. */
const xfrmOf = (xml) => {
  const m = xml.match(/<a:off x="(-?\d+)" y="(-?\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"\/>/);
  return m ? { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } : null;
};

/** A group's transform: its own box, and the box its children are drawn in. */
const groupOf = (xml) => {
  const m = xml.match(/<a:off x="(-?\d+)" y="(-?\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"\/>\s*<a:chOff x="(-?\d+)" y="(-?\d+)"\/>\s*<a:chExt cx="(\d+)" cy="(\d+)"\/>/);
  return m ? { x: +m[1], y: +m[2], w: +m[3], h: +m[4], cx: +m[5], cy: +m[6], cw: +m[7] || 1, ch: +m[8] || 1 } : null;
};

/** The pictures on each slide: [{ slide, xml, place (slide units, groups applied) }]. */
const picturesIn = (xml) => {
  const out = [];
  const groups = [];
  for (const m of xml.matchAll(/<p:grpSp>|<\/p:grpSp>|<p:pic>/g)) {
    if (m[0] === "<p:grpSp>") groups.push(groupOf(xml.slice(m.index, xml.indexOf("</p:grpSpPr>", m.index))));
    else if (m[0] === "</p:grpSp>") groups.pop();
    else {
      const pic = xml.slice(m.index, xml.indexOf("</p:pic>", m.index));
      let box = xfrmOf(pic);
      // Into each group's space, innermost first.
      for (let g = groups.length - 1; box && g >= 0; g--) {
        const t = groups[g];
        if (!t) continue;
        const sx = t.w / t.cw;
        const sy = t.h / t.ch;
        box = { x: t.x + (box.x - t.cx) * sx, y: t.y + (box.y - t.cy) * sy, w: box.w * sx, h: box.h * sy };
      }
      out.push({ xml: pic, box });
    }
  }
  return out;
};

/** What reading any slide needs: the zip, the slide size, the slides in order, and which picture files repeat. */
const openDeck = async (buffer) => {
  const zip = await JSZip.loadAsync(buffer);
  const read = (p) => zip.file(p)?.async("string");
  const pres = (await read("ppt/presentation.xml")) ?? "";
  const size = pres.match(/<p:sldSz\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/);
  const [W, H] = size ? [Number(size[1]), Number(size[2])] : [12192000, 6858000];
  const order = await slideOrder(read);
  const relsOf = async (p) => relsMap(await read(path.posix.join(path.posix.dirname(p), "_rels", `${path.posix.basename(p)}.rels`)));
  // How many slides each picture file is on: one on many slides is a logo or decoration.
  const onSlides = new Map();
  for (const p of order) {
    const files = new Set(Object.values(await relsOf(p)).filter((t) => /media\//.test(t ?? "")).map((t) => resolve(p, t)));
    for (const f of files) onSlides.set(f, (onSlides.get(f) ?? 0) + 1);
  }
  const repeated = (f) => (onSlides.get(f) ?? 0) >= Math.max(3, Math.ceil(order.length * 0.3));
  return { zip, read, W, H, order, relsOf, repeated };
};

/**
 * Slide `n` (from 1) of a .pptx → { pictures: [{ url, name, alt, place, crop,
 * decoration, why }], skipped: [{ name, why }] }. `uploads` is where pictures go.
 */
export async function slidePictures(buffer, n, uploads) {
  return readSlide(await openDeck(buffer), n, uploads);
}

/** Several slides of a .pptx → [{ n, pictures, skipped }], reading the deck once. */
export async function picturesOnSlides(buffer, slides, uploads) {
  const deck = await openDeck(buffer);
  const out = [];
  for (const n of slides) out.push({ n, ...(await readSlide(deck, n, uploads)) });
  return out;
}

/** How many pictures each slide has, how many of those look like decoration, the others' alt text, and the slide's notes, without saving any. */
export async function pictureCounts(buffer) {
  const deck = await openDeck(buffer);
  const counts = [];
  for (let n = 1; n <= deck.order.length; n++) {
    const { pictures, notes } = await readSlide(deck, n, null);
    counts.push({ n, total: pictures.length, decoration: pictures.filter((p) => p.decoration).length, sole: pictures.length === 1 && !!pictures[0].why?.startsWith("fills"), alts: pictures.filter((p) => !p.decoration).map((p) => p.alt), notes });
  }
  return counts;
}

// One slide's pictures; with `uploads` null, nothing is saved (and `url` is null).
const readSlide = async ({ zip, read, W, H, order, relsOf, repeated }, n, uploads) => {
  const slidePath = order[n - 1];
  if (!slidePath) throw new Error(`The deck has no slide ${n}.`);
  const xml = (await read(slidePath)) ?? "";
  const rels = await relsOf(slidePath);
  const pictures = [];
  const skipped = [];
  // Pictures used as a shape's fill (not separate pictures) aren't taken out.
  const fills = [...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].filter((m) => /<a:blipFill>/.test(m[0]) || /<p:blipFill>/.test(m[0]));
  for (const f of fills) skipped.push({ name: decode(attr(f[0], "name") ?? "Shape"), why: "a picture used as a shape's fill" });

  for (const { xml: pic, box } of picturesIn(xml)) {
    const name = decode(attr(pic, "name") ?? "Picture");
    const alt = decode(attr(pic, "descr") ?? "").trim();
    if (/<a:videoFile\b|<a:audioFile\b/.test(pic)) {
      skipped.push({ name, why: "a video or sound (only its still frame is a picture)" });
      continue;
    }
    const blip = pic.match(/<a:blip\b[^>]*>/)?.[0] ?? "";
    // Office icons and clip art keep an SVG beside the PNG it shows in older
    // PowerPoints: the SVG is sharp at any size, so it's taken when it's there.
    const svgId = attr(pic.match(/<asvg:svgBlip\b[^>]*>/)?.[0] ?? "", "r:embed");
    const svgFile = svgId && resolve(slidePath, rels[svgId] ?? "");
    const svg = svgFile && zip.file(svgFile) ? svgFile : null;
    const id = attr(blip, "r:embed");
    if (!id) {
      skipped.push({ name, why: attr(blip, "r:link") ? "linked to a file outside the deck" : "no picture in it" });
      continue;
    }
    const file = svg ?? resolve(slidePath, rels[id] ?? "");
    const entry = zip.file(file);
    if (!entry) {
      skipped.push({ name, why: "its picture file is missing from the deck" });
      continue;
    }
    const ext = path.extname(file).toLowerCase();
    let url = null;
    if (!KEEP.has(ext) && !CONVERT.has(ext) && ext !== ".svg") {
      skipped.push({ name, why: `a ${ext.slice(1).toUpperCase() || "unknown"} picture, which the app can't use (save it out of PowerPoint as a PNG)` });
      continue;
    }
    const data = uploads ? await entry.async("nodebuffer") : null;
    if (!uploads) {
      // Only counting.
    } else if (KEEP.has(ext) || ext === ".svg") {
      const hash = crypto.createHash("sha1").update(data).digest("hex").slice(0, 12);
      const out = `${hash}${ext === ".jpeg" ? ".jpg" : ext}`;
      if (!fs.existsSync(path.join(uploads, out))) await fsp.writeFile(path.join(uploads, out), data);
      url = `/uploads/${out}`;
    } else if (CONVERT.has(ext)) {
      try {
        url = `/uploads/${await convertToPng(data, ext, uploads)}`;
      } catch {
        skipped.push({ name, why: `a ${ext.slice(1).toUpperCase()} picture that couldn't be converted` });
        continue;
      }
    }

    // PowerPoint's crop: <a:srcRect l t r b> in thousandths of a percent of the picture.
    // Negative values pad the picture out instead; those count as no crop.
    const rect = pic.match(/<a:srcRect\b[^>]*\/?>/)?.[0] ?? "";
    const side = (k) => Math.min(0.9, Math.max(0, Number(attr(rect, k) ?? 0) / 100000));
    const crop = { t: side("t"), r: side("r"), b: side("b"), l: side("l") };
    const cropped = crop.t + crop.r + crop.b + crop.l > 0.005;
    const place = box ? { x: box.x / W, y: box.y / H, w: box.w / W, h: box.h / H } : null;
    const small = place ? place.w * place.h < SMALL : false;
    const background = place ? place.w > 0.9 && place.h > 0.9 : false;
    const many = repeated(file);
    pictures.push({
      url,
      name,
      alt,
      place,
      crop: cropped ? crop : null,
      decoration: small || many || background,
      why: many ? "on many slides" : background ? "fills the whole slide, like a background" : small ? "very small on the slide" : null,
    });
  }
  // In reading order: top to bottom, then left to right (pictures on a row together).
  pictures.sort((a, b) => {
    const ay = a.place?.y ?? 0;
    const by = b.place?.y ?? 0;
    const rowGap = Math.min(a.place?.h ?? 0, b.place?.h ?? 0) / 2;
    return Math.abs(ay - by) > rowGap ? ay - by : (a.place?.x ?? 0) - (b.place?.x ?? 0);
  });
  return { pictures, skipped, notes: await notesText(read, slidePath, rels).catch(() => "") };
};
