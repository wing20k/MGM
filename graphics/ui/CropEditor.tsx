// Crop editor for one slide or image: drag the frame's edges, or type how
// much to trim from each side.
import React, { useRef, useState } from "react";
import type { Crop } from "../src/mgm/templates";

const NONE: Crop = { t: 0, r: 0, b: 0, l: 0 };
const KEEP = 0.1; // always keep at least 10% of the slide each way
type Edge = keyof Crop;

const EDGES: [Edge, string][] = [
  ["t", "Top"],
  ["b", "Bottom"],
  ["l", "Left"],
  ["r", "Right"],
];

export const CropEditor: React.FC<{
  src: string;
  crop: Crop | null | undefined;
  onChange: (crop: Crop | null) => void;
  onClose: () => void;
  what?: string;
}> = ({ src, crop, onChange, onClose, what = "slide" }) => {
  const k = crop ?? NONE;
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef<Edge | null>(null);
  // The image's shape (width ÷ height), so it can be sized to fit the window both ways.
  const [aspect, setAspect] = useState<number | null>(null);

  // Sets one edge, keeping the others and at least KEEP of the slide.
  const setEdge = (edge: Edge, v: number) => {
    const opposite = { t: k.b, b: k.t, l: k.r, r: k.l }[edge];
    const next = { ...k, [edge]: Math.min(Math.max(0, v), 1 - KEEP - opposite) };
    onChange(next.t || next.r || next.b || next.l ? next : null);
  };

  const onMove = (e: React.PointerEvent) => {
    const edge = dragging.current;
    if (!edge) return;
    const r = box.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    setEdge(edge, edge === "t" ? y : edge === "b" ? 1 - y : edge === "l" ? x : 1 - x);
  };

  const handle = (edge: Edge) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      dragging.current = edge;
      (e.target as Element).setPointerCapture(e.pointerId);
    },
  });

  const pct = (v: number) => `${v * 100}%`;
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body crop-editor" onClick={(e) => e.stopPropagation()}>
        <div className="editor-head">
          <h2>Crop {what}</h2>
          <button className="primary" onClick={onClose}>Done</button>
        </div>
        <p className="hint">Drag the edges of the frame to trim the {what}. The trimmed {what} is re-fitted to {what === "slide" ? "the slide area" : "its space"}.</p>
        <div ref={box} className="crop-img" style={aspect ? ({ "--ar": aspect } as React.CSSProperties) : undefined} onPointerMove={onMove} onPointerUp={() => (dragging.current = null)}>
          <img src={src} alt="" draggable={false} onLoad={(e) => setAspect(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || null)} />
          {/* Shade what's cropped away. */}
          <div className="crop-shade" style={{ left: 0, right: 0, top: 0, height: pct(k.t) }} />
          <div className="crop-shade" style={{ left: 0, right: 0, bottom: 0, height: pct(k.b) }} />
          <div className="crop-shade" style={{ left: 0, top: pct(k.t), bottom: pct(k.b), width: pct(k.l) }} />
          <div className="crop-shade" style={{ right: 0, top: pct(k.t), bottom: pct(k.b), width: pct(k.r) }} />
          <div className="crop-frame" style={{ left: pct(k.l), right: pct(k.r), top: pct(k.t), bottom: pct(k.b) }}>
            <span className="crop-h crop-t" {...handle("t")} />
            <span className="crop-h crop-b" {...handle("b")} />
            <span className="crop-h crop-l" {...handle("l")} />
            <span className="crop-h crop-r" {...handle("r")} />
          </div>
        </div>
        <div className="crop-fields">
          {EDGES.map(([edge, label]) => (
            <div key={edge}>
              <label>{label} %</label>
              <input
                type="number"
                min={0}
                max={90}
                step={0.5}
                value={Math.round(k[edge] * 1000) / 10}
                onChange={(e) => setEdge(edge, (Number(e.target.value) || 0) / 100)}
              />
            </div>
          ))}
          <button onClick={() => onChange(null)} disabled={!crop}>Reset</button>
        </div>
      </div>
    </div>
  );
};
