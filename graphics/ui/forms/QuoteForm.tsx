import React, { useState } from "react";
import { defaultPace, MARK_SIZE, MAX_QUOTES, type MoreQuote, type QuoteProps, quoteTurns } from "../../src/mgm/quote";
import { renumberItems, setMarks } from "../../src/mgm/beats";
import { MarkerTimes } from "../ResolveMarkers";
import { FileButton, Group, ItemCard, LabelRow, Sections, Segmented, Slider } from "../controls";
import { without } from "../pictureLists";
import { type FormProps, secs, LayoutPicker, layoutMore, layoutSummary, Animation, frameLabel, MoreWait } from "./common";

export const QuoteForm: React.FC<FormProps & { onPptx: (f: File) => void }> = ({ props, set, onPptx }) => {
  const reveal = props.reveal ?? "whole";
  const more: MoreQuote[] = props.more ?? [];
  const full = (props.layout ?? "full") === "full";
  const between = props.between ?? 1;
  const all: MoreQuote[] = [{ quote: props.quote, attribution: props.attribution, role: props.role }, ...more];
  // One after another works in every layout; side by side only full screen.
  const inTurn = props.arrange === "inTurn" && more.length > 0;
  const several = (full || inTurn) && more.length > 0;
  const turns = inTurn ? quoteTurns(props as QuoteProps, props.durationInSeconds) : [];
  // One quote open at a time; the others fold to a line.
  const [openAt, setOpenAt] = useState(0);
  // The first quote is the top-level fields; the rest are in `more`.
  const update = (i: number, patch: Partial<MoreQuote>) => (i === 0 ? set(patch) : set({ more: more.map((m, k) => (k === i - 1 ? { ...m, ...patch } : m)) }));
  const remove = (i: number) => {
    const itemTimes = renumberItems(props.itemTimes, "quote", without(i));
    // The next quote becomes the first: a start of its own (from a marker) becomes the first's.
    const first = typeof more[0]?.at === "number" ? setMarks(itemTimes, () => "start", [more[0].at], "start") : itemTimes;
    return i === 0 ? set({ quote: more[0].quote, attribution: more[0].attribution, role: more[0].role ?? "", more: more.slice(1), itemTimes: first }) : set({ more: more.filter((_, k) => k !== i - 1), itemTimes });
  };
  const fields = (q: MoreQuote, i: number) => (
    <>
      <textarea rows={4} value={q.quote} placeholder="The quote, in the speaker's own words" onChange={(e) => update(i, { quote: e.target.value })} />
      <label>Attribution</label>
      <input value={q.attribution} placeholder="Name" onChange={(e) => update(i, { attribution: e.target.value })} />
      <input value={q.role ?? ""} placeholder="Role or source (optional)" onChange={(e) => update(i, { role: e.target.value })} />
    </>
  );
  return (
    <Sections
      content={
        <>
          {several ? (
            all.map((q, i) => (
              <ItemCard
                key={i}
                title={`Quote ${i + 1}`}
                summary={[q.attribution, q.quote].filter(Boolean).join(" · ") || "Empty"}
                open={openAt === i}
                onToggle={() => setOpenAt(openAt === i ? -1 : i)}
                actions={<button className="remove" title="Remove this quote" onClick={() => remove(i)}>×</button>}
              >
                {fields(q, i)}
                {i > 0 && inTurn && (
                  <p className="hint">
                    {typeof more[i - 1].at === "number" ? "Its turn starts" : "Its turn starts (sharing the time evenly)"} at {turns[i]?.toFixed(1)}s.{" "}
                    {typeof more[i - 1].at === "number" ? (
                      <button className="linkish" title="Share the time evenly again" onClick={() => update(i, { at: null })}>Back to even</button>
                    ) : (
                      "Drag it on the timeline, or use Resolve markers."
                    )}
                  </p>
                )}
                {i > 0 && !inTurn && <MoreWait index={i - 1} wait={more[i - 1].wait} at={more[i - 1].at} between={between} after="the quote before is in" onChange={(w) => update(i, { wait: w })} onClearAt={() => update(i, { at: null })} />}
              </ItemCard>
            ))
          ) : (
            <>
              <LabelRow label="Quote"><FileButton small label="Import from .pptx…" accept=".pptx" onFile={onPptx} /></LabelRow>
              {fields(all[0], 0)}
            </>
          )}
          {all.length < MAX_QUOTES && (
            // On a panel or box, more than one quote can only be shown one after another.
            <button onClick={() => (set({ more: [...more, { quote: "", attribution: "" }], ...(full ? {} : { arrange: "inTurn" }) }), setOpenAt(all.length))}>Add a quote</button>
          )}
          {more.length > 0 && (
            <>
              <label>Show them</label>
              <Segmented
                value={props.arrange === "inTurn" ? "inTurn" : props.arrange === "stacked" && full ? "stacked" : "together"}
                options={full ? [["together", "Side by side"], ["stacked", "Stacked"], ["inTurn", "One after another"]] : [["together", "Side by side"], ["inTurn", "One after another"]]}
                onChange={(v) => set({ arrange: v })}
              />
              <p className={`hint${!full && !inTurn ? " warn" : ""}`}>
                {inTurn
                  ? "Each takes the whole space in turn, at one text size, and goes as the next comes in. They share the time evenly: to change that, drag a quote's start on the timeline, or use Resolve markers."
                  : !full
                    ? "Side by side and stacked are full screen only: the panel and box show the first. Choose One after another to show them all here."
                    : props.arrange === "stacked"
                      ? "One above another, at one text size. Each comes in once the one before is in, and they all stay."
                      : "Side by side, at one text size. Each comes in once the one before is in."}
              </p>
            </>
          )}
          {several && <FileButton small label="Import from .pptx…" accept=".pptx" onFile={onPptx} />}
          <Group
            title="Quote style"
            summary={[(props.align ?? ((props.layout ?? "full") === "panel" ? "left" : "center")) === "left" ? "Left" : "Centred", props.italic ? "Italic" : "Upright", props.marks === "none" ? "No marks" : "Marks"].join(" · ")}
          >
            <label>Text</label>
            <Segmented value={props.align ?? ((props.layout ?? "full") === "panel" ? "left" : "center")} options={[["center", "Centred"], ["left", "Left"]]} onChange={(v) => set({ align: v })} />
            <Segmented value={props.italic ? "italic" : "upright"} options={[["upright", "Upright"], ["italic", "Italic"]]} onChange={(v) => set({ italic: v === "italic" })} />
            <label>Quote marks</label>
            <Segmented value={props.marks === "none" ? "none" : "around"} options={[["around", "At the start and end"], ["none", "None"]]} onChange={(v) => set({ marks: v })} />
            {props.marks !== "none" && (
              <Slider label="Quote mark size" value={props.markSize ?? MARK_SIZE} min={1} max={3} step={0.1} fmt={(v) => (v <= 1 ? "Same as the text" : `${v.toFixed(1)}× the text`)} onChange={(v) => set({ markSize: v })} />
            )}
          </Group>
        </>
      }
      stage={<LayoutPicker props={props} set={set} footage />}
      stageMore={layoutMore({ props, set, footage: true })}
      moreSummary={layoutSummary(props, true)}
      timing={
        <>
          <MarkerTimes type="quote" props={props} set={set} />
          <Animation props={props} set={set} label={frameLabel(props)} />
          <label>The quote appears</label>
          <Segmented value={reveal} options={[["whole", "All at once"], ["lines", "Line by line"], ["words", "Word by word"]]} onChange={(v) => set({ reveal: v, pace: undefined, itemTimes: null })} />
          {reveal === "lines" && (
            <Slider label="Time between lines" value={props.pace ?? defaultPace("lines")} min={0.2} max={2} step={0.05} fmt={secs} onChange={(v) => set({ pace: v })} />
          )}
          {reveal === "words" && (
            <Slider label="Time between words" value={props.pace ?? defaultPace("words")} min={0.05} max={0.6} step={0.01} fmt={secs} onChange={(v) => set({ pace: v })} />
          )}
          <Slider label="Attribution after the quote" value={props.attributionDelay ?? 0.4} min={0} max={3} step={0.1} fmt={secs} onChange={(v) => set({ attributionDelay: v })} />
          {several && !inTurn && <Slider label="Time between quotes" value={between} min={0} max={5} step={0.1} fmt={secs} onChange={(v) => set({ between: v })} />}
        </>
      }
    />
  );
};
