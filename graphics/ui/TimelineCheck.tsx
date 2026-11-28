// The timeline check (24 Nov 2026): the app's graphics on the timeline open in Resolve, in time order, each with what
// to look at (a newer version not on the timeline, a missing file, another frame rate or size, a side panel with no
// footage sliding under it). Jump puts Resolve's playhead on one; Edit opens it here. It only reads Resolve, apart from
// moving the playhead.
import React, { useEffect, useState } from "react";
import { GRAPHICS, type GraphicType } from "../src/mgm/registry";
import { timecodeAfter } from "../src/mgm/timecode.mjs";
import { api } from "./api";
import type { Item } from "./Exports";

type Flag = { kind: string; text: string; info?: boolean; file?: string };
// `type` and `name`: the graphic's, or from the file name when it wasn't made on this Mac.
// `entry.shared`: from the graphics shared in the Team Folder (made on another Mac), so Edit fetches its pictures first.
type Row = {
  track: number;
  trackName: string;
  start: number;
  end: number;
  file: string;
  entry: (Item & { shared?: boolean; by?: string; moments?: { at: number; label: string }[] }) | null;
  type: GraphicType | null;
  name: string;
  flags: Flag[];
  marked?: boolean; // the app's markers (the graphic's moments) are on the clip
};
type Check = {
  project: { name: string } | null;
  timeline: { id: string; name: string; fps: number; start: string };
  rows: Row[];
};

const fileName = (f: string) => f.split("/").pop() ?? f;
const trackOf = (r: Row) => (!r.trackName || r.trackName === `Video ${r.track}` ? `V${r.track}` : `V${r.track} (${r.trackName})`);

export const TimelineCheck: React.FC<{ onEdit: (it: Item) => void; onClose: () => void }> = ({ onEdit, onClose }) => {
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [at, setAt] = useState<number | null>(null); // the row Jump last went to
  const [note, setNote] = useState("");

  const read = async () => {
    setBusy(true);
    setError("");
    try {
      setCheck(await api<Check>("/api/resolve/timeline-check"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void read();
  }, []);

  const jump = async (r: Row, i: number) => {
    if (!check) return;
    setError("");
    try {
      await api("/api/resolve/playhead", { timeline: check.timeline.id, frame: r.start });
      setAt(i);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const edit = async (r: Row) => {
    if (!r.entry) return;
    setError("");
    try {
      const entry = r.entry.shared ? (await api<{ entry: Item }>("/api/shared/open", { id: r.entry.id })).entry : r.entry;
      onEdit(entry);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // Replace this clip: the clip takes the newer version of its graphic (in its folder or another), as Replace earlier
  // versions would have; in Resolve that's wherever this clip is used in the project. The files stay.
  const replace = async (r: Row, newer: string) => {
    if (!window.confirm(`Swap ${fileName(r.file)} for ${fileName(newer)} in Resolve? It changes wherever that clip is used in the project. No files are deleted.`)) return;
    setError("");
    setNote("");
    setBusy(true);
    try {
      const x = await api<{ replaced: { uses: number; cut: number } }>("/api/resolve/replace-clip", { file: r.file, with: newer });
      setNote(
          `Swapped in ${fileName(newer)}${x.replaced.uses > 1 ? ` (${x.replaced.uses} clips)` : ""}.${
          x.replaced.cut ? " Something comes straight after it on the track, so it's shorter than the new version." : ""
        }`,
      );
      setBusy(false);
      await read();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  // Add markers / Remove markers (25 Nov 2026): the graphic's moments as Lavender markers on the clip (and its media
  // pool clip), or the app's markers off it. Markers of anyone's own are left alone.
  const markers = async (r: Row, add: boolean) => {
    if (!check) return;
    setError("");
    setNote("");
    setBusy(true);
    try {
      const x = await api<{ done: number }>("/api/resolve/clip-markers", { timeline: check.timeline.id, track: r.track, start: r.start, file: r.file, add });
      setNote(add ? `Put ${x.done} marker${x.done === 1 ? "" : "s"} on ${fileName(r.file)}.` : `Took the app's markers off ${fileName(r.file)}.`);
      setBusy(false);
      await read();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const toLook = check?.rows.filter((r) => r.flags.some((f) => !f.info)).length ?? 0;
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body timeline-check" onClick={(e) => e.stopPropagation()}>
        <h3>Timeline check</h3>
        {error && <p className="error">{error}</p>}
        {note && <p className="hint">{note}</p>}
        {!check && busy && <p className="hint">Reading the timeline in Resolve…</p>}
        {check && (
          <>
            <p className="hint">
              {check.project?.name} › {check.timeline.name}:{" "}
              {check.rows.length
                ? `${check.rows.length} graphic${check.rows.length === 1 ? "" : "s"} from the app, ${toLook ? `${toLook} to look at` : "nothing to look at"}.`
                : "none of the app's graphics are on it."}
            </p>
            {check.rows.length > 0 && (
              <table className="marker-list">
                <tbody>
                  {check.rows.map((r, i) => (
                    <tr key={`${r.track}:${r.start}`} className={at === i ? "here" : ""}>
                      <td className="tc">
                        {timecodeAfter(check.timeline.start, r.start, check.timeline.fps)}
                        <div className="muted">{trackOf(r)}</div>
                      </td>
                      <td>
                        <strong>{r.type ? (GRAPHICS[r.type]?.label ?? r.type) : "Graphic"}</strong>
                        {r.name ? ` · ${r.name}` : ""}
                        <div className="muted">{fileName(r.file)}</div>
                        {r.flags.map((f) => (
                          <div key={f.kind} className={f.info ? "hint" : "hint warn"}>
                            {f.text}
                            {f.kind === "newer" && f.file && (
                              <>
                                {" "}
                                <button className="link" disabled={busy} onClick={() => void replace(r, f.file!)}>
                                  Replace this clip
                                </button>
                              </>
                            )}
                          </div>
                        ))}
                      </td>
                      <td className="tc-actions">
                        <button onClick={() => void jump(r, i)}>Jump</button>
                        {r.entry && (
                          <button onClick={() => void edit(r)}>
                            Edit
                          </button>
                        )}
                        {!!r.entry?.moments?.length && (
                          <button
                            disabled={busy}
                            title="Puts a Lavender marker on this clip for each moment in the graphic, so cuts snap to them. The app's markers already on it are put back where the graphic has them now."
                            onClick={() => void markers(r, true)}
                          >
                            {r.marked ? "Markers again" : "Add markers"}
                          </button>
                        )}
                        {r.marked && (
                          <button className="link" disabled={busy} title="Takes the app's markers off this clip. Any of your own stay." onClick={() => void markers(r, false)}>
                            Remove markers
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
        <div className="deck-actions">
          <button onClick={() => void read()} disabled={busy}>
            {busy ? "Reading…" : "Read again"}
          </button>
          <button className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
