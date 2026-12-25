import { useCallback, useEffect, useRef, useState } from "react";
import { api, storage } from "./api";
import { freshSet, type Mark, putGraphic, type ScriptSet, type Version } from "./scriptSet";

const OPEN_KEY = "mgm.set"; // the set that's open, on this Mac
const OLD_KEY = "mgm.script"; // the one script kept before sets
const SAVE_AFTER = 700;
export type SetInfo = { id: string; name: string; updatedAt: string; graphics: number };

/**
 * The open script's set, loaded once and saved soon after each change. Graphics of other sets still in the editor go back
 * to theirs. → `error` why the last save failed, if it did.
 */
export const useScriptSet = () => {
  const [set, setSet] = useState<ScriptSet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const latest = useRef<ScriptSet | null>(null);
  const savedAt = useRef<ScriptSet | null>(null); // as last saved
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const put = (next: ScriptSet | null) => {
    latest.current = next;
    setSet(next);
  };

  const inTurn = <T,>(job: () => Promise<T>): Promise<T> => {
    const done = chain.current.then(job);
    chain.current = done.catch(() => {});
    return done;
  };
  const save = useCallback(() => {
    clearTimeout(timer.current);
    const now = latest.current;
    if (!now || now === savedAt.current) return chain.current;
    savedAt.current = now;
    return inTurn(() => api("/api/sets", now)).then(
      () => setError(""),
      (e: Error) => {
        if (savedAt.current === now) savedAt.current = null;
        setError(`Couldn't save the script's graphics: ${e.message}`);
      },
    );
  }, []);
  const change = useCallback((fn: (s: ScriptSet) => ScriptSet) => {
    const now = latest.current;
    if (!now) return;
    const next = fn(now);
    if (next === now) return;
    put(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), SAVE_AFTER);
  }, [save]);

  const start = useCallback(async (s: ScriptSet) => {
    await save();
    const { id } = await inTurn(() => api<{ id: string }>("/api/sets", s));
    const made = { ...s, id };
    savedAt.current = made;
    storage.set(OPEN_KEY, id);
    put(made);
  }, [save]);
  const open = useCallback(async (id: string) => {
    await save();
    const s = await inTurn(() => api<ScriptSet>(`/api/sets/${id}`));
    const whole = { ...freshSet("", []), ...s };
    savedAt.current = whole;
    storage.set(OPEN_KEY, id);
    put(whole);
  }, [save]);
  /** Saves it first: one that can't be saved stays open, with `error` saying why. → whether it closed. */
  const close = useCallback(async () => {
    do {
      await save();
      if (!savedAt.current) return false;
    } while (latest.current !== savedAt.current); // changed while it was saving
    storage.set(OPEN_KEY, null);
    savedAt.current = null;
    put(null);
    return true;
  }, [save]);
  const remove = useCallback(async (id: string) => {
    await inTurn(() => api("/api/sets/remove", { id }));
  }, []);

  // As the page opens: the set that was open, or the script kept before there were sets.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void (async () => {
      try {
        const id = storage.get(OPEN_KEY);
        const old = storage.get(OLD_KEY);
        if (id) await open(id);
        else if (old) {
          const s = JSON.parse(old);
          if (Array.isArray(s?.lines)) await start({ ...freshSet("", []), name: s.name ?? "Script", lines: s.lines, splits: s.splits ?? [], joins: s.joins ?? [], video: s.video, decks: s.decks ?? {}, sides: s.sides ?? {}, picks: s.picks ?? {}, look: s.look });
          storage.set(OLD_KEY, null);
        }
      } catch {
        // Removed, or made by another copy of the app: start with none open.
        storage.set(OPEN_KEY, null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const flush = () => {
      const now = latest.current;
      if (!now || now === savedAt.current) return;
      savedAt.current = now;
      // A page that's going can only send a little (64 KB); a bigger set was saved within the last second.
      void fetch("/api/sets", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(now) }).catch(() => {});
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  /** A graphic in the editor, as it is now, back into its set. */
  const elsewhere = useRef(new Map<string, { sent: string; timer?: ReturnType<typeof setTimeout> }>());
  const putBack = useCallback((mark: Mark, now: Pick<Version, "type" | "props" | "name">) => {
    const key = `${mark.set}/${mark.cue}`;
    if (latest.current?.id === mark.set) {
      elsewhere.current.delete(key);
      return change((s) => putGraphic(s, mark, now));
    }
    const text = JSON.stringify([mark.key, now]);
    const was = elsewhere.current.get(key);
    if (was?.sent === text) return;
    clearTimeout(was?.timer);
    const t = setTimeout(() => {
      void inTurn(async () => {
        // It may have been opened meanwhile.
        if (latest.current?.id === mark.set) return change((s) => putGraphic(s, mark, now));
        const s = { ...freshSet("", []), ...(await api<ScriptSet>(`/api/sets/${mark.set}`)) };
        const next = putGraphic(s, mark, now);
        if (next !== s) await api("/api/sets", next);
      }).catch(() => {});
    }, SAVE_AFTER);
    elsewhere.current.set(key, { sent: text, timer: t });
  }, [change]);

  return { set, loading, error, change, save, start, open, close, remove, putBack };
};
export type ScriptSets = ReturnType<typeof useScriptSet>;
