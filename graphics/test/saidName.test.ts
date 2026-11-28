// A lower third where the person starts speaking (24 Nov 2026): the first word after the playhead, and the name they
// give, offered to check.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { capitalise, firstSpoken, nameSaid } from "../ui/saidName";

const said = (text: string, from = 0) => text.split(" ").map((t, i) => ({ at: from + i * 0.4, text: t }));

describe("where they start speaking", () => {
  test("the first word at or after the playhead", () => {
    const w = said("so that's it. Hello everyone", -1.2);
    assert.equal(w[firstSpoken(w)].text, "Hello");
    assert.equal(firstSpoken([]), -1);
  });
});

describe("the name they give", () => {
  const name = (t: string, from = 0) => nameSaid(said(t), from)?.name ?? null;
  test("my name is, I'm, I am", () => {
    assert.equal(name("Hello, my name is Jane Smith and I lecture in history."), "Jane Smith");
    assert.equal(name("Hi, I'm Jane Smith, a lecturer in history."), "Jane Smith");
    assert.equal(name("Hi there. I am Alex."), "Alex");
    assert.equal(name("My name's Jordan and I study music."), "Jordan");
  });
  test("lower case transcripts are capitalised", () => {
    assert.equal(name("hi my name is jane o'brien and i teach"), "Jane O'Brien");
    assert.equal(capitalise("smith-jones"), "Smith-Jones");
    assert.equal(capitalise("McDonald"), "McDonald");
  });
  test("what follows I'm isn't always a name", () => {
    assert.equal(name("I'm a lecturer in the School of History."), null);
    assert.equal(name("I'm going to talk about conducting today."), null);
    assert.equal(name("i'm really pleased to be here"), null);
    assert.equal(name("Today I'm talking about Rome."), null);
    assert.equal(name("I'm sure you've heard of it."), null);
  });
  test("a name in lower case in a transcript with capitals still counts", () => {
    assert.equal(name("Hello everyone, my name is jane o'brien and I lecture."), "Jane O'Brien");
  });
  test("only after where they start, and not too far on", () => {
    assert.equal(name("I'm Jane. Thanks. Now the next speaker", 3), null);
    assert.equal(nameSaid(said("a ".repeat(50) + "I'm Jane"), 0), null);
  });
});
