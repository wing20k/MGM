// .pptx → [{ n, lines, pictures, textLines }] in true slide order (from
// presentation.xml, not file names). One line per DrawingML paragraph.
import path from "node:path";
import JSZip from "jszip";

export const decode = (s) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

// Each DrawingML paragraph with words, and its level (0 a bullet, 1 a sub-bullet…: its pPr's lvl).
const drawingParas = (xml) =>
  [...xml.matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)]
    .map((p) => ({
      text: [...p[0].matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((t) => decode(t[1])).join("").trim(),
      level: Number(p[0].match(/<a:pPr\b[^>]*\blvl="(\d+)"/)?.[1] ?? 0),
      bullet: /<a:bu(Char|AutoNum)\b/.test(p[0]) ? true : /<a:buNone\b/.test(p[0]) ? false : null,
    }))
    .filter((p) => p.text);
const drawingText = (xml) => drawingParas(xml).map((p) => p.text);

export const relsMap = (xml) =>
  Object.fromEntries(
    [...(xml ?? "").matchAll(/<Relationship\b[^>]*>/g)].map((m) => [
      m[0].match(/Id="([^"]+)"/)?.[1],
      m[0].match(/Target="([^"]+)"/)?.[1],
    ]),
  );

export const resolve = (from, target) => path.posix.normalize(path.posix.join(path.posix.dirname(from), target));

// The deck's slide files, in the order they're shown. Hidden slides are left out, as
// Keynote leaves them out of the slide pictures, so a slide's number means the same
// slide in its picture, its text, its charts and its separate pictures.
export const slideOrder = async (read) => {
  const pres = (await read("ppt/presentation.xml")) ?? "";
  const presRels = relsMap(await read("ppt/_rels/presentation.xml.rels"));
  const all = [...pres.matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"/g)].map((m) => resolve("ppt/presentation.xml", presRels[m[1]]));
  const shown = [];
  for (const p of all) {
    if (!/<p:sld\b[^>]*\bshow="(?:0|false)"/.test((await read(p)) ?? "")) shown.push(p);
  }
  return shown;
};

// The end of the element whose opening tag ends at `from`, counting nested ones of the same name.
const closeOf = (xml, tag, from) => {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*?(/?)>`, "g");
  re.lastIndex = from;
  let depth = 1;
  for (let m; (m = re.exec(xml)); ) {
    if (m[2]) continue; // <tag/>
    depth += m[1] ? -1 : 1;
    if (!depth) return m.index + m[0].length;
  }
  return xml.length;
};
const XFRM = /<a:off x="(-?\d+)" y="(-?\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"\/>/;
const num = (s, attr) => Number(s?.match(new RegExp(`\\b${attr}="(-?\\d+)"`))?.[1] ?? NaN);

/**
 * Where a slide's pictures, charts, tables and SmartArt sit, as fractions of the
 * slide ({ x, y, w, h }), with groups' own coordinates turned into the slide's.
 * Also the text inside them (charts', tables' and SmartArt's paragraphs), so it
 * can be left out of the slide's paragraph count. And `shapes`: drawn shapes and lines
 * with no words in them (a frame round a photo, a rule), which aren't text either (25 Nov 2026).
 */
const pictureAreas = (xml, W, H) => {
  const areas = [];
  const shapes = [];
  let text = "";
  const walk = (part, map) => {
    const re = /<p:(grpSp|pic|graphicFrame|sp|cxnSp)\b[^>]*>/g;
    for (let m; (m = re.exec(part)); ) {
      const end = closeOf(part, `p:${m[1]}`, m.index + m[0].length);
      const el = part.slice(m.index, end);
      re.lastIndex = end;
      if (m[1] === "grpSp") {
        // A group maps its children's box (chOff, chExt) onto its own (off, ext).
        const x = el.match(/<p:grpSpPr\b[\s\S]*?<\/p:grpSpPr>/)?.[0] ?? "";
        const off = x.match(/<a:off\b[^>]*>/)?.[0];
        const ext = x.match(/<a:ext\b[^>]*>/)?.[0];
        const chOff = x.match(/<a:chOff\b[^>]*>/)?.[0];
        const chExt = x.match(/<a:chExt\b[^>]*>/)?.[0];
        const [ox, oy, cx, cy] = [num(off, "x"), num(off, "y"), num(chOff, "x"), num(chOff, "y")];
        const sx = num(ext, "cx") / num(chExt, "cx");
        const sy = num(ext, "cy") / num(chExt, "cy");
        const ok = [ox, oy, cx, cy, sx, sy].every(Number.isFinite);
        walk(el.slice(m[0].length), ok ? (x, y, w, h) => map(ox + (x - cx) * sx, oy + (y - cy) * sy, w * sx, h * sy) : map);
        continue;
      }
      const at = el.match(XFRM);
      if (m[1] === "graphicFrame") text += el;
      if (!at) continue;
      const [x, y, w, h] = map(Number(at[1]), Number(at[2]), Number(at[3]), Number(at[4]));
      // A shape's outline is drawn centred on its edge, so a thick one reaches half its width outside the box.
      const line = m[1] === "sp" || m[1] === "cxnSp" ? num(el.match(/<a:ln\b[^>]*>/)?.[0], "w") : NaN;
      const out = Number.isFinite(line) ? line / 2 : 0;
      const area = { x: (x - out) / W, y: (y - out) / H, w: (w + 2 * out) / W, h: (h + 2 * out) / H };
      // A shape with words, or a placeholder (which may get words from its layout), is the slide's text. An unfilled
      // shape is only its outline (a frame round a photo), so only that: words can run into the frame.
      if (m[1] === "sp") {
        if (/<p:ph\b/.test(el) || drawingText(el).length) continue;
        const spPr = el.match(/<p:spPr\b[\s\S]*?<\/p:spPr>/)?.[0] ?? "";
        const unfilled = /<a:noFill\/>/.test(spPr.replace(/<a:ln\b[\s\S]*?<\/a:ln>/, ""));
        if (!unfilled) shapes.push(area);
        else if (out > 0) {
          const t = { x: (2 * out) / W, y: (2 * out) / H };
          shapes.push({ ...area, h: t.y }, { ...area, y: area.y + area.h - t.y, h: t.y }, { ...area, w: t.x }, { ...area, x: area.x + area.w - t.x, w: t.x });
        }
      } else if (m[1] === "cxnSp") shapes.push(area);
      else areas.push(area);
    }
  };
  walk(xml, (x, y, w, h) => [x, y, w, h]);
  return { areas, shapes, text };
};

const isTitle = (ph) => /type="(title|ctrTitle)"/.test(ph);

/**
 * The slide's text boxes ({ x, y, w, h, title }), outside groups. A placeholder
 * with no position of its own takes it from the slide's layout, then the master
 * (matched by idx, or the title by type); one found nowhere is left out.
 */
/** A slide's layout's XML and its master's ("" for one that's missing). */
const inheritedOf = async (read, slidePath) => {
  const fileFrom = async (from, kind) => {
    const rels = (await read(`${path.posix.dirname(from)}/_rels/${path.posix.basename(from)}.rels`)) ?? "";
    const target = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`/${kind}"`))?.match(/Target="([^"]+)"/)?.[1];
    return target ? resolve(from, target) : null;
  };
  const layoutPath = await fileFrom(slidePath, "slideLayout");
  const masterPath = layoutPath ? await fileFrom(layoutPath, "slideMaster") : null;
  return { layout: (layoutPath && (await read(layoutPath))) || "", master: (masterPath && (await read(masterPath))) || "" };
};

/**
 * What the slide shows from its layout and master that isn't words (25 Nov 2026): their drawn shapes, lines and
 * pictures (a frame round a photo placeholder, a rule, a logo), as fractions of the slide. The master's only where
 * the layout and slide show them.
 */
const inheritedShapes = ({ layout, master }, xml, W, H) => {
  const hides = (x) => /<p:sld(?:Layout)?\b[^>]*showMasterSp="0"/.test(x);
  const out = [];
  for (const x of hides(xml) || hides(layout) ? [layout] : [layout, master]) {
    const tree = x.match(/<p:spTree>[\s\S]*<\/p:spTree>/)?.[0] ?? "";
    const { areas, shapes } = pictureAreas(tree, W, H);
    out.push(...areas, ...shapes);
  }
  return out;
};

const textBoxes = async (read, slidePath, xml, W, H, from) => {
  const inherited = [from.layout, from.master].filter(Boolean);
  const placeOf = (ph) => {
    const idx = ph.match(/idx="(\d+)"/)?.[1];
    for (const src of inherited) {
      for (const m of src.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)) {
        const other = m[0].match(/<p:ph\b[^>]*>/)?.[0];
        if (!other) continue;
        const same = isTitle(ph) ? isTitle(other) : idx !== undefined && other.match(/idx="(\d+)"/)?.[1] === idx;
        const at = same && m[0].match(XFRM);
        if (at) return at;
      }
    }
    return null;
  };
  // Shapes inside groups are left out: their positions are the group's own.
  let outside = xml;
  for (let m; (m = outside.match(/<p:grpSp\b[^>]*>/)); ) {
    outside = outside.slice(0, m.index) + outside.slice(closeOf(outside, "p:grpSp", m.index + m[0].length));
  }
  const boxes = [];
  for (const m of outside.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)) {
    const ph = m[0].match(/<p:ph\b[^>]*>/)?.[0] ?? "";
    if (/type="(sldNum|ftr|dt)"/.test(ph) || !drawingText(m[0]).length) continue;
    const at = m[0].match(XFRM) ?? (ph ? placeOf(ph) : null);
    if (at) boxes.push({ x: at[1] / W, y: at[2] / H, w: at[3] / W, h: at[4] / H, title: isTitle(ph), paras: drawingParas(m[0].replace(/<a:br\b/g, "<a:t> </a:t><a:br")).map((p) => ({ text: p.text.replace(/\s+/g, " "), bullet: p.bullet })).filter((p) => !/^\d{1,3}$/.test(p.text)) });
  }
  return boxes;
};

export async function readSlides(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const read = (p) => zip.file(p)?.async("string");
  const pres = (await read("ppt/presentation.xml")) ?? "";
  const size = pres.match(/<p:sldSz\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/);
  const [W, H] = size ? [Number(size[1]), Number(size[2])] : [12192000, 6858000];
  const order = await slideOrder(read);
  const slides = [];
  for (const [i, slidePath] of order.entries()) {
    const xml = (await read(slidePath)) ?? "";
    // Drop bare slide numbers from footers (not years: 1881 stays).
    const paras = drawingParas(xml).filter((p) => !/^\d{1,3}$/.test(p.text));
    const lines = paras.map((p) => p.text);
    const { areas, shapes, text } = pictureAreas(xml, W, H);
    const from = await inheritedOf(read, slidePath);
    // For finding text reveals: `pictures`, areas that aren't the slide's own text;
    // `textBoxes`, where its text is, and what each says; `textLines`, its paragraphs outside charts, tables and SmartArt.
    slides.push({
      n: i + 1,
      lines,
      // Each line's level (26 Nov 2026), for sub-bullets on a slide remade from its words.
      levels: paras.map((p) => p.level),
      pictures: areas,
      shapes: [...shapes, ...inheritedShapes(from, xml, W, H)],
      textBoxes: await textBoxes(read, slidePath, xml, W, H, from),
      textLines: lines.length - drawingText(text).filter((l) => !/^\d{1,3}$/.test(l)).length,
    });
  }
  return slides;
}

// A chart's cached values: <c:pt idx="n"><c:v>…</c:v></c:pt>, by index.
const points = (xml) => {
  const out = [];
  for (const m of (xml ?? "").matchAll(/<c:pt idx="(\d+)"[^>]*>[\s\S]*?<c:v>([\s\S]*?)<\/c:v>/g)) out[Number(m[1])] = decode(m[2]);
  return out;
};

/**
 * .pptx → the real (editable) charts on its slides, with the numbers PowerPoint
 * keeps in each chart: [{ slide, kind, horizontal, title, series, seriesCount,
 * percent, points: [{ label, value }], names, rows }]. `points` is the first series; `names` and `rows`
 * ([{ label, values }], a value null where it's missing) are all of them, for bars and lines (16 Nov 2026).
 */
export async function readCharts(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const read = (p) => zip.file(p)?.async("string");
  const charts = [];
  for (const [i, slidePath] of (await slideOrder(read)).entries()) {
    const relsPath = path.posix.join(path.posix.dirname(slidePath), "_rels", `${path.posix.basename(slidePath)}.rels`);
    const rels = (await read(relsPath)) ?? "";
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      if (!/\/chart"/.test(m[0])) continue;
      const chartPath = resolve(slidePath, m[0].match(/Target="([^"]+)"/)?.[1] ?? "");
      const xml = (await read(chartPath)) ?? "";
      const plot = xml.match(/<c:plotArea>[\s\S]*<\/c:plotArea>/)?.[0] ?? "";
      const kind = /<c:(line|line3D)Chart>/.test(plot) ? "line" : /<c:(pie|pie3D|doughnut)Chart>/.test(plot) ? "pie" : "bar";
      const series = [...plot.matchAll(/<c:ser>[\s\S]*?<\/c:ser>/g)].map((x) => x[0]);
      if (!series.length) continue;
      const ser = series[0];
      const cats = points(ser.match(/<c:cat>([\s\S]*?)<\/c:cat>/)?.[1]);
      const valXml = ser.match(/<c:val>([\s\S]*?)<\/c:val>/)?.[1] ?? "";
      const vals = points(valXml);
      // Percentages are stored as fractions (0.18 for 18%).
      const percent = /%/.test(valXml.match(/<c:formatCode>([\s\S]*?)<\/c:formatCode>/)?.[1] ?? "");
      const pts = vals
        .map((v, k) => ({ label: cats[k] ?? `${k + 1}`, value: Number(v) * (percent ? 100 : 1) }))
        .filter((p) => p && Number.isFinite(p.value));
      // Every series, by the first one's categories (a number from each, by its point index).
      const pctOf = (x) => /%/.test(x.match(/<c:formatCode>([\s\S]*?)<\/c:formatCode>/)?.[1] ?? "");
      const all = series.map((sx) => {
        const vx = sx.match(/<c:val>([\s\S]*?)<\/c:val>/)?.[1] ?? "";
        const pc = pctOf(vx);
        const byIdx = new Map(points(vx).flatMap((v, k) => (v === undefined ? [] : [[k, Number(v) * (pc ? 100 : 1)]])));
        return { name: decode(sx.match(/<c:tx>[\s\S]*?<c:v>([\s\S]*?)<\/c:v>/)?.[1] ?? ""), byIdx };
      });
      const count = Math.max(cats.length, ...all.map((a) => Math.max(-1, ...a.byIdx.keys()) + 1));
      const rows = Array.from({ length: count }, (_, k) => ({
        label: cats[k] ?? `${k + 1}`,
        values: all.map((a) => (a.byIdx.has(k) && Number.isFinite(a.byIdx.get(k)) ? Math.round(a.byIdx.get(k) * 1000) / 1000 : null)),
      })).filter((r) => r.values.some((v) => v !== null));
      const titleXml = xml.match(/<c:title>([\s\S]*?)<\/c:title>/)?.[1] ?? "";
      charts.push({
        slide: i + 1,
        kind,
        horizontal: /<c:barDir val="bar"\/>/.test(plot),
        doughnut: /<c:doughnutChart>/.test(plot),
        title: [...titleXml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => decode(t[1])).join(""),
        series: decode(ser.match(/<c:tx>[\s\S]*?<c:v>([\s\S]*?)<\/c:v>/)?.[1] ?? ""),
        seriesCount: series.length,
        percent,
        points: pts.map((p) => ({ ...p, value: Math.round(p.value * 1000) / 1000 })),
        names: all.map((a, k) => a.name || `Series ${k + 1}`),
        rows,
      });
    }
  }
  return charts;
}

/** Whether any slide animates something (an entrance, emphasis or exit build). */
export async function hasBuilds(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  for (const slidePath of await slideOrder((p) => zip.file(p)?.async("string"))) {
    const xml = (await zip.file(slidePath)?.async("string")) ?? "";
    if (/<p:timing\b[\s\S]*presetClass="(entr|emph|exit)"/.test(xml)) return true;
  }
  return false;
}

/**
 * .pptx → what each slide holds, for suggesting graphics: its text boxes (each
 * with its paragraphs, position as fractions of the slide where the slide says,
 * and whether it's the title placeholder), real tables (rows of cell text), how
 * much of the slide is pictures, any SmartArt, and whether anything builds. Slide numbers,
 * footers and dates are left out. In true slide order, like `readSlides`.
 */
export async function readDeck(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const read = (p) => zip.file(p)?.async("string");
  const pres = (await read("ppt/presentation.xml")) ?? "";
  const size = pres.match(/<p:sldSz\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/);
  const [W, H] = size ? [Number(size[1]), Number(size[2])] : [12192000, 6858000];
  const place = (xml) => {
    const m = xml.match(/<a:off x="(-?\d+)" y="(-?\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"\/>/);
    return m ? { x: m[1] / W, y: m[2] / H, w: m[3] / W, h: m[4] / H } : null;
  };
  const paragraphs = (xml) =>
    [...xml.matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)]
      .map((p) => {
        const text = [...p[0].matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>|<a:br\b/g)].map((t) => (t[1] === undefined ? " " : decode(t[1]))).join("").replace(/\s+/g, " ").trim();
        const ppr = p[0].match(/<a:pPr\b[^>]*>/)?.[0] ?? "";
        const bullet = /<a:bu(Char|AutoNum)\b/.test(p[0]) ? true : /<a:buNone\b/.test(p[0]) ? false : null;
        return { text, level: Number(ppr.match(/lvl="(\d+)"/)?.[1] ?? 0), bullet };
      })
      .filter((p) => p.text && !/^\d{1,3}$/.test(p.text));
  const slides = [];
  for (const [i, slidePath] of (await slideOrder(read)).entries()) {
    const xml = (await read(slidePath)) ?? "";
    const boxes = [];
    for (const m of xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)) {
      const ph = m[0].match(/<p:ph\b[^>]*>/)?.[0] ?? "";
      const kind = ph.match(/type="(\w+)"/)?.[1] ?? (ph ? "body" : "");
      if (/^(sldNum|ftr|dt)$/.test(kind)) continue;
      const paras = paragraphs(m[0]);
      if (paras.length) boxes.push({ ...place(m[0]), title: /^(title|ctrTitle)$/.test(kind), paras });
    }
    const tables = [...xml.matchAll(/<a:tbl>[\s\S]*?<\/a:tbl>/g)].map((t) =>
      [...t[0].matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)].map((r) => [...r[0].matchAll(/<a:tc\b[\s\S]*?<\/a:tc>/g)].map((c) => paragraphs(c[0]).map((p) => p.text).join(" "))),
    );
    let pictures = 0;
    for (const m of xml.matchAll(/<p:pic>[\s\S]*?<\/p:pic>/g)) {
      const at = place(m[0]);
      if (at) pictures += Math.max(0, Math.min(1, at.x + at.w) - Math.max(0, at.x)) * Math.max(0, Math.min(1, at.y + at.h) - Math.max(0, at.y));
    }
    slides.push({
      n: i + 1,
      boxes,
      tables,
      pictures: Math.min(1, Math.round(pictures * 100) / 100),
      builds: /<p:timing\b[\s\S]*presetClass="(entr|emph|exit)"/.test(xml),
      // SmartArt: its words aren't in the slide's own boxes.
      diagrams: (xml.match(/drawingml\/2006\/diagram/g) ?? []).length,
    });
  }
  return slides;
}
