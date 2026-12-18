// Suggest with a chatbot: the prompt, and the chatbot's answer read back against the transcript.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fullProject, type PodcastItem } from "../src/mgm/podcastPlan.mjs";
import { cuesToWords, parseSrt } from "../src/mgm/srt.mjs";
import { addSuggestions, buildPodcastPrompt, findQuote, quotesWanted, readSuggestions, readTime } from "../ui/podcastPrompt";
import { sentencesOf } from "../ui/podcastTranscript";

// A made-up episode: short cues, as caption files have them, with a music note and an "um".
const LINES: [number, string][] = [
  [0.5, "[MUSIC]"],
  [3, "Hello and welcome to the show."],
  [6, "Today my guest is Sam Lee,"],
  [8, "a careers adviser."],
  [12, "Sam, um, what's the one thing"],
  [14, "students get wrong?"],
  [70, "Honestly, your first job doesn't have to be perfect,"],
  [73, "it just has to teach you something."],
  [130, "Let's talk about networking."],
  [134, "Ask for help early and ask often."],
  [200, "Your first job doesn't have to be perfect either way."],
  [260, "Thanks for listening."],
];
const srt = LINES.map(([at, t], i) => {
  const time = (s: number) => `00:${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")},${String(Math.round((s % 1) * 1000)).padStart(3, "0")}`;
  return `${i + 1}\n${time(at)} --> ${time(at + 2.5)}\n${t}\n`;
}).join("\n");
const words = cuesToWords(parseSrt(srt));
const sentences = sentencesOf(words);
const project = fullProject({ name: "Episode one", audio: { path: "/x.wav", name: "x.wav", duration: 265 }, items: [] });
const at = (text: string) => words.find((w) => w.text.startsWith(text))!.at;

describe("suggest with a chatbot: the prompt", () => {
  test("gives the transcript a sentence a line, with times, without music notes or fillers", () => {
    const prompt = buildPodcastPrompt(project, words, sentences, ["Sam Lee"]);
    assert.match(prompt, /\[0:03\] Hello and welcome to the show\./);
    assert.match(prompt, /\[0:12\] Sam, what's the one thing students get wrong\?/);
    assert.doesNotMatch(prompt.split("The transcript:")[1], /MUSIC|\bum\b/);
    assert.match(prompt, /about 4 pull quotes/);
    assert.match(prompt, /Names said in the episode: Sam Lee\./);
    assert.match(prompt, /```json/);
    assert.match(prompt, /at least 20 seconds between any two/);
  });

  test("says what's already chosen, so it isn't suggested again", () => {
    const items: PodcastItem[] = [{ id: "a", kind: "quote", at: 134, text: "Ask for help early and ask often." }];
    assert.match(buildPodcastPrompt({ ...project, items }, words, sentences, []), /Quote at 2:14: "Ask for help early and ask often\."/);
  });

  test("asks for a quote every two and a half minutes or so, 4 to 15", () => {
    assert.equal(quotesWanted(60), 4);
    assert.equal(quotesWanted(28 * 60), 11);
    assert.equal(quotesWanted(3 * 3600), 15);
  });
});

describe("suggest with a chatbot: reading the answer", () => {
  test("times as the transcript gives them", () => {
    assert.equal(readTime("1:10"), 70);
    assert.equal(readTime("[1:02:03]"), 3723);
    assert.equal(readTime("12:34.5"), 754.5);
    assert.equal(readTime(42), 42);
    assert.equal(readTime("soon"), null);
  });

  test("finds a quote said word for word, a misheard word or a dropped filler and all", () => {
    const exact = findQuote("Ask for help early and ask often.", words)!;
    assert.equal(words[exact.from].at, at("Ask"));
    assert.equal(exact.share, 1);
    const near = findQuote("Ask for help early, and ask very often", words)!;
    assert.ok(near && near.share >= 0.8);
    assert.equal(findQuote("Networking is the secret to every career", words), null);
  });

  test("of a line said twice, takes the one nearest the time given", () => {
    const later = findQuote("your first job doesn't have to be perfect", words, 200)!;
    const earlier = findQuote("your first job doesn't have to be perfect", words, 70)!;
    assert.ok(words[later.from].at >= 200);
    assert.ok(words[earlier.from].at < 80);
  });

  test("turns the answer into cards to tick, and lists what can't be used", () => {
    const answer = `Here you go!
\`\`\`json
{
  "summary": "Advice on first jobs.",
  "guests": [{ "at": "0:05", "name": "Sam Lee", "role": "Careers adviser" }],
  "chapters": [{ "at": "2:12", "title": "Networking" }, { "at": "9:00", "title": "Too late" }, { "at": "3:00", "title": "" }],
  "quotes": [
    { "at": "1:10", "text": "Your first job doesn't have to be perfect, it just has to teach you something.", "who": "Sam Lee" },
    { "at": "2:00", "text": "Networking is the secret to every career." },
  ]
}
\`\`\``;
    const r = readSuggestions(answer, project, words, sentences);
    assert.equal(r.summary, "Advice on first jobs.");
    const kinds = r.suggestions.map((s) => s.item.kind);
    assert.deepEqual(kinds, ["guest", "quote", "chapter"]);
    const [guest, quote, chapter] = r.suggestions.map((s) => s.item);
    assert.equal(guest.at, at("Sam")); // where the name is said, not the time given
    assert.equal(quote.text, "Your first job doesn't have to be perfect, it just has to teach you something."); // what was said, from where it starts
    assert.equal(quote.attribution, "Sam Lee");
    assert.equal(chapter.at, 130); // the sentence that starts there
    assert.equal(r.problems.length, 3);
    assert.match(r.problems.join("\n"), /9:00 is after the end/);
    assert.match(r.problems.join("\n"), /has no title/);
    assert.match(r.problems.join("\n"), /isn't in the transcript word for word: "Networking is the secret/);
  });

  test("leaves unticked what there's already a card for, and says why an answer can't be read", () => {
    const items: PodcastItem[] = [{ id: "c", kind: "chapter", at: 128, title: "Networks", eyebrow: "Chapter 1" }];
    const r = readSuggestions('{"chapters":[{"at":"2:10","title":"Networking"}]}', { ...project, items }, words, sentences);
    assert.match(r.suggestions[0].already!, /There's a chapter at 2:08/);
    assert.match(readSuggestions("No JSON here, sorry.", project, words, sentences).problems[0], /couldn't be read/);
  });

  test("adds the ticked ones, numbering the chapters again in time order", () => {
    const items: PodcastItem[] = [{ id: "c", kind: "chapter", at: 200, title: "Later", eyebrow: "Chapter 1" }, { id: "d", kind: "chapter", at: 250, title: "Own label", eyebrow: "Bonus" }];
    let n = 0;
    const out = addSuggestions(items, [{ kind: "chapter", at: 130, title: "Networking", eyebrow: "" }], () => `n${++n}`);
    const byTitle = Object.fromEntries(out.map((i) => [i.title, i.eyebrow]));
    assert.deepEqual(byTitle, { Later: "Chapter 2", "Own label": "Bonus", Networking: "Chapter 1" });
  });
});
