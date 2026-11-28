import { useEffect, useRef, useState } from "react";
import { api } from "./api";

const SAVE_AFTER = 800;

/**
 * Keeps the work in progress in the data folder (draft.json): loads it once when the page
 * opens, then saves `draft()` soon after `changes` change, and as the page goes. Nothing is
 * saved until the load has answered, so an empty page can't save over the work.
 * → why the last save failed, if it did.
 */
export const useDraft = <D extends object>(draft: () => D, changes: unknown[], onLoad: (saved: D | null) => void) => {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef(draft);
  latest.current = draft;
  const asked = useRef(false);
  const pending = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    api<{ draft: D | null }>("/api/draft")
      .then((r) => {
        onLoad(r.draft);
        setLoaded(true);
      })
      .catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loaded) return;
    pending.current = true;
    const id = setTimeout(() => {
      pending.current = false;
      api("/api/draft", latest.current())
        .then(() => setError(""))
        .catch((e) => setError((e as Error).message));
    }, SAVE_AFTER);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, ...changes]);

  // Closing or reloading before that save happens: send it on the way out.
  useEffect(() => {
    const flush = () => {
      if (!pending.current) return;
      pending.current = false;
      navigator.sendBeacon("/api/draft", new Blob([JSON.stringify(latest.current())], { type: "application/json" }));
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  return error;
};
