// What's too quick to read (26 Dec 2026): the words and times gathered from what's drawn (onScreen.ts), the rule
// (tooQuick.ts), and the lines that are read out, which don't count.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type Drawn, gather, type Look, type OnScreen, type Reading } from "../src/mgm/onScreen";
import { quickNote, quickWords, tooQuick, wordsIn } from "../src/mgm/tooQuick";
import { readLines } from "../ui/transcriptMatch";

const bit = (id: number, text: string, more: Partial<Drawn> = {}): Drawn => ({ id, block: id + 100, parent: 1, text, shown: 1, size: 40, x: 0, y: id * 200, w: 400, h: 46, ...more });
const looks = (n: number, drawn: (at: number) => Drawn[], pictures: string[] = []): Look[] => Array.from({ length: n }, (_, i) => ({ at: i, drawn: drawn(i), pictures }));
const words = (...list: [string, number, number, OnScreen["role"]?][]): Reading => ({ seconds: 10, pictures: [], words: list.map(([text, at, until, role]) => ({ text, at, full: at, until, ...(role ? { role } : {}) })) });
const say = (n: number, name = "word") => Array.from({ length: n }, (_, i) => `${name}${i}`).join(" ");

describe("the words and their times", () => {
  test("each from when it can be seen to when it's gone", () => {
    const r = gather(looks(6, (t) => [bit(1, "Title"), bit(2, "Later", { shown: t < 2 ? 0 : t === 2 ? 0.1 : t < 5 ? 1 : 0 })]), 6, 1);
    assert.deepEqual(r.words, [{ text: "Title", at: 0, full: 0, until: 6 }, { text: "Later", at: 3, full: 3, until: 5 }]);
  });
  test("a paragraph wrapped into its own lines is one thing; bullets and lines that come in turn aren't", () => {
    const line = (id: number, text: string, y: number, shown = 1) => bit(id, text, { y, shown });
    assert.deepEqual(gather(looks(3, () => [line(1, "One thing on", 0), line(2, "two lines", 48)]), 3, 1).words.map((w) => w.text), ["One thing on two lines"]);
    assert.equal(gather(looks(3, () => [line(1, "– One", 0), line(2, "– Two", 48)]), 3, 1).words.length, 2);
    assert.equal(gather(looks(5, (t) => [line(1, "One", 0), line(2, "Two", 48, t > 2 ? 1 : 0)]), 5, 1).words.length, 2);
  });
  test("captions side by side stay whole", () => {
    const r = gather(looks(3, () => [bit(1, "Left one", { y: 0 }), bit(2, "goes on", { y: 48 }), bit(3, "Right one", { y: 0, x: 900 }), bit(4, "too", { y: 48, x: 900 })]), 3, 1);
    assert.deepEqual(r.words.map((w) => w.text), ["Left one goes on", "Right one too"]);
  });
  test("a word drawn twice as its highlight wipes across is read once, with its full stop", () => {
    const r = gather(looks(3, () => [bit(1, "the ", { block: 9, y: 0, w: 80 }), bit(2, "answer", { block: 9, y: 0, x: 80, w: 120, shown: 0 }), bit(3, "answer", { block: 7, y: 0, x: 80, w: 118, shown: 0.5 }), bit(4, "answer", { block: 8, y: 0, x: 80, shown: 0.5 }), bit(5, ".", { block: 9, y: 0, x: 200, w: 10 })]), 3, 1);
    assert.deepEqual(r.words.map((w) => w.text), ["the answer."]);
  });
  test("a caption that changes is several; words being typed and a number counting are one", () => {
    const changing = (list: string[]) => gather(looks(list.length, (t) => [bit(1, list[t])]), list.length, 1).words.map((w) => w.text);
    assert.deepEqual(changing(["One", "One", "Two"]), ["One", "Two"]);
    assert.deepEqual(changing(["H", "Hel", "Hello"]), ["Hello"]);
    assert.deepEqual(changing(["1", "52", "400"]), ["400"]);
  });
  test("pictures, as their words can't be read", () => {
    assert.deepEqual(gather(looks(3, () => [], ["/uploads/a.png"]), 3, 1).pictures, [{ src: "/uploads/a.png", at: 0, until: 3 }]);
  });
});

describe("too quick to read", () => {
  test("enough time is fine; a lot at once isn't", () => {
    assert.equal(tooQuick(words([say(24), 0, 9])), null);
    const q = tooQuick(words([say(15, "a"), 0, 8], [say(18, "b"), 0, 8]))!;
    assert.equal(q.one, false);
    assert.equal(quickWords(q), "There's a lot to read in the time: it needs about 3 more seconds.");
  });
  test("a last bullet just before the graphic goes is named, even a short one", () => {
    const q = tooQuick(words(["First of the points", 1, 10], ["The last of these points to make", 9.5, 10]))!;
    assert.equal(q.one, true);
    assert.equal(quickWords(q), "“The last of these points to make” needs about 2 more seconds to be read.");
    assert.equal(quickNote(tooQuick(words(["Four words up briefly", 9.7, 10]))!), "Needs about 1 more second to be read");
  });
  test("a little short isn't worth saying", () => assert.equal(tooQuick(words([say(27), 0, 8])), null));
  test("words that come one at a time need their last one there to be read", () => {
    assert.ok(tooQuick({ seconds: 5, pictures: [], words: [{ text: say(3), at: 0, full: 5, until: 3.4 }] }));
  });
  test("once something's gone, the next is read from when it comes", () => {
    const q = tooQuick(words([say(30, "a"), 0, 5], [say(9, "b"), 5, 10]))!;
    assert.match(q.text, /^a0/);
    assert.equal(tooQuick(words([say(9, "a"), 0, 5], [say(9, "b"), 5, 10])), null);
  });
  test("a chart's figures, sources, links and words shown again don't count", () => {
    assert.equal(tooQuick(words([say(20), 0, 7], [say(20, "f"), 0, 7, "figure"], [say(20, "s"), 0, 7, "source"])), null);
    assert.equal(tooQuick(words([say(20), 0, 7], [`— Paul Tillich, ${say(12, "t")} (Oxford, 1959), p. 42`, 0, 7])), null);
    assert.equal(tooQuick(words([say(20), 0, 7], [say(20), 1, 7])), null);
    assert.equal(wordsIn("See https://www.example.org/a/b-c now, it’s well-made: 2,400"), 5);
  });
  test("a bullet with a dash is still read, with a year in it or not", () => {
    assert.ok(tooQuick(words([`– ${say(30)}`, 0, 5])));
    assert.ok(tooQuick(words(["– In 1945 the university reopened to returning students", 9.5, 10])));
    assert.equal(tooQuick(words(["– Paul Tillich, Theology of Culture (Oxford, 1959)", 9.5, 10])), null);
  });
});

describe("words that are read out", () => {
  const line = say(30);
  test("don't count while they stay up until they've been said", () => {
    const r = words([line, 0, 6]);
    assert.ok(tooQuick(r));
    assert.equal(tooQuick(r, { readOut: [{ text: line, until: 5.8 }] }), null);
    assert.ok(tooQuick(r, { readOut: [{ text: line, until: 9 }] }), "it goes before they have been");
    assert.ok(tooQuick(r, { readOut: [{ text: "Other words", until: 3 }] }), "the words have been changed since");
  });
  test("nor do words timed one by one", () => {
    const itemTimes = Object.fromEntries(Array.from({ length: 30 }, (_, k) => [`kin:0:word:${k}`, { at: k * 0.18 }]));
    assert.equal(tooQuick(words([line, 0, 6]), { text: line, style: "words", itemTimes }), null);
  });
  test("each line that is, and when", () => {
    const talk = "first we ask what makes a river bend and then we go on".split(" ").map((text, i) => ({ text, at: i, end: i + 0.5 }));
    assert.deepEqual(readLines(["What makes a river bend", "Nothing at all like it here"], talk), [{ text: "What makes a river bend", until: 7.5 }]);
  });
});
