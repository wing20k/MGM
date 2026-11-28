// How a picture is drawn in the side panel, Pictures and the carousel. A photo is drawn
// as it is, with a shadow round its box. A see-through picture (an icon or a cut-out:
// `cutout`, measured in the app as it comes in, for the picture in `of`) has no box, so
// its shadow, if it has one, follows its shape; and it can be drawn all in one colour
// (`tint`: "ink" is white on the brand colours and black on White, or any colour).
// `size` shrinks any picture within its space. Older graphics have no looks, and draw
// as they always did.
import React from "react";
import { inkOf } from "./shared";

export type PictureLook = {
  of?: string; // the picture this was measured for: a new picture in the slot is measured again
  cutout?: boolean;
  tint?: string | null; // null: its own colours
  shadow?: boolean; // a see-through picture's shadow, round its shape
  size?: number; // 0.2–1 of its space
};

type Looks = (PictureLook | null | undefined)[] | null | undefined;

/** The look of picture `i` (`src`): its size always, the rest only if it was measured for this picture. */
export const lookAt = (looks: Looks, i: number, src: string): PictureLook => {
  const l = looks?.[i];
  if (!l) return {};
  return l.of && l.of !== src ? { size: l.size } : l;
};

export const lookSize = (l: PictureLook) => Math.min(1, Math.max(0.2, l.size ?? 1));

/** The one colour a see-through picture is drawn in, or null for its own colours. */
export const tintHex = (l: PictureLook, colour: string) => (!l.cutout || !l.tint ? null : l.tint === "ink" ? inkOf(colour) : l.tint);

const idOf = (hex: string) => `mgm-tint-${hex.replace(/[^0-9a-f]/gi, "")}`;
const channels = (hex: string) => {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h.slice(0, 6);
  return [0, 2, 4].map((k) => (parseInt(full.slice(k, k + 2), 16) || 0) / 255);
};

/**
 * The filters that draw a picture in one colour, keeping its shape and soft edges. Put it
 * once in a graphic that tints pictures; each picture then uses `cutoutFilter`.
 */
export const TintFilters: React.FC<{ hexes: (string | null)[] }> = ({ hexes }) => {
  const unique = [...new Set(hexes.filter((h): h is string => !!h))];
  if (!unique.length) return null;
  return (
    <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
      <defs>
        {unique.map((hex) => {
          const [r, g, b] = channels(hex);
          return (
            <filter key={hex} id={idOf(hex)} colorInterpolationFilters="sRGB">
              <feColorMatrix type="matrix" values={`0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 1 0`} />
            </filter>
          );
        })}
      </defs>
    </svg>
  );
};

/** The CSS filter that draws any picture in `hex` (TintFilters must hold it). */
export const tintUrl = (hex: string) => `url(#${idOf(hex)})`;

/** The CSS filter that tints a see-through picture (nothing for a photo or its own colours). */
export const tintFilter = (l: PictureLook, colour: string) => {
  const hex = tintHex(l, colour);
  return hex ? `url(#${idOf(hex)})` : undefined;
};

/** A see-through picture's shadow round its shape, if it has one. */
export const shapeShadow = (l: PictureLook, u: number) => (l.cutout && l.shadow ? `drop-shadow(0 ${8 * u}px ${16 * u}px rgba(0,0,0,0.4))` : undefined);

export const joinFilters = (...f: (string | undefined | false)[]) => f.filter(Boolean).join(" ") || undefined;
