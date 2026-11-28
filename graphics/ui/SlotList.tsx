// The lists of pictures in the forms (slides, carousel images, pictures, a side panel's
// images): one row design that folds to a line, and one way of adding more.
import React from "react";
import { FileButton, ItemCard } from "./controls";
import { IMAGE_ACCEPT } from "./api";
import { QualityBadge } from "./Quality";
import { AddMapButton, SlotThumb } from "./MapEditor";
import type { Size } from "../src/mgm/quality";

/** A picture in a list: its thumbnail, a line about it, and its fields when open. */
export const SlotRow: React.FC<{
  src: string;
  enlarge: number | null;
  size: Size | null;
  name: string; // its caption, or what it is
  facts?: (string | false | null | undefined)[]; // the rest of its line
  open: boolean;
  onToggle: () => void;
  first: boolean;
  last: boolean;
  onMove: (by: number) => void;
  onRemove: () => void;
  across?: boolean; // arrows move it left and right
  children: React.ReactNode;
}> = ({ src, enlarge, size, name, facts = [], open, onToggle, first, last, onMove, onRemove, across, children }) => (
  <ItemCard
    open={open}
    onToggle={onToggle}
    lead={
      <span className="slot-thumb">
        <SlotThumb src={src} />
        <QualityBadge enlarge={enlarge} size={size} />
      </span>
    }
    summary={
      <>
        <span className="slot-name">{name}</span>
        {facts.filter(Boolean).map((f, i) => <span key={i} className="muted"> · {f}</span>)}
      </>
    }
    actions={
      <>
        <button className="remove" title={across ? "Move left" : "Move up"} disabled={first} onClick={() => onMove(-1)}>↑</button>
        <button className="remove" title={across ? "Move right" : "Move down"} disabled={last} onClick={() => onMove(1)}>↓</button>
        <button className="remove" title="Remove" onClick={onRemove}>×</button>
      </>
    }
  >
    {children}
  </ItemCard>
);

/** Adding to a list: says what to do while it's empty, and otherwise is just its buttons. */
export const SlotAdd: React.FC<{
  empty: boolean;
  emptyText: string;
  onImages: (files: File[]) => void;
  onDeck: (f: File) => void;
  onMap: (src: string) => void;
}> = ({ empty, emptyText, onImages, onDeck, onMap }) => (
  <div className={empty ? "slot-add empty" : "slot-add"}>
    {empty && <p className="muted">{emptyText}</p>}
    <div className="slot-add-buttons">
      <label className="filebtn small">
        + Images…
        <input
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            onImages([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </label>
      <FileButton small label="+ From a deck…" accept=".pptx,.ppt,.key,.pdf" onFile={onDeck} />
      <AddMapButton label="+ Map…" onAdd={onMap} />
    </div>
  </div>
);
