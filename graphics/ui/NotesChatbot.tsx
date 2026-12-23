// "Suggest with a chatbot" in the script window (23 Dec 2026): notes, what's said and the deck as a prompt for your own
// chatbot, and its answer pasted back as graphics to tick. Nothing is sent from the app.
import React, { useMemo, useState } from "react";
import { copyText } from "./api";
import { buildNotesPrompt, problemsForChatbot, readNotesAnswer, type ReadNotes, type Sources, type Suggested } from "./notesPrompt";
import { timeLabel } from "./podcastTranscript";

export const NotesChatbot: React.FC<{
  from: Omit<Sources, "notes">;
  notes: string;
  onNotes: (notes: string) => void;
  onAdd: (picked: Suggested[]) => void;
  onGoTo: (seconds: number) => void;
  onClose: () => void;
}> = ({ from, notes, onNotes, onAdd, onGoTo, onClose }) => {
  const [done, setDone] = useState("");
  const [answer, setAnswer] = useState("");
  const [read, setRead] = useState<ReadNotes | null>(null);
  const [take, setTake] = useState<boolean[]>([]);
  const sources = { ...from, notes };
  const prompt = useMemo(() => buildNotesPrompt(sources), [from, notes]);
  const has = [from.words.length && "what's said", from.deck && "the deck", !from.words.length && from.script && "the script", from.files.length && "the files' names"].filter(Boolean) as string[];
  const nothing = !notes.trim() && !has.length;
  const copy = async (text: string, say: string) => setDone((await copyText(text)) ? say : "Couldn't copy: click in the window and try again.");
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([prompt], { type: "text/plain" }));
    a.download = `${from.name.replace(/[^\w. -]+/g, "").trim() || "Graphics"} - for the chatbot.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const check = () => {
    const r = readNotesAnswer(answer, sources);
    setDone("");
    setRead(r);
    setTake(r.suggestions.map((s) => !s.already && !s.doubt));
  };
  const usable = (s: Suggested) => !!s.cue || !!s.puts;
  const picked = read ? read.suggestions.filter((s, i) => take[i] && usable(s)) : [];

  return (
    <div className="modal over" onClick={(e) => (e.stopPropagation(), onClose())} onDrop={(e) => e.stopPropagation()}>
      <div className="modal-body wide chatbot" onClick={(e) => e.stopPropagation()}>
        <div className="editor-head">
          <h2>Suggest with a chatbot</h2>
          <button onClick={onClose}>Close</button>
        </div>
        <p className="hint">Your own chatbot (Gemini, ChatGPT, Claude…) turns what you've been told into a list of graphics. Nothing is sent from the app: you copy and paste, and choose which to add.</p>

        <h3 className="sub-head">1. What you've been told</h3>
        <textarea rows={6} value={notes} aria-label="Notes" placeholder="Paste the email, or type your notes: what they asked for, in any order. You can leave this empty." onChange={(e) => onNotes(e.target.value)} />

        <h3 className="sub-head">2. Give it to the chatbot</h3>
        <p className="hint">
          {has.length ? `The prompt also has ${has.length > 1 ? `${has.slice(0, -1).join(", ")} and ${has.at(-1)}` : has[0]}` : "Nothing said on the timeline has been read, so the prompt has only your notes"} (about {Math.max(0.1, Math.round(prompt.split(/\s+/).length / 100) / 10)}k words in all). Check that's all right to share with the chatbot you use.
        </p>
        <div className="slot-buttons">
          <button className="primary" disabled={nothing} onClick={() => void copy(prompt, "Prompt copied. Paste it into a new chat.")}>Copy the prompt</button>
          <button disabled={nothing} onClick={save}>Save as a file…</button>
        </div>
        {done && !read && <p className="hint copied">{done}</p>}

        <h3 className="sub-head">3. Paste its answer</h3>
        <textarea rows={6} value={answer} aria-label="The chatbot's answer" placeholder="Paste the chatbot's whole answer here" onChange={(e) => (setAnswer(e.target.value), setRead(null))} />
        <div className="slot-buttons">
          <button className="primary" disabled={!answer.trim()} onClick={check}>Check the answer</button>
        </div>

        {read && (
          <div className="chatbot-read">
            {read.problems.length > 0 && (
              <div className="hint warn">
                <p>Some of it can't be used:</p>
                <ul>{read.problems.map((x, i) => <li key={i}>{x}</li>)}</ul>
                <button onClick={() => void copy(problemsForChatbot(read.problems), "Copied. Paste it back to the chatbot, then paste its new answer here.")}>Copy these for the chatbot</button>
                {done && <p className="hint copied">{done}</p>}
              </div>
            )}
            {read.suggestions.length > 0 ? (
              <>
                <p>Tick the ones to add to the list. Click a time to see it in Resolve.</p>
                <div className="podcast-suggestions">
                  {read.suggestions.map((s, i) => (
                    <div key={i} className="podcast-suggestion notes-suggestion">
                      <input type="checkbox" aria-label={`Add ${s.kind}: ${s.text.slice(0, 60)}`} disabled={!usable(s)} checked={!!take[i] && usable(s)} onChange={(e) => setTake(take.map((v, k) => (k === i ? e.target.checked : v)))} />
                      {s.at === null ? <span className="hint">–</span> : <button className="linkish" title="Move Resolve's playhead there" onClick={() => onGoTo(s.at!)}>{timeLabel(s.at)}</button>}
                      <span className="podcast-suggestion-kind">{s.kind}</span>
                      <span className="podcast-suggestion-text">
                        {s.text}
                        {s.why && <span className="hint"> {s.why}</span>}
                        {s.already && <span className="hint"> ({s.already})</span>}
                        {s.check.map((c) => <span key={c} className="hint warn"> {c}.</span>)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="slot-buttons">
                  <button className="primary" disabled={!picked.length} onClick={() => (onAdd(picked), onClose())}>Add {picked.length || ""} to the list</button>
                  <button className="link" onClick={() => setTake(take.map(() => true))}>Tick all</button>
                  <button className="link" onClick={() => setTake(take.map(() => false))}>Untick all</button>
                </div>
              </>
            ) : (
              !read.problems.length && <p>It didn't suggest anything.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
