// Transcribing on this Mac: the helper's lines, the queue, and what Resolve is given. No Resolve or speech model needed:
// the helper here is a stand-in script.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { eachOnce, transcriptLines } from "../lib/resolve.mjs";
import { createTranscriber, wordsIn } from "../lib/transcribe.mjs";

const standIn = (body) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mgm-tr-")), "helper");
  fs.writeFileSync(f, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return f;
};

describe("the helper's words", () => {
  test("come in stretches, with how far through it is", async () => {
    const bin = standIn(`printf 'P\\t0.50\\nS\\nW\\t1.000\\t1.500\\tHello,\\nW\\t1.500\\t2.500\\tNew York\\nS\\nDONE\\ten-GB\\n'`);
    const seen = [];
    assert.deepEqual(await wordsIn("x.mov", (p) => seen.push(p), bin), [
      [
        { start: 1, end: 1.5, text: "Hello," },
        { start: 1.5, end: 2, text: "New" },
        { start: 2, end: 2.5, text: "York" },
      ],
    ]);
    assert.deepEqual(seen, [0.5]);
  });
  test("a file it can't read says so in words", async () => {
    await assert.rejects(wordsIn("x.mxf", undefined, standIn(`printf 'E\\tunreadable\\n'; exit 1`)), /can't read this kind of file/);
  });
  test("stopping without a reason is an error too", async () => {
    await assert.rejects(wordsIn("x.mov", undefined, standIn("exit 3")), /stopped/);
  });
});

describe("the queue", () => {
  const word = [[{ start: 0, end: 1, text: "Hi" }]];
  const clip = (id, more = {}) => ({ id, name: `${id}.mov`, file: `/v/${id}.mov`, transcribed: false, ...more });
  const queue = (clips, words = async () => word) => {
    const wrote = [];
    let busy = 0;
    const q = createTranscriber({
      clipFiles: async (ids) => ids.map((id) => clips[id]).filter(Boolean),
      write: async (id) => void wrote.push(id),
      words: async (f, p) => {
        assert.equal(++busy, 1, "one at a time");
        await new Promise((ok) => setTimeout(ok, 5));
        busy--;
        return words(f, p);
      },
    });
    return { q, wrote };
  };
  test("does each once, in order, however often it's asked", async () => {
    const { q, wrote } = queue({ a: clip("a"), b: clip("b") });
    await Promise.all([q.start(["a", "b"]), q.start(["b", "a"])]);
    await q.start(["a"]);
    await q.idle();
    assert.deepEqual(wrote, ["a", "b"]);
    assert.ok(q.list().every((j) => j.state === "done" && !("file" in j)));
  });
  test("leaves a clip that has a transcript", async () => {
    const { q, wrote } = queue({ a: clip("a", { transcribed: true }) });
    await q.start(["a"]);
    await q.idle();
    assert.deepEqual(wrote, []);
  });
  test("one that fails says why, doesn't stop the rest, and is only tried again when asked", async () => {
    let tries = 0;
    const { q, wrote } = queue({ a: clip("a"), b: clip("b"), c: clip("c", { file: "" }) }, async (f) => {
      if (f.includes("a.mov") && ++tries < 2) throw new Error("No.");
      return word;
    });
    await q.start(["a", "c", "b"]);
    await q.idle();
    assert.deepEqual(wrote, ["b"]);
    assert.deepEqual(q.list().map((j) => j.state), ["failed", "failed", "done"]);
    assert.match(q.list()[1].error, /multicam/);
    await q.start(["a"]);
    await q.idle();
    assert.equal(tries, 1);
    await q.start(["a"], true);
    await q.idle();
    assert.deepEqual(wrote, ["b", "a"]);
  });
  test("silence isn't written as a transcript", async () => {
    const { q, wrote } = queue({ a: clip("a") }, async () => []);
    await q.start(["a"]);
    await q.idle();
    assert.deepEqual(wrote, []);
    assert.match(q.list()[0].error, /No speech/);
  });
});

describe("what goes to and from Resolve", () => {
  test("a transcript's lines", () => {
    assert.equal(transcriptLines([[{ start: 0.5, end: 1, text: "A\tb" }], [{ start: 2, end: 3, text: "c" }]]), "S\nW\t0.500\t1.000\tA b\nS\nW\t2.000\t3.000\tc\n");
  });
  test("a clip cut into pieces is listed once, near or heard if any piece is", () => {
    assert.deepEqual(eachOnce([["1", "a.mov", "1", "0"], ["1", "a.mov", "0", "1"], ["2", "b.mov", "0", "1"]]), [
      { id: "1", name: "a.mov", near: true, heard: true },
      { id: "2", name: "b.mov", near: false, heard: true },
    ]);
  });
});
