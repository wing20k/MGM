// The quote reel: which quotes, how long each, and a loop that comes round to its start.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { REEL, reelProps, reelQuotes, reelSeconds } from "../src/mgm/podcastReel.mjs";
import { quoteSeconds } from "../src/mgm/podcastPlan.mjs";

const long = "Ask for help early and ask often, because the people around you mostly want to help and you will learn far more that way than alone.";
const project = {
  textScale: 1.2,
  end: { seconds: 15, headline: "Book an appointment", url: "https://example.org", qr: true },
  items: [
    { id: "b", kind: "quote" as const, at: 50, text: long },
    { id: "a", kind: "quote" as const, at: 10, text: "Start anywhere." },
    { id: "g", kind: "guest" as const, at: 5, name: "Sam" },
    { id: "e", kind: "quote" as const, at: 70, text: "  " },
    { id: "c", kind: "quote" as const, at: 90, text: "Keep going." },
  ],
  reel: { hold: 9, skip: ["c"] },
};

describe("the quote reel", () => {
  test("has the quotes with words, in the order they're said, less those left out", () => {
    assert.deepEqual(reelQuotes(project).map((q) => q.id), ["a", "b"]);
  });

  test("holds each quote at least the reel's time, longer quotes longer", () => {
    assert.equal(reelSeconds("Start anywhere.", 9), 9);
    assert.equal(reelSeconds(long, 9), quoteSeconds(long));
    assert.ok(quoteSeconds(long) > 9);
  });

  test("runs quote after quote, then the end card, and its background comes round a whole number of times", () => {
    const r = reelProps(project);
    assert.deepEqual(r.quotes.map((q) => [q.start, q.frames]), [
      [0, 270],
      [270, Math.round(quoteSeconds(long) * 30)],
    ]);
    assert.equal(r.endStart, r.quotes[1].start + r.quotes[1].frames);
    assert.equal(r.durationInFrames, r.endStart + REEL.end * 30);
    assert.equal(r.durationInSeconds, r.durationInFrames / 30);
    assert.ok(Number.isInteger(Math.round((r.durationInFrames / r.loopFrames) * 1e9) / 1e9));
    assert.equal(r.textScale, 1.5, "bigger than the video's");
    assert.equal(r.qr, true);
  });

  test("keeps the hold in bounds", () => {
    assert.equal(reelProps({ ...project, reel: { hold: 99, skip: [] } }).quotes[0].frames, REEL.max * 30);
  });
});
