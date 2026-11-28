// Shared graphics in a Team Folder: exports copied up with their pictures, only ever added,
// waiting while the Team Folder can't be reached.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { clearDevShared, firstName, idsInComment, picturesOf, sharedStore } from "../lib/shared.mjs";

const scratch = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mgm-shared-"));
  const d = { root: path.join(dir, "TeamFolder", "graphics"), queue: path.join(dir, "to-share"), uploads: path.join(dir, "uploads") };
  fs.mkdirSync(d.uploads, { recursive: true });
  fs.writeFileSync(path.join(d.uploads, "abc123.png"), "picture");
  fs.writeFileSync(path.join(d.uploads, "deck-ff00-2.png"), "slide");
  return { dir, ...d };
};
const entry = (id, props = {}) => ({ id, type: "fullSlide", name: "slide", props: { graphicId: "g1", ...props }, file: `/x/FullSlide_slide_v01.mov`, createdAt: "2026-11-24T10:00:00.000Z" });
const json = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

describe("sharing exports", () => {
  test("an export goes up with who made it and its pictures, each picture once", async () => {
    const d = scratch();
    let mounted = true;
    fs.mkdirSync(path.dirname(d.root), { recursive: true });
    const store = sharedStore({ ...d, available: () => mounted, by: "Alex" });
    assert.equal(await store.add(entry("e1", { slides: ["/uploads/abc123.png", "/uploads/deck-ff00-2.png", "/brand-assets/bg.png"] })), 1);
    assert.equal(await store.add(entry("e2", { slides: ["/uploads/abc123.png", "/uploads/gone.png"] })), 1);
    const up = json(path.join(d.root, "2026-11", "e1.json"));
    assert.equal(up.by, "Alex");
    assert.equal(up.props.graphicId, "g1");
    assert.deepEqual(fs.readdirSync(path.join(d.root, "images")).sort(), ["abc123.png", "deck-ff00-2.png"]);
    assert.equal(await store.waiting(), 0);
    fs.rmSync(d.dir, { recursive: true, force: true });
  });

  test("while the Team Folder isn't mounted they wait, and go up when it is", async () => {
    const d = scratch();
    let mounted = false;
    const store = sharedStore({ ...d, available: () => mounted, by: "Jordan" });
    assert.equal(await store.add(entry("e1")), 0);
    assert.equal(await store.waiting(), 1);
    assert.equal(fs.existsSync(d.root), false);
    mounted = true;
    assert.equal(await store.sync(), 1);
    assert.equal(json(path.join(d.root, "2026-11", "e1.json")).by, "Jordan");
    assert.equal(await store.waiting(), 0);
    fs.rmSync(d.dir, { recursive: true, force: true });
  });

  test("nothing already there is changed, and no .partial is left", async () => {
    const d = scratch();
    const store = sharedStore({ ...d, available: () => true, by: "Sam" });
    const there = path.join(d.root, "2026-11", "e1.json");
    fs.mkdirSync(path.dirname(there), { recursive: true });
    fs.writeFileSync(there, JSON.stringify({ id: "e1", by: "someone first" }));
    fs.mkdirSync(path.join(d.root, "images"), { recursive: true });
    fs.writeFileSync(path.join(d.root, "images", "abc123.png"), "the first copy");
    await store.add(entry("e1", { slides: ["/uploads/abc123.png"] }));
    assert.equal(json(there).by, "someone first");
    assert.equal(fs.readFileSync(path.join(d.root, "images", "abc123.png"), "utf8"), "the first copy");
    const all = fs.readdirSync(d.root, { recursive: true }).map(String);
    assert.ok(!all.some((f) => f.endsWith(".partial")));
    fs.rmSync(d.dir, { recursive: true, force: true });
  });
});

describe("what's shared and how it's found", () => {
  test("pictures are the uploads the props name, never a path", () => {
    assert.deepEqual(picturesOf({ a: "/uploads/x1.png", b: ["/uploads/x1.png", { c: "/uploads/deck-a-3.png" }], d: "/uploads/../etc", e: "map:{}" }), ["x1.png", "deck-a-3.png"]);
  });
  test("first names", () => {
    assert.equal(firstName("Jordan Example"), "Jordan");
    assert.equal(firstName(""), "");
  });
  test("the ids in an export's comment", () => {
    assert.deepEqual(idsInComment("Motion Graphics Maker; mgm graphic=g7f7e8v export=mwthx6oh-7e9d85"), { graphicId: "g7f7e8v", exportId: "mwthx6oh-7e9d85" });
    assert.deepEqual(idsInComment("mgm graphic= export=abc"), { graphicId: null, exportId: "abc" });
    assert.equal(idsInComment("Motion Graphics Maker"), null);
  });
});

describe("finding a shared graphic", () => {
  // Two machines: Jordan exports (the entry goes up with its pictures); Alex looks it up and fetches the pictures.
  const twoMacs = async () => {
    const d = scratch();
    fs.mkdirSync(path.dirname(d.root), { recursive: true });
    const jordan = sharedStore({ ...d, available: () => true, by: "Jordan" });
    const exported = path.join(d.dir, "out", "Quote_x_v01.mov");
    fs.mkdirSync(path.dirname(exported), { recursive: true });
    fs.writeFileSync(exported, "mov");
    await jordan.add({ ...entry("exp1", { slides: ["/uploads/abc123.png"] }), file: exported });
    const alexUploads = path.join(d.dir, "alex-uploads");
    fs.mkdirSync(alexUploads);
    const comments = new Map([[exported, "Motion Graphics Maker; mgm graphic=g1 export=exp1"]]);
    const alex = sharedStore({ ...d, queue: path.join(d.dir, "alex-queue"), uploads: alexUploads, available: () => true, by: "Alex", readComment: async (f) => comments.get(f) ?? null });
    return { d, exported, alex, alexUploads, comments };
  };

  test("by the ids in a copy of the file, wherever it's gone", async () => {
    const { d, exported, alex, comments } = await twoMacs();
    const moved = path.join(d.dir, "elsewhere.mov");
    fs.copyFileSync(exported, moved);
    comments.set(moved, comments.get(exported));
    const find = await alex.finder();
    assert.equal((await find(moved))?.by, "Jordan");
    fs.rmSync(d.dir, { recursive: true, force: true });
  });

  test("by the path it was saved to, when the file isn't here", async () => {
    const { d, exported, alex } = await twoMacs();
    fs.rmSync(exported);
    const find = await alex.finder();
    assert.equal((await find(exported))?.id, "exp1");
    assert.equal(await find(path.join(d.dir, "never.mov")), null);
    fs.rmSync(d.dir, { recursive: true, force: true });
  });

  test("by export id, its pictures fetched into this machine's uploads (a missing one counted)", async () => {
    const { d, alex, alexUploads } = await twoMacs();
    const e = await alex.byExport("exp1");
    assert.equal(await alex.fetchPictures(e), 0);
    assert.equal(fs.readFileSync(path.join(alexUploads, "abc123.png"), "utf8"), "picture");
    assert.equal(await alex.fetchPictures({ props: { a: "/uploads/nowhere.png" } }), 1);
    fs.rmSync(d.dir, { recursive: true, force: true });
  });

  test("a new export shows up without restarting; nothing when Team Folder isn't mounted", async () => {
    const { d, alex } = await twoMacs();
    assert.equal((await (await alex.finder())("/nope")), null);
    const later = sharedStore({ ...d, available: () => true, by: "Sam" });
    await later.add({ ...entry("exp2"), file: "/x/Stats_y_v01.mov", createdAt: "2026-12-01T09:00:00.000Z" });
    assert.equal((await alex.byExport("exp2"))?.by, "Sam");
    const away = sharedStore({ ...d, available: () => false, by: "Alex" });
    assert.equal(await away.byExport("exp1"), null);
    fs.rmSync(d.dir, { recursive: true, force: true });
  });
});

describe("the team list", () => {
  const filled = async () => {
    const d = scratch();
    fs.mkdirSync(path.dirname(d.root), { recursive: true });
    const as = (by) => sharedStore({ ...d, available: () => true, by });
    await as("Jordan").add({ ...entry("a1", { graphicId: "A" }), name: "Ethics", createdAt: "2026-11-24T09:00:00.000Z" });
    await as("Alex").add({ ...entry("a2", { graphicId: "A" }), name: "Ethics", createdAt: "2026-11-24T12:00:00.000Z" });
    await as("Sam").add({ ...entry("c1", { graphicId: "C" }), name: "Budget", createdAt: "2026-11-24T10:00:00.000Z" });
    return { d, store: as("Alex") };
  };

  test("each graphic once, as its newest export, newest first, with who made it first", async () => {
    const { d, store } = await filled();
    const list = await store.list({ me: "Alex" });
    assert.deepEqual(list.map((g) => [g.graphicId, g.latest.id, g.versions, g.by, g.latest.by]), [["A", "a2", 2, "Jordan", "Alex"], ["C", "c1", 1, "Sam", "Sam"]]);
    fs.rmSync(d.dir, { recursive: true, force: true });
  });

  test("hiding: by someone who made one of its exports, or the admin; a marker only, and its clips still found", async () => {
    const { d, store } = await filled();
    const list = await store.list({ me: "Alex" });
    assert.deepEqual(list.map((g) => g.canHide), [true, false]);
    assert.deepEqual((await store.list({ me: "Alex", admin: true })).map((g) => g.canHide), [true, true]);
    assert.equal(await store.hide("A", "Alex"), true);
    assert.deepEqual((await store.list({ me: "Alex" })).map((g) => g.graphicId), ["C"]);
    assert.ok(fs.existsSync(path.join(d.root, "2026-11", "a1.json")));
    assert.equal((await store.byExport("a2"))?.name, "Ethics");
    assert.equal(await store.hide("../x", "Alex"), false);
    fs.rmSync(d.dir, { recursive: true, force: true });
  });

  test("not reachable: no list", async () => {
    const d = scratch();
    assert.equal(await sharedStore({ ...d, available: () => false, by: "Alex" }).list({ me: "Alex" }), null);
    fs.rmSync(d.dir, { recursive: true, force: true });
  });
});

describe("clearing the dev copy's test graphics", () => {
  test("empties its own shared folder and queue, and refuses any folder outside its data", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mgm-clear-"));
    const dataDir = path.join(dir, "dev-data");
    const root = path.join(dataDir, "shared-graphics");
    const queue = path.join(dataDir, "to-share");
    for (const f of [path.join(root, "2026-11", "x.json"), path.join(root, "images", "p.png"), path.join(queue, "y.json")]) {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, "x");
    }
    assert.equal(await clearDevShared({ root, queue, dataDir }), 3);
    assert.deepEqual(fs.readdirSync(root), []);
    const team = path.join(dir, "TeamFolder", "graphics");
    fs.mkdirSync(team, { recursive: true });
    fs.writeFileSync(path.join(team, "keep.json"), "x");
    await assert.rejects(clearDevShared({ root: team, queue, dataDir }), /Only the dev copy/);
    await assert.rejects(clearDevShared({ root: dataDir, queue, dataDir }), /Only the dev copy/);
    assert.ok(fs.existsSync(path.join(team, "keep.json")));
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
