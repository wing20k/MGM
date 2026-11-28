import React, { useState } from "react";
import { renumberItems } from "../../src/mgm/beats";
import { MAX_TABLES, type MoreTable, parseTable, type TableProps, tablesOf, tablesStacked } from "../../src/mgm/table";
import { MarkerTimes } from "../ResolveMarkers";
import { FileButton, ItemCard, LabelRow, Sections, Segmented, Slider } from "../controls";
import { without } from "../pictureLists";
import { type FormProps, secs, Animation, LayoutPicker, layoutMore, layoutSummary, frameLabel, MoreWait } from "./common";

const TableSizeHint: React.FC<{ text: string }> = ({ text }) => {
  const rows = parseTable(text);
  const cols = rows[0]?.length ?? 0;
  return (
    <>
      <p className="hint">
        One row per line, cells split by tabs (paste from Excel or Word) or |.
        {rows.length > 0 && ` ${rows.length} row${rows.length === 1 ? "" : "s"}, ${cols} column${cols === 1 ? "" : "s"}.`}
      </p>
      {(rows.length > 9 || cols > 5) && <p className="hint warn">Big tables are hard to read on screen: the text gets small. Think about splitting it into two.</p>}
    </>
  );
};

export const TableForm: React.FC<FormProps & { onPptxTables: (f: File, table: number) => void }> = ({ props, set, onPptxTables }) => {
  const reveal = props.reveal ?? "rows";
  const more: MoreTable[] = props.more ?? [];
  const tables = tablesOf(props as TableProps);
  const between = props.between ?? 0.8;
  const setMore = (i: number, patch: Partial<MoreTable>) => set({ more: more.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  // One table open at a time; the others fold to a line.
  const [openAt, setOpenAt] = useState(0);
  const tableImport = (i: number) => <FileButton small label="Import from .pptx…" accept=".pptx" onFile={(f) => onPptxTables(f, i)} />;
  return (
    <Sections
      content={
        <>
          <label>Title (optional)</label>
          <input value={props.title ?? ""} placeholder="No title" onChange={(e) => set({ title: e.target.value })} />
          {tables.length === 1 ? (
            <>
              <LabelRow label="Table">{tableImport(0)}</LabelRow>
              <textarea rows={7} value={props.dataText ?? ""} placeholder={"Heading | Heading\nCell | Cell"} onChange={(e) => set({ dataText: e.target.value })} />
              <TableSizeHint text={props.dataText ?? ""} />
            </>
          ) : (
            tables.map((t, i) => (
              <ItemCard
                key={i}
                title={`Table ${i + 1}`}
                summary={[t.heading, `${parseTable(t.dataText).length} rows`].filter(Boolean).join(" · ")}
                open={openAt === i}
                onToggle={() => setOpenAt(openAt === i ? -1 : i)}
                actions={
                  <button
                    className="remove"
                    title="Remove this table"
                    onClick={() => {
                      const itemTimes = renumberItems(props.itemTimes, "table", without(i));
                      return i === 0 ? set({ heading: more[0].heading, dataText: more[0].dataText, more: more.slice(1), itemTimes }) : set({ more: more.filter((_, k) => k !== i - 1), itemTimes });
                    }}
                  >
                    ×
                  </button>
                }
              >
                <label>Heading <span className="muted">(optional)</span></label>
                <input value={t.heading ?? ""} placeholder="No heading" onChange={(e) => (i === 0 ? set({ heading: e.target.value }) : setMore(i - 1, { heading: e.target.value }))} />
                <LabelRow label="Table">{tableImport(i)}</LabelRow>
                <textarea rows={6} value={t.dataText} onChange={(e) => (i === 0 ? set({ dataText: e.target.value }) : setMore(i - 1, { dataText: e.target.value }))} />
                <TableSizeHint text={t.dataText} />
                {i > 0 && <MoreWait index={i - 1} wait={more[i - 1].wait} at={more[i - 1].at} between={between} after="the table before is in" onChange={(w) => setMore(i - 1, { wait: w })} onClearAt={() => setMore(i - 1, { at: null })} />}
              </ItemCard>
            ))
          )}
          {tables.length < MAX_TABLES && <button onClick={() => (set({ more: [...more, { heading: "", dataText: "" }] }), setOpenAt(tables.length))}>Add a table</button>}
          {tables.length > 1 && (
            <p className="hint">
              {props.layout === "panel" ? "Stacked, on a side panel." : tablesStacked(tables) ? "Stacked, as one is wider than three columns." : "Side by side. A table wider than three columns stacks them instead."} The second comes in once the first is in.
            </p>
          )}
          {props.layout === "panel" && tables.some((t) => (parseTable(t.dataText)[0]?.length ?? 0) > 3) && (
            <p className="hint warn">A side panel has room for about three columns: the text gets small. Full screen may read better.</p>
          )}
          <label className="check">
            <input type="checkbox" checked={props.header ?? true} onChange={(e) => set({ header: e.target.checked })} /> First row is headings
          </label>
          <label className="check">
            <input type="checkbox" checked={props.boldFirst ?? true} onChange={(e) => set({ boldFirst: e.target.checked })} /> First column in bold
          </label>
          <label>Rows</label>
          <Segmented value={props.tableStyle ?? "lines"} options={[["lines", "Lines between"], ["bands", "Shaded bands"]]} onChange={(v) => set({ tableStyle: v })} />
        </>
      }
      timing={
        <>
          <MarkerTimes type="table" props={props} set={set} />
          <Animation props={props} set={set} label={frameLabel(props)} />
          <label>Comes in</label>
          <Segmented value={reveal} options={[["rows", "Row by row"], ["columns", "Column by column"], ["all", "All at once"]]} onChange={(v) => set({ reveal: v, itemTimes: null })} />
          {reveal === "columns" && (props.header ?? true) && (
            <label className="check">
              <input type="checkbox" checked={props.headerFirst ?? false} onChange={(e) => set({ headerFirst: e.target.checked, itemTimes: null })} /> Headings first, then each column
            </label>
          )}
          {reveal !== "all" && (
            <Slider label={reveal === "rows" ? "Time between rows" : "Time between columns"} value={props.stagger ?? 0.6} min={0.2} max={3} step={0.1} fmt={secs} onChange={(v) => set({ stagger: v })} />
          )}
          {tables.length > 1 && <Slider label="Time between tables" value={between} min={0} max={5} step={0.1} fmt={secs} onChange={(v) => set({ between: v })} />}
        </>
      }
      stage={<LayoutPicker props={props} set={set} noBox footage />}
      stageMore={layoutMore({ props, set, noBox: true, footage: true })}
      moreSummary={layoutSummary(props, true)}
    />
  );
};
