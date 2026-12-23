// Pictures in a list (slides, carousel images, Pictures, the side panel's images)
// keep what belongs to each one in lists of their own, by position: crops,
// captions, times and so on. These keep those lists in step when a picture is
// added, moved or removed, so none can fall out of line with its picture.
import { type ItemTimes, renumberItems } from "../src/mgm/beats";
import type { Callout } from "../src/mgm/callouts";
import type { Extra } from "../src/mgm/extras";
import type { Crop } from "../src/mgm/templates";
import { cleanAlt, withDeckWords } from "./deckWords";

type Props = Record<string, any>;
type Lists = Record<string, unknown[]>;

/** `list` lined up with `n` pictures: missing entries are null. */
export const byPosition = <T>(n: number, list: (T | null | undefined)[] | undefined): (T | null)[] =>
  Array.from({ length: n }, (_, k) => list?.[k] ?? null);

/** Every list with entries `i` and `i + by` swapped. */
export const swapIn = <L extends Lists>(lists: L, i: number, by: number): L =>
  Object.fromEntries(
    Object.entries(lists).map(([key, list]) => {
      const next = [...list];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return [key, next];
    }),
  ) as L;

/** Every list without entry `i`. */
export const removeFrom = <L extends Lists>(lists: L, i: number): L =>
  Object.fromEntries(Object.entries(lists).map(([key, list]) => [key, list.filter((_, k) => k !== i)])) as L;

// What each position becomes when one goes (null: it went), or two swap.
export const without = (i: number) => (n: number) => (n === i ? null : n > i ? n - 1 : n);
export const swapping = (i: number, by: number) => (n: number) => (n === i ? i + by : n === i + by ? i : n);

/** Callouts follow their picture (`slide`) when it moves. */
export const calloutsSwapped = (callouts: Callout[], i: number, by: number) => callouts.map((c) => ({ ...c, slide: swapping(i, by)(c.slide) }));
/** A picture's callouts go with it; later ones move up. */
export const calloutsWithout = (callouts: Callout[], i: number) => callouts.filter((c) => c.slide !== i).map((c) => (c.slide > i ? { ...c, slide: c.slide - 1 } : c));

/** Extras pinned to a picture follow it too, and go with it (frame extras, with no `slide`, stay). */
const pinnedSwapped = (extras: Extra[], i: number, by: number) => extras.map((e) => (typeof e.slide === "number" ? { ...e, slide: swapping(i, by)(e.slide) } : e));
const pinnedWithout = (extras: Extra[], i: number) =>
  extras.filter((e) => e.slide !== i).map((e) => (typeof e.slide === "number" && e.slide > i ? { ...e, slide: e.slide - 1 } : e));

/** A picture taken out of a slide, with its crop and the description it had in the deck. */
type NewPicture = { url: string; crop: Crop | null; alt?: string; notes?: string };

/**
 * Props with `pics` on the end of the list in `keys.list`, each with its crop and
 * (if `altAsCaptions`) its description as the caption; `keys.empty` are other lists
 * that get an empty entry for each.
 */
export const withPicturesAdded = (
  props: Props,
  keys: { list: string; crops: string; captions: string; empty?: string[] },
  pics: NewPicture[],
  altAsCaptions: boolean,
): Props => {
  const have: string[] = props[keys.list] ?? [];
  const pad = (key: string) => byPosition(have.length, props[key]);
  return {
    ...props,
    deckWords: withDeckWords(props.deckWords, pics),
    [keys.list]: [...have, ...pics.map((p) => p.url)],
    [keys.crops]: [...pad(keys.crops), ...pics.map((p) => p.crop)],
    [keys.captions]: [...pad(keys.captions), ...pics.map((p) => (altAsCaptions && cleanAlt(p.alt)) || null)],
    ...Object.fromEntries((keys.empty ?? []).map((key) => [key, [...pad(key), ...pics.map(() => null)]])),
  };
};

/**
 * What belongs to each item of a list (a slide, a stat, a chart…), so it moves and goes with
 * it. `withIt`: lists by position that move and go with it. `goesWithIt`: lists by position that
 * go with a removed item but stay put when items move, as they're moments in the video.
 * `times`: its prefix in `itemTimes`. `placeTimes`: a prefix in `itemTimes` for moments in the
 * video by position, which stay put when items move but go with a removed one.
 * `callouts`: `callouts[].slide` follows it, and pinned extras' `extras[].slide`. `marksFirstOnly`: marker times (`follows`) under
 * `times` belong to the first item's place, so they're cleared when the first changes.
 * Lists a graphic doesn't have are left out, as before.
 */
export type ItemSpec = { list: string; withIt?: string[]; goesWithIt?: string[]; times?: string; placeTimes?: string; callouts?: boolean; marksFirstOnly?: boolean };

export const ITEMS = {
  slides: { list: "slides", withIt: ["crops", "slideTimes", "slideZooms", "slideFocus", "slideMoves", "captions", "looks", "slideWords", "slideText"], callouts: true },
  carouselImages: { list: "images", withIt: ["crops", "captions", "imageTimes", "looks"], callouts: true },
  pictures: { list: "pictures", withIt: ["crops", "captions", "looks"], times: "pic" },
  panelImages: { list: "panelImages", withIt: ["panelCrops", "panelCaptions", "panelLooks"], placeTimes: "image" },
  stats: { list: "stats", withIt: ["itemColours"], times: "stat" },
  charts: { list: "charts", times: "chart", marksFirstOnly: true },
  eras: { list: "eras", withIt: ["itemColours"], times: "era" },
  steps: { list: "steps", times: "fc:step" },
} satisfies Record<string, ItemSpec>;

const listsOf = (props: Props, spec: ItemSpec, keys: string[]): Lists => {
  const items: unknown[] = props[spec.list] ?? [];
  return { [spec.list]: items, ...Object.fromEntries(keys.filter((k) => props[k] != null).map((k) => [k, byPosition(items.length, props[k])])) };
};
/** `times` without the marker times under `prefix`, for when the first item changes. */
const withoutMarks = (times: ItemTimes | null | undefined, prefix: string) => {
  if (!times) return times;
  const out: ItemTimes = {};
  for (const [k, t] of Object.entries(times)) {
    if (!k.startsWith(`${prefix}:`) || !t.follows) out[k] = t;
    else if (t.until != null) out[k] = { until: t.until };
  }
  return Object.keys(out).length ? out : null;
};

/** `itemTimes` after item `i` swaps with the one `by` along (`by` 0) or goes (`by` null). */
const timesAfter = (props: Props, spec: ItemSpec, i: number, by: number | null) => {
  let times = props.itemTimes as ItemTimes | null | undefined;
  const to = by === null ? without(i) : swapping(i, by);
  if (spec.times) times = renumberItems(times, spec.times, to);
  if (spec.placeTimes && by === null) times = renumberItems(times, spec.placeTimes, to);
  if (spec.marksFirstOnly && spec.times && (i === 0 || (by !== null && i + by === 0))) times = withoutMarks(times, spec.times);
  return times;
};

/** The change that swaps item `i` with the one `by` along, with everything that belongs to it. */
export const moveItem = (props: Props, spec: ItemSpec, i: number, by: number): Props => ({
  ...swapIn(listsOf(props, spec, spec.withIt ?? []), i, by),
  ...(spec.times ? { itemTimes: timesAfter(props, spec, i, by) } : {}),
  ...(spec.callouts && props.callouts ? { callouts: calloutsSwapped(props.callouts, i, by) } : {}),
  ...(spec.callouts && props.extras ? { extras: pinnedSwapped(props.extras, i, by) } : {}),
});

/** The change that removes item `i`, with everything that belongs to it. */
export const removeItem = (props: Props, spec: ItemSpec, i: number): Props => ({
  ...removeFrom(listsOf(props, spec, [...(spec.withIt ?? []), ...(spec.goesWithIt ?? [])]), i),
  ...(spec.times || spec.placeTimes ? { itemTimes: timesAfter(props, spec, i, null) } : {}),
  ...(spec.callouts && props.callouts ? { callouts: calloutsWithout(props.callouts, i) } : {}),
  ...(spec.callouts && props.extras ? { extras: pinnedWithout(props.extras, i) } : {}),
});
