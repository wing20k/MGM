import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { filesIn, pathIn, takePicture } from "../lib/scriptFiles.mjs";
import { soundArgs } from "../lib/renderer.mjs";
import { clipPlan } from "../src/mgm/clipPlan.mjs";
import { clipLevels, packLevels, unpackLevels } from "../src/mgm/meter.mjs";
import { clipLayout } from "../src/mgm/clipCard";
import { readScript, scriptLines } from "../ui/script";
import { placeCue, quietFrom, spokenOf, alignWords } from "../ui/scriptAlign";
import { cueCaption, cueNumbers, filesFor, lookedAgain, pictureOf, type ScriptFile } from "../ui/scriptFiles";
import { NOTHING, optionsFor, timedAt } from "../ui/scriptGraphics";

const pic = (name: string): ScriptFile => ({ name, kind: "picture", url: `/uploads/${name}` });
const cueOf = (raw: string) => readScript(scriptLines(`Some words that are said first.\n[${raw}]\nAnd some more after them.`))[0].cues[0];
const names = (raw: string, files: ScriptFile[]) => filesFor(cueOf(raw), files).files.map((f) => f.name);

test("a cue's picture number, the later one when one replaces another", () => {
  assert.deepEqual(cueNumbers('SHOW IMAGE 6.1.1 ON SCREEN WITH CAPTION "Built in 1951"'), ["6.1.1"]);
  assert.deepEqual(cueNumbers('REPLACE IMAGE 6.1.1 WITH 6.1.2, ADD CAPTION: "From 1960"'), ["6.1.2"]);
  assert.deepEqual(cueNumbers("Replace image 2 with image 3"), ["3"]);
  assert.deepEqual(cueNumbers("Show images 4, 5 and 6"), ["4", "5", "6"]);
  assert.deepEqual(cueNumbers("Show an image of the harbour"), []);
});

test("its caption, quotation marks inside it and all", () => {
  assert.equal(cueCaption('SHOW IMAGE 6.1.1 ON SCREEN WITH CAPTION "The “old” harbour"'), "The “old” harbour");
  assert.equal(cueCaption("Image 3. Caption: The harbour at dawn"), "The harbour at dawn");
  assert.equal(cueCaption("Show image 3"), "");
});

test("a picture is found by its number however the file writes it", () => {
  for (const f of ["6.1.1.jpg", "Image 6.1.1.png", "Fig 6-1-1.jpg", "images/06_01_01 (1).jpg", "AB1234-6.1.1.jpg", "Image 6.1.1 harbour.jpg"])
    assert.deepEqual(names("SHOW IMAGE 6.1.1", [pic("6.1.2.jpg"), pic("6.1.jpg"), pic("6.1.11.jpg"), pic(f)]), [f], f);
  assert.deepEqual(names("Show images 1 and 2", [pic("1.jpg"), pic("2.jpg"), pic("12.jpg")]), ["1.jpg", "2.jpg"]);
});

test("two with the number, or none: the editor chooses", () => {
  const two = filesFor(cueOf("SHOW IMAGE 6.1.1"), [pic("6.1.1.jpg"), pic("6.1.1 wide.jpg")]);
  assert.deepEqual([two.files.length, two.like.length], [0, 2]);
  assert.deepEqual(filesFor(cueOf("SHOW IMAGE 9"), [pic("6.1.1.jpg")]).files, []);
  assert.deepEqual(filesFor(cueOf("SHOW IMAGE 9"), [pic("6.1.1.jpg")], ["6.1.1.jpg"]).files.length, 1);
});

test("or by its name, if only one fits", () => {
  const files = [pic("harbour portrait.jpg"), pic("lighthouse.jpg"), pic("market square.jpg")];
  assert.deepEqual(names("Show an image of the harbour", files), ["harbour portrait.jpg"]);
  assert.deepEqual(names("Show an image of a river", files), []);
  const both = filesFor(cueOf("Show a photo of the harbour"), [...files, pic("harbour at night.jpg")]);
  assert.equal(both.files.length, 0);
  assert.equal(both.like.length, 2);
});

test("a slide with no deck can be a picture of it", () => {
  const files = [pic("Slide 3.jpg"), pic("Slide 13.jpg"), pic("Slide 30.jpg")];
  const cue = readScript(scriptLines("Words.\n[Slide 3]\nWords."))[0].cues[0];
  assert.deepEqual(filesFor(cue, files).files.map((f) => f.name), ["Slide 3.jpg"]);
  assert.deepEqual(filesFor(cue, [pic("Lecture.003.jpeg"), pic("Lecture.013.jpeg")]).files.map((f) => f.name), ["Lecture.003.jpeg"]);
  assert.deepEqual(filesFor(cue, [pic("3.png"), pic("30.png")]).files.map((f) => f.name), ["3.png"]);
  const o = optionsFor(cue, null, [], { found: filesFor(cue, files), files, near: [] });
  assert.equal(o[0].kind, "files");
});

test("pictures from files: the caption goes with one, and words can go beside one", () => {
  const cue = cueOf('SHOW IMAGE 2 WITH CAPTION "The harbour"');
  const files = [pic("2.jpg")];
  const o = optionsFor(cue, null, [], { found: filesFor(cue, files), files, near: [] })[0];
  assert.ok(o.kind === "files" && o.pics[0].caption === "The harbour");
  const words = cueOf("Display: “The harbour was built in a single year, and has stood since”");
  assert.ok(optionsFor(words, null, [], { found: { files: [], like: [] }, files, near: files }).some((x) => x.kind === "fileBeside"));
});

const clip: ScriptFile = { name: "Song of the Harbour (1).mp4", kind: "video", still: "/uploads/still.png", sound: { url: "/uploads/a.m4a", seconds: 13, levels: "0z" } };

test("a clip to play is found by its name, and one from the web stays a note", () => {
  const cue = cueOf('Cut away play "Song Of The Harbour" audio clip rather than me reading the words below');
  assert.equal(cue.kind, "clip");
  assert.equal(cue.readOut, true);
  assert.deepEqual(filesFor(cue, [clip, pic("harbour.jpg")]).files, [clip]);
  assert.equal(cueOf("Play this video clip https://example.com/watch").kind, "note");
  const o = optionsFor(cue, null, [], { found: filesFor(cue, [clip]), files: [clip], near: [] });
  assert.deepEqual(o.map((x) => x.key.split(":")[0]), ["clip", "footage", NOTHING]);
  assert.equal(optionsFor(cue, null, [], { found: { files: [{ ...clip, moves: true }], like: [] }, files: [clip], near: [] })[0].kind, "footage");
  const own = pic("Song of the harbour.jpg");
  assert.equal(pictureOf(clip, [own]), own);
});

test("a clip goes where the words before it end, and says how long it's quiet there", () => {
  const v = readScript(scriptLines("one two three four\n[Play the harbour audio clip]\nfive six seven eight"))[0];
  const words = "one two three four five six seven eight".split(" ").map((text, i) => ({ text, at: i < 4 ? i : i + 2, end: (i < 4 ? i : i + 2) + 0.5 }));
  const said = spokenOf(words);
  const at = placeCue(v.cues[0], alignWords(v.spoken, said.words), said, words).at!;
  assert.equal(at, 3.5);
  assert.equal(quietFrom(at, words), 2.5);
  const timed = timedAt("clip", { sound: clip.sound, durationInSeconds: 8, animation: "inOut" }, { timeline: "t", fps: 30, at, until: null, words });
  assert.equal(timed.resolveAt.frame, 105);
  assert.equal(timed.durationInSeconds, 14);
});

test("a clip card's plan: its way in, the part chosen, its way out", () => {
  const sound = { seconds: 20 };
  assert.deepEqual(clipPlan({ sound, animation: "inOut" }), { at: 0.5, from: 0, long: 20, out: 0.5, needs: 21 });
  assert.equal(clipPlan({ sound, soundFrom: 5, soundFor: 4, animation: "none" }).needs, 4);
  assert.equal(clipPlan({ sound, soundFrom: 18, soundFor: 9, animation: "none" }).long, 2);
  assert.equal(clipPlan({}).needs, 0);
});

test("its sound in the export is as long as the video, and eased if it's cut short", () => {
  const args = soundArgs({ file: "/a.wav", at: 0.5, from: 2, long: 10 }, 6, "prores");
  assert.equal(args[args.indexOf("-ss") + 1], "2");
  assert.equal(args[args.indexOf("-t") + 1], "5.500");
  assert.match(args[args.indexOf("-af") + 1], /st=5\.100:d=0\.400,adelay=500\|500,apad/);
  assert.equal(args.at(-1), "6.000000");
});

test("levels are kept as letters", () => {
  assert.deepEqual(unpackLevels(packLevels([0, 1])), [0, 1]);
  assert.ok(Math.abs(unpackLevels(packLevels([0.5]))[0] - 0.5) < 0.01);
});

test("everything on a clip card stays in its area", () => {
  const area = { width: 1603, height: 894, u: 1 };
  const base = { fps: 30, durationInSeconds: 8, textScale: 1, assetBase: "", colour: "midnight", backgroundStyle: "gradient" } as const;
  for (const arrange of ["beside", "under"] as const)
    for (const pictures of [[], ["/uploads/a.png"]])
      for (const title of ["", "Song", "A very long title for a song about a harbour that goes on and on for several lines"])
        for (const natural of [{ w: 1080, h: 1080 }, { w: 1920, h: 1080 }, { w: 600, h: 1800 }]) {
          const l = clipLayout({ ...base, arrange, pictures, title, detail: title && "Someone, 1951" } as never, natural, area);
          const bottom = l.meter ? l.meter.y + l.meter.height : l.top + l.titleH + l.underH;
          assert.ok(l.top >= -1 && bottom <= area.height + 1, `${arrange} ${pictures.length} ${title.length} ${natural.w}: ${l.top} to ${bottom}`);
          if (l.pic) assert.ok(l.pic.x >= -1 && l.pic.y >= -1 && l.pic.x + l.pic.w <= area.width + 1);
        }
});

test("the folder: its pictures and clips, one folder down, and nothing outside it", async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "mgm-files-"));
  try {
    await fsp.mkdir(path.join(dir, "script/images"), { recursive: true });
    await fsp.mkdir(path.join(dir, "up"));
    for (const f of ["outside.jpg", "script/2.jpg", "script/10.jpg", "script/a.wav", "script/notes.docx", "script/.hidden.jpg", "script/images/1.png"]) await fsp.writeFile(path.join(dir, f), f);
    const folder = path.join(dir, "script");
    assert.deepEqual((await filesIn(folder)).map((f: ScriptFile) => f.name), ["2.jpg", "10.jpg", "a.wav", "images/1.png"]);
    assert.equal(pathIn(folder, "../outside.jpg"), null);
    assert.equal(pathIn(folder, "notes.docx"), null);
    assert.equal(pathIn(folder, "images/1.png"), path.join(folder, "images/1.png"));
    const url = await takePicture(path.join(folder, "2.jpg"), path.join(dir, "up"));
    assert.match(url, /^\/uploads\/[a-f0-9]{12}\.jpg$/);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test("looking again keeps what was dropped in, and takes the folder's afresh", () => {
  const was: ScriptFile[] = [pic("1.jpg"), { ...pic("dropped/x.jpg"), path: null }, pic("gone.jpg")];
  const now = lookedAgain([{ name: "1.jpg", kind: "picture" }], was);
  assert.deepEqual(now.map((f) => [f.name, !!f.url]), [["1.jpg", false], ["dropped/x.jpg", true]]);
});

test("a clip's meter moves however loud it is", () => {
  const rate = 8000;
  const tone = (loud: number) => Float32Array.from({ length: rate * 4 }, (_, i) => Math.sin(i / 3) * loud * (0.4 + 0.6 * Math.abs(Math.sin(i / 2500))));
  for (const loud of [0.02, 1]) {
    const levels = clipLevels(tone(loud), rate, 30);
    const spread = [...levels].sort((a, b) => a - b);
    assert.ok(spread[Math.floor(levels.length * 0.9)] - spread[Math.floor(levels.length * 0.1)] > 0.3, `${loud}`);
    assert.ok(levels.filter((v) => v > 0.98).length < levels.length / 3);
  }
  assert.deepEqual([...new Set(clipLevels(new Float32Array(8000), rate, 30))], [0]);
});
