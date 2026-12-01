// A map, drawn from the frame number like everything else: its shots move the camera, its
// groups colour areas in, and its pins and labels sit on real places. It goes in any picture
// slot (see mapSrc.ts). Shapes are Natural Earth, built by maps/build-atlas.mjs.
import { RouteDraw } from "./mapRoutes";
import { geoAzimuthalEqualArea, geoAzimuthalEqualAreaRaw, geoNaturalEarth1, geoNaturalEarth1Raw, geoPath, geoProjectionMutator, type GeoPermissibleObjects } from "d3-geo";
import React, { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender, getRemotionEnvironment, interpolate } from "../engine/index";
import { feature as topoFeature, merge as topoMerge } from "topojson-client";
import { type Bounds, type MapAdjust, type MapMark, mapFromSrc, type MapShot, type MapSpec } from "./mapSrc";
import { type Callout, CalloutLayer, LABEL_TEXT_SIZE } from "./callouts";
import { EASE_IN_OUT, fontSans } from "./shared";

type Props = { id: string; name: string; b: Bounds; m: Bounds; continent?: string; subregion?: string; view?: string; a3?: string; group?: string | null };
type Feature = GeoJSON.Feature<GeoJSON.MultiPolygon, Props>;
type Atlas = { countries: Feature[]; nations: Feature[] };
type Topology = any;

/* ---------------- data ---------------- */

const store: {
  low?: Atlas;
  high?: Atlas;
  regions?: { topo: Topology; byId: Map<string, Feature> };
  views?: { deltas: Record<string, { remove: string[] }>; shapes: Feature[] };
} = {};
const fetching = new Map<string, Promise<void>>();

const features = (topo: Topology, key: string) => (topoFeature(topo, topo.objects[key]) as any).features as Feature[];
const parseAtlas = (topo: Topology): Atlas => ({ countries: features(topo, "countries"), nations: features(topo, "nations") });

const LOADERS: Record<string, (json: any) => void> = {
  "atlas-low": (j) => (store.low = parseAtlas(j)),
  "atlas-high": (j) => (store.high = parseAtlas(j)),
  regions: (j) => (store.regions = { topo: j, byId: new Map(features(j, "regions").map((f) => [f.properties.id, f])) }),
  viewpoints: (j) => (store.views = { deltas: j.deltas, shapes: features(j.shapes, "changed") }),
};

const load = (assetBase: string, name: string) => {
  if (!fetching.has(name)) {
    fetching.set(
      name,
      fetch(`${assetBase}/maps/${name}.json`)
        .then((r) => {
          if (!r.ok) throw new Error(`Map data ${name}: ${r.status}`);
          return r.json();
        })
        .then((j) => LOADERS[name](j))
        // A failure isn't kept, so the next map to ask tries again.
        .catch((e) => {
          fetching.delete(name);
          throw e;
        }),
    );
  }
  return fetching.get(name)!;
};

const filesFor = (spec: MapSpec | null) => {
  const files = ["atlas-low", "atlas-high"];
  if (spec?.groups.some((g) => g.areas.some((a) => a.startsWith("R:") || a.startsWith("G:")))) files.push("regions");
  if (spec?.borders) files.push("viewpoints");
  return files;
};

const loaded = (name: string) => ({ "atlas-low": store.low, "atlas-high": store.high, regions: store.regions, viewpoints: store.views })[name] !== undefined;

/**
 * Whether the map data this map needs is in; the render waits until it is. In the app, a
 * failure says why and keeps trying, so the map appears once the server is back.
 */
export const useMapStatus = (assetBase: string, spec: MapSpec | null) => {
  const files = filesFor(spec);
  const key = files.join();
  const [, redraw] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const missing = () => files.some((f) => !loaded(f));
  const [handle] = useState(() => (getRemotionEnvironment().isRendering && missing() ? delayRender("Loading map data") : null));
  useEffect(() => {
    let live = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      if (handle !== null) continueRender(handle);
      if (live) {
        setProblem(null);
        redraw((n) => n + 1);
      }
    };
    if (!missing()) {
      setProblem(null);
      return void (handle !== null && continueRender(handle));
    }
    Promise.all(files.map((f) => load(assetBase, f)))
      .then(done)
      .catch((e) => {
        if (getRemotionEnvironment().isRendering) return cancelRender(e);
        if (!live) return;
        setProblem(e instanceof Error ? e.message : String(e));
        again = setTimeout(() => setAttempt((n) => n + 1), 2000);
      });
    return () => {
      live = false;
      clearTimeout(again);
    };
    // Runs again when this map needs other files, and to try again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetBase, key, handle, attempt]);
  return { ready: !missing(), problem };
};

export const useMapReady = (assetBase: string, spec: MapSpec | null) => useMapStatus(assetBase, spec).ready;

const viewCache = new Map<string, Feature[]>();

/** The countries on this viewpoint's borders: the UK's, with what it changes swapped in. */
const countriesFor = (detail: "low" | "high", view: string | undefined) => {
  const atlas = (detail === "low" ? store.low : store.high)!;
  if (!view || !store.views?.deltas[view]) return atlas.countries;
  const key = `${detail}|${view}`;
  if (!viewCache.has(key)) {
    const swapped = store.views.shapes.filter((f) => f.properties.view === view);
    const gone = new Set([...store.views.deltas[view].remove, ...swapped.map((f) => f.properties.id)]);
    viewCache.set(key, [...atlas.countries.filter((f) => !gone.has(f.properties.id)), ...swapped]);
  }
  return viewCache.get(key)!;
};

const mergedRegions = new Map<string, Feature | null>();

/** A named region (Galicia) is its provinces joined into one shape. */
const regionGroup = (id: string): Feature | null => {
  if (!store.regions) return null;
  if (!mergedRegions.has(id)) {
    const [, a3, name] = id.split(":");
    const { topo } = store.regions;
    const parts = topo.objects.regions.geometries.filter((g: any) => g.properties.a3 === a3 && g.properties.group === name);
    if (!parts.length) mergedRegions.set(id, null);
    else {
      const boxes: Bounds[] = parts.map((g: any) => g.properties.b);
      const b: Bounds = [Math.min(...boxes.map((x) => x[0])), Math.min(...boxes.map((x) => x[1])), Math.max(...boxes.map((x) => x[2])), Math.max(...boxes.map((x) => x[3]))];
      mergedRegions.set(id, { type: "Feature", geometry: topoMerge(topo, parts) as GeoJSON.MultiPolygon, properties: { id, name, b, m: b } });
    }
  }
  return mergedRegions.get(id) ?? null;
};

const findArea = (id: string, list: Feature[], detail: "low" | "high"): Feature | null => {
  if (id.startsWith("G:")) return regionGroup(id);
  if (id.startsWith("R:")) return store.regions?.byId.get(id) ?? null;
  const atlas = (detail === "low" ? store.low : store.high)!;
  return list.find((f) => f.properties.id === id) ?? atlas.nations.find((f) => f.properties.id === id) ?? null;
};

/* ---------------- camera ---------------- */

// The projection blends from a whole-world shape to one that keeps close-ups undistorted,
// so a zoom never jumps between two maps.
const blended: (t: number) => any = geoProjectionMutator(((t: number) => (x: number, y: number) => {
  const a = geoNaturalEarth1Raw(x, y);
  const b = geoAzimuthalEqualAreaRaw(x, y);
  const bx = Number.isFinite(b[0]) ? b[0] : a[0];
  const by = Number.isFinite(b[1]) ? b[1] : a[1];
  return [a[0] * (1 - t) + bx * t, a[1] * (1 - t) + by * t];
}) as any) as any;

type Camera = { lon: number; lat: number; scale: number; t: number };

const edge = ([w, s, e, n]: Bounds): GeoPermissibleObjects => {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 20; i++) pts.push([w + ((e - w) * i) / 20, s]);
  for (let i = 0; i <= 20; i++) pts.push([e, s + ((n - s) * i) / 20]);
  for (let i = 0; i <= 20; i++) pts.push([e - ((e - w) * i) / 20, n]);
  for (let i = 0; i <= 20; i++) pts.push([w, n - ((n - s) * i) / 20]);
  return { type: "LineString", coordinates: pts };
};

const cameraFor = (shot: MapShot, width: number, height: number): Camera => {
  const { frame, adjust } = shot;
  let c: Camera;
  if (frame === "world") {
    const fitted = geoNaturalEarth1().rotate([-10, 0]).fitSize([width, height], edge([-169.9, -56, 189.9, 84]));
    c = { lon: 10, lat: 14, scale: fitted.scale(), t: 0 };
  } else {
    const lon = (frame[0] + frame[2]) / 2;
    const lat = (frame[1] + frame[3]) / 2;
    const fitted = geoAzimuthalEqualArea().rotate([-lon, -lat]).fitSize([width, height], edge(frame));
    c = { lon, lat, scale: fitted.scale(), t: 1 };
  }
  if (!adjust) return c;
  return { ...c, scale: c.scale * (adjust.zoom ?? 1), lon: c.lon + (adjust.lon ?? 0), lat: Math.max(-85, Math.min(85, c.lat + (adjust.lat ?? 0))) };
};

const MAX_PX_PER_DEGREE = 3000; // at 1600 wide: past this there's no more detail to see

/** The adjustment that drags a view's map by this many pixels. */
export const adjustPanned = (shot: MapShot, dx: number, dy: number, width: number, height: number): MapAdjust => {
  const c = cameraFor(shot, width, height);
  const per = (c.scale * Math.PI) / 180;
  const a = shot.adjust ?? {};
  return { ...a, lon: (a.lon ?? 0) - dx / (per * Math.max(0.15, Math.cos((c.lat * Math.PI) / 180))), lat: (a.lat ?? 0) + dy / per };
};

/** The adjustment that zooms a view by a factor, keeping the point under (x, y) where it is. */
export const adjustZoomed = (shot: MapShot, factor: number, x: number, y: number, width: number, height: number): MapAdjust => {
  const c = cameraFor(shot, width, height);
  const room = (MAX_PX_PER_DEGREE * width) / 1600 / ((c.scale * Math.PI) / 180);
  const f = Math.max(0.5 / (shot.frame === "world" ? (shot.adjust?.zoom ?? 1) : 1e9), Math.min(room, factor));
  const a = shot.adjust ?? {};
  const moved = adjustPanned(shot, (x - width / 2) * (1 - 1 / f) * -1, (y - height / 2) * (1 - 1 / f) * -1, width, height);
  return { ...moved, zoom: (a.zoom ?? 1) * f };
};

/** Which view is on screen at a moment, or the one the camera is heading to. */
export const viewAt = (shots: MapShot[], seconds: number) => {
  for (let i = 1; i < shots.length; i++) if (seconds < shots[i].at) return seconds > shots[i].at - (shots[i].move ?? 2) ? i : i - 1;
  return shots.length - 1;
};


const cameraAt = (shots: MapShot[], seconds: number, width: number, height: number): Camera => {
  const cams = shots.map((s) => cameraFor(s, width, height));
  for (let i = 1; i < shots.length; i++) {
    const end = shots[i].at;
    const start = end - (shots[i].move ?? 2);
    if (seconds >= end) continue;
    if (seconds <= start) return cams[i - 1];
    const e = EASE_IN_OUT((seconds - start) / (end - start));
    const [a, b] = [cams[i - 1], cams[i]];
    const scale = Math.exp(Math.log(a.scale) * (1 - e) + Math.log(b.scale) * e);
    // Holding one spot still on screen while the scale changes reads as a true zoom.
    const zooming = Math.abs(Math.log(b.scale / a.scale)) > 0.05;
    const p = zooming ? (1 / scale - 1 / b.scale) / (1 / a.scale - 1 / b.scale) : 1 - e;
    return { lon: b.lon + (a.lon - b.lon) * p, lat: b.lat + (a.lat - b.lat) * p, scale, t: a.t + (b.t - a.t) * e };
  }
  return cams[cams.length - 1];
};

const projectionFor = (c: Camera, width: number, height: number) => {
  const p = blended(c.t).rotate([-c.lon, -c.lat * c.t]).scale(c.scale).translate([0, 0]).precision(0.7);
  const centre = p([c.lon, c.lat]) ?? [0, 0];
  return p.translate([width / 2 - centre[0], height / 2 - centre[1]]).clipExtent([[-8, -8], [width + 8, height + 8]]);
};

/** The place under a point on the map, when the camera is at rest on a view (else null). */
export const placeAtPoint = (spec: MapSpec, seconds: number, width: number, height: number, x: number, y: number): [number, number] | null => {
  const c = cameraAt(spec.shots, seconds, width, height);
  if (c.t !== 0 && c.t !== 1) return null;
  const moving = projectionFor(c, width, height);
  const flat = (c.t === 0 ? geoNaturalEarth1().rotate([-c.lon, 0]) : geoAzimuthalEqualArea().rotate([-c.lon, -c.lat])).scale(c.scale).translate(moving.translate());
  return flat.invert?.([x, y]) ?? null;
};

/** Where a place is on the map at a moment. */
export const pointOfPlace = (spec: MapSpec, seconds: number, width: number, height: number, lon: number, lat: number): [number, number] | null =>
  projectionFor(cameraAt(spec.shots, seconds, width, height), width, height)([lon, lat]) ?? null;

const pxPerDegree = (c: Camera) => (c.scale * Math.PI) / 180;

// Skips shapes that can't be on screen, which is most of them in a close-up.
const onScreen = (f: Feature, c: Camera, width: number, height: number) => {
  const per = pxPerDegree(c);
  if (per * 1600 < width * 25) return true;
  const [w, s, e, n] = f.properties.b;
  const halfLat = (height / 2 / per) * 1.4;
  const halfLon = (width / 2 / per / Math.max(0.15, Math.cos((c.lat * Math.PI) / 180))) * 1.4;
  return !(e < c.lon - halfLon || w > c.lon + halfLon || n < c.lat - halfLat || s > c.lat + halfLat);
};

/* ---------------- drawing ---------------- */

const OLD_LAND: Record<string, { fill: string; opacity: number }> = {
  soft: { fill: "#ffffff", opacity: 0.28 },
  grey: { fill: "#c7d1d6", opacity: 1 },
  dark: { fill: "#2b3350", opacity: 1 },
};

const luminance = (hex: string) => {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
};

/** Land's colour and strength, and lines that show up on it unless some are chosen. */
export const landOf = (spec: MapSpec) => {
  const named = OLD_LAND[spec.land ?? "soft"];
  const fill = named?.fill ?? spec.land!;
  const opacity = spec.landOpacity ?? named?.opacity ?? 1;
  // See-through land sits on whatever's behind it, which is usually dark: light lines. Solid
  // and light, white lines would vanish (and did on grey), so darker ones.
  const auto = opacity < 0.7 || luminance(fill) < 130 ? "rgba(255,255,255,0.7)" : "rgba(30,40,55,0.55)";
  return { fill, opacity, line: spec.lines ?? auto };
};

const OLD_SEAS: Record<string, string> = { white: "#ffffff", pale: "#dce6ec", dark: "#000037" }; // leak-check: allow (old graphics)
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const alphaBetween = (s: number, at: number, seconds: number, until?: number | null) => {
  const inn = interpolate(s, [at, at + Math.max(seconds, 0.001)], [0, 1], clamp);
  return until === undefined || until === null ? inn : inn * interpolate(s, [until, until + 0.5], [1, 0], clamp);
};

const markSize = (mark: MapMark, scale: number) => (mark.textSize ?? LABEL_TEXT_SIZE) * scale;

/** Where a mark's box sits from its place, at u = 1. */
export const markOffset = (mark: MapMark, scale: number): [number, number] => {
  if (mark.offset) return mark.offset;
  if (mark.style === "label") return [0, 0];
  const size = markSize(mark, scale);
  return [0, -(size * 2.6 + (size * 1.2 + (24 * size) / LABEL_TEXT_SIZE) / 2)];
};

type MarkPart = "dot" | "box";

const widths = new Map<string, number>();
let measurer: CanvasRenderingContext2D | null = null;
const textWidth = (text: string, px: number) => {
  const family = fontSans();
  const loaded = typeof document === "undefined" || !document.fonts || document.fonts.status === "loaded";
  const key = `${family}|${px}|${text}`;
  const cached = loaded ? widths.get(key) : undefined;
  if (cached !== undefined) return cached;
  measurer ??= document.createElement("canvas").getContext("2d");
  if (measurer) measurer.font = `600 ${px}px ${family}`;
  const w = measurer ? measurer.measureText(text).width : text.length * px * 0.56;
  if (loaded) widths.set(key, w);
  return w;
};

/** A mark's box, sized to its words, in map pixels. */
const markBox = (m: MapMark, x: number, y: number, u: number, scale: number) => {
  const size = markSize(m, scale);
  const k = size / LABEL_TEXT_SIZE;
  const look = m.look ?? "solid";
  const across = (look === "pill" ? 56 : 40) * k + (look === "accent" ? 9 * k : 0);
  const w = (textWidth(m.text, size * u) + across * u) * 1.03;
  const h = (size * 1.2 + 24 * k) * u;
  const [ox, oy] = markOffset(m, scale);
  return { cx: x + ox * u, cy: y + oy * u, w, h };
};

/**
 * Pins and labels are callouts: each frame they're worked out afresh from where their place
 * is on the map, so they look and come in as callouts do, and stay on the place in a zoom.
 */
const markCallouts = (spec: MapSpec, seconds: number, width: number, height: number, u: number, projection: (p: [number, number]) => [number, number] | null) =>
  spec.marks.flatMap((m, i): Callout[] => {
    const xy = projection([m.lon, m.lat]);
    if (!xy || !m.text) return [];
    const { cx, cy, w, h } = markBox(m, xy[0], xy[1], u, spec.labelScale ?? 1);
    return [{
      id: `mark${i}`,
      slide: 0,
      kind: "label",
      x: (cx - w / 2) / width,
      y: (cy - h / 2) / height,
      w: w / width,
      h: h / height,
      start: m.at,
      // Stays until it's told to go. Its own fade fits inside the time it's given.
      length: m.until != null ? Math.max(0.5, m.until + 0.45 - m.at) : Math.max(1e4, seconds + 1e4),
      text: m.text,
      textSize: markSize(m, spec.labelScale ?? 1),
      pointer: m.style === "pin" ? { x: xy[0] / width, y: xy[1] / height } : undefined,
      colour: m.colour,
      look: m.look,
      rounded: m.rounded,
      lineEnd: m.lineEnd,
      enter: m.enter,
      bend: m.bend,
    }];
  });

let nextId = 0;

/** The map at a moment. Needs its data loaded (useMapReady). */
export const MapDraw: React.FC<{ spec: MapSpec; seconds: number; width: number; height: number; u: number; style?: React.CSSProperties; untrimmed?: boolean; onMarkDown?: (i: number, part: MarkPart, e: React.PointerEvent) => void }> = ({ spec, seconds, width, height, u, style, untrimmed, onMarkDown }) => {
  const [id] = useState(() => `map${nextId++}`);
  const cam = cameraAt(spec.shots, seconds, width, height);
  const projection = projectionFor(cam, width, height);
  const path = geoPath(projection);
  // Below this, a full-detail coast is finer than a pixel and only costs time.
  const detail = pxPerDegree(cam) < (14 * width) / 1920 ? "low" : "high";
  const countries = countriesFor(detail, spec.borders);
  const visible = (f: Feature) => onScreen(f, cam, width, height);
  const hairline = (0.7 + Math.min(0.8, pxPerDegree(cam) / 200)) * Math.max(u, 0.6);
  const land = landOf(spec);
  const lineWidth = hairline * (spec.lineScale ?? 1);
  const others = spec.others ?? "shown";
  const sea = !spec.sea || spec.sea === "none" ? undefined : (OLD_SEAS[spec.sea] ?? spec.sea);
  // Trimmed, it draws the same map and shows part of it, so nothing inside moves.
  const k = (!untrimmed && spec.trim) || { t: 0, r: 0, b: 0, l: 0 };
  const shownW = width * (1 - k.l - k.r);
  const shownH = height * (1 - k.t - k.b);
  return (
    <svg viewBox={`${width * k.l} ${height * k.t} ${shownW} ${shownH}`} width={shownW} height={shownH} style={{ display: "block", ...style }}>
      <defs>
        {spec.groups.map((g, i) =>
          g.hatch ? (
            <pattern key={i} id={`${id}-hatch-${i}`} width={9 * u} height={9 * u} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={9 * u} height={9 * u} fill={g.colour} fillOpacity={0.35} />
              <rect width={4 * u} height={9 * u} fill={g.colour} />
            </pattern>
          ) : null,
        )}
      </defs>
      {sea && <rect width={width} height={height} fill={sea} />}
      {others !== "hidden" && (
        <g opacity={others === "dim" ? 0.45 : 1}>
          {countries
            .filter((f) => (f.properties.id !== "ATA" || cam.t > 0.5) && visible(f))
            .map((f) => <path key={f.properties.id} d={path(f) ?? undefined} fill={land.fill} fillOpacity={land.opacity} stroke={land.line} strokeWidth={lineWidth} strokeLinejoin="round" />)}
        </g>
      )}
      {spec.groups.map((g, gi) => {
        const present = g.areas.map((a) => findArea(a, countries, detail)).filter((f): f is Feature => !!f);
        const westToEast = g.reveal === "country" ? [...present].sort((p, q) => p.properties.m[0] + p.properties.m[2] - q.properties.m[0] - q.properties.m[2]) : present;
        const takes = g.seconds ?? 0.6;
        return westToEast.filter(visible).map((f) => {
          const order = westToEast.indexOf(f);
          const own = g.reveal === "country" ? g.at + (order / Math.max(1, westToEast.length)) * takes : g.at;
          const opacity = alphaBetween(seconds, own, g.reveal === "country" ? 0.35 : takes, g.until);
          if (opacity <= 0) return null;
          return (
            <path
              key={`${gi}-${f.properties.id}`}
              d={path(f) ?? undefined}
              fill={g.hatch ? `url(#${id}-hatch-${gi})` : g.colour}
              opacity={opacity}
              stroke={g.outline ? "#ffffff" : land.line}
              strokeWidth={g.outline ? Math.max(2, 3 * u) : lineWidth}
              strokeLinejoin="round"
            />
          );
        });
      })}
      {(spec.routes ?? []).map((r, i) => (
        <RouteDraw key={`route${i}`} route={r} seconds={seconds} project={projection} width={width} u={u} />
      ))}
      {/* A pin with no words is only its dot. */}
      {spec.marks.map((m, i) => {
        const xy = projection([m.lon, m.lat]);
        const opacity = alphaBetween(seconds, m.at, 0.4, m.until);
        if (m.text || opacity <= 0 || !xy) return null;
        return <circle key={i} cx={xy[0]} cy={xy[1]} r={9 * u} fill={m.colour ?? "#ffffff"} stroke="rgba(255,255,255,0.6)" strokeWidth={4 * u} opacity={opacity} />;
      })}
      <foreignObject x={0} y={0} width={width} height={height} style={{ pointerEvents: "none" }}>
        <div style={{ position: "relative", width, height, overflow: "hidden" }}>
          <CalloutLayer callouts={markCallouts(spec, seconds, width, height, u, projection)} t={seconds} hex="#FFFFFF" u={u} aspect={width / height} />
        </div>
      </foreignObject>
      {/* Invisible handles over them, for the editor. */}
      {onMarkDown &&
        spec.marks.map((m, i) => {
          const xy = projection([m.lon, m.lat]);
          if (!xy || alphaBetween(seconds, m.at, 0.4, m.until) <= 0) return null;
          const box = m.text ? markBox(m, xy[0], xy[1], u, spec.labelScale ?? 1) : null;
          return (
            <g key={i} fill="transparent" style={{ cursor: "move" }}>
              {box && <rect x={box.cx - box.w / 2} y={box.cy - box.h / 2} width={box.w} height={box.h} onPointerDown={(e) => onMarkDown(i, "box", e)} />}
              {m.style === "pin" && <circle cx={xy[0]} cy={xy[1]} r={20 * u} onPointerDown={(e) => onMarkDown(i, "dot", e)} />}
            </g>
          );
        })}
    </svg>
  );
};

const SOFT_X_Y = "linear-gradient(to right, transparent, #000 5%, #000 95%, transparent), linear-gradient(to bottom, transparent, #000 5%, #000 95%, transparent)";

/** A map in a picture slot. `seconds` counts from when the slot's picture appears. */
export const MapSlot: React.FC<{ src: string; assetBase: string; seconds: number; width: number; height: number; u: number; style?: React.CSSProperties }> = ({ src, assetBase, seconds, width, height, u, style }) => {
  const spec = mapFromSrc(src);
  const ready = useMapReady(assetBase, spec);
  // See-through, land would otherwise stop at a hard straight line where the map's frame ends.
  const soft: React.CSSProperties = (spec?.sea ?? "none") === "none" ? { maskImage: SOFT_X_Y, maskComposite: "intersect" } : {};
  // Given the trimmed size; the map behind it is the whole of that.
  const k = spec?.trim ?? { t: 0, r: 0, b: 0, l: 0 };
  return (
    <div style={{ width, height, lineHeight: 0, ...soft, ...style }}>
      {spec && ready && spec.shots.length > 0 ? <MapDraw spec={spec} seconds={seconds} width={width / (1 - k.l - k.r)} height={height / (1 - k.t - k.b)} u={u} /> : null}
    </div>
  );
};
