// How long a graphic timed by itself stays up: ui/stays.ts, and where timedAt uses it.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { linesInTurn, optionsFor, timedAt } from "../ui/scriptGraphics";
import { movedTo } from "../ui/scriptSet";
import { goesAt, pictureGoesAt, sentenceEnds, strayMatch } from "../ui/stays";

/** Words a second apart from `from`, each 0.4 s long. */
const say = (text: string, from = 0) => text.split(" ").map((t, i) => ({ text: t, at: from + i, end: from + i + 0.4 }));
const when = (at: number, words: ReturnType<typeof say>, until: number | null = null) => ({ timeline: "t", fps: 30, at, until, words, exact: true });
const filler = (n: number) => Array.from({ length: n }, (_, i) => `so${i}`).join(" ");
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.06, `${a}, not ${b}`);

describe("when it goes", () => {
  test("half a second after the last word that's read out", () => near(goesAt([{ text: "One two", at: 0 }], [{ text: "One two", until: 9 }], say(filler(30))), 9.5));
  test("once the rest can be read, one line after another as each comes in", () => {
    near(goesAt([{ text: "a b c d e f", at: 0 }, { text: "g h i", at: 10 }], [], []), 13); // 10 + 1 + 2 to spare
    near(goesAt([{ text: "a b c d e f g h i j k l", at: 0 }, { text: "m n o", at: 1 }], [], []), 7);
    near(goesAt([{ text: "Beds", at: 0 }], [], []), 5);
  });
  test("then at the end of a sentence, if one ends soon enough", () => {
    const lines = [{ text: "a b c d e f g h i j k l", at: 0 }]; // read by 6
    near(goesAt(lines, [], say(`${filler(8)} end. ${filler(20)}`)), 8.9);
    near(goesAt(lines, [], say(`${filler(18)} end. ${filler(20)}`)), 6);
  });
  test("a source isn't read, and a line up while others are read out has had its time", () => {
    const read = [{ text: "A long quotation", until: 20 }];
    near(goesAt([{ text: "A long quotation", at: 0 }, { text: "– Jo Field, Bends (1960), p. 12", at: 0 }], read, []), 20.5);
    const quoted = "“A long quotation.”";
    near(goesAt([{ text: quoted, at: 0 }, { text: "- Jo Field, quoted in Bends 19, no. 2 (1960): 175. https://a.org/1.", at: 12 }], [{ text: quoted, until: 20 }], []), 20.5);
    near(goesAt([{ text: "- Sand and silt and clay", at: 0 }, { text: "- a b c d e f g h i j k l", at: 0 }], [], []), 7.67);
    near(goesAt([{ text: "Rivers", at: 0 }, { text: "A long quotation", at: 1 }], read, []), 20.5);
  });
  test("no sooner than it's told", () => near(goesAt([{ text: "One", at: 0 }], [{ text: "One", until: 2 }], [], 6), 6));
  test("pauses stand in for full stops when there are none", () => {
    const words = [...say("one two", 0), ...say("three four", 5)];
    assert.deepEqual(sentenceEnds(words), [1.4, 6.4]);
    assert.deepEqual(sentenceEnds(say("one two. three")), [1.4]);
  });
  test("a picture goes at the first sentence end from 5 to 10 seconds", () => {
    near(pictureGoesAt(say(`a b. ${filler(4)} end. ${filler(3)} end.`))!, 6.9);
    assert.equal(pictureGoesAt(say(`a b. ${filler(12)} end.`)), null);
    assert.equal(pictureGoesAt([]), null);
  });
  test("the only match of several, a long way in, is a stray unless it's read out", () => {
    assert.equal(strayMatch([{ at: 144 }, null, null]), true);
    assert.equal(strayMatch([{ at: 12 }, null, null]), false);
    assert.equal(strayMatch([{ at: 144 }, { at: 150 }, null]), false);
    assert.equal(strayMatch([{ at: 144 }, null]), false);
    assert.equal(strayMatch([{ at: 144, end: 150 }, null, null]), false);
  });
});

describe("a graphic from a script", () => {
  const list = "Granite cliffs erode slowly over many thousands of years\nSandstone wears away faster in heavy winter storms\nBeaches shift along the coast with every tide";
  const rebuilt = () => {
    const pieces = [{ id: "a", name: "text", kind: "text", text: list, x: 0, y: 0, w: 1, h: 1 }];
    return { pieces, steps: linesInTurn(pieces as never), durationInSeconds: 5, fps: 30 };
  };
  test("a rebuilt slide nobody reads out has time to be read", () => {
    const p = timedAt("rebuilt", rebuilt(), when(10, []));
    assert.ok(p.durationInSeconds > 24 / 3 + 2 && p.durationInSeconds < 13, String(p.durationInSeconds));
  });
  test("a point said once, minutes later, doesn't hold the slide up", () => {
    const words = say(`${filler(100)} sandstone wears away here. ${filler(20)}`, 10);
    const p = timedAt("rebuilt", rebuilt(), when(10, words));
    assert.ok(p.durationInSeconds < 25, String(p.durationInSeconds));
  });
  test("the next one still cuts it short", () => assert.ok(timedAt("rebuilt", rebuilt(), when(10, [], 18)).durationInSeconds <= 7.5));
  test("the last bullet can be read, even if it comes in late", () => {
    const words = say(`granite cliffs erode slowly ${filler(20)} sandstone wears away ${filler(20)} beaches shift along the coast ${filler(20)}`, 10);
    const p = timedAt("sidePanel", { heading: "Coasts", bullets: list.split("\n"), durationInSeconds: 10, fps: 30 }, when(10, words));
    const last = p.itemTimes["bullet:2"].at;
    assert.ok(p.durationInSeconds >= last + 8 / 3 + 2, `${last} ${p.durationInSeconds}`);
  });
  test("a slide's picture knows its words, all of them, and stays for them", () => {
    const paras = list.split("\n").map((text) => ({ text, level: 0, bullet: true }));
    const deck = { charts: [], slides: [{ n: 1, boxes: [{ title: true, paras: [{ text: "Coasts", level: 0, bullet: null }] }, { title: false, paras }], tables: [], pictures: 0, builds: false, diagrams: 0 }] };
    const cue = { id: "c", kind: "slide", slide: 1, raw: "Slide 1", line: 1, pos: 0, from: 0, inline: false };
    const o = optionsFor(cue as never, deck as never).find((x) => x.key === "fullSlide") as { words?: string };
    assert.equal(o.words, `Coasts\n${list}`);
    const p = timedAt("fullSlide", { slides: ["/a.png"], slideWords: [o.words], slideSeconds: 8 }, when(10, []));
    assert.ok(p.slideSeconds > 10 && p.slideSeconds < 12, String(p.slideSeconds));
    assert.equal(timedAt("fullSlide", { slides: ["/a.png"], slideSeconds: 8 }, when(10, [])).slideSeconds, 8);
  });
  test("texts, quotes and answers that come in later are up long enough", () => {
    const text = (p: object) => timedAt("framed", { kind: "statement", text: "Rivers bend", durationInSeconds: 8, ...p }, when(10, [])).durationInSeconds;
    assert.ok(text({ more: [{ text: "Silt settles" }, { text: "Banks move" }] }) >= 7.5);
    assert.ok(text({ kind: "question", detail: "Water that runs to the sea", detailDelay: 8 }) >= 12);
    assert.ok(timedAt("quote", { quote: "Rivers bend", more: [{ quote: "Silt settles" }, { quote: "Banks move" }] }, when(10, [])).durationInSeconds >= 7.5);
    // Words its kind doesn't show aren't there to read.
    assert.equal(text({ detail: filler(40), eyebrow: filler(40) }), text({}));
    assert.equal(timedAt("quote", { quote: "", durationInSeconds: 8 }, when(10, [])).durationInSeconds, 8);
  });
  test("a slide with no title has its first line listened for too", () => {
    const words = say(`${filler(15)} granite cliffs erode slowly ${filler(20)}`, 10);
    const long = (first: string) => timedAt("fullSlide", { slides: ["/a.png"], slideWords: [`${first}\nGranite cliffs erode slowly`], slideSeconds: 8 }, when(10, words)).slideSeconds;
    assert.ok(long("") > 15, String(long("")));
    assert.equal(long(""), long("Coasts"));
  });
  test("tables and charts keep the length they had", () => {
    for (const type of ["table", "stats", "chart"] as const) assert.equal(timedAt(type, { durationInSeconds: 12, fps: 30 }, when(10, [])).durationInSeconds, 12);
  });
  test("one with a place already is only moved: times read back from markers stay as they are", () => {
    const words = say(`${filler(40)} end.`, 10);
    const props = { ...rebuilt(), durationInSeconds: 37.4, resolveAt: { timeline: "t", frame: 300 }, fromScript: { set: "s", cue: "c", key: "rebuilt", at: 10, exact: true } };
    const now = movedTo({ key: "rebuilt", type: "rebuilt", props }, when(14, words)).props;
    assert.deepEqual([now.durationInSeconds, now.steps, now.resolveAt.frame], [37.4, props.steps, 420]);
  });
});
