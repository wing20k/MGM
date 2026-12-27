// Reading a script, lining it up with what's said, and timing its graphics (22 Dec 2026). Made-up words throughout.
import { test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { docxParagraphs, readDocx } from "../lib/docx.mjs";
import { readCue, readScript, scriptLines } from "../ui/script";
import { alignWords, coverage, placeCue, spokenOf } from "../ui/scriptAlign";
import { linesInTurn, optionsFor, timedAt } from "../ui/scriptGraphics";
import { markerTargets, saidTimes } from "../ui/ResolveMarkers";

const p = (text: string, more = "") => `<w:p><w:pPr>${more}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;

test("a Word document's paragraphs: lists, entities, no deletions, comments' text or hidden words", async () => {
  const xml = `<w:body>${p("Bread &amp; butter")}${p("First point", "<w:numPr><w:ilvl/></w:numPr>")}<w:p/><w:p><w:r><w:t>One</w:t></w:r><w:del w:id="1"><w:r><w:t>gone</w:t></w:r></w:del><w:r><w:br/><w:t>Two</w:t></w:r><w:r><w:rPr><w:vanish/></w:rPr><w:t>hidden</w:t></w:r></w:p></w:body>`;
  assert.deepEqual(docxParagraphs(xml), [
    { text: "Bread & butter", bullet: false },
    { text: "First point", bullet: true },
    { text: "", bullet: false },
    { text: "One", bullet: false },
    { text: "Two", bullet: false },
  ]);
  const zip = new JSZip();
  zip.file("word/document.xml", xml);
  assert.equal((await readDocx(await zip.generateAsync({ type: "nodebuffer" }))).length, 5);
  await assert.rejects(readDocx(Buffer.from("not a zip")), /Word document/);
});

test("what each way of writing a cue asks for", () => {
  assert.equal(readCue("SLIDE 12").slide, 12);
  assert.equal(readCue("Slide 3: a map of the harbour").kind, "slide");
  assert.deepEqual(readCue("Display: “Rivers keep “old” habits.” – Jo Field, “Water,” in Notes (Press, 2020), p. 4."), {
    kind: "words",
    words: "Rivers keep “old” habits.",
    source: "Jo Field, “Water,” in Notes (Press, 2020), p. 4",
  });
  assert.equal(readCue("Display question on screen: “But why do rivers bend?”").words, "But why do rivers bend?");
  assert.equal(readCue("Display on screen: “What bends? And below: “What stays?”").words, "What bends?\nWhat stays?");
  assert.equal(readCue("SHOW IMAGE 2.1 WITH CAPTION “A river”").kind, "picture");
  assert.equal(readCue("TAKE 2.1 OFF SCREEN").kind, "off");
  assert.equal(readCue("Cut away to play the audio clip").kind, "clip");
  assert.equal(readCue("Could we have a graphic to illustrate this?").kind, "request");
  assert.equal(readCue("Show the clip: https://example.com/a").kind, "note");
});

const SCRIPT = `Lecture 1: Rivers
Hello and welcome to this first talk about rivers and the land they cross. [Slide 1]
Water always looks for the lowest place it can reach, and it is patient about getting there.
[Show this list, each as I speak]
• Speed on the outside of the bend
• Silt on the inside of the bend
“The river […] remembers,” as one keeper put it [Sam's] long ago.
Lecture 2: Lakes
[Slide 1: a lake]
Lakes are slower things and they hold on to what they are given for a long time.
Slide 2
Next we turn to the way the wind stirs the water from the top to the bottom.`;

test("a script's videos and cues, bare slide lines too, and brackets in quotations left alone", () => {
  const [a, b] = readScript(scriptLines(SCRIPT));
  assert.deepEqual([a.name, b.name], ["Lecture 1: Rivers", "Lecture 2: Lakes"]);
  assert.deepEqual(a.cues.map((c) => c.kind), ["slide", "list"]);
  assert.deepEqual(a.cues[1].items, ["Speed on the outside of the bend", "Silt on the inside of the bend"]);
  assert.deepEqual(b.cues.map((c) => c.slide), [1, 2]);
  assert.ok(!a.spoken.includes("slide"));
});

test("the editor can split a video and join two", () => {
  const lines = scriptLines(SCRIPT);
  const slide2 = lines.findIndex((l) => l.text === "Slide 2");
  const split = readScript(lines, { splits: [slide2] });
  assert.equal(split.length, 3);
  assert.deepEqual(split[2].cues.map((c) => c.slide), [2]);
  const joined = readScript(lines, { joins: [split[1].line] });
  assert.equal(joined.length, 1);
  assert.equal(joined[0].cues.length, 4);
});

const say = (text: string, from = 0, gap = 0.4) => text.split(/\s+/).map((t, i) => ({ at: from + i * gap, end: from + i * gap + 0.3, text: t }));

test("a cue's time is its next word said, or its paragraph's start; none if it isn't on the timeline yet", () => {
  const [, lakes] = readScript(scriptLines(SCRIPT));
  const words = say("Lakes are slower things and they hold on to what they are given for a long time.", 10);
  const said = spokenOf(words);
  const map = alignWords(lakes.spoken, said.words);
  assert.equal(placeCue(lakes.cues[0], map, said, words).at, 10);
  // The second cue's words aren't there: it follows what came before.
  assert.ok(placeCue(lakes.cues[1], map, said, words).at! >= words.at(-1)!.at);
  assert.equal(placeCue(lakes.cues[1], map, said, words, [], "before").at, 10);
  const none = spokenOf(say("Something else entirely is being talked about here today"));
  assert.equal(placeCue(lakes.cues[0], alignWords(lakes.spoken, none.words), none, []).at, null);
});

test("retakes: the last whole take is used, and a broken one before it isn't mixed in", () => {
  const script = "the river bends because the water on the outside moves faster than the water inside".split(" ");
  const take = "the river bends because the water on the outside";
  const said = `${take} sorry again ${script.join(" ")}`.split(" ");
  const map = alignWords(script, said);
  assert.equal(map[0], take.split(" ").length + 2);
  assert.equal(coverage(map, said.length).script, 1);
  const twice = [...script, ...script];
  assert.equal(alignWords(script, twice)[0], script.length);
});

const slide = (n: number, title: string, body: string[], realPictures = 0) => ({
  n, tables: [], pictures: 0, builds: false, diagrams: 0, realPictures,
  boxes: [{ x: 0, y: 0.05, w: 1, h: 0.1, title: true, paras: [{ text: title, level: 0, bullet: null }] }, ...(body.length ? [{ x: 0, y: 0.3, w: 1, h: 0.5, title: false, paras: body.map((text) => ({ text, level: 0, bullet: true })) }] : [])],
});
const cue = (raw: string) => readScript(scriptLines(`Some words first\n[${raw}]\nand more after`))[0].cues[0];

test("a few short points start as a side panel; longer slides, or ones with a picture, full screen", () => {
  const deck = { charts: [], slides: [slide(1, "Title", []), slide(2, "Bends", ["Fast outside", "Slow inside"]), slide(3, "Bends", ["One", "Two", "Three", "Four", "Five"]), slide(4, "Bends", ["Fast outside", "Slow inside"], 1)] };
  const first = (n: number) => optionsFor(cue(`Slide ${n}`), deck as never)[0]?.key;
  assert.deepEqual([2, 3, 4].map(first), ["sidePanel", "rebuilt", "rebuilt"]);
  assert.equal(first(9), undefined);
  assert.equal(optionsFor(cue("Display: “Rivers bend.” – Jo Field"), null)[0].key, "quote");
  assert.equal(optionsFor(cue("Cut away to play the audio clip"), null).length, 0);
});

test("a slide with several pictures can be them alone: one at a time, side by side or a carousel, sharing its time", () => {
  const deck = { charts: [], slides: [slide(1, "Beds", ["Sand", "Clay"], 4), slide(2, "Beds", [], 1)] };
  const keys = (n: number) => optionsFor(cue(`Slide ${n}`), deck as never).map((o) => o.key);
  assert.deepEqual(keys(1).filter((k) => k.startsWith("pictures:")), ["pictures:fullSlide", "pictures:pictures", "pictures:grid", "pictures:carousel"]);
  assert.ok(keys(1).includes("sidePanel"));
  assert.deepEqual(keys(2).filter((k) => k.startsWith("pictures:")), ["pictures:fullSlide"]);
  const when = { timeline: "t", fps: 25, at: 10, until: 30, words: [] };
  assert.equal(timedAt("fullSlide", { slides: ["a", "b", "c", "d"], slideSeconds: 8 }, when).slideSeconds, 5);
  assert.equal(timedAt("carousel", { images: ["a", "b", "c", "d"], hold: 8, turn: 1 }, when).hold, 4);
  assert.equal(timedAt("fullSlide", { slides: ["a"], slideSeconds: 8 }, when).slideSeconds, 8);
});

test("an opened graphic goes in at its place, its bullets where they're said, gone when the next comes", () => {
  const words = say("First comes the current then a while later we find the pebbles and the end", 100, 1);
  const next = timedAt("sidePanel", { heading: "Beds", bullets: ["Current", "Pebbles"], durationInSeconds: 60, fps: 25 }, { timeline: "t", fps: 25, at: 100, until: 114, words });
  assert.deepEqual([next.resolveAt.timeline, next.resolveAt.frame], ["t", Math.round(99.5 * 25)]);
  assert.equal(next.itemTimes["bullet:0"].at, 3.5);
  assert.equal(next.itemTimes["bullet:1"].at, 11.5);
  assert.equal(next.durationInSeconds, 14);
  // A quotation stays long enough to be read out.
  const quote = timedAt("quote", { quote: "word ".repeat(50), durationInSeconds: 8 }, { timeline: "t", fps: 25, at: 10, until: null, words: [] });
  assert.equal(quote.durationInSeconds, 19.3);
});

test("a rebuilt slide's list comes in a line at a time, each found by its own words", () => {
  const pieces = [{ id: "a", name: "list", kind: "text", text: "Current\n\nPebbles", x: 0, y: 0, w: 1, h: 1 }];
  const steps = linesInTurn(pieces as never);
  assert.equal(steps.length, 1);
  const props = { pieces, steps, durationInSeconds: 8 };
  const said = saidTimes("rebuilt", props, markerTargets("rebuilt", props)!, say("First comes the current then a while later we find the pebbles", 0, 1));
  assert.deepEqual(said.times.map((t) => t.at + said.shift), [3, 11]);
});

test("questions in one cue build up as each is asked, and stay until the last has been", () => {
  const o = optionsFor(cue("Display: What makes a river bend? What does the bend carry away with it when it floods?"), null)[0] as any;
  assert.deepEqual([o.key, o.patch.text, o.patch.more.map((m: any) => m.text), o.patch.arrange], ["framed", "What makes a river bend?", ["What does the bend carry away with it when it floods?"], "stacked"]);
  const words = say("What makes a river bend? So first. What does the bend carry away with it when it floods? Now then", 40, 1);
  const p = timedAt("framed", { ...o.patch, durationInSeconds: 8 }, { timeline: "t", fps: 25, at: 40, until: 90, words });
  assert.equal(p.resolveAt.frame, Math.round(39.5 * 25));
  assert.equal(p.more[0].at, 7.2); // said 7.5 s in, on screen just before
  assert.ok(p.durationInSeconds > 17.5 + 1 && p.durationInSeconds < 22, String(p.durationInSeconds));
});

test("a slide with a quotation comes in as it's read out, before its cue, and stays until it has been", () => {
  const lines = ["“A river never bends the same way twice in any one valley.”", "– Jo Field, Bends (1960), p. 12"];
  const script = readScript(scriptLines(`He made a remark about water.\n${lines.join(" ")}\n[Slide 2]\nThe crowd laughed at that and then moved on to lunch.`))[0];
  const words = say("He made a remark about water. A river never bends the same way twice in any one valley. The crowd laughed at that and then moved on to lunch.", 10, 1);
  const spoken = spokenOf(words);
  const map = alignWords(script.spoken, spoken.words);
  assert.equal(placeCue(script.cues[0], map, spoken, words, [], undefined, lines).at, 16);
  const pieces = [{ id: "a", name: "text", kind: "text", text: lines.join("\n"), x: 0, y: 0, w: 1, h: 1 }];
  const p = timedAt("rebuilt", { pieces, steps: linesInTurn(pieces as never), durationInSeconds: 5, fps: 25 }, { timeline: "t", fps: 25, at: 16, until: 60, words });
  assert.ok(p.durationInSeconds >= words.find((w) => w.text === "valley.")!.end - 15.5 + 1, String(p.durationInSeconds)); // half a second, then its way out
});
