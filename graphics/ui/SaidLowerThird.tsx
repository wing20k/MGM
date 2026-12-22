// A lower third where the person starts speaking (24 Nov 2026): what's said from Resolve's playhead, the first word
// marked (click another to start there), and the lower third put on the timeline a moment after it; the playhead goes
// there too. The name they give, if they say it ("My name is…", "I'm…"), is offered, never filled in by itself.
import React, { useEffect, useRef, useState } from "react";
import { api, type Props, storage, useFeatures } from "./api";
import { Slider } from "./controls";
import { firstSpoken, nameSaid } from "./saidName";
import { cleanSaid, type SaidWord } from "./transcriptMatch";

type Said = {
  words: SaidWord[];
  fps: number;
  origin: number;
  timeline: { id: string; name: string } | null;
  untranscribed?: { id: string; name: string }[];
};
const BACK = 10; // seconds before the playhead shown too, for a playhead put just after they start
const DELAY_KEY = "mgm.lowerThirdDelay";

export const SaidLowerThirdButton: React.FC<{ props: Props; set: (p: Props) => void }> = ({ props, set }) => {
  const { resolveEnabled } = useFeatures();
  const [open, setOpen] = useState(false);
  if (!resolveEnabled) return null;
  return (
    <>
      <button className="filebtn small" onClick={() => setOpen(true)} title="Put it on Resolve's timeline where the person starts speaking, from the transcript">
        From what's said…
      </button>
      {open && <SaidLowerThirdDialog props={props} set={set} onClose={() => setOpen(false)} />}
    </>
  );
};

const SaidLowerThirdDialog: React.FC<{ props: Props; set: (p: Props) => void; onClose: () => void }> = ({ props, set, onClose }) => {
  const [said, setSaid] = useState<Said | null>(null);
  const [start, setStart] = useState(-1);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [delay, setDelay] = useState(() => Number(storage.get(DELAY_KEY) ?? 1));
  const [done, setDone] = useState("");
  const [named, setNamed] = useState("");

  const read = () => api<Said>(`/api/resolve/transcript?seconds=90&back=${BACK}`);
  const show = (r: Said) => {
    const words = cleanSaid(r.words);
    setSaid({ ...r, words });
    setStart(firstSpoken(words));
  };
  const load = async () => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      show(await read());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  // As in Text's dialog: Resolve transcribes in the background, so this looks again every few seconds.
  const [transcribing, setTranscribing] = useState(0);
  const open = useRef(true);
  useEffect(() => () => void (open.current = false), []);
  const transcribe = async () => {
    if (!said?.untranscribed?.length) return;
    const ids = said.untranscribed.map((c) => c.id);
    const started = Date.now();
    setTranscribing(1);
    setError("");
    setNote("");
    try {
      await api("/api/resolve/transcribe", { ids });
      while (open.current && Date.now() - started < 10 * 60_000) {
        const r = await read();
        if (!r.untranscribed?.some((c) => ids.includes(c.id))) {
          if (!open.current) return;
          show(r);
          setNote(`Resolve has transcribed ${ids.length === 1 ? "it" : "them"}: here's what's said.`);
          return;
        }
        setTranscribing(Math.round((Date.now() - started) / 1000) || 1);
        await new Promise((ok) => setTimeout(ok, 3000));
      }
      if (open.current) setError("Resolve hasn't finished transcribing after ten minutes. Read again once it has.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (open.current) setTranscribing(0);
    }
  };

  const words = said?.words ?? [];
  const first = start >= 0 ? words[start] : null;
  const suggested = start >= 0 ? nameSaid(words, start) : null;
  const sameName = suggested && suggested.name.toLowerCase() === String(props.name ?? "").trim().toLowerCase();

  const apply = () => {
    if (!first || !said?.timeline) return;
    storage.set(DELAY_KEY, String(delay));
    const resolveAt = { timeline: said.timeline.id, frame: Math.max(0, said.origin + Math.round((first.at + delay) * said.fps)), timed: Date.now() };
    set({ resolveAt });
    api("/api/resolve/playhead", resolveAt).then(
      () => setDone(`It goes on Resolve's timeline ${delay ? `${delay.toFixed(1)} s after` : "as"} “${first.text}” is said, and Resolve's playhead is there now.`),
      (e) =>
        setDone(`It goes on Resolve's timeline ${delay ? `${delay.toFixed(1)} s after` : "as"} “${first.text}” is said. Resolve's playhead couldn't be moved there: ${(e as Error).message}`),
    );
  };

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body wide" onClick={(e) => e.stopPropagation()}>
        <h3>Where they start speaking</h3>
        {done ? (
          <>
            <p className="hint">{done}</p>
            {named && <p className="hint">The name is now {named}: check the spelling.</p>}
            <div className="deck-actions">
              <button className="primary" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="hint">
              Put Resolve's playhead just before the person starts speaking. The lower third goes on the timeline a moment after their first word, from
              Resolve's transcript.
            </p>
            {error && <p className="hint warn">{error}</p>}
            {note && <p className="hint ok">{note}</p>}
            {busy && <p className="hint">Reading what's said…</p>}
            {said && (
              <>
                {!!said.untranscribed?.length && (
                  <div className="said-transcribe">
                    <p className={`hint${words.length ? "" : " warn"}`}>
                      {said.untranscribed.length === 1 ? `“${said.untranscribed[0].name}” isn't` : `${said.untranscribed.length} clips here aren't`} transcribed yet, so what's
                      said in {said.untranscribed.length === 1 ? "it" : "them"} can't be read. Resolve can transcribe {said.untranscribed.length === 1 ? "it" : "them"} now; a long
                      clip takes a minute or two.
                    </p>
                    <button onClick={() => void transcribe()} disabled={!!transcribing || busy}>
                      {transcribing ? `Transcribing in Resolve… ${transcribing}s` : "Transcribe in Resolve"}
                    </button>
                  </div>
                )}
                {!words.length ? (
                  !said.untranscribed?.length && <p className="hint warn">Nothing said after the playhead in a transcribed clip. Is the clip transcribed, and the playhead before the words?</p>
                ) : (
                  <>
                    <p className="hint">
                      {said.timeline?.name}: what's said from the playhead (faded: the {BACK} seconds before). {first ? "It starts from the marked word; click another to start there (the interviewer's question, say)." : "Click the word they start on."}
                    </p>
                    <div className="said-words">
                      {words.slice(0, 160).map((w, i) => (
                        <button
                          key={i}
                          className={[i === start ? "on" : "", w.at < -0.02 ? "before" : ""].join(" ").trim() || undefined}
                          title={`${w.at >= 0 ? "" : "−"}${Math.abs(w.at).toFixed(2)} s ${w.at >= 0 ? "after" : "before"} the playhead`}
                          onClick={() => setStart(i)}
                        >
                          {w.text}
                        </button>
                      ))}
                    </div>
                    <Slider label="Comes in after the first word" value={delay} min={0} max={3} step={0.1} fmt={(v) => (v ? `${v.toFixed(1)}s` : "As it's said")} onChange={setDelay} />
                    {suggested && !sameName && (
                      <p className="hint">
                        They say their name: “{suggested.name}”.{" "}
                        <button
                          className="link"
                          onClick={() => {
                            set({ name: suggested.name });
                            setNamed(suggested.name);
                          }}
                        >
                          Use “{suggested.name}”
                        </button>{" "}
                        (the transcript can spell names wrongly: check it).
                      </p>
                    )}
                    {named && <p className="hint ok">The name is now {named}.</p>}
                  </>
                )}
              </>
            )}
            <div className="deck-actions">
              <button className="primary" disabled={!first || !said?.timeline || busy} onClick={apply}>
                Put it there
              </button>
              <button onClick={() => void load()} disabled={busy}>
                Read again
              </button>
              <button onClick={onClose}>Cancel</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
