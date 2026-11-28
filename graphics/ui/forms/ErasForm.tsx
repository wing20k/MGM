import React, { useState } from "react";
import { renumberItems } from "../../src/mgm/beats";
import { colourById } from "../../src/mgm/shared";
import { itemColour } from "../../src/mgm/colours";
import { type Era, type EraEvent, erasSeconds, MAX_ERAS, MAX_EVENTS, parseEras } from "../../src/mgm/eras";
import { FromPlayhead } from "../Beats";
import { MarkersButton } from "../ResolveMarkers";
import { FileButton, Group, ItemCard, Sections, Slider, Tip } from "../controls";
import { ITEMS, moveItem, removeItem, swapping, without } from "../pictureLists";
import { type FormProps, secs, Animation, ColoursField, BackdropPicker, layoutMore, layoutSummary } from "./common";

const ERAS_WARN = "An era's colour is close to the background, so its marker and card get a thin white edge to show up. Check it in Resolve.";

export const ErasForm: React.FC<FormProps & { onPptx: (f: File) => void }> = ({ props, set, onPptx }) => {
  const eras: Era[] = props.eras ?? [];
  const stagger = props.stagger ?? 0.6;
  const between = props.between ?? 0.8;
  const needs = Math.ceil(erasSeconds({ ...props, eras }));
  const events = eras.reduce((n, e) => n + e.events.length, 0);
  // One era open at a time; the others fold to a line.
  const [openAt, setOpenAt] = useState(0);
  const [paste, setPaste] = useState<string | null>(null);
  const pasted = parseEras(paste ?? "");
  // Colours picked by hand are kept by era, so they move with it.
  const colours: (string | null)[] = props.itemColours ?? [];
  const setEras = (next: Era[], cols: (string | null)[] = colours, renumber?: (n: number) => number | null) =>
    set({ eras: next, ...(props.itemColours ? { itemColours: cols } : {}), ...(renumber ? { itemTimes: renumberItems(props.itemTimes, "era", renumber) } : {}) });
  const update = (k: number, patch: Partial<Era>) => setEras(eras.map((e, i) => (i === k ? { ...e, ...patch } : e)));
  const setEvent = (k: number, j: number, patch: Partial<EraEvent>) => update(k, { events: eras[k].events.map((e, i) => (i === j ? { ...e, ...patch } : e)) });
  const moveEra = (k: number, by: number) => (set(moveItem(props, ITEMS.eras, k, by)), openAt === k && setOpenAt(k + by));
  const removeEra = (k: number) => set(removeItem(props, ITEMS.eras, k));
  const moveEvent = (k: number, j: number, by: number) => {
    const ev = [...eras[k].events];
    [ev[j], ev[j + by]] = [ev[j + by], ev[j]];
    set({ eras: eras.map((e, i) => (i === k ? { ...e, events: ev } : e)), itemTimes: renumberItems(props.itemTimes, `era:${k}:event`, swapping(j, by)) });
  };
  const wait = (value: number | null | undefined, placeholder: number, beat: string, onSet: (v: number | null) => void) => (
    <div className="with-playhead">
      <input type="number" step="0.1" min={0} value={value ?? ""} placeholder={String(placeholder)} onChange={(e) => onSet(e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0))} />
      <FromPlayhead preview="main" beat={beat} value={value ?? placeholder} onSet={onSet} />
    </div>
  );
  return (
    <Sections
      stage={<BackdropPicker props={props} set={set} />}
      stageMore={layoutMore({ props, set, footage: true })}
      moreSummary={layoutSummary(props, true)}
      content={
        <>
          <label>Title (optional)</label>
          <input value={props.title ?? ""} placeholder="No title" onChange={(e) => set({ title: e.target.value })} />
          {eras.map((era, k) => (
            <ItemCard
              key={k}
              title={`Era ${k + 1}`}
              summary={[era.range, era.name, `${era.events.length} event${era.events.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
              open={openAt === k}
              onToggle={() => setOpenAt(openAt === k ? -1 : k)}
              actions={
                <>
                  <button className="remove" title="Move up" disabled={k === 0} onClick={() => moveEra(k, -1)}>↑</button>
                  <button className="remove" title="Move down" disabled={k === eras.length - 1} onClick={() => moveEra(k, 1)}>↓</button>
                  {eras.length > 1 && <button className="remove" title="Remove this era" onClick={() => removeEra(k)}>×</button>}
                </>
              }
            >
              <div className="row">
                <div>
                  <label>Dates</label>
                  <input value={era.range} placeholder="1950 > 1980" onChange={(e) => update(k, { range: e.target.value })} />
                </div>
                <div>
                  <label>Comes in after <span className="muted">(s)</span> <Tip text="An era's wait after the era before has finished (the first: after the line starts), an event's after the one before (the first: after its era's marker). Empty uses the times under Timing." /></label>
                  {wait(era.wait, k ? between : 0, `era${k}`, (v) => update(k, { wait: v }))}
                </div>
              </div>
              <label>Name</label>
              <input value={era.name} placeholder="Early ideas" onChange={(e) => update(k, { name: e.target.value })} />
              <label>Events</label>
              {era.events.map((ev, j) => (
                <div key={j} className="era-event">
                  <input className="era-date" value={ev.date} placeholder="Date" onChange={(e) => setEvent(k, j, { date: e.target.value })} />
                  <input value={ev.label} placeholder="A few words" onChange={(e) => setEvent(k, j, { label: e.target.value })} />
                  <div className="era-event-foot">
                  <span className="muted">after</span>
                  {wait(ev.wait, stagger, `era${k}event${j}`, (v) => setEvent(k, j, { wait: v }))}
                  <span className="muted">s</span>
                  <span className="item-actions">
                    <button className="remove" title="Move up" disabled={j === 0} onClick={() => moveEvent(k, j, -1)}>↑</button>
                    <button className="remove" title="Move down" disabled={j === era.events.length - 1} onClick={() => moveEvent(k, j, 1)}>↓</button>
                    <button className="remove" title="Remove this event" onClick={() => set({ eras: eras.map((e, i) => (i === k ? { ...e, events: e.events.filter((_, n) => n !== j) } : e)), itemTimes: renumberItems(props.itemTimes, `era:${k}:event`, without(j)) })}>×</button>
                  </span>
                  </div>
                </div>
              ))}
              <button onClick={() => update(k, { events: [...era.events, { date: "", label: "" }] })}>Add an event</button>
            </ItemCard>
          ))}
          {events > MAX_EVENTS && <p className="hint warn">{events} events is a lot for one screen: the words get small. Think about splitting it into two graphics.</p>}
          <div className="tool-row">
            {eras.length < MAX_ERAS && <button onClick={() => (setEras([...eras, { range: "", name: "", events: [] }]), setOpenAt(eras.length))}>Add an era</button>}
            <button onClick={() => setPaste(paste === null ? "" : null)}>{paste === null ? "Paste eras…" : "Close paste box"}</button>
            <FileButton label="Import from .pptx…" accept=".pptx" onFile={onPptx} />
          </div>
          {paste !== null && (
            <>
              <textarea rows={7} value={paste} placeholder={"## 1950 > 1980 | Early ideas\n1957 | The first theory is published\n1966 | Funding is cut\n## 1980 > 2000 | New methods\n1985 | Networks appear"} onChange={(e) => setPaste(e.target.value)} />
              <p className="hint">A line starting with ## is an era: ## dates | name. The lines under it are its events: date | words (tabs work too).</p>
              <button disabled={!pasted.length} onClick={() => (setEras(pasted.slice(0, MAX_ERAS), []), setPaste(null), setOpenAt(0))}>
                Replace with {pasted.length || ""} era{pasted.length === 1 ? "" : "s"}
              </button>
            </>
          )}
          <Group title="Era colours" summary={<span className="dots">{eras.map((e, k) => <span key={k} className="dot" style={{ background: itemColour({ ...props, colours: "multi" }, k) }} />)}</span>}>
            <ColoursField
              spec={{ ...props, colours: "multi" }}
              update={(patch) => set({ ...patch, colours: undefined })}
              labels={eras.map((e, k) => e.name || e.range || `Era ${k + 1}`)}
              bg={colourById(props.colour).hex}
              modes={[["multi", "A colour for each era"]]}
              fallback="multi"
              warn={ERAS_WARN}
            />
          </Group>
        </>
      }
      timing={
        <>
          <MarkersButton type="eras" props={props} set={set} />
          {needs > (props.durationInSeconds ?? 10) && (
            <p className="hint warn">
              The eras take about {needs}s to come in; the graphic is {props.durationInSeconds}s.{" "}
              <button className="linkish" onClick={() => set({ durationInSeconds: needs })}>Make it {needs}s</button>
            </p>
          )}
          <Animation props={props} set={set} />
          <Slider label="Time between events" value={stagger} min={0.2} max={3} step={0.1} fmt={secs} onChange={(v) => set({ stagger: v })} />
          <Slider label="Time between eras" value={between} min={0} max={5} step={0.1} fmt={secs} onChange={(v) => set({ between: v })} />
        </>
      }
    />
  );
};
