// Kinetic text, full screen: words pop in one by one, lines slam in from
// alternate sides, or the text appears and then key words are highlighted.
// Words marked with *stars* are marked in every style: a box wipes in behind them
// and they change colour, a line wipes in under them, or they wipe to bold while
// the rest stays regular (white unless `markColour` says otherwise). Several
// statements play in turn:
// each goes once it has been in for its wait, and the next comes in.
import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, itemBeat, itemLeft, itemUntil, leaving, markedStart, short, useBeats } from "./beats";
import { textOnBox } from "./colours";
import { type Area, LayoutFrame } from "./layouts";
import { edgeOfText } from "./shared";
export { edgeOfText };
import { accentOf, type Animation, colourById, type CommonProps, EASE_OUT, EASE_POP, FONT_SANS, inkOf, ramp, wrapText } from "./shared";

export type KineticStyle = "words" | "slam" | "highlight";
export type Mark = "bold" | "outline" | "highlight" | "underline";

/** Hollow outlined letters: transparent fill with an explicit stroke colour (never currentColor) and no text-shadow. */
export const hollowStyle = (colour: string): React.CSSProperties => ({
  color: "transparent",
  WebkitTextStroke: `max(2px, 0.04em) ${colour}`,
  textShadow: "none",
});

// A statement after the first: `wait` is seconds after the one before is in (empty uses `between`).
export type MoreStatement = { text: string; wait?: number | null; at?: number | null }; // its own start, in seconds from the start of the graphic, from a Resolve marker (else the wait)

export type KineticProps = CommonProps & {
  text: string;
  more?: MoreStatement[];
  between?: number; // seconds a statement stays once it's in, before the next replaces it
  style?: KineticStyle;
  pace?: number; // seconds between words (words), lines (slam) or highlights (highlight)
  revealTimes?: (number | null)[] | null; // before 12 Nov 2026: [when the first statement starts]; now `itemTimes` `start`
  align?: "center" | "left";
  animation?: Animation;
  mark?: Mark; // how starred words are marked; empty is highlight
  markColour?: string | null; // the word, box or line; empty is white
  backdrop?: "footage" | "brand"; // brand if unset: this was its only home before it joined Text
  textColour?: string | null;
  textEdge?: "none" | "outline" | "shadow";
  edgeColour?: string | null;
  edgeAmount?: number;
  // Timed to what's said (22 Nov 2026): word by word, each word's own start is `itemTimes` `kin:<n>:word:<k>` (k counts
  // the statement's words). `said` "light" shows the words to come dim and boxes the word being said; "appear" (or
  // unset) brings each in as it's said. `popStars` pops starred words as they come.
  said?: "appear" | "light";
  popStars?: boolean;
  // A few words at a time (22 Nov 2026): word by word, only the run being said, about this many words, on one line along
  // the bottom, as subtitles are. Unset (or 0) shows them all.
  wordsAtOnce?: number;
};

/** A word's own time in a statement (`n`, 0 for the first), by its place among the statement's words. */
export const wordKey = (n: number, k: number) => `kin:${n}:word:${k}`;
/** Whether a statement's words have times of their own (from what's said). */
export const hasWordTimes = (times: KineticProps["itemTimes"], n: number) => Object.keys(times ?? {}).some((k) => k.startsWith(`kin:${n}:word:`));
const DIM = 0.35; // Light as said: the words to come

/** A highlighted word sits on its box, so it has no edge. */
export const NO_EDGE: React.CSSProperties = { WebkitTextStroke: "0", textShadow: "none" };

export const defaultKineticPace = (style: KineticStyle | undefined) =>
  style === "slam" ? 0.55 : style === "highlight" ? 0.6 : 0.2;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const LINE = 1.15;
const EMPHASIS = 1.12; // highlighted words, relative to the rest

// `tail` is punctuation straight after a highlight ("*here*."), kept outside the box.
type Word = { text: string; marked: boolean; tail?: string };

/** The user's lines, each split into words; *stars* mark words to highlight. */
export const parseKinetic = (text: string): Word[][] =>
  text
    .split("\n")
    .map((line) => {
      const words: Word[] = [];
      // Alternate plain and starred runs: "a *b c* d" → ["a ", "b c", " d"].
      line.split(/\*([^*]+)\*/).forEach((run, k) => {
        const marked = k % 2 === 1;
        const glued = !marked && words.length > 0 && /^\S/.test(run);
        const parts = run.split(/\s+/).filter(Boolean);
        parts.forEach((t, j) => {
          if (j === 0 && glued) words[words.length - 1].tail = (words[words.length - 1].tail ?? "") + t;
          else words.push({ text: t.replace(/\*/g, ""), marked });
        });
      });
      return words.filter((w) => w.text);
    })
    .filter((l) => l.length);

export const MAX_STATEMENTS = 6;
const SWAP = 0.4; // a statement goes over this long, just before the next comes in

/** The statements in order: the first from `text`, then any more. */
export const statementsOf = (p: Pick<KineticProps, "text" | "more">): MoreStatement[] => [{ text: p.text ?? "" }, ...(p.more ?? [])].slice(0, MAX_STATEMENTS);

/** Rows, size and timings for one statement (`n`) in its area. */
const kineticPlan = (p: KineticProps, area: Area, n = 0) => {
  const { width: w, height: h, u } = area;
  const style = p.style ?? "words";
  const pace = p.pace ?? defaultKineticPace(style);
  const align = p.align ?? "center";
  const hex = colourById(p.colour).hex;

  // Fit every line, wrapping long ones, at the largest size that fits.
  const parsed = parseKinetic(p.text);
  let size = Math.round(130 * u * p.textScale);
  let rows: Word[][] = [];
  const layout = (s: number) => {
    rows = [];
    for (const line of parsed) {
      // Wrap on the words' text, then hand each row its words back.
      const wrapped = wrapText(line.map((x) => x.text + (x.tail ?? "")).join(" "), w / EMPHASIS, s);
      let k = 0;
      for (const r of wrapped) {
        const n = r.split(" ").length;
        rows.push(line.slice(k, k + n));
        k += n;
      }
    }
    return rows.length * s * LINE * 1.08;
  };
  while (size > 24 && layout(size) > h) size--;
  layout(size);

  // Timings: when each word appears, and when each marked word is highlighted.
  const start = area.start;
  let order = 0;
  // How many paces after the start each word comes in (for dragging its beat).
  const steps = rows.map((row, r) =>
    row.map(() => {
      const i = order++;
      return style === "slam" ? r : style === "highlight" ? 0 : i;
    }),
  );
  // Word by word, a word with its own time (from what's said) comes then; the rest keep their pace.
  const timed = style === "words" && hasWordTimes(p.itemTimes, n);
  const appear = steps.map((row) => row.map((k) => (timed ? itemAt(p.itemTimes, wordKey(n, k), start + k * pace) : start + k * pace)));
  const lastIn = Math.max(start, ...appear.flat()) + 0.5;
  let marks = 0;
  // And each highlight: its word's step, or (highlight style) its place in the run of highlights.
  const markSteps: (number | null)[][] = rows.map((row) => row.map(() => null));
  const highlightAt = rows.map((row, r) =>
    row.map((word, j) => {
      if (!word.marked) return null;
      // Highlight style: one marked word after another once the text is in;
      // otherwise just after the word itself arrives.
      if (style === "highlight") {
        markSteps[r][j] = marks;
        return lastIn + marks++ * pace;
      }
      markSteps[r][j] = steps[r][j];
      return appear[r][j] + (style === "slam" ? 0.35 : 0.25);
    }),
  );
  // When it's all in: the last word, or the last highlight's wipe.
  const end = Math.max(lastIn, ...highlightAt.flat().map((t) => (t === null ? 0 : t + 0.35)));
  return { style, pace, align, hex, size, rows, start, appear, highlightAt, end, steps, markSteps, timed };
};

const KineticContent: React.FC<{ p: KineticProps; area: Area; id?: string; until?: number }> = ({ p, area, id, until }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { width: w, height: h, u } = area;
  const n = id ? Number(id.slice(4)) + 1 : 0;
  const plan = kineticPlan(p, area, n);
  const { style, align, hex, size, rows } = plan;
  // A statement's place among them (n, above), for its own times. Its lines and its marked words
  // each have their own: a word that's marked isn't tied to when its line comes in.
  const own = !n && markedStart(p.itemTimes) !== undefined;
  const lineKey = (r: number) => `kin:${n}:line:${style === "highlight" ? 0 : r}`;
  const markKey = (r: number, j: number) => `kin:${n}:mark:${r}-${j}`;
  // Its first line moves the whole statement (its wait), or the start with Resolve markers.
  const whole = (r: number) => r === 0 && (!!id || own);
  // Words with their own times aren't moved by their line's.
  const shifts = rows.map((_, r) => (whole(r) || plan.timed ? 0 : itemAt(p.itemTimes, lineKey(r), plan.appear[r][0]) - plan.appear[r][0]));
  const appear = plan.appear.map((row, r) => row.map((t) => t + shifts[r]));
  const highlightAt = plan.highlightAt.map((row, r) =>
    row.map((t, j) => (t === null ? null : itemAt(p.itemTimes, markKey(r, j), t + shifts[r]))),
  );
  const lineGone = (r: number) => itemUntil(p.itemTimes, lineKey(r)) ?? until;
  const underline = p.mark === "underline";
  const bold = p.mark === "bold";
  const outline = p.mark === "outline";
  const wordMark = bold || outline;
  const markName = underline ? "Underline" : bold ? "Bold" : outline ? "Hollow" : "Highlight";
  // White, or black on the brand background in White.
  const ink = p.backdrop === "footage" ? "#FFFFFF" : inkOf(p.colour);
  const markColour = p.markColour ?? ink;
  const hollowColour = p.markColour ?? p.textColour ?? ink;
  const markText = underline ? ink : textOnBox(markColour, hex);
  const textEdgeCss = outline ? edgeOfText(p, size).shapes : edgeOfText(p, size).words;
  // Every word in order, with its time and (timed) when the next one starts.
  const flat = rows.flatMap((row, r) => row.map((word, j) => ({ word, at: appear[r][j], k: plan.steps[r][j] })));
  const nextAt = (k: number) => flat[k + 1]?.at ?? null;
  const light = p.said === "light" && style === "words";
  // The box for the word being said: the graphic's colour over footage; on its own background (that colour) the ink,
  // as a highlight is.
  const boxColour = p.markColour ?? (p.backdrop === "footage" ? accentOf(p.colour) : ink);
  useBeats([
    // Timed to what's said: each word, all on one row of the timeline, to drag one that's off.
    ...(plan.timed
      ? flat.map(({ word, at, k }): Beat => ({ at, label: word.text + (word.tail ?? ""), kind: "item", key: wordKey(n, k), lane: n ? `Words ${n + 1}` : "Words", until: nextAt(k) ?? lineGone(rows.length - 1) }))
      : []),
    // Each line as its first word comes in (all at once for the highlight style).
    ...(plan.timed ? [] : style === "highlight" ? [rows.flat()] : rows).map((row, r): Beat => ({
      at: style === "highlight" ? appear[0][0] : appear[r][0],
      label: short(row.map((x) => x.text + (x.tail ?? "")).join(" ")),
      kind: "item",
      ...(whole(r) ? (id ? { id, endKey: lineKey(r) } : { key: "start", endKey: lineKey(r) }) : { key: lineKey(r) }),
      until: lineGone(r),
    })),
    ...rows.flatMap((row, r) =>
      row.flatMap((word, j): Beat[] =>
        highlightAt[r][j] === null
          ? []
          : [{ at: highlightAt[r][j]!, label: `${markName}: ${word.text}`, kind: "note", ...itemBeat(p.itemTimes, markKey(r, j)), until: itemUntil(p.itemTimes, markKey(r, j)) ?? lineGone(r) }],
      ),
    ),
  ]);

  return (
    <div
      style={{
        width: w,
        height: h,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: align === "center" ? "center" : "flex-start",
        fontFamily: FONT_SANS,
        fontWeight: bold ? 400 : 700,
        fontSize: size,
        lineHeight: LINE,
        color: p.textColour ?? ink,
        overflow: "hidden",
        ...textEdgeCss,
      }}
    >
      {rows.map((row, r) => {
        const lineT = interpolate(frame, [appear[r][0] * fps, (appear[r][0] + 0.55) * fps], [0, 1], { ...clamp, easing: EASE_OUT });
        const fromLeft = r % 2 === 0;
        const lineStyle: React.CSSProperties =
          style === "slam"
            ? { translate: `${(1 - lineT) * (fromLeft ? -1 : 1) * w * 0.6}px 0`, opacity: Math.min(1, lineT * 3) }
            : {};
        return (
          <div key={r} style={{ whiteSpace: "nowrap", margin: `${size * 0.04}px 0`, ...leaving(lineStyle, itemLeft(p.itemTimes, lineKey(r), frame, fps)) }}>
            {row.map((word, j) => {
              const t0 = appear[r][j];
              const k = plan.steps[r][j];
              let wordStyle: React.CSSProperties = {};
              // Light as said: there from the start, dim, lit as it's said; the word being said is on a box.
              const saying = light && frame / fps >= t0 && frame / fps < (nextAt(k) ?? t0 + 0.6);
              if (light) {
                const t = interpolate(frame, [t0 * fps, (t0 + 0.1) * fps], [0, 1], clamp);
                wordStyle = { opacity: DIM + (1 - DIM) * t };
              } else if (style === "words") {
                const t = interpolate(frame, [t0 * fps, (t0 + 0.4) * fps], [0, 1], clamp);
                const k = interpolate(t, [0, 1], [0.5, 1], { easing: EASE_POP });
                wordStyle = { opacity: Math.min(1, t * 2.5), scale: `${k}`, translate: `0 ${(1 - t) * 30 * u}px` };
              } else if (style === "highlight") {
                const t = ramp(frame, fps, t0, 0.6);
                wordStyle = { opacity: t, translate: `0 ${(1 - t) * 24 * u}px` };
              }
              // Starred words pop as they come: up past full size, then settle.
              if (p.popStars && word.marked && style === "words") {
                const pop = frame < t0 * fps ? 1 : interpolate(frame, [t0 * fps, (t0 + 0.45) * fps], [1.3, 1], { ...clamp, easing: EASE_POP });
                wordStyle = { ...wordStyle, scale: `${pop * Number(wordStyle.scale ?? 1)}` };
              }
              const hAt = highlightAt[r][j];
              // A mark can also go by itself, leaving the word.
              const hl = hAt === null ? 0 : ramp(frame, fps, hAt, 0.35) * itemLeft(p.itemTimes, markKey(r, j), frame, fps);
              return (
                <span
                  key={j}
                  style={{
                    position: "relative",
                    display: "inline-block",
                    // Room for any punctuation hung after a highlight.
                    marginRight: (j < row.length - 1 ? size * 0.26 : 0) + (word.tail?.length ?? 0) * size * 0.32,
                    padding: word.marked && !underline && !wordMark ? `0 ${size * 0.12}px` : undefined,
                    ...(word.marked && !underline && !wordMark ? NO_EDGE : {}),
                    fontSize: word.marked && !wordMark ? size * EMPHASIS : undefined,
                    transformOrigin: "50% 70%",
                    ...wordStyle,
                  }}
                >
                  {saying && (
                    // The word being said, on a box in the graphic's colour.
                    <span style={{ position: "absolute", left: -size * 0.08, right: -size * 0.08, top: "6%", bottom: "0%", background: boxColour, borderRadius: size * 0.06 }} />
                  )}
                  {word.marked && !wordMark && (
                    // The highlight box, or the underline, wipes in from the left.
                    <span
                      style={{
                        position: "absolute",
                        left: 0,
                        width: `${hl * 100}%`,
                        background: markColour,
                        ...(underline
                          ? { bottom: 0, height: size * 0.075, borderRadius: size * 0.04 }
                          : { top: "8%", bottom: "2%", borderRadius: size * 0.06 }),
                      }}
                    />
                  )}
                  {word.marked && wordMark ? (
                    // Sized for bold/hollow; plain text wipes over to the marked style.
                    <>
                      <span style={{ ...(bold ? { fontWeight: 700 } : {}), visibility: "hidden" }}>{word.text}</span>
                      <span style={{ position: "absolute", inset: 0, clipPath: `inset(0 0 0 ${hl * 100}%)` }}>{word.text}</span>
                      <span
                        style={{
                          position: "absolute",
                          inset: 0,
                          ...(outline ? hollowStyle(hollowColour) : { fontWeight: 700, color: markColour }),
                          clipPath: `inset(0 ${(1 - hl) * 100}% 0 0)`,
                        }}
                      >
                        {word.text}
                      </span>
                    </>
                  ) : (
                    <span style={{ position: "relative", ...(saying ? { color: textOnBox(boxColour, hex), ...NO_EDGE } : {}) }}>{word.text}</span>
                  )}
                  {word.marked && !underline && !wordMark && (
                    // The word in its colour on the box, uncovered with the box.
                    <span
                      style={{
                        position: "absolute",
                        inset: 0,
                        padding: `0 ${size * 0.12}px`,
                        color: markText,
                        clipPath: `inset(0 ${(1 - hl) * 100}% 0 0)`,
                      }}
                    >
                      {word.text}
                    </span>
                  )}
                  {word.tail && <span style={{ position: "absolute", left: "100%", bottom: 0 }}>{word.tail}</span>}
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

/** When each statement comes in: once the one before has been in for its wait. */
const statementStarts = (p: KineticProps, area: Area) => {
  const list = statementsOf(p);
  const starts: number[] = [];
  list.forEach((s, i) => {
    starts.push(i ? (typeof s.at === "number" ? Math.max(starts[i - 1], s.at) : kineticPlan({ ...p, text: list[i - 1].text }, { ...area, start: starts[i - 1] }, i - 1).end + (s.wait ?? p.between ?? 2)) : area.start);
  });
  return { list, starts };
};

/** Statements in turn, each replaced by the next; the last stays to the end. */
const Statements: React.FC<{ p: KineticProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { list, starts } = statementStarts(p, area);
  return (
    <div style={{ position: "relative", width: area.width, height: area.height }}>
      {list.map((s, i) => {
        const goes = i < list.length - 1 ? ramp(frame, fps, starts[i + 1] - SWAP, SWAP) : 0;
        // Every statement stays mounted (so the preview hears all their beats), hidden
        // when not on screen; one going rises a little as it fades.
        const hidden = frame / fps < starts[i] - 0.05 || goes >= 1;
        return (
          <div key={i} style={{ position: "absolute", inset: 0, visibility: hidden ? "hidden" : undefined, opacity: 1 - goes, translate: `0 ${-goes * 30 * area.u}px` }}>
            <KineticContent p={{ ...p, text: s.text }} area={{ ...area, start: starts[i] }} id={i ? `more${i - 1}` : undefined} until={starts[i + 1]} />
          </div>
        );
      })}
    </div>
  );
};

/** About how long the statements take (the last one in, plus a short hold), for the form's hint. */
export const kineticSeconds = (p: KineticProps) => {
  const area: Area = { width: 1920 * 0.835, height: 1080 * 0.828, start: markedStart(p.itemTimes) ?? 0.3, layout: "full", u: 1 };
  const { list, starts } = statementStarts(p, area);
  return kineticPlan({ ...p, text: list[list.length - 1].text }, { ...area, start: starts[starts.length - 1] }, list.length - 1).end + 1.5;
};

export const Kinetic: React.FC<KineticProps> = (p) => (
  <LayoutFrame {...p} layout="full" noFill={p.backdrop === "footage"}>
    {(layoutArea) => {
      // The first statement starts when the layout is in, or at its own time.
      const start = markedStart(p.itemTimes);
      const area = start !== undefined ? { ...layoutArea, start } : layoutArea;
      if ((p.style ?? "words") === "words" && (p.wordsAtOnce ?? 0) > 0 && statementsOf(p).length === 1) return <FewAtATime p={p} area={area} />;
      return statementsOf(p).length > 1 ? <Statements p={p} area={area} /> : <KineticContent p={p} area={area} />;
    }}
  </LayoutFrame>
);

/**
 * Runs of about `most` words, as subtitles break them: a run ends early after a word with a full stop, comma or the
 * like once it has half its words, or before a pause (`pauseAfter` seconds to the next word). Indices into `words`.
 */
export const wordRuns = (words: { text: string; at: number }[], most: number, pauseAfter = 0.7): [number, number][] => {
  const runs: [number, number][] = [];
  let from = 0;
  for (let i = 0; i < words.length; i++) {
    const n = i - from + 1;
    const next = words[i + 1];
    const stop = /[.,!?;:—–]["”’)]*$/.test(words[i].text) && n >= Math.ceil(most / 2);
    const pause = next && next.at - words[i].at >= pauseAfter && n >= 2;
    if (!next || n >= most || stop || pause) {
      runs.push([from, i]);
      from = i + 1;
    }
  }
  return runs;
};

/** Word by word, a few at a time: the run being said on one line along the bottom; the next replaces it. */
const FewAtATime: React.FC<{ p: KineticProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const { width: w, height: h, u } = area;
  const pace = p.pace ?? defaultKineticPace("words");
  const words = parseKinetic(p.text).flat();
  const timed = words.map((word, k) => ({ ...word, label: word.text + (word.tail ?? ""), at: itemAt(p.itemTimes, wordKey(0, k), area.start + k * pace) }));
  const runs = wordRuns(timed.map((x) => ({ text: x.label, at: x.at })), Math.max(1, Math.round(p.wordsAtOnce ?? 5)));
  const end = (durationInFrames - 1) / fps;
  // A run stays until the next starts, or a moment after its last word if there's a long pause; the last to the end.
  const until = runs.map(([, b], r) => (r < runs.length - 1 ? Math.min(timed[runs[r + 1][0]].at, timed[b].at + 1.6) : end));
  const now = runs.findIndex(([a], r) => t >= timed[a].at - (p.said === "light" ? 0.15 : 0) && t < until[r]);
  const light = p.said === "light";
  const outline = p.mark === "outline";
  const ink = p.backdrop === "footage" ? "#FFFFFF" : inkOf(p.colour);
  const hex = colourById(p.colour).hex;
  const hollowColour = p.markColour ?? p.textColour ?? ink;
  const boxColour = p.markColour ?? (p.backdrop === "footage" ? accentOf(p.colour) : ink);
  // One size for every run: the longest fits on one line, at about subtitle size or smaller.
  let size = Math.round(84 * u * p.textScale);
  const longest = runs.map(([a, b]) => timed.slice(a, b + 1).map((x) => x.label).join(" ")).sort((x, y) => y.length - x.length)[0] ?? "";
  while (size > 24 && wrapText(longest, w * 0.92, size).length > 1) size--;
  useBeats(timed.map((x, k): Beat => ({ at: x.at, label: x.label, kind: "item", key: wordKey(0, k), lane: "Words", until: timed[k + 1]?.at ?? end })));
  if (now < 0) return null;
  const [a, b] = runs[now];
  const fewEdgeCss = outline ? edgeOfText(p, size).shapes : edgeOfText(p, size).words;
  return (
    <div style={{ position: "relative", width: w, height: h }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: h * 0.04,
          textAlign: "center",
          whiteSpace: "nowrap",
          fontFamily: FONT_SANS,
          fontWeight: 600,
          fontSize: size,
          lineHeight: LINE,
          color: p.textColour ?? ink,
          ...fewEdgeCss,
        }}
      >
        {timed.slice(a, b + 1).map((x, j) => {
          const k = a + j;
          const t0 = x.at;
          const saying = light && t >= t0 && t < (k < b ? timed[k + 1].at : until[now]);
          let style: React.CSSProperties;
          if (light) style = { opacity: DIM + (1 - DIM) * interpolate(frame, [t0 * fps, (t0 + 0.1) * fps], [0, 1], clamp) };
          else {
            const s = interpolate(frame, [t0 * fps, (t0 + 0.4) * fps], [0, 1], clamp);
            style = { opacity: Math.min(1, s * 2.5), scale: `${interpolate(s, [0, 1], [0.5, 1], { easing: EASE_POP })}`, translate: `0 ${(1 - s) * 20 * u}px` };
          }
          if (p.popStars && x.marked && t >= t0) style.scale = `${Number(style.scale ?? 1) * interpolate(frame, [t0 * fps, (t0 + 0.45) * fps], [1.3, 1], { ...clamp, easing: EASE_POP })}`;
          const markedCss: React.CSSProperties = !x.marked
            ? {}
            : outline
              ? { fontWeight: 700, ...hollowStyle(saying ? textOnBox(boxColour, hex) : hollowColour) }
              : { fontWeight: 700, color: p.markColour && !saying ? p.markColour : undefined };
          const sayingCss: React.CSSProperties = saying
            ? outline && x.marked
              ? {}
              : { color: textOnBox(boxColour, hex), ...NO_EDGE }
            : {};
          return (
            <span key={k} style={{ position: "relative", display: "inline-block", marginRight: j < b - a ? size * 0.26 : 0, transformOrigin: "50% 70%", ...style }}>
              {saying && <span style={{ position: "absolute", left: -size * 0.08, right: -size * 0.08, top: "6%", bottom: "0%", background: boxColour, borderRadius: size * 0.06 }} />}
              {/* Starred words are bold (or hollow), in the colour chosen for them, a few at a time. */}
              <span style={{ position: "relative", ...markedCss, ...sayingCss }}>
                {x.text}
                {x.tail ?? ""}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
};
