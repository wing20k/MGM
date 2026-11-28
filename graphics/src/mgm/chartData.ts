// Reading charts' typed or pasted numbers, shared by the chart and the range chart.

/** A number as typed in a chart's data (£, $, €, % and thousands commas are fine), or null. */
export const numberIn = (s: string | undefined) => {
  const m = (s ?? "").trim().match(/^[£$€]?\s*(-?[\d,]*\.?\d+)\s*%?$/);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(v) ? v : null;
};

/** A number, or a time as minutes and seconds (10:51) or hours, minutes and seconds (1:02:30), in minutes. */
export const numberOrTimeIn = (s: string | undefined) => {
  const t = (s ?? "").trim().match(/^(?:(\d+):)?(\d+):(\d{1,2}(?:\.\d+)?)$/);
  if (t) return Number(t[1] ?? 0) * 60 + Number(t[2]) + Number(t[3]) / 60;
  return numberIn(s);
};

/** A line's cells: tabs (from a spreadsheet), else commas with a space after (so 1,200 stays one), else bare commas. */
export const cellsOf = (line: string, tabs: boolean) => (tabs ? line.split("\t") : line.includes(", ") ? line.split(/\s*,\s+/) : line.split(/\s*,\s*/));
