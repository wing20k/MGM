// Picture quality: how much an image is enlarged in a 1080p export, from its own
// pixels (after any crop) to the size it's shown at, including any slow zoom. An
// image enlarged more than SOFT may look soft; more than BLURRY, blurry. Uses the
// templates' own sizes (the full-screen slide area, the carousel's centre image).
import { carouselLayout, type CarouselProps } from "./carousel";
import { clipLayout, type ClipProps } from "./clipCard";
import { chartPictureEnlargements, type ChartProps, chartSpecs } from "./chart";
import { picturesLayout, type PicturesProps } from "./pictures";
import { MOVE_MIN, panelImageSlot, type SidePanelProps, type SlideMove, slideCaption } from "./templates";

export type Size = { w: number; h: number };
type Crop = { t: number; r: number; b: number; l: number } | null | undefined;

export const SOFT = 1.25;
export const BLURRY = 2;

// The full-screen area at 1080p, as LayoutFrame and the slide template use it.
const AREA = { width: 1920 * 0.835, height: 1080 * 0.828, u: 1 };

/** A drawing (SVG) is sharp at any size, so it's never enlarged. */
export const sharp = (src: string | undefined) => /\.svg$/i.test(src ?? "");

const ownSize = (nat: Size, crop: Crop) => {
  const k = crop ?? { t: 0, r: 0, b: 0, l: 0 };
  return { w: nat.w * (1 - k.l - k.r), h: nat.h * (1 - k.t - k.b) };
};

/**
 * A full-screen slide image: fitted to the slide area (less a caption's strip), then
 * any slow zoom (up to 12%), or for start → end boxes the smaller box filling the slide.
 */
export const slideEnlargement = (nat: Size, crop: Crop, zoom: string | null | undefined, seconds: number, captioned = false, textScale = 1, move?: SlideMove | null, captionSize = 1) => {
  const own = ownSize(nat, crop);
  const fit = Math.min(AREA.width / own.w, (AREA.height - (captioned ? slideCaption(1, textScale, captionSize).h : 0)) / own.h);
  if (zoom === "boxes") return move ? fit / Math.max(MOVE_MIN, Math.min(1, move.from.s, move.to.s)) : fit;
  return fit * (zoom && zoom !== "off" ? 1 + Math.min(0.12, 0.012 * seconds) : 1);
};

/** Each carousel image in the centre, with the slow zoom (8%) if it's on. */
export const carouselEnlargements = (p: CarouselProps, natural: (Size | null)[]) => {
  const { boxes } = carouselLayout(p, natural, AREA);
  return boxes.map((b, i) => {
    const nat = natural[i];
    return nat && !sharp(p.images?.[i]) ? (b.w / ownSize(nat, p.crops?.[i]).w) * (p.slowZoom ? 1.08 : 1) : null;
  });
};

/** Each picture side by side, at the size the row gives it. */
export const picturesEnlargements = (p: PicturesProps, natural: (Size | null)[]) => {
  const { boxes, crops } = picturesLayout(p, natural, AREA);
  return boxes.map((b, i) => {
    const nat = natural[i];
    return nat && !sharp(p.pictures?.[i]) ? b.w / ownSize(nat, crops[i]).w : null;
  });
};

/** A clip card's picture, at the size it's given. */
export const clipEnlargement = (p: ClipProps, natural: Size | null) => {
  const { pic, src } = clipLayout(p, natural, AREA);
  return pic && natural && !sharp(src) ? pic.w / ownSize(natural, p.crops?.[0]).w : null;
};

/** Each picture in a chart's panels (null for other panels), with its slow zoom if it's on. */
export const chartEnlargements = (p: ChartProps, natural: (Size | null)[]) => {
  const specs = chartSpecs(p);
  return chartPictureEnlargements(p, natural, AREA).map((f, i) =>
    f === null || sharp(specs[i].image) ? null : f * (specs[i].slowZoom && specs[i].slowZoom !== "off" ? 1 + Math.min(0.12, 0.012 * p.durationInSeconds) : 1),
  );
};

/** Each side panel image, fitted to the spot the images share. */
export const panelEnlargements = (p: SidePanelProps, natural: (Size | null)[]) => panelImageSlot(p, natural, 1920, 1080)?.boxes.map((b, i) => (sharp(p.panelImages?.[i]) ? null : (b?.f ?? null))) ?? [];
