// "Animate with a chatbot": copy the prompt and the labelled picture into your own chatbot
// (Gemini, ChatGPT, Claude…), then paste its whole answer back. Nothing goes from the app
// to a chatbot; it's all copy and paste. The answer is checked, what's wrong is listed to
// paste back, and layout changes and pieces left out are suggestions to tick.
import React, { useState } from "react";
import { type RebuiltProps, stepsEnd } from "../src/mgm/rebuilt";
import { copyText } from "./api";
import { applyPlan, buildPrompt, labelledPicture, problemsForChatbot, type ReadPlan, readPlan } from "./chatbot";

export const ChatbotDialog: React.FC<{ props: RebuiltProps; set: (patch: Partial<RebuiltProps>) => void; onClose: () => void }> = ({ props, set, onClose }) => {
  const [notes, setNotes] = useState(!!props.notes?.trim());
  const [done, setDone] = useState("");
  const [answer, setAnswer] = useState("");
  const [read, setRead] = useState<ReadPlan | null>(null);
  const [takeLayout, setTakeLayout] = useState<boolean[]>([]);
  const [takeOut, setTakeOut] = useState<boolean[]>([]);
  const [takeAdd, setTakeAdd] = useState<boolean[]>([]);
  const [takeColours, setTakeColours] = useState<boolean[]>([]);
  const [picture, setPicture] = useState<string | null>(null);

  const say = (s: string) => {
    setDone(s);
    setTimeout(() => setDone((d) => (d === s ? "" : d)), 4000);
  };
  const copyPrompt = async () => {
    if (await copyText(buildPrompt(props, { notes }))) say("Prompt copied. Paste it into a new chat.");
    else say("Couldn't copy: click in the window and try again.");
  };
  const copyPicture = async () => {
    const blob = await labelledPicture(props);
    setPicture((old) => (old && URL.revokeObjectURL(old), URL.createObjectURL(blob)));
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      say("Picture copied. Paste it into the same chat.");
    } catch {
      say("Couldn't copy the picture: use Save picture instead, and attach it.");
    }
  };
  const savePicture = async () => {
    const blob = await labelledPicture(props);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "slide-pieces.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const check = () => {
    const r = readPlan(answer, props);
    setRead(r);
    // Suggestions start ticked, to untick: the plan may count on them.
    setTakeLayout(r.layout.map(() => true));
    setTakeOut(r.leaveOut.map(() => true));
    setTakeAdd(r.add.map(() => true));
    setTakeColours(r.colours.map(() => true));
  };
  const use = () => {
    if (!read) return;
    const patch = applyPlan(props, read, { layout: takeLayout, leaveOut: takeOut, add: takeAdd, colours: takeColours });
    const next = { ...props, ...patch };
    const needs = Math.ceil(stepsEnd(next) + 1.5);
    set({ ...patch, durationInSeconds: Math.max(needs, read.length ?? 0, 3) });
    onClose();
  };
  const copyProblems = async () => {
    if (!read) return;
    if (await copyText(problemsForChatbot(read))) say("Copied. Paste it back to the chatbot, then paste its new answer here.");
    else say("Couldn't copy: try again.");
  };

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body wide chatbot" onClick={(e) => e.stopPropagation()}>
        <div className="editor-head">
          <h2>Animate with a chatbot</h2>
          <button onClick={onClose}>Close</button>
        </div>
        <p className="hint">
          Your own chatbot (Gemini, ChatGPT, Claude…) suggests how the pieces should move; the app plays its plan. Nothing is sent from the app: you copy and paste.
        </p>

        <h3 className="sub-head">1. Give it the slide</h3>
        <p className="hint">In a new chat, paste the prompt and the picture (each piece labelled by name, as it's laid out now).</p>
        <div className="slot-buttons">
          <button className="primary" onClick={copyPrompt}>Copy the prompt</button>
          <button onClick={copyPicture}>Copy the picture</button>
          <button onClick={savePicture}>Save picture…</button>
        </div>
        {done && <p className="hint copied">{done}</p>}
        {props.notes?.trim() ? (
          <label className="check">
            <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} /> Include the speaker notes (they often say what the slide is getting at; leave them out if
            they shouldn't go to an outside chatbot)
          </label>
        ) : (
          <p className="hint">This slide has no speaker notes.</p>
        )}
        {picture && <img className="chatbot-picture" src={picture} alt="The picture that was copied" />}

        <h3 className="sub-head">2. Paste its answer</h3>
        <textarea rows={8} value={answer} placeholder="Paste the chatbot's whole answer here" onChange={(e) => (setAnswer(e.target.value), setRead(null))} />
        <div className="slot-buttons">
          <button className="primary" disabled={!answer.trim()} onClick={check}>Check the plan</button>
        </div>

        {read && (
          <div className="chatbot-read">
            {read.idea && (
              <p>
                <strong>Its idea:</strong> {read.idea}
              </p>
            )}
            <p>
              {read.steps.length} step{read.steps.length === 1 ? "" : "s"} can be used{read.length ? `, about ${read.length}s in all` : ""}.
            </p>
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
            {(read.layout.length > 0 || read.leaveOut.length > 0 || read.add.length > 0 || read.colours.length > 0) && (
              <>
                <p>It suggests changing the layout first:</p>
                {read.add.map((a, i) => (
                  <label key={`a${i}`} className="check">
                    <input type="checkbox" checked={!!takeAdd[i]} onChange={(e) => setTakeAdd(takeAdd.map((v, k) => (k === i ? e.target.checked : v)))} /> {a.text}
                  </label>
                ))}
                {read.colours.map((c, i) => (
                  <label key={`c${i}`} className="check">
                    <input type="checkbox" checked={!!takeColours[i]} onChange={(e) => setTakeColours(takeColours.map((v, k) => (k === i ? e.target.checked : v)))} /> {c.text}
                  </label>
                ))}
                {read.layout.map((l, i) => (
                  <label key={`l${i}`} className="check">
                    <input type="checkbox" checked={!!takeLayout[i]} onChange={(e) => setTakeLayout(takeLayout.map((v, k) => (k === i ? e.target.checked : v)))} /> {l.text}
                  </label>
                ))}
                {read.leaveOut.map((l, i) => (
                  <label key={`o${i}`} className="check">
                    <input type="checkbox" checked={!!takeOut[i]} onChange={(e) => setTakeOut(takeOut.map((v, k) => (k === i ? e.target.checked : v)))} /> Leave out {l.name} (deletes it)
                  </label>
                ))}
              </>
            )}
            {read.wishes.length > 0 && (
              <>
                <p>It wished for things the moves can't do yet:</p>
                <ul className="hint">
                  {read.wishes.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </>
            )}
            <div className="slot-buttons">
              <button className="primary" disabled={!read.steps.length} onClick={use}>
                Use this plan
              </button>
              <span className="hint">It replaces the steps; Undo brings them back.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
