// A picture's look in the side panel, Pictures and the carousel (src/mgm/pictureLook.tsx).
// Each picture is measured as it comes in, however it came (a deck, a drop, a template):
// a see-through one is an icon or a cut-out, so it loses the box shadow; one drawn in a
// single dark colour (an Office icon) starts in white, as it would vanish on the brand
// colours, with no shadow; other cut-outs keep their colours and get a shadow round
// their shape. Photos are left as they are. The row's controls change any of it.
import React, { useEffect, useRef } from "react";
import { isMapSrc } from "../src/mgm/mapSrc";
import { lookAt, lookSize, type PictureLook } from "../src/mgm/pictureLook";
import { accentOf, onWhite } from "../src/mgm/shared";
import { ColourPicker } from "./ColourPicker";
import { Segmented, Slider } from "./controls";

type Measured = { cutout: boolean; dark: boolean };
const measured = new Map<string, Promise<Measured>>();

/** Whether a picture is see-through (more than a sliver of it), and drawn in one dark colour. */
export const measureCutout = (url: string): Promise<Measured> => {
  if (!measured.has(url))
    measured.set(
      url,
      new Promise((done) => {
        const no = { cutout: false, dark: false };
        const img = new Image();
        img.onload = () => {
          const aspect = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
          const w = 200;
          const h = Math.max(8, Math.round(w / aspect));
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const g = c.getContext("2d", { willReadFrequently: true });
          if (!g) return done(no);
          g.drawImage(img, 0, 0, w, h);
          let data: Uint8ClampedArray;
          try {
            data = g.getImageData(0, 0, w, h).data;
          } catch {
            return done(no);
          }
          let clear = 0, n = 0, light = 0, coloured = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] <= 24) {
              clear++;
              continue;
            }
            const max = Math.max(data[i], data[i + 1], data[i + 2]);
            const min = Math.min(data[i], data[i + 1], data[i + 2]);
            n++;
            if (max > 150) light++;
            if (max - min > 40) coloured++;
          }
          // Rounded corners alone are about 1%; a cut-out shows far more.
          const cutout = n > 0 && clear > data.length / 4 * 0.03;
          done({ cutout, dark: cutout && light < n * 0.05 && coloured < n * 0.05 });
        };
        img.onerror = () => done(no);
        img.src = url;
      }),
    );
  return measured.get(url)!;
};

type Looks = (PictureLook | null | undefined)[] | null | undefined;

/**
 * Measures each picture in `srcs` that hasn't been measured for its slot, and writes what
 * it found: see-through pictures get a look; photos only lose a look left by an earlier
 * picture in that slot (keeping its size).
 */
export const useMeasuredLooks = (srcs: string[], looks: Looks, write: (next: (PictureLook | null)[]) => void) => {
  const latest = useRef({ srcs, looks, write });
  latest.current = { srcs, looks, write };
  const key = srcs.join("\n");
  useEffect(() => {
    let live = true;
    const todo = srcs.map((src, i) => (!isMapSrc(src) && looks?.[i]?.of !== src ? i : -1)).filter((i) => i >= 0);
    if (!todo.length) return;
    Promise.all(todo.map((i) => measureCutout(srcs[i]))).then((found) => {
      if (!live) return;
      const now = latest.current;
      if (now.srcs.join("\n") !== key) return;
      const next = now.srcs.map((_, i) => now.looks?.[i] ?? null);
      let changed = false;
      todo.forEach((i, k) => {
        const src = now.srcs[i];
        const old = next[i];
        if (old?.of === src) return;
        const m = found[k];
        const kept = old?.size != null ? { size: old.size } : {};
        if (m.cutout) next[i] = { ...kept, of: src, cutout: true, tint: m.dark ? "ink" : null, shadow: !m.dark };
        else if (old) next[i] = Object.keys(kept).length ? kept : null;
        else return;
        changed = true;
      });
      if (changed) now.write(next);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
};

/**
 * The chart's picture: measured like the others, with its colour here; its size and
 * shadow are the chart's own (`imageScale`, `noShadow`), so a dark icon starts without one.
 */
export const ChartPictureLook: React.FC<{ src?: string; look?: PictureLook | null; colour: string; update: (patch: { imageLook?: PictureLook | null; noShadow?: boolean }) => void }> = ({
  src,
  look,
  colour,
  update,
}) => {
  const srcs = src ? [src] : [];
  useMeasuredLooks(srcs, [look], ([next]) => update({ imageLook: next, ...(next?.cutout ? { noShadow: !next.shadow } : {}) }));
  if (!src) return null;
  return <PictureLookControls src={src} look={lookAt([look], 0, src)} colour={colour} onChange={(l) => update({ imageLook: l })} colourOnly />;
};

/** What its row's line says about its look. */
export const lookFact = (l: PictureLook, colour: string) =>
  [l.cutout && (l.tint === "ink" ? (onWhite(colour) ? "In black" : "In white") : l.tint ? "In one colour" : "Cut-out"), lookSize(l) < 1 && `${Math.round(lookSize(l) * 100)}% size`].filter(Boolean).join(" · ") || false;

/** A picture's look, on its row: size for any picture; colour and shadow for a see-through one. */
export const PictureLookControls: React.FC<{ src: string; look: PictureLook; colour: string; onChange: (l: PictureLook) => void; colourOnly?: boolean }> = ({
  src,
  look,
  colour,
  onChange,
  colourOnly,
}) => {
  if (isMapSrc(src)) return null;
  const tint = look.tint ?? null;
  const mode = !tint ? "own" : tint === "ink" ? "ink" : "pick";
  return (
    <>
      {!colourOnly && <Slider label="Size in its space" value={lookSize(look)} min={0.2} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => onChange({ ...look, size: v >= 1 ? undefined : v })} />}
      {look.cutout && (
        <>
          <label title="It's see-through round its shape (an icon or a cut-out), so it can be drawn in one colour.">Colour</label>
          <Segmented
            value={mode}
            options={[
              ["own", "Its own"],
              ["ink", onWhite(colour) ? "Black" : "White"],
              ["pick", "A colour"],
            ]}
            onChange={(v) => onChange({ ...look, tint: v === "own" ? null : v === "ink" ? "ink" : mode === "pick" ? tint : accentOf(colour) })}
          />
          {mode === "pick" && <ColourPicker value={tint!} onChange={(hex) => onChange({ ...look, tint: hex })} />}
          {!colourOnly && <label className="check">
            <input type="checkbox" checked={!!look.shadow} onChange={(e) => onChange({ ...look, shadow: e.target.checked })} /> Shadow round its shape
          </label>}
        </>
      )}
    </>
  );
};
