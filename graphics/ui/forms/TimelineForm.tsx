import React, { useState } from "react";
import { renumberItems } from "../../src/mgm/beats";
import { colourById } from "../../src/mgm/shared";
import { MAX_POINTS, type MoreTimeline, parsePoints, type TimelinePoint, type TimelineProps, timelinePoints, timelineSeconds } from "../../src/mgm/timeline";
import { FromPlayhead } from "../Beats";
import { MarkersButton } from "../ResolveMarkers";
import { FileButton, Group, ItemCard, Sections, Segmented, Slider, Tip } from "../controls";
import { byPosition, swapIn, swapping, without } from "../pictureLists";
import { type FormProps, secs, Animation, LayoutPicker, layoutMore, layoutSummary, frameLabel, STAT_MODES, STAT_ONE_MODES, ColoursField, MoreWait, forInk } from "./common";

// The ends of the line, as the Line and dots summary names them.
const CAPS: Record<string, string> = { none: "Plain", spot: "Spot", bar: "Bar", arrow: "Arrow" };

const TIMELINE_WARN = "A colour is close to the background, so every dot gets a thin white edge to show up. Check it in Resolve.";

/** A timeline's points, each folding to a line, with Add, Paste and (for the first timeline) Import. */
const PointsEditor: React.FC<{
  points: TimelinePoint[];
  colours: (string | null)[];
  setPoints: (next: TimelinePoint[], cols?: (string | null)[], renumber?: (n: number) => number | null) => void;
  stagger: number;
  beatOf: (i: number) => string;
  onPptx?: (f: File) => void;
}> = ({ points, colours, setPoints, stagger, beatOf, onPptx }) => {
  const [paste, setPaste] = useState<string | null>(null);
  // One point open at a time; the others fold to a line.
  const [openAt, setOpenAt] = useState(0);
  const update = (i: number, patch: Partial<TimelinePoint>) => setPoints(points.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const move = (i: number, by: number) => {
    const s = swapIn({ points, colours: byPosition(points.length, colours) }, i, by);
    setPoints(s.points, s.colours, swapping(i, by));
  };
  const remove = (i: number) => setPoints(points.filter((_, k) => k !== i), colours.filter((_, k) => k !== i), without(i));
  const pasted = parsePoints(paste ?? "");
  return (
    <>
          {points.map((q, i) => (
            <ItemCard
              key={i}
              title={`Point ${i + 1}`}
              summary={[q.date, q.label].filter(Boolean).join(" · ") || "Empty"}
              open={openAt === i}
              onToggle={() => setOpenAt(openAt === i ? -1 : i)}
              actions={
                <>
                  <button className="remove" title="Move up" disabled={i === 0} onClick={() => (move(i, -1), openAt === i && setOpenAt(i - 1))}>↑</button>
                  <button className="remove" title="Move down" disabled={i === points.length - 1} onClick={() => (move(i, 1), openAt === i && setOpenAt(i + 1))}>↓</button>
                  {points.length > 1 && <button className="remove" title="Remove this point" onClick={() => remove(i)}>×</button>}
                </>
              }
            >
              <div className="row">
                <div>
                  <label>Date</label>
                  <input value={q.date} placeholder="Date" onChange={(e) => update(i, { date: e.target.value })} />
                </div>
                <div>
                  <label>Comes in after <span className="muted">(s)</span> <Tip text="The wait since the point before (the first: since the line starts). Empty uses Time between points. The line slows or speeds to arrive on time." /></label>
                  <div className="with-playhead">
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={q.wait ?? ""}
                    placeholder={i ? String(stagger) : "0"}
                    onChange={(e) => update(i, { wait: e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0) })}
                  />
                  <FromPlayhead preview="main" beat={beatOf(i)} value={q.wait ?? (i ? stagger : 0)} onSet={(v) => update(i, { wait: v })} />
                  </div>
                </div>
              </div>
              <label>Words</label>
              <input value={q.label} placeholder="A few words" onChange={(e) => update(i, { label: e.target.value })} />
              <label>Detail <span className="muted">(optional, smaller)</span></label>
              <input value={q.detail ?? ""} onChange={(e) => update(i, { detail: e.target.value || undefined })} />
            </ItemCard>
          ))}
          <div className="tool-row">
            {points.length < MAX_POINTS && <button onClick={() => (setPoints([...points, { date: "", label: "" }]), setOpenAt(points.length))}>Add a point</button>}
            <button onClick={() => setPaste(paste === null ? "" : null)}>{paste === null ? "Paste points…" : "Close paste box"}</button>
            {onPptx && <FileButton label="Import from .pptx…" accept=".pptx" onFile={onPptx} />}
          </div>
          {paste !== null && (
            <>
              <textarea rows={5} value={paste} placeholder={"1988 | Schmid and Jongman raise the concern\n2001 | Silke tests it"} onChange={(e) => setPaste(e.target.value)} />
              <p className="hint">One point per line: date | words, with an optional | detail (tabs work too, or "date, words").</p>
              <div className="tool-row">
                <button disabled={!pasted.length} onClick={() => (setPoints(pasted.slice(0, MAX_POINTS), []), setPaste(null))}>
                  Replace with {pasted.length || ""} point{pasted.length === 1 ? "" : "s"}
                </button>
                <button disabled={!pasted.length || points.length >= MAX_POINTS} onClick={() => (setPoints([...points, ...pasted].slice(0, MAX_POINTS)), setPaste(null))}>
                  Add to the end
                </button>
              </div>
        </>
      )}
    </>
  );
};

export const TimelineForm: React.FC<FormProps & { onPptx: (f: File) => void }> = ({ props, set, onPptx }) => {
  const points: TimelinePoint[] = timelinePoints(props as TimelineProps);
  const more: MoreTimeline[] = props.more ?? [];
  const needs = Math.ceil(timelineSeconds({ ...props, points }) + 1.5);
  const stagger = props.stagger ?? 0.9;
  const between = props.between ?? 0.8;
  // Colours picked by hand are kept by point, so they move with it.
  const colours: (string | null)[] = props.itemColours ?? [];
  const setPoints = (next: TimelinePoint[], cols: (string | null)[] = colours, renumber?: (n: number) => number | null) =>
    set({ points: next, pointsText: undefined, ...(props.itemColours ? { itemColours: cols } : {}), ...(renumber ? { itemTimes: renumberItems(props.itemTimes, "tl:0:point", renumber) } : {}) });
  const setMore = (patch: Partial<MoreTimeline>) => set({ more: [{ ...more[0], ...patch }] });
  // One timeline open at a time, when there are two.
  const [openAt, setOpenAt] = useState(0);
  const pointCount = (n: number) => `${n} point${n === 1 ? "" : "s"}`;
  const first = (
    <PointsEditor points={points} colours={colours} setPoints={setPoints} stagger={stagger} beatOf={(i) => `point${i}`} onPptx={onPptx} />
  );
  return (
    <Sections
      content={
        <>
          <label>Title (optional)</label>
          <input value={props.title ?? ""} placeholder="No title" onChange={(e) => set({ title: e.target.value })} />
          <label>Direction</label>
          {props.layout === "panel" ? (
            <p className="hint">Down the screen: a side panel has no room across.</p>
          ) : (
            <Segmented value={props.direction ?? "across"} options={[["across", "Across"], ["down", "Down"]]} onChange={(v) => set({ direction: v })} />
          )}
          {points.length > 6 && (props.direction ?? "across") === "across" && props.layout !== "panel" && (
            <p className="hint warn">With this many points the words get narrow across the screen. Down the screen may read better.</p>
          )}
          {more.length ? (
            <>
              <ItemCard
                title="Timeline 1"
                summary={[props.heading, pointCount(points.length)].filter(Boolean).join(" · ")}
                open={openAt === 0}
                onToggle={() => setOpenAt(openAt === 0 ? -1 : 0)}
                actions={
                  <button
                    className="remove"
                    title="Remove this timeline"
                    onClick={() => set({ heading: more[0].heading ?? "", points: more[0].points, pointsText: undefined, itemColours: more[0].itemColours, more: [], itemTimes: renumberItems(props.itemTimes, "tl", without(0)) })}
                  >
                    ×
                  </button>
                }
              >
                <label>Heading <span className="muted">(optional)</span></label>
                <input value={props.heading ?? ""} placeholder="No heading" onChange={(e) => set({ heading: e.target.value })} />
                {first}
              </ItemCard>
              <ItemCard
                title="Timeline 2"
                summary={[more[0].heading, pointCount((more[0].points ?? []).length)].filter(Boolean).join(" · ")}
                open={openAt === 1}
                onToggle={() => setOpenAt(openAt === 1 ? -1 : 1)}
                actions={<button className="remove" title="Remove this timeline" onClick={() => set({ more: [], itemTimes: renumberItems(props.itemTimes, "tl", without(1)) })}>×</button>}
              >
                <label>Heading <span className="muted">(optional)</span></label>
                <input value={more[0].heading ?? ""} placeholder="No heading" onChange={(e) => setMore({ heading: e.target.value })} />
                <MoreWait index={0} wait={more[0].wait} at={more[0].at} between={between} after="the first has drawn" onChange={(w) => setMore({ wait: w })} onClearAt={() => setMore({ at: null })} />
                <PointsEditor
                  points={more[0].points ?? []}
                  colours={more[0].itemColours ?? []}
                  setPoints={(next, cols, renumber) =>
                    set({
                      more: [{ ...more[0], points: next, ...(more[0].itemColours ? { itemColours: cols } : {}) }],
                      ...(renumber ? { itemTimes: renumberItems(props.itemTimes, "tl:1:point", renumber) } : {}),
                    })
                  }
                  stagger={stagger}
                  beatOf={(i) => (i ? `more0point${i}` : "more0")}
                />
              </ItemCard>
              <p className="hint">{(props.direction ?? "across") === "across" || props.layout === "panel" ? "Stacked, one above the other." : "Side by side."} The second draws once the first is done.</p>
            </>
          ) : (
            first
          )}
          {!more.length && (
            <button onClick={() => (set({ more: [{ heading: "", points: [{ date: "", label: "" }] }] }), setOpenAt(1))}>Add a timeline</button>
          )}
      <label>Note at the end (optional)</label>
      <input value={props.note ?? ""} placeholder="No note" onChange={(e) => set({ note: e.target.value })} />
        </>
      }
      timing={
        <>
          <MarkersButton type="timeline" props={props} set={set} />
          {needs > (props.durationInSeconds ?? 10) && (
            <p className="hint warn">
              The timeline takes about {needs}s to draw and settle; the graphic is {props.durationInSeconds}s.{" "}
              <button className="linkish" onClick={() => set({ durationInSeconds: needs })}>Make it {needs}s</button>
            </p>
          )}
          <Animation props={props} set={set} label={frameLabel(props)} />
          <Slider label="Time between points" value={stagger} min={0.3} max={3} step={0.1} fmt={secs} onChange={(v) => set({ stagger: v })} />
          {more.length > 0 && <Slider label="Time between timelines" value={between} min={0} max={5} step={0.1} fmt={secs} onChange={(v) => set({ between: v })} />}
          <label>
            The line{" "}
            <Tip
              text={
                (props.lineMove ?? "flows") === "flows"
                  ? "It keeps moving towards the next point the whole time."
                  : "It rests at each point, so each wait is a still frame to cut or freeze on, and only moves just before the next point."
              }
            />
          </label>
          <Segmented value={props.lineMove ?? "flows"} options={[["flows", "Flows"], ["stops", "Stops at each point"]]} onChange={(v) => set({ lineMove: v })} />
          {props.lineMove === "stops" && (
            <Slider label="Travel time" value={props.travel ?? 0.6} min={0.2} max={2} step={0.1} fmt={secs} onChange={(v) => set({ travel: v })} />
          )}
          {(props.note ?? "").trim() && (
            <>
              <label>Note comes in after <span className="muted">(s after the last point)</span></label>
              <input type="number" step="0.1" min={0} value={props.noteWait ?? ""} placeholder="0.3" onChange={(e) => set({ noteWait: e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0) })} />
        </>
      )}
          <Group title="Line and dots" summary={[`${CAPS[props.startCap ?? "none"]} to ${CAPS[props.endCap ?? "none"]}`, (props.colours ?? "white") === "white" ? (props.colour === "white" ? "black dots" : "white dots") : (props.colours === "multi" ? "multicolour dots" : "coloured dots")].join(", ")}>
            <div className="row">
              <div>
                <label>Start of the line</label>
                <select value={props.startCap ?? "none"} onChange={(e) => set({ startCap: e.target.value })}>
                  <option value="none">Plain</option>
                  <option value="spot">Spot</option>
                  <option value="bar">Bar</option>
                </select>
              </div>
              <div>
                <label>End of the line</label>
                <select value={props.endCap ?? "none"} onChange={(e) => set({ endCap: e.target.value })}>
                  <option value="none">Plain</option>
                  <option value="spot">Spot</option>
                  <option value="bar">Bar</option>
                  <option value="arrow">Arrow</option>
                </select>
              </div>
            </div>
            <ColoursField
              spec={props}
              update={set}
              labels={points.map((q, i) => q.date || `Point ${i + 1}`)}
              bg={colourById(props.colour).hex}
              modes={forInk(points.length > 1 ? STAT_MODES : STAT_ONE_MODES, props.colour === "white")}
              warn={TIMELINE_WARN}
            />
          </Group>
        </>
      }
      stage={<LayoutPicker props={props} set={set} noBox footage />}
      stageMore={layoutMore({ props, set, noBox: true, footage: true })}
      moreSummary={layoutSummary(props, true)}
    />
  );
};
