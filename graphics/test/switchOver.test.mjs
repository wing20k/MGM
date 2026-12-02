// Moving a Mac from 3.x (2 Dec 2026): the data folder copied before first use, Resolve's scripts written by the
// desktop app, and version 3 moved to the Trash when asked. Each test works in a folder of its own under the system's temp folder.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { backUpOlderData, MARKER } from "../lib/dataBackup.mjs";
import { findOldVersion, removeOldVersion } from "../lib/oldVersion.mjs";
import { notLasting, OPEN_NAME, openScript, resolveScript, SCRIPT_NAME, writeResolveScript } from "../lib/resolveScript.mjs";

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), "mgm-test-"));
const write = (file, text = "x") => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const quiet = { log: () => {}, now: new Date(2026, 11, 2, 9, 30) };

describe("backing up an older version's data", () => {
  test("a 3.x folder is copied beside itself, without the desktop app's browser files, and marked", () => {
    const root = scratch();
    const data = path.join(root, "Motion Graphics Maker");
    write(path.join(data, "settings.json"), '{"items":[]}');
    write(path.join(data, "draft.json"));
    write(path.join(data, "uploads", "a.png"));
    write(path.join(data, "made", "x.json"));
    write(path.join(data, "Cache", "Cache_Data", "f_0001"));
    write(path.join(data, "Local Storage", "leveldb", "LOG"));
    write(path.join(data, "window-bounds.json"));
    write(path.join(data, "SingletonCookie"));

    const copy = backUpOlderData(data, quiet);
    assert.equal(copy, path.join(root, "Motion Graphics Maker backup 2026-12-02"));
    assert.deepEqual(fs.readdirSync(copy).sort(), ["draft.json", "made", "settings.json", "uploads"]);
    assert.equal(fs.readFileSync(path.join(copy, "settings.json"), "utf8"), '{"items":[]}');
    assert.ok(fs.existsSync(path.join(copy, "uploads", "a.png")));
    // The original is untouched but for the marker.
    assert.ok(fs.existsSync(path.join(data, "Cache", "Cache_Data", "f_0001")));
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, MARKER), "utf8")).backup, copy);
    assert.ok(!fs.existsSync(path.join(copy, MARKER)));
  });

  test("only once", () => {
    const root = scratch();
    const data = path.join(root, "Motion Graphics Maker");
    write(path.join(data, "settings.json"));
    assert.ok(backUpOlderData(data, quiet));
    write(path.join(data, "settings.json"), "changed by 4.0");
    assert.equal(backUpOlderData(data, quiet), null);
    assert.equal(fs.readdirSync(root).length, 2);
  });

  test("a copy already there that day is kept: the next gets a number", () => {
    const root = scratch();
    const data = path.join(root, "Motion Graphics Maker");
    write(path.join(data, "settings.json"), "new");
    write(path.join(root, "Motion Graphics Maker backup 2026-12-02", "settings.json"), "old");
    const copy = backUpOlderData(data, quiet);
    assert.equal(path.basename(copy), "Motion Graphics Maker backup 2026-12-02 2");
    assert.equal(fs.readFileSync(path.join(root, "Motion Graphics Maker backup 2026-12-02", "settings.json"), "utf8"), "old");
  });

  test("a new or missing folder is only marked", () => {
    const root = scratch();
    const missing = path.join(root, "Motion Graphics Maker");
    assert.equal(backUpOlderData(missing, quiet), null);
    assert.deepEqual(fs.readdirSync(root), ["Motion Graphics Maker"]);
    assert.deepEqual(fs.readdirSync(missing), [MARKER]);

    const browserOnly = path.join(root, "Other");
    write(path.join(browserOnly, "Cache", "x"));
    assert.equal(backUpOlderData(browserOnly, quiet), null);
    assert.ok(fs.existsSync(path.join(browserOnly, MARKER)));
  });
});

describe("Resolve's scripts", () => {
  // Tests run bundled, from the repo or from graphics/.
  const lua = ["graphics/lib/resolve-edit.lua", "lib/resolve-edit.lua"].map((p) => path.resolve(p)).find((p) => fs.existsSync(p));
  const source = fs.readFileSync(lua, "utf8");
  const app = "/Applications/Motion Graphics Maker.app";

  test("names the app and the data folder's request file", () => {
    const text = resolveScript(app, "/Users/x/Library/Application Support/Motion Graphics Maker", source);
    assert.match(text, /local APP = \[\[\/Applications\/Motion Graphics Maker\.app\]\]/);
    assert.match(text, /local REQUEST = \[\[\/Users\/x\/Library\/Application Support\/Motion Graphics Maker\/edit-request\.txt\]\]/);
    assert.ok(!text.includes("__APP__") && !text.includes("__REQUEST__"));
  });

  test("replaces version 3's two scripts, and leaves the same ones alone", () => {
    const dir = scratch();
    write(path.join(dir, SCRIPT_NAME), "local APP = [[/Users/x/Applications/Motion Graphics Maker/Motion Graphics Maker.app]]");
    write(path.join(dir, OPEN_NAME), "local app = [[/Users/x/Applications/Motion Graphics Maker/Motion Graphics Maker.app]]");
    assert.equal(writeResolveScript({ appBundle: app, dataDir: "/data", scriptsDir: dir, source }), "written");
    assert.match(fs.readFileSync(path.join(dir, SCRIPT_NAME), "utf8"), /local APP = \[\[\/Applications\/Motion Graphics Maker\.app\]\]/);
    assert.equal(fs.readFileSync(path.join(dir, OPEN_NAME), "utf8"), openScript(app));
    assert.match(openScript(app), /local app = \[\[\/Applications\/Motion Graphics Maker\.app\]\]/);
    assert.equal(writeResolveScript({ appBundle: app, dataDir: "/data", scriptsDir: dir, source }), "same");
  });

  test("tidies away the edit script an earlier beta put in Scripts/Edit, but nobody else's", () => {
    const dir = scratch();
    const old = scratch();
    write(path.join(old, SCRIPT_NAME), resolveScript("/elsewhere/Motion Graphics Maker.app", "/data", source));
    assert.equal(writeResolveScript({ appBundle: app, dataDir: "/data", scriptsDir: dir, oldDir: old, source }), "written");
    assert.deepEqual(fs.readdirSync(old), []);

    write(path.join(old, SCRIPT_NAME), "-- someone's own script of that name");
    assert.equal(writeResolveScript({ appBundle: app, dataDir: "/data", scriptsDir: dir, oldDir: old, source }), "same");
    assert.deepEqual(fs.readdirSync(old), [SCRIPT_NAME]);
  });

  test("not without Resolve, or from a copy that won't stay where it is", () => {
    const dir = scratch();
    assert.equal(writeResolveScript({ appBundle: app, dataDir: "/data", resolveApp: path.join(dir, "none.app"), source }), "no Resolve");
    for (const [bundle, why] of [
      ["/usr/local/bin", "not an app"],
      ["/Volumes/Motion Graphics Maker/Motion Graphics Maker.app", "running from a disk image"],
      ["/private/var/folders/ab/T/AppTranslocation/1234/d/Motion Graphics Maker.app", "running from macOS's temporary copy"],
      ["/Users/x/Documents/mgm/output/release/mac-arm64/Motion Graphics Maker.app", "running from a build folder"],
    ]) {
      assert.equal(notLasting(bundle), why);
      assert.equal(writeResolveScript({ appBundle: bundle, dataDir: "/data", scriptsDir: dir, source }), why);
    }
    assert.deepEqual(fs.readdirSync(dir), []);
    assert.equal(notLasting(app), null);
    assert.equal(notLasting("/Users/x/Applications/Motion Graphics Maker.app"), null);
  });
});

describe("version numbers", () => {
  test("betas come before their release, and in order", async () => {
    const { newer } = await import("../lib/changelog.mjs");
    assert.equal(newer("4.0.0", "4.0.0-beta.1"), true);
    assert.equal(newer("4.0.0-beta.1", "4.0.0"), false);
    assert.equal(newer("4.0.0-beta.2", "4.0.0-beta.1"), true);
    assert.equal(newer("4.0.0-beta.10", "4.0.0-beta.9"), true);
    assert.equal(newer("4.0.0-beta.1", "3.14.2"), true);
    assert.equal(newer("4.0.1", "4.0.0"), true);
    assert.equal(newer("4.0.0", "4.0.0"), false);
    assert.equal(newer("4.0.0-beta.1", "4.0.0-beta.1"), false);
  });
});

describe("removing version 3", () => {
  const install = (version = "3.14.2") => {
    const dir = path.join(scratch(), "Motion Graphics Maker");
    write(path.join(dir, "app", "package.json"), JSON.stringify({ version }));
    write(path.join(dir, "Motion Graphics Maker.app", "Contents", "Info.plist"));
    write(path.join(dir, "node", "bin", "node"));
    return dir;
  };
  const toTrash = (bin) => async (p) => fs.renameSync(p, path.join(bin, path.basename(p)));

  test("found only where version 3 is", () => {
    const dir = install();
    assert.deepEqual(findOldVersion(dir), { path: dir, version: "3.14.2" });
    assert.equal(findOldVersion(install("4.0.0")), null);
    assert.equal(findOldVersion(path.join(scratch(), "nothing")), null);
  });

  test("moved to the Trash, unless it's open", async () => {
    const dir = install();
    const bin = scratch();
    assert.deepEqual(await removeOldVersion({ dir, trash: toTrash(bin), running: async () => true }), {
      ok: false,
      reason: "Version 3 is open. Quit it (Motion Graphics Maker › Quit in its window), then try again.",
    });
    assert.ok(fs.existsSync(dir));
    assert.deepEqual(await removeOldVersion({ dir, trash: toTrash(bin), running: async () => false }), { ok: true, version: "3.14.2" });
    assert.ok(!fs.existsSync(dir));
    assert.ok(fs.existsSync(path.join(bin, "Motion Graphics Maker", "app", "package.json")));
  });

  test("never a folder that isn't version 3", async () => {
    const dir = install("4.0.0");
    let trashed = false;
    const r = await removeOldVersion({ dir, trash: async () => (trashed = true), running: async () => false });
    assert.equal(r.ok, false);
    assert.equal(trashed, false);
  });
});
