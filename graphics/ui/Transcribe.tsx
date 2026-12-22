// Clips on Resolve's timeline that aren't transcribed yet, for every dialog that reads what's said (22 Dec 2026). This
// Mac transcribes the ones whose sound is on the timeline by itself, a few seconds each, and gives Resolve the words.
// Without macOS 26, or for a file it can't read, there's the button to have Resolve do it, as before.
import { useEffect, useRef, useState } from "react";
import { api } from "./api";

export type Untranscribed = { id: string; name: string; near?: boolean; heard?: boolean };
/** What a read of the transcript says about transcribing: the clips without one, and what this Mac can do about it. */
export type CanTranscribe = { untranscribed?: Untranscribed[]; mac?: { state: "ready" | "needs-language" | "no"; language?: string } };
type Job = { id: string; name: string; state: "waiting" | "working" | "done" | "failed"; progress: number; error: string };

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const them = (n: number) => (n === 1 ? "it" : "them");
const languageName = (code?: string) => {
  try {
    return (code && new Intl.DisplayNames(["en-GB"], { type: "language" }).of(code)) || "your Mac's language";
  } catch {
    return "your Mac's language";
  }
};

/**
 * `said`: the last read, or null before one. `any`: it has words. `read`: reads again without showing it, for whether
 * Resolve has finished; `show` shows one.
 */
export const Transcribing = <T extends CanTranscribe>({ said, any, read, show }: { said: T | null; any: boolean; read: () => Promise<T>; show: (r: T) => void }) => {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState(""); // what the button's doing
  const [reading, setReading] = useState(false); // a clip's done, and its words are being read
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);
  // The last of these, as the dialog's Read from may have changed while it waited.
  const now = useRef({ any, read, show });
  now.current = { any, read, show };
  const asked = useRef(new Set<string>());

  const clips = said?.untranscribed ?? [];
  const onMac = said?.mac?.state === "ready";
  const reread = async () => {
    const r = await now.current.read();
    if (open.current) now.current.show(r);
  };

  const transcribeHere = async (ids: string[], again = false) => {
    ids.forEach((id) => asked.current.add(id));
    setError("");
    try {
      let r = await api<{ jobs: Job[] }>("/api/transcribe", { ids, again });
      let shown = 0;
      for (;;) {
        if (!open.current) return;
        const mine = r.jobs.filter((j) => ids.includes(j.id));
        const done = mine.filter((j) => j.state === "done").length;
        const left = mine.some((j) => j.state === "waiting" || j.state === "working");
        // The first words as soon as there are any, then once at the end: reading again starts the choice of words again.
        const look = done > shown && (!left || !now.current.any);
        setJobs((all) => [...all.filter((j) => !ids.includes(j.id)), ...mine]);
        setReading(look);
        if (look) {
          shown = done;
          await reread();
          if (!open.current) return;
          setReading(false);
          setNote("Transcribed on this Mac. The words are on the clip in Resolve too.");
        }
        if (!left) return;
        await pause(700);
        r = await api<{ jobs: Job[] }>("/api/transcribe");
      }
    } catch (e) {
      if (open.current) (setReading(false), setError((e as Error).message));
    }
  };
  // By itself, once a clip: one that fails says why and leaves a button.
  useEffect(() => {
    if (!onMac) return;
    const ids = clips.filter((c) => c.heard && !asked.current.has(c.id)).map((c) => c.id);
    if (ids.length) void transcribeHere(ids);
  }, [said]);

  // Resolve starts and answers at once, so this reads again every few seconds until it's done (or ten minutes, or the
  // dialog closes).
  const transcribeInResolve = async (ids: string[]) => {
    const started = Date.now();
    setBusy("Transcribing in Resolve…");
    setError("");
    try {
      await api("/api/resolve/transcribe", { ids });
      while (open.current && Date.now() - started < 10 * 60_000) {
        const r = await now.current.read();
        if (!open.current) return;
        if (!r.untranscribed?.some((c) => ids.includes(c.id))) {
          now.current.show(r);
          setNote(`Resolve has transcribed ${them(ids.length)}: here's what's said.`);
          return;
        }
        setBusy(`Transcribing in Resolve… ${Math.round((Date.now() - started) / 1000)}s`);
        await pause(3000);
      }
      if (open.current) setError("Resolve hasn't finished transcribing after ten minutes. Read again once it has.");
    } catch (e) {
      if (open.current) setError((e as Error).message);
    } finally {
      if (open.current) setBusy("");
    }
  };
  const getLanguage = async () => {
    setBusy("Getting it from Apple…");
    setError("");
    try {
      await api("/api/transcribe/language", {});
      await reread();
    } catch (e) {
      if (open.current) setError((e as Error).message);
    } finally {
      if (open.current) setBusy("");
    }
  };

  const going = jobs.filter((j) => j.state === "waiting" || j.state === "working");
  const failed = jobs.filter((j) => j.state === "failed" && clips.some((c) => c.id === j.id));
  // Left for a button: where reading starts, and not being done.
  const left = clips.filter((c) => c.near !== false && !(reading && jobs.some((j) => j.id === c.id && j.state === "done")) && !going.some((j) => j.id === c.id) && !(onMac && c.heard && !asked.current.has(c.id)));
  const canHere = onMac && left.some((c) => !failed.some((j) => j.id === c.id));
  const current = going.find((j) => j.state === "working") ?? going[0];
  if (!said || !(going.length || failed.length || left.length || reading || error || note)) return null;
  return (
    <div className="said-transcribe" role="status">
      {error && <p className="hint warn">{error}</p>}
      {current && (
        <p className="hint">
          Transcribing “{current.name}” on this Mac… {Math.round(current.progress * 100)}%{going.length > 1 ? `, then ${going.length - 1} more` : ""}
        </p>
      )}
      {reading && !going.length && <p className="hint">Reading what's said…</p>}
      {!going.length && !reading && note && <p className="hint ok">{note}</p>}
      {failed.map((j) => (
        <p key={j.id} className="hint warn">
          “{j.name}” couldn't be transcribed on this Mac. {j.error}
        </p>
      ))}
      {!!left.length && (
        <>
          <p className={`hint${any ? "" : " warn"}`}>
            {left.length === 1 ? `“${left[0].name}” isn't` : `${left.length} clips here aren't`} transcribed yet, so what's said in {them(left.length)} can't be read.{" "}
            {canHere
              ? left.length === 1
                ? "Its sound isn't on the timeline, so it wasn't done by itself."
                : "Their sound isn't on the timeline, so they weren't done by themselves."
              : `Resolve can transcribe ${them(left.length)} (as Clip › Audio Transcription › Transcribe does); a long clip takes a minute or two.`}
            {said.mac?.state === "needs-language" &&
              ` Or this Mac can, in seconds, from now on: it needs ${languageName(said.mac.language)} speech recognition from Apple once, a download. What's said never leaves the Mac.`}
          </p>
          {said.mac?.state === "needs-language" && (
            <button onClick={() => void getLanguage()} disabled={!!busy}>
              {busy.startsWith("Getting") ? busy : "Get it and transcribe here"}
            </button>
          )}
          <button onClick={() => void (canHere ? transcribeHere(left.map((c) => c.id), true) : transcribeInResolve(left.map((c) => c.id)))} disabled={!!busy}>
            {busy && !busy.startsWith("Getting") ? busy : canHere ? "Transcribe on this Mac" : "Transcribe in Resolve"}
          </button>
        </>
      )}
    </div>
  );
};
