// The timeline drawn under a preview or a map: a ruler, a row per thing with its bars,
// and a playhead. Drag a marker to change a start or an end, drag inside a bar to move
// the whole thing, and click or drag anywhere else to move the playhead.
import React, { useRef, useState } from "react";

/** Starts a drag: how to change things by `dt` seconds from when it began. Null: it can't be. */
export type TlBegin = () => ((dt: number) => void) | null;

export type TlBar = {
  key: string;
  from: number;
  to: number;
  colour: string;
  opacity?: number;
  label?: string;
  title?: string;
  name?: string; // what it's called in the note after a drag, if not the row's name
  // Dragging inside the bar. Without it, the pointer goes through to the track.
  begin?: TlBegin;
};

export type TlHandle = {
  key: string;
  at: number;
  title: string;
  name?: string; // what it's called in the note after a drag, if not the row's name
  begin: TlBegin;
  className?: string;
  colour?: string;
};

export type TlRow = {
  key: string;
  name: string;
  title?: string;
  late?: boolean; // flagged: it won't be seen in full
  bars: TlBar[];
  handles: TlHandle[];
};

/** Whole seconds when it's short, wider steps as it gets longer. */
const tickStep = (span: number) => (span <= 16 ? 1 : span <= 40 ? 2 : span <= 100 ? 5 : 10);

export const TimelineView: React.FC<{
  rows: TlRow[];
  span: number;
  seconds: number;
  snap: number; // times land on multiples of this (a frame, or a tenth of a second)
  onSeek: (t: number) => void;
  onMoved?: (label: string, from: number) => void;
  head?: React.ReactNode; // at the start of the ruler row
  marks?: { key: string; at: number; title: string; late?: boolean }[]; // ticks on the ruler, when folded
  folded?: boolean;
}> = ({ rows, span, seconds, snap, onSeek, onMoved, head, marks, folded }) => {
  // Held while a marker is dragged, so the scale doesn't move under it.
  const [held, setHeld] = useState<number | null>(null);
  const [dragAt, setDragAt] = useState<number | null>(null);
  const ruler = useRef<HTMLDivElement>(null);
  // Rows keep their places during a drag, even if it changes which comes first.
  const order = useRef<string[]>([]);
  if (held === null) order.current = rows.map((r) => r.key);
  const placed = held === null ? rows : [...rows].sort((a, b) => order.current.indexOf(a.key) - order.current.indexOf(b.key));
  const shown = held ?? Math.max(span, 0.1);
  const pct = (t: number) => `${(t / shown) * 100}%`;
  const place = (from: number, to: number) => ({ left: pct(from), width: `${(Math.max(0.05, to - from) / shown) * 100}%` });
  const step = tickStep(shown);
  const ticks = Array.from({ length: Math.floor(shown / step) + 1 }, (_, i) => i * step);
  const head_ = <span className="tl-playhead" style={{ left: pct(Math.min(seconds, shown)) }} />;

  const timeAt = (x: number, scale = shown) => {
    const r = ruler.current!.getBoundingClientRect();
    return Math.max(0, Math.min(scale, ((x - r.left) / r.width) * scale));
  };

  /** A click (no movement) jumps there. The change only starts once the pointer has moved. */
  const startDrag = (e: React.PointerEvent, begin: TlBegin, from: number, label: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const scale = shown;
    const width = ruler.current!.getBoundingClientRect().width;
    const x0 = e.clientX;
    let moved = false;
    let apply: ((dt: number) => void) | null = null;
    setHeld(scale);
    const move = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      if (!moved) {
        moved = true;
        apply = begin();
      }
      if (!apply) return;
      const dt = Math.round((((ev.clientX - x0) / width) * scale) / snap) * snap;
      apply(dt);
      const at = Math.max(0, from + dt);
      setDragAt(at);
      onSeek(at);
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setHeld(null);
      setDragAt(null);
      if (!moved) onSeek(timeAt(ev.clientX, scale));
      else if (apply) onMoved?.(label, from);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  /** On the track itself: moves the playhead, and follows the pointer until it lets go. */
  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    onSeek(timeAt(e.clientX));
    const move = (ev: PointerEvent) => onSeek(timeAt(ev.clientX));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  return (
    <div className="tl">
      <div className="tl-row tl-ruler">
        <span className="tl-name">{head}</span>
        <div className="tl-track" ref={ruler} onPointerDown={scrub}>
          {ticks.map((t) => <span key={t} className="tl-tick" style={{ left: pct(t) }}>{t}</span>)}
          {folded && marks?.map((m) => <span key={m.key} className={`tl-mark${m.late ? " late" : ""}`} style={{ left: pct(m.at) }} title={m.title} />)}
          {head_}
          {dragAt !== null && <span className="tl-drag" style={{ left: pct(dragAt) }}>{dragAt.toFixed(2)} s</span>}
        </div>
      </div>
      {!folded && (
        <div className="tl-rows">
          {placed.map((row) => (
            <div key={row.key} className={`tl-row${row.late ? " late" : ""}`}>
              <span className="tl-name" title={row.title ?? row.name}>{row.name}</span>
              <div className="tl-track" onPointerDown={scrub}>
                {row.bars.map((b) => (
                  <span
                    key={b.key}
                    className={`tl-bar${b.begin ? " movable" : ""}`}
                    style={{ ...place(b.from, b.to), background: b.colour, opacity: b.opacity }}
                    title={b.title}
                    onPointerDown={b.begin ? (e) => startDrag(e, b.begin!, b.from, b.name ?? row.name) : undefined}
                  >
                    {b.label}
                  </span>
                ))}
                {row.handles.map((h) => (
                  <span
                    key={h.key}
                    className={`tl-handle ${h.className ?? ""}`}
                    title={h.title}
                    style={{ left: pct(h.at), background: h.colour }}
                    onPointerDown={(e) => startDrag(e, h.begin, h.at, h.name ?? row.name)}
                  />
                ))}
                {head_}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
