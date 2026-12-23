// What's said on the timeline, to click where a graphic comes in (23 Dec 2026).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { sentencesOf } from "./slideSet";
import { type SaidWord, wordsOf } from "./transcriptMatch";

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** `near`: where to start looking (the time of the one before it). */
export const FindPlace: React.FC<{ name: string; words: SaidWord[]; near: number; onPick: (at: number) => void; onClose: () => void }> = ({ name, words, near, onPick, onClose }) => {
  const [find, setFind] = useState("");
  const sentences = useMemo(() => sentencesOf(words), [words]);
  const keys = wordsOf(find);
  const shown = keys.length ? sentences.filter((s) => { const said = s.flatMap((w) => wordsOf(w.text)); return keys.every((k) => said.some((w) => w.startsWith(k))); }) : sentences;
  const first = useRef<HTMLParagraphElement>(null);
  const start = keys.length ? undefined : sentences.find((s) => s.at(-1)!.at >= near);
  useEffect(() => {
    const [p, list] = [first.current, first.current?.parentElement];
    if (p && list) list.scrollTop = p.offsetTop - list.offsetTop;
  }, [start]);
  return (
    <div className="find-place" role="group" aria-label={`Where ${name} comes in`}>
      <div className="script-bar">
        <span className="hint">Click the word it comes in on</span>
        <span className="spacer" />
        <input type="search" autoFocus aria-label="Find in what's said" placeholder="Find a word…" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onClose())} />
        <button onClick={onClose}>Cancel</button>
      </div>
      <div className="find-said">
        {shown.map((s) => (
          <p key={s[0].at} ref={s === start ? first : undefined}>
            <span className="hint">{clock(s[0].at)}</span>
            <span>
              {s.map((w, i) => (
                <React.Fragment key={i}>
                  <button className={keys.some((k) => wordsOf(w.text).some((x) => x.startsWith(k))) ? "hit" : ""} title={clock(w.at)} onClick={() => onPick(w.at)}>{w.text}</button>{" "}
                </React.Fragment>
              ))}
            </span>
          </p>
        ))}
        {!shown.length && <p className="hint">Nobody says that on this timeline.</p>}
      </div>
    </div>
  );
};
