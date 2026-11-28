// Carousel: full screen, several images in a row (or on a ring), turning so each
// in turn is large in the centre and held there; the others are smaller and
// dimmer, fading towards the edges. Images keep their own shape (portrait,
// landscape or a mix) at a shared height, with a cap on width. An optional title
// above, a caption under the centre image, and a slow zoom on it while it's held.
// Callouts (not zoom) can sit on each image while it's held in the centre.
import { MapSlot } from "./map";
import { isMapSrc, mapHasShadow } from "./mapSrc";
import { joinFilters, lookAt, lookSize, type PictureLook, shapeShadow, TintFilters, tintFilter, tintHex } from "./pictureLook";
import React from "react";
import { Img, interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, itemBeat, itemLeft, leaving, short, useBeats } from "./beats";
import { type Callout, CALLOUT_KINDS, CalloutLayer, calloutsInCrop, calloutSpan } from "./callouts";
import { asCallout, type Extra, PinnedExtras, pinnedBeat, pinnedCallouts, pinnedTo } from "./extras";
import { type Area, LayoutFrame, rise } from "./layouts";
import { accentOf, type Animation, type CommonProps, inkOf, EASE_IN_OUT, FONT_SANS, hasIn, ramp, useNaturalSizes, titleBlock, TitleLines, cropView } from "./shared";
import { type Crop, wholeSlideWidth } from "./templates";

export type CarouselStyle = "row" | "ring";

export type CarouselProps = CommonProps & {
  // Straight over footage (27 Nov 2026): no background, an overlay, with Text's edge round everything (textEdge). Brand if unset.
  backdrop?: "brand" | "footage";
  title?: string;
  // Per image, by position: the picture, its crop, its caption and its own hold.
  images?: string[];
  looks?: (PictureLook | null | undefined)[]; // see-through pictures: colour, shadow; any: size
  crops?: (Crop | null | undefined)[];
  captions?: (string | null | undefined)[];
  imageTimes?: (number | null | undefined)[];
  hold?: number; // seconds each image is held in the centre (empty time boxes)
  turn?: number; // seconds to turn from one image to the next
  carousel?: CarouselStyle;
  ending?: "last" | "round"; // stop on the last image, or turn on round to the first
  slowZoom?: boolean; // zoom in slowly on the centre image while it's held
  animation?: Animation;
  // Callouts on the images: `slide` is the image's position, and times are seconds
  // from when it arrives in the centre. Zoom callouts aren't used here.
  callouts?: Callout[];
  extras?: Extra[]; // on the frame, or pinned to an image (`slide`): extras.tsx
};

// Callouts are gone this long before the image turns away.
export const CALLOUT_GO = 0.2;
// A callout that stays until the turn is shown for at least this long.
const STAY_MIN = 1.5;

/** The callouts on image i that the carousel draws (no zooms). */
export const imageCallouts = (p: CarouselProps, i: number) => (p.callouts ?? []).filter((c) => c.slide === i && c.kind !== "zoom");

/**
 * How long image i must be held for its callouts: each one done CALLOUT_GO
 * before the turn, one that stays until the turn shown for STAY_MIN, and a
 * moment after a reveal to take in what appeared.
 */
export const calloutHold = (p: CarouselProps, i: number) =>
  Math.max(
    0,
    // Its extras count as callouts do (15 Nov 2026): one going with the image stays at least STAY_MIN.
    ...[...imageCallouts(p, i), ...pinnedTo(p.extras, i).filter((e) => e.kind !== "zoom").map((e) => asCallout(e, e.at ?? 0.5, e.until ?? null))].map((c) =>
      c.kind === "reveal" ? c.start + c.length + 1 : c.untilEnd ? c.start + STAY_MIN + CALLOUT_GO : c.start + c.length + CALLOUT_GO,
    ),
  );

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/**
 * When each image arrives in the centre and how long it's held. `stops` lists the
 * images in the order they're centred (round adds the first again at the end);
 * `arrive[k]` is when stop k is centred; `total` is the length of the graphic.
 * The first image is centred as the content comes in (as the Full screen layout's
 * content start).
 */
export const carouselPlan = (p: CarouselProps) => {
  const n = (p.images ?? []).length;
  const ownHold = (i: number) => {
    const t = p.imageTimes?.[i];
    return t && t > 0 ? Math.max(0.5, t) : (p.hold ?? 3);
  };
  // Held long enough for its callouts (rounded up to a tenth of a second).
  const hold = (i: number) => Math.max(ownHold(i), Math.ceil(calloutHold(p, i) * 10) / 10);
  const turn = p.turn ?? 0.8;
  const stops = n ? [...Array(n).keys(), ...(p.ending === "round" && n > 1 ? [0] : [])] : [];
  const start = hasIn(p.animation) ? 0.3 : 0;
  const arrive: number[] = [];
  stops.forEach((i, k) => arrive.push(k ? arrive[k - 1] + hold(stops[k - 1]) + turn : start));
  const last = stops.length - 1;
  // Turning back round to the first, its callouts don't play again, so it keeps its own time.
  const total = last >= 0 ? arrive[last] + (last > 0 && stops[last] === stops[0] ? ownHold : hold)(stops[last]) : (p.hold ?? 3) + start;
  return { n, stops, arrive, hold, ownHold, turn, total };
};

// How an image looks at a distance from the centre (in images): its size, how
// visible it is, how bright, and for the ring how far it turns away and back.
const LOOKS = {
  row: { scale: [1, 0.62, 0.44, 0.34], opacity: [1, 0.85, 0.45, 0], bright: [1, 0.72, 0.58, 0.5], angle: 0, depth: 0, spacing: 1 },
  // Ring images overlap, so the nearest stay solid (dimmed by brightness) rather than show through.
  ring: { scale: [1, 0.8, 0.64, 0.54], opacity: [1, 1, 0.6, 0], bright: [1, 0.72, 0.58, 0.5], angle: 32, depth: 160, spacing: 0.7 },
};
const at = (list: number[], k: number) => list[Math.min(list.length - 1, Math.round(Math.abs(k)))];

// `front` breaks a tie in depth: the image heading to the centre is drawn over the one leaving it.
type Place = { x: number; scale: number; opacity: number; bright: number; angle: number; z: number; d: number; front?: number };

/**
 * The title and caption space, and each image's size in the centre: a shared
 * height, its own shape (after any crop), and no wider than 60% of the area.
 * Shared with the quality check, which compares it with each image's pixels.
 */
export const carouselLayout = (p: CarouselProps, natural: ({ w: number; h: number } | null)[], area: Pick<Area, "width" | "height" | "u">) => {
  const { width: w, height: h, u } = area;
  const images = p.images ?? [];
  const title = (p.title ?? "").trim();
  const { size: titleSize, lines: titleLines, h: titleH } = titleBlock(title, w, u, p.textScale, 40);
  const captions = images.map((_, i) => (p.captions?.[i] ?? "").trim());
  const captionSize = Math.round(38 * u * p.textScale);
  const captionH = captions.some(Boolean) ? captionSize * 1.25 * 2 + 30 * u : 0;
  const baseH = (h - titleH - captionH) * 0.9;
  const boxes = images.map((_, i) => {
    const k = p.crops?.[i] ?? { t: 0, r: 0, b: 0, l: 0 };
    const nat = natural[i];
    const aspect = nat && nat.w > 0 && nat.h > 0 ? (nat.w * (1 - k.l - k.r)) / (nat.h * (1 - k.t - k.b)) : 16 / 9;
    const bw = Math.min(baseH * aspect, w * 0.6);
    return { w: bw, h: bw / aspect };
  });
  return { titleSize, titleLines, titleH, captions, captionSize, captionH, boxes };
};

const CarouselContent: React.FC<{ p: CarouselProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps, width: frameW } = useVideoConfig();
  const t = frame / fps;
  const { width: w, height: h, u } = area;
  const images = p.images ?? [];
  const plan = carouselPlan(p);
  const { n, stops, arrive, hold, turn } = plan;
  const round = p.ending === "round" && n > 1;
  const look = LOOKS[p.carousel ?? "row"];
  const natural = useNaturalSizes(images.map((src) => `${p.assetBase}${src}`));

  const { titleSize, titleLines, titleH, captions, captionSize, captionH, boxes } = carouselLayout(p, natural, area);
  const title = (p.title ?? "").trim();

  // Where the turning has got to: the stop being held, or between two stops.
  let pos = 0;
  let zoomOf: (i: number) => number = () => 0;
  for (let k = 0; k < stops.length; k++) {
    if (t < arrive[k]) break;
    const held = arrive[k] + hold(stops[k]);
    const moving = interpolate(t, [held, held + turn], [0, 1], { ...clamp, easing: EASE_IN_OUT });
    pos = k + (k < stops.length - 1 ? moving : 0);
    // Slow zoom on the centre image while it's held, easing back as it turns away.
    const i = stops[k];
    const zIn = interpolate(t, [arrive[k], held], [0, 1], clamp);
    const zOut = k < stops.length - 1 ? moving : 0;
    zoomOf = (j: number) => (j === i ? zIn * (1 - zOut) : 0);
  }

  // Where every image sits when stop c is centred. Distances wrap round for a
  // carousel that goes round, so the first image comes back in from the right.
  const distance = (i: number, c: number) => {
    const d = i - (round ? c % n : c);
    return round ? ((((d + n / 2) % n) + n) % n) - n / 2 : d;
  };
  const layout = (c: number): Place[] => {
    const d = images.map((_, i) => distance(i, c));
    const x = new Array<number>(n).fill(0);
    const gap = 40 * u;
    for (const side of [1, -1]) {
      const order = [...d.keys()].filter((i) => Math.sign(d[i]) === side).sort((a, b) => Math.abs(d[a]) - Math.abs(d[b]));
      let prev = d.findIndex((v) => v === 0);
      for (const i of order) {
        const step = (boxes[prev].w * at(look.scale, d[prev])) / 2 + gap + (boxes[i].w * at(look.scale, d[i])) / 2;
        x[i] = x[prev] + side * step * look.spacing;
        prev = i;
      }
    }
    return d.map((k, i) => ({
      x: x[i],
      scale: at(look.scale, k),
      opacity: at(look.opacity, k),
      bright: at(look.bright, k),
      angle: -Math.sign(k) * Math.min(Math.abs(k), 3) * look.angle,
      z: -Math.min(Math.abs(k), 3) * look.depth * u,
      d: k,
    }));
  };

  // Between two stops, each image moves from where it was to where it's going.
  // One that wraps round (from one end to the other) fades out and back in.
  const c0 = Math.floor(pos);
  const f = pos - c0;
  const a = n ? layout(c0) : [];
  const b = n ? layout(Math.min(c0 + 1, stops.length - 1)) : [];
  const places = a.map((pa, i) => {
    const pb = b[i];
    if (Math.abs(pa.d - pb.d) > 1.5) return f < 0.5 ? { ...pa, opacity: pa.opacity * (1 - 2 * f) } : { ...pb, opacity: pb.opacity * (2 * f - 1) };
    const mix = (k: Exclude<keyof Place, "front">) => pa[k] + (pb[k] - pa[k]) * f;
    return { x: mix("x"), scale: mix("scale"), opacity: mix("opacity"), bright: mix("bright"), angle: mix("angle"), z: mix("z"), d: mix("d"), front: Math.abs(pb.d) < Math.abs(pa.d) ? 1 : 0 };
  });

  // The caption of the image in the centre, between its arrival and the next turn.
  const k = Math.round(pos);
  const centre = stops[k];
  const captionIn =
    centre === undefined || !captions[centre]
      ? 0
      : Math.min(
          interpolate(t, [arrive[k] + 0.15, arrive[k] + 0.6], [0, 1], clamp),
          interpolate(t, [arrive[k] + hold(centre) - 0.3, arrive[k] + hold(centre)], [1, 0], clamp),
        );

  useBeats([
    ...(title ? [{ at: itemAt(p.itemTimes, "title", area.start), label: short(title), kind: "note", ...itemBeat(p.itemTimes, "title") } as Beat] : []),
    ...stops.map((i, s): Beat => ({
      at: arrive[s],
      label: short(`Image ${i + 1}${captions[i] ? `: ${captions[i]}` : ""}`),
      kind: "item",
      // Moving one changes how long the image before is held; the first doesn't move.
      id: `stop${s}`,
      lane: "Images",
      until: arrive[s] + hold(i),
    })),
    ...stops.flatMap((i, s) =>
      s > 0 && i === stops[0]
        ? []
        : imageCallouts(p, i).map((c): Beat => ({
            at: arrive[s] + c.start,
            label: `Image ${i + 1}: ${c.kind === "label" ? short(c.text || "Label", 30) : CALLOUT_KINDS.find(([k]) => k === c.kind)?.[1] ?? c.kind}`,
            kind: "callout",
            id: `callout:${c.id}`,
            ...calloutSpan(c, arrive[s], arrive[s] + hold(i)),
          })),
    ),
    // Extras pinned to an image, on its first time in the centre.
    ...stops.flatMap((i, s) => (s > 0 && i === stops[0] ? [] : pinnedTo(p.extras, i).map((e) => pinnedBeat(e, arrive[s], arrive[s] + hold(i))))),
  ]);

  const stageTop = titleH;
  const stageH = h - titleH - captionH;
  const shadow = (s: number) => `0 ${18 * u * s}px ${60 * u * s}px rgba(0,0,0,0.45)`;
  const stageIn = ramp(frame, fps, area.start, 0.6);
  return (
    <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
      <TintFilters hexes={images.map((src, i) => tintHex(lookAt(p.looks, i, src), p.colour))} />
      <TitleLines lines={titleLines} size={titleSize} style={{ position: "absolute", left: 0, right: 0, top: 0, ...leaving(rise(ramp(frame, fps, itemAt(p.itemTimes, "title", area.start), 0.6), u), itemLeft(p.itemTimes, "title", frame, fps)) }} />
      {/* The row can reach past the area to the frame's edges, fading as it goes. */}
      <div
        style={{
          position: "absolute",
          left: (w - frameW) / 2,
          width: frameW,
          top: stageTop,
          height: stageH,
          ...rise(stageIn, u),
        }}
      >
        {n === 0 && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44 * u, opacity: 0.7 }}>
            Add some images
          </div>
        )}
        {images.map((src, i) => {
          const pl = places[i];
          const box = boxes[i];
          if (!pl || pl.opacity <= 0.001) return null;
          const k = p.crops?.[i];
          const zoom = p.slowZoom ? 1 + 0.08 * zoomOf(i) : 1;
          // Callouts play from the image's first time in the centre, and are gone
          // just before it turns away. Before then reveals keep their areas covered.
          const s = stops.indexOf(i);
          const held = hold(i);
          const fitHeld = (c: Callout) =>
            c.kind === "reveal" ? c : { ...c, length: Math.max(0.5, Math.min(c.untilEnd ? Infinity : c.length, held - CALLOUT_GO - c.start)) };
          const callouts = calloutsInCrop(imageCallouts(p, i).map(fitHeld), k ?? undefined);
          // Extras the callouts' code draws, timed the same way.
          const calls = calloutsInCrop(pinnedCallouts(pinnedTo(p.extras, i)).map(fitHeld), k ?? undefined);
          // Labels and lines are the same size against the picture as on a full-screen slide.
          const nat = natural[i];
          const cw = 1 - (k?.l ?? 0) - (k?.r ?? 0);
          const cu = nat && nat.w > 0 ? box.w / cw / wholeSlideWidth(nat, k) : u;
          const look = lookAt(p.looks, i, src);
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: frameW / 2 - box.w / 2,
                top: stageH / 2 - box.h / 2,
                width: box.w,
                height: box.h,
                // Each card has its own perspective, so cards are drawn in front-to-back
                // order (zIndex) and never cut through each other as they turn.
                transform: `perspective(${2200 * u}px) translateX(${pl.x}px) translateZ(${pl.z}px) rotateY(${pl.angle}deg) scale(${pl.scale * lookSize(look)})`,
                opacity: pl.opacity,
                zIndex: 1000 - Math.round(Math.abs(pl.d) * 100) + (pl.front ?? 0),
                overflow: "hidden",
                // A see-through picture has no card to shadow: its shadow follows its shape.
                boxShadow: (isMapSrc(src) && !mapHasShadow(src)) || look.cutout ? undefined : shadow(pl.scale),
                filter: joinFilters(pl.bright < 0.999 && `brightness(${pl.bright})`, shapeShadow(look, u * pl.scale)),
                lineHeight: 0,
              }}
            >
              <div data-pin-slide={i} style={{ position: "relative", width: "100%", height: "100%", scale: `${zoom}` }}>
                {isMapSrc(src) ? (
                  <MapSlot src={src} assetBase={p.assetBase} seconds={s >= 0 ? t - arrive[s] : 0} width={box.w} height={box.h} u={u} />
                ) : (
                <Img
                  src={`${p.assetBase}${src}`}
                  style={{
                    display: "block",
                    width: "100%",
                    height: "100%",
                    filter: tintFilter(look, p.colour),
                    ...cropView(k),
                  }}
                />
                )}
                {callouts.length > 0 && <CalloutLayer callouts={callouts} t={t - arrive[s]} hex={accentOf(p.colour)} u={cu} aspect={box.w / box.h} />}
                {/* Extras are the frame's size (u), as on the frame and a full-screen slide, so one looks the same moved on or off an image (15 Nov). */}
                <PinnedExtras list={pinnedTo(p.extras, i)} t={s >= 0 ? t - arrive[s] : -1} w={box.w} h={box.h} u={u} crop={k ?? null} calls={calls} hex={accentOf(p.colour)} assetBase={p.assetBase} colour={p.colour} />
              </div>
            </div>
          );
        })}
      </div>
      {captionH > 0 && centre !== undefined && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: captionH - 30 * u,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            fontSize: captionSize,
            fontWeight: 600,
            lineHeight: 1.25,
            opacity: captionIn,
            translate: `0 ${(1 - captionIn) * 12 * u}px`,
          }}
        >
          {captions[centre]}
        </div>
      )}
    </div>
  );
};

export const Carousel: React.FC<CarouselProps> = (p) => (
  <LayoutFrame {...p} layout="full" footage={p.backdrop === "footage"}>
    {(area) => <CarouselContent p={p} area={area} />}
  </LayoutFrame>
);
