// What's said, to choose words from (22 Dec 2026): each found thing's words are marked, and pressing on a word (or dragging
// across several) chooses them. It shows a stretch round where it's looking; Earlier and Later show more, and typing a word
// finds it anywhere on the timeline (26 Dec 2026).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { findTyped, type SaidWord } from "./transcriptMatch";

const BEFORE = 12; // seconds shown before where it looks from, and after the last thing found
const AFTER = 45;
const MORE = 60;

export const SaidTranscript: React.FC<{
  words: SaidWord[];
  look: number;
  playhead: number;
  found: ({ at: number; end: number } | null)[];
  active: number | null; // whose words are being chosen
  single?: boolean; // one word, not several
  starts: number | null; // the words the graphic starts on and goes after, if they were chosen
  ends: number | null;
  typing?: boolean; // go to the box to type in
  onPick: (range: [number, number]) => void;
}> = ({ words, look, playhead, found, active, single, starts, ends, typing, onPick }) => {
  const [more, setMore] = useState<[number, number]>([0, 0]);
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const [find, setFind] = useState("");
  const [nth, setNth] = useState(0);
  const [show, setShow] = useState<number | null>(null); // the word to scroll to
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => findTyped(find, words), [find, words]);
  const hit = hits[nth] ?? null;
  // While looking for a word, the stretch shown is round that one.
  const start = words[look]?.at ?? 0;
  const edges = [starts, ends].flatMap((i) => (i === null ? [] : [words[i].at]));
  const lo = (hit ? words[hit[0]].at : Math.min(start, playhead, ...edges)) - BEFORE - more[0];
  const hi = (hit ? words[hit[1]].at : Math.max(start, playhead, ...edges, ...found.map((f) => f?.end ?? 0))) + AFTER + more[1];
  const shown = words.map((w, i) => ({ w, i })).filter(({ w }) => w.at >= lo && w.at <= hi);
  const first = shown[0]?.i ?? 0;
  const last = shown[shown.length - 1]?.i ?? 0;

  const choose = (range: [number, number]) => {
    onPick(range);
    if (find) setShow(range[0]);
    setFind("");
  };
  const type = (text: string) => {
    setFind(text);
    // The nearest from where it's looking on, or the first there is.
    const all = findTyped(text, words);
    const n = Math.max(0, all.findIndex(([a]) => a >= look));
    setNth(n);
    setShow(all[n]?.[0] ?? null);
  };
  const step = (by: number) => {
    if (!hits.length) return;
    const n = (nth + by + hits.length) % hits.length;
    setNth(n);
    setShow(hits[n][0]);
  };

  useEffect(() => {
    if (typing) box.current?.focus();
  }, [typing]);
  useEffect(() => {
    const [el, all] = [show === null ? null : list.current?.querySelector<HTMLElement>(`[data-word="${show}"]`), list.current];
    if (el && all) all.scrollTop += el.getBoundingClientRect().top - all.getBoundingClientRect().top - all.clientHeight / 3;
  }, [show, find]);

  useEffect(() => {
    if (!drag) return;
    const up = () => {
      setDrag(null);
      choose([Math.min(...drag), Math.max(...drag)]);
    };
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, [drag, onPick]);

  const whose = (w: SaidWord) => found.findIndex((f) => f && w.at >= f.at - 0.01 && w.at <= Math.max(f.at, f.end - 0.02) + 0.01);
  const nextUp = words.findIndex((w) => w.at >= playhead - 0.02);
  return (
    <>
      <div className="said-find">
        <input
          ref={box}
          type="search"
          aria-label="Find in what's said"
          placeholder="Type a word to find it…"
          value={find}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.preventDefault(), step(e.shiftKey ? -1 : 1));
            if (e.key === "Escape" && find) (e.stopPropagation(), type(""));
          }}
        />
        {hit ? (
          <>
            <span className="hint">{nth + 1} of {hits.length}</span>
            <button aria-label="The one before" title="The one before (Shift Return)" disabled={hits.length < 2} onClick={() => step(-1)}>↑</button>
            <button aria-label="The next one" title="The next one (Return)" disabled={hits.length < 2} onClick={() => step(1)}>↓</button>
            <button onClick={() => choose(hit)}>Choose it</button>
          </>
        ) : (
          find.trim() && <span className="hint">Nobody says that on this timeline.</span>
        )}
      </div>
      <div className="said-words" ref={list}>
        {first > 0 && <button className="more" onClick={() => setMore(([a, b]) => [a + MORE, b])}>↑ Earlier</button>}
        {shown.map(({ w, i }) => {
          const k = whose(w);
          const on = drag ? i >= Math.min(...drag) && i <= Math.max(...drag) : k >= 0 && k === active;
          return (
            <React.Fragment key={i}>
              {i === starts && <span className="edge">Starts</span>}
              <button
                data-word={i}
                className={[on ? "on" : k >= 0 ? "found" : "", hit && i >= hit[0] && i <= hit[1] ? "hit" : "", i < look ? "before" : "", i === nextUp ? "playhead" : ""].join(" ").trim() || undefined}
                title={i === nextUp ? "Resolve's playhead is here" : undefined}
                onPointerDown={(e) => {
                  e.preventDefault();
                  setDrag([i, i]);
                }}
                onPointerEnter={() => setDrag((d) => (d ? [single ? i : d[0], i] : d))}
              >
                {w.text}
              </button>
              {i === ends && <span className="edge">Ends</span>}
            </React.Fragment>
          );
        })}
        {last < words.length - 1 && <button className="more" onClick={() => setMore(([a, b]) => [a, b + MORE])}>↓ Later</button>}
      </div>
    </>
  );
};
