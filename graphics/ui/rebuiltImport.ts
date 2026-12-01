// Pieces coming into a Rebuilt slide: a slide taken apart by the server
// (lib/slide-scene.mjs), or a picture dropped in. Places are fitted from the slide into
// the frame, and each picture's drawn part is measured so steps can land on it.
import { newId } from "./api";
import { MOVES, type MoveId, type Piece, type Step } from "../src/mgm/rebuilt";
import { isBrandLogoSrc } from "../src/mgm/logos";

type ScenePiece = Omit<Piece, "id"> & { ref: string };
type SceneStep = Omit<Step, "id" | "piece" | "to"> & { piece: string; to?: unknown };
export type Scene = { aspect: number; title: string; pieces: ScenePiece[]; steps: SceneStep[]; notes: string; skipped: { name: string; why: string }[] };

const FRAME = 16 / 9;

/** A place on the slide (fractions) → the same place in the frame, the slide fitted inside it. */
const fitter = (aspect: number) => {
  // A 4:3 slide sits in the middle with room either side; a wider one, with room above and below.
  const sx = aspect < FRAME ? aspect / FRAME : 1;
  const sy = aspect > FRAME ? FRAME / aspect : 1;
  return {
    box: <T extends { x: number; y: number; w: number; h: number }>(b: T): T => ({ ...b, x: (1 - sx) / 2 + b.x * sx, y: (1 - sy) / 2 + b.y * sy, w: b.w * sx, h: b.h * sy }),
    point: (p: { x: number; y: number }) => ({ x: (1 - sx) / 2 + p.x * sx, y: (1 - sy) / 2 + p.y * sy }),
  };
};

type Measured = { drawn: Piece["drawn"] | null; dark: boolean };
const drawnCache = new Map<string, Promise<Measured>>();

/**
 * The drawn part of a picture shown in a box of shape `aspect` (width ÷ height), as
 * fractions of the box (null if it fills it, like a photo, or can't be read); and whether
 * it's drawn in one dark or grey colour (an icon), which would be lost on a brand colour.
 */
export const measureDrawn = (url: string, aspect: number): Promise<Measured> => {
  const key = `${url}@${aspect.toFixed(3)}`;
  if (!drawnCache.has(key))
    drawnCache.set(
      key,
      new Promise((done) => {
        const img = new Image();
        img.onload = () => {
          const w = 240;
          const h = Math.max(8, Math.round(w / aspect));
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const g = c.getContext("2d", { willReadFrequently: true });
          if (!g) return done({ drawn: null, dark: false });
          g.drawImage(img, 0, 0, w, h);
          let data: Uint8ClampedArray;
          try {
            data = g.getImageData(0, 0, w, h).data;
          } catch {
            return done({ drawn: null, dark: false });
          }
          let l = w, t = h, r = -1, b = -1;
          let n = 0, light = 0, coloured = 0;
          for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4;
              if (data[i + 3] <= 24) continue;
              if (x < l) l = x;
              if (x > r) r = x;
              if (y < t) t = y;
              if (y > b) b = y;
              const max = Math.max(data[i], data[i + 1], data[i + 2]);
              const min = Math.min(data[i], data[i + 1], data[i + 2]);
              n++;
              if (max > 150) light++;
              if (max - min > 40) coloured++;
            }
          if (r < 0) return done({ drawn: null, dark: false });
          const box = { l: l / w, t: t / h, w: (r - l + 1) / w, h: (b - t + 1) / h };
          const full = box.w > 0.985 && box.h > 0.985;
          // An icon: see-through round it, with almost nothing light or coloured in it.
          done({ drawn: full ? null : box, dark: !full && light < n * 0.05 && coloured < n * 0.05 });
        };
        img.onerror = () => done({ drawn: null, dark: false });
        img.src = url;
      }),
    );
  return drawnCache.get(key)!;
};

/** With each picture's drawn part measured. */
export const withDrawn = async (pieces: Piece[]) =>
  Promise.all(
    pieces.map(async (p) => {
      if (p.kind !== "picture" || !p.src || p.drawn || isBrandLogoSrc(p.src)) return p;
      const { drawn, dark } = await measureDrawn(p.src, (p.w * 16) / (p.h * 9));
      return { ...p, ...(drawn ? { drawn } : {}), ...(dark ? { ink: true } : {}) };
    }),
  );

/** A taken-apart slide → the Rebuilt slide's pieces and steps, in the frame. */
export const sceneProps = async (scene: Scene, slideImage?: string) => {
  const fit = fitter(scene.aspect || FRAME);
  const ids = new Map<string, string>();
  const pieces: Piece[] = scene.pieces.map(({ ref, ...p }) => {
    const id = newId();
    ids.set(ref, id);
    return { ...fit.box(p), id } as Piece;
  });
  const steps: Step[] = scene.steps
    .filter((s) => ids.has(s.piece) && MOVES[s.move as MoveId])
    .map((s) => {
      const to = s.to && typeof s.to === "object" && "x" in (s.to as object) ? fit.point(s.to as { x: number; y: number }) : (s.to as Step["to"]);
      return { ...s, id: newId(), piece: ids.get(s.piece)!, ...(to ? { to } : {}) } as Step;
    });
  return { pieces: await withDrawn(pieces), steps, aspect: scene.aspect, notes: scene.notes, ...(slideImage ? { slideImage } : {}) };
};

/** A dropped picture as a new piece in the middle of the frame, a third of its height (or narrower). */
/** A dropped picture as a piece in the middle of the frame (`frameAspect`: its width over height; a side panel's is narrow). */
export const pictureAsPiece = async (url: string, name: string, existing: Piece[], frameAspect = 16 / 9): Promise<Piece> => {
  const size = await new Promise<{ w: number; h: number }>((done) => {
    const img = new Image();
    img.onload = () => done({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
    img.onerror = () => done({ w: 1, h: 1 });
    img.src = url;
  });
  const aspect = size.w / size.h;
  const most = frameAspect < 1 ? 0.8 : 0.45;
  let h = 1 / 3;
  let w = (h * aspect) / frameAspect;
  if (w > most) {
    w = most;
    h = (w * frameAspect) / aspect;
  }
  const base = name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "picture";
  let n = base;
  for (let i = 2; existing.some((p) => p.name === n); i++) n = `${base}-${i}`;
  const piece: Piece = { id: newId(), name: n, kind: "picture", src: url, x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  const { drawn, dark } = await measureDrawn(url, aspect);
  return { ...piece, ...(drawn ? { drawn } : {}), ...(dark ? { ink: true } : {}) };
};
