// Timings from a markers file (4 Dec 2026): Premiere Pro's File › Export › Markers, in either of its encodings.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodeMarkers, guessFps, readMarkersFile, tcSeconds } from "../ui/markersFile";

const CSV = [
  "Marker Name,Description,In,Out,Duration,Marker Type",
  "Start,,00:00:10:00,00:00:10:00,00:00:00:00,Comment",
  '"Second, with a comma",,00:00:14:12,00:00:14:12,00:00:00:00,Comment',
  ",The first bullet,00:00:12:00,00:00:12:00,00:00:00:00,Comment",
].join("\r\n");

describe("markers files", () => {
  test("a comma CSV: in time order, names or descriptions, times at the frame rate", () => {
    const f = readMarkersFile(CSV, 25)!;
    assert.deepEqual(f.markers.map((m) => m.name), ["Start", "The first bullet", "Second, with a comma"]);
    assert.deepEqual(f.markers.map((m) => m.seconds), [10, 12, 14.48]);
    assert.equal(f.maxFrame, 12);
  });

  test("UTF-16 LE with a byte order mark and tabs (Premiere before 25.6)", () => {
    const text = CSV.replace(/,/g, "\t").replace('"Second\t with a comma"', "Second");
    const utf16 = new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([...text].map((c) => c.charCodeAt(0))).buffer)]);
    const f = readMarkersFile(decodeMarkers(utf16), 25)!;
    assert.equal(f.markers.length, 3);
    assert.equal(f.markers[2].name, "Second");
  });

  test("UTF-8 with a byte order mark (25.6 on)", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(CSV)]);
    assert.equal(readMarkersFile(decodeMarkers(bytes), 25)!.markers[0].name, "Start");
  });

  test("no header: the first column of timecodes", () => {
    const f = readMarkersFile("00:00:01:00\tOne\n00:00:02:15\tTwo\n", 30)!;
    assert.deepEqual(f.markers.map((m) => m.seconds), [1, 2.5]);
  });

  test("a real export from Premiere 26 (4 Dec 2026): UTF-8 with a mark, tabs, a trailing tab, no names", () => {
    // Beside the tests (they run bundled from test/.built), wherever they're run from.
    const here = path.dirname(fileURLToPath(import.meta.url));
    const bytes = new Uint8Array(fs.readFileSync(path.join(here, "..", "fixtures", "premiere-26-markers.csv")));
    const f = readMarkersFile(decodeMarkers(bytes), 24)!;
    assert.deepEqual(f.markers.map((m) => m.tc), ["00:01:34:12", "00:01:44:07", "00:01:53:20", "00:02:03:00", "00:02:10:23", "00:02:19:12"]);
    assert.ok(f.markers.every((m) => m.name === ""));
    assert.equal(f.markers[0].seconds, 94.5);
    assert.equal(f.maxFrame, 23);
  });

  test("not a markers file", () => {
    assert.equal(readMarkersFile("name,age\nAnn,4\n", 25), null);
  });

  test("drop-frame and 23.976 timecode", () => {
    // 00:01:00;02 is the first frame number after the skip: 1800 frames in.
    assert.ok(Math.abs(tcSeconds("00:01:00;02", 29.97)! - 1800 / 29.97) < 1e-9);
    assert.ok(Math.abs(tcSeconds("00:10:00;00", 29.97)! - 17982 / 29.97) < 1e-9);
    assert.ok(Math.abs(tcSeconds("00:00:01:00", 23.976)! - 24 / 23.976) < 1e-9);
  });

  test("the frame rate guessed from the frames seen", () => {
    const f = readMarkersFile("In\n00:00:01:27\n", 30)!;
    assert.equal(guessFps(f, 25), 30);
    assert.equal(guessFps(f, 30), 30);
    assert.equal(guessFps(readMarkersFile("In\n00:00:01;10\n", 30)!, 25), 29.97);
  });
});
