// A label's look: the same choices for a callout's label and a pin on a map.
import React from "react";
import { type Callout, LABEL_LOOKS, type LabelLook, labelColour, type LineEnd } from "../src/mgm/callouts";
import { ColourPicker } from "./ColourPicker";
import { Segmented } from "./controls";

type Fields = Pick<Callout, "look" | "rounded" | "colour" | "white" | "lineEnd" | "enter" | "bend">;

/** A callout's line to its spot: straight or bent, and how it ends. */
export const LineFields: React.FC<{ line: Pick<Callout, "lineEnd" | "bend">; onChange: (patch: Pick<Callout, "lineEnd" | "bend">) => void }> = ({ line, onChange }) => (
  <>
    <label>The line</label>
    <Segmented value={line.bend ? "bent" : "straight"} options={[["straight", "Straight"], ["bent", "Bent"]]} onChange={(v) => onChange({ bend: v === "bent" || undefined })} />
    <label>End of the line</label>
    <Segmented value={line.lineEnd ?? "dot"} options={[["dot", "Dot"], ["diamond", "Diamond"], ["arrow", "Arrow"], ["none", "Plain"]]} onChange={(v: LineEnd) => onChange({ lineEnd: v === "dot" ? undefined : v })} />
  </>
);

export const LabelFields: React.FC<{
  label: Fields;
  // What it is with no colour of its own.
  fallback: string;
  // Whether going back to that is worth offering, and what it's called.
  backTo?: string;
  showLineEnd: boolean;
  onChange: (patch: Partial<Fields>) => void;
}> = ({ label: c, fallback, backTo, showLineEnd, onChange }) => (
  <>
    {showLineEnd && <LineFields line={c} onChange={onChange} />}
    <label>Style</label>
    <select value={c.look ?? "solid"} onChange={(e) => onChange({ look: e.target.value === "solid" ? undefined : (e.target.value as LabelLook) })}>
      {LABEL_LOOKS.map(([k, name]) => (
        <option key={k} value={k}>{name}</option>
      ))}
    </select>
    {(c.look ?? "solid") !== "pill" && (c.look ?? "solid") !== "glass" && (c.look ?? "solid") !== "accent" && (
      <label className="check">
        <input type="checkbox" checked={!!c.rounded} onChange={(e) => onChange({ rounded: e.target.checked || undefined })} /> Rounded corners
      </label>
    )}
    {c.look !== "glass" && (
      <>
        <label>
          {c.look === "outline" ? "Edge colour" : c.look === "accent" ? "Bar colour" : "Box colour"}{" "}
          {backTo && (c.colour || c.white) && (
            <button className="link" onClick={() => onChange({ colour: undefined, white: undefined })}>
              Back to {backTo}
            </button>
          )}
        </label>
        <ColourPicker value={labelColour(c as Callout, fallback)} onChange={(col) => onChange({ colour: col, white: undefined })} />
      </>
    )}
    <label>Comes in</label>
    <Segmented
      value={c.enter ?? "rise"}
      options={[["rise", "Rises in"], ["line", "Opens from a line"], ["draw", "Draws on"]]}
      onChange={(v: "rise" | "line" | "draw") => onChange({ enter: v === "rise" ? undefined : v })}
    />
  </>
);
