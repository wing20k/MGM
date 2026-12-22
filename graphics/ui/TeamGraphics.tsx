// Team graphics: everyone's graphics shared in the configured Team Folder, each as
// its newest export, newest first, to open (its pictures are fetched first) and carry on, or start from with Make it
// a new graphic. Its maker (or an admin) can hide one from the list; nothing is deleted. The dev
// copy can clear its own shared folder of test graphics.
import React, { useEffect, useState } from "react";
import { GRAPHICS, type GraphicType } from "../src/mgm/registry";
import { api } from "./api";
import type { Item } from "./Exports";

type Shared = {
  graphicId: string;
  latest: { id: string; type: GraphicType; name: string; by?: string; createdAt: string; file: string };
  versions: number;
  by?: string;
  canHide: boolean;
};
type List = { reachable: boolean; list: Shared[]; me: string; dev: boolean; waiting: number };

const fileName = (f: string) => f.split("/").pop() ?? f;
const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export const TeamGraphics: React.FC<{ onOpen: (entry: Item & { by?: string }) => void; onClose: () => void }> = ({ onOpen, onClose }) => {
  const [data, setData] = useState<List | null>(null);
  const [find, setFind] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const read = async () => {
    setError("");
    try {
      setData(await api<List>("/api/shared/list"));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    void read();
  }, []);

  const open = async (g: Shared) => {
    setBusy(true);
    setError("");
    try {
      const r = await api<{ entry: Item & { by?: string }; missing: number }>("/api/shared/open", { id: g.latest.id });
      onOpen(r.entry);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const hide = async (g: Shared) => {
    if (!window.confirm(`Hide “${g.latest.name}” from the team list? Nothing is deleted, and its clips still open from Resolve.`)) return;
    setError("");
    try {
      await api("/api/shared/hide", { graphicId: g.graphicId });
      setNote(`Hid “${g.latest.name}”.`);
      await read();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const clearDev = async () => {
    if (!window.confirm("Empty the dev copy's shared graphics (graphics/dev-data/shared-graphics) and what's waiting to share? Your Team Folder isn't touched.")) return;
    setError("");
    try {
      const r = await api<{ cleared: number }>("/api/shared/clear-dev", {});
      setNote(`Cleared the dev copy's shared graphics (${r.cleared} item${r.cleared === 1 ? "" : "s"}).`);
      await read();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (data?.list ?? []).filter((g) => {
    const text = [g.latest.name, g.by, g.latest.by, GRAPHICS[g.latest.type]?.label, fileName(g.latest.file)].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body team-graphics" onClick={(e) => e.stopPropagation()}>
        <h3>Team graphics</h3>
        {error && <p className="error">{error}</p>}
        {note && <p className="hint">{note}</p>}
        {!data ? (
          !error && <p className="hint">Reading the shared graphics…</p>
        ) : !data.reachable ? (
          <p className="hint warn">Your Team Folder isn't reachable right now, so team graphics can't be read. Your exports will sync automatically once it reconnects.</p>
        ) : (
          <>
            <p className="hint">
              Everyone's graphics, newest first. Open one to carry it on with Replace under the preview (a new version of it), or to start one of your
              own from it with Export as new.{data.waiting ? ` ${data.waiting} of your exports are still to go up.` : ""}
            </p>
            <input className="inline" placeholder="Find: a name, a person, a type…" value={find} onChange={(e) => setFind(e.target.value)} autoFocus />
            {shown.length === 0 ? (
              <p className="hint">{data.list.length ? "Nothing matches." : "Nothing shared yet: exports are shared as they're made."}</p>
            ) : (
              <table className="marker-list">
                <tbody>
                  {shown.map((g) => (
                    <tr key={g.graphicId}>
                      <td>
                        <strong>{GRAPHICS[g.latest.type]?.label ?? g.latest.type}</strong> · {g.latest.name}
                        <div className="muted">
                          {g.by ?? "Someone"}, {when(g.latest.createdAt)}
                          {g.versions > 1 ? ` · ${g.versions} versions${g.latest.by && g.latest.by !== g.by ? `, the latest by ${g.latest.by}` : ""}` : ""}
                        </div>
                        <div className="muted">{fileName(g.latest.file)}</div>
                      </td>
                      <td className="tc-actions">
                        <button disabled={busy} onClick={() => void open(g)}>
                          Open
                        </button>
                        {g.canHide && (
                          <button className="link" onClick={() => void hide(g)}>
                            Hide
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
          {data?.dev && (
            <button title="Dev copy only: empties graphics/dev-data/shared-graphics. Your Team Folder isn't touched." onClick={() => void clearDev()}>
              Clear shared test graphics
            </button>
          )}
          <button className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
