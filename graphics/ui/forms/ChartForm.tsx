import { isMapSrc, mapHold } from "../../src/mgm/mapSrc";
import { AddMapButton, EditMapButton, SlotThumb } from "../MapEditor";
import React, { useState } from "react";
import { chartLabels, type ChartProps, type ChartSpec, chartSpecs, chartsInTurn, chartTurns, parseChartData, parseChartSeries, pieAsPercent } from "../../src/mgm/chart";
import { parseRanges, rangeNoteFor } from "../../src/mgm/rangeChart";
import { ColourPicker } from "../ColourPicker";
import { MOVE_MIN, type MoveBox, moveBoxInView } from "../../src/mgm/templates";
import { colourById, hasOut } from "../../src/mgm/shared";
import { chartEnlargements } from "../../src/mgm/quality";
import { MarkerTimes } from "../ResolveMarkers";
import { QualityBadge, useImageSizes } from "../Quality";
import type { Size } from "../../src/mgm/quality";
import { FileButton, ItemCard, LabelRow, Sections, Segmented, Slider, SubHead, Tip } from "../controls";
import { ITEMS, moveItem, removeItem } from "../pictureLists";
import { ChartPictureLook } from "../PictureLook";
import { type FormProps, secs, Animation, LayoutPicker, layoutMore, layoutSummary, frameLabel, VISUALS, STAT_ONE_MODES, STAT_WARN, ColoursField, forInk } from "./common";

/**
 * A picture panel's thumbnail. While a slow zoom is on, a click marks the spot it zooms
 * about; with start and end boxes, it places the box chosen under it (`which`).
 */
const PictureThumb: React.FC<{ spec: ChartSpec; update: (patch: Partial<ChartSpec>) => void; enlarge: number | null; size: Size | null; which: "from" | "to" }> = ({ spec, update, enlarge, size, which }) => {
  const boxes = spec.slowZoom === "boxes" && spec.move ? spec.move : null;
  const picking = !!spec.slowZoom && spec.slowZoom !== "off";
  const mark = (e: React.MouseEvent) => {
    if (!picking) return;
    const r = e.currentTarget.getBoundingClientRect();
    const at = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
    if (boxes) update({ move: { ...boxes, [which]: { ...boxes[which], ...at } } });
    else update({ focus: at });
  };
  // A box as it'll be used (kept inside the cropped view), in fractions of the whole picture.
  const k = spec.crop ?? { t: 0, r: 0, b: 0, l: 0 };
  const placed = (b: MoveBox) => {
    const v = moveBoxInView(b, spec.crop ?? undefined);
    const vw = 1 - k.l - k.r;
    const vh = 1 - k.t - k.b;
    return { left: `${(k.l + v.left * vw) * 100}%`, top: `${(k.t + v.top * vh) * 100}%`, width: `${v.s * vw * 100}%`, height: `${v.s * vh * 100}%` };
  };
  return (
    <div className={`chart-thumb-wrap${picking ? " picking" : ""}`} onClick={mark}>
      <img className="chart-thumb" src={spec.image} alt="" draggable={false} />
      {picking && !boxes && spec.focus && <span className="focus-mark" style={{ left: `${spec.focus.x * 100}%`, top: `${spec.focus.y * 100}%` }} />}
      {boxes && (["from", "to"] as const).map((w) => <span key={w} className={`zoom-box ${w}${w === which ? " chosen" : ""}`} style={placed(boxes[w])}>{w === "from" ? "Start" : "End"}</span>)}
      <QualityBadge enlarge={enlarge} size={size} />
    </div>
  );
};

/** Start and end boxes that frame the cropped view's middle: all of it, then zoomed in. */
const defaultMove = (spec: ChartSpec) => {
  const k = spec.crop ?? { t: 0, r: 0, b: 0, l: 0 };
  const x = k.l + (1 - k.l - k.r) / 2;
  const y = k.t + (1 - k.t - k.b) / 2;
  return { from: { x, y, s: 1 }, to: { x, y, s: 0.6 } };
};

/**
 * Highlight one (21 Nov 2026): a label, lit from the start or at a time of its own (dragged on the timeline), in its own
 * colour or another.
 */
const HighlightFields: React.FC<{ spec: ChartSpec; labels: string[]; update: (patch: Partial<ChartSpec>) => void }> = ({ spec, labels, update }) => {
  const on = !!spec.highlight && labels.includes(spec.highlight);
  return (
    <>
      <label>Highlight <Tip text="One stays as it is and the rest fade back, to point at the one that matters." /></label>
      <select value={on ? spec.highlight! : ""} onChange={(e) => update({ highlight: e.target.value || null })}>
        <option value="">None</option>
        {labels.map((l, i) => (
          <option key={i} value={l}>{l || `Item ${i + 1}`}</option>
        ))}
      </select>
      {spec.highlight && !on && <p className="hint warn">“{spec.highlight}” isn't in the data any more, so nothing is highlighted.</p>}
      {on && (
        <>
          <Segmented value={spec.highlightAt ?? "start"} options={[["start", "From the start"], ["time", "At a time"]]} onChange={(v) => update({ highlightAt: v })} />
          {spec.highlightAt === "time" && <p className="hint">Lit just after everything is in. Drag its Highlight row on the timeline to change when.</p>}
          <label className="check">
            <input type="checkbox" checked={!!spec.highlightColour} onChange={(e) => update({ highlightColour: e.target.checked ? "#F5B335" : null })} /> In another colour
          </label>
          {spec.highlightColour && <ColourPicker value={spec.highlightColour} onChange={(c) => update({ highlightColour: c })} />}
        </>
      )}
    </>
  );
};

/** A line across (21 Nov 2026): a target at a value you type, or the average of the data. */
const AcrossFields: React.FC<{ spec: ChartSpec; update: (patch: Partial<ChartSpec>) => void }> = ({ spec, update }) => {
  const kind = spec.across?.kind ?? "none";
  return (
    <>
      <label>A line across</label>
      <Segmented
        value={kind}
        options={[["none", "None"], ["target", "Target"], ["average", "Average"]]}
        onChange={(v) => update({ across: v === "none" ? null : { ...spec.across, kind: v } })}
      />
      {spec.across && (
        <div className="row">
          {spec.across.kind === "target" && (
            <div>
              <label>At</label>
              <input type="number" step="any" value={spec.across.value ?? ""} placeholder="25" onChange={(e) => update({ across: { ...spec.across!, value: e.target.value === "" ? null : Number(e.target.value) } })} />
            </div>
          )}
          <div>
            <label>Words</label>
            <input value={spec.across.label ?? ""} placeholder={spec.across.kind === "average" ? "Average" : "Target"} onChange={(e) => update({ across: { ...spec.across!, label: e.target.value } })} />
          </div>
        </div>
      )}
      {spec.across && <p className="hint">Drawn in once {spec.chartType === "range" ? "the rows are" : "everything is"} in, with its words and value at the end{spec.across.kind === "average" ? `; the average of ${spec.chartType === "range" ? "the rows' middles" : "the numbers (the first series')"}` : ""}.</p>}
    </>
  );
};

/** A range chart's data and settings (rangeChart.tsx). */
const RangeFields: React.FC<{ spec: ChartSpec; update: (patch: Partial<ChartSpec>) => void }> = ({ spec, update }) => {
  const rows = parseRanges(spec.dataText);
  const counts = [...new Set(rows.map((r) => r.values.length))].sort();
  const minutes = spec.valueFormat === "minutes";
  return (
    <>
      <label>Data <Tip text="One row per line: a label, a note if you like (anything that isn't a number), then 1 to 5 numbers. 1: a mark. 2: a bar from low to high. 3: a line with a mark at the middle. 4: a line with a bar over the middle two. 5 (say the 10th, 25th, 50th, 75th and 90th percentiles): the line, a bar over the middle half and a mark at the median." /></label>
      <textarea rows={5} value={spec.dataText ?? ""} placeholder={"Short courses, 414 videos, 2, 4, 6.2, 10, 15\nPGT programmes, 1,736 videos, 4, 7, 10.9, 16, 24"} onChange={(e) => update({ dataText: e.target.value })} />
      <p className="hint">
        {rows.length
          ? `${rows.length} row${rows.length === 1 ? "" : "s"}, with ${counts.join(" or ")} number${counts.length === 1 && counts[0] === 1 ? "" : "s"} each. Pasting from Excel works too; times can be typed as 10:51.`
          : "No rows yet. One per line: a label, an optional note, then 1 to 5 numbers, low to high (Short courses, 414 videos, 2, 4, 6.2, 10, 15)."}
      </p>
      <label>Show values as</label>
      <Segmented value={minutes ? "minutes" : spec.valueFormat === "short" ? "short" : "number"} options={[["number", "Numbers"], ["short", "Short (1.2k)"], ["minutes", "Minutes (m:ss)"]]} onChange={(v) => update({ valueFormat: v })} />
      {minutes ? (
        <p className="hint">The numbers are minutes: 10.85 shows as 10:51. The scale is in minutes.</p>
      ) : (
        <div className="row three">
          <div>
            <label>Before</label>
            <input value={spec.prefix ?? ""} placeholder="£" onChange={(e) => update({ prefix: e.target.value })} />
          </div>
          <div>
            <label>After</label>
            <input value={spec.suffix ?? ""} placeholder="%" onChange={(e) => update({ suffix: e.target.value })} />
          </div>
          <div>
            <label>Decimals</label>
            <select value={spec.decimals ?? 0} onChange={(e) => update({ decimals: Number(e.target.value) })}>
              {[0, 1, 2].map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
        </div>
      )}
      <label>Scale up to <span className="muted">(empty: just above the highest)</span></label>
      <input type="number" step="any" value={spec.axisMax ?? ""} placeholder="Automatic" onChange={(e) => update({ axisMax: e.target.value === "" ? null : Number(e.target.value) })} />
      {typeof spec.axisMax === "number" && rows.some((r) => r.values.some((v) => v > spec.axisMax!)) && (
        <p className="hint">Some numbers go past {spec.axisMax}: they stop at the edge, and the scale's last number gets a +.</p>
      )}
      <label className="check">
        <input type="checkbox" checked={typeof spec.note === "string"} onChange={(e) => update({ note: e.target.checked ? rangeNoteFor(rows) : null })} /> A line saying how to read it
      </label>
      {typeof spec.note === "string" && <textarea rows={2} value={spec.note} onChange={(e) => update({ note: e.target.value })} />}
    </>
  );
};

/** One chart's own settings: its kind, data or picture, and number format. */
const ChartCard: React.FC<{
  spec: ChartSpec;
  index: number;
  count: number;
  inTurn: boolean; // each takes the whole space, so they have no widths
  update: (patch: Partial<ChartSpec>) => void;
  remove: () => void;
  onMove: (by: number) => void;
  onPptxCharts: (f: File) => void;
  onPicture: (f: File) => void;
  onCrop: () => void;
  enlarge: number | null;
  size: Size | null;
  bg: string;
  colour: string; // the background's id
  open: boolean;
  onToggle: () => void;
}> = ({ spec, index, count, inTurn, update, remove, onMove, onPptxCharts, onPicture, onCrop, enlarge, size, bg, colour, open, onToggle }) => {
  const [whichBox, setWhichBox] = useState<"from" | "to">("from");
  const type = spec.chartType ?? "bar";
  const data = parseChartData(spec.dataText ?? "");
  // Several series (16 Nov 2026): a first line naming them. A pie takes the first.
  const series = parseChartSeries(spec.dataText);
  const many = !!series && (type === "bar" || type === "line");
  const body = (
    <>
      <Segmented value={type} options={[["bar", "Bar"], ["line", "Line"], ["pie", "Pie"], ["range", "Range"], ["picture", "Picture"], ["stat", "Stat"]]} onChange={(v) => update({ chartType: v })} />
      {count > 1 && (
        <>
          <label>Chart title (optional)</label>
          <input value={spec.title ?? ""} placeholder="No title" onChange={(e) => update({ title: e.target.value })} />
          {!inTurn && (
            <>
              <label>Width</label>
              <Segmented value={spec.panelWidth ?? "normal"} options={[["narrow", "Narrow"], ["normal", "Normal"], ["wide", "Wide"]]} onChange={(v) => update({ panelWidth: v })} />
            </>
          )}
        </>
      )}
      {type === "stat" ? (
        <>
          <div className="row stat-number">
            <div>
              <label>Before</label>
              <input value={spec.prefix ?? ""} placeholder="£" onChange={(e) => update({ prefix: e.target.value })} />
            </div>
            <div>
              <label>Number</label>
              <input type="number" step="any" value={spec.value ?? ""} placeholder="0" onChange={(e) => update({ value: e.target.value === "" ? undefined : Number(e.target.value) || 0 })} />
            </div>
            <div>
              <label>After</label>
              <input value={spec.suffix ?? ""} placeholder="%" onChange={(e) => update({ suffix: e.target.value })} />
            </div>
            <div>
              <label>Decimals</label>
              <select value={spec.decimals ?? 0} onChange={(e) => update({ decimals: Number(e.target.value) })}>
                {[0, 1, 2].map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>
          <label>Label</label>
          <input value={spec.label ?? ""} onChange={(e) => update({ label: e.target.value })} />
          <label>Visual</label>
          <select value={spec.visual ?? "ring"} onChange={(e) => update({ visual: e.target.value as ChartSpec["visual"] })}>
            {VISUALS.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
          {((spec.visual ?? "ring") === "ring" || spec.visual === "tiles" || spec.visual === "people") && (
            <>
              <label>
                {spec.visual === "people" ? (
                  <>Out of <span className="muted">(people drawn, up to 100: 3 out of 10 colours in 3)</span></>
                ) : (
                  <>Full {spec.visual === "tiles" ? "grid" : "ring"} means <span className="muted">(the number fills this much of it)</span></>
                )}
              </label>
              <input type="number" step="any" min={0} value={spec.outOf ?? 100} onChange={(e) => update({ outOf: Number(e.target.value) || 100 })} />
            </>
          )}
          {(spec.visual ?? "ring") !== "none" && (
            <ColoursField spec={spec} update={update} labels={[spec.label ?? ""]} bg={bg} modes={forInk(STAT_ONE_MODES, bg === "#ffffff")} warn={STAT_WARN} />
          )}
        </>
      ) : type === "range" ? (
        <>
          <RangeFields spec={spec} update={update} />
          <ColoursField
            spec={spec}
            update={update}
            labels={chartLabels(spec)}
            bg={bg}
            modes={forInk([["white", "White"], ["one", "One colour"], ["multi", "A colour each"]], bg === "#ffffff")}
            fallback="multi"
            warn="A colour is close to the background, so it gets a thin white edge to show up. Check it in Resolve."
          />
          <HighlightFields spec={spec} labels={chartLabels(spec)} update={update} />
          <AcrossFields spec={spec} update={update} />
        </>
      ) : type === "picture" ? (
        <>
          <label>Picture <Tip text="An image, a PDF or deck (pick the page), or a map." /></label>
          {spec.image && !isMapSrc(spec.image) && <PictureThumb spec={spec} update={update} enlarge={enlarge} size={size} which={whichBox} />}
          {isMapSrc(spec.image) && <div className="chart-thumb-wrap"><SlotThumb src={spec.image} className="chart-thumb" /></div>}
          <div className="row picture-btns">
            <FileButton label={spec.image && !isMapSrc(spec.image) ? "Change picture…" : "Choose picture…"} accept="image/*,.heic,.heif,.pdf,.pptx,.key" onFile={onPicture} />
            {isMapSrc(spec.image) ? (
              <>
                <EditMapButton src={spec.image} className="on" onChange={(image) => update({ image })} />
                <button onClick={() => update({ image: null as unknown as undefined })}>Remove map</button>
              </>
            ) : (
              <AddMapButton label="Use a map…" onAdd={(image) => update({ image, crop: null, focus: null })} />
            )}
            {spec.image && !isMapSrc(spec.image) && <button className={spec.crop ? "on" : ""} onClick={onCrop}>{spec.crop ? "Cropped" : "Crop"}</button>}
          </div>
          <Slider label="Size" value={spec.imageScale ?? 1} min={0.25} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => update({ imageScale: v })} />
          {count > 1 && !inTurn && spec.panelWidth !== "wide" && (spec.imageScale ?? 1) === 1 && <p className="hint">100% is the most that fits its panel. For bigger, set its Width to Wide.</p>}
          {!isMapSrc(spec.image) && (
            <>
          <label>Slow zoom</label>
          <Segmented
            value={spec.slowZoom ?? "off"}
            options={[["off", "Off"], ["in", "In"], ["out", "Out"], ["boxes", "Boxes"]]}
            onChange={(v) => update({ slowZoom: v, ...(v === "boxes" && !spec.move ? { move: defaultMove(spec) } : {}) })}
          />
            </>
          )}
          {!isMapSrc(spec.image) && spec.slowZoom === "boxes" && spec.move && (
            <>
              <p className="hint">It pans and zooms from the start box to the end box, from when the picture comes in to the end. Choose a box, then click the picture above to place it.</p>
              <Segmented value={whichBox} options={[["from", "Start box"], ["to", "End box"]]} onChange={(v) => setWhichBox(v as "from" | "to")} />
              <Slider
                label={whichBox === "from" ? "Start box size" : "End box size"}
                value={spec.move[whichBox].s}
                min={MOVE_MIN}
                max={1}
                step={0.01}
                fmt={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => update({ move: { ...spec.move!, [whichBox]: { ...spec.move![whichBox], s: v } } })}
              />
            </>
          )}
          {!isMapSrc(spec.image) && spec.slowZoom !== "boxes" && (spec.slowZoom ?? "off") !== "off" && (
            <p className="hint">
              {spec.slowZoom === "in" ? "Towards" : "Away from"} {spec.focus ? "the marked spot" : "the centre"}. Click the picture above to mark a spot.{" "}
              {spec.focus && <button onClick={() => update({ focus: null })}>Centre</button>}
            </p>
          )}
          <ChartPictureLook src={spec.image} look={spec.imageLook} colour={colour} update={update} />
          <label className="check" title="Turn it off for a picture with a see-through background.">
            <input type="checkbox" checked={!spec.noShadow} onChange={(e) => update({ noShadow: !e.target.checked })} /> Shadow behind the picture
          </label>
          <label>Wipe</label>
          <Segmented value={spec.reveal ?? "up"} options={[["up", "Up"], ["right", "Right"], ["down", "Down"], ["left", "Left"], ["fade", "Fade"]]} onChange={(v) => update({ reveal: v })} />
        </>
      ) : (
        <>
          <LabelRow label="Data"><FileButton small label="Import from .pptx…" accept=".pptx" onFile={onPptxCharts} /></LabelRow>
          <textarea rows={5} value={spec.dataText ?? ""} placeholder={"Label, 38\nAnother label, 27"} onChange={(e) => update({ dataText: e.target.value })} />
          <p className="hint">
            {series
              ? type === "pie"
                ? `${series.names.length} series: a pie shows one, so it shows the first (${series.names[0]}).`
                : `${series.names.length} series (${series.names.join(", ")}), ${series.rows.length} label${series.rows.length === 1 ? "" : "s"}. A missing number is left out.`
              : data.length
                ? `${data.length} value${data.length === 1 ? "" : "s"}. One per line: a label, then the number. Pasting from Excel works too. For several series, start with a line naming them: Year, Home, Overseas.`
                : "No values yet. One per line: a label, then the number (Label, 38). For several series, start with a line naming them: Year, Home, Overseas."}
          </p>
          <div className="row three">
            <div>
              <label>Before</label>
              <input value={spec.prefix ?? ""} placeholder="£" onChange={(e) => update({ prefix: e.target.value })} />
            </div>
            <div>
              <label>After</label>
              <input value={spec.suffix ?? ""} placeholder="%" onChange={(e) => update({ suffix: e.target.value })} />
            </div>
            <div>
              <label>Shown as</label>
              <select
                value={spec.valueFormat === "short" ? "short" : String(spec.decimals ?? 0)}
                title="How the numbers are written: in full with 0, 1 or 2 decimals, or short (12.4k, 1.2m, 3.1bn)"
                onChange={(e) => (e.target.value === "short" ? update({ valueFormat: "short" }) : update({ valueFormat: undefined, decimals: Number(e.target.value) }))}
              >
                <option value="0">1,240</option>
                <option value="1">1,240.5</option>
                <option value="2">1,240.50</option>
                <option value="short">1.2k</option>
              </select>
            </div>
          </div>
          {type === "bar" && (
            <Segmented value={spec.horizontal ? "h" : "v"} options={[["v", "Upright bars"], ["h", "Sideways bars"]]} onChange={(v) => update({ horizontal: v === "h" })} />
          )}
          {type === "bar" && series && series.names.length > 1 && (
            <>
              <label>The columns ({series.names.join(", ")})</label>
              <Segmented value={spec.setsInTurn ? "turn" : "side"} options={[["side", "Side by side"], ["turn", "One after another"]]} onChange={(v) => update({ setsInTurn: v === "turn" || undefined })} />
              {spec.setsInTurn && (
                <p className="hint">The bars grow to {series.names[0]}'s numbers, then move to each next column's, with its name shown large. Each holds 1.5 s; drag a column's time on the timeline (its row is Columns).</p>
              )}
            </>
          )}
          {type === "pie" && (
            <>
              <Segmented value={spec.doughnut ? "d" : "p"} options={[["p", "Pie"], ["d", "Doughnut"]]} onChange={(v) => update({ doughnut: v === "d" })} />
              <label>Names</label>
              <Segmented value={spec.pieLabels ?? "legend"} options={[["legend", "In a key"], ["beside", "Beside the slices"]]} onChange={(v) => update({ pieLabels: v })} />
              {pieAsPercent(spec) ? (
                <p className="hint">
                  These are percentages (After is %): each slice is that much of the circle, shown as you typed it
                  {data.reduce((a, d) => a + Math.max(0, d.value), 0) < 99.9999 ? ", and the rest of the circle is a faint slice." : "."}
                </p>
              ) : (
                <>
                  {(spec.suffix ?? "").trim() === "%" && (
                    <p className="hint warn">These add up to more than 100%, so they can't be parts of one whole: each slice is its share of their total. Check the numbers.</p>
                  )}
                  <label>Values shown as</label>
                  <Segmented value={spec.pieValues ?? "percent"} options={[["percent", "% of the total"], ["number", "The numbers"]]} onChange={(v) => update({ pieValues: v })} />
                </>
              )}
            </>
          )}
          <ColoursField
            spec={many ? { ...spec, colours: "multi" } : spec}
            update={update}
            // Several series: a colour each, by its name.
            labels={many ? series!.names : data.map((d) => d.label)}
            bg={bg}
            // A line is one series, so it has one colour; several series are told apart by colour.
            modes={forInk(many ? [["multi", "A colour each"]] : type === "line" ? [["white", "White"], ["one", "A colour"]] : [["white", type === "pie" ? "Shades of white" : "White"], ["one", "One colour"], ["multi", "Multicolour"]], bg === "#ffffff")}
            fallback={type === "pie" || many ? "multi" : "white"}
            fill
            warn="A colour is close to the background, so every bar or slice gets a thin white edge to show up. Check it in Resolve."
          />
          <HighlightFields spec={spec} labels={chartLabels(spec)} update={update} />
          {type !== "pie" && <AcrossFields spec={spec} update={update} />}
        </>
      )}
    </>
  );
  // One chart needs no card around it.
  if (count === 1) return body;
  const kind = { bar: "Bar", line: "Line", pie: "Pie", range: "Range", picture: "Picture", stat: "Stat" }[type];
  const about =
    type === "stat"
      ? [spec.value, spec.label].filter((x) => x !== undefined && x !== "").join(" ")
      : type === "picture"
        ? spec.image ? "" : "None yet"
        : type === "range"
          ? `${parseRanges(spec.dataText).length} rows`
          : `${data.length} value${data.length === 1 ? "" : "s"}`;
  return (
    <ItemCard
      title={`Chart ${index + 1}`}
      summary={[spec.title, kind, about].filter(Boolean).join(" · ")}
      open={open}
      onToggle={onToggle}
      actions={
        <>
          <button className="remove" title="Move left (earlier)" disabled={index === 0} onClick={() => onMove(-1)}>↑</button>
          <button className="remove" title="Move right (later)" disabled={index === count - 1} onClick={() => onMove(1)}>↓</button>
          <button className="remove" title="Remove this chart" onClick={remove}>×</button>
        </>
      }
    >
      {body}
    </ItemCard>
  );
};

export const ChartForm: React.FC<FormProps & { onPptxCharts: (f: File, chart: number) => void; onPicture: (f: File, chart: number) => void; onCrop: (chart: number) => void }> = ({
  props,
  set,
  onPptxCharts,
  onPicture,
  onCrop,
}) => {
  const specs = chartSpecs(props as ChartProps);
  // How much the export enlarges each picture, for the Low res badge.
  const read = useImageSizes(specs.flatMap((c) => (c.image ? [c.image] : [])));
  let nextRead = 0;
  const sizes = specs.map((c) => (c.image ? read[nextRead++] : null));
  const enlarge = chartEnlargements(props as ChartProps, sizes);
  // A map in a panel gets the time to play out. The graphic only ever gets longer.
  const update = (i: number, patch: Partial<ChartSpec>) =>
    set({
      charts: specs.map((c, k) => (k === i ? { ...c, ...patch } : c)),
      ...(isMapSrc(patch.image) ? { durationInSeconds: Math.max(props.durationInSeconds, mapHold(patch.image) + 2) } : {}),
    });
  const kinds = new Set(specs.map((c) => c.chartType ?? "bar"));
  const drawn = kinds.has("bar") || kinds.has("line") || kinds.has("pie") || kinds.has("range");
  const bg = colourById(props.colour).hex;
  // In turn: a chart whose turn is over before it has finished coming in.
  const inTurn = chartsInTurn(props as ChartProps);
  const full = (props.layout ?? "full") !== "panel";
  const stacked = props.arrange === "stacked" && full;
  const turns = inTurn ? chartTurns(props as ChartProps, props.durationInSeconds) : [];
  const needs = (c: ChartSpec) => {
    const kind = c.chartType ?? "bar";
    if (kind === "stat") return (props.count ?? "up") === "pop" ? 1 : (props.countSeconds ?? 2) + 0.5;
    if (kind === "picture") return (props.revealDelay ?? 0.3) + (props.revealSeconds ?? 1.5) + 0.5;
    return (props.growSeconds ?? 2) + 1;
  };
  const turnEnds = [...turns.slice(1), props.durationInSeconds - (hasOut(props.animation) ? 0.5 : 0)];
  const short = specs.flatMap((c, i) => (i < turns.length && turnEnds[i] - turns[i] < needs(c) ? [i] : []));
  // One chart open at a time; the others fold to a line.
  const [openAt, setOpenAt] = useState(0);
  return (
    <Sections
      content={
        <>
          <label>Title (optional)</label>
          <input value={props.title ?? ""} placeholder="No title" onChange={(e) => set({ title: e.target.value })} />
          {specs.length === 1 && <label>Chart</label>}
          {specs.map((spec, i) => (
            <ChartCard
              key={i}
              spec={spec}
              index={i}
              count={specs.length}
              inTurn={inTurn || stacked}
              update={(patch) => update(i, patch)}
              // Its own times go with it. Marker times are the first chart's, so they go if the first changes (ITEMS.charts).
              remove={() => set(removeItem({ ...props, charts: specs }, ITEMS.charts, i))}
              onMove={(by) => {
                set(moveItem({ ...props, charts: specs }, ITEMS.charts, i, by));
                if (openAt === i) setOpenAt(i + by);
              }}
              onPptxCharts={(f) => onPptxCharts(f, i)}
              onPicture={(f) => onPicture(f, i)}
              onCrop={() => onCrop(i)}
              enlarge={enlarge[i]}
              size={sizes[i]}
              bg={bg}
              colour={props.colour}
              open={openAt === i}
              onToggle={() => setOpenAt(openAt === i ? -1 : i)}
            />
          ))}
          {specs.length < 3 && (
            <button onClick={() => (set({ charts: [...specs, { chartType: "bar", dataText: "", suffix: specs[specs.length - 1]?.suffix ?? "", label: "", visual: "ring" }] }), setOpenAt(specs.length))}>
              Add a chart, stat or picture
            </button>
          )}
          {specs.length > 1 && (
            <>
              <label>Show them</label>
              <Segmented
                value={inTurn ? "inTurn" : stacked ? "stacked" : "together"}
                options={full ? [["together", "Side by side"], ["stacked", "Stacked"], ["inTurn", "One after another"]] : [["together", "One above another"], ["inTurn", "One after another"]]}
                onChange={(v) => set({ arrange: v })}
              />
              <p className="hint">
                {inTurn
                  ? "Each takes the whole space in turn, and goes as the next comes in. They share the time evenly: to change that, drag where one changes to the next on the timeline's Charts row, or use Resolve markers."
                  : !full
                    ? "On a side panel they share its height."
                    : stacked
                      ? "One above another, sharing the height: each is wide and short, which suits sideways bars and lines; pies and stats come out small."
                      : "They share the width."}
              </p>
              {short.map((i) => (
                <p key={i} className="hint warn">
                  Chart {i + 1} goes {(turnEnds[i] - turns[i]).toFixed(1)}s after it comes in, before it's finished. Make the graphic longer, or give it more of the time on the timeline.
                </p>
              ))}
            </>
          )}
          {drawn && (
            <label className="check">
              <input type="checkbox" checked={props.showValues ?? true} onChange={(e) => set({ showValues: e.target.checked })} /> Show the values
            </label>
          )}
        </>
      }
      stage={<LayoutPicker props={props} set={set} noBox footage />}
      stageMore={layoutMore({ props, set, noBox: true, footage: true })}
      moreSummary={layoutSummary(props, true)}
      timing={
        <>
          <MarkerTimes type="chart" props={props} set={set} />
          <Animation props={props} set={set} label={frameLabel(props)} />
          {specs.length > 1 && !inTurn && <Slider label="Time between charts" value={props.stagger ?? 0.6} min={0} max={3} step={0.1} fmt={secs} onChange={(v) => set({ stagger: v })} />}
          {drawn && (
            <>
              {kinds.size > 1 && <SubHead>Charts</SubHead>}
              {kinds.has("bar") ? (
                <Segmented value={props.grow ?? "together"} options={[["together", "Bars grow together"], ["oneByOne", "One by one"]]} onChange={(v) => set({ grow: v, itemTimes: null })} />
              ) : (
                kinds.has("range") && (
                  <Segmented value={props.grow ?? "oneByOne"} options={[["oneByOne", "Rows one after another"], ["together", "All together"]]} onChange={(v) => set({ grow: v, itemTimes: null })} />
                )
              )}
              <Slider label={kinds.has("bar") ? "Bars grow (lines and pies draw) in" : kinds.has("range") && !kinds.has("line") && !kinds.has("pie") ? "Rows come in over" : "Draws in"} value={props.growSeconds ?? 2} min={0.5} max={6} step={0.1} fmt={secs} onChange={(v) => set({ growSeconds: v })} />
        </>
      )}
      {kinds.has("stat") && (
        <>
          {kinds.size > 1 && <SubHead>Stats</SubHead>}
          <label>The numbers</label>
          <Segmented value={props.count ?? "up"} options={[["up", "Count up"], ["roll", "Rolling digits"], ["pop", "Pop in"]]} onChange={(v) => set({ count: v })} />
          {(props.count ?? "up") !== "pop" && (
            <Slider label="Count time" value={props.countSeconds ?? 2} min={0.5} max={6} step={0.1} fmt={secs} onChange={(v) => set({ countSeconds: v })} />
          )}
        </>
      )}
      {kinds.has("picture") && (
        <>
          {kinds.size > 1 && <SubHead>Pictures</SubHead>}
          <Slider label="Wipe starts after" value={props.revealDelay ?? 0.3} min={0} max={5} step={0.1} fmt={secs} onChange={(v) => set({ revealDelay: v })} />
          <Slider label="Wipe time" value={props.revealSeconds ?? 1.5} min={0.3} max={5} step={0.1} fmt={secs} onChange={(v) => set({ revealSeconds: v })} />
        </>
      )}
        </>
      }
    />
  );
};
