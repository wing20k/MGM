// Words with several paragraphs in the Slide Rebuilder (10 Dec 2026): a step that takes them one
// line at a time, and splitting them into a piece per line (src/mgm/rebuilt.tsx).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { canGoByLine, lineTimes, pieceText, piecesAt, type RebuiltProps, sharedSizes, splitLines, stepDuration, stepsEnd, type Step, wordLines } from "../src/mgm/rebuilt";
import { readPlan } from "../ui/chatbot";

const LIST = "clear – short words, one idea a line;\nsteady – nothing moves without a reason;\ntimed – each line arrives as the speaker reaches it, not before and not long after;\ncalm – fades and small moves suit a lecture better than big effects.\n";
const words = { id: "w", name: "words", kind: "text" as const, text: LIST, x: 0.05, y: 0.25, w: 0.5, h: 0.6 };
const picture = { id: "pic", name: "picture", kind: "picture" as const, src: "/a.png", x: 0.6, y: 0.2, w: 0.35, h: 0.6 };
const slide = (steps: Step[], extra: Partial<RebuiltProps> = {}): RebuiltProps => ({ colour: "navy", textScale: 1, pieces: [picture, words], steps, ...extra }) as RebuiltProps;
const linesAt = (p: RebuiltProps, t: number) => piecesAt(p, t).find((x) => x.piece.id === "w")!;
let n = 0;
const newId = () => `n${++n}`;

describe("one line at a time", () => {
  test("its lines are the paragraphs with words, and it's for words with two or more", () => {
    assert.deepEqual(wordLines(words), [0, 1, 2, 3]);
    assert.equal(canGoByLine(words, "fade-in"), true);
    assert.equal(canGoByLine(words, "pulse"), true);
    assert.equal(canGoByLine(words, "move"), false);
    assert.equal(canGoByLine({ ...words, text: "one line\n\n" }, "fade-in"), false);
    assert.equal(canGoByLine(picture, "fade-in"), false);
  });

  test("each line fades in a gap after the one before, while the box stays where it is", () => {
    const p = slide([{ id: "s", piece: "w", move: "fade-in", at: 1, byLine: true }]);
    const before = linesAt(p, 0.5);
    assert.equal(before.st.o, 1, "the piece itself is there; its lines aren't");
    assert.deepEqual(before.lines!.map((l) => l.o), [0, 0, 0, 0]);
    const mid = linesAt(p, 3.3).lines!;
    assert.equal(mid[0].o, 1);
    assert.equal(mid[1].o, 1);
    assert.ok(mid[2].o > 0 && mid[2].o < 1, "the third is fading in");
    assert.equal(mid[3].o, 0);
    for (const l of mid) assert.equal(l.dx, 0);
    assert.deepEqual(linesAt(p, 9).lines!.map((l) => l.o), [1, 1, 1, 1]);
  });

  test("a line flying in comes from off the frame, and lands where it sits", () => {
    const p = slide([{ id: "s", piece: "w", move: "fly-in", at: 0, byLine: true, from: "left" }]);
    const start = linesAt(p, 0).lines!;
    assert.ok(start[0].dx < -0.5 * 1920 * words.w, `starts off the left (${start[0].dx})`);
    const end = linesAt(p, 9).lines!;
    for (const l of end) assert.ok(Math.abs(l.dx) < 0.001 && Math.abs(l.dy) < 0.001);
  });

  test("lines go out one at a time after coming in together", () => {
    const p = slide([
      { id: "in", piece: "w", move: "appear", at: 0 },
      { id: "out", piece: "w", move: "disappear", at: 2, byLine: true, lineGap: 0.5 },
    ]);
    assert.deepEqual(linesAt(p, 2.6).lines!.map((l) => l.o), [0, 0, 1, 1]);
  });

  test("lines take their own times from markers and the timeline; the rest follow at the gap", () => {
    const s: Step = { id: "s", piece: "w", move: "fade-in", at: 1, byLine: true, lineGap: 2, lineAts: [null, null, 10] };
    assert.deepEqual(lineTimes(s, null, 4).at, [1, 3, 10, 12]);
    // A line dragged on the timeline is its own; the chain carries on from where it would have been.
    assert.deepEqual(lineTimes(s, { "step:s:1": { at: 4 } }, 4).at, [1, 4, 10, 12]);
    // Dragging the step moves its first line, and the others follow.
    assert.deepEqual(lineTimes({ ...s, lineAts: undefined }, { "step:s": { at: 2 } }, 4).at, [2, 4, 6, 8]);
  });

  test("the step lasts from the first line's start to the last line's end", () => {
    const p = slide([{ id: "s", piece: "w", move: "fade-in", at: 1, byLine: true }]);
    assert.equal(stepDuration(p, p.steps![0]), 3 + 0.6);
    assert.equal(stepsEnd(p), 1 + 3 + 0.6);
  });

  test("on words with one line, or a move from place to place, it moves the whole piece", () => {
    const p = slide([{ id: "s", piece: "w", move: "fade-in", at: 1, byLine: true }], { pieces: [{ ...words, text: "Just one" }] });
    const x = linesAt(p, 0.5);
    assert.equal(x.lines, null);
    assert.equal(x.st.o, 0);
  });

  test("a chatbot's plan can ask for it, on words with several lines only", () => {
    const p = slide([]);
    const r = readPlan('```json\n{"steps":[{"piece":"words","at":1,"move":"fade-in","byLine":true,"lineGap":1.5},{"piece":"picture","at":0,"move":"fade-in","byLine":true}]}\n```', p);
    assert.equal(r.steps[0].byLine, true);
    assert.equal(r.steps[0].lineGap, 1.5);
    assert.equal(r.steps[1].byLine, undefined);
    assert.ok(r.problems.some((x) => x.includes("byLine")));
  });
});

describe("split into lines", () => {
  test("a piece for each line, the first keeping the piece's id, all at the size the words had", () => {
    const p = slide([]);
    const out = splitLines(p, "w", newId)!;
    const made = out.pieces!.filter((q) => q.id === "w" || q.group === "lines-w");
    assert.equal(made.length, 4);
    assert.equal(made[0].id, "w");
    assert.deepEqual(made.map((q) => q.text), LIST.trim().split("\n"));
    assert.deepEqual(made.map((q) => q.name), ["words-1", "words-2", "words-3", "words-4"]);
    // In order down the box, inside it, in the same place in the list of pieces.
    for (let i = 1; i < 4; i++) assert.ok(made[i].y > made[i - 1].y + made[i - 1].h - 0.001);
    assert.ok(made[3].y + made[3].h <= words.y + words.h + 0.001);
    assert.equal(out.pieces![0].id, "pic");
    const size = (q: typeof words, all: typeof made) => pieceText(q, q.w * 1920, q.h * 1080, 1, 1, "navy", sharedSizes(all, 1, 1, "navy")(q)).size;
    const was = size(words, [words]);
    for (const q of made) assert.equal(size(q as typeof words, made), was);
  });

  test("the measured tops are used where the page gives them", () => {
    const out = splitLines(slide([]), "w", newId, [0, 100, 200, 300, 400])!;
    const made = out.pieces!.filter((q) => q.group === "lines-w");
    assert.ok(Math.abs(made[1].y - (words.y + 100 / 1080)) < 0.0001);
  });

  test("a line-by-line step becomes a step for each line at its time; a whole entrance one line after another", () => {
    const byLine = splitLines(slide([{ id: "s", piece: "w", move: "fade-in", at: 1, byLine: true, lineAts: [null, null, 7] }], { itemTimes: { "step:s:1": { at: 2.5 } } }), "w", newId)!;
    assert.deepEqual(byLine.steps!.map((s) => s.at), [1, 2.5, 7, 8]);
    assert.ok(byLine.steps!.every((s) => !s.byLine && !s.lineAts));
    assert.equal(byLine.steps![0].id, "s");
    assert.equal(byLine.itemTimes, null);
    const whole = splitLines(slide([{ id: "s", piece: "w", move: "fade-in", at: 2 }, { id: "p", piece: "w", move: "pulse", at: 9 }]), "w", newId)!;
    const fades = whole.steps!.filter((s) => s.move === "fade-in");
    assert.deepEqual(fades.map((s) => s.at), [2, 3, 4, 5]);
    assert.deepEqual(whole.steps!.filter((s) => s.move === "pulse").map((s) => s.at), [9, 9, 9, 9]);
    assert.equal(new Set(whole.pieces!.map((q) => q.id)).size, whole.pieces!.length);
  });

  test("words with one line can't be split", () => {
    assert.equal(splitLines(slide([], { pieces: [{ ...words, text: "One\n\n" }] }), "w", newId), null);
  });
});
