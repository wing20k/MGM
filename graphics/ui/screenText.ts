// The on-screen text file (26 Dec 2026): what the timeline's graphics say and when, as plain text to go beside the finished
// video. The words are read from the drawn page (onScreen.ts). What can't be read (a picture, a Custom graphic, one this Mac
// hasn't got) is a gap for the editor to fill in: each is asked about, and one left empty says so in the file.
import type { BrandProfile } from "../src/brand";
import { carouselPlan } from "../src/mgm/carousel";
import { chartLabels, chartSpecs, parseChartData, parseChartSeries } from "../src/mgm/chart";
import { isMapSrc } from "../src/mgm/mapSrc";
import type { OnScreen, Reading } from "../src/mgm/onScreen";
import { contentOf, GRAPHICS, type GraphicType, upgradeProps } from "../src/mgm/registry";
import { momentsOf } from "../src/mgm/reviewStills";
import { parseTable, tablesOf } from "../src/mgm/table";
import type { Props } from "./api";
import { cleanAlt } from "./deckWords";

/** One of the app's clips on the timeline, in seconds from its start. `skip`: how much of the graphic's start is trimmed. */
export type Shown = { file: string; name: string; from: number; to: number; skip: number; type?: GraphicType; props?: Props };

export type GapKind = "picture" | "map" | "graphic";
export type Offer = { from: string; text: string };
/** Something to be filled in, once however many times it's shown. `why`: what the editor's told about it. */
export type Gap = { id: string; kind: GapKind; name: string; why: string; src?: string; times: { from: number; to: number }[]; offers: Offer[] };
/** What's shown together. `gaps` are the ids of what's to be filled in there. */
export type Block = { from: number; to: number; lines: string[]; gaps: string[] };
export type OnScreenText = { blocks: Block[]; gaps: Gap[]; notes: string[] };
/** The editor's words for a gap, or that there's nothing in it to say. */
export type Answer = { text?: string; none?: boolean };

const CUT_OFF = [590, 600]; // a slide's words are kept to 600 letters, less any space at the end; one from a script has them all
const LEAST = 0.05; // seconds left of something after a trim, to count

/** A clip cut in two with nothing taken out is one again. */
export const joined = (list: Shown[], fps: number): Shown[] => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1.5 / fps;
  const out: Shown[] = [];
  for (const s of [...list].sort((a, b) => a.from - b.from)) {
    const had = out.find((o) => o.file === s.file && near(o.to, s.from) && near(o.skip + (o.to - o.from), s.skip));
    if (had) had.to = s.to;
    else out.push({ ...s });
  }
  return out;
};

/** What's left of a reading when the clip only shows `long` seconds of it, from `skip`. */
export const trimmed = (r: Reading, skip: number, long: number): Reading => {
  const end = Math.min(r.seconds, skip + long);
  const cut = <T extends { at: number; until: number }>(list: T[]) =>
    list.filter((x) => Math.min(x.until, end) - Math.max(x.at, skip) > LEAST).map((x) => ({ ...x, at: Math.max(x.at, skip) - skip, until: Math.min(x.until, end) - skip }));
  return { seconds: Math.max(0, end - skip), words: cut(r.words).map((w) => ({ ...w, full: Math.min(Math.max(w.full - skip, w.at), w.until) })), pictures: cut(r.pictures) };
};

const pathOf = (src: string) => src.replace(/^https?:\/\/[^/]+(?=\/)/, "");

/** Every string in it, however deep. */
const stringsIn = (v: unknown, out: string[] = []): string[] => {
  if (typeof v === "string") out.push(v);
  else if (v && typeof v === "object") for (const x of Object.values(v)) stringsIn(x, out);
  return out;
};

/** What's already known about a picture: its slide's words, and what the deck says about it. */
export const offersFor = (src: string, p: Props): Offer[] => {
  const out: Offer[] = [];
  const add = (from: string, text: unknown) => {
    const t = typeof text === "string" ? text.trim() : "";
    if (t && !out.some((o) => o.text === t)) out.push({ from, text: t });
  };
  (p.slides ?? []).forEach((s: string, i: number) => s === src && add((p.slideWords?.[i]?.length ?? 0) > CUT_OFF[0] && p.slideWords![i]!.length <= CUT_OFF[1] ? "The start of the slide's words (add the rest)" : "The slide's words", p.slideWords?.[i]));
  for (const w of p.deckWords?.[src] ?? []) add(w.from === "alt" ? "Alt text" : "From the notes", w.text);
  const look = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if (o.src === src) for (const alt of [o.alt, o.about]) if (typeof alt === "string") add("Alt text", cleanAlt(alt));
    Object.values(o).forEach(look);
  };
  look(p);
  return out;
};

/** The words in Custom's settings, as the editor has them: most of what it draws, though not always all. */
export const customWords = (p: Props): string => {
  const changed = (p.codeSettings ?? {}) as Record<string, unknown>;
  const found = [...String(p.code ?? "").matchAll(/(\w+)["']?\s*:\s*\{[^{}]*?\bwords\s*:\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\$]|\\.)*`)/g)].map(([, name, quoted]) =>
    typeof changed[name] === "string" ? (changed[name] as string) : quoted.slice(1, -1).replace(/\\n/g, "\n").replace(/\\(.)/g, "$1"),
  );
  return [...new Set([typeof p.title === "string" ? p.title : "", ...found].map((s) => s.trim()).filter(Boolean))].join("\n");
};

const MARK = /^[\s•◆▪●○■*·–—-]+$/; // a bullet drawn on its own
const plain = (s: string) => s.replace(/\*/g, "").replace(/\s+/g, " ").trim();
const bulleted = (s: string) => s.replace(/^(?:[•◆▪●○■]\s*)+/, "- ");

/** Takes each of `wanted` out of `list`, or changes nothing if any isn't there. */
const takeAll = (list: OnScreen[], wanted: ((w: OnScreen) => boolean)[]): OnScreen[] | null => {
  const left = [...list];
  const got: OnScreen[] = [];
  for (const is of wanted) {
    const i = left.findIndex(is);
    if (i < 0) return null;
    got.push(...left.splice(i, 1));
  }
  list.splice(0, list.length, ...left);
  return got;
};

const reads = (text: string) => (w: OnScreen) => plain(w.text) === plain(text);
/** Whether a figure is this value, as rounded as it's drawn. */
const isValue = (v: number) => (w: OnScreen) => {
  const t = w.text.replace(/[,\s]/g, "").match(/^[^\d.-]*(-?\d*\.?\d+)[^\d:]*$/);
  return w.role === "figure" && !!t && Math.abs(Number(t[1]) - v) <= 0.5 * 10 ** -(t[1].split(".")[1]?.length ?? 0) + 1e-9;
};

/** A table's rows, and a chart's labels with their figures, each on a line. Only when every one's there: a wrong pair is worse than none. */
const rowsOf = (type: GraphicType, p: Props, words: OnScreen[]): { first: OnScreen; line: string }[] => {
  const out: { first: OnScreen; line: string }[] = [];
  if (type === "table")
    for (const t of tablesOf(p as never))
      for (const row of parseTable(t.dataText)) {
        const cells = row.filter((c) => plain(c));
        const got = cells.length > 1 ? takeAll(words, cells.map(reads)) : null;
        if (got) out.push({ first: got[0], line: got.map((w) => w.text).join(" | ") });
      }
  if (type === "chart")
    for (const spec of chartSpecs(p as never)) {
      if (["stat", "picture", "range"].includes(spec.chartType ?? "bar")) continue;
      const many = parseChartSeries(spec.dataText);
      const rows = many?.rows ?? parseChartData(spec.dataText ?? "").map((d) => ({ label: d.label, values: [d.value] as (number | null)[] }));
      if (!rows.length || !chartLabels(spec).every(plain)) continue;
      const total = rows.reduce((n, r) => n + (r.values[0] ?? 0), 0);
      const share = spec.chartType === "pie" && spec.pieValues !== "number" && !many;
      const wanted = rows.flatMap((r) => [reads(r.label), ...r.values.flatMap((v) => (v === null ? [] : [isValue(share ? (v / total) * 100 : v)]))]);
      const got = takeAll(words, wanted);
      if (!got) continue;
      let k = 0;
      for (const r of rows) {
        const first = got[k++];
        const said = r.values.flatMap((v, i) => (v === null ? [] : [`${many ? `${many.names[i]} ` : ""}${got[k++].text}`]));
        out.push({ first, line: `${first.text}: ${said.join(", ")}` });
      }
    }
  return out;
};

/** The words shown together, a line each. */
const linesOf = (type: GraphicType, p: Props, shown: OnScreen[]): string[] => {
  const words = shown.filter((w) => type === "table" || !MARK.test(w.text)); // a table's dash is an empty cell
  const left = [...words];
  const rows = rowsOf(type, p, left);
  const figures = left.filter((w) => w.role === "figure");
  const out: string[] = [];
  let run: string[] = [];
  // Short labels in a row (a chart's months) share a line.
  const end = () => {
    out.push(...(run.length > 3 ? [run.join(" · ")] : run));
    run = [];
  };
  for (const w of words) {
    const row = rows.filter((r) => r.first === w);
    if (row.length) end(), out.push(...row.map((r) => r.line));
    else if (!left.includes(w) || w.role === "figure") continue;
    else if (w.text.length <= 12) run.push(bulleted(w.text));
    else end(), out.push(bulleted(w.text));
  }
  end();
  if (figures.length) out.push(`${rows.length ? "Other figures" : "Figures"}: ${figures.map((w) => w.text).join(", ")}`);
  // Words repeated as a pattern are said once.
  return type === "framed" || type === "kinetic" ? [...new Set(out)] : out;
};

/** Everything on screen, in order. `read` gives a graphic's words, or fails for one that can't be read. */
export const gatherText = async (list: Shown[], read: (type: GraphicType, props: Props) => Promise<Reading>, brand: BrandProfile | null, onEach?: (i: number, of: number) => void): Promise<OnScreenText> => {
  const blocks: Block[] = [];
  const gaps = new Map<string, Gap>();
  const notes: string[] = [];
  const ours = new Set(stringsIn(brand).map(pathOf)); // its logos and backgrounds
  const ask = (g: Omit<Gap, "times">, from: number, to: number) => {
    const had = gaps.get(g.id);
    if (had) {
      had.times.push({ from, to });
      for (const o of g.offers) if (!had.offers.some((x) => x.text === o.text)) had.offers.push(o);
    } else gaps.set(g.id, { ...g, times: [{ from, to }] });
    return g.id;
  };
  for (const [i, s] of list.entries()) {
    onEach?.(i, list.length);
    const whole = (why: string, offers: Offer[] = []) =>
      blocks.push({ from: s.from, to: s.to, lines: [], gaps: [ask({ id: `graphic:${s.file}`, kind: "graphic", name: s.name, why, offers }, s.from, s.to)] });
    if (!s.type || !s.props) {
      whole("The app doesn't have what this was made from, so it can't read it.");
      continue;
    }
    const { type } = s;
    const p: Props = { ...GRAPHICS[type].defaults, ...upgradeProps(type, s.props) };
    if (type === "custom") {
      const text = customWords(p);
      whole("A Custom graphic's words can't be read.", text ? [{ from: "The words in its settings", text }] : []);
      continue;
    }
    const all = await read(type, s.props).catch(() => null);
    if (!all) {
      whole("Its words couldn't be read.");
      continue;
    }
    if (s.skip + (s.to - s.from) > all.seconds + 0.5) notes.push(`${s.name} is longer on the timeline than the graphic is, so check its times.`);
    // A carousel's next images can be seen at its sides: each is shown when it's in the middle.
    const images: string[] = type === "carousel" ? (p.images ?? []) : [];
    const plan = images.length ? carouselPlan(p as never) : null;
    const maps = [...new Set(stringsIn(contentOf(type, p)).filter(isMapSrc))].filter((m) => !images.includes(m));
    const reading = trimmed(
      {
        ...all,
        pictures: [
          ...all.pictures.filter((x) => !ours.has(pathOf(x.src)) && !images.includes(pathOf(x.src))),
          ...(plan ? plan.arrive.map((at, k) => ({ src: images[plan.stops[k]], at, until: Math.min(all.seconds, at + plan.hold(plan.stops[k])) })) : []),
        ],
      },
      s.skip,
      s.to - s.from,
    );
    const askFor = (src: string, from: number, to: number) => {
      const map = isMapSrc(src);
      const path = map ? src : pathOf(src);
      return ask({ id: map ? path : `picture:${path}`, kind: map ? "map" : "picture", name: s.name, why: map ? "A map: its labels are in the file, but not what it shows." : "", ...(/^(?:\/|https?:|data:)/.test(path) ? { src: path } : {}), offers: offersFor(path, p) }, from, to);
    };
    const own: Block[] = [];
    const moments = momentsOf(reading);
    moments.forEach(({ things }) => {
      const from = Math.min(...things.map((t) => t.word?.at ?? t.picture!.at));
      const to = Math.max(...things.map((t) => t.until));
      const words = reading.words.filter((w) => things.some((t) => t.word === w));
      const pictures = reading.pictures.filter((x) => things.some((t) => t.picture === x));
      own.push({
        from: s.from + from,
        to: s.from + to,
        lines: linesOf(type, p, words),
        gaps: [...new Set(pictures.map((x) => askFor(x.src, s.from + x.at, s.from + x.until)))],
      });
    });
    // A heading over several in turn is said with the first, which is only up until the next.
    own.forEach((b, k) => k + 1 < own.length && own[k + 1].from > b.from && (b.to = Math.min(b.to, own[k + 1].from)));
    // A few words at a time are one thing said.
    if (own.length > 1 && (p.wordsAtOnce ?? 0) > 0 && (p.style ?? "words") === "words" && !own.some((b) => b.gaps.length) && !p.more?.length) {
      const text = [...reading.words].sort((a, b) => a.at - b.at).map((w) => w.text).join(" ");
      own.splice(0, own.length, { from: own[0].from, to: own.at(-1)!.to, lines: [text], gaps: [] });
    }
    // When a map comes in isn't known, so it goes with the start.
    const mapIds = maps.map((m) => askFor(m, s.from, s.to));
    if (mapIds.length && own.length) own[0].gaps.push(...mapIds);
    else if (mapIds.length) own.push({ from: s.from, to: s.to, lines: [], gaps: mapIds });
    const kept = own.filter((b) => b.lines.length || b.gaps.length);
    if (!kept.length) notes.push(`${s.name} has no words or pictures, so it isn't in the file.`);
    blocks.push(...kept);
  }
  return { blocks: blocks.sort((a, b) => a.from - b.from), gaps: [...gaps.values()], notes: [...new Set(notes)] };
};

export const clock = (t: number): string => {
  const s = Math.max(0, Math.floor(t + 1e-6));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
};
export const span = (from: number, to: number) => (clock(from) === clock(to) ? clock(from) : `${clock(from)} to ${clock(to)}`);

export const answered = (a: Answer | undefined) => !!a?.none || !!a?.text?.trim();

const KIND: Record<GapKind, string> = { picture: "Picture", map: "Map", graphic: "Graphic" };
const gapText = (g: Gap, a: Answer | undefined): string[] => {
  if (a?.none) return [];
  if (a?.text?.trim()) {
    const text = a.text.trim().replace(/\r\n?/g, "\n").replace(/\n{2,}/g, "\n");
    return [g.kind === "graphic" ? text : `${KIND[g.kind]}: ${text}`];
  }
  return [`[${KIND[g.kind]}: not described]`];
};

/** The file itself. */
export const textFile = (title: string, { blocks, gaps }: OnScreenText, answers: Record<string, Answer>): string => {
  const by = new Map(gaps.map((g) => [g.id, g]));
  const parts = blocks.flatMap((b) => {
    const lines = [...b.lines, ...b.gaps.flatMap((id) => gapText(by.get(id)!, answers[id]))];
    return lines.length ? [[span(b.from, b.to), ...lines].join("\n")] : [];
  });
  return `${[`${title}: on-screen text`, "The words and pictures in this video's graphics, and when they're on screen. Times are from the start of the video.", ...parts].join("\n\n")}\n`;
};
