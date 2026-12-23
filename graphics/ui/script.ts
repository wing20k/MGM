// Reading a lecture script (22 Dec 2026): the videos in it, and in each the cues for what goes on screen, with where
// each falls among the words that are said. Writers mark cues their own way, so what isn't understood is kept as a note
// for the editor, never dropped.
import type { GraphicType } from "../src/mgm/registry";
import { wordsOf } from "./transcriptMatch";

export type ScriptLine = { text: string; bullet?: boolean };
/**
 * slide: a slide of the deck, by number. words: words to show (with `source`, a quotation). list: the list after it,
 * line by line. picture: a named picture. off: something goes. request: a graphic described for someone to make (`ask`).
 * clip: a sound or video to play. note: an instruction, or anything else in brackets. made: what it is was worked out
 * when it was added to the list (`make`), not by reading a script.
 */
export type CueKind = "slide" | "words" | "list" | "picture" | "off" | "request" | "clip" | "note" | "made";
export type Cue = {
  id: string;
  kind: CueKind;
  raw: string; // as it's written
  slide?: number;
  file?: string; // the picture or clip it is, in a set with no script
  words?: string;
  source?: string;
  items?: string[];
  beside?: number; // a slide whose picture the script wants its words next to
  spent?: boolean; // it only said how the one after it goes, so there's nothing to make for it
  ask?: string; // what a request describes, as it's written
  terms?: Term[]; // the names it gives to show, and what each is, if it says
  readOut?: boolean; // the clip plays instead of words that are in the script after it, which may have been read out
  about?: Passage; // the paragraph a request goes with: the one before it or after it, whichever it's about
  pos: number; // how many of the video's spoken words come before it
  from: number; // and before the paragraph it's in or follows, for a cue written after its words
  line: number; // the script's line it's on
  inline: boolean; // in among the words, rather than on a line of its own
  added?: true; // not the script's: put on the list by the editor, so it goes where they put it
  make?: { type: GraphicType; label: string; patch: Record<string, any> }[]; // what it could be, the likeliest first
  as?: GraphicType; // of what its words could be, the one asked for
  why?: string; // what it's for
  check?: string; // what to look at before using it
  lasts?: number; // how many seconds of what's said a request goes with
};
export type Term = { name: string; is?: string };
export type Passage = { side: "before" | "after"; text: string; from: number; to: number }; // `from`, `to`: which of the video's spoken words
export type ScriptVideo = { id: string; name: string; line: number; spoken: string[]; cues: Cue[] };

const DASH = "[-–—]";
// Brackets, with pairs inside them ("[Display: “[…] comforts…”]").
const BRACKETS = /\[(?:[^[\]]|\[[^\]]*\])*\]/g;
const SLIDE_LINE = /^slides?\s*(\d{1,3})\s*(?:[:.–—-]\s*(.*))?$/i;
const VIDEO_LINE = new RegExp(`^(?:lecture|video|part|episode|section)\\s+\\d+(?:\\.\\d+)?(?:\\s+part\\s+\\d+)?\\s*(?::|${DASH}|\\s|$)`, "i");
const END_LINE = /^\[?\s*end of\b.{0,40}\b(?:part|lecture|video|section)\b.{0,20}\]?$/i;
const VERB = /\b(slides?|show|display|put|replace|take|remove|image|picture|photo|screen|graphic|caption|cut|play|clip|video|audio|insert|add|camera|b-?roll|title|text|quote|animat\w*|highlight|reveal|chart|map|diagram|table|footage)\b/i;

/** Inside a quotation, "[…]", "[Name’s]" or "[sic]" is the quotation's own. A cue has a word that asks for something, or is long. */
const isCue = (inner: string) => VERB.test(inner) || wordsOf(inner).length >= 5;
const unquote = (s: string) => s.trim().replace(/^["“”']+|["“”']+$/g, "").trim();

/** “Words” – source, as a quotation and where it's from. */
export const quoteAndSource = (s: string): { words: string; source?: string } => {
  // "Someone's quotation: “…": what's before it isn't part of it.
  const t = s.trim().replace(/^[^“"”]{0,60}:\s*(?=[“"])/, "");
  const tidy = (x?: string) => x?.trim().replace(/[.\s]+$/, "");
  // The first closing mark with a dash or nothing after it: the source can have quotation marks too.
  const m = t.match(new RegExp(`^[“"]([\\s\\S]+?)[”"]\\s*[,.]?\\s*(?:(?:on (?:the )?screen)?\\.?$|${DASH}\\s*(\\S[\\s\\S]*)$)`, "i"));
  if (m) return { words: m[1].trim(), ...(tidy(m[2]) ? { source: tidy(m[2]) } : {}) };
  const d = t.match(new RegExp(`^([\\s\\S]{12,}?)\\s${DASH}\\s([A-Z][\\s\\S]*(?:\\d{4}|p\\.|Press)[\\s\\S]*)$`));
  return d ? { words: unquote(d[1]), source: tidy(d[2]) } : { words: unquote(t) };
};

/** The names a request gives in capitals, with what follows a dash or colon as what each is: "WARM FRONT - air that rises; and…". */
export const termsOf = (ask: string): Term[] => {
  const found = new Map<string, Term>();
  const NAME = /(?<![\p{L}\d])(\p{Lu}[\p{Lu}’'-]{2,}(?:\s+\p{Lu}[\p{Lu}’'-]+)*)(?![\p{L}\d])(?:\s*[:–—-]\s*([^;.?!]{8,}?)(?=\s*(?:[;.?!]|$)))?/gu;
  for (const m of ask.matchAll(NAME)) {
    const key = m[1].toLowerCase();
    if (!found.get(key)?.is) found.set(key, { name: m[1], ...(m[2] ? { is: m[2].trim() } : {}) });
  }
  return [...found.values()];
};

// Asking for something to be made, rather than for something there is.
const MAKE = /\b(?:graphics?|animations?|animate[ds]?|illustrat\w+|visuali[sz]\w*|infographics?|diagrams?|flow ?charts?)\b/i;

const PLAY = /\bplay\b.*\b(?:clip|audio|video|song|track|music|recording)\b|\b(?:clip|audio|video|song|track|recording)\b.*\bplays?\b/i;

type Read = Pick<Cue, "kind" | "slide" | "words" | "source"> & { wants?: "next" | "list" };
/** What a cue asks for. `wants`: the words are in the script after it. */
export const readCue = (inner: string): Read => {
  const t = inner.trim();
  const slide = t.match(/\bslides?\s*(\d{1,3})\b/i);
  const list = /\b(list|each|one by one|as i (?:speak|list|talk|go)|these questions|terms?)\b/i.test(t);
  if (/^(?:take|remove|hide)\b|\boff[ -]?screen\b|\bback to (?:camera|speaker|me)\b/i.test(t) && !slide) return { kind: "off" };
  // Playing something, or a request to make something: for the editor. A clip from the web is theirs to get.
  if (PLAY.test(t) && !/https?:\/\//i.test(t)) return { kind: "clip" };
  if (/^cut\s?away\b/i.test(t) || PLAY.test(t) || (/https?:\/\//i.test(t) && !/[“"].{12,}[”"]/.test(t))) return { kind: "note" };
  if (/^(?:could|can|would|maybe|perhaps|please could)\b.*\b(?:we|you)\b/i.test(t) && !slide) return { kind: MAKE.test(t) ? "request" : "note" };
  if (/^(?:please\s+)?(?:(?:show|make|create|add|insert|need|have)\s+)?(?:an?\s+)?(?:\w+\s+)?(?:graphic|animation|motion graphic|infographic)\b/i.test(t) && !slide && !/[“"].{12,}[”"]/.test(t)) return { kind: "request" };
  // Show: "words". Straight after the verb or a colon, so a described picture isn't taken for words to show.
  const shown = t.match(/^(?:please\s+)?(?:display|show|put|on[ -]screen|text|caption|quote)\b([^:“"]{0,60}):?\s*([\s\S]*)$/i);
  if (slide) return { kind: "slide", slide: Number(slide[1]), ...(list && /\blist\b/i.test(t) ? { wants: "list" as const } : {}) };
  if (/\b(?:image|picture|photo|figure|map|screenshot|chart|diagram|portrait|logo)s?\b/i.test(t)) return { kind: "picture" };
  if (/\btext of\b|\bquote (?:on|here)\b|\bquestions? on\b/i.test(t) && !/[“"].{12,}/.test(t)) return { kind: "words", wants: "next" };
  if (shown && shown[2] && (/:/.test(t.slice(0, 80)) || /^["“]/.test(shown[2])) && wordsOf(shown[2]).length > 1) {
    // Two things, one below the other: a line each.
    const parts = shown[2].split(/[”"]?\s*\b(?:and|then)\s+(?:then\s+)?below\b:?\s*(?=[“"])/i);
    return { kind: "words", ...(parts.length > 1 ? { words: parts.map(unquote).join("\n") } : quoteAndSource(shown[2])) };
  }
  if (list && /\b(?:display|show|appear|reveal|screen|list)\b/i.test(t)) return { kind: "list", wants: "list" };
  if (/^(?:display|show|put)\b.*\b(?:quot|below|this|text)/i.test(t)) return { kind: "words", wants: "next" };
  return { kind: "note" };
};

/** “Display the below quotations next to the image on slide 4”: the next words go beside that slide's picture. Later ones can too, chosen from the list. */
export const readBeside = (inner: string): number | null => {
  const slide = inner.match(/\bslides?\s*(\d{1,3})\b/i);
  const quote = /\b(?:below|following|next|these|this)\s+(?:\w+\s+)?quot(?:e|ation)s?\b|\bquot(?:e|ation)s?\s+below\b/i.test(inner);
  if (!slide || !quote || !/\b(?:next to|beside|alongside|along with|together with|with)\b/i.test(inner)) return null;
  return Number(slide[1]);
};

/** Pasted words as lines; a bullet's mark is taken off. */
export const scriptLines = (text: string): ScriptLine[] =>
  text.split(/\r?\n/).map((l) => {
    const m = l.match(/^\s*(?:[•▪●◦‣*]|\d{1,2}[.)]|[-–](?=\s))\s+(.*)$/);
    return m ? { text: m[1].trim(), bullet: true } : { text: l.trim() };
  });

/** The paragraph a request is about: the one that shares more of its words. In among a paragraph's words, that one. */
const passageFor = (cue: Cue, paras: { text: string; from: number; to: number }[]): Passage | null => {
  const before = paras.filter((p) => p.from < cue.pos).at(-1);
  const after = paras.find((p) => p.from >= cue.pos);
  if (cue.inline && before) return { side: "before", ...before };
  const asked = new Set(wordsOf(cue.ask ?? "").filter((w) => w.length > 4));
  const shared = (p?: { text: string }) => (p ? new Set(wordsOf(p.text).filter((w) => asked.has(w))).size : -1);
  if (!before && !after) return null;
  return shared(before) > shared(after) ? { side: "before", ...before! } : { side: "after", ...(after ?? before!) };
};

/** The videos in a script. `splits` and `joins`: line numbers where the editor starts a new one, or doesn't. */
export const readScript = (lines: ScriptLine[], { splits = [], joins = [] }: { splits?: number[]; joins?: number[] } = {}): ScriptVideo[] => {
  const videos: ScriptVideo[] = [];
  const seen = new Map<string, number>();
  let v: ScriptVideo | null = null;
  let para = 0; // where the last paragraph with words began
  let waiting: { cue: Cue; wants: "next" | "list" } | null = null;
  let beside: { slide: number; by: Cue } | null = null;
  const start = (name: string, line: number) => {
    v = { id: `v${line}`, name, line, spoken: [], cues: [] };
    videos.push(v);
    para = 0;
    waiting = null;
    beside = null;
  };
  const add = (inner: string, raw: string, inline: boolean, line: number) => {
    const { wants, ...read } = readCue(inner);
    const key = `${v!.id}:${raw.toLowerCase().replace(/\s+/g, " ").slice(0, 80)}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    const cue: Cue = { id: n > 1 ? `${key}#${n}` : key, raw, ...read, pos: v!.spoken.length, from: para, line, inline };
    if (cue.kind === "request") Object.assign(cue, { ask: inner.trim(), ...(termsOf(inner).length ? { terms: termsOf(inner) } : {}) });
    if (cue.kind === "clip" && /\b(?:rather than|instead of)\b.*\b(?:read|say|speak|recit)\w*/i.test(inner)) cue.readOut = true;
    v!.cues.push(cue);
    if (wants) waiting = { cue, wants };
    const how = readBeside(inner);
    if (how) beside = { slide: how, by: cue };
    else if (cue.slide) beside = null;
    else if (beside && cue.kind === "words") {
      cue.beside = beside.slide;
      Object.assign(beside.by, { kind: "note", spent: true });
      beside = null;
    }
    return cue;
  };
  const paras = new Map<ScriptVideo, { text: string; from: number; to: number }[]>();
  let ended = false; // the line before said a part ends
  lines.forEach((line, i) => {
    const text = line.text.replace(/\s+/g, " ").trim();
    if (!text) return;
    const heading = !line.bullet && VIDEO_LINE.test(text) && wordsOf(text).length <= 18;
    if (!joins.includes(i) && (heading || splits.includes(i) || ended)) {
      // Words before the first heading are a title or notes, unless they had cues or were long.
      if (heading && videos.length === 1 && !v!.cues.length && v!.spoken.length < 60) videos.pop();
      start(heading ? text : `Part ${videos.length + 1}`, i);
    } else if (!v) start("Script", i);
    ended = false;
    if (heading) return;
    if (END_LINE.test(text)) {
      ended = true;
      return;
    }
    const bare = text.match(SLIDE_LINE);
    if (bare && wordsOf(text).length <= 14) {
      add(text, text, false, i);
      return;
    }
    // The words, with the cues taken out where they fall.
    const said = v!.spoken.length;
    const cues = [...text.matchAll(BRACKETS)].filter((m) => isCue(m[0].slice(1, -1)));
    const words = cues.reduce((s, m) => s.replace(m[0], " "), text);
    const spoken = wordsOf(words).length > 0;
    if (spoken) para = said;
    let at = 0;
    for (const m of cues) {
      v!.spoken.push(...wordsOf(text.slice(at, m.index)));
      add(m[0].slice(1, -1), m[0], spoken, i);
      at = m.index! + m[0].length;
    }
    const rest = text.slice(at).trim();
    // What a cue before it asked to have on screen.
    if (waiting && rest && (!cues.length || waiting.cue === v!.cues.at(-1))) {
      const w = waiting;
      if (w.wants === "next" && !w.cue.words) {
        Object.assign(w.cue, quoteAndSource(rest));
        if (!line.bullet) waiting = null;
        else w.cue.items = [rest];
      } else if (line.bullet) (w.cue.items ??= []).push(rest);
      else if (w.cue.items?.length || v!.spoken.length - w.cue.pos > 60) waiting = null;
    }
    v!.spoken.push(...wordsOf(text.slice(at)));
    if (spoken) paras.set(v!, [...(paras.get(v!) ?? []), { text: words.replace(/\s+/g, " ").trim(), from: said, to: v!.spoken.length }]);
  });
  for (const x of videos)
    for (const c of x.cues) {
      const about = c.ask ? passageFor(c, paras.get(x) ?? []) : null;
      if (about) c.about = about;
    }
  const found = videos.filter((x) => x.cues.length || x.spoken.length);
  if (found.length > 1 && found[0].name === "Script") found[0].name = "Part 1";
  return found;
};
