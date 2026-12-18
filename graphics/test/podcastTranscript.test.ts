// The Podcast workspace's transcript: sentences, picked words made into a quote, names given, the word being said.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { cuesToWords, parseSrt } from "../src/mgm/srt.mjs";
import { namesSaid, quoteText, sentencesOf, timeLabel, wordAt } from "../ui/podcastTranscript";

const srt = [
  ["00:00:01,000", "00:00:02,500", "<b>Hello and welcome.</b>"],
  ["00:00:02,600", "00:00:04,000", "<b>I'm Sam Lee and</b>"],
  ["00:00:04,000", "00:00:05,500", "<b>um I I think your career</b>"],
  ["00:00:05,500", "00:00:07,000", "<b>doesn't have to be perfect,</b>"],
  ["00:00:09,000", "00:00:10,000", "<b>my name is jo.</b>"],
]
  .map(([a, b, t], i) => `${i + 1}\n${a} --> ${b}\n${t}\n`)
  .join("\n");
const words = cuesToWords(parseSrt(srt));

describe("podcast transcript", () => {
  test("sentences end at punctuation or a pause", () => {
    const s = sentencesOf(words);
    const text = s.map((x) => words.slice(x.from, x.to + 1).map((w) => w.text).join(" "));
    assert.equal(text[0], "Hello and welcome.");
    // The pause before "my name is jo." ends the sentence before it, though it has a comma.
    assert.equal(text[1], "I'm Sam Lee and um I I think your career doesn't have to be perfect,");
    assert.equal(text[2], "my name is jo.");
    assert.equal(s[2].at, 9);
  });

  test("a quote leaves out fillers and doubled words, starts with a capital and ends with a stop", () => {
    const from = words.findIndex((w) => w.text === "um");
    const to = words.findIndex((w) => w.text === "perfect,");
    assert.equal(quoteText(words, from, to), "I think your career doesn't have to be perfect.");
    assert.equal(quoteText(words, to, from), "I think your career doesn't have to be perfect.");
    assert.equal(quoteText(words, 0, 2), "Hello and welcome.");
  });

  test("names people give are offered once each, with when they say them", () => {
    const names = namesSaid(words);
    assert.deepEqual(
      names.map((n) => n.name),
      ["Sam Lee", "Jo"],
    );
    assert.equal(names[0].at, words.find((w) => w.text === "Sam")!.at);
  });

  test("the word being said, and times as people read them", () => {
    assert.equal(wordAt(words, 0.5), -1);
    assert.equal(words[wordAt(words, 2.65)].text, "I'm");
    assert.equal(wordAt(words, 99), words.length - 1);
    assert.equal(timeLabel(75.25), "1:15");
    assert.equal(timeLabel(75.25, true), "1:15.3");
    assert.equal(timeLabel(3725), "1:02:05");
  });
});
