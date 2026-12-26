// On-screen text… (26 Dec 2026), in the timeline check: a text file of what the graphics say and when, to go beside the
// finished video. The words are read here; what can't be read is asked about, with whatever the deck says of it, and the
// file as it will be is shown beside. The editor's words are kept on this Mac, so making it again doesn't mean typing them again.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { getActiveBrand } from "../src/brand";
import { api, storage } from "./api";
import { type Answer, answered, type Gap, gatherText, joined, type OnScreenText, type Shown, span, textFile } from "./screenText";
import { readingOf } from "./tooQuickCheck";

const KEPT = "mgm-on-screen-text";
const MOST = 500; // answers kept
const saved = (): Record<string, Answer> => {
  try {
    const v = JSON.parse(storage.get(KEPT) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
};

export const OnScreenTextButton: React.FC<{
  title: string;
  fps: number;
  list: () => Promise<Shown[]>; // asked for on the click
  jump: (seconds: number) => Promise<void>;
  folder: string;
  disabled?: boolean;
}> = ({ title, fps, list, jump, folder, disabled }) => {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [found, setFound] = useState<OnScreenText | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const read = async () => {
    setError("");
    setBusy("Starting…");
    try {
      const all = joined(await list(), fps);
      const r = await gatherText(all, (type, props) => readingOf(type, props, () => live.current), getActiveBrand(), (i, of) => live.current && setBusy(`Reading ${i + 1} of ${of}…`));
      if (live.current) setFound(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  return (
    <>
      <button disabled={disabled || !!busy} title="A text file of what the graphics say and when, to go beside the finished video for students who can't see them. Make it once the edit is final." onClick={() => void read()}>
        {busy || "On-screen text…"}
      </button>
      {error && <span className="hint warn review-note" role="alert">{error}</span>}
      {found && <TextWindow title={title} found={found} jump={jump} folder={folder} onClose={() => setFound(null)} />}
    </>
  );
};

const TextWindow: React.FC<{ title: string; found: OnScreenText; jump: (seconds: number) => Promise<void>; folder: string; onClose: () => void }> = ({ title, found, jump, folder, onClose }) => {
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => {
    const had = saved();
    return Object.fromEntries(found.gaps.flatMap((g) => (had[g.id] ? [[g.id, had[g.id]]] : [])));
  });
  const [to, setTo] = useState(folder);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const answer = (g: Gap, a: Answer) => {
    setAnswers((all) => ({ ...all, [g.id]: a }));
    setDone("");
    const { [g.id]: _was, ...rest } = saved();
    storage.set(KEPT, JSON.stringify(Object.fromEntries([...Object.entries(rest), ...(answered(a) ? [[g.id, a] as const] : [])].slice(-MOST))));
  };
  const text = useMemo(() => textFile(title, found, answers), [title, found, answers]);
  const left = found.gaps.filter((g) => !answered(answers[g.id])).length;

  const choose = async () => {
    const picked = (await api<{ folder: string | null }>("/api/choose-folder", { current: to, prompt: "Save the on-screen text in:" })).folder ?? "";
    if (picked) setTo(picked);
    return picked;
  };
  const work = async (what: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try {
      await what();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    work(async () => {
      const where = to || (await choose());
      if (where) setDone((await api<{ file: string }>("/api/on-screen-text", { title, folder: where, text })).file);
    });

  return (
    <div className="modal">
      <div className="modal-body screen-text" role="dialog" aria-label="On-screen text">
        <h3>On-screen text</h3>
        <p className="hint">
          {found.gaps.length
            ? `${found.gaps.length} thing${found.gaps.length === 1 ? "" : "s"} on screen can't be read. Say what each one says or shows, or tick that there's nothing to say. ${left ? `${left} still to do.` : "All done."}`
            : "All the words could be read."}{" "}
          Only graphics made in this app are in it, so add anything else yourself.
        </p>
        {found.notes.map((n) => <p key={n} className="hint warn">{n}</p>)}
        <div className="halves">
          <div>
            <h4>To fill in</h4>
            {!found.gaps.length && <p className="hint">Nothing.</p>}
            {found.gaps.map((g) => {
              const a = answers[g.id] ?? {};
              return (
                <div key={g.id} className="gap">
                  <div>
                    {g.src && <img src={g.src} alt="" />}
                    <button className="link" title="Puts Resolve's playhead here" onClick={() => void work(() => jump((g.times[0].from + g.times[0].to) / 2))}>Jump to it</button>
                  </div>
                  <div>
                    <strong>{g.times.map((t) => span(t.from, t.to)).join(", ")}</strong>
                    <div className="muted">{g.name}</div>
                    {g.why && <div className="hint">{g.why}</div>}
                    {!a.none && g.offers.length > 0 && (
                      <div className="offers">
                        {g.offers.filter((o) => o.text !== a.text).map((o) => (
                          <button key={o.text} title="Use these words. You can change them." onClick={() => answer(g, { text: o.text })}>
                            <span className="muted">{o.from}:</span> {o.text}
                          </button>
                        ))}
                      </div>
                    )}
                    {!a.none && <textarea aria-label={`What ${g.name} says or shows`} value={a.text ?? ""} placeholder={g.kind === "graphic" ? "The words on screen" : "What it says or shows"} onChange={(e) => answer(g, { text: e.target.value })} />}
                    <label>
                      <input type="checkbox" checked={!!a.none} onChange={(e) => answer(g, { ...a, none: e.target.checked })} />
                      Nothing to say: leave it out
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
          <div>
            <h4>The file</h4>
            <pre>{text}</pre>
          </div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {done && (
          <p className="hint" role="status">
            Saved {done.split("/").pop()}. <button className="link" onClick={() => void work(async () => void (await api("/api/reveal", { file: done })))}>Show in Finder</button>
          </p>
        )}
        <div className="deck-actions">
          <span className="hint">
            {to ? `Goes in ${to.split("/").pop()}. ` : ""}
            <button className="link" disabled={busy} onClick={() => void work(async () => void (await choose()))}>{to ? "Change folder…" : "Choose folder…"}</button>
          </span>
          {left > 0 && <span className="hint warn">{left === 1 ? "One is" : `${left} are`} empty: the file will say so.</span>}
          <button onClick={onClose}>Close</button>
          <button className="primary" disabled={busy} onClick={() => void save()}>Save text file</button>
        </div>
      </div>
    </div>
  );
};
