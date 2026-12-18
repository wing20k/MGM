// "Suggest with a chatbot" in the Podcast workspace (18 Dec 2026): copy the prompt (or save it as a file to attach)
// into your own chatbot, paste its answer back, tick the quotes, chapters and guest cards to add. Nothing is sent
// from the app. As Animate with a chatbot in the Slide Rebuilder.
import React, { useMemo, useState } from "react";
import type { CueWord } from "../src/mgm/srt.mjs";
import type { PodcastItem, PodcastProject } from "../src/mgm/podcastPlan.mjs";
import { copyText } from "./api";
import { buildPodcastPrompt, problemsForPodcastChatbot, readSuggestions, type ReadSuggestions } from "./podcastPrompt";
import { type Sentence, timeLabel } from "./podcastTranscript";

const KIND = { quote: "Quote", guest: "Guest card", chapter: "Chapter" } as const;

export const PodcastChatbot: React.FC<{
  p: PodcastProject;
  words: CueWord[];
  sentences: Sentence[];
  names: string[];
  onAdd: (picked: Omit<PodcastItem, "id">[]) => void;
  onPlay: (seconds: number) => void;
  onClose: () => void;
}> = ({ p, words, sentences, names, onAdd, onPlay, onClose }) => {
  const [done, setDone] = useState("");
  const [answer, setAnswer] = useState("");
  const [read, setRead] = useState<ReadSuggestions | null>(null);
  const [take, setTake] = useState<boolean[]>([]);
  const prompt = useMemo(() => buildPodcastPrompt(p, words, sentences, names), [p, words, sentences, names]);
  const say = (s: string) => {
    setDone(s);
    setTimeout(() => setDone((d) => (d === s ? "" : d)), 4000);
  };
  const copyPrompt = async () => {
    if (await copyText(prompt)) say("Prompt copied. Paste it into a new chat.");
    else say("Couldn't copy: click in the window and try again.");
  };
  const savePrompt = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([prompt], { type: "text/plain" }));
    a.download = `${(p.name || "episode").replace(/[^\w -]+/g, "").trim() || "episode"} - for the chatbot.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const check = () => {
    const r = readSuggestions(answer, p, words, sentences);
    setRead(r);
    setTake(r.suggestions.map((s) => !s.already));
  };
  const copyProblems = async () => {
    if (read && (await copyText(problemsForPodcastChatbot(read.problems)))) say("Copied. Paste it back to the chatbot, then paste its new answer here.");
  };
  const picked = read ? read.suggestions.filter((_, i) => take[i]) : [];
  const words1000 = Math.round(prompt.split(/\s+/).length / 100) / 10;

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body wide chatbot" onClick={(e) => e.stopPropagation()}>
        <div className="editor-head">
          <h2>Suggest with a chatbot</h2>
          <button onClick={onClose}>Close</button>
        </div>
        <p className="hint">
          Your own chatbot (Gemini, ChatGPT, Claude…) reads the transcript and suggests quotes, chapters and guest cards. Nothing is sent from the app: you copy and paste, and choose
          which to add.
        </p>

        <h3 className="sub-head">1. Give it the transcript</h3>
        <p className="hint">
          In a new chat, paste the prompt (about {words1000}k words). If the chatbot cuts it short, save it as a file and attach that instead.
        </p>
        <div className="slot-buttons">
          <button className="primary" onClick={copyPrompt}>
            Copy the prompt
          </button>
          <button onClick={savePrompt}>Save as a file…</button>
        </div>
        {done && !read?.problems.length && <p className="hint copied">{done}</p>}

        <h3 className="sub-head">2. Paste its answer</h3>
        <textarea rows={7} value={answer} placeholder="Paste the chatbot's whole answer here" onChange={(e) => (setAnswer(e.target.value), setRead(null))} />
        <div className="slot-buttons">
          <button className="primary" disabled={!answer.trim()} onClick={check}>
            Check the answer
          </button>
        </div>

        {read && (
          <div className="chatbot-read">
            {read.summary && (
              <p>
                <strong>Summary:</strong> {read.summary}{" "}
                <button className="linkish" onClick={async () => (await copyText(read.summary)) && say("Summary copied, for the YouTube description.")}>
                  Copy
                </button>
              </p>
            )}
            {read.problems.length > 0 && (
              <div className="hint warn">
                <p>Some of it can't be used:</p>
                <ul>
                  {read.problems.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
                <button onClick={copyProblems}>Copy these for the chatbot</button>
                {done && <p className="hint copied">{done}</p>}
              </div>
            )}
            {read.suggestions.length > 0 ? (
              <>
                <p>Tick the ones to add. Play one to hear it.</p>
                <div className="podcast-suggestions">
                  {read.suggestions.map((s, i) => (
                    <div key={i} className={`podcast-suggestion kind-${s.item.kind}`}>
                      <input type="checkbox" aria-label={`Add ${KIND[s.item.kind].toLowerCase()} at ${timeLabel(s.item.at)}`} checked={!!take[i]} onChange={(e) => setTake(take.map((v, k) => (k === i ? e.target.checked : v)))} />
                      <button className="linkish" title="Play from here" onClick={() => onPlay(Math.max(0, s.item.at - 1))}>
                        {timeLabel(s.item.at)}
                      </button>
                      <span className="podcast-suggestion-kind">{KIND[s.item.kind]}</span>
                      <span className="podcast-suggestion-text">
                        {s.item.kind === "quote" ? `“${s.item.text}”${s.item.attribution ? ` — ${s.item.attribution}` : ""}` : s.item.kind === "guest" ? `${s.item.name}${s.item.role ? `, ${s.item.role}` : ""}` : s.item.title}
                        {s.share !== undefined && s.share < 1 && <span className="hint"> (a word or two differs from what was said: the card uses what was said)</span>}
                        {s.already && <span className="hint"> {s.already}</span>}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="slot-buttons">
                  <button
                    className="primary"
                    disabled={!picked.length}
                    onClick={() => {
                      onAdd(picked.map((s) => s.item));
                      onClose();
                    }}
                  >
                    Add {picked.length || ""} card{picked.length === 1 ? "" : "s"}
                  </button>
                  <button className="link" onClick={() => setTake(take.map(() => true))}>
                    Tick all
                  </button>
                  <button className="link" onClick={() => setTake(take.map(() => false))}>
                    Untick all
                  </button>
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
