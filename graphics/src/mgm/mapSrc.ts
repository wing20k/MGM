// A map lives in a picture slot as a string, "map:{...}", in place of a picture's URL. So it
// moves and goes with its slot like any picture, and the slot lists need nothing new.

export type Bounds = [west: number, south: number, east: number, north: number];
export type MapFrame = "world" | Bounds;

// One view. `at` is when the camera arrives, in seconds from when the map appears; it
// travels for `move` seconds before that. `name` is only for the form.
export type MapAdjust = { zoom?: number; lon?: number; lat?: number };
// `adjust` is zooming and moving by hand from where `frame` puts the camera.
export type MapShot = { frame: MapFrame; at: number; move?: number; name?: string; adjust?: MapAdjust };

export type MapGroup = {
  areas: string[];
  colour: string;
  at: number;
  seconds?: number;
  reveal?: "all" | "country";
  until?: number | null;
  hatch?: boolean;
  outline?: boolean;
};

export type MapMark = {
  lon: number;
  lat: number;
  text: string;
  at: number;
  until?: number | null;
  // "pin": a dot with a line up to a box. "label": a box on the place.
  style: "pin" | "label";
  // The same choices as a callout's label. No colour of its own is white.
  colour?: string;
  look?: "solid" | "outline" | "glass" | "accent" | "pill";
  rounded?: boolean;
  lineEnd?: "dot" | "arrow" | "diamond" | "none";
  enter?: "rise" | "line" | "draw";
  bend?: boolean;
  textSize?: number;
  // Where the box sits from the place, moved by hand, in 1080p pixels. Absent is the usual spot.
  offset?: [number, number];
};

// A route: something travelling from one place to another, drawn from the map's own camera
// each frame (as pins are), so it stays on its places through a zoom. src/mgm/mapRoutes.tsx.
export type MapPlace = { lon: number; lat: number; name?: string };
export type MapTraveller = "plane" | "ship" | "train" | "car" | "dot" | "arrow" | "none";
export type MapRoute = {
  from: MapPlace;
  to: MapPlace;
  // Sets off at `at`, arrives `seconds` later; everything fades at `until`.
  at: number;
  seconds: number;
  until?: number | null;
  // "curve" (absent): bowed off the straight line by `bend` of its length, north (up) when
  // positive. "straight" on screen. "great": the great circle, the real shortest path.
  path?: "curve" | "straight" | "great";
  bend?: number;
  traveller?: MapTraveller;
  // Drawn behind the traveller as it goes. `stays` (absent: true) keeps it once it's arrived;
  // `parks` keeps the traveller there too, rather than fading it.
  line?: "solid" | "dashed" | "dotted" | "none";
  stays?: boolean;
  parks?: boolean;
  colour?: string;
  travellerColour?: string;
  // The line's thickness and the traveller's length, in 1080p pixels.
  width?: number;
  size?: number;
  // Eased in and out (absent: true), or at one speed.
  ease?: boolean;
};

export type MapAspect = "16:9" | "4:3" | "1:1" | "3:4";

export type MapSpec = {
  shots: MapShot[];
  groups: MapGroup[];
  marks: MapMark[];
  routes?: MapRoute[];
  aspect?: MapAspect;
  // Absent is the UK's. See maps/build-atlas.mjs and DECISIONS.
  borders?: string;
  others?: "shown" | "dim" | "hidden";
  // A colour with its strength (0-1), or one of the older names.
  land?: string;
  landOpacity?: number;
  // The lines between countries: absent picks one that shows up on the land.
  lines?: string;
  lineScale?: number;
  // "none" blends into what's behind it, with soft edges. A colour is a card with a shadow,
  // like a picture: a hex, or one of the older names.
  sea?: string;
  labelScale?: number;
  // Fractions trimmed off each side, for the whole sequence. What's left doesn't move within
  // the map, and the slot refits to the new shape, as a cropped picture does.
  trim?: MapTrim | null;
};

export type MapTrim = { t: number; r: number; b: number; l: number };

export const newMap = (): MapSpec => ({ shots: [{ frame: "world", at: 0, name: "World" }], groups: [], marks: [] });

const PREFIX = "map:";
const parsed = new Map<string, MapSpec | null>();

export const isMapSrc = (src: string | null | undefined): src is string => !!src && src.startsWith(`${PREFIX}{`);

export const mapToSrc = (spec: MapSpec) => `${PREFIX}${JSON.stringify(spec)}`;

export const mapFromSrc = (src: string): MapSpec | null => {
  if (!parsed.has(src)) {
    try {
      parsed.set(src, JSON.parse(src.slice(PREFIX.length)) as MapSpec);
    } catch {
      parsed.set(src, null);
    }
  }
  return parsed.get(src) ?? null;
};

// The size hooks are handed assetBase + src.
const srcOfUrl = (url: string) => {
  const at = url.indexOf(`${PREFIX}{`);
  return at < 0 ? null : url.slice(at);
};

const SHAPES: Record<MapAspect, number> = { "16:9": 16 / 9, "4:3": 4 / 3, "1:1": 1, "3:4": 3 / 4 };

/** A map's "picture size" for the layouts. Big, so it never counts as enlarged or low res. */
export const mapNaturalSize = (url: string): { w: number; h: number } | null => {
  const src = srcOfUrl(url);
  if (!src) return null;
  const spec = mapFromSrc(src);
  const k = spec?.trim ?? { t: 0, r: 0, b: 0, l: 0 };
  const shape = (SHAPES[spec?.aspect ?? "16:9"] * (1 - k.l - k.r)) / (1 - k.t - k.b);
  return { w: 3840, h: Math.round(3840 / shape) };
};

/** When everything on a map has happened, in seconds from when it appears. */
export const mapSeconds = (spec: MapSpec) =>
  Math.max(0, ...spec.shots.map((s) => s.at), ...spec.groups.map((g) => g.at + (g.seconds ?? 0.6)), ...spec.marks.map((m) => m.at + 0.4), ...(spec.routes ?? []).map((r) => r.at + r.seconds));

/** How long a slot holding this should stay up, with a moment to take in the end of it. */
export const mapHold = (src: string) => {
  const spec = mapFromSrc(src);
  return spec ? Math.ceil(mapSeconds(spec) + 2) : 0;
};

/** A see-through map has no edges for a shadow to follow. */
export const mapHasShadow = (src: string) => (mapFromSrc(src)?.sea ?? "none") !== "none";
