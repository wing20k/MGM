// The review sheet (26 Dec 2026): a PDF for whoever checks the names, spellings and facts. Each graphic's still, its time
// in the video, its words as text and room for corrections. The editor works out the stills and words; this draws them.
import { openBrowser } from "./renderer.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clock = (t) => {
  const s = Math.max(0, Math.floor(Number(t) || 0));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
};
const list = (v, most) => (Array.isArray(v) ? v.slice(0, most) : []);

/** What the page asks for, tidied: nothing in it is trusted. `known` says which graphic types there are. */
export const cleanSheet = (b, known) => ({
  title: String(b?.title ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || "Graphics",
  items: list(b?.items, 300)
    .filter((g) => known(g?.type) && g.props && typeof g.props === "object")
    .map((g) => ({
      type: g.type,
      props: g.props,
      name: String(g.name ?? "").slice(0, 120),
      times: list(g.times, 50).filter((t) => Number.isFinite(t?.from) && Number.isFinite(t?.to)).map((t) => ({ from: t.from, to: t.to })),
      unread: !!g.unread,
      stills: list(g.stills, 200)
        .filter((s) => Number.isFinite(s?.at) && s.at >= 0)
        .map((s) => ({ at: s.at, words: list(s.words, 400).map(String), figures: list(s.figures, 400).map(String) })),
    }))
    .filter((g) => g.stills.length),
});

/** A run of short labels (a chart's months, a table's cells) goes on one line, or they'd fill the page. */
const inLines = (words) => {
  const out = [];
  let run = [];
  const end = () => {
    out.push(...(run.length > 3 ? [run.join(" · ")] : run));
    run = [];
  };
  for (const w of words) {
    if (w.length <= 12) run.push(w);
    else end(), out.push(w);
  }
  end();
  return out;
};

/** The sheet as a page. `src(i, j)` is the address of graphic i's still j; `on` the day, in words. */
export const sheetHtml = ({ title, items }, { src, on }) => {
  const rows = items.flatMap((g, i) =>
    g.stills.map((s, j) => {
      const many = g.stills.length > 1;
      const once = g.times.length === 1;
      const when = many && once ? clock(g.times[0].from + s.at) : g.times.map((t) => `${clock(t.from)} to ${clock(t.to)}`).join(", ");
      const says = [...inLines(s.words).map((w) => `<p>${esc(w)}</p>`), s.figures.length ? `<p class="fig">Figures: ${s.figures.map(esc).join(", ")}</p>` : ""].join("");
      return `<section>
<div class="n"><b>${i + 1}${many ? `.${j + 1}` : ""}</b>${when ? `<span>${esc(when)}</span>` : ""}</div>
<img src="${esc(src(i, j))}" alt="">
<div class="says">${says || `<p class="none">${g.unread || !j ? "Any words are in the picture." : "No new words."}</p>`}</div>
<div class="fix"><span>Corrections</span></div>
</section>`;
    }),
  );
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>${esc(title)}: graphics to check</title><style>
@page { size: A4 landscape; margin: 11mm 12mm 14mm; @bottom-right { content: counter(page) " of " counter(pages); font: 8.5pt "Helvetica Neue", Helvetica, Arial, sans-serif; color: #666; } }
* { box-sizing: border-box; }
body { margin: 0; color: #1a1a1a; font: 10.5pt/1.4 "Helvetica Neue", Helvetica, Arial, sans-serif; }
h1 { margin: 0 0 1mm; font-size: 17pt; line-height: 1.2; }
header { margin-bottom: 5mm; } header p { margin: 0; color: #444; }
section { display: grid; grid-template-columns: 22mm 93mm 1fr 64mm; gap: 5mm; padding: 3.5mm 0; border-top: 0.3mm solid #bbb; break-inside: avoid; }
.n b { display: block; font-size: 13pt; line-height: 1.2; } .n span { color: #444; font-size: 9pt; }
img { display: block; width: 100%; border: 0.2mm solid #ccc; }
.says p { margin: 0 0 1.6mm; overflow-wrap: anywhere; } .says .fig, .says .none { color: #555; font-size: 9pt; }
.fix { min-height: 52.5mm; border: 0.3mm solid #888; border-radius: 1mm; padding: 1.5mm 2mm; } .fix span { color: #666; font-size: 8.5pt; }
</style></head><body>
<header><h1>${esc(title)}: graphics to check</h1>
<p>${esc(on)}. ${items.length} graphic${items.length === 1 ? "" : "s"}. Please check names, spellings, dates and facts, and write any corrections in the boxes or send them with the graphic's number.${items.some((g) => g.times.length) ? " Times are minutes and seconds into the video, and may still move." : ""}</p></header>
${rows.join("\n")}
<script>
// As JPEGs, or a long sheet is too big to email. One made to go over footage is on grey.
Promise.all([...document.images].map(async (img) => {
  await img.decode();
  const c = Object.assign(document.createElement("canvas"), { width: img.naturalWidth, height: img.naturalHeight });
  const x = c.getContext("2d");
  x.fillStyle = "#6b7078";
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0);
  img.src = c.toDataURL("image/jpeg", 0.88);
  await img.decode();
})).then(() => { window.__MGM_READY__ = true; });
</script></body></html>`;
};

/**
 * Draws the stills and prints the sheet. `serve(sheet)` puts { html, pictures } where a page can load it and gives back
 * { url, src, done }. A graphic that can't be drawn is left out and named in `failed`.
 */
export const makeSheet = async (sheet, { renderUrl, propsFor, overlay, serve, on, browser }) => {
  const host = browser ?? (await openBrowser());
  try {
    const failed = [];
    const items = [];
    const pictures = [];
    for (const g of sheet.items) {
      let worker;
      try {
        worker = await host.openWorker(renderUrl, { scale: 2 / 3, transparent: overlay(g) });
        const props = await propsFor(g);
        const { durationInFrames, fps } = await worker.prepare(g.type, props);
        const shots = [];
        for (const s of g.stills) shots.push(await worker.captureFrame(g.type, props, Math.min(durationInFrames - 1, Math.round(s.at * fps))));
        items.push(g);
        pictures.push(shots);
      } catch (e) {
        console.error(`Left out of the review sheet: ${g.name}: ${e.message}`);
        failed.push(g.name || g.type);
      } finally {
        await worker?.close();
      }
    }
    if (!items.length) throw new Error("None of the graphics could be drawn.");
    const page = serve(pictures, (src) => sheetHtml({ ...sheet, items }, { src, on }));
    try {
      return { pdf: await host.toPdf(page.url), failed };
    } finally {
      page.done();
    }
  } finally {
    if (!browser) await host.close();
  }
};
