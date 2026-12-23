// Motion Graphics Maker's panel in Premiere Pro (4 Dec 2026). It runs in the background while Premiere is open, panel
// shown or not: every 2 s it checks in with the app (installed on 3210, the dev copy on 3211), saying what sequence
// is open, and takes any graphics waiting for it. Each goes into a "Motion Graphics Maker" bin and, if asked, onto the
// open sequence: at its start marker (timed from a Premiere markers file) or the playhead, on the lowest video track
// from V2 up that's free for its length, so nothing is covered or moved. One that isn't the sequence's size is scaled
// to fit (a 4K graphic in a 1080 sequence would show only its middle). The panel itself only shows that it's
// connected and what it last added. Run by main.js, with Premiere's `require`.
const ppro = require("premierepro");

const VERSION = "0.3.0";
const PORTS = [3210, 3211];
const TICKS_PER_SECOND = 254016000000;
const BIN = "Motion Graphics Maker";
const $ = (id) => document.getElementById(id);

const logLines = [];
const log = (line) => {
  logLines.push(line);
  console.log(`[MGM] ${line}`);
  if ($("log")) $("log").textContent = logLines.slice(-40).join("\n");
};
const show = (id, text, kind) => {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  if (kind) el.className = kind;
};

let port = Number(localStorage.getItem("mgm.port")) || PORTS[0];
const post = async (p, path, body) => {
  const res = await fetch(`http://127.0.0.1:${p}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 160)}`);
  return JSON.parse(text);
};

const fpsOf = async (seq) => TICKS_PER_SECOND / Number(await seq.getTimebase());

// Which app files this panel was installed from (build.txt, written by the app's install button), so the app can say
// when it's out of date.
let build = "";
(async () => {
  try {
    const folder = await require("uxp").storage.localFileSystem.getPluginFolder();
    build = (await (await folder.getEntry("build.txt")).read()).trim();
  } catch {
    // installed by hand: no stamp
  }
})();

// Marker colours by index, from Premiere's own names (MAGNETA is its old spelling).
const colourNames = (() => {
  const names = {};
  try {
    for (const [k, v] of Object.entries(ppro.Constants?.MarkerColor ?? {})) {
      if (typeof v !== "number" || k === "MAGNETA") continue;
      names[v] = k.charAt(0) + k.slice(1).toLowerCase();
    }
  } catch {}
  return names;
})();
const colourOf = (m) => {
  try {
    const i = m.getColorIndex();
    return colourNames[i] ?? `Colour ${i + 1}`;
  } catch {
    return "Marker";
  }
};

// The app's questions (6 Dec 2026).
const ANSWERS = {
  // The open sequence's markers, with its playhead: the app times a graphic from them as from Resolve's.
  markers: async () => {
    const project = await ppro.Project.getActiveProject();
    if (!project) throw new Error("No project is open in Premiere.");
    const seq = await project.getActiveSequence();
    if (!seq) throw new Error("No sequence is open in Premiere.");
    const owner = await ppro.Markers.getMarkers(seq);
    const markers = owner.getMarkers().map((m) => ({ seconds: m.getStart().seconds, name: m.getName() || m.getComments() || "", colour: colourOf(m) }));
    markers.sort((a, b) => a.seconds - b.seconds);
    return { project: project.name, sequence: seq.name, fps: Math.round((await fpsOf(seq)) * 1000) / 1000, playhead: (await seq.getPlayerPosition()).seconds, markers };
  },
  // Removes markers the app used ({ seconds, colour }), if that sequence is still open; says how many went.
  removeMarkers: async ({ sequence, markers = [] }) => {
    const project = await ppro.Project.getActiveProject();
    const seq = project && (await project.getActiveSequence());
    if (!seq || seq.name !== sequence) throw new Error(`“${sequence}” isn't the open sequence any more.`);
    const fps = await fpsOf(seq);
    const owner = await ppro.Markers.getMarkers(seq);
    const gone = owner.getMarkers().filter((m) => markers.some((u) => Math.abs(u.seconds - m.getStart().seconds) < 0.5 / fps && u.colour === colourOf(m)));
    if (gone.length) {
      project.lockedAccess(() => {
        project.executeTransaction((ca) => {
          for (const m of gone) ca.addAction(owner.createRemoveMarkerAction(m));
        }, "Remove the markers a graphic was timed from");
      });
    }
    return { removed: gone.length };
  },
};

// What's open, for the app (the Export bar shows it, and sizes and times from it).
const openNow = async () => {
  const project = await ppro.Project.getActiveProject();
  if (!project) return { project: null, sequence: null };
  const seq = await project.getActiveSequence();
  let sequence = null;
  if (seq) {
    sequence = { name: seq.name, fps: Math.round((await fpsOf(seq)) * 1000) / 1000 };
    try {
      const r = await seq.getFrameSize();
      if (r && r.width > 0 && r.height > 0) Object.assign(sequence, { width: r.width, height: r.height });
    } catch (e) {
      log(`frame size: ${e.message}`);
    }
  }
  return { project: { name: project.name, path: project.path ?? "" }, sequence };
};

// The bin at the project's root, made if it isn't there.
const binOf = async (project) => {
  const root = await project.getRootItem();
  const find = async () => (await root.getItems()).find((i) => i.name === BIN);
  let bin = await find();
  if (!bin) {
    project.lockedAccess(() => {
      project.executeTransaction((ca) => ca.addAction(root.createBinAction(BIN, false)), "Make the Motion Graphics Maker bin");
    });
    bin = await find();
  }
  return bin ? ppro.FolderItem.cast(bin) : null;
};

// The bin's item for `file` (and the clip cast from it), imported if it isn't there. The bin's own item is what the
// sequence editor takes: the cast clip gives "Invalid parameter".
const itemFor = async (project, bin, file) => {
  const lookIn = bin ?? (await project.getRootItem());
  const find = async () => {
    for (const item of await lookIn.getItems()) {
      try {
        const clip = ppro.ClipProjectItem.cast(item);
        if (clip && (await clip.getMediaFilePath()) === file) return { item, clip };
      } catch {
        // a bin
      }
    }
    return null;
  };
  const had = await find();
  if (had) return had;
  if (!(await project.importFiles([file], true, bin, false))) throw new Error("Premiere couldn't import it.");
  const got = await find();
  if (!got) throw new Error("Premiere imported it, but it isn't in the bin.");
  return got;
};

// The lowest video track from V2 up with nothing in [start, end); the next new one if none is free.
const freeTrack = async (seq, start, end) => {
  const count = await seq.getVideoTrackCount();
  for (let i = 1; i < count; i++) {
    const track = await seq.getVideoTrack(i);
    let taken = false;
    for (const c of track.getTrackItems(1, false)) {
      if ((await c.getStartTime()).seconds < end - 1e-6 && (await c.getEndTime()).seconds > start + 1e-6) {
        taken = true;
        break;
      }
    }
    if (!taken) return i;
  }
  return count;
};

// The same for sound, from A2 down: A1 is left for what's said.
const freeAudioTrack = async (seq, start, end) => {
  const count = await seq.getAudioTrackCount();
  for (let i = 1; i < count; i++) {
    const track = await seq.getAudioTrack(i);
    let taken = false;
    for (const c of track.getTrackItems(1, false)) {
      if ((await c.getStartTime()).seconds < end - 1e-6 && (await c.getEndTime()).seconds > start + 1e-6) {
        taken = true;
        break;
      }
    }
    if (!taken) return i;
  }
  return count;
};

const addOne = async (job, info) => {
  const name = job.file.split("/").pop();
  const project = await ppro.Project.getActiveProject();
  if (!project) return { ok: false, reason: "No project is open in Premiere." };
  const bin = await binOf(project);
  const { item, clip } = await itemFor(project, bin, job.file);
  log(`Imported ${name}`);
  if (!job.place) return { ok: true };
  const seq = await project.getActiveSequence();
  if (!seq) return { ok: true, reason: "No sequence open, so it's in the bin only." };

  let scaled = false;
  const s = info.sequence;
  if (s?.width && job.width && (s.width !== job.width || s.height !== job.height)) {
    try {
      project.lockedAccess(() => {
        scaled = project.executeTransaction((ca) => ca.addAction(clip.createSetScaleToFrameSizeAction()), "Scale to frame size");
      });
      log(`Scale to frame size (${job.width}×${job.height} in ${s.width}×${s.height}): ${scaled}`);
    } catch (e) {
      log(`Scale to frame size failed: ${e.message}`);
    }
  }

  const zero = (await seq.getZeroPoint()).seconds;
  const at = typeof job.at === "number" ? ppro.TickTime.createWithSeconds(Math.max(0, job.at - zero)) : await seq.getPlayerPosition();
  const length = job.seconds || 10;
  const track = await freeTrack(seq, at.seconds, at.seconds + length);
  const audio = job.sound ? await freeAudioTrack(seq, at.seconds, at.seconds + length) : 0;
  const editor = ppro.SequenceEditor.getEditor(seq);
  let ok = false;
  project.lockedAccess(() => {
    ok = project.executeTransaction((ca) => ca.addAction(editor.createOverwriteItemAction(item, at, track, audio)), "Add a Motion Graphics Maker graphic");
  });
  log(`${ok ? "Placed" : "Couldn't place"} ${name} at ${at.seconds.toFixed(2)} s on V${track + 1}${job.sound ? ` and A${audio + 1}` : ""}`);
  if (!ok) return { ok: true, sequence: seq.name, reason: "Premiere wouldn't put it on the sequence, so it's in the bin only." };
  return { ok: true, sequence: seq.name, track, scaled };
};

const recent = [];
const showRecent = () => {
  const ul = $("recent");
  if (!ul) return;
  ul.innerHTML = "";
  for (const r of recent) {
    const li = document.createElement("li");
    li.textContent = r;
    ul.append(li);
  }
};

let busy = false;
const tick = async () => {
  if (busy) return;
  busy = true;
  try {
    let info = { project: null, sequence: null };
    try {
      info = await openNow();
    } catch (e) {
      log(`reading Premiere: ${e.message}`);
    }
    let r = null;
    for (const p of [port, ...PORTS.filter((x) => x !== port)]) {
      try {
        r = await post(p, "/api/premiere/checkin", { version: VERSION, build, ...info });
        if (p !== port) {
          port = p;
          localStorage.setItem("mgm.port", String(p));
        }
        break;
      } catch {
        // not on this port
      }
    }
    if (!r) {
      show("status", "Motion Graphics Maker isn't open.", "muted");
      return;
    }
    if (r.off) {
      show("status", "Premiere is turned off in Motion Graphics Maker (Settings › Integrations).", "muted");
      return;
    }
    show("status", `Connected to Motion Graphics Maker ${r.app}${port === 3211 ? " (dev)" : ""}.`, "ok");
    show("sequence", info.sequence ? `${info.sequence.name}: ${info.sequence.width ?? "?"} × ${info.sequence.height ?? "?"}, ${info.sequence.fps} fps` : "No sequence open.", "muted");
    for (const a of r.asks ?? []) {
      let answer;
      try {
        if (!ANSWERS[a.kind]) throw new Error(`This panel can't do “${a.kind}”: install it again from the app's Settings.`);
        answer = { id: a.id, ok: true, data: await ANSWERS[a.kind](a.payload ?? {}) };
      } catch (e) {
        log(`${a.kind}: ${e.message}`);
        answer = { id: a.id, ok: false, error: e.message };
      }
      try {
        await post(port, "/api/premiere/answer", answer);
      } catch (e) {
        log(`answering: ${e.message}`);
      }
    }
    for (const job of r.jobs ?? []) {
      let report;
      try {
        report = await addOne(job, info);
      } catch (e) {
        log(`${job.file}: ${e.stack || e}`);
        report = { ok: false, reason: e.message };
      }
      const name = job.file.split("/").pop();
      recent.unshift(report.ok ? `${name}${Number.isInteger(report.track) ? ` · V${report.track + 1}` : " · in the bin"}` : `${name} · ${report.reason}`);
      recent.splice(5);
      showRecent();
      try {
        await post(port, "/api/premiere/done", { id: job.id, ...report });
      } catch (e) {
        log(`reporting back: ${e.message}`);
      }
    }
  } finally {
    busy = false;
  }
};

if (globalThis.__mgmTimer) clearInterval(globalThis.__mgmTimer);
if (globalThis.__mgmBeat) clearInterval(globalThis.__mgmBeat);
globalThis.__mgmTimer = setInterval(() => void tick(), 2000);
void tick();
log(`Panel ${VERSION} running.`);
