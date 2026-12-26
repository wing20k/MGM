// Review sheet… (26 Dec 2026): a PDF of a script's graphics, or the timeline's, to send to whoever checks their names,
// spellings and facts. The words and the moments to show are read here (tooQuickCheck.ts); the server draws and prints it.
import React, { useEffect, useRef, useState } from "react";
import { durationInFrames, GRAPHICS, type GraphicType, hasContent, upgradeProps } from "../src/mgm/registry";
import { stillsAlong, stillsOf, type Still, withStops } from "../src/mgm/reviewStills";
import { api, type Props } from "./api";
import { readingOf } from "./tooQuickCheck";

/** A graphic for it. `times`: when it's on screen, in seconds from the start of the video; none if it isn't known. */
export type ForSheet = { type: GraphicType; props: Props; name: string; times: { from: number; to: number }[] };
type Sent = ForSheet & { stills: Still[]; unread?: boolean };
type Done = { file: string; failed: string[]; unread: string[] };

/** `list` is asked for on the click. `left` says what isn't in the sheet, if anything isn't. */
export const ReviewSheet: React.FC<{
  title: string;
  list: () => Promise<ForSheet[]> | ForSheet[];
  left?: string;
  folder: string;
  setFolder: (f: string) => void;
  disabled?: boolean;
}> = ({ title, list, left, folder, setFolder, disabled }) => {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);

  const make = async () => {
    setError("");
    setDone(null);
    setBusy("Starting…");
    try {
      let to = folder;
      if (!to) {
        to = (await api<{ folder: string | null }>("/api/choose-folder", { prompt: "Where should the review sheet go?" })).folder ?? "";
        if (!to) return;
        setFolder(to);
      }
      const all = (await list()).filter((g) => hasContent(g.type, g.props));
      if (!all.length) throw new Error("There are no graphics to put in it.");
      const items: Sent[] = [];
      const unread: string[] = [];
      for (const [i, g] of all.entries()) {
        if (!live.current) return;
        setBusy(`Reading ${i + 1} of ${all.length}…`);
        const along = () => stillsAlong(durationInFrames({ fps: 30, ...g.props } as never) / (g.props.fps ?? 30));
        if (g.type === "custom") items.push({ ...g, stills: along(), unread: true });
        else
          items.push(
            await readingOf(g.type, g.props).then(
              (r): Sent => ({ ...g, stills: stillsOf(g.type === "carousel" ? withStops(r, { ...GRAPHICS.carousel.defaults, ...upgradeProps("carousel", g.props) } as never) : r) }),
              (): Sent => (unread.push(g.name), { ...g, stills: along(), unread: true }),
            ),
          );
      }
      setBusy("Making the PDF…");
      const r = await api<{ file: string; failed: string[] }>("/api/review-sheet", { title, folder: to, items });
      setDone({ ...r, unread: unread.filter((n) => !r.failed.includes(n)) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <button disabled={disabled || !!busy} title="A PDF to send to whoever checks the names and facts: each graphic's picture, time and words, with room for corrections" onClick={() => void make()}>
        {busy || "Review sheet…"}
      </button>
      {error && <span className="hint warn review-note" role="alert">{error}</span>}
      {done && (
        <span className="hint review-note" role="status">
          Saved {done.file.split("/").pop()}.{" "}
          {left && `${left} `}
          {done.failed.length > 0 && <span className="warn"> Couldn't be drawn, so not in it: {done.failed.join(", ")}.</span>}
          {done.unread.length > 0 && <span className="warn"> The words couldn't be read, so only pictures: {done.unread.join(", ")}.</span>}{" "}
          <button className="link" onClick={() => void api("/api/reveal", { file: done.file }).catch((e) => setError((e as Error).message))}>Show in Finder</button>
        </span>
      )}
    </>
  );
};

export const nameFor = (type: GraphicType, name?: string) => `${GRAPHICS[type].label}${name ? `: ${name}` : ""}`;
