// Which graphic this is (22 Dec 2026). A graphic gets its `graphicId` on its first export, and `resolveAt` and
// `premiereAt` say where it starts on a timeline. An export with the same id is a new version of it, and takes its place
// in Resolve. So the next slide loaded after an export has to be a graphic of its own, not the last one with other words.
import type { Props } from "./api";

/** The graphic a new one followed on from, kept so "Replace it instead" can go back to being that one. */
export type LastGraphic = { graphicId: string; name: string; resolveAt?: Props["resolveAt"]; premiereAt?: Props["premiereAt"] };

/** Without what makes it a particular graphic: which one it is, and where it was put. */
export const withoutIdentity = (props: Props): Props => {
  const { graphicId: _id, resolveAt: _r, premiereAt: _p, lastGraphic: _l, ...rest } = props;
  return rest;
};

/** The same settings as a new graphic, remembering the exported one it follows on from. One not exported yet is as it was. */
export const asNewGraphic = (props: Props, name: string): Props =>
  props.graphicId
    ? { ...withoutIdentity(props), lastGraphic: { graphicId: props.graphicId, name, resolveAt: props.resolveAt, premiereAt: props.premiereAt } satisfies LastGraphic }
    : props;

/** Back to being the graphic it followed on from. A place it's been timed to since is kept. */
export const asLastGraphic = (props: Props): Props => {
  const last = props.lastGraphic as LastGraphic | undefined;
  if (!last) return props;
  return { ...props, lastGraphic: undefined, graphicId: last.graphicId, resolveAt: props.resolveAt ?? last.resolveAt, premiereAt: props.premiereAt ?? last.premiereAt };
};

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
