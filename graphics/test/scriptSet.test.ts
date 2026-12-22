import assert from "node:assert/strict";
import { test } from "node:test";
import { GRAPHICS } from "../src/mgm/registry";
import { canGo, eachGraphic, followLook, freshSet, movedSince, movedTo, ownNames, putGraphic, savedAs, signature, stateOf } from "../ui/scriptSet";

const fresh = (t: string, p: object = {}) => ({ ...(GRAPHICS as any)[t].defaults, ...p }) as Record<string, any>;
const mark = (key: string, at?: number) => ({ set: "set-one", cue: "c1", key, ...(at === undefined ? {} : { at }) });
const when = (at: number, timeline = "t1") => ({ timeline, fps: 25, at, until: null, words: [] }) as any;

test("a graphic's changes stay with its cue, and each way it's been made keeps its own", () => {
  const start = freshSet("Week 1", []);
  const a = putGraphic(start, mark("quote"), { type: "quote", props: fresh("quote", { quote: "One" }) });
  const b = putGraphic(a, mark("quote"), { type: "quote", props: fresh("quote", { quote: "Two" }), name: "Mine" });
  assert.equal(b.graphics.c1.props.quote, "Two");
  assert.equal(putGraphic(b, mark("quote"), { type: "quote", props: fresh("quote", { quote: "Two" }), name: "Mine" }), b);
  const c = putGraphic(b, mark("words"), { type: "framed", props: fresh("framed", { text: "Words" }) });
  assert.equal(c.picks.c1, "words");
  assert.deepEqual([savedAs(c, "c1", "quote")?.props.quote, savedAs(c, "c1", "quote")?.name], ["Two", "Mine"]);
  const d = putGraphic(c, mark("quote"), { type: "quote", props: savedAs(c, "c1", "quote")!.props, name: "Mine" });
  assert.equal(d.graphics.c1.type, "quote");
  assert.deepEqual(Object.keys(d.graphics.c1.others!), ["words"]);
});

test("where a graphic is up to follows its export and what's been changed since", () => {
  const props = fresh("quote", { quote: "One", graphicId: "g" });
  const g = { key: "quote", type: "quote" as const, props };
  const sent = { ...g, sent: { id: "e", sig: signature("quote", props) } };
  const item = (status: string, id = "e") => [{ id, status, props: { graphicId: "g" } }];
  assert.equal(stateOf(undefined, [], true), "new");
  assert.equal(stateOf(g, [], true), "ready");
  assert.equal(stateOf(sent, item("rendering"), true), "exporting");
  assert.equal(stateOf(sent, [], false), "exporting");
  assert.equal(stateOf(sent, item("done"), true), "done");
  assert.equal(stateOf(sent, item("failed"), true), "failed");
  assert.equal(stateOf(sent, item("done", "a-retry"), true), "done");
  // Gone from the list without finishing (the app was closed on it): it goes again.
  assert.equal(stateOf(sent, [], true), "ready");
  assert.equal(stateOf({ ...sent, sent: { ...sent.sent, done: true } }, [], true), "done");
  assert.equal(stateOf({ ...sent, props: { ...props, quote: "Two" } }, item("done"), true), "changed");
  assert.deepEqual((["new", "ready", "exporting", "done", "changed", "failed"] as const).filter(canGo), ["ready", "changed", "failed"]);
});

test("only what's seen counts as a change", () => {
  const p = fresh("quote", { quote: "One", resolveAt: { timeline: "t", frame: 5, timed: 1 } });
  const s = signature("quote", p, "A");
  assert.equal(signature("quote", { ...p, fps: 30, graphicId: "x", fromScript: mark("quote"), resolveAt: { timeline: "t", frame: 5, timed: 2 }, itemTimes: null }, "A"), s);
  assert.notEqual(signature("quote", { ...p, resolveAt: { timeline: "t", frame: 6 } }, "A"), s);
  assert.notEqual(signature("quote", p, "B"), s);
});

test("a graphic follows its words when the cut moves, as far from them as it was put", () => {
  const g = { key: "quote", type: "quote" as const, props: fresh("quote", { quote: "One", fromScript: mark("quote", 10), resolveAt: { timeline: "t1", frame: 262 }, itemTimes: { a: 1 } }) };
  assert.equal(movedSince(g, null), null);
  assert.equal(movedSince(g, when(10.3)), null);
  assert.equal(movedSince(g, when(20)), "moved");
  const m = movedTo(g, when(20));
  assert.equal(m.props.resolveAt.frame, 262 + 250);
  assert.deepEqual(m.props.itemTimes, { a: 1 });
  assert.equal(movedSince(m, when(20)), null);
  const loose = { key: "quote", type: "quote" as const, props: fresh("quote", { quote: "One", fromScript: mark("quote") }) };
  assert.equal(movedSince(loose, when(20)), "unplaced");
  assert.equal(movedSince(movedTo(loose, when(20)), when(20)), null);
});

test("the script's background reaches every graphic but those given their own", () => {
  const was = { colour: "a", backgroundStyle: "gradient" };
  const now = { colour: "a", backgroundStyle: "solid" };
  const g = (props: object) => ({ key: "k", type: "quote" as const, props: { ...was, ...props } as any });
  assert.equal(followLook(g({}), was, now).props.backgroundStyle, "solid");
  const own = g({ backgroundStyle: "grid" });
  assert.equal(followLook(own, was, now), own);
  const s = { ...freshSet("x", []), graphics: { a: { ...g({}), others: { o: g({}) } }, b: own } };
  const all = eachGraphic(s, (v) => followLook(v, was, now), true);
  assert.deepEqual([all.graphics.a.others!.o.props.backgroundStyle, all.graphics.b.props.backgroundStyle], ["solid", "grid"]);
});

test("graphics going out together don't share a file name", () => {
  const q = (name: string) => ({ type: "quote" as const, name });
  assert.deepEqual(ownNames([q("Boats"), q("boats!"), { type: "chart", name: "Boats" }], [q("Boats 2")]), ["Boats", "boats! 3", "Boats"]);
  const long = "A very long name that goes on past forty letters indeed";
  const [a, b] = ownNames([q(long), q(long)]);
  assert.equal(a, long);
  assert.match(b, / 2$/);
  assert.ok(b.length <= 40);
});
