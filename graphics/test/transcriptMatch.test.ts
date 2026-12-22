// Timings from what's said (21 Nov 2026): things are found where their main words are spoken, in order, without
// having to quote the speaker.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { matchSaid, SLIDE_MATCH, slideKeys, wordsOf } from "../ui/transcriptMatch";

// What the speaker on a test clip says, a word every 0.4 s.
const SAID =
  "Studying conducting, whether as an observer or as a conductor yourself, is I think the most interesting way of engaging with the study of music. It is a truly interdisciplinary field. Learning to conduct is done in public, we can only do so much in private. If you are lucky enough to have musicians to conduct, then I encourage you to serve them but also serve yourself.";
const words = SAID.split(" ").map((text, i) => ({ at: i * 0.4, text }));
const wordAt = (w: string) => words.findIndex((x) => wordsOf(x.text)[0] === w) * 0.4;

describe("matching things to what's said", () => {
  test("bullets that paraphrase are found where the speaker starts on them", () => {
    const m = matchSaid(["Conducting: the most interesting way to study music", "A truly interdisciplinary field", "You learn to conduct in public", "Serve the musicians, and yourself"], words);
    assert.equal(m[0]!.at, 0); // "Studying conducting…", not the later "conductor yourself"
    assert.equal(m[1]!.at, wordAt("truly"));
    assert.equal(m[2]!.at, wordAt("learning"));
    assert.ok(m[3]!.at > m[2]!.at);
  });

  test("something never said isn't found, and doesn't stop the rest", () => {
    const m = matchSaid(["The orchestra's history", "A truly interdisciplinary field"], words);
    assert.equal(m[0], null);
    assert.equal(m[1]!.at, wordAt("truly"));
  });

  test("each match comes after the one before", () => {
    const m = matchSaid(["Learning to conduct in public", "Studying conducting"], words);
    assert.equal(m[0]!.at, wordAt("learning"));
    // "conducting" comes again after "learning" ("musicians to conduct"), but "studying" doesn't: one word isn't enough.
    assert.equal(m[1], null);
  });

  test("words, without punctuation", () => {
    assert.deepEqual(wordsOf("Studying conducting, it’s “truly” great!"), ["studying", "conducting", "it's", "truly", "great"]);
    assert.deepEqual(matchSaid(["", "the and of"], words), [null, null]);
  });
});

// Words timed to what's said (22 Nov 2026).
import { cleanSaid, fillTimes, matchWords, sentenceEnd, wordsBetween } from "../ui/transcriptMatch";

const sayAll = (text: string, gap = 0.3) => text.split(" ").map((t, i) => ({ at: Math.round(i * gap * 100) / 100, text: t, end: Math.round((i * gap + 0.25) * 100) / 100 }));

test("fillers and Resolve's notes are left out", () => {
  const w = cleanSaid([{ at: 0, text: " (Music)" }, { at: 1, text: "Um," }, { at: 1.2, text: " Studying" }, { at: 1.5, text: "(...)" }, { at: 2, text: "uh" }]);
  assert.deepEqual(w.map((x) => x.text), ["Studying"]);
});

test("the sentence from a word ends at a full stop or a pause", () => {
  const w = sayAll("It is a truly interdisciplinary field. Learning to conduct is done in public");
  assert.equal(sentenceEnd(w, 0), 5);
  const paused = sayAll("serve them but also serve yourself");
  paused[4].at += 2; // a long pause before the second "serve"
  assert.equal(sentenceEnd(paused, 0), 3);
  assert.deepEqual(wordsBetween(w, 0, 1.0), [0, 3]); // an Out at 1 s: the words starting before it
});

test("typed words found in what's said, in order, past a misheard one", () => {
  const w = sayAll("so if you are lucky enough to have musicians to conduct then");
  const typed = ["If", "you're", "lucky", "enough", "to", "have", "musicians"];
  const found = matchWords(typed, w);
  assert.equal(found[0], 1);
  assert.equal(found[1], null); // "you're" was said as "you are"
  assert.deepEqual(found.slice(2), [4, 5, 6, 7, 8]);
  const times = fillTimes(found, w)!;
  assert.ok(times[1] > times[0] && times[1] < times[2]);
});

test("nothing heard gives no times", () => {
  assert.equal(fillTimes(matchWords(["completely", "different"], sayAll("nothing like it")), sayAll("nothing like it")), null);
});

// Slides timed to what's said (23 Nov 2026): a slide's words, from the deck, found where the lecturer starts on them.
describe("matching slides to what's said", () => {
  const slides = [
    "Week 3: Research ethics\nWhy ethics matters in research",
    "Week 3: Research ethics\nInformed consent\nParticipants must understand what they agree to\nThey can withdraw at any time",
    "Week 3: Research ethics\nData protection\nAnonymise before analysis\nStore securely, delete when done",
    "Week 3: Research ethics\nQuestions?",
  ];
  const LECTURE =
    "Hello everyone, this week we're thinking about why ethics matters when you do research. " +
    "So let's begin with consent. When someone takes part in your study they have to understand what they are agreeing to, and that they can withdraw whenever they like. " +
    "Next, protecting their data. You should anonymise everything before you start your analysis, and keep it stored securely. " +
    "And that's it from me. If you have any questions, post them on the forum.";
  const lecture = LECTURE.split(" ").map((text, i) => ({ at: i * 0.4, text }));
  const at = (w: string) => lecture.findIndex((x) => wordsOf(x.text)[0] === w) * 0.4;

  test("words on most of the slides (a running header) are left out", () => {
    const keys = slideKeys(slides);
    assert.ok(!keys[1].includes("ethics") && !keys[1].includes("week"));
    assert.ok(keys[1].startsWith("informed consent"));
    assert.equal(slideKeys(["", null, "Data protection"])[2], "data protection");
  });

  test("each slide is found where the lecturer starts on it, paraphrased", () => {
    const m = matchSaid(slideKeys(slides).slice(1), lecture, SLIDE_MATCH);
    assert.ok(m[0] && m[0].at >= at("consent") - 2 && m[0].at <= at("understand"), `consent at ${m[0]?.at}`);
    assert.ok(m[1] && m[1].at >= at("protecting") - 0.01 && m[1].at <= at("anonymise"), `data at ${m[1]?.at}`);
    assert.equal(m[2]!.at, at("questions"));
  });

  test("a slide with no words of its own isn't matched", () => {
    assert.deepEqual(matchSaid(["", "consent understand withdraw"], lecture, SLIDE_MATCH).map((m) => m === null), [true, false]);
  });
});

describe("a slide sharing a word with the one before", () => {
  const said = "There are real opportunities for low resource languages, with new methods to support underrepresented languages. Multilingual models can handle many languages in a single model.".split(" ").map((text, i) => ({ at: i, text }));
  test("doesn't start on that word alone, while the speaker is still on the one before", () => {
    const keys = ["opportunities low resource languages new methods support underrepresented", "multilingual single models handle many languages zero shot"];
    const m = matchSaid(keys, said, SLIDE_MATCH);
    assert.equal(m[0]!.at, 3);
    assert.equal(m[1]!.at, 14); // "languages. Multilingual", not the first "languages," at 7
  });
});

// A test clip: a slide's three lines, revealed one by one, each where it's said.
describe("lines on a slide", () => {
  const said = "A language model doesn't normally operate by looking up one complete answer in a database. During training, it adjusts numerical parameters so that its predictions become better. These parameters encode distributed statistical regularities about language and other training data. And therefore, a model may reproduce common grammatical patterns."
    .split(" ").map((text, i) => ({ at: i, text }));
  const lines = [
    "A language model does not normally operate by looking up one complete answer in a database.",
    "During training, it adjusts numerical parameters so that its predictions become better.",
    "These parameters encode distributed statistical regularities about language and other training data.",
  ];
  test("a line doesn't start on a word the line before has, while that line is still being said", () => {
    const m = matchSaid(lines.map((text) => ({ text })), said, { before: "Generative AI is not a database" });
    assert.deepEqual(m.map((x) => x?.at), [0, 15, 27]); // read out, so from their first words: "A language", "During", "These parameters encode" (not "numerical parameters" at 20)
  });
});

// Words read out (22 Dec 2026): found from their first word to their last, small words and misheard ones included.
import { findReading, readUntil, sentenceStart } from "../ui/transcriptMatch";

const talk = sayAll("So here is the thing to ask. What does it mean for a river to bend? What kinds of bend can a river make? which ordinary, or even old maps often fail to show. Now he said, quote, I have come to the conclusion that an apple of Suzanne is worth more than any hill by Hoffman. Then we moved on to other things.");
const readAs = (text: string) => {
  const r = findReading(text, talk);
  return r && talk.slice(r[0], r[1] + 1).map((w) => w.text).join(" ");
};

test("a line that's read out is found from its first word to its last", () => {
  assert.equal(readAs("What does it mean for a river to bend?"), "What does it mean for a river to bend?");
  assert.equal(readAs("What kinds of bend can a river make which ordinary (or even old) maps often fail to show?"), "What kinds of bend can a river make? which ordinary, or even old maps often fail to show.");
  // Names misheard in the middle and at the end.
  assert.equal(readAs("“I have come to the conclusion that an apple of Cézanne is worth more than any hill by Hofmann.”"), "I have come to the conclusion that an apple of Suzanne is worth more than any hill by Hoffman.");
  assert.equal(readAs("A great many rivers were straightened in the nineteenth century"), null);
});

test("questions on screen one after another each start where they're asked, and the match says when they end", () => {
  const m = matchSaid(["What does it mean for a river to bend?", "What kinds of bend can a river make?"], talk);
  assert.deepEqual(m.map((x) => x!.at), [talk[7].at, talk[16].at]);
  assert.equal(m[1]!.end, talk[23].end);
});

test("words chosen by hand are used, and what comes before them is found before them", () => {
  const m = matchSaid([{ text: "What kinds of bend can a river make?" }, { text: "Never said at all", pin: [30, 34] }, { text: "Then we moved on to other things" }], talk);
  assert.equal(m[0]!.at, talk[16].at);
  assert.deepEqual([m[1]!.at, m[1]!.end], [talk[30].at, talk[34].end]);
  assert.ok(m[2]!.at > talk[34].at);
  assert.equal(matchSaid([{ text: "Then we moved on to other things" }, { text: "x", pin: [3, 3] }], talk)[0], null);
});

test("how long lines take to be read out, not counting one said again much later", () => {
  assert.equal(readUntil(["What does it mean for a river to bend?", "What kinds of bend can a river make?"], talk), talk[23].end);
  const recap = [...talk, ...sayAll("What does it mean for a river to bend today and tomorrow?").map((w) => ({ ...w, at: w.at + 100, end: w.end + 100 }))];
  assert.equal(readUntil(["What kinds of bend can a river make?", "a river to bend today and tomorrow"], recap), talk[23].end);
  assert.equal(readUntil(["Nothing like it"], talk), null);
});

test("the sentence at the playhead", () => {
  assert.equal(sentenceStart(talk, talk[10].at), 7);
  assert.equal(sentenceStart(talk, 9999), talk.length - 1);
});
