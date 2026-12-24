// Suggestions for a deck: for each slide, the graphics that might present it
// well, filled with the slide's own words (never reworded). Rules only, from
// what the .pptx says is on the slide (`readDeck` on the server):
//   a real chart → Chart; a real table → Table; three or more dates with
//   their words → Timeline; a short figure with a label (17,000 officially
//   executed) → Stats; words in quote marks, or a paragraph followed by a dash
//   line or a citation → Quote; a title and a few short lines → Side panel; one
//   short line → Text; builds → Full-screen slide keeping them; lots of
//   text → Full-screen slide with the text revealed; mostly pictures →
//   Full-screen slide with a slow zoom; three or more separate pictures (not
//   logos or backgrounds) → a Carousel of them, picked in the pictures picker
//   (two is common beside text, and those slides still have a pictures button).

export type DeckPara = { text: string; level: number; bullet: boolean | null };
export type DeckBox = { x?: number; y?: number; w?: number; h?: number; title: boolean; paras: DeckPara[] };
export type DeckInfo = { n: number; boxes: DeckBox[]; tables: string[][][]; pictures: number; builds: boolean; diagrams: number; realPictures?: number; alts?: string[]; notes?: string; page?: PdfPage };
/** A PDF's page (`lib/pdfDeck.mjs`), which can only be shown whole or have its words used. `step`: the page the slide it's another step of starts on; `drawn`: there's more on it than words; `n`: the page, when slides go by the numbers printed on them; `picture`: where what isn't words is, if it's apart from them; `maths`: its words have formulas, which plain ones lose. */
export type PdfPage = { label?: string; step?: number; drawn: boolean; n?: number; picture?: { x: number; y: number; w: number; h: number }; maths?: boolean };

export type FullSlideMode = "builds" | "text" | "zoom";
export type Suggestion =
  // Lines go in as if the slide were picked on that graphic's tab.
  | { kind: "text"; type: "sidePanel" | "quote" | "stats" | "framed"; label: string; lines: string[] }
  // An index into the deck's charts.
  | { kind: "chart"; label: string; chart: number }
  // A real table on the slide, with the slide's title.
  | { kind: "table"; label: string; title: string; rows: string[][] }
  // Dates on the slide, each with its words, as "date | label" lines.
  | { kind: "timeline"; label: string; title: string; lines: string[] }
  | { kind: "fullSlide"; label: string; mode: FullSlideMode }
  // The slide's separate pictures, to tick in the pictures picker.
  | { kind: "pictures"; label: string };

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const short = (s: string, n = 5) => {
  const w = s.split(/\s+/);
  return w.length > n ? `${w.slice(0, n).join(" ")}…` : s;
};

// A figure on its own: 17,000 · 18% · £2.5m · 40. Years (1368, 1793–94) aren't figures.
const FIGURE = /^([£$€]?)\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(%|k|m|bn)?$/i;
const isYear = (s: string) => /^\d{4}$/.test(s.trim()) && Number(s) >= 1000 && Number(s) < 2100;
// A line that starts with a figure and goes on to say what it is (18% less energy).
const STAT_LINE = /^\s*([£$€]?)\s*(-?[\d,]*\.?\d+)\s*(%|k|m|bn)?\s+(.+)$/i;
// Wholly in quote marks, with no others inside ("a"→"b" is a flow, not a quote).
const QUOTED = /^\s*["“«][^"“”«»]{20,}["”»]\s*$/;
const DASH = /^\s*[-–—]\s*\S/;
// A source under a quote: a dash line, or a short line with a year or page in it.
const citation = (s: string) => DASH.test(s) || (words(s) <= 25 && /\b(1[5-9]|20)\d\d\b|\bp\.\s*\d/.test(s));

// A date on its own: 1368 · 1793–94 · 1620s–30s · c. 1500 · 44 BC · 5 October 1870 · 1478 onwards.
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*";
const YEAR = "(?:c\\.\\s*)?\\d{3,4}s?(?:\\s*[–—-]\\s*\\d{2,4}s?)?(?:\\s*(?:BC|BCE|AD|CE))?";
export const DATE = new RegExp(`^(?:(?:\\d{1,2}\\s+)?${MONTH}\\s+)?${YEAR}(?:\\s+onwards)?$`, "i");
// A line that starts with a year and goes on (1368 The Hongwu Emperor founds…).
const DATE_LINE = new RegExp(`^(${YEAR})[,:.]?\\s+(?![–—-])(\\D.+)$`, "i");
const yearish = (s: string) => {
  const y = Number(s.match(/\d{3,4}/)?.[0]);
  return y >= 100 && y < 2100;
};

const overlapX = (a: DeckBox, b: DeckBox) =>
  a.x === undefined || b.x === undefined ? 0 : Math.max(0, Math.min(a.x + a.w!, b.x + b.w!) - Math.max(a.x, b.x)) / Math.min(a.w!, b.w!);

/** The slide's title box, and any small kicker line above it (A PUZZLE, then the title). */
const titleOf = (boxes: DeckBox[]) => {
  const placed = boxes.filter((b) => b.y !== undefined).sort((a, b) => a.y! - b.y!);
  const marked = boxes.find((b) => b.title);
  if (marked) return { title: marked, kicker: undefined };
  const [first, second] = placed;
  if (!first || first.y! > 0.3 || first.paras.length !== 1) return { title: undefined, kicker: undefined };
  const kicker = first.paras[0].text === first.paras[0].text.toUpperCase() && words(first.paras[0].text) <= 6;
  if (kicker && second && second.y! < 0.35 && second.paras.length === 1) return { title: second, kicker: first };
  return { title: first, kicker: undefined };
};

/** Figures with their labels: a figure alone in a box takes the box right below it as its label. */
const figures = (boxes: DeckBox[]) => {
  const out: string[] = [];
  for (const b of boxes) {
    for (const [k, p] of b.paras.entries()) {
      const t = p.text.trim();
      if (FIGURE.test(t) && !isYear(t)) {
        const next = b.paras[k + 1]?.text;
        const below = next
          ? undefined
          : boxes
              .filter((o) => o !== b && o.y !== undefined && b.y !== undefined && o.y > b.y && o.y - (b.y + b.h!) < 0.08 && overlapX(b, o) > 0.5)
              .sort((x, y) => x.y! - y.y!)[0];
        const label = next ?? below?.paras.map((q) => q.text).join(" ");
        if (label) out.push(`${t} ${label}`);
      } else if (STAT_LINE.test(t) && !isYear(t.split(/\s+/)[0])) {
        out.push(t);
      }
    }
  }
  return out;
};

const overlapY = (a: DeckBox, b: DeckBox) =>
  a.y === undefined || b.y === undefined ? 0 : Math.max(0, Math.min(a.y + a.h!, b.y + b.h!) - Math.max(a.y, b.y)) / Math.min(a.h!, b.h!);

/**
 * Dates with their words: a date alone in a box takes the box below it as its
 * label, or the box to its right on the same row; a date that starts a line
 * takes the rest of the line. In reading order.
 */
const datesOf = (boxes: DeckBox[]) => {
  const out: { date: string; label: string; y: number; x: number }[] = [];
  for (const b of boxes) {
    for (const [k, p] of b.paras.entries()) {
      const t = p.text.trim();
      const at = { y: (b.y ?? 0) + k * 0.001, x: b.x ?? 0 };
      if (DATE.test(t) && yearish(t)) {
        const next = b.paras[k + 1]?.text;
        // Another date is never a label; of the box below and the box to the right, the nearer.
        const near = (o: DeckBox) => o !== b && o.y !== undefined && b.y !== undefined && !(o.paras.length === 1 && DATE.test(o.paras[0].text.trim()));
        const gapBelow = (o: DeckBox) => o.y! - (b.y! + b.h!);
        const gapRight = (o: DeckBox) => o.x! - (b.x! + b.w!);
        const below = boxes.filter((o) => near(o) && o.y! > b.y! && gapBelow(o) < 0.08 && overlapX(b, o) > 0.5).sort((x, y) => x.y! - y.y!)[0];
        const right = boxes.filter((o) => near(o) && o.x! > b.x! && gapRight(o) < 0.3 && overlapY(b, o) > 0.4).sort((x, y) => x.x! - y.x!)[0];
        const pick = below && right ? (gapBelow(below) <= gapRight(right) ? below : right) : (below ?? right);
        const label = next ?? pick?.paras.map((q) => q.text).join(" ");
        if (label) out.push({ date: t, label, ...at });
      } else {
        const m = t.match(DATE_LINE);
        if (m && yearish(m[1])) out.push({ date: m[1], label: m[2], ...at });
      }
    }
  }
  return out.sort((a, b) => (Math.abs(a.y - b.y) < 0.03 ? a.x - b.x : a.y - b.y));
};

const quoteOf = (boxes: DeckBox[]): string[] | null => {
  for (const b of boxes) {
    const ps = b.paras.map((p) => p.text);
    for (const [k, t] of ps.entries()) {
      if (QUOTED.test(t) && words(t) >= 6) {
        const next = ps[k + 1];
        return next && words(next) <= 20 ? [t, next.replace(/^\s*[-–—]?\s*/, "— ")] : [t];
      }
    }
    if (ps.length >= 2 && words(ps.slice(0, -1).join(" ")) >= 10 && citation(ps[ps.length - 1])) {
      return [...ps.slice(0, -1), ps[ps.length - 1].replace(/^\s*[-–—]?\s*/, "— ")];
    }
  }
  return null;
};

/** The slide's title text, for showing in a list (the topmost line if there's no title). */
export const slideTitle = (s: DeckInfo) =>
  (titleOf(s.boxes).title ?? [...s.boxes].sort((a, b) => (a.y ?? 1) - (b.y ?? 1))[0])?.paras.map((p) => p.text).join(" ") ?? "";

/** Suggestions for one slide, most specific first. `charts` are this slide's charts (index, title). */
export const suggestFor = (s: DeckInfo, charts: { index: number; title: string }[]): Suggestion[] => {
  const out: Suggestion[] = [];
  const { title, kicker } = titleOf(s.boxes);
  const body = s.boxes.filter((b) => b !== title && b !== kicker).flatMap((b) => b.paras.map((p) => p.text));
  const bodyWords = body.reduce((a, t) => a + words(t), 0);
  const heading = title?.paras.map((p) => p.text).join(" ");

  for (const c of charts) out.push({ kind: "chart", label: `Chart: ${c.title ? short(c.title) : "its numbers"}`, chart: c.index });
  for (const rows of s.tables) {
    if (rows.length) out.push({ kind: "table", label: `Table: ${rows.length} rows, ${rows[0].length} columns`, title: slideTitle(s), rows });
  }

  const dates = datesOf(s.boxes.filter((b) => b !== title && b !== kicker));
  if (dates.length >= 3) {
    out.push({
      kind: "timeline",
      label: `Timeline: ${dates.slice(0, 3).map((d) => d.date).join(" · ")}${dates.length > 3 ? " …" : ""}`,
      title: slideTitle(s),
      lines: dates.slice(0, 10).map((d) => `${d.date} | ${d.label}`),
    });
  }

  const figs = figures(s.boxes);
  if (figs.length) {
    const shown = figs.slice(0, 3);
    out.push({ kind: "text", type: "stats", label: `Stats: ${shown.map((f) => f.split(/\s+/)[0]).join(" · ")}${figs.length > 3 ? ` (first 3 of ${figs.length})` : ""}`, lines: shown });
  }

  const quote = quoteOf(s.boxes.filter((b) => b !== title));
  if (quote) out.push({ kind: "text", type: "quote", label: `Quote: ${short(quote[0].replace(/^["“‘'«]/, ""))}`, lines: quote });

  // A plain text slide: a title and its words in one or two boxes, nothing else
  // much on it. Cards, SmartArt, charts and tables are laid out for a reason.
  const bodyBoxes = s.boxes.filter((b) => b !== title && b !== kicker).length;
  // The deck's first slide is its title slide, not content.
  const plain = s.n > 1 && !charts.length && !s.tables.length && !s.diagrams && s.pictures < 0.3 && bodyBoxes <= 2;
  if (plain && body.length >= 2 && body.length <= 8 && body.every((t) => words(t) <= 30) && bodyWords <= 150) {
    out.push({ kind: "text", type: "sidePanel", label: `Side panel: ${heading ? "heading and " : ""}${body.length} bullets`, lines: [heading ?? "", ...body] });
  }
  // One short statement (not a caption: no pictures): the only line under a
  // title, or a slide that's just its title.
  const statement = body.length === 1 ? body[0] : !body.length ? heading : undefined;
  const alone = s.n > 1 && !s.tables.length && !s.diagrams && !charts.length && s.pictures < 0.15 && bodyBoxes <= 1;
  if (alone && statement && words(statement) >= 4 && words(statement) <= 20 && !quote) {
    out.push({ kind: "text", type: "framed", label: `Text: ${short(statement)}`, lines: [statement] });
  }

  if ((s.realPictures ?? 0) >= 3) out.push({ kind: "pictures", label: `Carousel: ${s.realPictures} pictures` });

  if (s.builds) out.push({ kind: "fullSlide", label: "Slides, keeping its builds", mode: "builds" });
  else if (plain && body.length >= 2) out.push({ kind: "fullSlide", label: "Slides, text revealed", mode: "text" });
  // A picture over (nearly) the whole slide is often the slide itself saved as a picture.
  else if (s.pictures >= 0.35 && s.pictures < 0.9) out.push({ kind: "fullSlide", label: "Slides, slow zoom", mode: "zoom" });
  return out;
};
