// Premiere Pro (4 Dec 2026): what the app hands its panel, and when it gives up.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createPremiere, premiereNote, sizeOf, STALE_MS } from "../lib/premiere.mjs";

const clock = () => {
  let t = 1_000_000;
  return { now: () => t, wait: (ms) => (t += ms) };
};

describe("the Premiere hand-off", () => {
  test("connected while the panel checks in, with what's open", () => {
    const c = clock();
    const p = createPremiere({ now: c.now });
    assert.equal(p.status().connected, false);
    p.checkin({ sequence: { name: "Sequence 01", fps: 23.976, width: 1920, height: 1080 } });
    assert.deepEqual(p.status().sequence?.height, 1080);
    c.wait(10_000);
    assert.equal(p.status().connected, false);
    assert.equal(p.status().sequence, null);
  });

  test("a graphic is handed over once, then again if no report comes", () => {
    const c = clock();
    const p = createPremiere({ now: c.now });
    p.add({ id: "a", file: "/x/A_v01.mov", place: true, at: null, seconds: 8, ...sizeOf("4k") });
    const first = p.checkin({});
    assert.equal(first.jobs.length, 1);
    assert.equal(first.jobs[0].width, 3840);
    assert.equal(first.jobs[0].queuedAt, undefined);
    assert.equal(p.checkin({}).jobs.length, 0);
    c.wait(31_000);
    assert.equal(p.checkin({}).jobs.length, 1);
    assert.equal(p.done("a")?.file, "/x/A_v01.mov");
    assert.equal(p.status().waiting, 0);
    assert.equal(p.done("a"), null);
  });

  test("one nobody takes in two minutes is given up on", () => {
    const c = clock();
    const p = createPremiere({ now: c.now });
    p.add({ id: "b", file: "/x/B.mov" });
    c.wait(STALE_MS + 1);
    const r = p.checkin({});
    assert.deepEqual(r.jobs, []);
    assert.deepEqual(r.dropped.map((d) => d.id), ["b"]);
  });

  test("a question goes out at the next check-in, once, and its answer comes back", async () => {
    const c = clock();
    const p = createPremiere({ now: c.now });
    p.checkin({});
    const asked = p.ask("markers");
    const out = p.checkin({}).asks;
    assert.deepEqual(out.map((a) => a.kind), ["markers"]);
    assert.deepEqual(p.checkin({}).asks, []);
    p.answer({ id: out[0].id, ok: true, data: { sequence: "Sequence 01", markers: [] } });
    assert.equal((await asked).sequence, "Sequence 01");
    const failed = p.ask("removeMarkers");
    p.answer({ id: p.checkin({}).asks[0].id, ok: false, error: "Not the open sequence." });
    await assert.rejects(failed, /Not the open sequence/);
  });

  test("no question without a panel, and none waits forever", async () => {
    const c = clock();
    const p = createPremiere({ now: c.now });
    await assert.rejects(p.ask("markers"), /isn't connected/);
    p.checkin({});
    await assert.rejects(p.ask("markers", {}, 20), /didn't answer/);
  });

  test("a panel installed from other files is out of date", () => {
    const c = clock();
    const p = createPremiere({ now: c.now, build: "abc" });
    p.checkin({ build: "abc" });
    assert.equal(p.status().outOfDate, false);
    p.checkin({ build: "old" });
    assert.equal(p.status().outOfDate, true);
    p.checkin({});
    assert.equal(p.status().outOfDate, true);
  });

  test("the exports list's note", () => {
    assert.deepEqual(premiereNote({ ok: true, sequence: "Seq", track: 1, scaled: true }, "t"), { added: true, at: "t", sequence: "Seq", placed: true, track: 1, scaled: true });
    assert.deepEqual(premiereNote({ ok: true }, "t"), { added: true, at: "t" });
    assert.deepEqual(premiereNote({ ok: true, reason: "No sequence open, so it's in the bin only." }, "t"), { added: true, at: "t", reason: "No sequence open, so it's in the bin only." });
    assert.deepEqual(premiereNote({ ok: false, reason: "No sequence open." }), { added: false, reason: "No sequence open." });
  });
});
