// Suggest with a chatbot (18 Dec 2026): the episode's transcript and what to pick from it, for whatever chatbot the
// university uses (copied, or saved as a file to attach), and its answer read back: quotes found word for word in the
// transcript (anything not found is listed to paste back), chapters and guest cards snapped to where they're said.
// Nothing goes from the app to a chatbot: as Animate with a chatbot and Custom, it's all copy and paste.
import type { CueWord } from "../src/mgm/srt.mjs";
import type { PodcastItem, PodcastProject } from "../src/mgm/podcastPlan.mjs";
import { jsonIn } from "./chatbot";
import { quoteText, type Sentence, timeLabel } from "./podcastTranscript";
import { cleanSaid, wordsOf } from "./transcriptMatch";

/** How many quotes to ask for: about one every two and a half minutes, 4 to 15. */
export const quotesWanted = (seconds: number) => Math.max(4, Math.min(15, Math.round(seconds / 150)));

/** The transcript as the chatbot reads it: a line a sentence, each with when it starts, without "um"s or "[MUSIC]". */
export const transcriptLines = (words: CueWord[], sentences: Sentence[]) => {
  let speaker: string | undefined;
  const lines: string[] = [];
  for (const s of sentences) {
    const said = cleanSaid(words.slice(s.from, s.to + 1).filter((w) => !/^\[.*\]$/.test(w.text.trim())));
    const text = said.map((w) => w.text).join(" ").trim();
    if (!text) continue;
    const who = words[s.from].speaker;
    const label = who && who !== speaker ? `${who}: ` : "";
    speaker = who ?? speaker;
    lines.push(`[${timeLabel(s.at)}] ${label}${text}`);
  }
  return lines.join("\n");
};

const chosen = (items: PodcastItem[]) => {
  const out = items
    .slice()
    .sort((a, b) => a.at - b.at)
    .map((i) =>
      i.kind === "quote" ? `- Quote at ${timeLabel(i.at)}: "${i.text}"` : i.kind === "chapter" ? `- Chapter at ${timeLabel(i.at)}: ${i.title}` : `- Guest card at ${timeLabel(i.at)}: ${i.name}${i.role ? `, ${i.role}` : ""}`,
    );
  return out.length ? `\nAlready chosen (don't suggest these again):\n${out.join("\n")}\n` : "";
};

/** The prompt: what the video is, what to pick and how, the answer's shape, then the transcript. */
export const buildPodcastPrompt = (p: PodcastProject, words: CueWord[], sentences: Sentence[], names: string[]) => {
  const duration = p.audio?.duration ?? (words.length ? words[words.length - 1].end : 0);
  const n = quotesWanted(duration);
  return `This is the transcript of a podcast episode${p.name ? `, "${p.name}"` : ""}, ${timeLabel(duration)} long. It's being made into a video for YouTube: the audio plays over a branded background, and cards come up as things are said. Most people will watch it on a screen with the sound off, so the cards need to make sense on their own.

Please suggest:

1. QUOTES: about ${n} pull quotes, spread across the whole episode.
   - Each must be said WORD FOR WORD in the transcript: copy the words exactly. You may leave out "um", "uh" or a repeated word, and start or stop part way through a sentence, but don't reword, join separate bits or add words.
   - 8 to 30 words each. Pick lines that are striking, useful or quotable to someone who can't hear the episode: advice, a surprising fact, a strong opinion, a story's punchline. Not greetings, introductions or "thanks for listening".
   - Say who says it, if you can tell.
2. CHAPTERS: where each main topic starts, 3 to 8 of them, at least 2 minutes apart. A short title for each (2 to 6 words), as it would read in a YouTube chapter list. Don't add one for the very start: the video opens with its own title.
3. GUESTS: anyone introduced who isn't a host, with their role if it's said, and when they're introduced. Leave this empty if there are none.${names.length ? `\n   Names said in the episode: ${names.join(", ")}.` : ""}
4. SUMMARY: one or two sentences on what the episode is about, for the YouTube description.

Only one card shows at a time, for 6 to 16 seconds, so leave at least 20 seconds between any two quotes, chapters or guests (the ones already chosen too). A quote can come soon after a chapter starts, just not at the same moment.
${chosen(p.items)}
Times are as in the transcript, minutes:seconds (or hours:minutes:seconds), each from the line where it starts.

Answer with JSON in one code block, exactly in this shape:

\`\`\`json
{
  "summary": "…",
  "guests": [{ "at": "1:10", "name": "…", "role": "…" }],
  "chapters": [{ "at": "4:05", "title": "…" }],
  "quotes": [{ "at": "12:34", "text": "…", "who": "…" }]
}
\`\`\`

The transcript:

${transcriptLines(words, sentences)}
`;
};

/** A time from the answer: "12:34", "1:02:03", "12:34.5", "[12:34]" or a number of seconds. */
export const readTime = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  if (typeof v !== "string") return null;
  const m = v.trim().replace(/^\[|\]$/g, "").match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/);
  if (m) return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  const s = Number(v.trim());
  return v.trim() !== "" && Number.isFinite(s) && s >= 0 ? s : null;
};

const FILLERS = new Set(["um", "uh", "erm", "er", "hmm", "mm", "ah"]);
const same = (a: string, b: string) => a === b || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5));

/**
 * Where a quote is said: the first and last word's index, and the share of its words found in order (a misheard word
 * or two is fine). It must be most of it (0.8) to count; of several places, the one nearest `hint` seconds.
 */
export const findQuote = (text: string, words: CueWord[], hint: number | null = null): { from: number; to: number; share: number } | null => {
  const typed = wordsOf(text).filter((w) => !FILLERS.has(w));
  if (typed.length < 3) return null;
  const spoken = words.map((w) => wordsOf(w.text).join(""));
  let best: { from: number; to: number; share: number } | null = null;
  const most = Math.floor(typed.length * 0.2); // words it can miss
  for (let q = 0; q < spoken.length; q++) {
    // A start: one of its first three words said here.
    const j = typed.slice(0, 3).findIndex((t) => same(t, spoken[q]));
    if (j < 0 || j > most) continue;
    let found = 1;
    let missed = j;
    let s = q + 1;
    let last = q;
    for (let i = j + 1; i < typed.length && missed <= most; i++) {
      let hit = -1;
      for (let k = s; k < Math.min(spoken.length, s + 5); k++) {
        if (same(typed[i], spoken[k])) {
          hit = k;
          break;
        }
        if (spoken[k] && !FILLERS.has(spoken[k]) && spoken[k] !== spoken[k - 1] && k - s >= 2) break; // too far off
      }
      if (hit < 0) missed++;
      else {
        found++;
        last = hit;
        s = hit + 1;
      }
    }
    const share = found / typed.length;
    if (share < 0.8) continue;
    const better =
      !best ||
      share > best.share + 1e-9 ||
      (Math.abs(share - best.share) < 1e-9 && hint !== null && Math.abs(words[q].at - hint) < Math.abs(words[best.from].at - hint));
    if (better) best = { from: q, to: last, share };
  }
  return best;
};

export type Suggestion = {
  item: Omit<PodcastItem, "id">;
  /** Why it starts unticked: there's already a card like it. */
  already?: string;
  /** For a quote: how much of it was found word for word, 0.8–1. */
  share?: number;
};
export type ReadSuggestions = { summary: string; suggestions: Suggestion[]; problems: string[] };

/** Where the sentence nearest `t` starts, if one starts within `within` seconds; else `t`. */
const snap = (t: number, sentences: Sentence[], within = 15) => {
  let best: Sentence | null = null;
  for (const s of sentences) if (!best || Math.abs(s.at - t) < Math.abs(best.at - t)) best = s;
  return best && Math.abs(best.at - t) <= within ? best.at : t;
};

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []) as Record<string, unknown>[];

/** The chatbot's answer → cards to tick, checked against the transcript, and what to paste back to it. */
export const readSuggestions = (answer: string, p: PodcastProject, words: CueWord[], sentences: Sentence[]): ReadSuggestions => {
  const out: ReadSuggestions = { summary: "", suggestions: [], problems: [] };
  let v: Record<string, unknown>;
  try {
    const json = jsonIn(answer);
    if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("the answer isn't a { } object");
    v = json as Record<string, unknown>;
  } catch (e) {
    out.problems.push(`Your answer couldn't be read: ${(e as Error).message}. Answer with JSON in one code block.`);
    return out;
  }
  const end = p.audio?.duration ?? (words.length ? words[words.length - 1].end : 0);
  out.summary = text(v.summary);
  const near = (kind: PodcastItem["kind"], at: number, within: number) => p.items.find((i) => i.kind === kind && Math.abs(i.at - at) < within);
  const when = (raw: unknown, label: string) => {
    const at = readTime(raw);
    if (at === null) out.problems.push(`${label}: "${String(raw ?? "")}" isn't a time. Use minutes:seconds, as in the transcript.`);
    else if (at > end + 1) out.problems.push(`${label}: ${timeLabel(at)} is after the end of the episode (${timeLabel(end)}).`);
    else return at;
    return null;
  };

  for (const g of list(v.guests)) {
    const name = text(g.name);
    if (!name) continue;
    const hint = when(g.at, `The guest ${name}`);
    if (hint === null) continue;
    // Where the name is said near there, else the sentence there.
    const first = wordsOf(name)[0];
    const said = words.find((w) => Math.abs(w.at - hint) <= 60 && wordsOf(w.text)[0] === first);
    const at = said ? said.at : snap(hint, sentences);
    const there = p.items.find((i) => i.kind === "guest" && String(i.name ?? "").toLowerCase() === name.toLowerCase());
    out.suggestions.push({ item: { kind: "guest", at, name, role: text(g.role) }, already: there ? `There's a card for ${name} at ${timeLabel(there.at)}.` : undefined });
  }

  for (const c of list(v.chapters)) {
    const title = text(c.title);
    if (!title) {
      out.problems.push(`A chapter at ${String(c.at ?? "")} has no title.`);
      continue;
    }
    const hint = when(c.at, `The chapter "${title}"`);
    if (hint === null) continue;
    const at = snap(hint, sentences);
    const there = near("chapter", at, 30);
    out.suggestions.push({ item: { kind: "chapter", at, title, eyebrow: "" }, already: there ? `There's a chapter at ${timeLabel(there.at)}: ${there.title}.` : undefined });
  }

  for (const q of list(v.quotes)) {
    const said = text(q.text).replace(/^["“'‘]+|["”'’]+$/g, "");
    if (!said) continue;
    const hint = readTime(q.at);
    const found = findQuote(said, words, hint);
    if (!found) {
      out.problems.push(`This quote isn't in the transcript word for word: "${said}". Copy the words exactly as they're said, or choose another.`);
      continue;
    }
    const at = words[found.from].at;
    const there = near("quote", at, 8);
    out.suggestions.push({
      item: { kind: "quote", at, text: quoteText(words, found.from, found.to), attribution: text(q.who) || words[found.from].speaker || "" },
      share: found.share,
      already: there ? `There's a quote at ${timeLabel(there.at)}.` : undefined,
    });
  }
  out.suggestions.sort((a, b) => a.item.at - b.item.at);
  return out;
};

/** What to paste back to the chatbot when some of its answer couldn't be used. */
export const problemsForPodcastChatbot = (problems: string[]) =>
  `Some of your answer couldn't be used. Please fix these and send the whole answer again, as JSON in one code block:\n\n${problems.map((x) => `- ${x}`).join("\n")}`;

/**
 * The ticked suggestions added to the cards. Chapters labelled "Chapter n" (or with no label) are numbered again in
 * time order, so new ones fit among the old.
 */
export const addSuggestions = (items: PodcastItem[], picked: Omit<PodcastItem, "id">[], newId: () => string): PodcastItem[] => {
  const all = [...items, ...picked.map((s) => ({ ...s, id: newId() }) as PodcastItem)];
  const chapters = all.filter((i) => i.kind === "chapter").sort((a, b) => a.at - b.at);
  const numbered = new Map(chapters.map((c, k) => [c.id, k + 1]));
  return all.map((i) => (i.kind === "chapter" && (!i.eyebrow || /^Chapter \d+$/.test(i.eyebrow)) ? { ...i, eyebrow: `Chapter ${numbered.get(i.id)}` } : i));
};
