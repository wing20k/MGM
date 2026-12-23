// One .pptx slide taken apart for the Rebuilt slide graphic: its pictures, text and drawn
// shapes (boxes, circles, arrows, with any words in them, from the slide or its SmartArt)
// as separate pieces, each where it sits on the slide, the slide's own animation as steps,
// and its speaker notes. Pictures are saved into uploads (named by their hash). Drawn
// icons keep their SVG, so they stay sharp at 4K. Shapes keep the deck's colours. What
// can't come in yet (lines, charts, tables, video) is listed as skipped, with why.
//
// Places are fractions of the slide ({ x, y, w, h }, groups applied); the app fits the
// slide into the frame. Steps use the app's own moves (src/mgm/rebuilt.tsx), with times
// in seconds: the first click at 1s, and each later click after the one before has ended.
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { CONVERT_IMAGE, convertToPng, KEEP_IMAGE } from "./convert-image.mjs";
import { decode, relsMap, resolve, slideOrder } from "./pptx.mjs";
import { fillOf, lineOf, readTheme, wordsColourOf, wordsOverShapes } from "./pptx-colours.mjs";
import { LINES, presetAdj, shapeOf } from "../src/mgm/shapePresets.mjs";

// ---- A small XML reader: enough for slide parts, which are always well formed. ----

/** XML text → { name, attrs, children, text } for the root element. */
export const parseXml = (xml) => {
  const root = { name: "#root", attrs: {}, children: [], text: "" };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (let m; (m = re.exec(xml)); ) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[3]) {
      if (m[2]) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const attrs = {};
      for (const a of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decode(a[2] ?? a[3] ?? "");
      const el = { name: m[3], attrs, children: [], text: "" };
      top.children.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6] !== undefined) top.text += decode(m[6]);
  }
  return root.children[0] ?? root;
};

const kids = (el, name) => (el?.children ?? []).filter((c) => !name || c.name === name);
const kid = (el, name) => (el?.children ?? []).find((c) => c.name === name);
/** The first element named `name` anywhere under `el`. */
const find = (el, name) => {
  for (const c of el?.children ?? []) {
    if (c.name === name) return c;
    const f = find(c, name);
    if (f) return f;
  }
  return undefined;
};
const findAll = (el, name, out = []) => {
  for (const c of el?.children ?? []) {
    if (c.name === name) out.push(c);
    findAll(c, name, out);
  }
  return out;
};
const num = (v, d = 0) => (v === undefined || v === "" || Number.isNaN(Number(v)) ? d : Number(v));

// ---- Places ----

/** An element's own box and turn from its <a:xfrm>, or null. */
const xfrmOf = (spPr) => {
  const x = kid(spPr, "a:xfrm");
  const off = kid(x, "a:off");
  const ext = kid(x, "a:ext");
  if (!off || !ext) return null;
  return {
    x: num(off.attrs.x),
    y: num(off.attrs.y),
    w: num(ext.attrs.cx),
    h: num(ext.attrs.cy),
    rot: num(x.attrs.rot) / 60000,
    flipH: x.attrs.flipH === "1",
    flipV: x.attrs.flipV === "1",
  };
};

/** A box in a group's space → the space the group sits in. */
const throughGroup = (box, g) => {
  const sx = g.w / (g.cw || 1);
  const sy = g.h / (g.ch || 1);
  return { ...box, x: g.x + (box.x - g.cx) * sx, y: g.y + (box.y - g.cy) * sy, w: box.w * sx, h: box.h * sy, rot: box.rot + g.rot };
};

/** A placeholder's place from the layout or master, when the slide doesn't give one. */
const placeholderBox = (ph, parts) => {
  const type = ph.attrs.type ?? "body";
  const idx = ph.attrs.idx;
  for (const part of parts) {
    if (!part) continue;
    for (const sp of findAll(part, "p:sp")) {
      const other = find(kid(sp, "p:nvSpPr"), "p:ph");
      if (!other) continue;
      const same = (idx !== undefined && other.attrs.idx === idx) || (other.attrs.type ?? "body") === type || (type === "ctrTitle" && other.attrs.type === "title");
      const box = same ? xfrmOf(kid(sp, "p:spPr")) : null;
      if (box) return box;
    }
  }
  return null;
};

// ---- Names ----

/** A shape without words is named by what it is. */
const SHAPE_NAMES = { rect: "box", roundRect: "box", ellipse: "circle", triangle: "triangle", rtTriangle: "triangle", diamond: "diamond", parallelogram: "box", trapezoid: "box", hexagon: "hexagon", octagon: "octagon", rightArrow: "arrow", leftArrow: "arrow", upArrow: "arrow", downArrow: "arrow", chevron: "chevron", homePlate: "arrow" };

/** "Apple with solid fill" → "apple"; "Deciduous tree outline" → "deciduous-tree". */
const nameFrom = (alt, fallback) => {
  const words = alt
    .replace(/\b(with solid fill|solid fill|outline|icon|graphic|image|picture of|a picture of)\b/gi, " ")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3);
  return words.length ? words.join("-") : fallback;
};

// ---- Pictures ----

const savePicture = async (zip, file, uploads) => {
  const entry = zip.file(file);
  if (!entry) return { why: "its picture file is missing from the deck" };
  const ext = path.extname(file).toLowerCase();
  const data = await entry.async("nodebuffer");
  if (ext === ".svg" || KEEP_IMAGE.has(ext)) {
    const hash = crypto.createHash("sha1").update(data).digest("hex").slice(0, 12);
    const out = `${hash}${ext === ".jpeg" ? ".jpg" : ext}`;
    if (!fs.existsSync(path.join(uploads, out))) await fsp.writeFile(path.join(uploads, out), data);
    return { url: `/uploads/${out}` };
  }
  if (CONVERT_IMAGE.has(ext)) {
    try {
      return { url: `/uploads/${await convertToPng(data, ext, uploads)}` };
    } catch {
      return { why: `a ${ext.slice(1).toUpperCase()} picture that couldn't be converted` };
    }
  }
  return { why: `a ${ext.slice(1).toUpperCase() || "unknown"} picture, which the app can't use (save it out of PowerPoint as a PNG)` };
};

// ---- Text ----

const paragraphs = (txBody) => {
  // All caps can be set on a run, on its paragraph, or for the whole text box.
  const boxCaps = find(kid(txBody, "a:lstStyle"), "a:defRPr")?.attrs.cap;
  return kids(txBody, "a:p").map((p) => {
    // Runs and line breaks; fields (slide numbers, dates) are left out.
    const paraCaps = find(kid(p, "a:pPr"), "a:defRPr")?.attrs.cap ?? boxCaps;
    let line = "";
    for (const c of p.children) {
      if (c.name === "a:r") {
        const t = kid(c, "a:t")?.text ?? "";
        const cap = kid(c, "a:rPr")?.attrs.cap ?? paraCaps;
        line += cap === "all" || cap === "small" ? t.toUpperCase() : t;
      } else if (c.name === "a:br") line += "\n";
    }
    return { text: line, bold: findAll(p, "a:rPr").some((r) => r.attrs.b === "1"), align: kid(p, "a:pPr")?.attrs.algn };
  });
};

// ---- The slide's own animation ----

// PowerPoint's preset effects → the app's moves. Fly-in subtypes are where it comes from.
const FLY = { 1: "top", 2: "right", 3: "top-right", 4: "bottom", 6: "bottom-right", 8: "left", 9: "top-left", 12: "bottom-left" };
const WIPE = { 1: "top", 2: "right", 4: "bottom", 8: "left" };
const ENTRANCE = { 1: "appear", 10: "fade-in", 2: "fly-in", 3: "glide-in", 12: "glide-in", 22: "grow-in", 23: "pop-in", 53: "pop-in", 21: "pop-in", 26: "pop-in", 47: "glide-in", 42: "glide-in" };
const EXIT = { 1: "disappear", 10: "fade-out", 2: "fly-out", 22: "shrink-out", 23: "pop-out", 53: "pop-out", 21: "pop-out" };
// An exit wipe from one edge clears towards the other, so it shrinks into that one.
const WIPE_OUT = { 1: "bottom", 2: "left", 4: "top", 8: "right" };
const EMPHASIS = { 6: "pulse", 26: "pulse", 8: "spin", 32: "wobble", 35: "wobble", 34: "pulse" };

const ms = (v) => (v === undefined || v === "indefinite" ? null : num(v, null));

/** An effect's length in seconds: the longest of its parts (set alone takes no time). */
const effectSeconds = (effect) => {
  let end = 0;
  for (const c of findAll(effect, "p:cBhvr")) {
    const t = kid(c, "p:cTn");
    const d = ms(t?.attrs.dur);
    if (d === null || d <= 1) continue;
    const delay = ms(kid(kid(t, "p:stCondLst"), "p:cond")?.attrs.delay) ?? 0;
    const rep = t.attrs.autoRev === "1" ? 2 : 1;
    end = Math.max(end, delay + d * rep);
  }
  return end / 1000;
};

/** The end of a motion path, as fractions of the slide from where it starts ("M 0 0 L 0.25 0.1 E"). */
const pathEnd = (effect) => {
  const p = find(effect, "p:animMotion")?.attrs.path ?? "";
  const nums = p.match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) ?? [];
  return nums.length >= 2 ? { dx: nums[nums.length - 2], dy: nums[nums.length - 1] } : null;
};

/** The slide's main sequence → [{ spid, move, at, seconds, settings }]. */
const readTiming = (slide) => {
  const main = findAll(slide, "p:cTn").find((t) => t.attrs.nodeType === "mainSeq");
  if (!main) return [];
  const out = [];
  let clock = 0; // when the last click's effects end
  let clicks = 0;
  for (const group of kids(kid(main, "p:childTnLst"), "p:par")) {
    const gt = kid(group, "p:cTn");
    const cond = ms(kid(kid(gt, "p:stCondLst"), "p:cond")?.attrs.delay);
    // A click starts 0.8s after the last one ended (the first at 1s); one set to follow
    // the one before starts when it ends, plus its own delay.
    const start = cond === null ? (clicks++ === 0 ? 1 : clock + 0.8) : clock + cond / 1000;
    let end = start;
    for (const inner of kids(kid(gt, "p:childTnLst"), "p:par")) {
      const it = kid(inner, "p:cTn");
      const d = (ms(kid(kid(it, "p:stCondLst"), "p:cond")?.attrs.delay) ?? 0) / 1000;
      for (const ep of kids(kid(it, "p:childTnLst"), "p:par")) {
        const et = kid(ep, "p:cTn");
        const cls = et?.attrs.presetClass;
        if (!cls) continue;
        const spid = find(ep, "p:spTgt")?.attrs.spid;
        if (!spid) continue;
        const id = num(et.attrs.presetID);
        const sub = num(et.attrs.presetSubtype);
        const e = (ms(kid(kid(et, "p:stCondLst"), "p:cond")?.attrs.delay) ?? 0) / 1000;
        const seconds = Math.round(effectSeconds(ep) * 100) / 100;
        const at = Math.round((start + d + e) * 100) / 100;
        end = Math.max(end, at + seconds);
        const step = { spid, at, seconds, settings: {} };
        if (cls === "entr") {
          step.move = ENTRANCE[id] ?? "fade-in";
          if (step.move === "fly-in") step.settings.from = FLY[sub] ?? "bottom";
          if (step.move === "grow-in") step.settings.from = WIPE[sub] ?? "bottom";
        } else if (cls === "exit") {
          step.move = EXIT[id] ?? "fade-out";
          if (step.move === "fly-out") step.settings.to = FLY[sub] ?? "bottom";
          if (step.move === "shrink-out") step.settings.to = WIPE_OUT[sub] ?? "top";
        } else if (cls === "emph") {
          step.move = EMPHASIS[id] ?? "pulse";
        } else if (cls === "path") {
          const p = pathEnd(ep);
          if (!p) continue;
          step.move = "move";
          step.settings.by = p; // turned into a point once the piece's place is known
        } else continue;
        out.push(step);
      }
    }
    clock = end;
  }
  return out;
};

// ---- The slide ----

export const notesText = async (read, slidePath, rels) => {
  const target = Object.values(rels).find((t) => /notesSlide/.test(t ?? ""));
  if (!target) return "";
  const xml = await read(resolve(slidePath, target));
  if (!xml) return "";
  const notes = parseXml(xml);
  // The body placeholder holds the notes; the slide number and picture are left out.
  const body = findAll(notes, "p:sp").find((sp) => (find(sp, "p:ph")?.attrs.type ?? "body") === "body");
  return paragraphs(find(body, "p:txBody"))
    .map((p) => p.text.trim())
    .filter(Boolean)
    .join("\n");
};

/**
 * Slide `n` (from 1) of a .pptx → { aspect, title, pieces, steps, notes, skipped }.
 * Pieces are back to front. Each piece's `ref` is its id on the slide, for the steps.
 */
export async function slideScene(buffer, n, uploads) {
  const zip = await JSZip.loadAsync(buffer);
  const read = (p) => zip.file(p)?.async("string");
  const pres = (await read("ppt/presentation.xml")) ?? "";
  const size = pres.match(/<p:sldSz\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/);
  const [W, H] = size ? [Number(size[1]), Number(size[2])] : [12192000, 6858000];
  const order = await slideOrder(read);
  const slidePath = order[n - 1];
  if (!slidePath) throw new Error(`The deck has no slide ${n}.`);
  const relsOf = async (p) => relsMap(await read(path.posix.join(path.posix.dirname(p), "_rels", `${path.posix.basename(p)}.rels`)));
  const rels = await relsOf(slidePath);
  const slide = parseXml((await read(slidePath)) ?? "");
  // The layout and master, for placeholders that take their place from them.
  const layoutPath = Object.values(rels).find((t) => /slideLayout/.test(t ?? ""));
  const layoutFile = layoutPath ? resolve(slidePath, layoutPath) : null;
  const layout = layoutFile ? parseXml((await read(layoutFile)) ?? "") : null;
  const masterRel = layoutFile ? Object.values(await relsOf(layoutFile)).find((t) => /slideMaster/.test(t ?? "")) : null;
  const masterFile = masterRel ? resolve(layoutFile, masterRel) : null;
  const master = masterFile ? parseXml((await read(masterFile)) ?? "") : null;
  const themeRel = masterFile ? Object.values(await relsOf(masterFile)).find((t) => /theme/.test(t ?? "")) : null;
  const theme = readTheme(themeRel ? parseXml((await read(resolve(masterFile, themeRel))) ?? "") : null, master);
  // EMU → 1080p pixels, for outline widths.
  const px = (emu) => Math.round((emu / W) * 1920 * 10) / 10;

  /**
   * A drawn shape → a piece; "skip" for one that's left out (a line, the slide's background);
   * or null if it draws nothing (its words, if any, come in as words). `box` is in slide units.
   */
  const shapePiece = (ref, label, spPr, style, txBody, box, defaultAnchor) => {
    const geom = kid(spPr, "a:prstGeom");
    const prst = geom?.attrs.prst;
    const fill = fillOf(spPr, style, theme);
    const ln = lineOf(spPr, style, theme);
    if (!fill && !ln) return null;
    const paras = txBody ? paragraphs(txBody) : [];
    const text = paras.map((p) => p.text).join("\n").trim();
    const f = frac(box);
    if (LINES.has(prst) || (!text && Math.min(f.w, f.h) < 0.004)) {
      skipped.push({ name: label, why: "a line (lines can't come in yet)" });
      return "skip";
    }
    if (f.w > 0.95 && f.h > 0.95) {
      if (text) return null;
      skipped.push({ name: label, why: "fills the whole slide, like a background" });
      return "skip";
    }
    const cust = kid(spPr, "a:custGeom");
    const path = cust ? handDrawn(cust, box) : null;
    let shape = path ? "custom" : shapeOf(prst);
    if (!shape) {
      // No shape of its own is a box; one the app doesn't draw is drawn as one, and said so.
      if (prst || cust) skipped.push({ name: label, why: `${prst ? `a ${prst} shape` : "a shape drawn by hand"}, drawn as a plain box` });
      shape = "rect";
    }
    const adj = presetAdj(prst) ?? kids(kid(geom, "a:avLst"), "a:gd").map((g) => num(String(g.attrs.fmla ?? "").replace(/^val\s+/, ""), NaN) / 100000);
    const anchor = { ctr: "middle", b: "bottom", t: "top" }[kid(txBody, "a:bodyPr")?.attrs.anchor] ?? defaultAnchor;
    const textColour = text ? wordsColourOf(txBody, style, theme) ?? colourOfName("tx1") : undefined;
    const align = paras.find((p) => p.text.trim())?.align;
    const colours = { fill: fill ?? null, line: ln?.colour ?? null, ...(textColour ? { textColour } : {}) };
    return {
      ref,
      kind: "shape",
      name: text ? nameFrom(text, "box") : (SHAPE_NAMES[shape] ?? "shape"),
      shape,
      ...(path ? { path } : {}),
      ...(adj.length && adj.every(Number.isFinite) ? { adj } : {}),
      ...colours,
      ...(ln ? { lineW: Math.max(0.5, px(ln.width)) } : {}),
      deckColours: colours,
      ...(text ? { text, anchor, align: align === "l" ? "left" : align === "r" ? "right" : "center" } : {}),
      ...(paras.some((p) => p.bold) ? { bold: true } : {}),
      ...frac(box),
      ...(box.rot ? { rot: Math.round(box.rot * 10) / 10 } : {}),
      ...(box.flipH ? { flip: true } : {}),
    };
  };
  /** A hand-drawn shape's outline (custGeom) as fractions of its box, or null if it can't be read. */
  const handDrawn = (cust, box) => {
    const out = [];
    for (const pth of kids(kid(cust, "a:pathLst"), "a:path")) {
      const pw = num(pth.attrs.w, box.w) || 1;
      const ph = num(pth.attrs.h, box.h) || 1;
      let cx = 0;
      let cy = 0;
      const pt = (el) => {
        const x = Number(el?.attrs.x);
        const y = Number(el?.attrs.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("a guide, not a number");
        return [x, y];
      };
      const fr = ([x, y]) => [x / pw, y / ph];
      try {
        for (const c of pth.children) {
          if (c.name === "a:moveTo" || c.name === "a:lnTo") {
            const p = pt(kid(c, "a:pt"));
            out.push({ c: c.name === "a:moveTo" ? "M" : "L", p: fr(p) });
            [cx, cy] = p;
          } else if (c.name === "a:cubicBezTo" || c.name === "a:quadBezTo") {
            const ps = kids(c, "a:pt").map(pt);
            out.push({ c: ps.length === 3 ? "C" : "Q", p: ps.flatMap(fr) });
            [cx, cy] = ps[ps.length - 1];
          } else if (c.name === "a:arcTo") {
            const wR = num(c.attrs.wR);
            const hR = num(c.attrs.hR);
            const st = (num(c.attrs.stAng) / 60000) * (Math.PI / 180);
            const sw = (num(c.attrs.swAng) / 60000) * (Math.PI / 180);
            const ox = cx - wR * Math.cos(st);
            const oy = cy - hR * Math.sin(st);
            const ex = ox + wR * Math.cos(st + sw);
            const ey = oy + hR * Math.sin(st + sw);
            out.push({ c: "A", r: [wR / pw, hR / ph], large: Math.abs(sw) > Math.PI ? 1 : 0, sweep: sw > 0 ? 1 : 0, p: fr([ex, ey]) });
            [cx, cy] = [ex, ey];
          } else if (c.name === "a:close") out.push({ c: "Z" });
        }
      } catch {
        return null;
      }
    }
    return out.length > 1 ? out.map((k) => (k.p ? { ...k, p: k.p.map((v) => Math.round(v * 10000) / 10000) } : k)) : null;
  };
  const colourOfName = (name) => {
    const hex = theme.scheme[theme.map[name] ?? name];
    return hex ? `#${hex}` : null;
  };
  // A SmartArt's pieces go with it: its animation (one step for the whole of it) moves them all.
  const groupsOf = new Map();
  let items = 0; // SmartArt items grouped on this slide

  const pieces = [];
  const skipped = [];
  const frac = (b) => ({ x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H });

  /**
   * A shape filled with a picture (an icon in a SmartArt tile, a picture in a box): the
   * picture as a picture piece, its SVG if there is one. `part` is the file the shape is in.
   */
  const filledPicture = async (spPr, part, partRels, ref, alt, box, label) => {
    const blip = find(kid(spPr, "a:blipFill"), "a:blip");
    const id = find(blip, "asvg:svgBlip")?.attrs["r:embed"] ?? blip?.attrs["r:embed"];
    if (!id || !partRels[id]) {
      skipped.push({ name: label, why: "a picture that's linked, not in the deck" });
      return null;
    }
    const saved = await savePicture(zip, resolve(part, partRels[id]), uploads);
    if (!saved.url) {
      skipped.push({ name: label, why: saved.why });
      return null;
    }
    return { ref, kind: "picture", name: nameFrom(alt, "icon"), about: alt, src: saved.url, ...frac(box), ...(box.rot ? { rot: Math.round(box.rot * 10) / 10 } : {}) };
  };

  /**
   * SmartArt: PowerPoint keeps a drawn copy of it (diagrams/drawingN.xml, found through its
   * data part), with every box, arrow and word placed in the frame. Each becomes a piece.
   */
  const smartArt = async (frameEl, frameRef, label, place) => {
    const dm = find(frameEl, "dgm:relIds")?.attrs["r:dm"];
    const dataFile = dm && rels[dm] ? resolve(slidePath, rels[dm]) : null;
    const data = dataFile ? (await read(dataFile)) ?? "" : "";
    const drawingId = data.match(/<dsp:dataModelExt\b[^>]*relId="([^"]+)"/)?.[1];
    const drawingFile = drawingId && rels[drawingId] ? resolve(slidePath, rels[drawingId]) : null;
    const drawing = drawingFile ? parseXml((await read(drawingFile)) ?? "") : null;
    const xf = kid(frameEl, "p:xfrm");
    const off = kid(xf, "a:off");
    const ext = kid(xf, "a:ext");
    if (!drawing || !off || !ext) return false;
    const fx = num(off.attrs.x);
    const fy = num(off.attrs.y);
    const drawingRels = await relsOf(drawingFile);
    const shapes = findAll(drawing, "dsp:sp");
    const mine = [];
    // Which item each drawn shape is part of: the data part ties each to its item (presAssocID).
    const itemOf = new Map([...data.matchAll(/<dgm:pt\b[^>]*modelId="([^"]+)"[^>]*>\s*<dgm:prSet\b[^>]*presAssocID="([^"]+)"/g)].map((m) => [m[1], m[2]]));
    const refItem = new Map();
    for (const [i, sp] of shapes.entries()) {
      const item = itemOf.get(sp.attrs.modelId);
      if (item) refItem.set(`${frameRef}-${i + 1}`, item);
    }
    for (const [i, sp] of shapes.entries()) {
      const spPr = kid(sp, "dsp:spPr");
      const own = xfrmOf(spPr);
      if (!own) continue;
      const box = place({ ...own, x: fx + own.x, y: fy + own.y });
      const ref = `${frameRef}-${i + 1}`;
      // A picture in the SmartArt (an icon in a tile): a picture piece, from the deck's own file.
      if (kid(spPr, "a:blipFill")) {
        const pic = await filledPicture(spPr, drawingFile, drawingRels, ref, kid(kid(sp, "dsp:nvSpPr"), "dsp:cNvPr")?.attrs.descr ?? "", box, label);
        if (pic) {
          pieces.push(pic);
          mine.push(ref);
        }
        continue;
      }
      const txBody = kid(sp, "dsp:txBody");
      const piece = shapePiece(ref, label, spPr, kid(sp, "dsp:style"), txBody, box, "middle");
      if (piece && piece !== "skip") {
        pieces.push(piece.text ? { ...piece, group: frameRef } : piece);
        mine.push(piece.ref);
      } else if (!piece) {
        // A box that draws nothing (a list's row, say): its words come in as words.
        const paras = txBody ? paragraphs(txBody) : [];
        const text = paras.map((p) => p.text).join("\n").trim();
        if (!text) continue;
        const align = paras.find((p) => p.text.trim())?.align;
        pieces.push({
          ref,
          kind: "text",
          name: "text",
          group: frameRef,
          text,
          said: wordsColourOf(txBody, kid(sp, "dsp:style"), theme),
          ...frac(box),
          ...(paras.some((p) => p.bold) ? { bold: true } : {}),
          ...(align === "ctr" ? { align: "center" } : align === "r" ? { align: "right" } : {}),
        });
        mine.push(ref);
      }
    }
    if (!mine.length) return false;
    groupsOf.set(frameRef, mine);
    // An item with more than one piece (a tile, its icon and its words) comes in as a group.
    const byItem = new Map();
    for (const ref of mine) {
      const item = refItem.get(ref);
      if (item) byItem.set(item, [...(byItem.get(item) ?? []), ref]);
    }
    for (const refs of byItem.values()) {
      // Tied to the whole SmartArt (some layouts do that), it's not an item of its own.
      if (refs.length < 2 || refs.length === mine.length) continue;
      const link = `item-${++items}`;
      for (const q of pieces) if (refs.includes(q.ref)) q.link = link;
    }
    return true;
  };

  const walk = async (tree, groups) => {
    for (const el of tree.children) {
      const nv = el.children.find((c) => /^p:nv\w+Pr$/.test(c.name));
      const c = kid(nv, "p:cNvPr");
      const ref = c?.attrs.id;
      const label = c?.attrs.name ?? "Shape";
      const alt = (c?.attrs.descr ?? "").trim();
      const place = (box) => {
        let b = box;
        for (let g = groups.length - 1; b && g >= 0; g--) b = throughGroup(b, groups[g]);
        return b;
      };
      if (el.name === "p:grpSp") {
        const gx = kid(kid(el, "p:grpSpPr"), "a:xfrm");
        const off = kid(gx, "a:off");
        const ext = kid(gx, "a:ext");
        const chOff = kid(gx, "a:chOff");
        const chExt = kid(gx, "a:chExt");
        const g = off && ext && chOff && chExt
          ? { x: num(off.attrs.x), y: num(off.attrs.y), w: num(ext.attrs.cx), h: num(ext.attrs.cy), cx: num(chOff.attrs.x), cy: num(chOff.attrs.y), cw: num(chExt.attrs.cx), ch: num(chExt.attrs.cy), rot: num(gx.attrs.rot) / 60000 }
          : null;
        await walk(el, g ? [...groups, g] : groups);
      } else if (el.name === "p:pic") {
        if (find(el, "a:videoFile") || find(el, "a:audioFile")) {
          skipped.push({ name: label, why: "a video or sound" });
          continue;
        }
        const blip = find(el, "a:blip");
        // The SVG if there is one (PowerPoint keeps a PNG beside it for older versions).
        const svg = find(blip, "asvg:svgBlip")?.attrs["r:embed"];
        const id = svg ?? blip?.attrs["r:embed"];
        if (!id) {
          skipped.push({ name: label, why: blip?.attrs["r:link"] ? "linked to a file outside the deck" : "no picture in it" });
          continue;
        }
        const saved = await savePicture(zip, resolve(slidePath, rels[id] ?? ""), uploads);
        if (!saved.url) {
          skipped.push({ name: label, why: saved.why });
          continue;
        }
        const box = place(xfrmOf(kid(el, "p:spPr")));
        if (!box) {
          skipped.push({ name: label, why: "no place on the slide" });
          continue;
        }
        const rect = find(kid(el, "p:blipFill"), "a:srcRect");
        const side = (k) => Math.min(0.9, Math.max(0, num(rect?.attrs[k]) / 100000));
        const crop = rect ? { t: side("t"), r: side("r"), b: side("b"), l: side("l") } : null;
        // A picture filling the whole slide is its background: the brand one takes its place.
        const f = frac(box);
        if (f.w > 0.95 && f.h > 0.95) {
          skipped.push({ name: alt || label, why: "fills the whole slide, like a background" });
          continue;
        }
        pieces.push({
          ref,
          kind: "picture",
          name: nameFrom(alt, "picture"),
          about: alt,
          src: saved.url,
          ...f,
          ...(box.rot ? { rot: Math.round(box.rot * 10) / 10 } : {}),
          ...(box.flipH ? { flip: true } : {}),
          ...(crop && crop.t + crop.r + crop.b + crop.l > 0.005 ? { crop } : {}),
        });
      } else if (el.name === "p:sp") {
        const ph = find(nv, "p:ph");
        const tx = kid(el, "p:txBody");
        const paras = tx ? paragraphs(tx) : [];
        const text = paras.map((p) => p.text).join("\n").trim();
        const spPr = kid(el, "p:spPr");
        if (kid(spPr, "a:blipFill")) {
          // A picture filling a shape comes in as the picture.
          const box = place(xfrmOf(spPr));
          const pic = box ? await filledPicture(spPr, slidePath, rels, ref, alt, box, label) : null;
          if (pic) pieces.push(pic);
          else if (!box) skipped.push({ name: label, why: "no place on the slide" });
          continue;
        }
        // A drawn shape (with a fill or an outline): a shape piece, with its words in it.
        // Text boxes and placeholders without one are words, as before.
        if (!ph) {
          const own = place(xfrmOf(spPr));
          const shaped = own ? shapePiece(ref, label, spPr, kid(el, "p:style"), tx, own, "top") : null;
          if (shaped === "skip") continue;
          if (shaped) {
            pieces.push(shaped);
            continue;
          }
        }
        if (!text) continue; // an empty placeholder or text box shows nothing
        const box = place(xfrmOf(spPr) ?? (ph ? placeholderBox(ph, [layout, master]) : null));
        if (!box) {
          skipped.push({ name: label, why: "no place on the slide" });
          continue;
        }
        const type = ph?.attrs.type;
        const title = type === "title" || type === "ctrTitle";
        const align = paras.find((p) => p.text.trim())?.align;
        pieces.push({
          ref,
          kind: "text",
          name: title ? "title" : type === "subTitle" ? "subtitle" : "text",
          text,
          said: wordsColourOf(tx, kid(el, "p:style"), theme),
          ...frac(box),
          ...(title || paras.some((p) => p.bold) ? { bold: true } : {}),
          ...(align === "ctr" ? { align: "center" } : align === "r" ? { align: "right" } : {}),
          ...(title ? { role: "title" } : {}),
        });
      } else if (el.name === "p:graphicFrame") {
        const uri = find(el, "a:graphicData")?.attrs.uri ?? "";
        if (/diagram/.test(uri)) {
          const got = await smartArt(el, ref, label, place);
          if (got) continue;
        }
        skipped.push({ name: label, why: /chart/.test(uri) ? "a chart (use the Chart graphic)" : /table/.test(uri) ? "a table (use the Table graphic)" : /diagram/.test(uri) ? "SmartArt that couldn't be read" : "an embedded object" });
      } else if (el.name === "p:cxnSp") {
        skipped.push({ name: label, why: "a line (lines can't come in yet)" });
      }
    }
  };
  await walk(find(slide, "p:spTree") ?? { children: [] }, []);

  // Names that repeat are numbered in reading order (top to bottom, then left to right).
  const byName = new Map();
  for (const p of pieces) byName.set(p.name, [...(byName.get(p.name) ?? []), p]);
  for (const [name, list] of byName) {
    if (list.length < 2) continue;
    [...list].sort((a, b) => (Math.abs(a.y - b.y) > Math.min(a.h, b.h) / 2 ? a.y - b.y : a.x - b.x)).forEach((p, i) => (p.name = `${name}-${i + 1}`));
  }

  const refs = new Set(pieces.map((p) => p.ref));
  const steps = readTiming(slide)
    // A step for a whole SmartArt moves each of its pieces.
    .flatMap((s) => (groupsOf.has(s.spid) ? groupsOf.get(s.spid).map((spid) => ({ ...s, spid })) : [s]))
    .filter((s) => refs.has(s.spid))
    .map(({ spid, settings, ...s }) => {
      if (settings.by) {
        // A motion path ends this far from where the piece is.
        const p = pieces.find((q) => q.ref === spid);
        const { by, ...rest } = settings;
        settings = { ...rest, to: { x: p.x + p.w / 2 + by.dx, y: p.y + p.h / 2 + by.dy } };
      }
      return { piece: spid, ...s, ...settings };
    });

  return {
    aspect: W / H,
    title: pieces.find((p) => p.role === "title")?.text ?? "",
    pieces: wordsOverShapes(pieces),
    steps,
    notes: await notesText(read, slidePath, rels),
    skipped,
  };
}
