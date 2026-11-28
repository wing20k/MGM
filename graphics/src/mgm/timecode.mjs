// Timecodes, for saying where on a Resolve timeline something goes (plain JavaScript, so
// the server and the page share it).

/** A timecode `frames` after the timecode `start`, non-drop, at `fps` rounded. */
export const timecodeAfter = (start, frames, fps) => {
  const r = Math.round(fps) || 30;
  const m = String(start ?? "").match(/(\d+)[:;](\d+)[:;](\d+)[:;](\d+)/);
  const total = (m ? ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * r + +m[4] : 0) + Math.round(frames);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / (r * 3600)))}:${pad(Math.floor(total / (r * 60)) % 60)}:${pad(Math.floor(total / r) % 60)}:${pad(total % r)}`;
};
