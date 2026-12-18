// Podcast videos: the parts' times, the cards one at a time, YouTube's chapters, ffmpeg's arguments, the meter.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildAssembleArgs, clock, fullProject, planPodcast, quoteSeconds, youtubeChapters } from "../src/mgm/podcastPlan.mjs";
import { levelsFromSamples, meterBars, paintMeter, rgbaOf, METER } from "../src/mgm/meter.mjs";

const project = (items, more = {}) => ({ name: "Episode one", fps: 30, intro: { seconds: 6 }, end: { seconds: 15, url: "https://example.org" }, items, ...more });
const quote = (id, at, text = "Your career journey doesn't have to be perfect, it just has to be yours.") => ({ id, kind: "quote", at, text, attribution: "Sam" });

describe("planPodcast", () => {
  test("lays out the background, intro, corner, cards and end card", () => {
    const plan = planPodcast(project([quote("a", 60)]), { duration: 600 });
    assert.equal(plan.total, (600 + 15) * 30);
    assert.deepEqual(plan.parts.map((p) => p.role), ["background", "intro", "corner", "quote", "end"]);
    const q = plan.parts.find((p) => p.role === "quote");
    assert.equal(q.start, 1800);
    assert.equal(q.type, "quote");
    assert.equal(q.props.backdrop, "footage");
    assert.equal(q.props.durationInSeconds * 30, q.frames);
    assert.equal(plan.parts.find((p) => p.role === "corner").start, 180);
    assert.equal(plan.parts.find((p) => p.role === "end").start, 18000);
    assert.deepEqual(plan.warnings, []);
  });

  test("shows one card at a time, moving later ones on and saying so", () => {
    const plan = planPodcast(project([quote("b", 64), quote("a", 60), { id: "g", kind: "guest", at: 2, name: "Sam Lee", role: "Graduate" }]), { duration: 600 });
    const cards = plan.parts.filter((p) => p.overlay && p.role !== "intro" && p.role !== "corner");
    assert.deepEqual(cards.map((c) => c.item), ["g", "a", "b"]);
    // The guest card waits for the intro; b waits for a, and half a second more.
    assert.equal(cards[0].start, 180);
    assert.equal(cards[2].start, cards[1].start + cards[1].frames + 15);
    assert.equal(plan.warnings.length, 2);
    assert.match(plan.warnings[0], /Sam Lee's card comes 4 s after it's said: the intro/);
  });

  test("cuts or leaves out cards that run into the end card", () => {
    const plan = planPodcast(project([quote("a", 594), quote("b", 599)]), { duration: 600 });
    const a = plan.parts.find((p) => p.item === "a");
    assert.equal(a.start + a.frames, plan.endStart);
    assert.ok(!plan.parts.some((p) => p.item === "b"));
    assert.match(plan.warnings.join("\n"), /is shorter/);
    assert.match(plan.warnings.join("\n"), /left out/);
  });

  test("leaves out cards with nothing in them, and moves everything by the offset", () => {
    const plan = planPodcast(project([{ id: "x", kind: "quote", at: 30, text: " " }, quote("a", 30)], { offset: 2 }), { duration: 100 });
    assert.equal(plan.parts.filter((p) => p.item).length, 1);
    assert.equal(plan.parts.find((p) => p.item === "a").start, 960);
    assert.equal(plan.endStart, 3060);
  });

  test("quotes stay long enough to read across a room", () => {
    assert.equal(quoteSeconds("Short one."), 6);
    assert.equal(quoteSeconds(Array(20).fill("word").join(" ")), 11);
    assert.equal(quoteSeconds(Array(80).fill("word").join(" ")), 16);
  });

  test("an old or empty saved project still plans", () => {
    const p = fullProject({ items: null, end: { url: "" } });
    assert.equal(p.end.seconds, 15);
    const plan = planPodcast(p, { duration: 10 });
    assert.equal(plan.parts.find((x) => x.role === "end").props.qr, false);
  });
});

describe("youtubeChapters", () => {
  const ch = (id, at, title) => ({ id, kind: "chapter", at, title });
  test("starts at 0:00 and lists each chapter where it's shown", () => {
    const p = project([ch("1", 120, "Getting started"), ch("2", 1500, "Your first job")]);
    const { text, problems } = youtubeChapters(p, planPodcast(p, { duration: 3700 }));
    assert.equal(text, "0:00 Episode one\n2:00 Getting started\n25:00 Your first job\n");
    assert.deepEqual(problems, []);
  });
  test("follow where each topic starts, even when its card is moved or left out", () => {
    const p = project([quote("q", 100), ch("1", 101, "Moved card"), ch("2", 599, "No room"), ch("3", 300, "Third")]);
    const plan = planPodcast(p, { duration: 600 });
    assert.ok(plan.parts.find((x) => x.item === "1").start > 101 * 30);
    assert.ok(!plan.parts.some((x) => x.item === "2"));
    assert.equal(youtubeChapters(p, plan).text, "0:00 Episode one\n1:41 Moved card\n5:00 Third\n9:59 No room\n");
  });

  test("says when YouTube won't show them", () => {
    const p = project([ch("1", 120, "Only one")]);
    assert.match(youtubeChapters(p, planPodcast(p, { duration: 600 })).problems[0], /three or more/);
    assert.equal(clock(3725), "1:02:05");
  });
});

describe("buildAssembleArgs", () => {
  test("loops the background, lays each part where it starts, and adds the audio", () => {
    const plan = planPodcast(project([quote("a", 60)], { offset: 1.5 }), { duration: 600 });
    const files = Object.fromEntries(plan.parts.map((p) => [p.key, `/tmp/${p.key}.mov`]));
    const { args, inputs } = buildAssembleArgs({ plan, files, audio: "/ep.mp3", meter: { x: 792, y: 988, width: 336, height: 64 }, rate: "30", encoder: ["-c:v", "h264_videotoolbox"], out: "/out.mp4" });
    assert.deepEqual(args.slice(args.indexOf("-stream_loop"), args.indexOf("-stream_loop") + 4), ["-stream_loop", "-1", "-i", "/tmp/background.mov"]);
    assert.equal(inputs[2], "-");
    const graph = args[args.indexOf("-filter_complex") + 1];
    const q = plan.parts.find((p) => p.role === "quote");
    assert.ok(graph.includes(`setpts=PTS-STARTPTS+${q.start}/(30)/TB`));
    assert.ok(graph.includes("adelay=1500:all=1,apad"));
    assert.match(graph, /overlay=x=792:y=988:format=yuv444p10:eof_action=pass/);
    // The end card goes on last and stays.
    assert.match(graph, /\[\d+:v\]setpts=PTS-STARTPTS\+18045\/\(30\)\/TB\[p\d+\];\[v\d+\]\[p\d+\]overlay=format=yuv444p10:eof_action=repeat\[v\d+\];\[v\d+\]scale/);
    assert.equal(args[args.indexOf("-t") + 1], (plan.total / 30).toFixed(3));
    assert.equal(args.at(-1), "/out.mp4");
  });
});

describe("meter", () => {
  test("levels: silence is nothing, a loud tone is full, and they fall gently", () => {
    const rate = 8000;
    const s = new Float32Array(rate * 2);
    for (let i = rate / 2; i < rate; i++) s[i] = 0.5 * Math.sin((i / rate) * 2 * Math.PI * 220);
    const levels = levelsFromSamples(s, rate, 30);
    assert.equal(levels.length, 60);
    assert.equal(levels[5], 0);
    assert.equal(levels[20], 1);
    assert.ok(levels[31] < 1 && levels[31] > 0.5);
    assert.ok(levels[59] < 0.01);
    assert.deepEqual(levelsFromSamples(s, rate, 30), levels);
  });

  test("bars ripple outwards from the middle and quiet ones are dots", () => {
    const levels = [0, 0, 0, 1];
    const bars = meterBars(levels, 3);
    assert.equal(bars.length, METER.bars);
    const mid = bars[10];
    assert.ok(mid.h > 40);
    assert.equal(bars[0].h, bars[0].w);
    assert.ok(bars.every((b) => b.x >= 0 && b.x + b.w <= METER.width && b.y >= 0 && b.y + b.h <= METER.height));
  });

  test("paints the bars into a clear frame", () => {
    const buf = paintMeter([{ x: 0, y: 0, w: 2, h: 1 }], rgbaOf("#336699", 0.5), 1, { width: 4, height: 2 });
    assert.deepEqual([...buf.subarray(0, 8)], [0x33, 0x66, 0x99, 128, 0x33, 0x66, 0x99, 128]);
    assert.ok(buf.subarray(8).every((b) => b === 0));
    assert.deepEqual(rgbaOf("rgba(255,255,255,0.5)"), [255, 255, 255, 128]);
  });
});
