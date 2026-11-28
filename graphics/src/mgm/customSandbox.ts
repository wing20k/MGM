// Where a Custom graphic's pasted code runs, sealed off from the app. The code is a
// drawing function from your own chatbot, so it's treated as a stranger's:
//
// - It runs in a Worker started inside a sandboxed frame (`sandbox="allow-scripts"`, no
//   allow-same-origin). The frame has no origin of its own, so it can't read the app, its
//   storage or its server (which turns away pages that aren't its own), and its Content
//   Security Policy allows no network at all: no fetch, pictures, fonts or sockets from
//   anywhere. The Worker it starts takes on the same policy, and the code also finds the
//   network calls gone.
// - The code only gets a canvas to draw on, the moment to draw, and what it's handed (the
//   brand colours, the pictures added to the graphic, a few helpers). It gives back the
//   frame as a picture, which the graphic draws.
// - A frame that takes too long (a loop that never ends) stops the Worker, which the
//   frame's own page can always do: nothing the code does can hold up the app or an export.
//
// The messages: the graphic sends { kind: "hello" } until the frame answers "loaded",
// then { kind: "start", code, pictures } once, then
// { kind: "draw", id, t, width, height, info, settings } per frame (settings: the editor's
// changes, by name), and gets back { kind: "ready", settings } (what the code lets be changed) or { kind: "frame", id, bitmap } or { kind: "error", id?, message, line? }.
// { kind: "stop" } ends the Worker (the next "start" makes a new one).

// A setting's value is given as it is (info.settings.caption is the words), but chatbots
// often read it as the object it was written as (info.settings.caption.words). In the Worker
// only, a value answers to its own kind's name (and "value", and "color"), so that works too.
export const FORGIVE = String.raw`
for (const [proto, names] of [
  [String.prototype, ["words", "colour", "color", "value"]],
  [Number.prototype, ["size", "number", "seconds", "value"]],
  [Array.prototype, ["place", "value"]],
]) {
  for (const name of names) {
    if (!(name in proto)) Object.defineProperty(proto, name, { get() { return proto === Array.prototype ? this : this.valueOf(); }, configurable: true });
  }
}
`;

// The Worker: runs the pasted code. `info` is rebuilt for each frame from plain data,
// with the helpers added here, so nothing but numbers and pictures cross over.
const WORKER = String.raw`
"use strict";
for (const k of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "Worker", "SharedWorker", "indexedDB", "caches", "WebTransport", "BroadcastChannel"]) {
  try { Object.defineProperty(self, k, { value: undefined, configurable: false, writable: false }); } catch (e) {}
}
// Frames can be drawn in any order and on several pages at once, so the code mustn't
// keep time itself or pick numbers at random: it's told so, by name, if it tries.
const refuse = (what, instead) => () => { throw new Error(what + " can't be used here: " + instead); };
Math.random = refuse("Math.random()", "use random(seed), which gives the same number for the same seed on every frame.");
Date.now = refuse("Date.now()", "use t, the time in seconds this frame is drawn at.");
if (self.performance) self.performance.now = refuse("performance.now()", "use t, the time in seconds this frame is drawn at.");

let draw = null;
let pictures = [];
let photos = []; // a photo set: many interchangeable pictures, not seen by the chatbot
let canvas = null;

// The code's own settings (const settings = { name: { label, size: 24 }, … }): what the
// editor can change. Read once when the code starts, as plain data for the form; each
// frame they're set from the editor's changes, both in the code's own object and in
// info.settings, so the code can read either.
const KINDS = ["size", "place", "words", "colour", "seconds", "number"];
${FORGIVE}let declared = null;
let list = [];
const readSettings = (s) => {
  if (!s || typeof s !== "object") return [];
  const out = [];
  for (const [key, d] of Object.entries(s)) {
    if (!d || typeof d !== "object") continue;
    const kind = KINDS.find((k) => k in d);
    if (!kind) continue;
    let value = d[kind];
    if (kind === "place") {
      if (!Array.isArray(value) || value.length < 2) continue;
      value = [Number(value[0]) || 0, Number(value[1]) || 0];
    } else if (kind === "words" || kind === "colour") value = String(value);
    else {
      value = Number(value);
      if (!Number.isFinite(value)) continue;
    }
    const num = (v) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? undefined : Number(v));
    out.push({ key, kind, label: String(d.label || key).slice(0, 60), value, min: num(d.min), max: num(d.max) });
  }
  return out.slice(0, 60);
};
const valueOf = (item, changes) => {
  const v = changes && changes[item.key];
  if (v === undefined || v === null) return item.value;
  if (item.kind === "place") return Array.isArray(v) && v.length >= 2 ? [Number(v[0]) || 0, Number(v[1]) || 0] : item.value;
  if (item.kind === "words" || item.kind === "colour") return String(v);
  return Number.isFinite(Number(v)) ? Number(v) : item.value;
};

// Text size (under Look) scales every font the code sets, so it needs nothing from the code.
let fontScale = 1;
const scaled = (font) => String(font).replace(/(\d*\.?\d+)px/, (_, n) => (Number(n) * fontScale).toFixed(2) + "px");
const scaleFonts = (ctx) => {
  const native = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(ctx), "font");
  if (!native) return;
  // Reading it back gives what the code set, so setting it again doesn't scale it twice.
  let asked = null;
  let applied = null;
  Object.defineProperty(ctx, "font", {
    configurable: true,
    get() {
      const now = native.get.call(this);
      return asked !== null && now === applied ? asked : now;
    },
    set(v) {
      native.set.call(this, scaled(v));
      asked = String(v);
      applied = native.get.call(this);
    },
  });
};

const random = (seed) => {
  let x = Math.sin((Number(seed) || 0) * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = {
  in: (k) => clamp(k) ** 3,
  out: (k) => 1 - (1 - clamp(k)) ** 3,
  inOut: (k) => { k = clamp(k); return k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; },
};
// 0 → 1 over len seconds from start, eased (out by default).
const ramp = (t, start, len, how = "out") => ease[how] ? ease[how]((t - start) / Math.max(1e-6, len)) : clamp((t - start) / Math.max(1e-6, len));

const lineOf = (err) => {
  const m = String(err && err.stack || "").match(/<anonymous>:(\d+):(\d+)/);
  return m ? Number(m[1]) - 3 : undefined;
};

onmessage = (e) => {
  const m = e.data;
  if (m.kind === "start") {
    pictures = m.pictures || [];
    photos = m.photos || [];
    try {
      const got = new Function("random", "clamp", "lerp", "ease", "ramp", "\n" + m.code + "\n;return { draw: typeof draw === 'function' ? draw : undefined, settings: typeof settings === 'undefined' ? undefined : settings };")(random, clamp, lerp, ease, ramp);
      draw = got.draw;
      if (typeof draw !== "function") throw new Error("There's no function called draw. The code needs: function draw(ctx, t, info) { … }");
      declared = got.settings && typeof got.settings === "object" ? got.settings : null;
      list = readSettings(declared);
      postMessage({ kind: "ready", settings: list });
    } catch (err) {
      draw = null;
      postMessage({ kind: "error", message: String(err && err.message || err), line: lineOf(err) });
    }
  } else if (m.kind === "draw") {
    if (!draw) return postMessage({ kind: "error", id: m.id, message: "The code didn't start." });
    try {
      if (!canvas || canvas.width !== m.width || canvas.height !== m.height) {
        canvas = new OffscreenCanvas(m.width, m.height);
        scaleFonts(canvas.getContext("2d"));
      }
      const ctx = canvas.getContext("2d");
      fontScale = Number(m.info.textScale) || 1;
      const settings = {};
      for (const item of list) {
        const v = valueOf(item, m.settings);
        settings[item.key] = v;
        try { declared[item.key][item.kind] = Array.isArray(v) ? v.slice() : v; } catch (e) { /* a frozen object: info.settings still has it */ }
      }
      // Each frame starts blank, with nothing left over from the one before.
      ctx.reset ? ctx.reset() : (ctx.setTransform(1, 0, 0, 1, 0, 0), ctx.clearRect(0, 0, m.width, m.height));
      const info = { ...m.info, width: m.width, height: m.height, pictures, photos, settings, random, clamp, lerp, ease, ramp };
      draw(ctx, m.t, info);
      const bitmap = canvas.transferToImageBitmap();
      postMessage({ kind: "frame", id: m.id, bitmap }, [bitmap]);
    } catch (err) {
      postMessage({ kind: "error", id: m.id, message: String(err && err.message || err), line: lineOf(err) });
    }
  }
};
`;

// The sandboxed frame's own page: starts the Worker, passes messages both ways, and stops
// the Worker when asked. Only the graphic that made the frame (its parent) is answered.
const FRAME = String.raw`
let worker = null;
const source = new Blob([document.getElementById("worker").textContent], { type: "text/javascript" });
const url = URL.createObjectURL(source);
const send = (m, transfer) => parent.postMessage(m, "*", transfer || []);
onmessage = (e) => {
  if (e.source !== parent) return;
  const m = e.data;
  if (m.kind === "hello") return send({ kind: "loaded" });
  if (m.kind === "stop" || m.kind === "start") {
    if (worker) worker.terminate();
    worker = null;
  }
  if (m.kind === "start") {
    try {
      worker = new Worker(url);
    } catch (err) {
      return send({ kind: "error", message: "The sealed-off drawing couldn't start: " + err.message });
    }
    worker.onmessage = (w) => send(w.data, w.data.bitmap ? [w.data.bitmap] : []);
    worker.onerror = (w) => { w.preventDefault(); send({ kind: "error", message: w.message || "The code failed." }); };
    worker.postMessage(m, [...(m.pictures || []), ...(m.photos || [])].map((p) => p.bitmap));
  } else if (m.kind === "draw" && worker) {
    worker.postMessage(m);
  }
};
send({ kind: "loaded" });
`;

/** The sandboxed frame's page (`srcdoc`), with no network allowed to it or its Worker. */
export const SANDBOX_PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:">
</head><body>
<script id="worker" type="text/plain">${WORKER.replace(/<\//g, "<\\/")}</script>
<script>${FRAME}</script>
</body></html>`;
