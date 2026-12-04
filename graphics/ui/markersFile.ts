// Timings from a markers file (4 Dec 2026): for editors without the Resolve bridge, Premiere Pro's File › Export ›
// Markers (CSV, or its tab-separated text). Premiere's files are UTF-8 with a byte order mark from 25.6 and UTF-16 LE
// before, separated by commas or tabs, with a header row naming the columns; they carry no colour. Times are sequence
// timecode, so the frame rate comes from the user (or a guess from the frames seen).

export type FileMarker = { name: string; tc: string; seconds: number };
export type MarkersFile = { markers: FileMarker[]; dropFrame: boolean; maxFrame: number };

/** The file's text, whichever of Premiere's encodings it's in. */
export const decodeMarkers = (bytes: Uint8Array): string => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  // UTF-16 LE without a mark: every other byte of plain text is 0.
  if (bytes.length > 3 && bytes[1] === 0 && bytes[3] === 0 && bytes[0] !== 0) return new TextDecoder("utf-16le").decode(bytes);
  return new TextDecoder("utf-8").decode(bytes).replace(/^﻿/, "");
};

/** Rows of fields, with quoted fields (and "" inside them) as spreadsheets write them. */
export const splitRows = (text: string, sep: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === sep) row.push(field), (field = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field), (field = "");
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows;
};

const TC = /^(\d{1,2})[:;.](\d{2})[:;.](\d{2})([:;.])(\d{2,3})$/;

/** Seconds from a timecode at `fps` (29.97 and 59.94 with `;` before the frames are drop-frame). */
export const tcSeconds = (tc: string, fps: number): number | null => {
  const m = TC.exec(tc.trim());
  if (!m) return null;
  const [h, mi, s, f] = [m[1], m[2], m[3], m[5]].map(Number);
  const base = Math.round(fps);
  const drop = m[4] === ";" && Math.abs(fps - base) > 0.001;
  // Timecode counts whole frames a second (24 at 23.976), so real time is frames over the true rate.
  if (!drop) return ((h * 3600 + mi * 60 + s) * base + f) / fps;
  // Drop-frame: two frame numbers (four at 59.94) skipped each minute but every tenth.
  const skip = Math.round(base / 15);
  const minutes = h * 60 + mi;
  const frames = (minutes * 60 + s) * base + f - skip * (minutes - Math.floor(minutes / 10));
  return frames / fps;
};

const isTc = (s: string) => TC.test(s.trim());

/** The markers in a file, in time order, at `fps`; null if it isn't a markers file. */
export const readMarkersFile = (text: string, fps: number): MarkersFile | null => {
  const head = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const sep = (head.match(/\t/g)?.length ?? 0) >= (head.match(/,/g)?.length ?? 0) && head.includes("\t") ? "\t" : head.includes(";") && !head.includes(",") ? ";" : ",";
  const rows = splitRows(text, sep);
  if (!rows.length) return null;
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const hasHeader = !rows[0].some(isTc);
  const col = (...names: RegExp[]) => {
    for (const n of names) {
      const i = header.findIndex((h) => n.test(h));
      if (i >= 0) return i;
    }
    return -1;
  };
  const body = hasHeader ? rows.slice(1) : rows;
  let inCol = hasHeader ? col(/^in$/, /^in point$/, /^start/, /^timecode$/, /^source in$/) : -1;
  // No header naming it: the first column holding timecodes.
  if (inCol < 0) inCol = body[0]?.findIndex(isTc) ?? -1;
  if (inCol < 0) return null;
  const nameCol = hasHeader ? col(/^marker name$/, /^name$/, /^title$/) : -1;
  const noteCol = hasHeader ? col(/^description$/, /^comment/, /^notes?$/) : -1;
  const markers: FileMarker[] = [];
  let dropFrame = false;
  let maxFrame = 0;
  for (const r of body) {
    const tc = (r[inCol] ?? "").trim();
    const m = TC.exec(tc);
    if (!m) continue;
    if (m[4] === ";") dropFrame = true;
    maxFrame = Math.max(maxFrame, Number(m[5]));
    const seconds = tcSeconds(tc, fps);
    if (seconds === null) continue;
    const name = ((nameCol >= 0 ? r[nameCol] : "") || (noteCol >= 0 ? r[noteCol] : "") || "").trim().replace(/\s+/g, " ");
    markers.push({ name, tc, seconds });
  }
  if (!markers.length) return null;
  markers.sort((a, b) => a.seconds - b.seconds);
  return { markers, dropFrame, maxFrame };
};

/** A frame rate to start from: the graphic's, unless the file's frames or drop-frame say it can't be. */
export const guessFps = (file: MarkersFile, fallback: number): number => {
  if (file.dropFrame) return file.maxFrame >= 30 ? 59.94 : 29.97;
  if (file.maxFrame >= fallback) return file.maxFrame >= 50 ? 60 : file.maxFrame >= 30 ? 50 : file.maxFrame >= 25 ? 30 : file.maxFrame >= 24 ? 25 : 24;
  return fallback;
};

export const FILE_FPS = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60];
