// Quote: white quote text with quote marks and the attribution underneath, full
// screen, on a side panel or in a pop-up box. The quote can appear all at once,
// line by line or word by word; the attribution follows. Full screen can show up
// to three quotes side by side, each coming in once the one before is in; or, in
// any layout, one after another (`arrange: "inTurn"`), each taking the whole space.
import React from "react";
import { useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, inTurn, itemAt, itemBeat, itemLeft, leaving, markedStart, short, turnGap, turnShown, useBeats } from "./beats";
import { type Area, areaStart, LayoutFrame, type LayoutProps, overFootage, rise } from "./layouts";
import { type CommonProps, FONT_SANS, hasOut, inkOf, ramp, wrapText } from "./shared";

// A quote after the first: `wait` is seconds after the one before is in (empty uses `between`).
export type MoreQuote = { quote: string; attribution: string; role?: string; wait?: number | null; at?: number | null }; // its own start, in seconds from the start of the graphic, from a Resolve marker (else the wait)

export type QuoteProps = CommonProps &
  LayoutProps & {
    quote: string;
    attribution: string;
    role?: string; // a second, smaller line under the name
    more?: MoreQuote[]; // full screen, or any layout one after another
    between?: number; // seconds after one quote is in before the next starts (side by side)
    arrange?: "together" | "stacked" | "inTurn"; // side by side (older ones), one above another (full screen), or one after another, each taking the whole space
    align?: "center" | "left";
    marks?: "around" | "none"; // "big" and "inline" (before 1.1.0 shipped) mean "around"
    markSize?: number; // the marks' size, relative to the text
    italic?: boolean; // the quote, not the attribution
    reveal?: "whole" | "lines" | "words";
    pace?: number; // seconds between lines or words
    attributionDelay?: number; // seconds after the quote is in
    revealTimes?: (number | null)[] | null; // before 12 Nov 2026: [when the (first) quote starts]; now `itemTimes` `start`
  };

// Each layout's largest text size at 1080p, before Text size.
const MAX_SIZE = { full: 76, panel: 52, box: 54 };
export const LINE = 1.25;
export const MARK_SIZE = 1.6; // default size of the marks, relative to the text
export const ATTR = 0.56; // attribution, relative to the text

/** Removes quote marks people type around the quote; the template draws its own. */
const bare = (q: string) =>
  q
    .trim()
    .replace(/^["“”'‘’]+|["“”'‘’]+$/g, "")
    .trim()
    .replace(/(\w)'(\w)/g, "$1’$2"); // curly apostrophes

/** Space between a mark and the text, growing with the mark. */
export const markGap = (size: number, scale: number) => size * (0.06 + 0.06 * scale);

/**
 * An opening or closing mark, a little apart from the text. Bigger than the text,
 * it hangs from the top of the line (with no line height of its own), so it never
 * pushes the lines apart.
 */
const Mark: React.FC<{ ch: string; size: number; scale: number; open: boolean }> = ({ ch, size, scale, open }) => (
  <span
    style={{
      position: "relative",
      top: scale > 1.02 ? 0.7 * (scale - 1) * size : 0,
      fontSize: size * scale,
      lineHeight: scale > 1.02 ? 0 : undefined,
      [open ? "marginRight" : "marginLeft"]: markGap(size, scale),
    }}
  >
    {ch}
  </span>
);

export const defaultPace = (reveal: QuoteProps["reveal"]) => (reveal === "words" ? 0.15 : 0.6);

export const MAX_QUOTES = 3;

/** The quotes to show: the first from the top-level fields, then any more (full screen, or one after another in any layout). */
export const quotesOf = (p: Pick<QuoteProps, "quote" | "attribution" | "role" | "more" | "layout" | "arrange">): MoreQuote[] => [
  { quote: p.quote ?? "", attribution: p.attribution ?? "", role: p.role },
  ...((p.layout ?? "full") === "full" || p.arrange === "inTurn" ? (p.more ?? []).slice(0, MAX_QUOTES - 1) : []),
];

/** Whether the quotes are shown one after another, each taking the whole space in turn. */
export const quotesInTurn = (p: QuoteProps) => inTurn(p, quotesOf(p).length);

/**
 * When each quote's turn starts, shown one after another in a graphic `seconds` long: the first when
 * the layout is in (or at its marker), a later one at its own time (`at`, from a marker or the
 * timeline; never before the one ahead), else following on at an even share of the time left.
 */
export const quoteTurns = (p: QuoteProps, seconds: number) => {
  const quotes = quotesOf(p);
  const first = markedStart(p.itemTimes) ?? areaStart(p.layout ?? "full", p.animation);
  const gap = turnGap(quotes.length, first, seconds - (hasOut(p.animation) ? 0.5 : 0));
  const times: number[] = [];
  quotes.forEach((q, i) => times.push(!i ? first : typeof q.at === "number" ? Math.max(times[i - 1] + 0.1, q.at) : times[i - 1] + gap));
  return times;
};

/** The quote's text size, wrapped lines and timings (`max` caps the size, in px). */
export const quotePlan = (p: QuoteProps, area: Area, max?: number) => {
  const { width: w, height: h, u, layout } = area;
  const text = bare(p.quote);
  const name = p.attribution.trim().replace(/^[-–—]\s*/, "");
  const role = (p.role ?? "").trim();
  const marks = p.marks === "none" ? "none" : "around";
  const markScale = Math.max(1, p.markSize ?? MARK_SIZE);
  const align = p.align ?? (layout === "panel" ? "left" : "center");
  const reveal = p.reveal ?? "whole";
  const pace = p.pace ?? defaultPace(reveal);

  // Largest size at which the quote's lines and the attribution fit. For wrapping,
  // each mark counts as as many characters as its width, so only the first and
  // last lines make room for them; then each goes back to one mark.
  let size = Math.round(MAX_SIZE[layout] * u * p.textScale);
  let lines: string[] = [];
  const heightAt = (s: number) => {
    const k = marks === "around" ? Math.max(1, Math.ceil((s * markScale * 0.45 + markGap(s, markScale)) / (s * 0.5))) : 0;
    lines = wrapText(`${"“".repeat(k)}${text}${"”".repeat(k)}`, w, s);
    if (k) {
      lines[0] = `“${lines[0].slice(k)}`;
      lines[lines.length - 1] = `${lines[lines.length - 1].slice(0, -k)}”`;
    }
    const attr = name ? s * 0.7 + s * ATTR * 1.2 * (role ? 2 : 1) : 0;
    return lines.length * s * LINE + attr;
  };
  if (max) size = Math.min(size, max);
  while (size > 16 && heightAt(size) > h) size--;
  const height = heightAt(size);

  // When each line (or word) starts to appear.
  const start = area.start;
  let k = 0;
  const words = lines.map((l) => l.split(" ").map(() => k++));
  const steps = reveal === "words" ? k : reveal === "lines" ? lines.length : 1;
  const quoteEnd = start + (steps - 1) * pace + 0.45;
  const attrAt = quoteEnd + (p.attributionDelay ?? 0.4);
  // When it's all in: the attribution, or the quote's last line without one.
  const end = name ? attrAt + 0.5 : quoteEnd;
  return { text, name, role, marks, markScale, align, reveal, pace, size, lines, words, start, attrAt, end, height };
};

// `top`: sits at the top of its area (lined up with the quotes beside it) rather than centred.
const QuoteContent: React.FC<{ p: QuoteProps; area: Area; size?: number; id?: string; top?: boolean }> = ({ p, area, size: max, id, top }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { width: w, height: h, u } = area;
  const { name, role, marks, markScale, align, reveal, pace, size, lines, words, start, attrAt } = quotePlan(p, area, max);
  // Its place among the quotes, for its own times.
  const q = id ? Number(id.slice(4)) + 1 : 0;
  const own = markedStart(p.itemTimes) !== undefined && !q;
  const nameKey = `quote:${q}:attr`;
  const roleKey = `quote:${q}:role`;
  const nameAt = itemAt(p.itemTimes, nameKey, attrAt);
  const attrIn = ramp(frame, fps, nameAt, 0.5);
  const roleAt = itemAt(p.itemTimes, roleKey, attrAt);
  const roleIn = ramp(frame, fps, roleAt, 0.5);
  // Lines that come in together share one time; a line moves with all its words.
  const lineKey = (i: number) => `quote:${q}:line:${reveal === "whole" ? 0 : i}`;
  const lineStep = (i: number) => (reveal === "words" ? words[i][0] : reveal === "lines" ? i : 0);
  const shift = (i: number) => (own && i === 0 ? 0 : itemAt(p.itemTimes, lineKey(i), start + lineStep(i) * pace) - (start + lineStep(i) * pace));
  // A beat per line as it starts (its first word, revealing word by word), and for the
  // attribution and role, each with a time of its own.
  useBeats([
    ...(reveal === "whole" ? [lines.join(" ")] : lines).map((l, i): Beat => ({
      at: start + lineStep(i) * pace + shift(i),
      naturalAt: start + lineStep(i) * pace,
      label: short(l),
      kind: "item",
      // A later quote's "Comes in after" sets from here too.
      id: q && i === 0 ? id : undefined,
      ...itemBeat(p.itemTimes, lineKey(i)),
      ...(own && i === 0 ? { key: "start", endKey: lineKey(0) } : {}),
    })),
    ...(name ? [{ at: nameAt, naturalAt: attrAt, label: short(`Attribution: ${name}`), kind: "note", ...itemBeat(p.itemTimes, nameKey) } as Beat] : []),
    ...(name && role ? [{ at: roleAt, label: short(`Role: ${role}`), kind: "note", ...itemBeat(p.itemTimes, roleKey) } as Beat] : []),
  ]);
  const at = (step: number, line: number) => ramp(frame, fps, start + step * pace + shift(line), 0.5);
  const lineLeft = (i: number) => itemLeft(p.itemTimes, lineKey(i), frame, fps);
  // The first line starts with the opening mark and the last ends with the closing one.
  const last = lines.length - 1;
  const marked = (str: string, first: boolean, end: boolean) => {
    if (marks !== "around") return str;
    const open = first && str.startsWith("“");
    const close = end && str.endsWith("”");
    const mid = str.slice(open ? 1 : 0, close ? -1 : undefined);
    return (
      <>
        {open && <Mark ch="“" size={size} scale={markScale} open />}
        {mid}
        {close && <Mark ch="”" size={size} scale={markScale} open={false} />}
      </>
    );
  };

  return (
    <div
      style={{
        width: w,
        height: h,
        display: "flex",
        flexDirection: "column",
        justifyContent: top ? "flex-start" : "center",
        alignItems: align === "center" ? "center" : "flex-start",
        textAlign: align,
        fontFamily: FONT_SANS,
        color: inkOf(p.colour),
      }}
    >
      <div style={{ fontSize: size, fontWeight: 600, lineHeight: LINE, fontStyle: p.italic ? "italic" : undefined }}>
        {lines.map((line, i) => (
          <div key={i} style={leaving(reveal === "lines" ? rise(at(i, i), u) : reveal === "whole" ? rise(at(0, 0), u) : {}, lineLeft(i))}>
            {reveal === "words"
              ? line.split(" ").map((word, j) => (
                  <span key={j} style={{ display: "inline-block", ...rise(at(words[i][j], i), u, 14) }}>
                    {marked(word, i === 0 && j === 0, i === last && j === words[i].length - 1)}
                    {j < words[i].length - 1 ? " " : ""}
                  </span>
                ))
              : marked(line, i === 0, i === last)}
          </div>
        ))}
      </div>
      {name && (
        <div data-words="source" style={{ marginTop: size * 0.7, fontSize: size * ATTR, lineHeight: 1.2 }}>
          <div style={{ fontWeight: 600, ...leaving(rise(attrIn, u, 12), itemLeft(p.itemTimes, nameKey, frame, fps)) }}>— {name}</div>
          {role && <div style={{ ...rise(roleIn, u, 12), opacity: roleIn * 0.8 * itemLeft(p.itemTimes, roleKey, frame, fps) }}>{role}</div>}
        </div>
      )}
    </div>
  );
};

/**
 * Several quotes side by side (or stacked, one above another, on full screen): each one's place, its
 * shared size and its start, for the template and a copy.
 */
export const quotesLayout = (p: QuoteProps, area: Area) => {
  const quotes = quotesOf(p);
  const { width: w, u } = area;
  const n = quotes.length;
  const stacked = p.arrange === "stacked";
  const each = quotes.map((q) => ({ ...p, ...q, role: q.role ?? "" }));
  const gap = (stacked ? 56 : 90) * u;
  const cellW = stacked ? w : (w - gap * (n - 1)) / n;
  // Smaller than one quote's largest, so narrow columns don't break after a word or two, and stacked ones fit.
  const cap = Math.round((stacked ? (n > 2 ? 48 : 58) : n > 2 ? 60 : 68) * u * p.textScale);
  const room = { ...area, width: cellW, height: stacked ? (area.height - gap * (n - 1)) / n : area.height };
  const size = Math.min(...each.map((q) => quotePlan(q, room, cap).size));
  const heights = each.map((q) => quotePlan(q, room, size).height);
  // Side by side: lined up at the top, the tallest centred in the area. Stacked: the whole stack centred.
  const tallest = Math.max(...heights);
  const top = Math.max(0, (area.height - tallest) / 2);
  const stackTop = Math.max(0, (area.height - heights.reduce((a, b) => a + b, 0) - gap * (n - 1)) / 2);
  const lefts = each.map((_, i) => (stacked ? 0 : i * (cellW + gap)));
  const tops = each.map((_, i) => (stacked ? stackTop + heights.slice(0, i).reduce((a, b) => a + b + gap, 0) : top));
  const cellHs = each.map((_, i) => (stacked ? heights[i] + 1 : area.height - top));
  const starts: number[] = [];
  each.forEach((q, i) => {
    const own = quotes[i]?.at;
    starts.push(i ? (typeof own === "number" ? Math.max(starts[i - 1], own) : quotePlan(each[i - 1], { ...area, width: cellW, start: starts[i - 1] }, size).end + (quotes[i].wait ?? p.between ?? 1)) : area.start);
  });
  return { each, gap, cellW, size, top, starts, lefts, tops, cellHs };
};

/** Several quotes side by side (or stacked), at one text size, each starting once the one before is in. */
const Quotes: React.FC<{ p: QuoteProps; area: Area }> = ({ p, area }) => {
  const { each, cellW, size, starts, lefts, tops, cellHs } = quotesLayout(p, area);
  const w = area.width;
  return (
    <div style={{ position: "relative", width: w, height: area.height }}>
      {each.map((q, i) => (
        <div key={i} style={{ position: "absolute", top: tops[i], left: lefts[i], width: cellW }}>
          <QuoteContent p={q} area={{ ...area, width: cellW, height: cellHs[i], start: starts[i] }} size={size} id={i ? `more${i - 1}` : undefined} top />
        </div>
      ))}
    </div>
  );
};

/** Quotes one after another: each takes the whole space in turn, at one text size, and goes as the next comes in. */
const QuotesInTurn: React.FC<{ p: QuoteProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const each = quotesOf(p).map((q) => ({ ...p, ...q, role: q.role ?? "" }));
  const turns = quoteTurns(p, durationInFrames / fps);
  const size = Math.min(...each.map((q) => quotePlan(q, area).size));
  return (
    <div style={{ position: "relative", width: area.width, height: area.height }}>
      {each.map((q, i) => (
        <div key={i} style={{ position: "absolute", inset: 0, opacity: turnShown(frame, fps, turns, i) }}>
          <QuoteContent p={q} area={{ ...area, start: turns[i] }} size={size} id={i ? `more${i - 1}` : undefined} />
        </div>
      ))}
    </div>
  );
};

export const Quote: React.FC<QuoteProps> = (p) => (
  <LayoutFrame {...p} footage={overFootage(p)}>
    {(layoutArea) => {
      // The quote starts when the layout is in, or at its own time.
      const start = markedStart(p.itemTimes);
      const area = start !== undefined ? { ...layoutArea, start } : layoutArea;
      if (quotesInTurn(p)) return <QuotesInTurn p={p} area={area} />;
      return quotesOf(p).length > 1 ? <Quotes p={p} area={area} /> : <QuoteContent p={p} area={area} />;
    }}
  </LayoutFrame>
);
