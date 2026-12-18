// Podcast shorts: the words as captions a few at a time, a short's bounds, what it's drawn from, and a short made
// around picked words.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { captionChunks, SHORT, shortBounds, shortProblem, shortProps } from "../src/mgm/podcastShort.mjs";
import { cuesToWords, parseSrt } from "../src/mgm/srt.mjs";
import { sentencesOf, shortAround } from "../ui/podcastTranscript";

const LINES: [number, string][] = [
  [10, "[MUSIC]"],
  [12, "So, um, my first job was in a bakery."],
  [15, "I learned more there than anywhere,"],
  [18, "because you can't hide from a queue."],
  [24, "Then I moved into marketing."],
  [40, "It was a big change."],
  [70, "Anyway, that's enough about me."],
];
const time = (s: number) => `00:${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")},000`;
const words = cuesToWords(parseSrt(LINES.map(([at, t], i) => `${i + 1}\n${time(at)} --> ${time(at + 2.8)}\n${t}\n`).join("\n")));
const sentences = sentencesOf(words);

describe("podcast shorts", () => {
  test("captions come a few words at a time, from the short's start, without fillers or music notes", () => {
    const chunks = captionChunks(words, 11, 30);
    const text = chunks.map((c) => c.words.map((w) => w.text).join(" "));
    // A sentence's last word or two stay with the words before them ("bakery." isn't left alone).
    assert.deepEqual(text, ["So, my first job was in a bakery.", "I learned more there than anywhere,", "because you can't hide from a queue.", "Then I moved into marketing."]);
    assert.ok(chunks[0].at >= 1 && chunks[0].at < 1.2, "times are from the short's start");
    chunks.forEach((c, k) => {
      assert.ok(c.end > c.at);
      if (chunks[k + 1]) assert.ok(c.end <= chunks[k + 1].at + 1e-9, "one at a time");
      assert.ok(c.words.map((w) => w.text).join(" ").length <= 40);
    });
    assert.ok(chunks.at(-1)!.end <= 19);
  });

  test("a short is 15 to 90 seconds, inside the episode", () => {
    assert.deepEqual(shortBounds(10, 15, 600), { from: 10, to: 25 });
    assert.deepEqual(shortBounds(10, 200, 600), { from: 10, to: 100 });
    assert.deepEqual(shortBounds(590, 600, 600), { from: 585, to: 600 });
    assert.equal(shortProblem({ id: "a", from: 0, to: 10 }), `A short must be at least ${SHORT.min} seconds long.`);
    assert.equal(shortProblem({ id: "a", from: 0, to: 30 }), "");
    assert.match(shortProblem(undefined), /isn't in the project/);
  });

  test("is drawn from the project's look, its title, its captions and its stretch of the meter", () => {
    const levels = Array.from({ length: 3000 }, (_, i) => i / 3000);
    const props = shortProps({ name: "Episode one", motion: "waves", end: { seconds: 15, headline: "", url: "https://example.org", qr: true } }, { id: "s", from: 12, to: 32, title: " Start anywhere " }, words, levels);
    assert.equal(props.title, "Start anywhere");
    assert.equal(props.episode, "Episode one");
    assert.equal(props.motion, "waves");
    assert.equal(props.url, "https://example.org");
    assert.equal(props.durationInSeconds, 20);
    assert.equal(props.levels!.length, 20 * 30 + 1);
    assert.equal(props.levels![0], levels[12 * 30]);
    assert.equal(shortProps({ meter: "off" }, { id: "s", from: 12, to: 32 }, words, levels).levels, null);
  });

  test("made around picked words: whole sentences, at least 30 seconds where there's room, at most 60", () => {
    const lo = words.findIndex((w) => w.text === "learned");
    const r = shortAround(words, sentences, lo, lo + 2);
    assert.ok(Math.abs(r.from - (15 - 0.15)) < 0.01, "from the start of its sentence");
    const ends = sentences.map((s) => words[s.to].end + 0.4);
    assert.ok(ends.some((e) => Math.abs(e - r.to) < 0.01), "to the end of a sentence");
    assert.ok(r.to - r.from >= 30 && r.to - r.from <= 60.5);
  });
});
