// Table: full screen or on a side panel, an optional title over a table whose rows (or columns)
// come in one after another. Data is typed or pasted as rows, cells separated
// by tabs (as Excel and Word paste them) or by |. The first row can be
// headings, shown on a white band in the brand colour. A second table can follow
// the first (side by side, or stacked when either is wider than three columns),
// coming in once the first is in.
import React from "react";
import { useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, itemBeat, itemLeft, leaving, listTimes, short, useBeats } from "./beats";
import { type Area, areaTitle, type Layout, LayoutFrame, overFootage, panelOrFull, rise } from "./layouts";
import { type Animation, colourById, type CommonProps, FONT_SANS, inkA, inkOf, ramp, textLines, TitleLines } from "./shared";

export type TableReveal = "rows" | "columns" | "all";
export type TableStyle = "lines" | "bands";

// A table after the first: `wait` is seconds after the one before is in (empty uses `between`).
export type MoreTable = { heading?: string; dataText: string; wait?: number | null; at?: number | null }; // its own start, in seconds from the start of the graphic, from a Resolve marker (else the wait)

export type TableProps = CommonProps & {
  title?: string;
  dataText: string;
  heading?: string; // over the first table, when there are two
  more?: MoreTable[];
  between?: number; // seconds after one table is in before the next starts
  header?: boolean; // first row is headings (default true)
  boldFirst?: boolean; // first column bold (default true)
  reveal?: TableReveal;
  headerFirst?: boolean; // column by column: the headings all come in first (default false)
  stagger?: number; // seconds between rows or columns
  // The first table's rows or columns (the headings first, if they come first; the
  // whole table, all at once): own start times by position, from Resolve markers.
  revealTimes?: (number | null)[] | null;
  tableStyle?: TableStyle;
  animation?: Animation;
  // Full screen (422 HQ), or on a side panel over footage (4444); older tables are full screen.
  layout?: Layout;
  side?: "left" | "right";
  panelWidthPct?: number;
};

/** Rows of cells from typed or pasted text: tabs if a line has any, else |. Empty lines are skipped. */
export const parseTable = (text: string): string[][] => {
  const rows = (text ?? "")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => (l.includes("\t") ? l.split("\t") : l.split("|")).map((c) => c.trim()));
  const cols = Math.max(0, ...rows.map((r) => r.length));
  return rows.map((r) => [...r, ...Array(cols - r.length).fill("")]);
};

/**
 * Column widths as shares of the table: wider for longer text, at least room
 * for the heading and the longest word, and never under half an even share.
 */
const columnShares = (rows: string[][], header: boolean) => {
  const cols = rows[0]?.length ?? 0;
  const weight = Array.from({ length: cols }, (_, c) => {
    const lens = rows.map((r) => r[c].length);
    const avg = lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length);
    const longestWord = Math.max(0, ...rows.flatMap((r) => r[c].split(/\s+/).map((w) => w.length)));
    const heading = header ? (rows[0]?.[c].length ?? 0) : 0;
    return Math.max(8, longestWord + 2, heading, Math.min(60, avg * 0.7 + Math.max(...lens) * 0.3));
  });
  const floor = 0.5 / Math.max(1, cols);
  const share = (ws: number[]) => {
    const sum = ws.reduce((a, b) => a + b, 0) || 1;
    return ws.map((w) => w / sum);
  };
  let shares = share(weight);
  for (let k = 0; k < 3; k++) shares = share(shares.map((x) => Math.max(x, floor)));
  return shares;
};

export const MAX_TABLES = 2;

/** The graphic's tables: the first from the top-level fields, then any more. */
export const tablesOf = (p: Pick<TableProps, "dataText" | "heading" | "more">): MoreTable[] =>
  [{ heading: p.heading, dataText: p.dataText ?? "" }, ...(p.more ?? [])].slice(0, MAX_TABLES);

/** Stacked when either table is wider than three columns, or they're on a side panel; else side by side. */
export const tablesStacked = (tables: MoreTable[], layout?: Layout) => panelOrFull(layout) === "panel" || tables.some((t) => (parseTable(t.dataText)[0]?.length ?? 0) > 3);

const padXOf = (u: number) => 22 * u;
const headingSizeOf = (p: TableProps, u: number) => Math.round(44 * u * p.textScale);

/** How tall the rows are at a text size, in a table w wide. */
const tableHeight = (rows: string[][], header: boolean, w: number, size: number, u: number) => {
  const shares = columnShares(rows, header);
  const padX = padXOf(u);
  return rows.reduce((sum, r) => sum + Math.max(...r.map((c, k) => textLines(c || " ", shares[k] * w - 2 * padX, size))) * size * 1.2 + size * 0.9, 0);
};

/** The largest text size (up to 40 px at 1080p) at which every row fits in w × h. */
const fitSize = (rows: string[][], header: boolean, w: number, h: number, p: TableProps, u: number) => {
  const heightAt = (size: number) => tableHeight(rows, header, w, size, u);
  let size = Math.round(40 * u * p.textScale);
  while (size > 18 * u && heightAt(size) > h) size--;
  return size;
};

/**
 * When each step of a table's reveal starts (each row, or the headings and each
 * column, or the whole table at once), from `start`. The first table's steps can
 * have times of their own.
 */
const stepTimes = (rows: string[][], p: TableProps, start: number, index: number) => {
  const reveal = p.reveal ?? "rows";
  const cols = Math.max(0, ...rows.map((r) => r.length));
  const headsFirst = reveal === "columns" && (p.header ?? true) && (p.headerFirst ?? false);
  const steps = reveal === "all" ? 1 : reveal === "rows" ? rows.length : cols + (headsFirst ? 1 : 0);
  return listTimes(p.itemTimes, (k) => `table:${index}:step:${k}`, steps, start, p.stagger ?? 0.6).at;
};

/** When a table is in: its last row or column. */
const tableEnd = (rows: string[][], p: TableProps, start: number, index: number) => Math.max(start, ...stepTimes(rows, p, start, index)) + 0.5;

const TableContent: React.FC<{ p: TableProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { width: w, height: h, u } = area;
  const tables = tablesOf(p);
  const header = p.header ?? true;
  const title = (p.title ?? "").trim();
  const { size: titleSize, lines: titleLines, h: titleH } = areaTitle(title, area, p.textScale, 44);

  // Each table's cell: the whole area, or two side by side or stacked.
  const several = tables.length > 1;
  const stacked = several && tablesStacked(tables, p.layout);
  const gap = (stacked ? 50 : 80) * u;
  const bodyH = h - titleH;
  const cellW = several && !stacked ? (w - gap) / 2 : w;
  const cellH = stacked ? (bodyH - gap) / 2 : bodyH;
  const headingSize = headingSizeOf(p, u);
  const headingH = (t: MoreTable) => (several && t.heading?.trim() ? headingSize * 1.2 + 20 * u : 0);
  // One text size for both, so they read as a pair.
  const rowsOf = tables.map((t) => parseTable(t.dataText));
  const size = Math.min(...tables.map((t, i) => fitSize(rowsOf[i], header, cellW, cellH - headingH(t), p, u)));
  // Stacked, the second sits just under the first (each fits half the height, so both fit).
  const tops = tables.map((_, i) => (stacked && i ? headingH(tables[0]) + tableHeight(rowsOf[0], header, cellW, size, u) + gap : 0));
  // Each table starts once the one before is in.
  const starts: number[] = [];
  tables.forEach((t, i) => {
    starts.push(i ? (typeof t.at === "number" ? Math.max(starts[i - 1], t.at) : tableEnd(rowsOf[i - 1], p, starts[i - 1], i - 1) + (t.wait ?? p.between ?? 0.8)) : area.start + (title ? 0.3 : 0));
  });
  const titleAt = itemAt(p.itemTimes, "title", area.start);
  useBeats(title ? [{ at: titleAt, label: short(title), kind: "note", ...itemBeat(p.itemTimes, "title") }] : []);

  return (
    <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
      <TitleLines lines={titleLines} size={titleSize} style={{ marginBottom: 44 * u, ...leaving(rise(ramp(frame, fps, titleAt, 0.6), u), itemLeft(p.itemTimes, "title", frame, fps)) }} />
      {tables.map((t, i) => (
        <div key={i} style={{ position: "absolute", top: titleH + tops[i], left: stacked ? 0 : i * (cellW + gap), width: cellW, height: cellH }}>
          {several && t.heading?.trim() && (
            <div style={{ fontSize: headingSize, fontWeight: 700, lineHeight: 1.2, marginBottom: 20 * u, ...rise(ramp(frame, fps, starts[i], 0.5), u) }}>
              {t.heading.trim()}
            </div>
          )}
          <TableBody p={p} rows={rowsOf[i]} w={cellW} u={u} size={size} start={starts[i] + (headingH(t) ? 0.2 : 0)} index={i} />
        </div>
      ))}
    </div>
  );
};

const TableBody: React.FC<{ p: TableProps; rows: string[][]; w: number; u: number; size: number; start: number; index: number }> = ({ p, rows, w, u, size, start: tableStart, index }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const header = p.header ?? true;
  const boldFirst = p.boldFirst ?? true;
  const reveal = p.reveal ?? "rows";
  const bands = (p.tableStyle ?? "lines") === "bands";
  const hex = colourById(p.colour).hex;
  const shares = columnShares(rows, header);
  const padX = padXOf(u);
  const padY = size * 0.45;

  // When each cell comes in. Column by column can bring all the headings in first,
  // then the rest of each column one after another.
  const headsFirst = reveal === "columns" && header && (p.headerFirst ?? false);
  // Each step has a time of its own, unless it's from Resolve markers.
  const stepKey = (k: number) => `table:${index}:step:${k}`;
  const steps = stepTimes(rows, p, tableStart, index);
  const stepOf = (row: number, col: number) => {
    if (reveal === "all") return 0;
    if (reveal === "rows") return row;
    if (headsFirst) return row === 0 ? 0 : col + 1;
    return col;
  };
  const at = (row: number, col: number) => steps[stepOf(row, col)];
  const stepBeat = (k: number) => itemBeat(p.itemTimes, stepKey(k));
  const show = (row: number, col: number) => leaving(rise(ramp(frame, fps, at(row, col), 0.5), u, 16), itemLeft(p.itemTimes, stepKey(stepOf(row, col)), frame, fps));
  // A beat per row or column as it starts (the headings, if they come first).
  const cols = Math.max(0, ...rows.map((r) => r.length));
  const first = headsFirst ? 1 : 0;
  // "Comes in after" on the second table sets from its first beat.
  const later = (beats: Beat[]) => (index && beats.length ? [{ ...beats[0], id: `more${index - 1}` }, ...beats.slice(1)] : beats);
  useBeats(later([
    ...(reveal === "all"
      ? rows.length ? [{ at: steps[0], label: "Table", kind: "item", ...stepBeat(0) } as Beat] : []
      : reveal === "rows"
        ? rows.map((r, i): Beat => ({ at: at(i, 0), label: short(r.join(" · ")), kind: "item", ...stepBeat(i) }))
        : [
            ...(headsFirst ? [{ at: steps[0], label: "Headings", kind: "item", ...stepBeat(0) } as Beat] : []),
            ...Array.from({ length: cols }, (_, c): Beat => ({
              at: at(first, c),
              label: short(rows[0]?.[c] || `Column ${c + 1}`),
              kind: "item",
              ...stepBeat(c + first),
            })),
          ]),
  ]));

  return (
      <div style={{ fontSize: size, lineHeight: 1.2 }}>
        {rows.map((r, i) => {
          const head = header && i === 0;
          const band = bands && !head && (i - (header ? 1 : 0)) % 2 === 0;
          // A row's background and rule come in with its first cell.
          const lineIn = show(i, 0);
          return (
            <div key={i} style={{ position: "relative", display: "flex" }}>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background: head ? inkOf(p.colour) : band ? inkA(p.colour, 0.1) : undefined,
                  borderBottom: head || bands ? undefined : `${Math.max(1, 2 * u)}px solid ${inkA(p.colour, 0.35)}`,
                  opacity: reveal === "columns" && !head ? 1 : (lineIn.opacity as number),
                  translate: reveal === "columns" ? undefined : lineIn.translate,
                }}
              />
              {r.map((c, k) => (
                <div
                  key={k}
                  style={{
                    position: "relative",
                    width: shares[k] * w,
                    padding: `${padY}px ${padX}px`,
                    boxSizing: "border-box",
                    fontWeight: head || (boldFirst && k === 0) ? 700 : 400,
                    color: head ? hex : inkOf(p.colour),
                    ...show(i, k),
                  }}
                >
                  {c}
                </div>
              ))}
            </div>
          );
        })}
      </div>
  );
};

export const Table: React.FC<TableProps> = (p) => (
  <LayoutFrame {...p} layout={panelOrFull(p.layout)} footage={overFootage({ ...p, layout: panelOrFull(p.layout) })}>
    {(area) => <TableContent p={p} area={area} />}
  </LayoutFrame>
);
