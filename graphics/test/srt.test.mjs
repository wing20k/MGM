// Podcast transcripts: SRTs read into cues and timed words, and written back out as captions.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { cuesToWords, parseSrt, speakersOf, srtTime, writeSrt } from "../src/mgm/srt.mjs";

// Shaped like an editing app's export: a BOM, Windows line ends, bold tags, a music note, short cues.
const EXPORTED =
  "﻿1\r\n00:00:00,033 --> 00:00:04,233\r\n<b>[MUSIC]</b>\r\n\r\n" +
  "2\r\n00:00:08,733 --> 00:00:10,233\r\n<b>Hello and welcome to</b>\r\n\r\n" +
  "3\r\n00:00:10,233 --> 00:00:11,466\r\n<b>the Sample Podcast,</b>\r\n\r\n" +
  "4\r\n00:00:11,466 --> 00:00:13,166\r\n<b>where we talk about work.</b>\r\n";

describe("parseSrt", () => {
  test("reads an editing app's export: BOM, CRLF, tags, sound notes", () => {
    const cues = parseSrt(EXPORTED);
    assert.equal(cues.length, 4);
    assert.deepEqual(cues[0], { i: 0, start: 0.033, end: 4.233, text: "[MUSIC]", sound: true });
    assert.deepEqual(cues[1], { i: 1, start: 8.733, end: 10.233, text: "Hello and welcome to" });
    assert.equal(cues[3].text, "where we talk about work.");
  });

  test("takes dots before milliseconds, short times, missing numbers and two-line cues", () => {
    const cues = parseSrt("00:01.5 --> 00:03.25\nfirst line\nsecond line\n\n\n\n7\n00:00:04,000 --> 00:00:05,000\nnext");
    assert.equal(cues.length, 2);
    assert.equal(cues[0].start, 1.5);
    assert.equal(cues[0].end, 3.25);
    assert.equal(cues[0].text, "first line second line");
    assert.equal(cues[1].text, "next");
  });

  test("puts cues in time order and skips blocks with no time", () => {
    const cues = parseSrt("2\n00:00:05,000 --> 00:00:06,000\nlater\n\njunk\n\n1\n00:00:01,000 --> 00:00:02,000\nsooner");
    assert.deepEqual(cues.map((c) => c.text), ["sooner", "later"]);
    assert.deepEqual(cues.map((c) => c.i), [0, 1]);
  });

  test("finds speaker labels in their usual forms", () => {
    const t = (n, s) => `${n}\n00:00:0${n},000 --> 00:00:0${n},900\n${s}\n`;
    const cues = parseSrt(
      [t(1, "<v Sam Lee>Hi there"), t(2, "SPEAKER 2: Hello"), t(3, "[Alex] Good to be here"), t(4, "[LAUGHTER] yes"), t(5, ">> and so on")].join("\n"),
    );
    assert.deepEqual(cues.map((c) => c.speaker ?? null), ["Sam Lee", "SPEAKER 2", "Alex", null, null]);
    assert.deepEqual(cues.map((c) => c.text), ["Hi there", "Hello", "Good to be here", "[LAUGHTER] yes", "and so on"]);
  });

  test("a 'Name:' label counts only when it starts three or more cues", () => {
    const t = (n, s) => `${n}\n00:00:0${n},000 --> 00:00:0${n},900\n${s}\n`;
    const once = parseSrt([t(1, "Note: this is said"), t(2, "more")].join("\n"));
    assert.equal(once[0].speaker, undefined);
    assert.equal(once[0].text, "Note: this is said");
    const often = parseSrt([t(1, "Jo: one"), t(2, "Kim: two"), t(3, "Jo: three"), t(4, "Jo: four")].join("\n"));
    assert.deepEqual(often.map((c) => c.speaker ?? null), ["Jo", null, "Jo", "Jo"]);
    assert.deepEqual(speakersOf(often), [{ name: "Jo", at: 1 }]);
  });
});

describe("cuesToWords", () => {
  test("shares each cue's time over its words by length, skipping sound notes", () => {
    const words = cuesToWords(parseSrt(EXPORTED));
    assert.equal(words[0].text, "Hello");
    assert.equal(words[0].at, 8.733);
    assert.equal(words[0].cue, 1);
    // "Hello and welcome to": 6 + 4 + 8 + 3 = 21 shares over 1.5 s.
    assert.ok(Math.abs(words[1].at - (8.733 + (1.5 * 6) / 21)) < 0.002);
    assert.equal(words[3].end, 10.233);
    assert.ok(!words.some((w) => /MUSIC/.test(w.text)));
    for (let k = 1; k < words.length; k++) assert.ok(words[k].at >= words[k - 1].at);
  });

  test("leaves out sound notes inside a cue", () => {
    const words = cuesToWords(parseSrt("1\n00:00:00,000 --> 00:00:02,000\n[laughs] yes, really (pause) okay"));
    assert.deepEqual(words.map((w) => w.text), ["yes,", "really", "okay"]);
  });
});

describe("writeSrt", () => {
  test("writes clean captions that read back the same, moved by the offset", () => {
    const cues = parseSrt(EXPORTED);
    const out = writeSrt(cues, 2);
    assert.ok(!/<b>/.test(out));
    assert.match(out, /^1\n00:00:02,033 --> 00:00:06,233\n\[MUSIC\]\n/);
    const back = parseSrt(out);
    assert.deepEqual(back.map((c) => c.text), cues.map((c) => c.text));
    assert.deepEqual(back.map((c) => Math.round((c.start - 2) * 1000)), cues.map((c) => Math.round(c.start * 1000)));
  });

  test("drops cues before the video starts and keeps speakers' names", () => {
    const cues = [
      { i: 0, start: 0, end: 1, text: "gone" },
      { i: 1, start: 1.5, end: 3, text: "half", speaker: "Jo" },
    ];
    assert.equal(writeSrt(cues, -2), "1\n00:00:00,000 --> 00:00:01,000\nJo: half\n");
  });

  test("srtTime rounds to the millisecond", () => {
    assert.equal(srtTime(3723.4567), "01:02:03,457");
  });
});
