// The graphics a script's cue could be (22 Dec 2026), the likeliest first, and timing one to where it's said.
import { durationInFrames, type GraphicType } from "../src/mgm/registry";
import { timelineSeconds, parsePoints } from "../src/mgm/timeline";
import { canGoByLine, LINE_GAP, type Piece, type Step, wordLines } from "../src/mgm/rebuilt";
import { newId, type Props } from "./api";
import { cleanLine, type DeckChart, slideProps, tableText } from "./deck";
import { linesOf, markedProps, markerTargets, readFully, SAID_HOLD, SAID_OUT, saidTimes } from "./ResolveMarkers";
import type { Cue } from "./script";
import { type DeckInfo, slideTitle, suggestFor } from "./suggest";
import { MAX_GRID, MAX_PICTURES } from "../src/mgm/pictures";
import { parseKinetic, wordKey } from "../src/mgm/kinetic";
import { fillTimes, findReading, matchSaid, matchWords, readUntil, type SaidWord, wordsOf } from "./transcriptMatch";

export type ScriptOption = { key: string; label: string } & (
  | { kind: "patch"; type: GraphicType; patch: Props }
  | { kind: "chart"; chart: DeckChart }
  | { kind: "rebuild" | "slide"; slide: number }
  | { kind: "pictures"; as: "fullSlide" | "pictures" | "carousel"; slide: number; grid?: boolean }
);
export type DeckRead = { slides: DeckInfo[]; charts: DeckChart[] };

const count = (s: string) => wordsOf(s).length;
/** A few short points sit beside the speaker; more, or longer ones, need the whole screen. */
export const PANEL_POINTS = 4;
export const PANEL_WORDS = 9;
/** Words on screen by themselves. Several lines, or questions one after another, build up as each is said. */
const statement = (words: string) => {
  const asked = words.split(/(?<=\?["”’)]*)\s+(?=["“‘(]?\p{Lu})/u);
  const lines = words.includes("\n") || !asked.every((q) => /\?["”’)]*$/.test(q.trim())) ? words.split("\n") : asked;
  const patch = slideProps("framed", lines.map((l) => l.trim()).filter(Boolean)).patch!;
  return { ...patch, ...(patch.more?.length ? { style: "plain", arrange: "stacked" } : { style: "words", arrange: undefined }), backdrop: "brand", mark: "highlight" };
};

/** What a cue could be made as. None: it's for the editor (a note, a picture to find) or its slide isn't there. */
export const optionsFor = (cue: Cue, deck: DeckRead | null): ScriptOption[] => {
  const out: ScriptOption[] = [];
  const add = (label: string, type: GraphicType, patch: Props) => out.push({ key: `${type}`, label, kind: "patch", type, patch });
  const list = () => cue.items && cue.items.length > 1 && add(`Side panel: the script's ${cue.items.length} lines`, "sidePanel", { heading: "", bullets: cue.items });
  if (cue.kind === "words" || cue.kind === "list") {
    list();
    if (cue.words) {
      const quote = () => add("Quote", "quote", { quote: cue.words!.replace(/\n/g, " "), attribution: cue.source ?? "" });
      const text = () => add("Text", "framed", statement(cue.words!));
      if (cue.source || count(cue.words) > 40) (quote(), text());
      else (text(), quote());
      if (!cue.items?.length || cue.items.length < 2) add("Side panel", "sidePanel", { heading: "", bullets: cue.words.split("\n") });
      add("Pop-up box", "popupBox", { text: cue.words.replace(/\n/g, " ") });
    }
    return out;
  }
  const info = cue.kind === "slide" ? deck?.slides.find((s) => s.n === cue.slide) : undefined;
  if (!info) return cue.kind === "slide" ? (list(), out) : out;
  const charts = deck!.charts.map((c, index) => ({ c, index })).filter((x) => x.c.slide === info.n);
  const full: ScriptOption[] = [
    { key: "rebuilt", label: "Full screen: Slide Rebuilder", kind: "rebuild", slide: info.n },
    { key: "fullSlide", label: "Full screen: the slide's picture", kind: "slide", slide: info.n },
  ];
  // Its pictures without the slide round them, laid out another way.
  const n = info.realPictures ?? 0;
  const pics = (as: "fullSlide" | "pictures" | "carousel", label: string): ScriptOption => ({ key: `pictures:${as}`, label, kind: "pictures", as, slide: info.n });
  if (n === 1) full.push(pics("fullSlide", "Full screen: just its picture"));
  if (n > 1)
    full.push(
      pics("fullSlide", `Its ${n} pictures: one at a time`),
      pics("pictures", n > MAX_PICTURES ? `Its first ${MAX_PICTURES} pictures: side by side` : `Its ${n} pictures: side by side`),
      ...(n > 2 ? [{ ...pics("pictures", n > MAX_GRID ? `Its first ${MAX_GRID} pictures: grid` : `Its ${n} pictures: grid`), key: "pictures:grid", grid: true } as ScriptOption] : []),
      pics("carousel", `Its ${n} pictures: carousel`),
    );
  let short = false;
  for (const s of suggestFor(info, charts.map((x) => ({ index: x.index, title: x.c.title })))) {
    if (s.kind === "chart") out.push({ key: `chart${s.chart}`, label: s.label, kind: "chart", chart: deck!.charts[s.chart] });
    else if (s.kind === "table") add(s.label, "table", { title: s.title, dataText: tableText(s.rows), more: undefined });
    else if (s.kind === "timeline") {
      const next = { title: s.title, points: parsePoints(s.lines.join("\n")), pointsText: undefined, itemColours: undefined };
      add(s.label, "timeline", { ...next, durationInSeconds: Math.max(10, Math.ceil(timelineSeconds(next as never) + 1.5)) });
    } else if (s.kind === "text") {
      const bullets = s.lines.slice(1).map(cleanLine);
      const r = s.type === "sidePanel" ? { heading: s.lines[0], bullets } : s.type === "framed" ? statement(s.lines.join("\n")) : slideProps(s.type, s.lines).patch;
      if (!r) continue;
      if (s.type === "sidePanel") short = !info.realPictures && bullets.length <= PANEL_POINTS && bullets.every((b) => count(b) <= PANEL_WORDS);
      add(s.label, s.type, r);
    }
  }
  if (cue.items && !out.some((o) => o.key === "sidePanel")) list();
  // Its words beside the speaker, however the slide's laid out.
  if (!out.some((o) => o.key === "sidePanel")) {
    const heading = slideTitle(info);
    const lines = info.boxes.flatMap((b) => b.paras.map((q) => cleanLine(q.text.trim()))).filter((t) => t && t !== heading);
    if (lines.length && lines.length <= 10) add(`Side panel: heading and ${lines.length} line${lines.length === 1 ? "" : "s"}`, "sidePanel", { heading, bullets: lines });
  }
  // First what the slide is: a chart or table; a few short points as a side panel; anything else the slide itself.
  const first = out.find((o) => o.kind === "chart" || o.key === "table") ?? (short ? out.find((o) => o.key === "sidePanel") : undefined);
  return first ? [first, ...full, ...out.filter((o) => o !== first)] : [...full, ...out];
};

/** Steps that bring a slide's lists in a line at a time, top to bottom, for a slide without animation of its own. */
export const linesInTurn = (pieces: Piece[]): Step[] => {
  let at = 0.5;
  return pieces
    .filter((q) => canGoByLine(q, "fade-in"))
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((q) => {
      const step: Step = { id: newId(), piece: q.id, move: "fade-in", at, byLine: true };
      at += wordLines(q).length * LINE_GAP;
      return step;
    });
};

/** Where a cue's graphic goes: `at` and `until` (when the next comes) and the words, in seconds from the timeline's start. */
export type When = { timeline: string; fps: number; at: number; until: number | null; words: SaidWord[] };
const OWN_LINES = new Set<GraphicType>(["sidePanel", "popupBox", "table", "chart", "stats", "timeline", "rebuilt"]);
export const LEAD = 0.5; // comes in this long before its time, for its way in
const r2 = (v: number) => Math.round(v * 100) / 100;

/** The graphic put in its place, its lines timed to where they're said before the next one comes. */
export const timedAt = (type: GraphicType, props: Props, when: When): Props => {
  const start = Math.max(0, when.at - LEAD);
  const room = when.until === null ? null : when.until - LEAD - start;
  const placed = { ...props, resolveAt: { timeline: when.timeline, frame: Math.round(start * when.fps), timed: Date.now() } };
  // Words read out stay for as long as they take to say, and a moment after.
  const words = when.words
    .filter((w) => w.at >= start && w.at < start + (room ?? 120))
    .map((w) => ({ ...w, at: r2(w.at - start), end: r2((w.end ?? w.at + 0.3) - start) }));
  const until = readUntil(linesOf(type, props), words);
  if (type === "quote" || type === "framed") {
    // Each comes in where it's said. The first is there from the start, unless it's said a while after.
    const more: Props[] = props.more ?? [];
    const first = String((type === "quote" ? props.quote : props.text) ?? "");
    const found = matchSaid([first, ...more.map((m) => String((type === "quote" ? m.quote : m.text) ?? ""))].map((t) => t.replace(/[*]/g, "")), words);
    const at = (t: number) => r2(Math.max(0, t - 0.3));
    // Word by word: each as it's said.
    const spoken = type === "framed" && props.style === "words" && !more.length ? findReading(first, words) : null;
    const typed = parseKinetic(first).flat().map((w) => w.text + (w.tail ?? ""));
    const heard = spoken && words.slice(spoken[0], spoken[1] + 1);
    const wordAt = heard && fillTimes(matchWords(typed, heard), heard);
    const timed: Props = {
      ...placed,
      ...(wordAt
        ? { itemTimes: { ...props.itemTimes, ...Object.fromEntries(wordAt.map((t, k) => [wordKey(0, k), { at: r2(Math.max(0, t - 0.1)) }])) } }
        : found[0] && found[0].at > LEAD + 1 ? { itemTimes: { ...props.itemTimes, start: { at: at(found[0].at), follows: true } } } : {}),
      ...(more.length ? { more: more.map((m, i) => (found[i + 1] ? { ...m, at: at(found[i + 1]!.at) } : m)) } : {}),
    };
    if (until !== null) {
      const { durationInSeconds } = readFully(type, timed, {}, until, Math.max(...found.map((m) => m?.at ?? 0)));
      return { ...timed, durationInSeconds: room !== null && room >= 3 ? r2(Math.min(durationInSeconds, room)) : durationInSeconds };
    }
    const need = Math.ceil(count(`${props.quote ?? ""} ${props.text ?? ""} ${more.map((m) => m.quote ?? m.text ?? "").join(" ")}`) / 2.5 + 2);
    const seconds = Math.max(need, props.durationInSeconds ?? 8);
    return { ...timed, durationInSeconds: room !== null && room >= 3 ? r2(Math.min(seconds, room)) : seconds };
  }
  // Slides and pictures share the time there is, if it's less than they'd take.
  if (type === "fullSlide" || type === "carousel") {
    const n = Math.max(1, (props.slides ?? props.images ?? []).length);
    // One whose words are read out stays until they have been.
    if (type === "fullSlide" && n === 1 && until !== null) return { ...placed, slideSeconds: r2(Math.min(Math.max(props.slideSeconds ?? 8, until + SAID_HOLD + SAID_OUT), room ?? Infinity)) };
    if (room === null) return placed;
    if (type === "fullSlide") return { ...placed, slideSeconds: r2(Math.max(2, Math.min(props.slideSeconds ?? 8, room / n))) };
    const turn = props.turn ?? 0.8;
    return { ...placed, hold: r2(Math.max(1, Math.min(props.hold ?? 3, room / n - turn))) };
  }
  if (type === "pictures") return room !== null && room >= 3 ? { ...placed, durationInSeconds: r2(Math.min(props.durationInSeconds ?? 8, room)) } : placed;
  // The rest of the types work out their times from the graphic on screen, which this isn't yet.
  const target = OWN_LINES.has(type) ? markerTargets(type, props) : null;
  // On screen until what it says has been read, if it is.
  const kept = (p: Props): Props => {
    const long = readFully(type, p, {}, until).durationInSeconds;
    return long === undefined ? p : { ...p, durationInSeconds: r2(Math.max(p.durationInSeconds ?? 8, Math.min(long, room ?? Infinity))) };
  };
  if (!target) return kept(placed);
  const said = saidTimes(type, props, target, words);
  if (!said.times.some((t) => t.phrase)) return kept(placed);
  const lists = target.groups.map((_, g) => said.times.filter((t) => t.list === g).map((t) => ({ at: r2(t.at + said.shift), frame: 0, colour: "Said", name: "" })));
  let next: Props = { ...placed, ...markedProps(target.plan(lists, null).patch) };
  // It's gone when the next comes, if that leaves its last line a moment on screen.
  const last = Math.max(...lists.flat().map((m) => m.at));
  const long = durationInFrames(next as never) / (next.fps ?? 30);
  if (room !== null && !target.noOut && long > room && last < room - 2) next = { ...placed, ...markedProps(target.plan(lists, { at: r2(room), frame: 0, colour: "Said", name: "" }).patch) };
  return kept(next);
};
