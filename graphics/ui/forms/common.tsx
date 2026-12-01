// Pieces several graphics' forms share: layout, animation, colours, waits.
import React, { useState } from "react";
import { darkInk } from "../../src/mgm/shared";
import { type ChartSpec } from "../../src/mgm/chart";
import { type Mark } from "../../src/mgm/kinetic";
import { type ChartColours, closeTo, itemColour, PALETTES } from "../../src/mgm/colours";
import { FromPlayhead } from "../Beats";
import { ColourPicker } from "../ColourPicker";
import { ANIMATIONS, Segmented, Slider } from "../controls";

export type Props = Record<string, any>;
export type FormProps = { props: Props; set: (p: Props) => void };

export const secs = (v: number) => `${v.toFixed(v < 1 ? 2 : 1).replace(/\.?0$/, "")}s`;

const LAYOUTS: [string, string][] = [["full", "Full screen"], ["panel", "Side panel"], ["box", "Pop-up box"]];

/** Text's edge round words and shapes over footage: none, an outline or a soft shadow, its strength and colour. */
export const EdgeControls: React.FC<FormProps & { label?: string; title: string }> = ({ props, set, label = "Text edge", title }) => (
  <>
    <label title={title}>{label}</label>
    <Segmented value={props.textEdge ?? "none"} options={[["none", "None"], ["outline", "Outline"], ["shadow", "Soft shadow"]]} onChange={(v) => set({ textEdge: v })} />
    {(props.textEdge ?? "none") !== "none" && (
      <>
        <Slider label="Edge strength" value={props.edgeAmount ?? 1} min={0.3} max={3} step={0.1} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ edgeAmount: v })} />
        <label>Edge colour</label>
        <Segmented value={props.edgeColour ? "one" : "black"} options={[["black", "Black"], ["one", "A colour"]]} onChange={(v) => set({ edgeColour: v === "one" ? "#FFFFFF" : null })} />
        {props.edgeColour && <ColourPicker value={props.edgeColour} onChange={(c) => set({ edgeColour: c })} />}
      </>
    )}
  </>
);

type LayoutOptions = FormProps & { noBox?: boolean; footage?: boolean };

/**
 * Layout, on the Stage card: full screen, a side panel or a pop-up box (or, with `noBox`, the first two). Full screen
 * goes on the brand background or, with `footage` (quote, stats and charts, 16 Nov 2026), straight over footage; a
 * side panel's side is here too. The sizes and the edge are in the card's drawer: `layoutMore`.
 */
export const LayoutPicker: React.FC<LayoutOptions> = ({ props, set, noBox, footage }) => {
  const layout = props.layout ?? "full";
  const over = footage && layout === "full" && props.backdrop === "footage";
  return (
    <>
      <label>Layout</label>
      <Segmented value={layout} options={noBox ? LAYOUTS.slice(0, 2) : LAYOUTS} onChange={(v) => set({ layout: v })} />
      {footage && layout === "full" && (
        <Segmented
          value={over ? "footage" : "brand"}
          options={[["brand", "On the brand background"], ["footage", "Over footage"]]}
          // An edge to start with, so it shows up on a shot.
          onChange={(v) => set(v === "footage" ? { backdrop: v, ...(props.textEdge ? {} : { textEdge: "shadow" }) } : { backdrop: null })}
        />
      )}
      {layout === "panel" && <Segmented value={props.side ?? "left"} options={[["left", "Left"], ["right", "Right"]]} onChange={(v) => set({ side: v })} />}
    </>
  );
};

/**
 * On the brand background or straight over footage, on the Stage card, for graphics with no layout to choose: the era
 * timeline, carousel, pictures and slides (27 Nov 2026). Its edge is in the drawer, by `layoutMore` with `footage`.
 */
export const BackdropPicker: React.FC<FormProps> = ({ props, set }) => (
  <>
    <label>Sits</label>
    <Segmented
      value={props.backdrop === "footage" ? "footage" : "brand"}
      options={[["brand", "On the brand background"], ["footage", "Over footage"]]}
      // An edge to start with, so it shows up on a shot.
      onChange={(v) => set(v === "footage" ? { backdrop: v, ...(props.textEdge ? {} : { textEdge: "shadow" }) } : { backdrop: null })}
    />
  </>
);

/** The layout's details, for the Stage card's drawer: a panel's width, a box's size, the edge over footage; null if none. */
export const layoutMore = ({ props, set, noBox, footage }: LayoutOptions): React.ReactNode => {
  const layout = props.layout ?? "full";
  const over = footage && layout === "full" && props.backdrop === "footage";
  if (over)
    return (
      <>
        <p className="hint">Straight over your video, with no background, exported with see-through edges (ProRes 4444). For black words on a bright shot, pick White above.</p>
        <EdgeControls props={props} set={set} label="Edge" title="Round the words and shapes, so they show up over bright or busy footage." />
      </>
    );
  if (layout === "panel")
    return (
      <>
        {noBox && <p className="hint">Over footage, exported with see-through edges (ProRes 4444), like the Side panel.</p>}
        <Slider label="Panel width" value={props.panelWidthPct ?? 36} min={20} max={100} step={1} fmt={(v) => (v === 100 ? "Full screen" : `${v}%`)} onChange={(v) => set({ panelWidthPct: v })} />
      </>
    );
  if (layout === "box")
    return (
      <>
        <Slider label="Box width" value={props.boxWidthPct ?? 70} min={30} max={100} step={1} fmt={(v) => `${v}%`} onChange={(v) => set({ boxWidthPct: v })} />
        <Slider label="Box height" value={props.boxHeightPct ?? 26} min={10} max={45} step={1} fmt={(v) => `${v}%`} onChange={(v) => set({ boxHeightPct: v })} />
      </>
    );
  return null;
};

/** What the drawer's button says for a layout: the panel's width or the box's size (or the default words). `fixed`: it can't be moved and sized. */
export const layoutSummary = (props: Props, footage?: boolean, fixed?: boolean): string | undefined => {
  const layout = props.layout ?? "full";
  if (layout === "panel") return `Width ${props.panelWidthPct ?? 36}%`;
  if (layout === "box") return `${props.boxWidthPct ?? 70}% × ${props.boxHeightPct ?? 26}%`;
  if (footage && props.backdrop === "footage") return fixed ? "Edge" : "Edge and place";
  return undefined;
};

/** How the frame comes in and goes out. */
export const Animation: React.FC<FormProps & { label?: string }> = ({ props, set, label = "Animation" }) => (
  <>
    <label>{label}</label>
    <Segmented value={props.animation ?? "inOut"} options={ANIMATIONS} onChange={(v) => set({ animation: v })} />
  </>
);

export const frameLabel = (props: Props) => {
  const layout = props.layout ?? "full";
  return layout === "full" ? "Animation" : layout === "panel" ? "Panel animation" : "Box animation";
};

/** How starred words are marked, and in what colour. `bg` warns when it's close to the background. */
export const MarkControls: React.FC<FormProps & { dflt: Mark; bg?: string; black?: boolean }> = ({ props, set, dflt, bg, black }) => {
  const mark: Mark = props.mark ?? dflt;
  return (
    <>
      <label>Starred words</label>
      <Segmented value={mark} options={[["bold", "Bold"], ["outline", "Hollow"], ["highlight", "Highlight"], ["underline", "Underline"]]} onChange={(v) => set({ mark: v })} />
      <label>{mark === "bold" || mark === "outline" ? "Word" : mark === "underline" ? "Underline" : "Highlight"} colour</label>
      <Segmented value={props.markColour ? "one" : "white"} options={[["white", black ? "Black" : "White"], ["one", "A colour"]]} onChange={(v) => set({ markColour: v === "one" ? PALETTES[0].colours[0] : null })} />
      {props.markColour && <ColourPicker value={props.markColour} onChange={(c) => set({ markColour: c })} />}
      {bg && closeTo(props.markColour ?? (black ? darkInk() : "#FFFFFF"), bg) && <p className="hint warn">This colour is close to the background, so it may not show. Check it in Resolve.</p>}
    </>
  );
};

export const VISUALS: [string, string][] = [["none", "No visual"], ["ring", "Ring"], ["tiles", "Tiles"], ["people", "People"], ["columns", "Rising columns"]];

export const STAT_MODES: [ChartColours, string][] = [["white", "White"], ["one", "One colour"], ["multi", "Multicolour"]];

/** A choice's "White", as "Black" when the graphic is on White: what it then draws in. */
export const forInk = <T extends string>(modes: [T, string][], black: boolean): [T, string][] =>
  black ? modes.map(([k, l]) => [k, l.replace("White", "Black").replace("white", "black")]) : modes;

export const STAT_ONE_MODES: [ChartColours, string][] = [["white", "White"], ["one", "A colour"]];

export const STAT_WARN = "A colour is close to the background, so every ring, tile or column gets a thin edge to show up. Check it in Resolve.";

export type ColourSettings = Pick<ChartSpec, "colours" | "chartColour" | "palette" | "itemColours" | "fillStyle">;

/**
 * Colours for a chart or the stats' visuals: white, one colour, or one per bar,
 * slice or stat from a palette (each can be changed). Warns when a colour is
 * close to the background.
 */
export const ColoursField: React.FC<{
  spec: ColourSettings;
  update: (patch: Partial<ColourSettings>) => void;
  labels: string[];
  bg: string;
  modes: [ChartColours, string][];
  fallback?: ChartColours;
  fill?: boolean; // offer solid or see-through
  warn: string;
}> = ({ spec, update, labels, bg, modes, fallback = "white", fill = false, warn }) => {
  // A mode that isn't offered (a line or a single stat can't be multicolour) shows as one colour.
  const asked = spec.colours ?? fallback;
  const mode = modes.some(([m]) => m === asked) ? asked : "one";
  const [picking, setPicking] = useState<number | null>(null);
  const colourOf = (i: number) => itemColour({ ...spec, colours: mode }, i);
  const shown = mode === "white" ? [] : mode === "one" ? [colourOf(0)] : labels.map((_, i) => colourOf(i));
  const close = shown.some((c) => closeTo(c, bg));
  const setItem = (i: number, c: string | null) => {
    const itemColours = labels.map((_, k) => spec.itemColours?.[k] ?? null);
    itemColours[i] = c;
    update({ itemColours });
  };
  return (
    <>
      <label>Colours</label>
      <Segmented value={mode} options={modes} onChange={(v) => update({ colours: v })} />
      {mode === "one" && <ColourPicker value={colourOf(0)} onChange={(c) => update({ chartColour: c })} />}
      {mode === "multi" && (
        <>
          <Segmented value={spec.palette ?? "bright"} options={PALETTES.map((p) => [p.id, p.name])} onChange={(v) => update({ palette: v })} />
          <div className="colour-items">
            {labels.map((l, i) => (
              <button key={i} className={`colour-item${picking === i ? " on" : ""}`} onClick={() => setPicking(picking === i ? null : i)}>
                <span className="swatch" style={{ background: colourOf(i) }} />
                {l || `Value ${i + 1}`}
              </button>
            ))}
          </div>
          {picking !== null && picking < labels.length ? (
            <>
              <ColourPicker value={colourOf(picking)} onChange={(c) => setItem(picking, c)} />
              {spec.itemColours?.[picking] && (
                <button className="link" onClick={() => setItem(picking, null)}>
                  Back to the palette colour
                </button>
              )}
            </>
          ) : (
            <p className="hint">Click a name to change its colour.</p>
          )}
        </>
      )}
      {fill && mode !== "white" && (
        <Segmented value={spec.fillStyle ?? "solid"} options={[["solid", "Solid"], ["outline", "See-through, bright edge"]]} onChange={(v) => update({ fillStyle: v })} />
      )}
      {close && <p className="hint warn">{warn}</p>}
    </>
  );
};

/** "Comes in after" for a second table, quote, timeline or statement: its own wait, or empty for Time between. */
// With a start of its own from a Resolve marker (`at`), it says so instead, with the way back to a wait.
export const MoreWait: React.FC<{ index: number; wait?: number | null; at?: number | null; between: number; after: string; onChange: (w: number | null) => void; onClearAt?: () => void }> = ({ index, wait, at, between, after, onChange, onClearAt }) =>
  typeof at === "number" ? (
    <p className="hint">
      Starts at {at.toFixed(2)}s, from a Resolve marker (drag it on the timeline to move it).{" "}
      {onClearAt && <button className="linkish" title={`Comes in a wait after ${after} again`} onClick={onClearAt}>Use a wait instead</button>}
    </p>
  ) : (
  <>
    <label>Comes in after <span className="muted">(s after {after})</span></label>
    <div className="with-playhead">
      <input type="number" step="0.1" min={0} value={wait ?? ""} placeholder={String(between)} onChange={(e) => onChange(e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0))} />
      <FromPlayhead preview="main" beat={`more${index}`} value={wait ?? between} onSet={onChange} />
    </div>
  </>
  );
