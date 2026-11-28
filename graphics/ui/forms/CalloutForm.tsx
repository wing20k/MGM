import React, { useContext, useState } from "react";
import { type Extra, extraName, extraTimes } from "../../src/mgm/extras";
import { upload } from "../api";
import { chosenExtra } from "../Extras";
import { MarkersButton } from "../ResolveMarkers";
import { FileButton, LabelRow, Sections, SectionsContext, Tip } from "../controls";
import { type FormProps } from "./common";

// The Callout graphic: extras over footage (16 Nov 2026; its callouts became extras), on a still that's only a guide.
export const CalloutForm: React.FC<FormProps> = ({ props, set }) => {
  const { setTab } = useContext(SectionsContext);
  const seconds = props.durationInSeconds ?? 8;
  const list = ((props.extras ?? []) as Extra[]).map((e) => ({ e, ...extraTimes(e, props.itemTimes, seconds, props.animation) }));
  const needs = Math.ceil(Math.max(0, ...list.map((x) => x.until ?? 0)));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const addStill = async (f: File) => {
    setBusy(true);
    setProblem("");
    try {
      set({ frameStill: (await upload(f)).url });
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
  };
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return (
    <Sections
      content={
        <>
          <LabelRow label={<>Still to draw on <Tip text="A still from your footage, to see where things are. It's only a guide and isn't exported. Export one from Resolve, or drop one anywhere in the window." /></>}>
            <FileButton small label={busy ? "Adding…" : props.frameStill ? "Change…" : "Choose…"} accept="image/*" onFile={addStill} />
          </LabelRow>
          {props.frameStill ? <img className="chart-thumb" src={props.frameStill} alt="" draggable={false} /> : <p className="muted">No still yet: you can draw on an empty frame.</p>}
          {problem && <p className="hint warn">{problem}</p>}
          <button onClick={() => setTab("extras")}>{list.length ? `Change them in Extras (${list.length})` : "Add a callout in Extras…"}</button>
          {list.map((x, i) => (
            <p key={x.e.id} className="hint linkish" style={{ cursor: "pointer" }} onClick={() => (chosenExtra.set(x.e.id), setTab("extras"))}>
              {i + 1}. {extraName(x.e)} · {r2(x.at)}s{x.until !== null ? `–${r2(x.until)}s` : " to the end"}
            </p>
          ))}
          <p className="hint">Callouts are extras: a label, a box or circle with a line to a spot, a spotlight, an arrow… If the footage moves, track the exported clip to it in Resolve. Leave room round it, as the whole thing moves with the shot.</p>
        </>
      }
      timing={
        <>
          {needs > seconds && (
            <p className="hint warn">
              The last one goes at {needs}s; the graphic is {seconds}s.{" "}
              <button className="linkish" onClick={() => set({ durationInSeconds: needs })}>Make it {needs}s</button>
            </p>
          )}
          {list.length > 0 && <MarkersButton type="callout" props={props} set={set} />}
        </>
      }
    />
  );
};
