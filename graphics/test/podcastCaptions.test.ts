// Captions along the bottom of the long podcast video: when each shows, where, and how they reach ffmpeg.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CAPTIONS, captionAt, captionPlace, podcastCaptions } from "../src/mgm/podcastCaptions.mjs";
import { buildAssembleArgs, planPodcast } from "../src/mgm/podcastPlan.mjs";
import { meterPlace } from "../src/mgm/meter.mjs";
import { cuesToWords, parseSrt } from "../src/mgm/srt.mjs";

const LINES: [number, string][] = [
  [2, "I'm Sam Lee, a careers adviser here."],
  [12, "Your first job doesn't have to be perfect."],
  [20, "Ask for help early, and ask often, because people like to help."],
  [40, "Thanks for listening."],
];
const time = (s: number) => `00:00:${String(s).padStart(2, "0")},000`;
const words = cuesToWords(parseSrt(LINES.map(([at, t], i) => `${i + 1}\n${time(at)} --> ${time(at + 3)}\n${t}\n`).join("\n")));
const project = {
  intro: { seconds: 4, title: "" },
  end: { seconds: 5, headline: "", url: "", qr: false },
  items: [{ id: "q", kind: "quote" as const, at: 12, text: "Your first job doesn't have to be perfect.", seconds: 6 }],
};
const plan = planPodcast(project, { duration: 45 });

describe("podcast captions", () => {
  const list = podcastCaptions(plan, words);
  const texts = list.map((c) => c.text);

  test("whole lines of what's said, breaking at a comma only once a line is long", () => {
    assert.ok(texts.includes("Thanks for listening."));
    assert.ok(texts.some((t) => t.startsWith("Ask for help early, and ask often,")));
    assert.ok(list.every((c) => c.text.length <= 94));
  });

  test("none during the intro or while the quote shows (it's the same words), nor after the audio", () => {
    assert.ok(!texts.some((t) => t.startsWith("I'm Sam Lee")), "the intro covers it");
    assert.ok(!texts.some((t) => t.startsWith("Your first job")), "the quote shows it");
    assert.ok(list.every((c) => c.end <= plan.endStart / plan.fps));
    list.forEach((c, k) => k && assert.ok(c.at >= list[k - 1].end - 1e-9, "one at a time"));
  });

  test("finds the one showing", () => {
    const k = texts.indexOf("Thanks for listening.");
    assert.equal(captionAt(list, list[k].at + 0.1), k);
    assert.equal(captionAt(list, 1), -1);
  });

  test("sit above the meter, or near the foot without it", () => {
    assert.equal(captionPlace(true).y + CAPTIONS.height, meterPlace().y - 14);
    assert.equal(captionPlace(false).y + CAPTIONS.height, 1080 - 44);
    assert.equal(captionPlace(true).x * 2 + CAPTIONS.width, 1920);
  });

  test("reach ffmpeg on pipe 3, a few frames a second, laid under the cards", () => {
    const files = Object.fromEntries(plan.parts.map((p) => [p.key, `/c/${p.key}.mov`]));
    const { args } = buildAssembleArgs({ plan, files, audio: "/ep.mp3", captions: { ...captionPlace(false), fps: CAPTIONS.fps }, rate: "30", encoder: [], out: "/o.mp4" });
    const i = args.indexOf("pipe:3");
    assert.ok(i > 0);
    assert.deepEqual(args.slice(i - 9, i), ["-f", "rawvideo", "-pix_fmt", "rgba", "-s", "1600x240", "-framerate", "10", "-i"]);
    const chain = args[args.indexOf("-filter_complex") + 1];
    assert.match(chain, /overlay=x=160:y=796:format=yuv444p10:eof_action=pass/);
    assert.ok(chain.indexOf("y=796") < chain.indexOf("[3:v]"), "before the first card is laid");
  });
});
