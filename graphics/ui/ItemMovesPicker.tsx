// The move a graphic's items come in and go by (plan-animation.md, A), for any graphic that has them.
import React from "react";
import { DEFAULT_ITEM_MOVES, type Edge, EDGES, ITEM_IN, ITEM_OUT, type ItemMoves, moveLabel, takesEdge, takesSide } from "../src/mgm/itemMoves";
import { type MoveId, type Side, SIDES } from "../src/mgm/rebuilt";

export const SIDE_NAMES: Record<Side, string> = {
  left: "the left",
  right: "the right",
  top: "the top",
  bottom: "the bottom",
  "top-left": "top left",
  "top-right": "top right",
  "bottom-left": "bottom left",
  "bottom-right": "bottom right",
};
const EDGE_NAMES: Record<Edge, string> = { centre: "the middle", bottom: "the bottom", top: "the top", left: "the left", right: "the right" };

/** The side or edge a move takes, if it takes one. */
const Place: React.FC<{ move: MoveId; label: string; value: ItemMoves["from"]; onChange: (v: Side | Edge) => void }> = ({ move, label, value, onChange }) => {
  if (takesSide(move)) {
    const v = value && value !== "centre" ? value : "bottom";
    return (
      <>
        <label>{label}</label>
        <select value={v} onChange={(e) => onChange(e.target.value as Side)}>
          {SIDES.map((s) => (
            <option key={s} value={s}>{SIDE_NAMES[s]}</option>
          ))}
        </select>
      </>
    );
  }
  if (takesEdge(move)) {
    const v = value && (EDGES as string[]).includes(value) ? value : "centre";
    return (
      <>
        <label>{label}</label>
        <select value={v} onChange={(e) => onChange(e.target.value as Edge)}>
          {EDGES.map((s) => (
            <option key={s} value={s}>{EDGE_NAMES[s]}</option>
          ))}
        </select>
      </>
    );
  }
  return null;
};

export const ItemMovesPicker: React.FC<{ value: ItemMoves | undefined; onChange: (v: ItemMoves) => void; goes?: boolean }> = ({ value, onChange, goes = true }) => {
  const m = { ...DEFAULT_ITEM_MOVES, ...value };
  const set = (patch: Partial<ItemMoves>) => onChange({ ...m, ...patch });
  return (
    <>
      <label>Coming in</label>
      <select value={m.in} onChange={(e) => set({ in: e.target.value as MoveId })}>
        {ITEM_IN.map((id) => (
          <option key={id} value={id}>{moveLabel(id)}</option>
        ))}
      </select>
      <Place move={m.in} label="from" value={m.from} onChange={(v) => set({ from: v })} />
      {goes && (
        <>
          <label>Going</label>
          <select value={m.out} onChange={(e) => set({ out: e.target.value as MoveId })}>
            {ITEM_OUT.map((id) => (
              <option key={id} value={id}>{moveLabel(id)}</option>
            ))}
          </select>
          <Place move={m.out} label={takesEdge(m.out) ? "into" : "to"} value={m.to} onChange={(v) => set({ to: v })} />
        </>
      )}
    </>
  );
};
