// The Rebuilt slide's layout: where each piece sits before anything moves, and, for the
// piece picked, where its steps take it. Drag a piece to move it, its corner to resize it
// (pictures keep their shape), and change its name, words and order at the side. A faded
// copy shows where each of its steps starts (a fly-in's start, a drop's spot) or ends (a
// move or fall), with a dotted line along the way: drag it to change that place. An end
// dropped on another piece lands on that piece, so it follows it if the layout changes.
// There's room round the frame for starts off it. The deck's own picture of the slide can
// show faintly behind, to line things up with.
import React, { useRef, useState } from "react";
import { frameWidth, MOVE_IDS, MOVES, type MoveId, type MoveKind, type Piece, pieceShadow, pieceText, pieceTint, pieceTints, piecesAt, ShapeDrawing, sharedSizes, splitLines, type RebuiltProps, type Side, type Step, stepAt, stepLabel, stepPlaces, stepsEnd, wordLines } from "../src/mgm/rebuilt";
import { bgImageUrl, colourById, cropView, darkInk } from "../src/mgm/shared";
import { isImage, newId, uploadPiece } from "./api";
import { Slider } from "./controls";
import { ColourPicker } from "./ColourPicker";
import { TintFilters, tintUrl } from "../src/mgm/pictureLook";
import type { ShapeId } from "../src/mgm/shapes";
import { PALETTES } from "../src/mgm/colours";
import { Segmented } from "./controls";
import { pictureAsPiece } from "./rebuiltImport";
import { BrandLogoPicture } from "../src/mgm/brandLogoPicture";
import { brandHasLogo, brandLogoSrc, brandLogoView, isBrandLogoSrc } from "../src/mgm/logos";
import { onWhite } from "../src/mgm/shared";
import { useActiveBrand } from "../src/brand";
import { LogoFields } from "./Extras";

type Drag =
  | { kind: "piece"; id: string; mode: "move" | "size"; x0: number; y0: number; start: Piece; starts: Piece[] }
  | { kind: "point"; step: string; field: "from" | "to"; dx: number; dy: number };

// Moves whose start can be put somewhere (it travels from there, or comes in there).
const TRAVELS_IN: MoveId[] = ["fly-in", "drop-in", "glide-in"];
const IN_PLACE: MoveId[] = ["appear", "fade-in", "pop-in", "grow-in"];
const KINDS: [MoveKind, string][] = [["in", "Coming in"], ["move", "Moving"], ["emphasis", "Emphasis"], ["out", "Going"]];
const round = (v: number) => Math.round(v * 100) / 100;

/** A point on the frame → the side or corner it's nearest, for a fly-out. */
const sideOf = (x: number, y: number): Side => {
  const h = x < 0.3 ? "left" : x > 0.7 ? "right" : "";
  const v = y < 0.3 ? "top" : y > 0.7 ? "bottom" : "";
  if (h && v) return `${v}-${h}` as Side;
  if (h || v) return (h || v) as Side;
  // In the middle: the nearest edge.
  const d = { left: x, right: 1 - x, top: y, bottom: 1 - y };
  return (Object.keys(d) as Side[]).sort((a, b) => d[a as keyof typeof d] - d[b as keyof typeof d])[0];
};

/** A picture's colour and a piece's shadow, as the export draws them. */
const pieceFilter = (p: Piece, colour: string, u: number) => {
  const tint = p.kind === "picture" ? pieceTint(p, colour) : null;
  return [tint && tintUrl(tint), pieceShadow(p, u)].filter(Boolean).join(" ") || undefined;
};

// Shapes to add, by what they're called in the form.
const ADDABLE: [ShapeId, string][] = [
  ["rect", "Box"],
  ["roundRect", "Rounded box"],
  ["ellipse", "Circle"],
  ["rightArrow", "Arrow"],
  ["chevron", "Chevron"],
  ["triangle", "Triangle"],
  ["diamond", "Diamond"],
];

/** A brand colour for a new shape: one that isn't the background's. */
const newShapeColour = (colour: string) => {
  const list = PALETTES.find((x) => x.id === "brand")?.colours ?? ["#1B6B93"];
  const bg = colourById(colour).hex.toLowerCase();
  return colour === "white" ? list[0] : (list.find((c) => c.toLowerCase() !== bg) ?? list[0]);
};

export const LayoutEditor: React.FC<{
  props: RebuiltProps;
  set: (patch: Partial<RebuiltProps>) => void;
  onClose: () => void;
  onError: (e: string) => void;
}> = ({ props, set, onClose, onError }) => {
  const pieces = props.pieces ?? [];
  const steps = props.steps ?? [];
  const [selected, setSelected] = useState<string | null>(pieces[pieces.length - 1]?.id ?? null);
  // Others picked with Shift, to group with it (or move with it).
  const [picked, setPicked] = useState<string[]>([]);
  const [showSlide, setShowSlide] = useState(false);
  // Pieces and steps as they are while dragging; written back when the drag ends.
  const [live, setLive] = useState<{ pieces: Piece[]; steps: Step[] } | null>(null);
  const latest = useRef<{ pieces: Piece[]; steps: Step[] } | null>(null);
  const shownPieces = live?.pieces ?? pieces;
  const shownSteps = live?.steps ?? steps;
  const shownProps: RebuiltProps = { ...props, pieces: shownPieces, steps: shownSteps };
  const drag = useRef<Drag | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [frameW, setFrameW] = useState(960);

  const sel = shownPieces.find((p) => p.id === selected) ?? null;
  const brand = useActiveBrand();
  const setPiece = (id: string, patch: Partial<Piece>) => set({ pieces: pieces.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const stepsOf = (id: string) => shownSteps.filter((s) => s.piece === id && MOVES[s.move]).sort((a, b) => stepAt(a, props.itemTimes) - stepAt(b, props.itemTimes));
  const comesIn = (p: Piece) => MOVES[stepsOf(p.id)[0]?.move]?.kind === "in";

  const capture = (e: React.PointerEvent) => {
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      // Not a real pointer (a test): moves still reach the frame.
    }
  };
  /** The pointer as a place on the frame (fractions; off it is below 0 or above 1). */
  const at = (e: React.PointerEvent) => {
    const r = frame.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  /** The pieces that move with `p`: its group, or the pieces picked with it. */
  const movesWith = (p: Piece) => {
    const ids = new Set([p.id, ...(p.link ? pieces.filter((q) => q.link === p.link).map((q) => q.id) : []), ...(picked.includes(p.id) || p.id === selected ? picked : [])]);
    if (ids.size > 1 && selected) ids.add(selected);
    return pieces.filter((q) => ids.has(q.id));
  };
  const downPiece = (e: React.PointerEvent, p: Piece, mode: "move" | "size") => {
    e.stopPropagation();
    e.preventDefault();
    // Shift-click picks it as well, to group (or move) with the picked piece.
    if (e.shiftKey && mode === "move" && selected && selected !== p.id) {
      setPicked((all) => (all.includes(p.id) ? all.filter((x) => x !== p.id) : [...all, p.id]));
      return;
    }
    if (p.id !== selected && !picked.includes(p.id)) setPicked([]);
    setSelected(p.id);
    drag.current = { kind: "piece", id: p.id, mode, x0: e.clientX, y0: e.clientY, start: p, starts: movesWith(p) };
    capture(e);
  };
  const groupNames = [...new Set(pieces.map((q) => q.link).filter(Boolean))] as string[];
  const group = () => {
    const ids = new Set([selected, ...picked]);
    let n = groupNames.length + 1;
    while (groupNames.includes(`group-${n}`)) n++;
    set({ pieces: pieces.map((q) => (ids.has(q.id) ? { ...q, link: `group-${n}` } : q)) });
    setPicked([]);
  };
  const ungroup = (link: string) => set({ pieces: pieces.map((q) => (q.link === link ? { ...q, link: undefined } : q)) });
  const downPoint = (e: React.PointerEvent, step: Step, field: "from" | "to", centre: { x: number; y: number }) => {
    e.stopPropagation();
    e.preventDefault();
    const p = at(e);
    drag.current = { kind: "point", step: step.id, field, dx: p.x - centre.x, dy: p.y - centre.y };
    capture(e);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !frame.current) return;
    if (d.kind === "piece") {
      const r = frame.current.getBoundingClientRect();
      const dx = (e.clientX - d.x0) / r.width;
      const dy = (e.clientY - d.y0) / r.height;
      const s = d.start;
      let next: Piece;
      if (d.starts.length > 1) {
        // A group moves together, and resizes together about its top-left corner, keeping its shape.
        const bx = Math.min(...d.starts.map((q) => q.x));
        const by = Math.min(...d.starts.map((q) => q.y));
        const bw = Math.max(...d.starts.map((q) => q.x + q.w)) - bx;
        const k = d.mode === "size" ? Math.max(0.1, (bw + dx) / bw) : 1;
        const moved = new Map(
          d.starts.map((q) => [
            q.id,
            d.mode === "move" ? { ...q, x: q.x + dx, y: q.y + dy } : { ...q, x: bx + (q.x - bx) * k, y: by + (q.y - by) * k, w: q.w * k, h: q.h * k },
          ]),
        );
        latest.current = { pieces: pieces.map((p) => moved.get(p.id) ?? p), steps };
        setLive(latest.current);
        return;
      }
      if (d.mode === "move") next = { ...s, x: s.x + dx, y: s.y + dy };
      else if (s.kind === "picture") {
        // Its shape stays: the width follows the pointer, the height goes with it.
        const w = Math.max(0.02, s.w + dx);
        next = { ...s, w, h: (s.h * w) / s.w };
      } else next = { ...s, w: Math.max(0.01, s.w + dx), h: Math.max(0.01, s.h + dy) };
      latest.current = { pieces: pieces.map((p) => (p.id === d.id ? next : p)), steps };
    } else {
      const p = at(e);
      const x = round(p.x - d.dx);
      const y = round(p.y - d.dy);
      latest.current = {
        pieces,
        steps: steps.map((s) => {
          if (s.id !== d.step) return s;
          if (s.move === "fly-out") return { ...s, to: sideOf(x, y) };
          return { ...s, [d.field]: { x, y } };
        }),
      };
    }
    setLive(latest.current);
  };
  const up = () => {
    const d = drag.current;
    let next = latest.current;
    if (next && d?.kind === "point" && d.field === "to") {
      // An end put down on top of another piece (its bottom at that piece's top edge) lands
      // onto it, and keeps to it if the layout changes. Anywhere else, even over a big
      // piece like a tree, is just that point.
      const s = next.steps.find((x) => x.id === d.step);
      const end = s?.to && typeof s.to === "object" && "x" in s.to ? s.to : null;
      const self = next.pieces.find((q) => q.id === s?.piece);
      if (s && end && self && (s.move === "move" || s.move === "fall")) {
        const drawn = (q: Piece) => q.drawn ?? { l: 0, t: 0, w: 1, h: 1 };
        const bottom = end.y + (drawn(self).t + drawn(self).h - 0.5) * self.h;
        // Only pieces showing when the step starts (not one still to come in).
        const now = piecesAt({ ...props, ...next }, stepAt(s, props.itemTimes));
        const onto = [...now].reverse().find(({ piece: q, st }) => {
          if (q.id === s.piece || st.o < 0.05) return false;
          const w = q.w * st.s;
          const h = q.h * st.s;
          const l = st.cx / frameWidth(props) - w / 2 + drawn(q).l * w;
          const top = st.cy / 1080 - h / 2 + drawn(q).t * h;
          return end.x > l && end.x < l + drawn(q).w * w && Math.abs(bottom - top) < 0.05;
        })?.piece;
        if (onto) next = { ...next, steps: next.steps.map((x) => (x.id === s.id ? { ...x, to: { piece: onto.id, where: "onto" } } : x)) };
      }
    }
    if (next) set(next);
    latest.current = null;
    setLive(null);
    drag.current = null;
  };

  const restack = (id: string, by: number) => {
    const i = pieces.findIndex((p) => p.id === id);
    const j = Math.min(pieces.length - 1, Math.max(0, i + by));
    if (i < 0 || i === j) return;
    const next = [...pieces];
    const [p] = next.splice(i, 1);
    next.splice(j, 0, p);
    set({ pieces: next });
  };
  const remove = (id: string) => {
    set({ pieces: pieces.filter((p) => p.id !== id), steps: steps.filter((s) => s.piece !== id) });
    setSelected(null);
  };
  const addPictures = async (files: File[]) => {
    const added: Piece[] = [];
    try {
      for (const f of files.filter((f) => isImage(f) || /\.svg$/i.test(f.name))) {
        const r = await uploadPiece(f);
        added.push(await pictureAsPiece(r.url, f.name, [...pieces, ...added], frameWidth(props) / 1080));
      }
    } catch (e) {
      onError((e as Error).message);
    }
    if (added.length) {
      set({ pieces: [...pieces, ...added] });
      setSelected(added[added.length - 1].id);
    }
  };
  // A new shape in the middle, in a brand colour, ready to move, resize, recolour or send back.
  const addShape = (shape: ShapeId) => {
    const small = ["rightArrow", "chevron", "triangle", "diamond", "ellipse"].includes(shape);
    const w = small ? 0.14 : 0.5;
    const h = small ? 0.14 * (frameWidth(props) / 1080) * (shape === "rightArrow" || shape === "chevron" ? 0.5 : 1) : 0.5;
    const name = ADDABLE.find(([s]) => s === shape)?.[1].toLowerCase().replace(/\s+/g, "-") ?? "shape";
    const n = pieces.filter((q) => q.name.startsWith(name)).length + 1;
    const p: Piece = { id: newId(), name: `${name}-${n}`, kind: "shape", shape, fill: newShapeColour(props.colour), line: null, x: (1 - w) / 2, y: (1 - h) / 2, w, h };
    set({ pieces: [...pieces, p] });
    setSelected(p.id);
  };
  const toEnd = (id: string, back: boolean) => {
    const p = pieces.find((q) => q.id === id);
    if (!p) return;
    const rest = pieces.filter((q) => q.id !== id);
    set({ pieces: back ? [p, ...rest] : [...rest, p] });
  };
  // The brand's logo, a sixth of the frame high, in the middle.
  const addLogo = () => {
    const src = brandLogoSrc("primary");
    const aspect = brandLogoView(src, onWhite(props.colour))?.aspect ?? 2.5;
    const fa = frameWidth(props) / 1080;
    let h = 1 / 6;
    let w = (h * aspect) / fa;
    if (w > 0.45) (w = 0.45), (h = (w * fa) / aspect);
    let name = "logo";
    for (let i = 2; pieces.some((q) => q.name === name); i++) name = `logo-${i}`;
    const p: Piece = { id: newId(), name, kind: "picture", src, x: (1 - w) / 2, y: (1 - h) / 2, w, h };
    set({ pieces: [...pieces, p] });
    setSelected(p.id);
  };
  // A logo's box takes its new file's shape, about its middle, as tall.
  const setLogo = (p: Piece, src: string) => {
    const aspect = brandLogoView(src, onWhite(props.colour))?.aspect ?? p.w / p.h;
    const w = (p.h * aspect) / (frameWidth(props) / 1080);
    setPiece(p.id, { src, x: p.x + p.w / 2 - w / 2, w });
  };
  const addText = () => {
    const p: Piece = { id: newId(), name: `text-${pieces.filter((q) => q.kind === "text").length + 1}`, kind: "text", text: "Words", x: 0.35, y: 0.45, w: 0.3, h: 0.1 };
    set({ pieces: [...pieces, p] });
    setSelected(p.id);
  };
  // Words split into a piece per line, each where its line is drawn in the export: measured at
  // 1080p in the page's own fonts, so the lines stay put.
  const splitIntoLines = (p: Piece) => {
    const fw = frameWidth(props);
    const w = p.w * fw;
    const h = p.h * 1080;
    const t = pieceText(p, w, h, 1, props.textScale ?? 1, props.colour, sharedSizes(pieces, 1, props.textScale ?? 1, props.colour, fw)(p));
    const box = document.createElement("div");
    for (const [k, v] of Object.entries(t.style)) box.style.setProperty(k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), typeof v === "number" && k !== "fontWeight" && k !== "lineHeight" ? `${v}px` : String(v));
    Object.assign(box.style, { position: "absolute", left: "-100000px", top: "0", width: `${w}px`, height: `${h}px`, visibility: "hidden" });
    t.paras.forEach((x, i) => {
      const d = document.createElement("div");
      d.textContent = x || "\u00a0";
      if (i) d.style.marginTop = `${t.size * (p.paraGap ?? 0.3)}px`;
      box.appendChild(d);
    });
    document.body.appendChild(box);
    const tops = [...box.children].map((c) => (c as HTMLElement).offsetTop);
    box.remove();
    const next = splitLines(props, p.id, newId, tops);
    if (next) set(next);
  };
  // A new step for the picked piece, after everything else, with a place to drag if it has one.
  const addStep = (p: Piece, move: MoveId) => {
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;
    const step: Step = { id: newId(), piece: p.id, move, at: round(stepsEnd(props) ? stepsEnd(props) + 0.3 : 1) };
    if (move === "fall") step.to = { x: round(cx), y: round(Math.min(0.9, cy + 0.3)) };
    if (move === "move") step.to = { x: round(Math.min(0.9, cx + 0.15)), y: round(cy) };
    if (move === "fly-in") step.from = "left";
    if (move === "fly-out") step.to = "right";
    set({ steps: [...steps, step] });
  };

  // The frame: the picture, or a side panel (its own width, as high as the picture).
  const fw = frameWidth(props);
  const panel = props.layout === "panel";
  const u = frameW / fw;
  const footage = !panel && props.backdrop === "footage";
  const bg = footage || props.backgroundStyle === "solid" ? null : bgImageUrl("", props.colour, props.backgroundStyle);
  const nameTaken = (name: string, id: string) => pieces.some((p) => p.id !== id && p.name === name);

  const capOf = sharedSizes(pieces, u, props.textScale ?? 1, props.colour, fw);
  /** A piece drawn at its box (fractions of the frame), as it exports. */
  const drawPiece = (p: Piece, box: { x: number; y: number; w: number; h: number }) => {
    const w = box.w * frameW;
    const h = box.h * frameW * (1080 / fw);
    if (p.kind === "picture" && isBrandLogoSrc(p.src))
      return <BrandLogoPicture plain src={p.src} colour={props.colour} style={{ transform: p.flip ? "scaleX(-1)" : undefined, filter: pieceFilter(p, props.colour, u) }} />;
    if (p.kind === "picture" && p.src)
      return <img src={p.src} alt="" draggable={false} style={{ transform: p.flip ? "scaleX(-1)" : undefined, filter: pieceFilter(p, props.colour, u), ...cropView(p.crop) }} />;
    if (p.kind === "shape")
      return (
        <div style={{ position: "relative", width: "100%", height: "100%", filter: pieceFilter(p, props.colour, u) }}>
          <ShapeDrawing piece={p} w={w} h={h} u={u} textScale={props.textScale ?? 1} colour={props.colour} cap={capOf(p)} />
        </div>
      );
    const text = pieceText(p, w, h, u, props.textScale ?? 1, props.colour, capOf(p));
    return (
      <div className="layout-text" style={text.style}>
        {text.paras.map((t, i) => (
          <div key={i} style={{ marginTop: i ? text.size * (p.paraGap ?? 0.3) : 0 }}>{t || " "}</div>
        ))}
      </div>
    );
  };

  // The picked piece's steps that have a place: a faded copy there, and the way it goes.
  const marks = sel
    ? stepsOf(sel.id).flatMap((s) => {
        const places = stepPlaces(shownProps, s.id);
        if (!places) return [];
        const field: "from" | "to" | null = TRAVELS_IN.includes(s.move) || (IN_PLACE.includes(s.move) && s.from && typeof s.from === "object") ? "from" : ["move", "fall", "fly-out", "fall-out"].includes(s.move) ? "to" : null;
        const point = field === "from" ? places.from : places.to;
        if (!field || !point) return [];
        const travels = !IN_PLACE.includes(s.move);
        return [{ s, field, point, before: places.before, travels, fixed: s.move === "fall-out" }];
      })
    : [];

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body editor" onClick={(e) => e.stopPropagation()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => (e.preventDefault(), e.stopPropagation(), addPictures([...e.dataTransfer.files]))}>
        <div className="editor-head">
          <h2>Layout</h2>
          <button className="primary" onClick={onClose}>Done</button>
        </div>
        <p className="hint">
          Where each piece sits before anything moves: drag a piece to move it, or its corner to resize it. Faded pieces come in later. Pick a piece to see where its steps take it, and drag
          a faded copy to change where it starts or ends. Put an end down on top of another piece to land it onto that piece, so it follows if that piece moves. Drop pictures here to add them.
        </p>
        <div className="editor-main">
          <div className="editor-canvas">
            <div className="editor-img layout-outer" style={{ "--ar": panel ? 1.2 / (1080 / fw + 0.2) : 1.5385 } as React.CSSProperties} onPointerMove={move} onPointerUp={up} onPointerDown={() => setSelected(null)}>
              <div
                ref={(el) => {
                  frame.current = el;
                  if (el && Math.abs(el.clientWidth - frameW) > 1) setFrameW(el.clientWidth);
                }}
                className={`layout-stage${footage ? " footage" : ""}`}
                style={{ aspectRatio: `${fw} / 1080`, ...(footage ? {} : { background: colourById(props.colour).hex }) }}
              >
                <TintFilters hexes={pieceTints(pieces, props.colour)} />
                {/* On a panel, the background's right-hand part, as the Side panel shows it. */}
                {bg && <img className="layout-bg" src={bg} alt="" draggable={false} style={panel ? { left: "auto", right: 0, width: `${(1920 / fw) * 100}%` } : undefined} />}
                {showSlide && props.slideImage && <img className="layout-bg layout-slide" src={props.slideImage} alt="" draggable={false} />}
                {shownPieces.map((p) => (
                  <div
                    key={p.id}
                    className={`layout-piece${p.id === selected ? " sel" : ""}${picked.includes(p.id) || (sel?.link && p.link === sel.link && p.id !== selected) ? " also" : ""}${comesIn(p) ? " later" : ""}`}
                    style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.w * 100}%`, height: `${p.h * 100}%`, transform: p.rot ? `rotate(${p.rot}deg)` : undefined }}
                    onPointerDown={(e) => downPiece(e, p, "move")}
                  >
                    {drawPiece(p, p)}
                    {p.id === selected && <span className="co-tag">{p.name}</span>}
                    {p.id === selected && <span className="co-resize" onPointerDown={(e) => downPiece(e, p, "size")} />}
                  </div>
                ))}
                {sel && marks.length > 0 && (
                  <svg className="layout-paths" viewBox={`0 0 ${fw} 1080`} preserveAspectRatio="none">
                    {marks
                      .filter((m) => m.travels)
                      .map((m) => {
                        const [a, b] = m.field === "from" ? [m.point, m.before] : [m.before, m.point];
                        return <line key={m.s.id} x1={a.cx} y1={a.cy} x2={b.cx} y2={b.cy} />;
                      })}
                  </svg>
                )}
                {sel &&
                  marks.map((m) => {
                    const scale = m.before.s;
                    const box = { w: sel.w * scale, h: sel.h * scale };
                    const centre = { x: m.point.cx / fw, y: m.point.cy / 1080 };
                    return (
                      <div
                        key={m.s.id}
                        className={`layout-ghost${m.fixed ? " fixed" : ""}`}
                        title={m.fixed ? "Falls out of the frame" : `Drag to change where it ${m.field === "from" ? (m.travels ? "comes from" : "comes in") : "goes"}`}
                        style={{ left: `${(centre.x - box.w / 2) * 100}%`, top: `${(centre.y - box.h / 2) * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
                        onPointerDown={m.fixed ? (e) => e.stopPropagation() : (e) => downPoint(e, m.s, m.field, centre)}
                      >
                        {drawPiece(sel, { x: 0, y: 0, ...box })}
                        <span className="ghost-tag">
                          {MOVES[m.s.move].label} · {round(stepAt(m.s, props.itemTimes))}s
                        </span>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
          <div className="editor-side">
            <div className="layout-buttons">
              <label className="filebtn small">
                Add pictures…
                <input type="file" accept="image/*,.svg" multiple hidden onChange={(e) => (addPictures([...(e.target.files ?? [])]), (e.target.value = ""))} />
              </label>
              <button onClick={addText}>Add words</button>
              <button onClick={addLogo} title={brandHasLogo(brand, "primary") ? "The brand's logo, in the version for the colour" : "This brand has no logo yet: add one in Settings › Brands"}>Add the logo</button>
              <select value="" onChange={(e) => e.target.value && addShape(e.target.value as ShapeId)}>
                <option value="">Add a shape…</option>
                {ADDABLE.map(([s, label]) => (
                  <option key={s} value={s}>{label}</option>
                ))}
              </select>
              {props.slideImage && (
                <label className="check">
                  <input type="checkbox" checked={showSlide} onChange={(e) => setShowSlide(e.target.checked)} /> Show the slide behind
                </label>
              )}
            </div>
            {sel && (
              <div className="co-row sel">
                <label>Name</label>
                <input value={sel.name} onChange={(e) => setPiece(sel.id, { name: e.target.value.replace(/\s+/g, "-") })} />
                {nameTaken(sel.name, sel.id) && <p className="hint warn">Another piece has this name. Steps and the chatbot tell them apart by name.</p>}
                {sel.about && <p className="hint">From the deck: {sel.about}</p>}
                <div className="slot-buttons group-row">
                  {picked.length > 0 ? (
                    <button className="primary" onClick={group}>Group these {picked.length + 1}</button>
                  ) : sel.link ? (
                    <>
                      <span className="muted">In {sel.link}: they move and resize together.</span>
                      <button onClick={() => ungroup(sel.link!)}>Ungroup</button>
                    </>
                  ) : (
                    <span className="muted">Shift-click other pieces to group them with this one.</span>
                  )}
                </div>
                {sel.kind === "shape" && <ShapeColours piece={sel} onChange={(patch) => setPiece(sel.id, patch)} />}
                {sel.kind === "picture" && isBrandLogoSrc(sel.src) && <LogoFields src={sel.src} hasSecondary={brandHasLogo(brand, "secondary")} onChange={(src) => setLogo(sel, src)} />}
                {sel.kind === "picture" && !isBrandLogoSrc(sel.src) && <PictureColour piece={sel} colour={props.colour} onChange={(patch) => setPiece(sel.id, patch)} />}
                {sel.kind === "text" && <WordsColour piece={sel} colour={props.colour} onChange={(patch) => setPiece(sel.id, patch)} />}
                {sel.kind !== "text" && (
                  <label className="check">
                    <input type="checkbox" checked={!!sel.shadow} onChange={(e) => setPiece(sel.id, { shadow: e.target.checked })} /> Shadow round its shape
                  </label>
                )}
                {(sel.kind === "text" || sel.kind === "shape") && (
                  <>
                    <label>Words</label>
                    <textarea rows={3} value={sel.text ?? ""} onChange={(e) => setPiece(sel.id, { text: e.target.value })} />
                    <Slider label="Text size" value={sel.textSize ?? 1} min={0.4} max={2} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setPiece(sel.id, { textSize: v })} />
                    <label className="check">
                      <input type="checkbox" checked={!!sel.bold} onChange={(e) => setPiece(sel.id, { bold: e.target.checked })} /> Bold
                    </label>
                    {wordLines(sel).length > 1 && (
                      <div className="slot-buttons">
                        <button
                          onClick={() => splitIntoLines(sel)}
                          title="A piece for each paragraph, where it sits now and at the same size, so each can have steps of its own. Its steps go to every line, and an entrance comes one line after another. (For lines that only come in one after another, a step's One line at a time keeps them in one box.)"
                        >
                          Split into {wordLines(sel).length} lines
                        </button>
                      </div>
                    )}
                  </>
                )}
                <div className="slot-buttons">
                  <button onClick={() => restack(sel.id, 1)} disabled={pieces[pieces.length - 1]?.id === sel.id}>Forward</button>
                  <button onClick={() => restack(sel.id, -1)} disabled={pieces[0]?.id === sel.id}>Back</button>
                  <button title="Behind everything" onClick={() => toEnd(sel.id, true)} disabled={pieces[0]?.id === sel.id}>To the back</button>
                  <button title="In front of everything" onClick={() => toEnd(sel.id, false)} disabled={pieces[pieces.length - 1]?.id === sel.id}>To the front</button>
                  {sel.kind !== "text" && <button onClick={() => setPiece(sel.id, { flip: !sel.flip })}>Flip</button>}

                  <button className="danger" onClick={() => remove(sel.id)}>Delete</button>
                </div>
                <label>Its steps</label>
                {stepsOf(sel.id).length ? (
                  <div className="piece-steps">
                    {stepsOf(sel.id).map((s) => (
                      <div key={s.id}>
                        {round(stepAt(s, props.itemTimes))}s · {stepLabel(s, pieces).replace(/^[^:]*: /, "")}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="hint">None: it stays where it is.</p>
                )}
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) addStep(sel, e.target.value as MoveId);
                  }}
                >
                  <option value="">Add a step…</option>
                  {KINDS.map(([k, label]) => (
                    <optgroup key={k} label={label}>
                      {MOVE_IDS.filter((id) => MOVES[id].kind === k).map((id) => (
                        <option key={id} value={id}>{MOVES[id].label}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            )}
            <div className="co-list">
              {[...shownPieces].reverse().map((p) => (
                <div key={p.id} className={`co-row folded${p.id === selected ? " sel" : ""}`} onClick={() => setSelected(p.id)}>
                  <span className="co-summary">
                    {p.name}
                    <span className="muted"> · {p.kind === "text" ? "words" : p.kind === "shape" ? (p.text?.trim() ? "box with words" : "shape") : isBrandLogoSrc(p.src) ? "brand logo" : "picture"}{p.link ? `, ${p.link}` : ""}{comesIn(p) ? ", comes in later" : ""}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * A shape's colours: its fill, outline and words, each the deck's own until changed, from the
 * swatches, More… or a hex code (or none, for the fill and outline).
 */
const ShapeColours: React.FC<{ piece: Piece; onChange: (patch: Partial<Piece>) => void }> = ({ piece, onChange }) => {
  const [open, setOpen] = useState<"fill" | "line" | "textColour" | null>(null);
  const deck = piece.deckColours;
  const changed = !!deck && (["fill", "line", "textColour"] as const).some((k) => (piece[k] ?? null) !== (deck[k] ?? null));
  const hexOf = (c: string | null | undefined) => {
    const m = c?.match(/^#([0-9a-f]{6})$/i);
    if (m) return `#${m[1].toUpperCase()}`;
    const rgb = c?.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    return rgb ? `#${rgb.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, "0")).join("").toUpperCase()}` : "#FFFFFF";
  };
  const row = (key: "fill" | "line" | "textColour", label: string, canBeNone: boolean) => {
    const c = piece[key] ?? null;
    if (key === "textColour" && !piece.text?.trim()) return null;
    return (
      <div className="shape-colour">
        <label>{label}</label>
        <button className="swatch-button" onClick={() => setOpen(open === key ? null : key)}>
          <span className="swatch" style={{ background: c ?? "transparent" }} /> {c ? hexOf(c) : "None"}
        </button>
        {canBeNone && c && <button className="linkish" onClick={() => onChange({ [key]: null })}>None</button>}
        {open === key && <ColourPicker value={hexOf(c)} onChange={(h) => onChange({ [key]: h, ...(key === "line" && !piece.lineW ? { lineW: 2 } : {}) })} />}
      </div>
    );
  };
  return (
    <div className="shape-colours">
      {row("fill", "Fill", true)}
      {row("line", "Outline", true)}
      {piece.line && (
        <Slider label="Outline width" value={piece.lineW ?? 2} min={0.5} max={12} step={0.5} fmt={(v) => `${v}px`} onChange={(v) => onChange({ lineW: v })} />
      )}
      {row("textColour", "Words", false)}
      {changed && (
        <button onClick={() => onChange({ fill: deck?.fill ?? null, line: deck?.line ?? null, textColour: deck?.textColour })}>Back to the deck's colours</button>
      )}
    </div>
  );
};

/**
 * A picture's colour: its own, white (black on White), or any colour, for a picture with a
 * see-through background (an icon). A photo drawn in one colour is just a block.
 */
const PictureColour: React.FC<{ piece: Piece; colour: string; onChange: (patch: Partial<Piece>) => void }> = ({ piece, colour, onChange }) => {
  const t = piece.tint === undefined ? (piece.ink ? "ink" : null) : piece.tint;
  const mode = !t ? "own" : t === "ink" ? "ink" : "pick";
  return (
    <div className="shape-colours">
      <label title="For a picture with a see-through background, like an icon">Colour</label>
      <Segmented
        value={mode}
        options={[
          ["own", "Its own"],
          ["ink", colour === "white" ? "Black" : "White"],
          ["pick", "A colour"],
        ]}
        onChange={(v) => onChange({ ink: false, tint: v === "own" ? null : v === "ink" ? "ink" : mode === "pick" ? t : darkInk() })}
      />
      {mode === "pick" && <ColourPicker value={/^#[0-9a-f]{6}$/i.test(String(t)) ? String(t).toUpperCase() : darkInk()} onChange={(h) => onChange({ ink: false, tint: h })} />}
    </div>
  );
};

/** Words' colour: the graphic's own (white, or black on White), or any colour, for words on a light shape. */
const WordsColour: React.FC<{ piece: Piece; colour: string; onChange: (patch: Partial<Piece>) => void }> = ({ piece, colour, onChange }) => {
  const own = !piece.textColour;
  return (
    <div className="shape-colours">
      <label title="Words sit in the graphic's own colour. Change it for words on a light shape.">Colour</label>
      <Segmented
        value={own ? "own" : "pick"}
        options={[
          ["own", colour === "white" ? "Black" : "White"],
          ["pick", "A colour"],
        ]}
        onChange={(v) => onChange({ textColour: v === "own" ? undefined : (piece.textColour ?? darkInk()) })}
      />
      {!own && <ColourPicker value={/^#[0-9a-f]{6}$/i.test(piece.textColour ?? "") ? piece.textColour!.toUpperCase() : darkInk()} onChange={(h) => onChange({ textColour: h })} />}
    </div>
  );
};
