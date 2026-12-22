// What's said, to choose words from (22 Dec 2026): each found thing's words are marked, and pressing on a word (or dragging
// across several) chooses them. It shows a stretch round where it's looking; Earlier and Later show more.
import React, { useEffect, useState } from "react";
import type { SaidWord } from "./transcriptMatch";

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
  onPick: (range: [number, number]) => void;
}> = ({ words, look, playhead, found, active, single, onPick }) => {
  const [more, setMore] = useState<[number, number]>([0, 0]);
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const start = words[look]?.at ?? 0;
  const lo = Math.min(start, playhead) - BEFORE - more[0];
  const hi = Math.max(start, playhead, ...found.map((f) => f?.end ?? 0)) + AFTER + more[1];
  const shown = words.map((w, i) => ({ w, i })).filter(({ w }) => w.at >= lo && w.at <= hi);
  const first = shown[0]?.i ?? 0;
  const last = shown[shown.length - 1]?.i ?? 0;

  useEffect(() => {
    if (!drag) return;
    const up = () => {
      setDrag(null);
      onPick([Math.min(...drag), Math.max(...drag)]);
    };
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, [drag, onPick]);

  const whose = (w: SaidWord) => found.findIndex((f) => f && w.at >= f.at - 0.01 && w.at <= Math.max(f.at, f.end - 0.02) + 0.01);
  const nextUp = words.findIndex((w) => w.at >= playhead - 0.02);
  return (
    <div className="said-words">
      {first > 0 && <button className="more" onClick={() => setMore(([a, b]) => [a + MORE, b])}>↑ Earlier</button>}
      {shown.map(({ w, i }) => {
        const k = whose(w);
        const on = drag ? i >= Math.min(...drag) && i <= Math.max(...drag) : k >= 0 && k === active;
        return (
          <button
            key={i}
            className={[on ? "on" : k >= 0 ? "found" : "", i < look ? "before" : "", i === nextUp ? "playhead" : ""].join(" ").trim() || undefined}
            title={i === nextUp ? "Resolve's playhead is here" : undefined}
            onPointerDown={(e) => {
              e.preventDefault();
              setDrag([i, i]);
            }}
            onPointerEnter={() => setDrag((d) => (d ? [single ? i : d[0], i] : d))}
          >
            {w.text}
          </button>
        );
      })}
      {last < words.length - 1 && <button className="more" onClick={() => setMore(([a, b]) => [a, b + MORE])}>↓ Later</button>}
    </div>
  );
};
