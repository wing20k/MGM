import { test } from "node:test";
import assert from "node:assert/strict";
import { captionsInNotes, cleanAlt, pieceCaption, pieceWords, withDeckWords, withPieceCaption, wordsFor } from "../ui/deckWords";
import { besidePicture, mainPicture } from "../ui/beside";
import { withPicturesAdded } from "../ui/pictureLists";
import { readBeside, readScript, scriptLines } from "../ui/script";
import { joinedOptions, optionsFor, sameJoined, timedAt, timedEach } from "../ui/scriptGraphics";
import { freshSet, putBackCues, putGraphic, restarted } from "../ui/scriptSet";

test("alt text that says nothing isn't offered as a caption", () => {
  assert.equal(cleanAlt("A river\n\nDescription automatically generated with medium confidence"), "A river");
  for (const t of ["", "Visually searched image", "No alternative text description for this image", "river_03.PNG", "Picture 4", undefined]) assert.equal(cleanAlt(t), "", String(t));
  assert.equal(cleanAlt("Image of a  river"), "Image of a river");
});

test("notes give their credits, or all of them when they're short; a speaker's notes don't", () => {
  assert.deepEqual(captionsInNotes("7"), []);
  assert.deepEqual(captionsInNotes("Image: “The Bend” by Jo Field\n12"), ["“The Bend” by Jo Field"]);
  const long = "Here I want to talk for a while about the river and how it came to bend, and then about the people who lived beside it and what they made of it all in the end.";
  assert.deepEqual(captionsInNotes(long), []);
  assert.deepEqual(captionsInNotes(`${long}\nPhoto credit: Jo Field, CC BY 4.0`), ["Photo credit: Jo Field, CC BY 4.0"]);
  assert.deepEqual(wordsFor("The Bend", "The Bend"), [{ from: "alt", text: "The Bend" }]);
});

test("pictures from a deck keep what it says about them, and no caption until it's chosen", () => {
  const keys = { list: "slides", crops: "crops", captions: "captions" };
  const p = withPicturesAdded({}, keys, [{ url: "/a.png", crop: null, alt: "A river", notes: "Source: Jo Field" }, { url: "/b.png", crop: null }], false);
  assert.deepEqual(p.captions, [null, null]);
  assert.deepEqual(p.deckWords, { "/a.png": [{ from: "alt", text: "A river" }, { from: "notes", text: "Source: Jo Field" }] });
  assert.equal(withDeckWords(undefined, [{ url: "/b.png" }]), undefined);
});

test("a rebuilt picture's caption goes under it, on the frame, comes in with it, and comes off again", () => {
  const pic = { id: "p", name: "river", kind: "picture", src: "/a.png", about: "A river", x: 0.1, y: 0.1, w: 0.4, h: 0.88 };
  const props = { pieces: [pic], steps: [{ id: "s", piece: "p", move: "fly-in", at: 2 }], notes: "" };
  assert.equal(pieceWords(props)[0].words[0].text, "A river");
  const next = { ...props, ...withPieceCaption(props, "p", "A river") } as any;
  const cap = pieceCaption(next, pic as never)!;
  const made = next.pieces[0];
  assert.ok(cap.y >= made.y + made.h && cap.y + cap.h <= 0.98);
  assert.ok(Math.abs(made.w / made.h - pic.w / pic.h) < 1e-9);
  assert.deepEqual([next.steps[1].piece, next.steps[1].at], [cap.id, 2]);
  const off = { ...next, ...withPieceCaption(next, "p", "") } as any;
  assert.deepEqual([off.pieces.length, off.steps.length], [1, 1]);
});

const line = "Could you display the below quotations next to the image on Slide 4?";
const script = (s: string) => readScript(scriptLines(s))[0].cues;

test("a line asking for quotations beside a slide's image says how the next one goes", () => {
  assert.equal(readBeside(line), 4);
  assert.equal(readBeside("Show this quote beside slide 2"), 2);
  for (const t of ["Slide 2 with quotation", "Slide 3 and accompanying text for below discussion", "Slide 4: image of a river", "Display the below quotation"]) assert.equal(readBeside(t), null, t);
  // Only the next one, even when it says "quotations".
  const all = script(`[${line}]\nSome words.\n[Display: “Rivers bend as they go.” – Jo Field]\nMore words.\n[Display: “They always will.” – Jo Field]`);
  assert.deepEqual(all.map((c) => [c.kind, c.beside ?? null]), [["note", null], ["words", 4], ["words", null]]);
  assert.ok(all[0].spent);
  // Nothing after it to go beside: it's still its slide.
  assert.equal(script(`[${line}]\nOnly words.`)[0].kind, "slide");
});

const deck = { charts: [], slides: [{ n: 4, boxes: [], tables: [], pictures: 0.4, builds: false, diagrams: 0, realPictures: 1 }] } as never;
test("its words can be made beside a slide's picture: first if it's asked for, or as another way", () => {
  const cues = script(`[${line}]\n[Display: “Rivers bend as they go.” – Jo Field]`);
  assert.deepEqual([optionsFor(cues[1], deck)[0].key, optionsFor(cues[1], deck)[1].key], ["beside:4", "quote"]);
  const plain = script("[Display: “Rivers bend as they go.” – Jo Field]")[0];
  assert.equal(optionsFor(plain, deck, [4]).at(-1)!.key, "beside:4");
  assert.ok(!optionsFor(plain, deck, [9]).some((o) => o.key.startsWith("beside")));
});

test("a quotation beside a picture is on the frame, comes in as it's read and stays until it has been", () => {
  for (const [aspect, words] of [[0.5, "Rivers bend as they go."], [1.8, "Rivers bend as they go and so do we. ".repeat(12)]] as const) {
    const p = besidePicture({ url: "/a.png", name: "a", crop: null, aspect }, words, "Jo Field, Bends (1960), p. 12") as any;
    const [pic, quote, who] = p.pieces;
    assert.ok(Math.abs((pic.w * 16) / (pic.h * 9) - aspect) < 1e-6);
    assert.ok(pic.x + pic.w < quote.x && quote.y >= 0.04 && who.y >= quote.y + quote.h && who.y + who.h <= 1);
  }
  const said = "So then rivers bend as they go down to the sea and they always will do".split(" ").map((text, i) => ({ text, at: 20 + i, end: 20.9 + i }));
  const p = timedAt("rebuilt", { ...besidePicture({ url: "/a.png", name: "a", crop: null, aspect: 1 }, "Rivers bend as they go down to the sea and they always will do", "Jo Field"), fps: 25 }, { timeline: "t", fps: 25, at: 22, until: null, words: said });
  assert.ok(p.durationInSeconds >= 14, String(p.durationInSeconds));
});

test("a slide's picture that isn't decoration, the biggest", () => {
  const at = (w: number, decoration = false) => ({ decoration, place: { w, h: 0.5 } });
  assert.equal(mainPicture([at(0.2), at(0.4), at(0.9, true)])!.place!.w, 0.4);
});

test("starting a video again clears its cues only, keeps which graphics they were, and can be undone", () => {
  const mark = (cue: string) => ({ set: "s", cue, key: "quote" });
  let s: any = { ...freshSet("S", []), id: "s" };
  s = putGraphic(s, mark("a"), { type: "quote", props: { quote: "A", graphicId: "g1" } });
  s = putGraphic(s, mark("b"), { type: "quote", props: { quote: "B" } });
  s = { ...s, off: { a2: true }, sides: { a: "before" } };
  const next = restarted(s, ["a", "a2"]);
  assert.deepEqual([Object.keys(next.graphics), Object.keys(next.picks), next.sides, next.off, next.ids], [["b"], ["b"], {}, {}, { a: { quote: "g1" } }]);
  const back = putBackCues(next, s, ["a", "a2"]);
  assert.deepEqual([back.graphics, back.picks, back.sides, back.off], [s.graphics, s.picks, s.sides, s.off]);
});

test("a big picture can have a caption typed even if the deck says nothing; an icon isn't asked about", () => {
  const q = (id: string, w: number) => ({ id, name: id, kind: "picture", src: `/${id}.png`, x: 0.1, y: 0.1, w, h: w });
  assert.deepEqual(pieceWords({ pieces: [q("big", 0.5), q("icon", 0.1)] }).map((x) => x.piece.id), ["big"]);
});

const three = { charts: [], slides: [1, 2, 3].map((n) => ({ n, boxes: [], tables: [], pictures: 1, builds: false, diagrams: 0, realPictures: 1, alts: [`Bend ${n}`], notes: "" })) } as never;
test("slides joined are one graphic: their pictures any way, or the slides one after another", () => {
  const o = joinedOptions([1, 2, 3], three);
  assert.deepEqual(o.map((x) => x.key), ["joined:fullSlide:1-2-3", "joined:pictures:1-2-3", "joined:grid:1-2-3", "joined:carousel:1-2-3", "joined:slides:1-2-3"]);
  // Another added to a carousel: still a carousel.
  assert.equal(sameJoined("joined:carousel:1-2", o)!.key, "joined:carousel:1-2-3");
  assert.equal(sameJoined("rebuilt", o)!.key, "joined:fullSlide:1-2-3");
  assert.deepEqual(joinedOptions([1, 9], three), []);
});

test("joined slides' pictures each come when their slide does; asked for together, they share the time", () => {
  const when = { timeline: "t", fps: 25, at: 10, until: 40, words: [], each: [{ slide: 1, at: 10 }, { slide: 2, at: 16 }, { slide: 3, at: 26 }] };
  const one = timedEach("fullSlide", { slides: ["a", "b", "c"], slideSeconds: 8 }, when, [1, 2, 3]);
  assert.deepEqual([one.slideTimes, one.resolveAt.frame], [[6, 10, 8], Math.round(9.5 * 25)]);
  assert.deepEqual(timedEach("carousel", { images: ["a", "b", "c"], hold: 3, turn: 1 }, when, [1, 2, 3]).imageTimes, [5, 9, 8]);
  const row = timedEach("pictures", { pictures: ["a", "b", "c"], durationInSeconds: 8 }, when, [1, 2, 3]);
  assert.deepEqual([row.itemTimes, row.durationInSeconds], [{ "pic:1": { at: 6 }, "pic:2": { at: 16 } }, 24]);
  // Two on one slide share its time.
  assert.deepEqual(timedEach("fullSlide", { slides: ["a", "b", "c"], slideSeconds: 8 }, when, [1, 1, 2]).slideTimes, [3, 3, 8]);
  // Several on the last slide each get long enough to be seen.
  assert.deepEqual(timedEach("fullSlide", { slides: ["a", "b", "c", "d"], slideSeconds: 8 }, { ...when, until: null }, [1, 2, 2, 2]).slideTimes, [6, 4, 4, 4]);
  const together = timedEach("fullSlide", { slides: ["a", "b", "c"], slideSeconds: 8 }, { ...when, until: 25, each: when.each.map((e) => ({ ...e, at: 10 })) }, [1, 2, 3]);
  assert.deepEqual([together.slideTimes, together.slideSeconds], [undefined, 5]);
});
