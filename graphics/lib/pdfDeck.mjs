// A PDF of slides, read as a .pptx is (`readDeck`): what each page says, its title and its lines, worked out from where
// the words are and how big (24 Dec 2026). A PDF has no pictures or charts to take out, only pages, so each page also
// says whether there's more on it than its words (`drawn`): if there is, the page itself is what to show.
import { execFile } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { decodePng } from "./png.mjs";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const SMALL = 320; // px across the pictures looked at for what isn't words

const LIGATURES = { "\ufb00": "ff", "\ufb01": "fi", "\ufb02": "fl", "\ufb03": "ffi", "\ufb04": "ffl", "\ufb05": "st", "\ufb06": "st" };
const tidy = (t) =>
  t
    .replace(/[\ufb00-\ufb06]/g, (c) => LIGATURES[c])
    .replace(/[\u{1d400}-\u{1d7ff}]/gu, (c) => c.normalize("NFKC")) // maths letters: 𝑥 is x
    .replace(/[\u0000-\u001f\u00ad\ufffc\ufffd]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const BULLET = /^[▷▶►▸▹•◦‣⁃∙·●○■□▪▫◆◇➢➤➔→✓✔❖*–—-]\s+(?=\S)/u;
const NUMBERED = /^\(?(?:\d{1,2}|[a-z])[.)]\s+\S/i;
const PAGE_NUMBER = /^(?:page\s*)?\d{1,3}(?:\s*(?:\/|of)\s*\d{1,3})?$/i;
// What says a line is a formula, or has one in it, whose layout the words alone lose.
const MATHS = /[=∈∉∗{}∑∏∫√≤≥≠≈±×÷∂∇∞⊂⊆∪∩]|arg\s?(?:min|max)/u;
// A source, not something said: who, when or where it's from.
const CITES = /https?:|www\.|\bet al\b|\bdoi\b|\barXiv\b|\b(?:no|vol)\. ?\d|[“"][^”"]{12,}[”"].*\b(?:19|20)\d\d\b/i;
const real = (t) => t.match(/\p{L}{3,}/gu)?.length ?? 0;
const letters = (t) => t.match(/\p{L}/gu)?.length ?? 0;

/**
 * One page's lines → its boxes, the words left over (a chart's labels), and whether any of it is a formula. `roles` says
 * what each line was: "said" (the title and points), "foot" (a source, the page number) or "label".
 */
export const pageWords = (raw) => {
  const lines = raw.map((l, i) => ({ ...l, i, text: tidy(l.text) })).filter((l) => l.text && !(PAGE_NUMBER.test(l.text) && (l.y > 0.88 || l.y < 0.06)));
  const wordy = lines.filter((l) => letters(l.text) > 1);
  const bulleted = wordy.filter((l) => BULLET.test(l.text));

  // The title: the biggest words near the top, over something smaller. A bullet isn't one.
  const top = wordy.filter((l) => l.y < 0.3 && !BULLET.test(l.text) && real(l.text));
  const biggest = Math.max(0, ...top.map((l) => l.size));
  const isTop = (l) => top.includes(l) && l.size >= biggest * 0.95;
  const others = wordy.filter((l) => !isTop(l));
  const over = !others.length || (others.some((l) => l.size < biggest * 0.95) && others.every((l) => l.size < biggest * 1.05));
  const title = biggest && over ? wordy.filter(isTop).sort((a, b) => a.y - b.y) : [];
  for (const l of [...wordy].sort((a, b) => a.y - b.y)) {
    const end = title.at(-1);
    if (end && !title.includes(l) && !BULLET.test(l.text) && Math.abs(l.size - end.size) < 0.05 * end.size && l.y > end.y && l.y - end.y < 1.5 * end.size) title.push(l);
  }

  const rest = wordy.filter((l) => !title.includes(l));
  const main = bulleted.length ? Math.max(...bulleted.map((l) => l.size)) : Math.max(0, ...rest.filter((l) => real(l.text) >= 2).map((l) => l.size));
  // Where a line's words start: a bullet's mark is taller. (Where it ends isn't to be trusted: PDFKit can put a mark from
  // further down in with it.)
  const topOf = (l) => l.y + (BULLET.test(l.text) ? Math.min(0.6 * l.size, Math.max(0, l.h - l.size)) : 0);
  const big = rest.filter((l) => l.size >= main * 0.78).sort((a, b) => (Math.abs(topOf(a) - topOf(b)) < 0.012 ? a.x - b.x : topOf(a) - topOf(b)));

  const paras = []; // { text, bullet, bullet, x, y, w, h, last }
  const left = [];
  for (const l of rest) if (!big.includes(l)) left.push(l);
  for (const l of big) {
    const bullet = BULLET.test(l.text);
    const bottom = topOf(l) + l.size;
    // Carrying on from the line above it: the same size, just below, lined up with its words, and that line was full.
    const p = bullet || NUMBERED.test(l.text) ? null : paras.findLast((q) => {
      const down = topOf(l) - q.last.top;
      if (down < 0.3 * l.size || down > 1.4 * l.size || Math.abs(l.size - q.size) > 0.06 * l.size) return false;
      if (q.bullet || NUMBERED.test(q.text)) return l.x > q.last.x - 0.02 && l.x < q.last.x + 0.08;
      const mid = Math.abs(l.x + l.w / 2 - q.last.x - q.last.w / 2) < 0.015;
      const right = Math.max(...big.filter((o) => o.x < l.x + l.w && o.x + o.w > l.x).map((o) => o.x + o.w));
      const next = (l.w * l.text.split(" ")[0].length) / l.text.length;
      return mid || (Math.abs(l.x - q.last.x) < 0.05 && q.last.x + q.last.w + next > right - 0.03);
    });
    if (p) {
      p.text = /\p{L}-$/u.test(p.text) ? p.text + l.text : `${p.text} ${l.text}`;
      p.last = { x: l.x, w: l.w, top: topOf(l) };
      const right = Math.max(p.x + p.w, l.x + l.w);
      p.x = Math.min(p.x, l.x);
      p.w = right - p.x;
      p.h = bottom - p.y;
      continue;
    }
    // Among bullets, a few loose words the same size are more likely a label.
    if (bulleted.length && !bullet && !NUMBERED.test(l.text) && real(l.text) < 3) {
      left.push(l);
      continue;
    }
    paras.push({ text: l.text.replace(BULLET, ""), bullet, size: l.size, x: l.x, y: l.y, w: l.w, h: bottom - l.y, last: { x: l.x, w: l.w, top: topOf(l) } });
  }

  const boxes = [];
  if (title.length) {
    const x = Math.min(...title.map((l) => l.x));
    const y = Math.min(...title.map((l) => l.y));
    boxes.push({ x, y, w: Math.max(...title.map((l) => l.x + l.w)) - x, h: Math.max(...title.map((l) => l.y + l.h)) - y, title: true, paras: [{ text: title.map((l) => l.text).join(" "), level: 0, bullet: null }] });
  }
  // Words above one another are in a box; ones beside them, another.
  const outer = Math.min(...paras.filter((p) => p.bullet).map((p) => p.x));
  for (const p of paras) {
    const para = { text: p.text, level: p.bullet && p.x > outer + 0.02 ? 1 : 0, bullet: p.bullet };
    const b = boxes.findLast((o) => !o.title && Math.min(o.x + o.w, p.x + p.w) - Math.max(o.x, p.x) > 0);
    if (!b) boxes.push({ x: p.x, y: p.y, w: p.w, h: p.h, title: false, paras: [para] });
    else {
      const right = Math.max(b.x + b.w, p.x + p.w);
      b.x = Math.min(b.x, p.x);
      b.w = right - b.x;
      b.h = Math.max(b.h, p.y + p.h - b.y);
      b.paras.push(para);
    }
  }
  // A source at the foot of the page isn't said, or part of a picture.
  const labels = left.filter((l) => !(l.y > 0.55 && real(l.text) >= 3) && !/https?:|www\./.test(l.text));
  const roles = raw.map((l) => (tidy(l.text) ? "foot" : ""));
  for (const l of lines) roles[l.i] = letters(l.text) < 2 && BULLET.test(l.text) ? "foot" : "label"; // a bullet of only dots is neither
  for (const l of [...title, ...big]) if (!left.includes(l)) roles[l.i] = "said";
  // A source, with the lines it's on.
  const cited = lines.filter((l) => !title.includes(l) && !BULLET.test(l.text) && CITES.test(l.text));
  for (const c of cited) {
    roles[c.i] = "foot";
    const over = (a, b) => b.y >= a.y && b.y - a.y - a.h < b.size;
    for (const l of lines) if (roles[l.i] === "label" && real(l.text) && Math.abs(c.size - l.size) < 0.1 * l.size && (over(c, l) || over(l, c)) && l.x < c.x + c.w && l.x + l.w > c.x) (cited.push(l), (roles[l.i] = "foot"));
  }
  return { boxes, roles, labels: labels.map((l) => l.text), marks: lines.length - wordy.length, maths: [...big, ...title].some((l) => MATHS.test(l.text)) };
};

/** Pages with the same number in a row are one slide, building up (Beamer's overlays). */
const isStep = (pages, i) => i > 0 && !!pages[i].label && pages[i].label === pages[i - 1].label;

const FAR = 28; // how different a colour has to be
const differs = (d, i, c) => Math.max(Math.abs(d[i] - c[0]), Math.abs(d[i + 1] - c[1]), Math.abs(d[i + 2] - c[2])) > FAR;
const colourAt = (d, i) => ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
const usual = (counts) => [...counts].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]);

/**
 * What's on each page other than its background and what most pages have (a logo, a band), as a map of its pixels, with
 * how much of that isn't words.
 */
const inkOf = (pictures, pages) => {
  const alike = (p) => p && p.width === pictures[0]?.width && p.height === pictures[0]?.height;
  const same = pictures.filter(alike);
  const size = same[0] ? same[0].width * same[0].height : 0;
  const template = new Int32Array(size).fill(-1);
  // A slide that builds up counts once.
  const once = pictures.filter((p, i) => alike(p) && !isStep(pages, i));
  if (once.length >= 4) {
    for (let k = 0; k < size; k++) {
      const counts = new Map();
      for (const p of once) counts.set(colourAt(p.data, k * 4), (counts.get(colourAt(p.data, k * 4)) ?? 0) + 1);
      const [colour, n] = usual(counts);
      if (n >= once.length / 2) template[k] = colour;
    }
  }
  return pictures.map((p, i) => {
    if (!p) return { ink: null, part: 0 };
    const { width: W, height: H, data: d } = p;
    const counts = new Map();
    for (let k = 0; k < W * H; k++) counts.set(colourAt(d, k * 4), (counts.get(colourAt(d, k * 4)) ?? 0) + 1);
    const main = usual(counts)[0];
    const back = [((main >> 8) & 15) * 16 + 8, ((main >> 4) & 15) * 16 + 8, (main & 15) * 16 + 8];
    const words = new Uint8Array(W * H);
    for (const l of pages[i].lines) wipe(words, W, H, l, 2, 2, 1);
    const ink = new Uint8Array(W * H);
    let n = 0;
    for (let k = 0; k < W * H; k++) {
      if (!differs(d, k * 4, back) || (alike(p) && colourAt(d, k * 4) === template[k])) continue;
      ink[k] = 1;
      if (!words[k]) n++;
    }
    return { ink, part: n / (W * H) };
  });
};
/** Sets `map` to `v` over a box (parts of the page), and `x` and `up` pixels round it. */
const wipe = (map, W, H, l, x, up, v) => {
  const [x0, x1] = [Math.max(0, Math.floor(l.x * W) - x), Math.min(W - 1, Math.ceil((l.x + l.w) * W) + 2)];
  const [y0, y1] = [Math.max(0, Math.floor(l.y * H) - up), Math.min(H - 1, Math.ceil((l.y + l.h) * H) + 2)];
  if (x1 >= x0) for (let y = y0; y <= y1; y++) map.fill(v, y * W + x0, y * W + x1 + 1);
};
export const drawnParts = (pictures, pages) => inkOf(pictures, pages).map((p) => p.part);

const NEAR = 0.05; // how far off the rest of a picture can be: an axis's name, a legend
const LEAST = 0.015; // of the page: less than this is a mark, not a picture
const meet = (a, b, by = 0) => a.x < b.x + b.w + by && b.x < a.x + a.w + by && a.y < b.y + b.h + by && b.y < a.y + a.h + by;
const round = (boxes) => {
  const [x, y] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
};
/** Where the marks are: each lot that's close together, as a box. */
const blobsOf = (ink, W, H, gap) => {
  const seen = new Uint8Array(W * H);
  const out = [];
  for (let s = 0; s < W * H; s++) {
    if (!ink[s] || seen[s]) continue;
    seen[s] = 1;
    const todo = [s];
    let [x0, y0, x1, y1] = [W, H, 0, 0];
    while (todo.length) {
      const k = todo.pop();
      const x = k % W;
      const y = (k - x) / W;
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      for (let v = Math.max(0, y - gap); v <= Math.min(H - 1, y + gap); v++)
        for (let u = Math.max(0, x - gap); u <= Math.min(W - 1, x + gap); u++) {
          const n = v * W + u;
          if (ink[n] && !seen[n]) (seen[n] = 1), todo.push(n);
        }
    }
    out.push({ x: x0 / W, y: y0 / H, w: (x1 - x0 + 1) / W, h: (y1 - y0 + 1) / H });
  }
  return out;
};

/**
 * Where a page's picture is, apart from its words: all of it, so two graphs are one box, with their labels. Null if there
 * isn't one, or it can't be had without some of the words (24 Dec 2026).
 */
const pictureIn = (map, W, H, lines) => {
  const ink = map.slice();
  const roles = pageWords(lines).roles;
  // PDFKit can give a line the room of others level with it or below: no more than its words could take.
  const of = (role) => lines.filter((_, i) => roles[i] === role).map((l) => ({ ...l, w: Math.min(l.w, l.text.length * l.size * 0.34), h: Math.min(l.h, l.size * 1.6) }));
  const said = of("said");
  // PDFKit can put a line's top too low, so what's just over it goes too; and a bullet's mark beside it.
  for (const l of said) wipe(ink, W, H, l, Math.round(0.03 * W), Math.round(0.4 * l.size * H), 0);
  const foot = of("foot");
  for (const l of foot) wipe(ink, W, H, l, Math.round(0.02 * W), Math.round(0.4 * l.size * H), 0);
  // The line over a footnote.
  const top = Math.min(1, ...foot.filter((l) => l.y > 0.6).map((l) => l.y));
  for (let y = Math.max(3, Math.floor((top - 0.06) * H)); top < 1 && y < top * H; y++) {
    for (let x = 0, x0 = 0; x <= W; x++) {
      if (x < W && ink[y * W + x]) continue;
      const part = (dy) => ink.subarray((y + dy) * W + x0, (y + dy) * W + x).reduce((a, b) => a + b, 0) / (x - x0);
      if (x - x0 > 0.15 * W && part(-3) < 0.2 && (y + 3 >= H || part(3) < 0.2)) for (let v = y - 1; v <= y + 1; v++) ink.fill(0, v * W + x0, v * W + x);
      x0 = x + 1;
    }
  }
  const labels = lines.filter((l, i) => roles[i] === "label" && !(i && lines[i - 1].x === l.x && lines[i - 1].y === l.y)).map((l) => ({ x: l.x, y: l.y, w: l.w, h: Math.min(l.h, Math.max(1.6, 0.7 * l.text.length) * l.size) })); // (as tall as it is long, for one up the side; not one cut from the line before, whose place isn't known)
  let rest = [...blobsOf(ink, W, H, Math.max(2, Math.round(W / 60))), ...labels];
  const groups = [];
  for (;;) {
    // The biggest left, and whatever's close to it.
    const first = rest.reduce((a, b) => (!a || b.w * b.h > a.w * a.h ? b : a), null);
    if (!first) break;
    let box = first;
    rest = rest.filter((b) => b !== first);
    for (let close; (close = rest.filter((b) => meet(box, b, NEAR))).length; rest = rest.filter((b) => !close.includes(b))) box = round([box, ...close]);
    // Beside a picture, a smaller one counts too.
    if (box.w * box.h > (groups.length ? LEAST / 3 : LEAST) && box.h > 0.06 && box.w > 0.04) groups.push(box);
  }
  if (!groups.length) return null;
  const all = round(groups);
  // The words' own boxes, a little smaller: they needn't clear a tall letter's space.
  const inWay = said.map((l) => ({ x: l.x + 0.005, y: l.y + 0.2 * l.size, w: Math.max(0, l.w - 0.01), h: 0.6 * l.size }));
  if (inWay.some((l) => meet(all, l))) return null;
  // A little room round it, where there is some.
  const roomy = { x: Math.max(0, all.x - 0.01), y: Math.max(0, all.y - 0.015), w: 0, h: 0 };
  roomy.w = Math.min(1, all.x + all.w + 0.01) - roomy.x;
  roomy.h = Math.min(1, all.y + all.h + 0.015) - roomy.y;
  const box = inWay.some((l) => meet(roomy, l)) ? all : roomy;
  return Object.fromEntries(Object.entries(box).map(([k, v]) => [k, Math.round(v * 1000) / 1000]));
};
export const pagePictures = (pictures, pages) => inkOf(pictures, pages).map(({ ink, part }, i) => ({ part, box: ink && part > DRAWN ? pictureIn(ink, pictures[i].width, pictures[i].height, pages[i].lines) : null }));
export const DRAWN = 0.006; // more than the line over a footnote

/** The pages as slides, with what `readDeck` and the pictures' counts say of a .pptx's. */
export const pdfSlides = (pages, parts, places = []) => {
  let first = 0;
  return pages.map((p, i) => {
    const { boxes, labels, marks, maths } = pageWords(p.lines);
    const step = isStep(pages, i);
    if (!step) first = i + 1;
    const said = labels.filter((t) => real(t));
    return {
      n: i + 1,
      boxes,
      tables: [],
      pictures: 0,
      builds: false,
      diagrams: 0,
      realPictures: 0,
      page: { ...(p.label ? { label: p.label } : {}), ...(step ? { step: first } : {}), drawn: maths || parts[i] > DRAWN || labels.length + marks > 3, ...(places[i] ? { picture: places[i] } : {}), ...(maths ? { maths } : {}) },
      ...(said.length ? { alts: [...new Set(said)].slice(0, 40) } : {}),
    };
  });
};

export const readPdfDeck = async (buffer) => {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "mgm-pdf-"));
  try {
    const src = path.join(tmp, "deck.pdf");
    await fsp.writeFile(src, buffer);
    await run("osascript", ["-l", "JavaScript", path.join(here, "pdf-text.js"), src, tmp, String(SMALL)], { maxBuffer: 32e6, timeout: 300_000 }).catch((err) => {
      const why = String(err.stderr ?? "");
      throw new Error(/password/.test(why) ? "it needs a password: save a copy without one" : /Couldn't open/.test(why) ? "it isn't a PDF that can be opened" : "its pages couldn't be read");
    });
    const pages = JSON.parse(await fsp.readFile(path.join(tmp, "text.json"), "utf8"));
    const pictures = [];
    for (let i = 0; i < pages.length; i++) pictures.push(await fsp.readFile(path.join(tmp, `${i + 1}.png`)).then(decodePng).catch(() => null));
    const found = pagePictures(pictures, pages);
    return pdfSlides(pages, found.map((f) => f.part), found.map((f) => f.box));
  } finally {
    await fsp.rm(tmp, { recursive: true, force: true });
  }
};
