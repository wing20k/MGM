// Words timed to what's said (22 Nov 2026; plan-said-words.md): Text's words read in from Resolve's transcript, or the
// words already typed found in it, each word timed to when it's said. From Resolve's In and Out if they're set, or
// from the playhead to the end of the sentence; drag across words (or shift-click) to choose others, including the
// ten seconds before. A clip that isn't transcribed can be transcribed from here.
import React, { useEffect, useRef, useState } from "react";
import { hasWordTimes, type KineticProps, kineticSeconds, parseKinetic, wordKey } from "../src/mgm/kinetic";
import { api, type Props, storage, useFeatures } from "./api";
import { Segmented, Slider } from "./controls";
import { cleanSaid, fillTimes, matchWords, type SaidWord, wordsBetween } from "./transcriptMatch";

type Said = {
  words: SaidWord[];
  fps: number;
  origin: number;
  marks: { in: number | null; out: number | null } | null;
  timeline: { id: string; name: string } | null;
  project?: { name: string } | null;
  untranscribed?: { id: string; name: string }[];
};
const BACK = 10; // seconds of what's said before the playhead or In, to start earlier

const PRE = 0.5; // seconds of graphic before the first word, for its way in
const OUT = 0.5; // and its way out after the hold
const LEAD_KEY = "mgm.saidLead";
const HOLD_KEY = "mgm.saidHold";
const r2 = (x: number) => Math.round(x * 100) / 100;

/** The button beside Import from .pptx, and its dialog. */
export const SaidWordsButton: React.FC<{ props: Props; set: (p: Props) => void }> = ({ props, set }) => {
  const { resolveEnabled } = useFeatures();
  const [open, setOpen] = useState(false);
  if (!resolveEnabled) return null;
  return (
    <>
      <button className="filebtn small" onClick={() => setOpen(true)} title="Read the words in from Resolve's transcript, each timed to when it's said">
        From what's said…
      </button>
      {open && <SaidWordsDialog props={props} set={set} onClose={() => setOpen(false)} />}
    </>
  );
};

const SaidWordsDialog: React.FC<{ props: Props; set: (p: Props) => void; onClose: () => void }> = ({ props, set, onClose }) => {
  const typed = parseKinetic(props.text ?? "").flat().map((w) => w.text + (w.tail ?? ""));
  const [fromIn, setFromIn] = useState(true);
  const [said, setSaid] = useState<Said | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [range, setRange] = useState<[number, number] | null>(null);
  // Read the words in, or time the words already there (a slide's or a script's).
  const [mode, setMode] = useState<"read" | "match">(typed.length ? "match" : "read");
  const [lead, setLead] = useState(() => Number(storage.get(LEAD_KEY) ?? 0.1));
  const [hold, setHold] = useState(() => Number(storage.get(HOLD_KEY) ?? 1.5));
  const [done, setDone] = useState("");

  const read = (useIn: boolean) => api<Said>(`/api/resolve/transcript?seconds=90&back=${BACK}${useIn ? "&from=in" : ""}`);
  const show = (r: Said, useIn: boolean) => {
    const words = cleanSaid(r.words);
    setSaid({ ...r, words });
    const usingIn = useIn && r.marks?.in != null;
    const to = usingIn && r.marks?.out != null ? (r.marks.out - r.origin) / r.fps : null;
    setRange(wordsBetween(words, 0, to));
  };
  const load = async (useIn = fromIn) => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      show(await read(useIn), useIn);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const words = said?.words ?? [];
  const hasIn = said?.marks?.in != null;
  const usingIn = fromIn && hasIn;
  const [a, b] = range ?? [0, -1];
  // Choosing words as text is chosen: press on one and drag to another; a click chooses one word; shift-click (or a
  // drag that starts in the chosen words' row) stretches the choice to there.
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const down = (i: number, shift: boolean) => {
    if (shift && range) {
      setRange([Math.min(range[0], i), Math.max(range[1], i)]);
      return;
    }
    setDragFrom(i);
    setRange([i, i]);
  };
  const over = (i: number) => {
    if (dragFrom !== null) setRange([Math.min(dragFrom, i), Math.max(dragFrom, i)]);
  };
  useEffect(() => {
    const up = () => setDragFrom(null);
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, []);
  // Resolve starts transcribing and answers at once, so this looks again every few seconds until the clips have
  // their words (or ten minutes), then reads them in and says so. Closing the dialog stops it looking.
  const [transcribing, setTranscribing] = useState(0); // seconds so far, while it waits
  const [note, setNote] = useState("");
  const open = useRef(true);
  useEffect(() => () => void (open.current = false), []);
  const transcribe = async () => {
    if (!said?.untranscribed?.length) return;
    const ids = said.untranscribed.map((c) => c.id);
    const useIn = fromIn;
    const started = Date.now();
    setTranscribing(1);
    setError("");
    setNote("");
    try {
      await api("/api/resolve/transcribe", { ids });
      while (open.current && Date.now() - started < 10 * 60_000) {
        const r = await read(useIn);
        if (!r.untranscribed?.some((c) => ids.includes(c.id))) {
          if (!open.current) return;
          show(r, useIn);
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

  // The words and their times (seconds from where it read from), for reading in or for the typed words.
  const chosen = words.slice(a, b + 1);
  const found = mode === "match" && typed.length ? matchWords(typed, words.slice(a)) : null;
  const matchedTimes = found ? fillTimes(found, words.slice(a)) : null;
  const heard = found ? found.filter((f) => f !== null).length : 0;
  const plan: { text: string; times: number[]; last: number } | null =
    mode === "read"
      ? chosen.length
        ? { text: chosen.map((w) => w.text).join(" "), times: chosen.map((w) => w.at), last: chosen[chosen.length - 1].end ?? chosen[chosen.length - 1].at + 0.4 }
        : null
      : matchedTimes
        ? { text: props.text, times: matchedTimes, last: Math.max(...matchedTimes) + 0.4 }
        : null;
  // To the end of the last word, the hold and the way out; at least what Text works out it needs.
  const length = plan
    ? Math.ceil(
        Math.max(
          PRE + plan.last - plan.times[0] + hold + OUT,
          kineticSeconds({ ...(props as KineticProps), text: plan.text, more: mode === "read" ? [] : props.more, style: "words", itemTimes: Object.fromEntries(plan.times.map((t, k) => [wordKey(0, k), { at: PRE + t - plan.times[0] }])) }),
        ) * 10,
      ) / 10
    : 0;

  const apply = () => {
    if (!plan || !said) return;
    storage.set(LEAD_KEY, String(lead));
    storage.set(HOLD_KEY, String(hold));
    const t0 = plan.times[0];
    const itemTimes = Object.fromEntries(plan.times.map((t, k) => [wordKey(0, k), { at: r2(PRE + t - t0) }]));
    // Where it starts on Resolve's timeline, so On the timeline puts it there: half a second before the first word,
    // and the lead earlier, so each word is on screen just ahead of the voice.
    const resolveAt = said.timeline ? { timeline: said.timeline.id, frame: Math.max(0, said.origin + Math.round((t0 - PRE - lead) * said.fps)), timed: Date.now() } : undefined;
    set({
      text: plan.text,
      ...(mode === "read" ? { more: [] } : {}),
      kind: "statement",
      style: "words",
      said: props.said ?? "light",
      itemTimes,
      durationInSeconds: length,
      ...(resolveAt ? { resolveAt } : {}),
    });
    setDone(`Timed ${plan.times.length} word${plan.times.length === 1 ? "" : "s"} to what's said; the graphic is now ${length.toFixed(1)} s and goes on Resolve's timeline just before the first word. Drag a word under the preview if it's off.`);
  };

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body wide" onClick={(e) => e.stopPropagation()}>
        <h3>Words from what's said</h3>
        {done ? (
          <>
            <p className="hint">{done}</p>
            <div className="deck-actions">
              <button className="primary" onClick={onClose}>Done</button>
            </div>
          </>
        ) : (
          <>
            <p className="hint">
              The words come from Resolve's transcript (transcribe the clip first: Clip › Audio Transcription › Transcribe), each timed to when it's said.
              Set Resolve's In and Out round the words, or put the playhead just before them: it takes the sentence from there.
            </p>
            {error && <p className="hint warn">{error}</p>}
            {note && <p className="hint ok">{note}</p>}
            {busy && <p className="hint">Reading what's said…</p>}
            {said && (
              <>
                <label>Read from</label>
                <Segmented
                  value={usingIn ? "in" : "playhead"}
                  options={[["in", hasIn ? "In and Out" : "In and Out (none set)"], ["playhead", "The playhead"]]}
                  onChange={(v) => {
                    setFromIn(v === "in");
                    void load(v === "in");
                  }}
                />
                {fromIn && !hasIn && <p className="hint">No In is set on the timeline, so it reads from the playhead.</p>}
                {typed.length > 0 && (
                  <>
                    <label>Words</label>
                    <Segmented value={mode} options={[["match", "Time the words I have"], ["read", "Use the words said"]]} onChange={(v) => setMode(v as "read" | "match")} />
                  </>
                )}
                {!!said.untranscribed?.length && (
                  <div className="said-transcribe">
                    <p className={`hint${words.length ? "" : " warn"}`}>
                      {said.untranscribed.length === 1 ? `“${said.untranscribed[0].name}” isn't` : `${said.untranscribed.length} clips here aren't`} transcribed yet, so what's said
                      in {said.untranscribed.length === 1 ? "it" : "them"} can't be read. Resolve can transcribe {said.untranscribed.length === 1 ? "it" : "them"} now (as Clip › Audio
                      Transcription › Transcribe does); a long clip takes a minute or two.
                    </p>
                    <button onClick={() => void transcribe()} disabled={!!transcribing || busy}>
                      {transcribing ? `Transcribing in Resolve… ${transcribing}s` : "Transcribe in Resolve"}
                    </button>
                  </div>
                )}
                {!words.length ? (
                  !said.untranscribed?.length && (
                    <p className="hint warn">Nothing said {usingIn ? "after the In" : "after the playhead"} in a transcribed clip. Is the clip transcribed, and {usingIn ? "the In" : "the playhead"} before the words?</p>
                  )
                ) : (
                  <>
                    <p className="hint">
                      {said.timeline?.name}: what's said from {usingIn ? "the In" : "the playhead"} (faded: the {BACK} seconds before). Drag across the words you want, or
                      shift-click a word to stretch the choice to it.
                    </p>
                    <div className="said-words">
                      {words.slice(0, 160).map((w, i) => (
                        <button
                          key={i}
                          className={[i >= a && i <= b ? "on" : "", w.at < -0.02 ? "before" : ""].join(" ").trim() || undefined}
                          title={`${w.at >= 0 ? "" : "−"}${Math.abs(w.at).toFixed(2)} s ${w.at >= 0 ? "after" : "before"} ${usingIn ? "the In" : "the playhead"}`}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            down(i, e.shiftKey);
                          }}
                          onPointerEnter={() => over(i)}
                        >
                          {w.text}
                        </button>
                      ))}
                    </div>
                    {found && (
                      <p className={`hint${heard < typed.length ? " warn" : ""}`}>
                        {heard} of {typed.length} words heard
                        {heard < typed.length ? `; not heard: ${typed.filter((_, i) => found[i] === null).join(", ")} (each comes between the words either side)` : ""}.
                      </p>
                    )}
                    <Slider label="On screen before it's said" value={lead} min={0} max={0.3} step={0.05} fmt={(v) => `${v.toFixed(2)}s`} onChange={setLead} />
                    <Slider label="Stays after the last word" value={hold} min={0.5} max={5} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={setHold} />
                    {hasWordTimes(props.itemTimes, 0) && <p className="hint">This replaces the words' times it has now.</p>}
                  </>
                )}
              </>
            )}
            <div className="deck-actions">
              <button className="primary" disabled={!plan || busy} onClick={apply}>
                {mode === "read" ? "Use these words" : "Use these times"}
              </button>
              <button onClick={() => void load()} disabled={busy}>Read again</button>
              <button onClick={onClose}>Cancel</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
