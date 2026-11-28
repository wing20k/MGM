// A full-screen slide's slow zoom (16 Nov 2026; it was part of the callout editor, which went when callouts became
// extras): zoom in or out, towards a spot picked on the slide, or from a start box to an end box, with that slide
// playing underneath to see it. Opened from the slide's row in Content.
import React, { useEffect, useRef, useState } from "react";
import { Player } from "../src/engine/Player";
import { FullSlide, MOVE_MIN, type MoveBox, moveBoxInView, type Point, type SlideMove } from "../src/mgm/templates";
import { pinnedTo } from "../src/mgm/extras";

type Props = Record<string, any>;
type Drag = { mode: "focus" } | { mode: "boxMove"; end: "from" | "to"; dx: number; dy: number } | { mode: "boxSize"; end: "from" | "to" };

export const ZOOM_NAMES: Record<string, string> = { off: "off", in: "zoom in", out: "zoom out", boxes: "start and end boxes" };
const BOX_NAMES = { from: "Start", to: "End" } as const;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const SlideZoomEditor: React.FC<{
  slide: number;
  props: Props;
  onSlideZoom: (zoom: string | null) => void;
  onSlideFocus: (focus: Point | null) => void;
  onSlideMove: (move: SlideMove | null) => void;
  onClose: () => void;
}> = ({ slide, props, onSlideZoom, onSlideFocus, onSlideMove, onClose }) => {
  const src: string = props.slides[slide];
  const seconds: number = props.slideTimes?.[slide] || props.slideSeconds || 8;
  const crop = props.crops?.[slide];
  const zoom: string = props.slideZooms?.[slide] ?? props.slowZoom ?? "off";
  const focus: Point | undefined = props.slideFocus?.[slide] ?? undefined;
  // Start and end boxes: on the whole slide (fractions), the cropped view's shape.
  const move: SlideMove | undefined = props.slideMoves?.[slide] ?? undefined;
  const latestMove = useRef(move);
  latestMove.current = move;
  const k = crop ?? { t: 0, r: 0, b: 0, l: 0 };
  const cw = 1 - k.l - k.r;
  const ch = 1 - k.t - k.b;
  const boxRect = (b: MoveBox) => {
    const v = moveBoxInView(b, crop);
    return { x: k.l + v.left * cw, y: k.t + v.top * ch, w: v.s * cw, h: v.s * ch };
  };
  const boxAt = (x: number, y: number, s: number): MoveBox => ({ x: k.l + (x + s / 2) * cw, y: k.t + (y + s / 2) * ch, s }); // x, y: top-left in the view
  const setBox = (end: "from" | "to", b: MoveBox) => {
    const m = latestMove.current;
    if (!m) return;
    const next = { ...m, [end]: b };
    latestMove.current = next;
    onSlideMove(next);
  };
  // Choosing boxes starts on the whole slide and ends on its middle half (or around the marked spot).
  const chooseZoom = (z: string | null) => {
    onSlideZoom(z);
    if (z === "boxes" && !move) onSlideMove({ from: { x: k.l + cw / 2, y: k.t + ch / 2, s: 1 }, to: { x: focus?.x ?? k.l + cw / 2, y: focus?.y ?? k.t + ch / 2, s: 0.5 } });
  };
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const imgRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  // A picture already in the browser's cache may have loaded before onLoad was listening: measure it then too.
  const slideImg = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = slideImg.current;
    if (img?.complete && img.naturalWidth) setNatural({ w: img.naturalWidth, h: img.naturalHeight });
  }, [src]);
  const at = (e: React.PointerEvent) => {
    const r = imgRef.current!.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: clamp01((e.clientX - r.left) / r.width), y: clamp01((e.clientY - r.top) / r.height) };
  };
  const start = (e: React.PointerEvent, d: Drag) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    drag.current = d;
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  // A click on the slide puts the spot there; with no zoom yet, it starts zooming in towards it (Stu, 16 Nov).
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || zoom === "boxes") return;
    const p = at(e);
    if (!p) return;
    if (zoom !== "in" && zoom !== "out") onSlideZoom("in");
    onSlideFocus(p);
    start(e, { mode: "focus" });
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = at(e);
    if (!p) return;
    if (d.mode === "focus") return onSlideFocus(p);
    const m = latestMove.current;
    if (!m) return;
    const v = moveBoxInView(m[d.end], crop);
    // In the cropped view's fractions, so the box keeps its shape.
    const vx = (p.x - k.l) / cw;
    const vy = (p.y - k.t) / ch;
    if (d.mode === "boxMove") return setBox(d.end, boxAt(Math.min(1 - v.s, Math.max(0, vx - d.dx)), Math.min(1 - v.s, Math.max(0, vy - d.dy)), v.s));
    // The corner sets the size, keeping the top-left corner, as far as the view's edges.
    const s = Math.min(1 - v.left, 1 - v.top, Math.max(MOVE_MIN, vx - v.left, vy - v.top));
    setBox(d.end, boxAt(v.left, v.top, s));
  };
  const onUp = () => (drag.current = null);

  const frames = Math.max(1, Math.round(seconds * props.fps));
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body editor" onClick={(e) => e.stopPropagation()}>
        <div className="editor-head">
          <h2>Slow zoom · slide {slide + 1} · {seconds}s</h2>
          <button className="primary" onClick={onClose}>Done</button>
        </div>
        <div className="slide-zoom">
          {/* Buttons, all in view, so it's clear one has to be chosen (a drop-down left on "same as others" looked like nothing happening). */}
          <div className="seg">
            {(
              [
                ["", `Same as other slides (${ZOOM_NAMES[props.slowZoom ?? "off"]})`],
                ["off", "Off"],
                ["in", "Zoom in"],
                ["out", "Zoom out"],
                ["boxes", "Start and end boxes"],
              ] as const
            ).map(([v, label]) => (
              <button key={v} className={(props.slideZooms?.[slide] ?? "") === v ? "on" : ""} onClick={() => chooseZoom(v || null)}>
                {label}
              </button>
            ))}
          </div>
          {zoom === "boxes" && move && (
            <>
              <span className="muted">from the green box to the red one</span>
              <button title="Swap the boxes, so it goes the other way (zoom out instead of in)" onClick={() => onSlideMove({ from: move.to, to: move.from })}>
                ⇄ Reverse
              </button>
            </>
          )}
          {(zoom === "in" || zoom === "out") && (
            <>
              <span className="muted">{zoom === "in" ? "towards" : "away from"} {focus ? "the marked spot" : "the centre"}</span>
              {focus && <button onClick={() => onSlideFocus(null)}>Centre</button>}
            </>
          )}
        </div>
        <p className="hint">
          {zoom === "in" || zoom === "out"
            ? "Click the slide where the zoom should head, or drag the spot."
            : zoom === "boxes"
              ? "Drag a box by its edge or tag to move it, its corner to size it."
              : "Click the slide to zoom in towards that spot, or choose a zoom above. Start and end boxes shows a green and a red box to drag. Zooms on part of the slide, at a time of their own, are in the Extras tab."}
        </p>
        <div className="editor-main">
          <div className="editor-canvas">
            <div
              ref={imgRef}
              className={`editor-img${zoom === "in" || zoom === "out" ? " picking" : ""}`}
              style={natural ? ({ "--ar": natural.w / natural.h } as React.CSSProperties) : undefined}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
            >
              <img ref={slideImg} src={src} alt="" draggable={false} onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
              {crop && (
                <>
                  <div className="crop-shade" style={{ left: 0, right: 0, top: 0, height: `${crop.t * 100}%` }} />
                  <div className="crop-shade" style={{ left: 0, right: 0, bottom: 0, height: `${crop.b * 100}%` }} />
                  <div className="crop-shade" style={{ left: 0, top: `${crop.t * 100}%`, bottom: `${crop.b * 100}%`, width: `${crop.l * 100}%` }} />
                  <div className="crop-shade" style={{ right: 0, top: `${crop.t * 100}%`, bottom: `${crop.b * 100}%`, width: `${crop.r * 100}%` }} />
                </>
              )}
              {zoom === "boxes" &&
                move &&
                (["from", "to"] as const).map((end) => {
                  const r = boxRect(move[end]);
                  const grab = (e: React.PointerEvent) => {
                    const v = moveBoxInView(move[end], crop);
                    const p = at(e);
                    if (!p) return;
                    start(e, { mode: "boxMove", end, dx: (p.x - k.l) / cw - v.left, dy: (p.y - k.t) / ch - v.top });
                  };
                  return (
                    <div key={end} className={`move-box move-${end}`} style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}>
                      {(["t", "r", "b", "l"] as const).map((side) => (
                        <span key={side} className={`move-edge move-edge-${side}`} onPointerDown={grab} />
                      ))}
                      <span className="move-tag" onPointerDown={grab} title="Drag to move">{BOX_NAMES[end]}</span>
                      <span className="co-resize" title="Drag to resize" onPointerDown={(e) => start(e, { mode: "boxSize", end })} />
                    </div>
                  );
                })}
              {(zoom === "in" || zoom === "out") && focus && (
                <span className="focus-mark" title="Where the slow zoom heads: drag to move it" style={{ left: `${focus.x * 100}%`, top: `${focus.y * 100}%` }} onPointerDown={(e) => start(e, { mode: "focus" })} />
              )}
            </div>
          </div>
          <div className="editor-side">
            <label>Preview of this slide</label>
            <Player
              key={`${slide}-${seconds}-${props.fps}`}
              component={FullSlide as React.FC<Props>}
              inputProps={{
                ...props,
                slides: [src],
                crops: [crop],
                slideTimes: [seconds],
                slideZooms: [props.slideZooms?.[slide]],
                slideFocus: [focus],
                slideMoves: [move],
                captions: [props.captions?.[slide] ?? null],
                callouts: [],
                // Its own extras too, so a zoom on part of it plays as it will.
                extras: pinnedTo(props.extras, slide).map((e) => ({ ...e, slide: 0 })),
                transition: "cut",
                animation: "none",
              }}
              durationInFrames={frames}
              fps={props.fps}
              compositionWidth={1920}
              compositionHeight={1080}
              style={{ width: "100%", aspectRatio: "16 / 9" }}
              controls
              loop
              autoPlay
              // No graphic has sound; muted, the browser lets it start by itself (and says nothing).
              initiallyMuted
              acknowledgeRemotionLicense
            />
          </div>
        </div>
      </div>
    </div>
  );
};
