// A chatbot's graphic keeps up with the cut (23 Dec 2026): the moments its code lets be changed ("Second term appears")
// each go with the word that was said then, and move to where that word is now. One whose word has gone from the timeline
// is left as it was, and named, for the editor to look at.
import type { CodeSetting, Heard } from "../src/mgm/custom";
import type { Props } from "./api";
import type { When } from "./scriptGraphics";
import { alignWords, spokenOf } from "./scriptAlign";
import type { SaidWord } from "./transcriptMatch";

const LENGTH = /\b(?:length|duration|long|lasts?|takes?|hold|speed|gap|delay|every|interval|between)\b/i;
const HAPPENS = /\b(?:appears?|starts?|begins?|comes?|enters?|leaves?|goes|fades?|arrives?|moves?|meets?|merges?|overlaps?|highlights?|reveals?|shows?|lands?|grows?|draws?)\b/i;
/** The settings that are moments, not lengths of time. */
export const momentsIn = (list: CodeSetting[]): NonNullable<Heard["moments"]> =>
  list
    .filter((s) => s.kind === "seconds" && Number.isFinite(Number(s.value)) && !LENGTH.test(s.label) && (/At$/.test(s.key) || HAPPENS.test(s.label)))
    .map((s) => ({ key: s.key, label: s.label, at: Number(s.value) }));

/** The words as they were said, each with its time. Only the pieces' times are known in one made before words were kept: the words between share the time. */
const wordsThen = (h: Heard): SaidWord[] => {
  if (h.words) return h.words.map(([at, text]) => ({ at, end: at + 0.3, text }));
  return h.pieces.flatMap((p, i) => {
    const list = p.words.split(" ");
    const long = Math.min((h.pieces[i + 1]?.at ?? p.at + list.length * 0.4) - p.at, list.length * 0.6);
    return list.map((text, k) => ({ at: p.at + (long * k) / list.length, end: p.at + (long * (k + 1)) / list.length, text }));
  });
};

const AHEAD = 0.7; // a moment comes in up to this long before its word
const NEAR = 1.5; // the furthest a word can be from a moment and still be what it goes with
const r2 = (v: number) => Math.round(v * 100) / 100;

export type Retimed = { props: Props; moved: string[]; left: string[] };
/** The graphic with its moments where their words are now, starting at `frame`. None if it has no moments, or they're all where they were. */
export const retimed = (props: Props, when: When, frame: number): Retimed | null => {
  const h = props.heard as Heard | undefined;
  const at = props.resolveAt;
  if (!h?.moments?.length || !at || !String(props.code ?? "").trim()) return null;
  // Seconds from the start of the timeline, then and now.
  const was = at.frame / when.fps;
  const heardAt = (h.frame ?? at.frame) / when.fps;
  const start = frame / when.fps;
  const then = spokenOf(wordsThen(h).map((w) => ({ ...w, at: w.at + heardAt, end: w.end! + heardAt })));
  const last = Math.max(when.passage?.end ?? 0, start + Number(props.durationInSeconds));
  const now = spokenOf(when.words.filter((w) => w.at > start - 3 && w.at < last + 5));
  const map = alignWords(then.words, now.words);
  // Without the words' own times, only each piece's first word can be gone by.
  const known = h.words ? null : new Set(h.pieces.map((p) => p.at + heardAt));
  const near = known ? 2 * NEAR : NEAR;
  if (known) then.at.forEach((t, i) => !known.has(t) && (map[i] = -1));
  if (!map.some((j) => j >= 0)) return null;
  /** Where a time is now: as far from its word as it was. */
  const follow = (t: number): number | null => {
    let k = then.at.findIndex((x) => x >= t - 0.05);
    if (k < 0 || then.at[k] > t + AHEAD) k = (k < 0 ? then.at.length : k) - 1;
    k = Math.max(0, k);
    // Its own word may have been misheard: the nearest one that's in both.
    for (let d = 0; d < then.at.length; d++)
      for (const i of [k + d, k - d]) if (map[i] >= 0 && Math.abs(then.at[i] - t) <= near) return now.at[map[i]] + (t - then.at[i]);
    return null;
  };
  const changes: Record<string, unknown> = { ...props.codeSettings };
  const moved: string[] = [];
  const left: string[] = [];
  for (const m of h.moments) {
    const v = Number(changes[m.key] ?? m.at);
    const t = follow(was + v);
    if (t === null) left.push(m.label);
    else if (Math.abs(t - start - v) >= 0.1) {
      changes[m.key] = r2(Math.max(0, t - start));
      moved.push(m.label);
    }
  }
  // As long after its last words as it was.
  const lastSaid = map.reduce((l, j, i) => (j >= 0 ? i : l), -1);
  const long = Number(props.durationInSeconds);
  const end = now.at[map[lastSaid]] + (was + long - then.at[lastSaid]) - start;
  const seconds = Math.abs(end - long) >= 0.1 ? Math.max(3, Math.round(end * 10) / 10) : long;
  if (!moved.length && seconds === long) return null;
  return { props: { ...props, codeSettings: changes, durationInSeconds: seconds }, moved, left };
};
