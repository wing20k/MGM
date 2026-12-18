// Podcast transcripts (18 Dec 2026): an episode's SRT read into cues and timed words, and written back out as the
// captions file that goes beside the video. Plain JavaScript, so the server and the page share it.
//
// SRTs from editing apps come in many shapes: a BOM, Windows line ends, "," or "." before the milliseconds,
// missing numbers, <b>/<i>/<font> tags, sound notes ("[MUSIC]", "(laughs)") and sometimes a speaker's name at
// the start of a cue ("Jane: …", "SPEAKER 1: …", "[Jane] …", "<v Jane>…", ">> …"). Cues are often only a few
// words long, so a cue's time is shared out over its words by their length (close enough to put a quote on).

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/;
const ARROW = new RegExp(`${TIME.source}\\s*-->\\s*${TIME.source}`);

/** "00:01:02,345" (or "01:02.345") in seconds. */
const seconds = (h, m, s, ms) => (Number(h || 0) * 60 + Number(m)) * 60 + Number(s) + Number(ms.padEnd(3, "0")) / 1000;

/** Text without markup: tags (<b>, <i>, <font …>, {\an8}) and HTML entities. */
const unmark = (s) =>
  s
    .replace(/<\/?(?:b|i|u|s|font|c)(?:[.\s][^>]*)?>/gi, "")
    .replace(/\{\\[^}]*\}/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"');

/** A cue that is only a sound note: "[MUSIC]", "(laughs)", "♪ ♪". */
export const isSoundNote = (text) => /^(?:\s*(?:\[[^\]]*\]|\([^)]*\)|[♪♫]+)\s*)+$/.test(text);

// A label at the start of a cue: WebVTT's <v Name>, ">> Name:", "[Name]" before words, or "Name:" (a name of one to
// three capitalised words, or SPEAKER 1). "Name:" counts only if it starts three or more cues, so "Note: …" doesn't.
const VOICE = /^<v(?:\.[^\s>]*)?\s+([^>]+)>\s*/i;
const BRACKET = /^\[([^\]]{1,40})\]\s+(?=\S)/;
const COLON = /^(?:>>\s*)?((?:SPEAKER|Speaker)\s*\d+|[A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*){0,2}):\s+(?=\S)/;
const CHEVRON = /^>>\s*/;

/**
 * The cues in an SRT, in time order: `{ i, start, end, text, speaker?, sound? }` with times in seconds, `text`
 * without markup or a speaker label (lines joined by spaces), `speaker` when it has one, and `sound` for a cue
 * that is only a sound note. Blocks without a time line are skipped.
 */
export const parseSrt = (input) => {
  const text = String(input ?? "").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const raw = [];
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const at = lines.findIndex((l) => ARROW.test(l));
    if (at < 0) continue;
    const m = lines[at].match(ARROW);
    const start = seconds(m[1], m[2], m[3], m[4]);
    const end = seconds(m[5], m[6], m[7], m[8]);
    const body = lines.slice(at + 1).join(" ");
    const voice = body.match(VOICE);
    const words = unmark(voice ? body.slice(voice[0].length) : body).replace(/\s+/g, " ").trim();
    raw.push({ start, end: Math.max(start, end), text: words, voice: voice ? voice[1].trim() : null });
  }
  raw.sort((a, b) => a.start - b.start);

  const colonCount = new Map();
  for (const c of raw) {
    const m = c.text.match(COLON);
    if (m) colonCount.set(m[1], (colonCount.get(m[1]) ?? 0) + 1);
  }
  return raw.map((c, i) => {
    let { text } = c;
    let speaker = c.voice;
    if (!speaker) {
      const colon = text.match(COLON);
      const bracket = text.match(BRACKET);
      if (colon && ((colonCount.get(colon[1]) ?? 0) >= 3 || /^speaker\s*\d+$/i.test(colon[1]))) {
        speaker = colon[1];
        text = text.slice(colon[0].length);
      } else if (bracket && !/^[A-Z\s]+$/.test(bracket[1])) {
        // "[Jane] Hello" is a speaker; "[MUSIC] Hello" is a sound note before words.
        speaker = bracket[1].trim();
        text = text.slice(bracket[0].length);
      }
    }
    text = text.replace(CHEVRON, "").trim();
    const cue = { i, start: c.start, end: c.end, text };
    if (speaker) cue.speaker = speaker;
    if (isSoundNote(text) || !text) cue.sound = true;
    return cue;
  });
};

/** A cue's words without sound notes inside it ("[laughs] yes" → "yes"). */
const spokenWords = (text) =>
  text
    .replace(/\[[^\]]*\]|\([^)]*\)|[♪♫]+/g, " ")
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w));

/**
 * Every word said, in order, as `{ at, end, text, cue }`: each cue's time shared out over its words by their
 * length (and one character's worth for the space after each). Sound-note cues have no words. The shape is
 * transcriptMatch's SaidWord, so its matching and sentence tools work on SRTs too.
 */
export const cuesToWords = (cues) => {
  const out = [];
  for (const c of cues) {
    if (c.sound) continue;
    const words = spokenWords(c.text);
    if (!words.length) continue;
    const weights = words.map((w) => w.length + 1);
    const total = weights.reduce((a, b) => a + b, 0);
    const span = Math.max(0, c.end - c.start);
    let t = c.start;
    words.forEach((w, k) => {
      const d = (span * weights[k]) / total;
      const word = { at: round(t), end: round(t + d), text: w, cue: c.i };
      if (c.speaker) word.speaker = c.speaker;
      out.push(word);
      t += d;
    });
  }
  return out;
};

const round = (n) => Math.round(n * 1000) / 1000;

/** Seconds as an SRT time, "00:01:02,345". */
export const srtTime = (s) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};

/**
 * The captions file: the cues, `offset` seconds later (the audio's start in the video), without markup, numbered
 * from 1, with the speaker's name kept in front as "Name: " when there is one. Cues that would end before the
 * video starts are left out; one that starts before it starts at 0.
 */
export const writeSrt = (cues, offset = 0) =>
  cues
    .map((c) => ({ ...c, start: c.start + offset, end: c.end + offset }))
    .filter((c) => c.end > 0 && c.text)
    .map((c, k) => `${k + 1}\n${srtTime(Math.max(0, c.start))} --> ${srtTime(c.end)}\n${c.speaker ? `${c.speaker}: ` : ""}${c.text}\n`)
    .join("\n");

/** The speakers named in the cues, in the order they first speak, each with when that is. */
export const speakersOf = (cues) => {
  const seen = new Map();
  for (const c of cues) if (c.speaker && !c.sound && !seen.has(c.speaker)) seen.set(c.speaker, c.start);
  return [...seen].map(([name, at]) => ({ name, at }));
};
