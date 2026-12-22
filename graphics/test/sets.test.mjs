import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setStore } from "../lib/sets.mjs";

const fresh = () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mgm-sets-")), "sets");
  return { dir, store: setStore(dir) };
};

test("a set is saved, listed, opened and removed, and a removed one is still on disk", async () => {
  const { dir, store } = fresh();
  assert.deepEqual(await store.list(), []);
  const { id } = await store.save({ name: "Week 1", lines: [{ text: "Hello" }], graphics: { a: {}, b: {} }, decks: { v1: { name: "w1.pptx", file: "0123456789ab.pptx" } } });
  const [one] = await store.list();
  assert.deepEqual([one.id, one.name, one.graphics], [id, "Week 1", 2]);
  assert.deepEqual([...(await store.decks())], ["0123456789ab.pptx"]);
  assert.equal((await store.save({ ...(await store.read(id)), name: "Week one" })).id, id);
  assert.equal((await store.read(id)).name, "Week one");
  assert.equal((await store.list()).length, 1);
  assert.equal(await store.remove(id), true);
  assert.equal(await store.read(id), null);
  assert.ok(fs.existsSync(path.join(dir, "removed", `${id}.json`)));
  assert.equal(await store.remove(id), false);
});

test("saves land in the order they were sent, and only a script's set is saved", async () => {
  const { store } = fresh();
  const { id } = await store.save({ name: "0", lines: [] });
  await Promise.all(Array.from({ length: 12 }, (_, i) => store.save({ id, name: String(i + 1), lines: [] })));
  assert.equal((await store.read(id)).name, "12");
  await assert.rejects(store.save({ id, name: "no lines" }));
});

test("an id can't point outside the folder", async () => {
  const { dir, store } = fresh();
  await store.save({ name: "a", lines: [] });
  fs.writeFileSync(path.join(dir, "..", "secret.json"), JSON.stringify({ lines: [] }));
  assert.equal(await store.read("../secret"), null);
  assert.equal(await store.remove("../secret"), false);
  assert.notEqual((await store.save({ id: "../secret", name: "b", lines: [] })).id, "../secret");
});
