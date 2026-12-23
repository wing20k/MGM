// "Add a graphic…" in the script window: what kind, its words if there are any yet, and on to the list.
import React, { useState } from "react";
import { GRAPHICS } from "../src/mgm/registry";
import { askFor, ROW_KINDS, type RowKind } from "./ownRow";
import { PopMenu } from "./PopMenu";

export const AddRow: React.FC<{ disabled: boolean; atPlayhead: boolean; onAdd: (kind: RowKind, text: string) => void }> = ({ disabled, atPlayhead, onAdd }) => {
  const [kind, setKind] = useState<RowKind>("framed");
  const [text, setText] = useState("");
  const ask = askFor(kind);
  return (
    <PopMenu label="Add a graphic…" title="One that isn't on the list" disabled={disabled}>
      {(close) => (
        <form className="add-row" onSubmit={(e) => (e.preventDefault(), e.stopPropagation(), close(), onAdd(kind, text), setText(""))}>
          <select aria-label="Kind of graphic" value={kind} onChange={(e) => setKind(e.target.value as RowKind)}>
            {ROW_KINDS.map(([group, types]) => (
              <optgroup key={group} label={group}>{types.map((t) => <option key={t} value={t}>{GRAPHICS[t].label}</option>)}</optgroup>
            ))}
            <option value="note">Just a note</option>
          </select>
          <textarea rows={3} aria-label={ask.label} placeholder={`${ask.label}${ask.hint === ask.label ? "" : `: ${ask.hint[0].toLowerCase()}${ask.hint.slice(1)}`}`} value={text} onChange={(e) => setText(e.target.value)} />
          <p className="hint">{atPlayhead ? "Goes where the playhead is in Resolve now." : "Goes at the end of the list."}{kind === "note" ? "" : " Empty is fine: fill it in once it's open."}</p>
          <button type="submit" className="primary" disabled={kind === "note" && !text.trim()}>Add it</button>
        </form>
      )}
    </PopMenu>
  );
};
