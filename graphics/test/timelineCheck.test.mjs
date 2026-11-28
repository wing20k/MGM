// The timeline check (24 Nov 2026): what's flagged on each of the app's clips on the open timeline.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { checkClips, fromFileName, sizeName } from "../lib/timelineCheck.mjs";
import { laterVersions } from "../lib/versions.mjs";

const tl = { fps: 25, width: 3840, height: 2160 };
const clip = (file, extra = {}) => ({ track: 2, trackName: "Video 2", start: 100, end: 300, file, fps: 25, width: 3840, height: 2160, enabled: true, slid: false, ...extra });
const entry = (type, graphicId, props = {}) => ({ id: "e", type, name: "x", props: { graphicId, ...props } });

const lookFor = ({ made = {}, later = {}, missing = [] } = {}) => ({
  made: (f) => made[f] ?? null,
  later: async (f) => later[f] ?? [],
  exists: (f) => !missing.includes(f),
});
const kinds = (row) => row.flags.map((f) => f.kind);

describe("the timeline check", () => {
  test("a clip that's fine has nothing flagged, and rows come in time order", async () => {
    const rows = await checkClips(tl, [clip("/b_v01.mov", { start: 500 }), clip("/a_v01.mov")], lookFor({ made: { "/a_v01.mov": entry("quote", "a"), "/b_v01.mov": entry("quote", "b") } }));
    assert.deepEqual(rows.map((r) => r.file), ["/a_v01.mov", "/b_v01.mov"]);
    assert.deepEqual(rows.map(kinds), [[], []]);
  });

  test("a newer version of the same graphic not on the timeline; another graphic's of that name isn't one", async () => {
    const made = { "/s_v01.mov": entry("fullSlide", "A"), "/s_v02.mov": entry("fullSlide", "B"), "/s_v03.mov": entry("fullSlide", "A") };
    const later = { "/s_v01.mov": ["/s_v03.mov", "/s_v02.mov"], "/s_v02.mov": ["/s_v03.mov"] };
    const rows = await checkClips(tl, [clip("/s_v01.mov"), clip("/s_v02.mov", { start: 900 })], lookFor({ made, later }));
    assert.deepEqual(kinds(rows[0]), ["newer"]);
    assert.match(rows[0].flags[0].text, /s_v03\.mov/);
    assert.deepEqual(kinds(rows[1]), []);
  });

  test("a newer version already on the timeline, or gone from the folder, isn't flagged", async () => {
    const made = { "/s_v01.mov": entry("quote", "A"), "/s_v02.mov": entry("quote", "A") };
    const later = { "/s_v01.mov": ["/s_v02.mov"] };
    const both = await checkClips(tl, [clip("/s_v01.mov"), clip("/s_v02.mov", { start: 900 })], lookFor({ made, later }));
    assert.deepEqual(kinds(both[0]), []);
    const gone = await checkClips(tl, [clip("/s_v01.mov")], lookFor({ made, later, missing: ["/s_v02.mov"] }));
    assert.deepEqual(kinds(gone[0]), []);
  });

  test("a missing file, another frame rate or size, switched off, a panel with no slide, and not made here", async () => {
    const rows = await checkClips(
      tl,
      [
        clip("/off_v01.mov", { start: 1 }),
        clip("/fps_v01.mov", { start: 2, fps: 30 }),
        clip("/size_v01.mov", { start: 3, width: 1920, height: 1080 }),
        clip("/dis_v01.mov", { start: 4, enabled: false }),
        clip("/panel_v01.mov", { start: 5 }),
        clip("/slid_v01.mov", { start: 6, slid: true }),
        clip("/other_v01.mov", { start: 7 }),
      ],
      lookFor({
        missing: ["/off_v01.mov"],
        made: Object.fromEntries(["/off_v01.mov", "/fps_v01.mov", "/size_v01.mov", "/dis_v01.mov"].map((f) => [f, entry("quote", f)]).concat([["/panel_v01.mov", entry("sidePanel", "p")], ["/slid_v01.mov", entry("sidePanel", "q")]])),
      }),
    );
    assert.deepEqual(rows.map(kinds), [["offline"], ["fps"], ["size"], ["off"], ["slide"], [], ["unknown"]]);
    assert.match(rows[2].flags[0].text, /1080p on a 4K timeline/);
    assert.equal(rows[6].flags[0].info, true);
  });

  test("a newer version is still flagged when another graphic's later file of that name is on the timeline", async () => {
    const made = { "/s_v01.mov": entry("fullSlide", "A"), "/s_v02.mov": entry("fullSlide", "B"), "/s_v03.mov": entry("fullSlide", "A") };
    const rows = await checkClips(tl, [clip("/s_v01.mov"), clip("/s_v02.mov", { start: 900 })], lookFor({ made, later: { "/s_v01.mov": ["/s_v03.mov", "/s_v02.mov"], "/s_v02.mov": ["/s_v03.mov"] } }));
    assert.deepEqual(rows.map(kinds), [["newer"], []]);
  });

  test("a teammate's clip: type and name from its file, a later file only a maybe, a side panel still checked", async () => {
    const rows = await checkClips(
      tl,
      [clip("/S/SidePanel_human-evaluation_4K_v02.mov"), clip("/S/FullSlide_slide_v01.mov", { start: 900 })],
      lookFor({ later: { "/S/FullSlide_slide_v01.mov": ["/S/FullSlide_slide_v04.mov"] } }),
    );
    assert.deepEqual([rows[0].type, rows[0].name], ["sidePanel", "human evaluation"]);
    assert.deepEqual(kinds(rows[0]), ["slide", "unknown"]);
    assert.deepEqual(kinds(rows[1]), ["maybe-newer", "unknown"]);
    assert.equal(rows[1].flags[0].info, true);
  });

  test("my clip, and a later file of its name made on another Mac: a maybe; one made here for another graphic: nothing", async () => {
    const made = { "/s_v01.mov": entry("quote", "A"), "/s_v03.mov": entry("quote", "C") };
    const rows = await checkClips(tl, [clip("/s_v01.mov")], lookFor({ made, later: { "/s_v01.mov": ["/s_v03.mov", "/s_v02.mov"] } }));
    assert.deepEqual(kinds(rows[0]), ["maybe-newer"]);
    assert.match(rows[0].flags[0].text, /s_v02\.mov/);
  });

  test("file names say the type: Text's old label too", () => {
    assert.deepEqual(fromFileName("/x/Quote_a-b_4K_v03.mov"), { type: "quote", name: "a b" });
    assert.equal(fromFileName("/x/Framed_hello_v01.mov").type, "framed");
    assert.equal(fromFileName("/x/FullSlide_hello_v01.mov").type, "fullSlide");
    assert.equal(fromFileName("/x/Slides_hello_v01.mov").type, "fullSlide");
    assert.equal(fromFileName("/x/holiday.mov").type, null);
  });

  test("a teammate's shared graphic says whose it is; my own doesn't", async () => {
    const made = { "/a_v01.mov": { ...entry("quote", "A"), by: "Jordan", shared: true }, "/b_v01.mov": { ...entry("quote", "B"), by: "Alex", shared: true } };
    const rows = await checkClips(tl, [clip("/a_v01.mov"), clip("/b_v01.mov", { start: 900 })], { ...lookFor({ made }), me: "Alex" });
    assert.deepEqual(rows.map(kinds), [["by"], []]);
    assert.match(rows[0].flags[0].text, /^Jordan's graphic/);
  });

  // B's graphic saved on B's Mac (offline here), then exported again into the project folder.
  const moved = (onTimeline = false) => {
    const old = { ...entry("sidePanel", "G"), file: "/Users/b/Desktop/SidePanel_x_v01.mov", createdAt: "2026-11-24T09:00:00.000Z", by: "Jordan", shared: true };
    const again = { ...entry("sidePanel", "G"), file: "/Volumes/TeamShare/Job/SidePanel_x_v01.mov", createdAt: "2026-11-24T11:00:00.000Z" };
    const other = { ...entry("sidePanel", "H"), file: "/Volumes/TeamShare/Job/SidePanel_y_v01.mov", createdAt: "2026-11-24T12:00:00.000Z" };
    const clips = [clip(old.file, { slid: true }), ...(onTimeline ? [clip(again.file, { start: 900, slid: true })] : [])];
    const look = { ...lookFor({ made: { [old.file]: old, [again.file]: again }, missing: [old.file] }), me: "Alex", exportsOf: async (g) => [old, again, other].filter((e) => e.props.graphicId === g) };
    return { old, again, clips, look };
  };

  test("a newer version saved in another folder, with its file to swap in", async () => {
    const { again, clips, look } = moved();
    const [row] = await checkClips(tl, clips, look);
    assert.deepEqual(kinds(row), ["offline", "newer", "by"]);
    const newer = row.flags.find((f) => f.kind === "newer");
    assert.equal(newer.file, again.file);
    assert.match(newer.text, /in another folder: SidePanel_x_v01\.mov \(in Job\)/);
  });

  test("not when that newer version is on the timeline already", async () => {
    const { clips, look } = moved(true);
    const rows = await checkClips(tl, clips, look);
    assert.deepEqual(kinds(rows[0]), ["offline", "by"]);
  });

  test("sizes read as the team says them", () => {
    assert.equal(sizeName(3840, 2160), "4K");
    assert.equal(sizeName(1920, 1080), "1080p");
    assert.equal(sizeName(1280, 720), "1280 × 720");
  });

  test("later versions: same name, higher number, newest first", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mgm-later-"));
    for (const f of ["Quote_x_v01.mov", "Quote_x_v02.mov", "Quote_x_v10.mov", "Quote_x_4K_v03.mov", "Quote_y_v05.mov"]) fs.writeFileSync(path.join(dir, f), "");
    assert.deepEqual((await laterVersions(path.join(dir, "Quote_x_v02.mov"))).map((f) => path.basename(f)), ["Quote_x_v10.mov"]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
