// Era timeline: full screen, an optional title, then a line across the screen
// split into eras, each in its own colour. Each era in turn: its stretch of line
// draws, its ringed marker pops on, its card (date range and name) comes in on
// one side of the line, and its events tick on one by one on the other side,
// each with a date and a few words. The sides swap with each era, so cards and
// events never clash. An era can have no events (just its card).
import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, itemBeat, itemLeft, itemUntil, leaving, short, useBeats } from "./beats";
import { type Area, LayoutFrame, rise } from "./layouts";
import { closeTo, darken, itemColour, lighten, withAlpha } from "./colours";
import { lineAt, lineMoves } from "./timeline";
import { type Animation, colourById, type CommonProps, EASE_OUT, edgeOf, fitText, FONT_SANS, inkA, inkOf, onWhite, ramp, titleBlock, TitleLines } from "./shared";

// `wait`: seconds after the event before (the first: after its era's marker); empty uses `stagger`.
export type EraEvent = { date: string; label: string; wait?: number | null };
// `wait`: seconds after the era before has finished (the first: after the line starts); empty uses `between`.
export type Era = { range: string; name: string; events: EraEvent[]; wait?: number | null };

export type ErasProps = CommonProps & {
  // Straight over footage (27 Nov 2026): no background, an overlay, with Text's edge round everything (textEdge). Brand if unset.
  backdrop?: "brand" | "footage";
  title?: string;
  eras: Era[];
  palette?: string;
  itemColours?: (string | null)[]; // by era
  stagger?: number; // seconds between events
  between?: number; // seconds after an era's last event before the next era's marker
  animation?: Animation;
};

export const MAX_ERAS = 5;
export const MAX_EVENTS = 12; // in all; the form warns past this (15 events make the words about 13 px at 1080p)
const LEAD = 0.6; // the first marker comes this long after the line can start
const CARD_IN = 0.2; // the card follows its marker
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Each era's colour: from the palette, or picked by hand. */
export const eraColour = (p: Pick<ErasProps, "palette" | "itemColours">, i: number) => itemColour({ colours: "multi", palette: p.palette, itemColours: p.itemColours }, i);

/**
 * When each era's marker and each event come in, in seconds after the line may
 * start, and when each era is done (its last event, or its card with none).
 */
export const eraTimes = (p: Pick<ErasProps, "eras" | "stagger" | "between">) => {
  const stagger = p.stagger ?? 0.6;
  const markers: number[] = [];
  const events: number[][] = [];
  const done: number[] = [];
  (p.eras ?? []).slice(0, MAX_ERAS).forEach((era, k) => {
    const m = k ? done[k - 1] + (era.wait ?? p.between ?? 0.8) : LEAD + (era.wait ?? 0);
    markers.push(m);
    const ev: number[] = [];
    (era.events ?? []).forEach((e, j) => ev.push((j ? ev[j - 1] : m) + (e.wait ?? stagger)));
    events.push(ev);
    done.push(ev.length ? ev[ev.length - 1] : m + CARD_IN + 0.4);
  });
  return { markers, events, done, end: done.length ? done[done.length - 1] : LEAD };
};

/** How long it takes to draw and settle, so the graphic can be long enough. */
export const erasSeconds = (p: Pick<ErasProps, "eras" | "stagger" | "between" | "title">) =>
  0.6 + (p.title?.trim() ? 0.4 : 0.1) + eraTimes(p).end + 1;

/** Eras from typed lines: "## range | name" starts an era, "date | words" adds an event to it. */
export const parseEras = (text: string): Era[] => {
  const eras: Era[] = [];
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    const [a, b = ""] = l.replace(/^#+\s*/, "").split(/\s*[\t|]\s*/);
    if (/^#/.test(l)) eras.push({ range: a, name: b, events: [] });
    else {
      if (!eras.length) eras.push({ range: "", name: "", events: [] });
      eras[eras.length - 1].events.push({ date: a, label: b });
    }
  }
  return eras;
};

/** A ringed dot: the era's colour, a white ring, and its colour again in the middle. */
const Marker: React.FC<{ x: number; y: number; d: number; colour: string; show: number }> = ({ x, y, d, colour, show }) => (
  <div style={{ position: "absolute", left: x - d / 2, top: y - d / 2, width: d, height: d, borderRadius: "50%", background: colour, scale: `${show}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
    <div style={{ width: d * 0.74, height: d * 0.74, borderRadius: "50%", background: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: d * 0.5, height: d * 0.5, borderRadius: "50%", background: colour }} />
    </div>
  </div>
);

const ErasContent: React.FC<{ p: ErasProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const { width: w, height: h, u } = area;
  const s = p.textScale;
  const eras = (p.eras ?? []).slice(0, MAX_ERAS);
  const bg = colourById(p.colour).hex;
  const cols = eras.map((_, k) => eraColour(p, k));
  // A colour close to the background: every marker and card gets an edge (white, or
  // black on White), and that era's line, ticks and text take a light tint of it so
  // they show (a dark shade on White).
  const edged = cols.some((c) => closeTo(c, bg));
  const inks = cols.map((c) => (closeTo(c, bg) ? (onWhite(p.colour) ? darken(c, 0.45) : lighten(c, 0.6)) : c));

  const title = (p.title ?? "").trim();
  const { size: titleSize, lines: titleLines, h: titleH } = titleBlock(title, w, u, s, 50);
  const lineY = titleH + (h - titleH) / 2;
  const side = (h - titleH) / 2; // room above (or below) the line

  // The line runs edge to edge of the frame, and the eras use the frame's width
  // less a margin, not just the area under the title: x is measured from the
  // frame's left edge (the area starts `left` in).
  const { width: frameW } = useVideoConfig();
  const left = frameW * 0.074;
  const margin = 60 * u;
  const span = frameW - 2 * margin;
  // In event-sized steps: each era's marker step, its events (at least room for a
  // card) and a gap before the next era's card, which is on its events' side.
  const steps = (era: Era) => 0.6 + Math.max(era.events.length, 1.6) + 0.45;
  const total = eras.reduce((a, e) => a + steps(e), 0);
  const step = span / Math.max(1, total);
  const markerX: number[] = [];
  const eventX: number[][] = [];
  const endX: number[] = [];
  let cursor = margin + 0.3 * step;
  for (const era of eras) {
    markerX.push(cursor);
    eventX.push(era.events.map((_, j) => cursor + (0.6 + j + 0.5) * step));
    cursor += steps(era) * step;
    endX.push(cursor - 0.45 * step);
  }

  // Sizes: one for every event's words, one for every card, so they read as a set.
  const dot = Math.round(46 * u * s);
  const tick = Math.round(22 * u);
  const textW = step * 0.92;
  const dateSize = Math.min(Math.round(28 * u * s), fitText(eras.flatMap((e) => e.events.map((x) => x.date)), textW, 200 * u, 28 * u * s, { gapEm: 0 }));
  const wordsRoom = side - tick - dateSize * 1.4 - 30 * u;
  const allWords = eras.flatMap((e) => e.events.map((x) => x.label));
  // Small enough that the longest word (lines break at spaces and hyphens) fits its width.
  const longest = Math.max(1, ...allWords.flatMap((l) => l.split(/[\s-]+/).map((x) => x.length + 1)));
  const wordSize = Math.max(
    13 * u,
    Math.min(...allWords.map((l) => fitText([l], textW, wordsRoom, 26 * u * s, { gapEm: 0, lineHeight: 1.2, min: 13 })), Math.round(26 * u * s), textW / (longest * 0.55)),
  );
  const cardPad = 22 * u;
  const cardW = (k: number) => endX[k] - markerX[k] + dot / 2;
  const rangeSize = Math.min(
    Math.round(42 * u * s),
    ...eras.map((e, k) => fitText([e.range], cardW(k) - 2 * cardPad, 120 * u, 42 * u * s, { gapEm: 0, min: 18 })),
  );
  const nameSize = Math.min(
    Math.round(30 * u * s),
    ...eras.map((e, k) => fitText([e.name], cardW(k) - 2 * cardPad, side - dot - rangeSize * 1.3 - 2 * cardPad - 40 * u, 30 * u * s, { gapEm: 0, min: 14 })),
  );

  // Timings, from when the line may start.
  const start = area.start + (title ? 0.4 : 0.1);
  const times = eraTimes(p);
  const markerAt = (k: number) => start + times.markers[k];
  const eventAt = (k: number, j: number) => start + times.events[k][j];

  // The line reaches each marker and event as it comes in, then carries on to the end.
  const stopsX = eras.flatMap((_, k) => [markerX[k], ...eventX[k]]);
  const stopsT = eras.flatMap((_, k) => [markerAt(k), ...eventX[k].map((__, j) => eventAt(k, j))]);
  const drawn = stopsX.length ? lineAt(lineMoves([0, ...stopsX.map((x) => x / frameW), 1], stopsT, false, 0.6, area.start).moves, t) * frameW : 0;
  const lineW = Math.max(3, Math.round(7 * u));
  const pop = (at: number) => interpolate(t, [at - 0.05, at + 0.25], [0, 1], { ...clamp, easing: EASE_OUT });

  const titleAt = itemAt(p.itemTimes, "title", area.start);
  useBeats([
    ...(title ? [{ at: titleAt, label: short(title), kind: "note", ...itemBeat(p.itemTimes, "title") } as Beat] : []),
    ...eras.flatMap((era, k): Beat[] => [
      { at: markerAt(k), label: short(`${era.range} ${era.name}`), kind: "slide", id: `era${k}`, endKey: `era:${k}`, until: itemUntil(p.itemTimes, `era:${k}`) },
      ...era.events.map((e, j): Beat => ({ at: eventAt(k, j), label: short(`${e.date} ${e.label}`), kind: "item", id: `era${k}event${j}`, endKey: `era:${k}:event:${j}`, until: itemUntil(p.itemTimes, `era:${k}:event:${j}`) })),
    ]),
  ]);

  return (
    <div style={{ position: "relative", width: w, height: h, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
      <TitleLines lines={titleLines} size={titleSize} style={{ ...leaving(rise(ramp(frame, fps, titleAt, 0.6), u), itemLeft(p.itemTimes, "title", frame, fps)) }} />
      {/* Everything on the line, across the whole frame. */}
      <div style={{ position: "absolute", left: -left, top: 0, width: frameW, height: h }}>
      {/* The line, each era's stretch in its colour; before the first marker it's white. */}
      {[0, ...markerX].map((from, k) => {
        const to = k < eras.length ? markerX[k] : frameW;
        const len = Math.max(0, Math.min(drawn, to) - from);
        return (
          <div
            key={k}
            style={{ position: "absolute", left: from, top: lineY - lineW / 2, width: len, height: lineW, borderRadius: lineW, background: k === 0 ? inkA(p.colour, 0.55) : inks[k - 1] }}
          />
        );
      })}
      {eras.map((era, k) => {
        const c = cols[k];
        const ink = inks[k];
        const above = k % 2 === 1; // the card's side: below for the first era, then swapping
        // An era's card and marker can go by themselves; the line stays.
        const eraLeft = itemLeft(p.itemTimes, `era:${k}`, frame, fps);
        const cardIn = leaving(rise(ramp(frame, fps, markerAt(k) + CARD_IN, 0.5), u, above ? -16 : 16), eraLeft);
        const edge = edged ? `inset 0 0 0 ${Math.max(2, 3 * u)}px ${edgeOf(p.colour)}` : undefined;
        return (
          <React.Fragment key={k}>
            <div
              style={{
                position: "absolute",
                left: markerX[k] - dot / 2,
                width: cardW(k),
                ...(above ? { bottom: h - lineY + dot * 0.75 } : { top: lineY + dot * 0.75 }),
                padding: cardPad,
                boxSizing: "border-box",
                borderRadius: 16 * u,
                background: withAlpha(c, 0.2),
                border: `${Math.max(1, 2 * u)}px solid ${withAlpha(c, 0.75)}`,
                boxShadow: edge,
                ...cardIn,
              }}
            >
              <div style={{ fontSize: rangeSize, fontWeight: 700, lineHeight: 1.15, color: ink }}>{era.range}</div>
              {era.name.trim() && <div style={{ fontSize: nameSize, fontWeight: 600, lineHeight: 1.2, marginTop: rangeSize * 0.25 }}>{era.name}</div>}
            </div>
            {era.events.map((e, j) => {
              const at = eventAt(k, j);
              const x = eventX[k][j];
              const eventLeft = itemLeft(p.itemTimes, `era:${k}:event:${j}`, frame, fps);
              const textIn = leaving(rise(ramp(frame, fps, at + 0.05, 0.45), u, above ? 12 : -12), eventLeft);
              const tickLen = tick * pop(at);
              return (
                <React.Fragment key={j}>
                  <div style={{ position: "absolute", left: x - lineW / 2, width: lineW, height: tickLen, borderRadius: lineW, background: ink, opacity: eventLeft, ...(above ? { top: lineY } : { bottom: h - lineY }) }} />
                  <div
                    style={{
                      position: "absolute",
                      left: x - textW / 2,
                      width: textW,
                      textAlign: "center",
                      display: "flex",
                      flexDirection: above ? "column" : "column-reverse",
                      ...(above ? { top: lineY + tick + 10 * u } : { bottom: h - lineY + tick + 10 * u }),
                      ...textIn,
                    }}
                  >
                    <div style={{ fontSize: dateSize, fontWeight: 700, lineHeight: 1.15, color: ink }}>{e.date}</div>
                    <div style={{ fontSize: wordSize, lineHeight: 1.2, margin: above ? `${8 * u}px 0 0` : `0 0 ${8 * u}px` }}>{e.label}</div>
                  </div>
                </React.Fragment>
              );
            })}
            <Marker x={markerX[k]} y={lineY} d={dot} colour={c} show={pop(markerAt(k)) * eraLeft} />
          </React.Fragment>
        );
      })}
      </div>
    </div>
  );
};

export const Eras: React.FC<ErasProps> = (p) => (
  <LayoutFrame {...p} layout="full" footage={p.backdrop === "footage"}>
    {(area) => <ErasContent p={p} area={area} />}
  </LayoutFrame>
);
