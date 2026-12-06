// Premiere Pro (4 Dec 2026): the app hands exports to its panel inside Premiere, which checks in every couple of
// seconds (even with the panel closed: its code runs in the background while Premiere is open), takes what's waiting,
// imports each into a "Motion Graphics Maker" bin and, if asked, places it on the open sequence. Premiere can't be
// scripted from outside, so the panel asks and the app never calls Premiere. Nothing is kept on disk: what's waiting
// is lost if the app quits, and a graphic the panel hasn't taken within two minutes is given up on, so it never lands
// on whatever sequence is open hours later.

export const ALIVE_MS = 8000; // the panel checks in every 2 s; this long without one and it's gone
export const STALE_MS = 120_000;
export const RESEND_MS = 30_000; // taken but not reported: offered again

/** Frame size of an export by its Size. */
export const sizeOf = (size) => (size === "4k" ? { width: 3840, height: 2160 } : { width: 1920, height: 1080 });

export const createPremiere = ({ now = Date.now, build = "" } = {}) => {
  let seen = 0;
  let sequence = null;
  let project = null;
  let panelVersion = "";
  let panelBuild = "";
  const queue = [];
  // Questions for the panel (6 Dec 2026: the open sequence's markers, removing some), answered at its next check-in.
  const asks = new Map();
  let askCount = 0;

  const connected = () => now() - seen < ALIVE_MS;

  return {
    connected,
    status: () => ({
      connected: connected(),
      sequence: connected() ? sequence : null,
      project: connected() ? project : null,
      panelVersion,
      // The installed panel isn't the one this app ships (it says which files it was installed from): install it again.
      outOfDate: connected() && !!build && panelBuild !== build,
      waiting: queue.length,
    }),

    /**
     * Asks the panel something (`kind`: "markers", "removeMarkers"); resolves with its answer's data, or rejects with
     * its error, or after `timeout` ms if it doesn't answer.
     */
    ask: (kind, payload = {}, timeout = 8000) =>
      new Promise((resolve, reject) => {
        if (!connected()) return reject(new Error("Premiere's panel isn't connected. Is Premiere open, with the Motion Graphics Maker panel installed?"));
        const id = `ask-${++askCount}`;
        const timer = setTimeout(() => {
          asks.delete(id);
          reject(new Error("Premiere didn't answer. Is it busy (a dialog open, or rendering)?"));
        }, timeout);
        asks.set(id, { id, kind, payload, sent: false, resolve, reject, timer });
      }),

    /** The panel's answer to an ask: { id, ok, data, error }. */
    answer: ({ id, ok, data, error } = {}) => {
      const a = asks.get(id);
      if (!a) return false;
      asks.delete(id);
      clearTimeout(a.timer);
      if (ok) a.resolve(data ?? null);
      else a.reject(new Error(String(error || "Premiere couldn't do it.")));
      return true;
    },

    /** A graphic for the panel: { id, file, place, at (seconds on the sequence, or null for the playhead), seconds, width, height }. */
    add: (job) => {
      queue.push({ ...job, queuedAt: now(), sentAt: 0 });
    },

    /**
     * The panel's check-in, with what's open in Premiere. Returns the graphics for it to add now, and those given up
     * on (waited too long), for the app to note in their entries.
     */
    checkin: (info = {}) => {
      seen = now();
      sequence = info.sequence ?? null;
      project = info.project ?? null;
      panelVersion = String(info.version ?? "");
      panelBuild = String(info.build ?? "");
      const dropped = [];
      for (let i = queue.length - 1; i >= 0; i--) {
        if (!queue[i].sentAt && now() - queue[i].queuedAt > STALE_MS) dropped.push(...queue.splice(i, 1));
      }
      const jobs = queue.filter((q) => !q.sentAt || now() - q.sentAt > RESEND_MS);
      for (const q of jobs) q.sentAt = now();
      const questions = [...asks.values()].filter((a) => !a.sent);
      for (const a of questions) a.sent = true;
      return { jobs: jobs.map(({ queuedAt, sentAt, ...j }) => j), dropped, asks: questions.map(({ id, kind, payload }) => ({ id, kind, payload })) };
    },

    /** The panel's report on one; returns it (gone from the queue) or null. */
    done: (id) => {
      const i = queue.findIndex((q) => q.id === id);
      return i < 0 ? null : queue.splice(i, 1)[0];
    },
  };
};

/** What the exports list says about a graphic sent to Premiere, from the panel's report. */
export const premiereNote = (report, at = new Date().toISOString()) =>
  report.ok
    ? {
        added: true,
        at,
        ...(report.sequence ? { sequence: String(report.sequence) } : {}),
        ...(Number.isInteger(report.track) ? { placed: true, track: report.track } : {}),
        ...(report.scaled ? { scaled: true } : {}),
        ...(report.reason ? { reason: String(report.reason) } : {}),
      }
    : { added: false, reason: String(report.reason || "Premiere couldn't add it.") };
