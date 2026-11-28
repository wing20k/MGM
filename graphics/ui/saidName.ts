// A lower third where the person starts speaking (24 Nov 2026): the first words after the playhead, and the name
// they give, if they give one ("My name is…", "I'm…"), as a suggestion to check.
import type { SaidWord } from "./transcriptMatch";

/** The first word said at or after where it was read from (the playhead), or -1. */
export const firstSpoken = (words: SaidWord[]) => words.findIndex((w) => w.at >= -0.02);

// Words that follow "I'm" or "I am" but aren't a name ("I'm a lecturer", "I'm going to…"), nor the second word of one.
const NOT_NAME = new Set(
  (
    "a an the and but or so um uh er just really very going here from at in on of to with for this that it is was " +
    "currently now also not still sure afraid told back new quite kind gonna so glad happy delighted pleased excited thrilled interested working studying doing " +
    "based head part one my your our their his her lecturer professor doctor student reader researcher director " +
    "i i'm you we they he she me us"
  ).split(" "),
);
const bare = (w: string) => w.toLowerCase().replace(/[‘’]/g, "'").replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "");
const ends = (w: string) => /[.,!?;:]["”’)]*$/.test(w);
/** "jane" → "Jane", "o'brien" → "O'Brien", "smith-jones" → "Smith-Jones"; "McDonald" is left as it is. */
export const capitalise = (w: string) => (/[A-Z]/.test(w) ? w : w.replace(/(^|[-'])([a-z])/g, (_, a, b) => a + b.toUpperCase()));

/**
 * The name someone gives in the words from `from` on (the first `within`), as a suggestion: one or two words after
 * "my name is", "my name's", "I'm" or "I am", each capitalised, without punctuation. Resolve often writes a name in
 * lower case even when its sentences have capitals, so a lower-case word counts, unless it's a word that follows "I'm"
 * without being a name ("I'm a lecturer", "I'm sure") or looks like a verb or adverb ("I'm talking", "I'm delighted",
 * "I'm really"). → the name and the index of its first word, or null.
 */
export const nameSaid = (words: SaidWord[], from = 0, within = 40): { name: string; at: number } | null => {
  const list = words.slice(Math.max(0, from), Math.max(0, from) + within);
  const nameish = (w?: SaidWord) => {
    if (!w) return false;
    const b = bare(w.text);
    const capital = /^[A-Z]/.test(w.text.replace(/^[^A-Za-z]+/, ""));
    return !!b && /^[a-z]/.test(b) && !NOT_NAME.has(b) && (capital || !/(ing|ed|ly)$/.test(b));
  };
  for (let i = 0; i < list.length; i++) {
    const [a, b, c] = [bare(list[i].text), bare(list[i + 1]?.text ?? ""), bare(list[i + 2]?.text ?? "")];
    let at = -1;
    if (a === "my" && b === "name's") at = i + 2;
    else if (a === "my" && b === "name" && c === "is") at = i + 3;
    else if (a === "i'm" || a === "im") at = i + 1;
    else if (a === "i" && b === "am") at = i + 2;
    if (at < 0 || ends(list[at - 1].text) || !nameish(list[at])) continue;
    const parts = [list[at]];
    if (!ends(list[at].text) && nameish(list[at + 1])) parts.push(list[at + 1]);
    const name = parts.map((w) => capitalise(w.text.replace(/^[^A-Za-z]+|[^A-Za-z'’-]+$/g, ""))).join(" ");
    return { name, at: from + at };
  }
  return null;
};
