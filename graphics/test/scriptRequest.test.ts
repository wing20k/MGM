// A graphic a script asks to have made (ui/script.ts, scriptGraphics.ts, heard.ts): opened as Custom, with the prompt
// saying what's said and when.
import assert from "node:assert/strict";
import { test } from "node:test";
import { GRAPHICS } from "../src/mgm/registry";
import { buildCustomPrompt } from "../ui/customPrompt";
import { heardFrom } from "../ui/heard";
import { readCue, readScript, scriptLines, termsOf } from "../ui/script";
import { alignWords, placeCue, saidBy, spokenOf } from "../ui/scriptAlign";
import { optionsFor, timedAt } from "../ui/scriptGraphics";
import { signature, stateOf } from "../ui/scriptSet";

const PARA = "A warm front brings steady rain, where mild air slides over cold air. A cold front brings sudden storms, where cold air pushes under mild air.";
const ASK = "[Could we have a graphic showing the two fronts? First WARM FRONT - mild air slides over cold air; then COLD FRONT - cold air pushes under mild air. Then they could meet.]";
const NEXT = "I find it helps to remember this when you look at the forecast on the television each evening.";
const script = (text: string) => readScript(scriptLines(text))[0];
const said = (text: string, from = 10) => text.split(" ").map((w, i) => ({ text: w, at: from + i * 0.5, end: from + i * 0.5 + 0.4 }));

test("asking for a graphic is a request; asking for something else is still a note", () => {
  assert.equal(readCue(ASK.slice(1, -1)).kind, "request");
  assert.equal(readCue("An animation of rain falling on the hills").kind, "request");
  assert.equal(readCue("Could we cut to you outside here?").kind, "note");
  assert.equal(readCue("Could you show the graphic on slide 3?").kind, "slide");
});

test("the terms it gives, with what each is", () => {
  assert.deepEqual(termsOf(ASK), [
    { name: "WARM FRONT", is: "mild air slides over cold air" },
    { name: "COLD FRONT", is: "cold air pushes under mild air. Then they could meet".split(".")[0] },
  ]);
  assert.deepEqual(termsOf("A graphic of I and the UK, please"), []);
});

test("it goes with the paragraph it's about, whichever side that's on", () => {
  assert.equal(script(`${PARA}\n${ASK}\n${NEXT}`).cues[0].about?.side, "before");
  assert.equal(script(`${NEXT}\n${ASK}\n${PARA}`).cues[0].about?.side, "after");
  assert.equal(script(`${PARA}\n${ASK}\n${NEXT}`).cues[0].about?.text, PARA);
});

test("Custom first, its terms as other graphics, or only a note", () => {
  const [cue] = script(`${PARA}\n${ASK}\n${NEXT}`).cues;
  assert.deepEqual(optionsFor(cue, null).map((o) => o.key), ["custom", "rebuilt", "framed", "note"]);
  assert.deepEqual(optionsFor(script(`${PARA}\n[Could we have a graphic of this?]`).cues[0], null).map((o) => o.key), ["custom", "note"]);
});

test("placed where its first term is said, on screen for the passage, with what's said in the prompt", () => {
  const v = script(`${PARA}\n${ASK}\n${NEXT}`);
  const cue = v.cues[0];
  const words = said(`${PARA} ${NEXT}`);
  const spoken = spokenOf(words);
  const map = alignWords(v.spoken, spoken.words);
  const place = placeCue(cue, map, spoken, words, cue.terms!.map((t) => t.name));
  assert.equal(place.side, "before");
  assert.equal(place.at, 10.5); // "warm"
  const end = saidBy(cue.about!.from, cue.about!.to, map, spoken)!;
  assert.equal(end, words[PARA.split(" ").length - 1].end);
  const when = { timeline: "t", fps: 25, at: place.at!, until: null, words, passage: { text: PARA, end } };
  const p = timedAt("custom", { ...GRAPHICS.custom.defaults, description: ASK }, when);
  assert.equal(p.resolveAt.frame, 250);
  assert.ok(p.durationInSeconds > end - 10 && p.durationInSeconds < end - 10 + 4);
  assert.ok(p.heard.pieces.every((x: { words: string }) => !x.words.includes("find")));
  const prompt = buildCustomPrompt(p as never, 0);
  assert.match(prompt, /What's said while it's on screen/);
  assert.match(prompt, /- 0\.0 A\n- 0\.5 warm front/);
  assert.doesNotMatch(buildCustomPrompt({ ...p, heard: { ...p.heard, off: true } } as never, 0), /What's said while/);
  // One with its code keeps the length the code was written for.
  assert.equal(timedAt("custom", { ...p, code: "function draw() {}", durationInSeconds: 9 }, when).durationInSeconds, 9);
});

test("a new piece at a comma, a pause, or after five words", () => {
  const h = heardFrom("", [...said("one two, three four five six seven eight", 0), { text: "nine", at: 9 }]);
  assert.deepEqual(h.pieces.map((p) => p.words), ["one two,", "three four five six seven", "eight", "nine"]);
  // A term has a piece of its own, however it's been heard.
  assert.deepEqual(heardFrom("", said("what they call coldfront weather", 0), ["COLD-FRONT WEATHER"]).pieces.map((p) => p.words), ["what they call", "coldfront weather"]);
});

test("it needs its code before it's ready, and what's said isn't a change to it", () => {
  const g = (props: object) => ({ key: "custom", type: "custom" as const, props: { ...GRAPHICS.custom.defaults, ...props } });
  assert.equal(stateOf(g({ code: "" }), [], true), "waiting");
  assert.equal(stateOf(g({ code: "function draw() {}" }), [], true), "ready");
  assert.equal(signature("custom", g({ code: "x" }).props), signature("custom", g({ code: "x", heard: { text: "a", pieces: [] } }).props));
});
