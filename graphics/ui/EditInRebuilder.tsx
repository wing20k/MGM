// Edit in Slide Rebuilder (plan-animation.md, C): makes a Slide Rebuilder copy of the graphic,
// with its pieces where they are and its timings as steps. The graphic stays as it was.
import React, { useMemo, useState } from "react";
import { canRebuild, type Measure, type Rebuildable, rebuildLeavesOut, rebuildLonger, rebuildOf, type SlideScene } from "../src/mgm/asRebuilt";
import type { Piece } from "../src/mgm/rebuilt";
import { fontSans } from "../src/mgm/shared";
import type { FullSlideProps } from "../src/mgm/templates";
import { remadeAt, remadePics, slidePlan } from "../src/mgm/templates";
import { isMapSrc } from "../src/mgm/mapSrc";
import { api, type Props } from "./api";
import { deckOfSlide } from "./remade";
import { type Scene, withDrawn } from "./rebuiltImport";
import { Tip } from "./controls";

/** A picture's size in pixels (null if it can't be read). */
const sizeOf = (src: string) =>
  new Promise<{ w: number; h: number } | null>((done) => {
    if (!src || isMapSrc(src)) return done(null);
    const img = new Image();
    img.onload = () => done({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => done(null);
    img.src = src;
  });
const sizesOf = (list: string[] | undefined) => Promise.all((list ?? []).map(sizeOf));

/** Words measured as the browser sets them, with the brand font, so the copy's words sit where the graphic's do. */
export const measured = async (): Promise<Measure> => {
  await document.fonts.ready;
  const g = document.createElement("canvas").getContext("2d")!;
  const font = (size: number, weight: number, italic?: boolean) => {
    g.font = `${italic ? "italic " : ""}${weight} ${size}px ${fontSans()}`;
  };
  return {
    lines: (text, width, size, weight, italic) => {
      font(size, weight, italic);
      let lines = 1;
      let line = "";
      for (const word of text.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (line && g.measureText(next).width > width) {
          lines++;
          line = word;
        } else line = next;
      }
      return lines;
    },
    width: (text, size, weight, italic) => {
      font(size, weight, italic);
      return g.measureText(text).width;
    },
  };
};

/**
 * A slide that came from a deck, taken apart into its words, shapes and pictures (2 Dec 2026), as the Slide Rebuilder's
 * own deck import does; null for one remade from its words, one not from a deck, or one whose deck has gone from
 * Recent decks (it comes across as its picture).
 */
const sceneOf = async (src: string): Promise<SlideScene | null> => {
  const d = deckOfSlide(src);
  if (!d) return null;
  try {
    const scene = await api<Scene>(`/api/pptx-scene?slide=${d.n}&deck=${encodeURIComponent(d.deck)}`, {});
    return scene.pieces.length ? { aspect: scene.aspect, pieces: scene.pieces.map(({ ref: _ref, ...q }) => q) } : null;
  } catch {
    return null;
  }
};

/** The copy of each graphic (exported for checking copies against their originals). */
export const copyOf = async (type: Rebuildable, props: Props): Promise<Props> => {
  const m = await measured();
  // A full-screen slide's: its slides, then the pictures beside each remade slide's words, slide by slide.
  const slides = type === "fullSlide" ? slidePlan(props as FullSlideProps).slides : [];
  const besideWords = slides.flatMap((_, i) => remadePics(remadeAt(props, i)).map((p) => p.src));
  const pictures = type === "sidePanel" ? props.panelImages : type === "pictures" ? props.pictures : type === "fullSlide" ? [...slides, ...besideWords] : [];
  const scenes = await Promise.all(slides.map((src, i) => (remadeAt(props, i) ? null : sceneOf(src))));
  const copy = rebuildOf(type, props, await sizesOf(pictures), m, scenes) as Props;
  // A taken-apart slide's pictures: their drawn part measured, as the Slide Rebuilder's import does.
  if (scenes.some(Boolean) && Array.isArray(copy.pieces)) copy.pieces = await withDrawn(copy.pieces as Piece[]);
  return copy;
};

export const EditInRebuilder: React.FC<{ type: string; props: Props; onCopy: (copy: Props) => void }> = ({ type, props, onCopy }) => {
  const [busy, setBusy] = useState(false);
  const longer = useMemo(() => (canRebuild(type) ? rebuildLonger(type, props) : null), [type, props]);
  if (!canRebuild(type)) return null;
  const left = rebuildLeavesOut(type, props);
  const copy = async () => {
    setBusy(true);
    try {
      onCopy(await copyOf(type, props));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="edit-in-rebuilder">
      <button onClick={copy} disabled={busy}>
        Edit in Slide Rebuilder…
      </button>{" "}
      <Tip text="Makes a Slide Rebuilder copy of this graphic: its words, pictures and background are pieces where they are now, and its timings are steps, for moves the graphic can't do. A slide from a deck in Recent decks comes across taken apart, its words, shapes and pictures each a piece. This graphic stays as it is, and changes to it later don't reach the copy." />
      {left.length > 0 && <p className="hint">Not copied: {left.join(", ")}.</p>}
      {longer && (
        <p className="hint">
          Its timings run past its end ({props.durationInSeconds}s), so the copy will be {longer}s and nothing is left out.
        </p>
      )}
    </div>
  );
};
