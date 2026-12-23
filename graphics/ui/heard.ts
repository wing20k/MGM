// What's said while a Custom graphic is on screen (23 Dec 2026), for the prompt: the script's paragraph, spelt as it was
// written, and the transcript in short pieces with their times, so the chatbot can time what it draws to the voice.
import type { Heard } from "../src/mgm/custom";
import type { SaidWord } from "./transcriptMatch";

const MOST = 5; // words in a piece: few enough to say when each thing is named
const PAUSE = 0.6;

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]/gu, "");
/** The words that begin one of these terms, however the transcript joins or splits it ("cold-front" or "coldfront"). */
const begins = (words: SaidWord[], terms: string[]): Set<number> => {
  const found = new Set<number>();
  for (const term of terms.map(letters).filter(Boolean))
    words.forEach((_, i) => {
      for (let k = i, run = ""; k < words.length && run.length < term.length; k++) {
        run += letters(words[k].text);
        if (run === term) found.add(i);
      }
    });
  return found;
};

/** The transcript in pieces: a new one at a comma or a stop, after a pause, every few words, or where one of `terms` is said, so each has its own time. */
export const heardFrom = (text: string, words: SaidWord[], terms: string[] = []): Heard => {
  const named = begins(words, terms);
  const pieces: Heard["pieces"] = [];
  let n = 0;
  words.forEach((w, i) => {
    const was = words[i - 1];
    if (!was || named.has(i) || n >= MOST || /[,.;:?!]["”’)]*$/.test(was.text.trim()) || w.at - (was.end ?? was.at + 0.3) > PAUSE) {
      pieces.push({ at: Math.round(Math.max(0, w.at) * 10) / 10, words: w.text.trim() });
      n = 1;
    } else {
      pieces.at(-1)!.words += ` ${w.text.trim()}`;
      n++;
    }
  });
  return { text, pieces, words: words.map((w) => [Math.round(w.at * 100) / 100, w.text.trim()]) };
};

/** Its part of the prompt. */
export const heardPart = (h: Heard | undefined): string[] =>
  !h || h.off || (!h.text && !h.pieces.length)
    ? []
    : [
        "## What's said while it's on screen",
        ...(h.text ? ["It illustrates this part of the lecture's script:", "", `> ${h.text}`, ""] : []),
        ...(h.pieces.length
          ? [
              "And this is what the lecturer says in the recording, with the time each piece starts, in seconds from the start of your animation. It's an automatic transcript, so names and terms may be misheard: take spellings from the description and the script.",
              "",
              ...h.pieces.map((p) => `- ${p.at.toFixed(1)} ${p.words}`),
              "",
              "Time the animation to these words: each thing appears as it's named, or up to half a second before, and changes happen where the lecturer describes them. Between those moments, let it rest. Don't put the lecturer's sentences on screen: they're there for the timing.",
              "Put every one of those moments in the settings list as a `seconds` entry, named for what happens then (\"First term appears\", \"The two overlap\"), and read it from info.settings in draw. End those names in At (firstTermAt), and make how long something takes a `number`, not `seconds`, so the editor can move each one if the voice changes.",
              "",
            ]
          : []),
      ];
