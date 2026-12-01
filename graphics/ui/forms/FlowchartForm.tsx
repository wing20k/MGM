import React, { useState } from "react";
import { renumberItems } from "../../src/mgm/beats";
import { closeTo } from "../../src/mgm/colours";
import { DEFAULT_HIGHLIGHT, type FlowStep, flowchartSeconds, flowDirection, MAX_ACROSS, MAX_DOWN } from "../../src/mgm/flowchart";
import { brandAccents, colourById, darkInk, withBrand } from "../../src/mgm/shared";
import { FromPlayhead } from "../Beats";
import { cardColours, ColourRow } from "../MapEditor";
import { MarkersButton } from "../ResolveMarkers";
import { Group, ItemCard, Sections, Segmented, Slider, Tip } from "../controls";
import { ITEMS, moveItem, removeItem } from "../pictureLists";
import { Animation, type FormProps, frameLabel, LayoutPicker, layoutMore, layoutSummary, secs } from "./common";

// Neutrals with the brand's dark ink; highlights are the brand's own colours.
const boxColours = () => withBrand(["#ffffff", "#e4e8eb", "#bdbdbd", "#6d7a85", "#2b3350"], [darkInk()]);
const arrowColours = () => withBrand(["#ffffff", "#c7d1d6", "#6d7a85", "#2b3350"], [darkInk()]);
const highlightColours = () => withBrand([DEFAULT_HIGHLIGHT.toLowerCase()], [...brandAccents().slice(0, 4), "#ffffff"]);

const lum = (hex: string) => {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

/**
 * Flowchart: steps in boxes joined by arrows. Each step's wait, its words under or
 * beside the box, and the words on its arrow out are its own; times follow the step
 * when steps move, as timeline points' do.
 */
export const FlowchartForm: React.FC<FormProps> = ({ props, set }) => {
  const steps: FlowStep[] = props.steps?.length ? props.steps : [{ text: "" }];
  const stagger = props.stagger ?? 1.2;
  const down = flowDirection(props) === "down";
  const max = down ? MAX_DOWN : MAX_ACROSS;
  const needs = Math.ceil(flowchartSeconds({ ...props, steps }) * 2) / 2;
  const [openAt, setOpenAt] = useState(0);
  const setSteps = (next: FlowStep[], renumber?: (n: number) => number | null) =>
    set({ steps: next, ...(renumber ? { itemTimes: renumberItems(props.itemTimes, "fc:step", renumber) } : {}) });
  const update = (i: number, patch: Partial<FlowStep>) => setSteps(steps.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const move = (i: number, by: number) => {
    set(moveItem({ ...props, steps }, ITEMS.steps, i, by));
    if (openAt === i) setOpenAt(i + by);
  };
  const remove = (i: number) => set(removeItem({ ...props, steps }, ITEMS.steps, i));
  const brand = colourById(props.colour).hex;
  const card: string | null = props.card ?? null;
  const ground = card ?? brand;
  const boxColour = props.boxColour ?? "#ffffff";
  const arrowColour = props.arrowColour ?? "#ffffff";
  // A new card colour changes the boxes and arrows only if they'd be lost on it.
  const setCard = (c: string | null) => {
    const on = c ?? brand;
    const lost = (x: string) => closeTo(x, on);
    const swap = lum(on) > 0.6 ? "#2b3350" : "#ffffff";
    set({ card: c, ...(lost(boxColour) ? { boxColour: swap } : {}), ...(lost(arrowColour) ? { arrowColour: swap } : {}) });
  };
  const words = (k: "note" | "arrow") => steps.some((q) => (q[k] ?? "").trim());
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
          <label>Steps</label>
          {steps.map((q, i) => (
            <ItemCard
              key={i}
              title={`Step ${i + 1}`}
              summary={q.text || q.note || "Empty"}
              open={openAt === i}
              onToggle={() => setOpenAt(openAt === i ? -1 : i)}
              actions={
                <>
                  <button className="remove" title="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button className="remove" title="Move down" disabled={i === steps.length - 1} onClick={() => move(i, 1)}>↓</button>
                  {steps.length > 1 && <button className="remove" title="Remove this step" onClick={() => remove(i)}>×</button>}
                </>
              }
            >
              <div className="row">
                <div>
                  <label>In the box</label>
                  <input value={q.text} placeholder="A few words" onChange={(e) => update(i, { text: e.target.value })} />
                </div>
                <div>
                  <label>
                    {(props.play ?? "build") === "build" ? "Comes in after" : "Lit after"} <span className="muted">(s)</span>{" "}
                    <Tip text="The wait since the step before (the first: since the start). Empty uses Time between steps." />
                  </label>
                  <div className="with-playhead">
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      value={q.wait ?? ""}
                      placeholder={i ? String(stagger) : "0"}
                      onChange={(e) => update(i, { wait: e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0) })}
                    />
                    <FromPlayhead preview="main" beat={`step${i}`} value={q.wait ?? (i ? stagger : 0)} onSet={(v) => update(i, { wait: v })} />
                  </div>
                </div>
              </div>
              <label>{down ? "Beside it" : "Under it"} <span className="muted">(optional)</span></label>
              <input value={q.note ?? ""} placeholder="None" onChange={(e) => update(i, { note: e.target.value || undefined })} />
              {i < steps.length - 1 && (
                <>
                  <label>On the arrow to the next step <span className="muted">(optional)</span></label>
                  <input value={q.arrow ?? ""} placeholder="None" onChange={(e) => update(i, { arrow: e.target.value || undefined })} />
                </>
              )}
            </ItemCard>
          ))}
          {steps.length < max && <button onClick={() => (setSteps([...steps, { text: "" }]), setOpenAt(steps.length))}>Add a step</button>}
          {steps.length > max && (
            <p className="hint warn">
              {down ? `Down the screen fits ${MAX_DOWN} steps` : `Across fits ${MAX_ACROSS} steps`}: the boxes and words get small past that.
              {!down && " Down the screen fits more."}
            </p>
          )}
          {!down && words("arrow") && <p className="hint">With words on an arrow, the gaps widen to fit them and the boxes narrow.</p>}
          <Group
            title="Boxes, arrows and card"
            summary={
              <>
                {(props.boxStyle ?? "solid") === "solid" ? "Solid" : "Outlined"}{" "}
                <span className="dots">
                  {[boxColour, arrowColour, ...(props.play === "highlight" ? [props.highlightColour ?? DEFAULT_HIGHLIGHT] : []), ...(card ? [card] : [])].map((c, i) => (
                    <span key={i} className="dot" style={{ background: c }} />
                  ))}
                </span>
              </>
            }
          >
            <label>Boxes</label>
            <Segmented value={props.boxStyle ?? "solid"} options={[["solid", "Solid"], ["outline", "Outlined"]]} onChange={(v) => set({ boxStyle: v })} />
            <label>Box colour</label>
            <ColourRow value={boxColour} colours={boxColours()} onPick={(c) => set({ boxColour: c })} />
            <label>Arrow colour</label>
            <ColourRow value={arrowColour} colours={arrowColours()} onPick={(c) => set({ arrowColour: c })} />
            {props.play === "highlight" && (
              <>
                <label>Highlight colour</label>
                <ColourRow value={props.highlightColour ?? DEFAULT_HIGHLIGHT} colours={highlightColours()} onPick={(c) => set({ highlightColour: c })} />
              </>
            )}
            <label>
              Backdrop <Tip text="On a card, the flowchart sits on a coloured card with a shadow, like a map or picture." />
            </label>
            <Segmented value={card ? "card" : "none"} options={[["none", "On the background"], ["card", "On a card"]]} onChange={(v) => setCard(v === "card" ? (card ?? "#ffffff") : null)} />
            {card && (
              <>
                <label>Card colour</label>
                <ColourRow value={card} colours={cardColours()} onPick={(c) => setCard(c)} />
              </>
            )}
          </Group>
          {(props.boxStyle ?? "solid") === "solid" && closeTo(boxColour, ground) && (
            <p className="hint warn">The boxes are close to what they sit on, so they get a thin white edge to show up. Check it in Resolve.</p>
          )}
        </>
      }
      timing={
        <>
          <MarkersButton type="flowchart" props={props} set={set} />
          {needs > (props.durationInSeconds ?? 10) && (
            <p className="hint warn">
              The steps take about {needs}s to come in and be read; the graphic is {props.durationInSeconds}s.{" "}
              <button className="linkish" onClick={() => set({ durationInSeconds: needs })}>Make it {needs}s</button>
            </p>
          )}
          <Animation props={props} set={set} label={frameLabel(props)} />
          <label>The steps</label>
          <Segmented value={props.play ?? "build"} options={[["build", "Come in one by one"], ["highlight", "All there, lit in turn"]]} onChange={(v) => set({ play: v })} />
          {props.play === "highlight" && (
            <Segmented value={props.highlight ?? "moves"} options={[["moves", "One lit at a time"], ["stays", "Each stays lit"]]} onChange={(v) => set({ highlight: v })} />
          )}
          <Slider label="Time between steps" value={stagger} min={0.3} max={4} step={0.1} fmt={secs} onChange={(v) => set({ stagger: v })} />
        </>
      }
      stage={<LayoutPicker props={props} set={set} noBox footage />}
      stageMore={layoutMore({ props, set, noBox: true, footage: true })}
      moreSummary={layoutSummary(props, true)}
    />
  );
};
