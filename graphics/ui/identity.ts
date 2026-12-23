// Which graphic this is (22 Dec 2026). A graphic gets its `graphicId` on its first export, and `resolveAt` and
// `premiereAt` say where it starts on a timeline. An export with the same id is a new version of it, and takes its place
// in Resolve. So the next slide loaded after an export has to be a graphic of its own, not the last one with other words.
import { GRAPHICS, type GraphicType, hasContent } from "../src/mgm/registry";
import type { Props } from "./api";

/** The graphic a new one followed on from, kept so "Replace it instead" can go back to being that one. */
export type LastGraphic = { graphicId: string; name: string; resolveAt?: Props["resolveAt"]; premiereAt?: Props["premiereAt"]; times?: Props };

/** Without what makes it a particular graphic: which one it is, and where it was put. */
export const withoutIdentity = (props: Props): Props => {
  const { graphicId: _id, resolveAt: _r, premiereAt: _p, lastGraphic: _l, draftId: _d, ...rest } = props;
  return rest;
};

/** The same settings as a new graphic, remembering the exported one it follows on from. One not exported yet is as it was. */
export const asNewGraphic = (props: Props, name: string): Props =>
  props.graphicId
    ? { ...withoutIdentity(props), lastGraphic: { graphicId: props.graphicId, name, resolveAt: props.resolveAt, premiereAt: props.premiereAt } satisfies LastGraphic }
    : props;

/** Back to being the graphic it followed on from, with its timings, as it's that one being corrected. Timed since, it keeps the new ones. */
export const asLastGraphic = (props: Props): Props => {
  const last = props.lastGraphic as LastGraphic | undefined;
  if (!last) return props;
  const timedSince = props.itemTimes || props.resolveAt || props.premiereAt;
  return { ...props, ...(timedSince ? {} : last.times), lastGraphic: undefined, graphicId: last.graphicId, resolveAt: props.resolveAt ?? last.resolveAt, premiereAt: props.premiereAt ?? last.premiereAt };
};

// What markers, what's said and dragging on the timeline set, on any graphic. The pace set by hand (the gap between
// bullets, seconds a slide) isn't here: it's part of the look, like the colour.
const TIMES = ["itemTimes", "durationInSeconds", "textDelay", "attributionDelay", "noteWait", "slideTimes", "imageTimes", "highlightAt"];

/** With the timings a new graphic of its type has (22 Dec 2026): the last content's times mean nothing for the next. */
export const withDefaultTimes = (type: GraphicType, props: Props): Props => {
  const defaults = GRAPHICS[type].defaults as Props;
  const next = { ...props };
  for (const k of TIMES) if (k in defaults) next[k] = defaults[k];
    else delete next[k];
  if (Array.isArray(props.charts)) next.charts = props.charts.map(({ at: _a, highlightAt: _h, ...c }: Props) => c);
  return next;
};

/**
 * Ready for new content to take the old's place: default timings, no place on a timeline, and, if it's been exported, a
 * new graphic. An empty one that's never been timed is as it was, so a length set before loading a slide stays.
 */
export const readyForNew = (type: GraphicType, before: Props, name: string): Props => {
  // No longer that script cue's graphic, or the one another was made from.
  const { fromScript, madeFrom, ...without } = before;
  const props = fromScript === undefined && madeFrom === undefined ? before : without;
  const timed = ["graphicId", "itemTimes", "resolveAt", "premiereAt", "slideTimes", "imageTimes", "draftId"].some((k) => props[k]);
  if (!timed && !hasContent(type, props)) return props;
  const next = withDefaultTimes(type, asNewGraphic(props, name));
  if (props.graphicId) return { ...next, lastGraphic: { ...next.lastGraphic, times: Object.fromEntries(TIMES.filter((k) => k in props).map((k) => [k, props[k]])) } };
  const { resolveAt: _r, premiereAt: _p, draftId: _d, ...rest } = next;
  return rest;
};

/** One of several things (a second chart or table) with new content: without the times its old rows or bars had. */
export const withoutTimesOf = (itemTimes: Props["itemTimes"], key: string): Props["itemTimes"] =>
  itemTimes ? Object.fromEntries(Object.entries(itemTimes).filter(([k]) => k !== key && !k.startsWith(`${key}:`))) : itemTimes;

/**
 * What an export is sent with, `id` being the new graphic's id if it is one (its first export, or Export as new).
 * `last`: the settings its last export was made with. Exported as new, it doesn't go back to that one's place on the
 * timeline, unless it's been timed again since (its place isn't the one it was last exported with).
 */
export const exportedAs = (props: Props, id: string, asNew: boolean, last: Props | undefined): Props => {
  const { lastGraphic: _l, ...own } = props;
  if (!asNew || !props.graphicId) return { ...own, graphicId: props.graphicId ?? id };
  const timedSince = (k: string) => !!last && !!props[k] && JSON.stringify(props[k]) !== JSON.stringify(last[k]);
  const { resolveAt, premiereAt, ...rest } = own;
  return { ...rest, graphicId: id, ...(timedSince("resolveAt") ? { resolveAt } : {}), ...(timedSince("premiereAt") ? { premiereAt } : {}) };
};
