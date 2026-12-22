// Transcribing clips on this Mac (22 Dec 2026), so nobody has to have Resolve do it first: the speech model built into
// macOS 26 listens to the camera file (desktop/transcribe, a small helper), and the words are given to the clip in
// Resolve as its transcript. Everything that reads Resolve's transcripts then works as it is, Resolve included. Nothing
// is sent anywhere, and a clip that has a transcript keeps it. Without macOS 26, Resolve transcribes, as before.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const HELPER = process.env.MGM_TRANSCRIBE ?? path.resolve(here, "..", "..", "desktop", "bin", "transcribe");
const QUIET = 3 * 60_000; // the helper reports as it goes: silent this long, it's stuck

const WHY = {
  unreadable: "macOS can't read this kind of file, or it isn't there.",
  "no-sound": "There's no sound in it.",
  "needs-language": "This Mac doesn't have the language yet.",
};

const running = new Set();
process.on("exit", () => running.forEach((p) => p.kill()));

/** Runs the helper, giving each line it prints as its tab-separated parts. */
const helper = (args, onLine, quiet = QUIET, file = HELPER) =>
  new Promise((ok, fail) => {
    const p = spawn(file, args, { stdio: ["ignore", "pipe", "ignore"] });
    running.add(p);
    let rest = "";
    let why = "";
    let timer;
    const waiting = () => {
      clearTimeout(timer);
      timer = setTimeout(() => ((why = "It stopped responding."), p.kill()), quiet);
    };
    waiting();
    p.stdout.setEncoding("utf8");
    p.stdout.on("data", (d) => {
      waiting();
      const lines = (rest + d).split("\n");
      rest = lines.pop();
      for (const l of lines) {
        const parts = l.split("\t");
        if (parts[0] === "E") why = WHY[parts[1]] ?? parts[1];
        else onLine(parts);
      }
    });
    const done = (e) => {
      clearTimeout(timer);
      running.delete(p);
      if (e) fail(e);
      else ok();
    };
    p.on("error", done);
    p.on("close", (code) => done(code === 0 && !why ? null : new Error(why || "The transcriber stopped.")));
  });

/** What's said in a file: stretches of speech, each a list of { start, end, text } in seconds into it. */
export const wordsIn = async (file, onProgress = () => {}, bin = HELPER) => {
  const stretches = [];
  await helper(
    ["file", file],
    ([key, a, b, text]) => {
      if (key === "S") stretches.push([]);
      else if (key === "P") onProgress(Number(a));
      else if (key === "W") {
        // Now and then two words share one time: each takes its part of it.
        const parts = text.split(" ");
        const [from, each] = [Number(a), (Number(b) - Number(a)) / parts.length];
        parts.forEach((t, i) => stretches.at(-1)?.push({ start: from + i * each, end: from + (i + 1) * each, text: t }));
      }
    },
    QUIET,
    bin,
  );
  return stretches.filter((s) => s.length);
};

// Asked once it's ready; until then each time, as the language can be added in the meantime.
let support = null;
/** Can this Mac do it: { state: "ready" | "needs-language" | "no", language }. */
export const macSupport = async () => {
  if (support?.state === "ready") return support;
  if (!fs.existsSync(HELPER)) return { state: "no" };
  let r = { state: "no" };
  await helper(["check"], ([state, language]) => (r = { state, ...(state === "no" ? {} : { language }) }), 20_000).catch(() => {});
  return (support = r);
};
/** Gets this Mac's language from Apple's servers, as macOS does for dictation. */
export const getLanguage = () => helper(["get"], () => {}, 15 * 60_000);

/**
 * The queue: one clip at a time, in the order asked for. `clipFiles(ids)` finds each clip's file in Resolve, and
 * `write(id, stretches)` gives it its transcript: "ok", or "kept" if it has one by then.
 */
export const createTranscriber = ({ clipFiles, write, words = wordsIn }) => {
  const jobs = new Map(); // id → { id, name, state: "waiting" | "working" | "done" | "failed", progress, error }
  let working = null;
  const work = async () => {
    for (let job; (job = [...jobs.values()].find((j) => j.state === "waiting")); ) {
      job.state = "working";
      try {
        if (!job.file) throw new Error("It isn't a single file (a multicam or compound clip, say).");
        const said = await words(job.file, (p) => (job.progress = p));
        if (!said.length) throw new Error("No speech was heard in it.");
        await write(job.id, said);
        job.state = "done";
      } catch (e) {
        job.state = "failed";
        job.error = e.message;
      }
    }
    working = null;
  };
  return {
    /** Adds clips to the queue. One that's in it, or that failed since the app started, isn't added again unless `again`. */
    start: async (ids, again = false) => {
      const fresh = ids.filter((id) => !jobs.has(id) || jobs.get(id).state === "done" || (again && jobs.get(id).state === "failed"));
      if (!fresh.length) return;
      const found = await clipFiles(fresh);
      for (const c of found) {
        const now = jobs.get(c.id);
        if (c.transcribed || now?.state === "waiting" || now?.state === "working") continue;
        jobs.set(c.id, { id: c.id, name: c.name, file: c.file, state: "waiting", progress: 0, error: "" });
      }
      working ??= work();
    },
    list: () => [...jobs.values()].map(({ file: _f, ...j }) => j),
    /** Once the queue is empty (for tests). */
    idle: async () => working,
  };
};
