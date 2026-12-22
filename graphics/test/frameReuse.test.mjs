import assert from "node:assert/strict";
import { test } from "node:test";
import { createFrameReuse } from "../lib/frameReuse.mjs";

const taker = () => {
  const t = { n: 0 };
  t.take = async () => `picture ${++t.n}`;
  return t;
};

test("the same signature uses the same picture, even while it's still being taken", async () => {
  const { reuse, reused } = createFrameReuse();
  const t = taker();
  const [a, b] = await Promise.all([reuse("x", t.take), reuse("x", t.take)]);
  assert.equal(a, b);
  assert.equal(t.n, 1);
  assert.equal(reused(), 1);
});

test("without a signature every frame is taken", async () => {
  const { reuse } = createFrameReuse();
  const t = taker();
  await reuse(null, t.take);
  await reuse(null, t.take);
  assert.equal(t.n, 2);
});

test("only the last few are kept, by when they were last used", async () => {
  const { reuse } = createFrameReuse(2);
  const t = taker();
  for (const s of ["a", "b", "a", "c", "a"]) await reuse(s, t.take);
  assert.equal(t.n, 3); // a, b, c
  await reuse("b", t.take);
  assert.equal(t.n, 4); // b had gone
});

test("a picture that failed is taken again", async () => {
  const { reuse } = createFrameReuse();
  await assert.rejects(reuse("x", async () => Promise.reject(new Error("no"))));
  assert.equal(await reuse("x", async () => "ok"), "ok");
});
