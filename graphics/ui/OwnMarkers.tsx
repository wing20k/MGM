// The graphic in the editor, its own markers put on Resolve's timeline to drag and read back (23 Dec 2026).
import React, { useEffect, useState } from "react";
import type { GraphicType } from "../src/mgm/registry";
import type { Props } from "./api";
import { draftIdOf, draftMarks, fetchDrafts, type OnTimeline, putDrafts, readDrafts, takeDrafts, toCheck, withDraftId } from "./draftMarkers";

/** `playhead`: where a graphic with no place on this timeline yet starts (frames). `onDone`: they've been read back. */
export const OwnMarkers: React.FC<{ type: GraphicType; name: string; props: Props; playhead: number; set: (p: Props) => void; onDone: (said: string) => void }> = ({ type, name, props, playhead, set, onDone }) => {
  const [there, setThere] = useState<OnTimeline | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const id = draftIdOf(props);
  const mine = there?.drafts.filter((d) => d.id === id) ?? [];

  const work = async (run: () => Promise<void>) => {
    setBusy(true);
    setNote("");
    try {
      await run();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => void work(async () => setThere(await fetchDrafts())), []);

  const put = () =>
    work(async () => {
      const now = await fetchDrafts();
      const own = withDraftId(props);
      const at = own.resolveAt?.timeline === now.timeline.id ? own.resolveAt.frame : playhead;
      const marks = draftMarks(type, own, name, at / now.fps, true)!;
      const r = await putDrafts(now.timeline.id, now.fps, [marks]);
      if (r.failed.length) throw new Error("Resolve wouldn't take its markers.");
      if (own !== props) set({ draftId: own.draftId });
      setThere(await fetchDrafts());
    });
  const read = () =>
    work(async () => {
      const now = await fetchDrafts();
      const own = now.drafts.filter((d) => d.id === id);
      setThere(now);
      if (!own.length) throw new Error(`Its markers aren't on ${now.timeline.name}.`);
      const r = readDrafts(type, props, own, now.timeline.id, now.fps, true);
      if (r.state !== "ok") throw new Error("What's in this graphic has changed since its markers went in. Put them in again.");
      if (r.props !== props) set(r.props);
      const left = await takeDrafts(now.timeline.id, [id!]).then(() => "", (e: Error) => ` Its markers are still in Resolve: ${e.message}`);
      onDone(`${r.moved ? "Timed from where its markers were, and they've been taken away." : "None of its markers had moved, so it's as it was. They've been taken away."}${left ? left : ""} ${toCheck(r)}`.trim());
    });

  if (!there) return note ? null : <p className="hint">Looking for its markers…</p>;
  return (
    <div className="own-markers">
      {mine.length ? (
        <>
          <p className="hint">This graphic's markers are on {there.timeline.name}. Drag them where you want them in Resolve, then use them here.</p>
          <div className="deck-actions">
            <button className="primary" disabled={busy} onClick={() => void read()}>Use where they are now</button>
            <button disabled={busy} onClick={() => void work(async () => (await takeDrafts(there.timeline.id, [id!]), setThere(await fetchDrafts())))}>Take them away</button>
          </div>
        </>
      ) : (
        <>
          <p className="hint">Or see its timing on the timeline: its start, each thing that comes in and its end go there as markers, to drag and read back.</p>
          <div className="deck-actions">
            <button disabled={busy} onClick={() => void put()}>Put its markers in Resolve</button>
          </div>
        </>
      )}
      {note && <p className="hint warn" role="alert">{note}</p>}
    </div>
  );
};
