// What the app does with files: export versions (never overwriting), tidying uploads (only
// unused copies of its own) and templates (kept in .history, pictures copied for the team).
// Each test works in a folder of its own under the system's temp folder.
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { earlierVersions, exportBase, nextVersionPath, sameGraphic, saveVersion, slug } from "../lib/versions.mjs";
import { pruneUploads } from "../lib/prune-uploads.mjs";
import { templateStore } from "../lib/templates.mjs";
import { findMade, keepMade, readEditRequest, tidyMade } from "../lib/made.mjs";

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), "mgm-test-"));
const write = (file, text = "x") => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const files = (dir) => fs.readdirSync(dir).sort();

describe("export names and versions", () => {
  test("file names", () => {
    assert.equal(slug("Dr Jane Smith: History!"), "dr-jane-smith-history");
    assert.equal(slug("  "), "graphic");
    assert.equal(slug("x".repeat(60)).length, 40);
    assert.equal(exportBase("SidePanel", "Week 1", "4k"), "SidePanel_week-1_4K");
    assert.equal(exportBase("SidePanel", "Week 1", "hd"), "SidePanel_week-1");
  });

  test("the next version is one past the highest, whatever the gaps; one being copied counts", async () => {
    const dir = scratch();
    assert.equal(path.basename(await nextVersionPath(dir, "Quote_a")), "Quote_a_v01.mov");
    for (const f of ["Quote_a_v01.mov", "Quote_a_v07.mov", "Quote_a_v08.mov.partial", "Quote_ab_v20.mov", "quote_a_v03.png"]) write(path.join(dir, f));
    assert.equal(path.basename(await nextVersionPath(dir, "Quote_a")), "Quote_a_v09.mov");
    assert.equal(path.basename(await nextVersionPath(dir, "Quote_a", ".png")), "Quote_a_v04.png");
  });

  test("saving never overwrites: each save is a new version, and the render is copied whole", async () => {
    const dir = scratch();
    const tmp = path.join(scratch(), "render.mov");
    write(tmp, "first");
    write(path.join(dir, "Logo_x_v01.mov"), "someone else's");
    const a = await saveVersion(tmp, dir, "Logo_x", ".mov");
    write(tmp, "second");
    const b = await saveVersion(tmp, dir, "Logo_x", ".mov");
    assert.deepEqual([path.basename(a), path.basename(b)], ["Logo_x_v02.mov", "Logo_x_v03.mov"]);
    assert.equal(fs.readFileSync(path.join(dir, "Logo_x_v01.mov"), "utf8"), "someone else's");
    assert.equal(fs.readFileSync(a, "utf8"), "first");
    assert.equal(fs.readFileSync(b, "utf8"), "second");
    assert.deepEqual(files(dir), ["Logo_x_v01.mov", "Logo_x_v02.mov", "Logo_x_v03.mov"]);
  });

  test("two saves at once get a version each", async () => {
    const dir = scratch();
    const tmp = path.join(scratch(), "render.mov");
    write(tmp, "r");
    const saved = await Promise.all([1, 2, 3].map(() => saveVersion(tmp, dir, "Chart_y", ".mov")));
    assert.equal(new Set(saved).size, 3);
    assert.deepEqual(files(dir), ["Chart_y_v01.mov", "Chart_y_v02.mov", "Chart_y_v03.mov"]);
  });

  test("a failed copy leaves nothing behind", async () => {
    const dir = scratch();
    await assert.rejects(saveVersion(path.join(dir, "no-such-render.mov"), dir, "Pictures_z", ".mov"));
    assert.deepEqual(files(dir), []);
  });
});

describe("tidying uploads", () => {
  const OLD = Date.now() - 30 * 24 * 3600 * 1000;
  const setUp = () => {
    const root = scratch();
    const d = (p) => path.join(root, p);
    const uploads = d("uploads");
    const names = {
      unused: "aaaaaaaaaaaa.png",
      inExport: "bbbbbbbbbbbb.png",
      inTemplate: "cccccccccccc.svg",
      inHistory: "dddddddddddd.jpg",
      inDraft: "eeeeeeeeeeee.webp",
      inExtra: "abcabcabcabc.png", // a picture extra's (16 Nov 2026)
      inPodcast: "fedcbafedcba.jpg", // a podcast episode's picture (18 Dec 2026)
      inSet: "abcdefabcdef.png", // a script's saved graphic (22 Dec 2026)
      recentDeck: "deck-111111111111-3.png",
      oldDeck: "deck-222222222222-step-1.png",
      notOurs: "holiday.png",
      fresh: "ffffffffffff.png",
    };
    for (const n of Object.values(names)) write(path.join(uploads, n));
    for (const [k, n] of Object.entries(names)) if (k !== "fresh") fs.utimesSync(path.join(uploads, n), OLD / 1000, OLD / 1000);
    write(d("library/1.json"), JSON.stringify({ props: { slides: [`/uploads/${names.inExport}`] } }));
    write(d("templates/quote/t.json"), JSON.stringify({ props: { image: `/uploads/${names.inTemplate}` } }));
    write(d("templates/.history/t-1-replaced.json"), JSON.stringify({ props: { image: `/uploads/${names.inHistory}` } }));
    write(d("draft.json"), JSON.stringify({ propsByType: { pictures: { pictures: [`/uploads/${names.inDraft}`] }, quote: { extras: [{ id: "p", kind: "picture", src: `/uploads/${names.inExtra}` }] } } }));
    write(d("podcasts/removed/p.json"), JSON.stringify({ artwork: `/uploads/${names.inPodcast}` }));
    write(d("sets/removed/s.json"), JSON.stringify({ graphics: { a: { props: { image: `/uploads/${names.inSet}` } } } }));
    const opts = { uploads, sets: d("sets"), library: d("library"), templates: d("templates"), draft: d("draft.json"), podcasts: d("podcasts"), recentDecks: [{ file: "111111111111.pptx" }] };
    return { uploads, names, opts };
  };

  test("only an old, unused copy of the app's own goes", async () => {
    const { uploads, names, opts } = setUp();
    const r = await pruneUploads(opts);
    assert.equal(r.removed, 2);
    const left = files(uploads);
    assert.equal(left.includes(names.unused), false);
    assert.equal(left.includes(names.oldDeck), false);
    for (const k of ["inExport", "inTemplate", "inHistory", "inDraft", "inExtra", "inPodcast", "inSet", "recentDeck", "notOurs", "fresh"]) assert.ok(left.includes(names[k]), k);
  });

  test("a dry run removes nothing", async () => {
    const { uploads, opts } = setUp();
    const before = files(uploads);
    assert.equal((await pruneUploads({ ...opts, dryRun: true })).removed, 2);
    assert.deepEqual(files(uploads), before);
  });

  test("if the exports list can't be read, nothing goes", async () => {
    const { uploads, opts } = setUp();
    const before = files(uploads);
    fs.chmodSync(path.join(opts.library, "1.json"), 0o000);
    await assert.rejects(pruneUploads(opts));
    fs.chmodSync(path.join(opts.library, "1.json"), 0o644);
    assert.deepEqual(files(uploads), before);
  });

  test("no exports, templates or draft yet is fine", async () => {
    const root = scratch();
    write(path.join(root, "uploads/aaaaaaaaaaaa.png"));
    const r = await pruneUploads({ uploads: path.join(root, "uploads"), library: path.join(root, "none"), templates: path.join(root, "none2"), draft: path.join(root, "none.json"), recentDecks: [] });
    assert.equal(r.removed, 0); // it's new
  });
});

describe("templates", () => {
  const setUp = (user = { id: "alex", name: "Alex" }, admin = false) => {
    const root = scratch();
    const store = templateStore({
      mine: path.join(root, "mine"),
      team: path.join(root, "team"),
      teamAvailable: () => true,
      uploads: path.join(root, "uploads"),
      user,
      isAdmin: async () => admin,
    });
    return { root, store };
  };

  test("a name in use asks first; replacing keeps the old one in .history; a version gets v2", async () => {
    const { root, store } = setUp();
    const base = { type: "quote", name: "Big quote", scope: "mine", includesText: true, props: { quote: "One" } };
    const first = (await store.save(base)).template;
    const again = await store.save({ ...base, props: { quote: "Two" } });
    assert.equal(again.exists.name, "Big quote");
    const replaced = (await store.save({ ...base, props: { quote: "Two" }, mode: "replace" })).template;
    assert.equal(replaced.id, first.id);
    assert.equal(replaced.createdAt, first.createdAt);
    assert.equal(fs.readdirSync(path.join(root, "mine/.history")).length, 1);
    const v2 = (await store.save({ ...base, mode: "version" })).template;
    assert.equal(v2.name, "Big quote v2");
    assert.deepEqual((await store.list()).templates.map((t) => t.name).sort(), ["Big quote", "Big quote v2"]);
  });

  test("deleting keeps it in .history; only its owner (or an admin) can", async () => {
    const { root, store } = setUp();
    const t = (await store.save({ type: "framed", name: "L", scope: "team", props: {} })).template;
    const other = templateStore({ mine: path.join(root, "m2"), team: path.join(root, "team"), teamAvailable: () => true, uploads: path.join(root, "u2"), user: { id: "sam", name: "Sam" }, isAdmin: async () => false });
    await assert.rejects(other.remove("team", t.id), /Only Alex/);
    await store.remove("team", t.id);
    assert.equal((await store.list()).templates.length, 0);
    assert.equal(fs.readdirSync(path.join(root, "team/.history")).length, 1);
  });

  test("a team template takes every kind of picture with it, and brings them back on another Mac", async () => {
    const { root, store } = setUp();
    const pics = ["0a1b2c3d4e5f.png", "deck-0a1b2c3d4e5f-3.png", "deck-0a1b2c3d4e5f-step-2.png", "abcdef012345.svg", "abcdef012346.gif"];
    for (const p of pics) write(path.join(root, "uploads", p), p);
    const props = { pictures: pics.map((p) => `/uploads/${p}`), pieces: [{ src: "/uploads/../secret.png" }] };
    const t = (await store.save({ type: "pictures", name: "P", scope: "team", includesText: true, props })).template;
    assert.deepEqual(files(path.join(root, "team/images")), [...pics].sort());

    const other = templateStore({ mine: path.join(root, "m2"), team: path.join(root, "team"), teamAvailable: () => true, uploads: path.join(root, "u2"), user: { id: "sam", name: "Sam" }, isAdmin: async () => false });
    fs.mkdirSync(path.join(root, "u2"));
    await other.use("team", t.id);
    assert.deepEqual(files(path.join(root, "u2")), [...pics].sort());
  });

  test("editing renames or moves it to another folder; the old one is kept; a name in use is refused", async () => {
    const { root, store } = setUp();
    const a = (await store.save({ type: "quote", name: "A", scope: "mine", props: {} })).template;
    await store.save({ type: "quote", name: "B", folder: "Talks", scope: "mine", props: {} });
    const moved = await store.edit("mine", a.id, { name: " Opening ", folder: "Talks " });
    assert.deepEqual([moved.name, moved.folder, moved.id], ["Opening", "Talks", a.id]);
    assert.deepEqual((await store.list()).templates.map((t) => `${t.folder}/${t.name}`).sort(), ["Talks/B", "Talks/Opening"]);
    assert.equal(fs.readdirSync(path.join(root, "mine/.history")).filter((f) => f.endsWith("-edited.json")).length, 1);
    await assert.rejects(store.edit("mine", a.id, { name: "b", folder: "Talks" }), /already a template called “B” in Talks/);
    await assert.rejects(store.edit("mine", a.id, { name: "  " }), /needs a name/);
  });

  test("someone else's team template can't be edited or brought back, except by an admin", async () => {
    const { root, store } = setUp();
    const t = (await store.save({ type: "framed", name: "L", scope: "team", props: {} })).template;
    const sam = (admin) => templateStore({ mine: path.join(root, "m2"), team: path.join(root, "team"), teamAvailable: () => true, uploads: path.join(root, "u2"), user: { id: "sam", name: "Sam" }, isAdmin: async () => admin });
    await assert.rejects(sam(false).edit("team", t.id, { name: "Mine now" }), /Only Alex/);
    assert.equal((await sam(true).edit("team", t.id, { name: "Fixed" })).name, "Fixed");
    await store.remove("team", t.id);
    const [gone] = await sam(false).deleted("team");
    await assert.rejects(sam(false).restore("team", gone.entry), /Only Alex/);
  });

  test("a deleted template is listed and comes back with its picture; a name taken since gets v2", async () => {
    const { root, store } = setUp();
    const t = (await store.save({ type: "quote", name: "Big quote", scope: "mine", props: { quote: "One" } })).template;
    write(path.join(root, "mine/quote", `${t.id}.thumb.png`), "png");
    await store.remove("mine", t.id);
    await store.save({ type: "quote", name: "Big quote", scope: "mine", props: { quote: "Two" } });
    const deleted = await store.deleted("mine");
    assert.deepEqual(deleted.map((d) => [d.name, d.id]), [["Big quote", t.id]]);
    const back = await store.restore("mine", deleted[0].entry);
    assert.equal(back.name, "Big quote v2");
    assert.ok(fs.existsSync(path.join(root, "mine/quote", `${t.id}.thumb.png`)));
    assert.deepEqual((await store.list()).templates.map((x) => x.name).sort(), ["Big quote", "Big quote v2"]);
    assert.deepEqual(await store.deleted("mine"), []);
    await assert.rejects(store.restore("mine", deleted[0].entry), /isn't in the deleted list/);
    await assert.rejects(store.restore("mine", "../../etc"), /can't be brought back/);
  });

  test("Mine needs no Team folder; Team does", async () => {
    const root = scratch();
    const store = templateStore({ mine: path.join(root, "mine"), team: path.join(root, "team"), teamAvailable: () => false, uploads: root, user: { id: "a", name: "A" }, isAdmin: async () => false });
    await assert.rejects(store.save({ type: "framed", name: "L", scope: "team", props: {} }), /Team folder/);
    assert.ok((await store.save({ type: "framed", name: "L", scope: "mine", props: {} })).template);
    assert.equal((await store.list()).teamAvailable, false);
  });
});

describe("charts with several series from a deck (16 Nov 2026)", () => {
  test("a bar chart's every series comes in, by its categories, a missing point a gap", async () => {
    const { default: JSZip } = await import("jszip");
    const { readCharts } = await import("../lib/pptx.mjs");
    const zip = new JSZip();
    zip.file("ppt/presentation.xml", '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>');
    zip.file("ppt/_rels/presentation.xml.rels", '<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/></Relationships>');
    zip.file("ppt/slides/slide1.xml", "<p:sld></p:sld>");
    zip.file("ppt/slides/_rels/slide1.xml.rels", '<Relationships><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/></Relationships>');
    const ser = (name, vals) =>
      `<c:ser><c:tx><c:strRef><c:strCache><c:pt idx="0"><c:v>${name}</c:v></c:pt></c:strCache></c:strRef></c:tx>` +
      `<c:cat><c:strRef><c:strCache><c:pt idx="0"><c:v>2023</c:v></c:pt><c:pt idx="1"><c:v>2024</c:v></c:pt></c:strCache></c:strRef></c:cat>` +
      `<c:val><c:numRef><c:numCache><c:formatCode>General</c:formatCode>${vals.map((v, k) => (v === null ? "" : `<c:pt idx="${k}"><c:v>${v}</c:v></c:pt>`)).join("")}</c:numCache></c:numRef></c:val></c:ser>`;
    zip.file("ppt/charts/chart1.xml", `<c:chartSpace><c:chart><c:plotArea><c:barChart><c:barDir val="col"/>${ser("Home", [120, 130])}${ser("Overseas", [80, null])}</c:barChart></c:plotArea></c:chart></c:chartSpace>`);
    const [c] = await readCharts(await zip.generateAsync({ type: "nodebuffer" }));
    assert.equal(c.seriesCount, 2);
    assert.deepEqual(c.names, ["Home", "Overseas"]);
    assert.deepEqual(c.rows, [{ label: "2023", values: [120, 80] }, { label: "2024", values: [130, null] }]);
    // The first series, as before.
    assert.deepEqual(c.points, [{ label: "2023", value: 120 }, { label: "2024", value: 130 }]);
  });
});

describe("a slide's drawn shapes, for finding its text (25 Nov 2026)", () => {
  test("its own and its layout's shapes without words; an unfilled one is its outline, a thick one wider", async () => {
    const { default: JSZip } = await import("jszip");
    const { readSlides } = await import("../lib/pptx.mjs");
    const zip = new JSZip();
    const at = (x, y, w, h) => `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`;
    zip.file("ppt/presentation.xml", '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="1000" cy="1000"/></p:presentation>');
    zip.file("ppt/_rels/presentation.xml.rels", '<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/></Relationships>');
    zip.file(
      "ppt/slides/slide1.xml",
      `<p:sld><p:cSld><p:spTree>` +
        `<p:sp><p:nvSpPr><p:cNvPr name="Words"/></p:nvSpPr><p:spPr>${at(0, 0, 400, 100)}</p:spPr><p:txBody><a:p><a:r><a:t>Hello</a:t></a:r></a:p></p:txBody></p:sp>` +
        `<p:sp><p:nvSpPr><p:cNvPr name="Box"/></p:nvSpPr><p:spPr>${at(100, 800, 200, 100)}<a:solidFill/></p:spPr></p:sp>` +
        `</p:spTree></p:cSld></p:sld>`,
    );
    zip.file("ppt/slides/_rels/slide1.xml.rels", '<Relationships><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>');
    zip.file(
      "ppt/slideLayouts/slideLayout1.xml",
      `<p:sldLayout><p:cSld><p:spTree>` +
        `<p:sp><p:nvSpPr><p:nvPr><p:ph type="pic" idx="13"/></p:nvPr></p:nvSpPr><p:spPr>${at(500, 100, 400, 600)}</p:spPr></p:sp>` +
        `<p:sp><p:nvSpPr><p:cNvPr name="Frame"/></p:nvSpPr><p:spPr>${at(500, 100, 400, 600)}<a:noFill/><a:ln w="20"><a:solidFill/></a:ln></p:spPr></p:sp>` +
        `<p:cxnSp><p:spPr>${at(0, 950, 1000, 0)}</p:spPr></p:cxnSp>` +
        `</p:spTree></p:cSld></p:sldLayout>`,
    );
    const [s] = await readSlides(await zip.generateAsync({ type: "nodebuffer" }));
    const r = (a) => [a.x, a.y, a.w, a.h].map((v) => Math.round(v * 1000) / 1000);
    assert.deepEqual(s.shapes.map(r), [
      [0.1, 0.8, 0.2, 0.1], // the slide's filled box
      // The layout's frame: its four sides, 20 wide, centred on its edges.
      [0.49, 0.09, 0.42, 0.02],
      [0.49, 0.69, 0.42, 0.02],
      [0.49, 0.09, 0.02, 0.62],
      [0.89, 0.09, 0.02, 0.62],
      [0, 0.95, 1, 0], // its rule
    ]);
  });
});

describe("a slide's lines' levels, for sub-bullets (26 Nov 2026)", () => {
  test("each line's level from its paragraph, slide numbers left out with their own", async () => {
    const { default: JSZip } = await import("jszip");
    const { readSlides } = await import("../lib/pptx.mjs");
    const zip = new JSZip();
    zip.file("ppt/presentation.xml", '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="1000" cy="1000"/></p:presentation>');
    zip.file("ppt/_rels/presentation.xml.rels", '<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/></Relationships>');
    const para = (t, lvl) => `<a:p>${lvl ? `<a:pPr lvl="${lvl}"/>` : "<a:pPr/>"}<a:r><a:t>${t}</a:t></a:r></a:p>`;
    zip.file("ppt/slides/slide1.xml", `<p:sld><p:cSld><p:spTree><p:sp><p:txBody>${para("Head")}${para("One")}${para("Under one", 1)}${para("Under that", 2)}${para("7")}${para("Two")}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`);
    const [s] = await readSlides(await zip.generateAsync({ type: "nodebuffer" }));
    assert.deepEqual(s.lines, ["Head", "One", "Under one", "Under that", "Two"]);
    assert.deepEqual(s.levels, [0, 0, 1, 2, 0]);
  });
});

describe("Keynote's errors, for the team (26 Nov 2026)", () => {
  test("Keynote that stopped answering says to quit it; anything else is passed on", async () => {
    const { keynoteError } = await import("../lib/deck-images.mjs");
    const stuck = keynoteError('104:127: execution error: Keynote got an error: document "mgm-deck-95eae906a3fa" doesn’t understand the “exists” message. (-1708)');
    assert.match(stuck, /Quit Keynote/);
    assert.match(stuck, /-1708/);
    assert.equal(keynoteError("something else (-1728)"), "Keynote couldn't convert the deck: something else (-1728)");
  });
});

describe("earlier versions, for replacing them in Resolve", () => {
  test("lists the same file's lower versions in its folder, newest first", async () => {
    const dir = scratch();
    for (const f of ["Quote_a_v01.mov", "Quote_a_v02.mov", "Quote_a_v03.mov", "Quote_a_4K_v01.mov", "Quote_ab_v01.mov", "Quote_a_v02.mov.partial", "Quote_a_v01.png"]) write(path.join(dir, f));
    assert.deepEqual(
      (await earlierVersions(path.join(dir, "Quote_a_v03.mov"))).map((f) => path.basename(f)),
      ["Quote_a_v02.mov", "Quote_a_v01.mov"],
    );
  });

  test("a first version has none, and a missing folder is no error", async () => {
    const dir = scratch();
    write(path.join(dir, "Quote_a_v01.mov"));
    assert.deepEqual(await earlierVersions(path.join(dir, "Quote_a_v01.mov")), []);
    assert.deepEqual(await earlierVersions(path.join(dir, "gone", "Quote_a_v02.mov")), []);
  });
});

describe("Edit in Motion Graphics Maker, from Resolve (21 Nov 2026)", () => {
  const entry = (id, file, extra = {}) => ({ id, type: "lowerThird", name: id, file, props: { name: id, ...extra }, createdAt: "2026-11-21T00:00:00Z" });

  test("the request is read once; an old one is ignored; anything else isn't a request", async () => {
    const dir = scratch();
    const req = path.join(dir, "edit-request.txt");
    write(req, "mgm-edit-request\n/a/X_v02.mov\n\n/b/Y.mov\n");
    assert.deepEqual(await readEditRequest(req), ["/a/X_v02.mov", "/b/Y.mov"]);
    assert.equal(await readEditRequest(req), null); // gone once read
    write(req, "mgm-edit-request\n/a/X.mov\n");
    assert.equal(await readEditRequest(req, Date.now() + 11 * 60 * 1000), null);
    assert.equal(fs.existsSync(req), false);
    write(req, "something else\n/a/X.mov\n");
    assert.equal(await readEditRequest(req), null);
    write(req, "mgm-edit-request\n");
    assert.deepEqual(await readEditRequest(req), []);
  });

  test("the first file the app made opens: the list's entry first, else the kept copy", async () => {
    const dir = scratch();
    const library = path.join(dir, "library");
    const made = path.join(dir, "made");
    write(path.join(library, "a.json"), JSON.stringify(entry("a", "/x/A_v01.mov", { line1: "in the list" })));
    await keepMade(made, entry("a", "/x/A_v01.mov", { line1: "kept" }));
    await keepMade(made, entry("b", "/x/B_v02.mov"));
    assert.equal((await findMade(["/footage.mov", "/x/A_v01.mov"], { library, made })).entry.props.line1, "in the list");
    const kept = await findMade(["/footage.mov", "/x/B_v02.mov", "/x/A_v01.mov"], { library, made });
    assert.equal(kept.from, "kept");
    assert.equal(kept.entry.id, "b");
    assert.equal(await findMade(["/footage.mov"], { library, made }), null);
    assert.equal(await findMade(["/x/A_v01.mov"], { library: path.join(dir, "none"), made: path.join(dir, "none") }), null);
  });

  test("kept copies go after a year; their pictures are kept until then", async () => {
    const dir = scratch();
    const made = path.join(dir, "made");
    await keepMade(made, entry("old", "/x/O.mov", { slides: ["/uploads/aaaaaaaaaaaa.png"] }));
    await keepMade(made, entry("new", "/x/N.mov", { slides: ["/uploads/bbbbbbbbbbbb.png"] }));
    const long = (Date.now() - 400 * 86400e3) / 1000;
    fs.utimesSync(path.join(made, "old.json"), long, long);
    const uploads = path.join(dir, "uploads");
    for (const n of ["aaaaaaaaaaaa.png", "bbbbbbbbbbbb.png"]) {
      write(path.join(uploads, n));
      fs.utimesSync(path.join(uploads, n), long, long);
    }
    assert.equal(await tidyMade(made), 1);
    assert.deepEqual(fs.readdirSync(made), ["new.json"]);
    await pruneUploads({ uploads, library: path.join(dir, "library"), made, templates: path.join(dir, "templates"), draft: path.join(dir, "draft.json"), recentDecks: [] });
    assert.deepEqual(fs.readdirSync(uploads), ["bbbbbbbbbbbb.png"]);
  });

  test("the script the installer writes has the two places it fills in", () => {
    // Tests run from a bundle in the temp folder, so the app's folder is found from where npm test was run.
    const root = [process.cwd(), path.join(process.cwd(), "graphics")].find((d) => fs.existsSync(path.join(d, "lib", "resolve-edit.lua")));
    assert.ok(root, "graphics/lib/resolve-edit.lua");
    const lua = fs.readFileSync(path.join(root, "lib", "resolve-edit.lua"), "utf8");
    assert.match(lua, /local APP = \[\[__APP__\]\]/);
    assert.match(lua, /local REQUEST = \[\[__REQUEST__\]\]/);
    const installer = fs.readFileSync(path.join(root, "..", "install", "install.command"), "utf8");
    assert.match(installer, /graphics\/lib\/resolve-edit\.lua/);
    assert.match(installer, /Edit in Motion Graphics Maker\.lua/);
  });
});


// Replace earlier versions only replaces the same graphic's (23 Nov 2026): one slide, then the next, share a name.
describe("earlier versions of the same graphic", () => {
  const ids = { "/x/FullSlide_v01.mov": "slideA", "/x/FullSlide_v02.mov": "slideB", "/x/FullSlide_v03.mov": null };
  const idOf = async (f) => ids[f] ?? null;
  const files = Object.keys(ids);
  test("another graphic's file of the same name isn't one", async () => {
    assert.deepEqual(await sameGraphic(files, "slideB", idOf), ["/x/FullSlide_v02.mov", "/x/FullSlide_v03.mov"]);
  });
  test("files made before ids, or not known, still are; and without an id, all are", async () => {
    assert.deepEqual(await sameGraphic(files, "slideC", idOf), ["/x/FullSlide_v03.mov"]);
    assert.deepEqual(await sameGraphic(files, undefined, idOf), files);
  });
});
