// Finding what's too quick to read (26 Dec 2026): the graphic is drawn out of sight, on the export's own page in a hidden
// frame, and its words and times read from there (src/mgm/onScreen.ts). One frame for the whole app, one graphic at a time,
// each read once until it changes. The review sheet and the text file can use `readingOf` too.
import { useEffect, useState } from "react";
import { getActiveBrand, useActiveBrand } from "../src/brand";
import type { Reading } from "../src/mgm/onScreen";
import { type GraphicType, hasContent } from "../src/mgm/registry";
import { type TooQuick, tooQuick } from "../src/mgm/tooQuick";
import type { Props } from "./api";

const WAIT_MS = 700; // after the last change
const LONGEST_MS = 30000; // for one graphic, before giving up on it
const KEEP = 200;

// What changes without changing what's drawn.
const NOT_DRAWN = new Set(["graphicId", "lastGraphic", "fromScript", "madeFrom", "resolveAt", "premiereAt", "draftId", "readOut", "deckWords", "heard"]);
const keyOf = (type: GraphicType, props: Props) =>
  JSON.stringify([type, getActiveBrand(), Object.fromEntries(Object.entries(props).filter(([k]) => !NOT_DRAWN.has(k)))]);

type Page = Window & { __MGM_READY__?: boolean; __MGM_READ__?: (type: GraphicType, props: Props) => Promise<Reading> };
let frame: HTMLIFrameElement | null = null;
const drop = () => {
  frame?.remove();
  frame = null;
};
const page = async (): Promise<Page> => {
  if (!frame) {
    frame = document.createElement("iframe");
    frame.src = "/render.html";
    frame.title = "Reads the words on screen";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    // Off the screen rather than not displayed: its words need their places.
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:1920px;height:1080px;border:0;opacity:0;pointer-events:none";
    document.body.append(frame);
  }
  for (let i = 0; i < 200; i++) {
    const w = frame?.contentWindow as Page | null;
    if (w?.__MGM_READY__ && w.__MGM_READ__) return w;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("The page that reads graphics didn't load.");
};

const kept = new Map<string, { reading: Promise<Reading>; wanted: (() => boolean)[] }>();
let queue: Promise<unknown> = Promise.resolve();

/** A graphic's words and when they're on screen. `wanted` is asked when its turn comes: one nobody wants by then isn't read. */
export const readingOf = (type: GraphicType, props: Props, wanted: () => boolean = () => true): Promise<Reading> => {
  const key = keyOf(type, props);
  const had = kept.get(key);
  if (had) {
    had.wanted.push(wanted);
    return had.reading;
  }
  const asked = [wanted];
  const sent = { ...props, __brand: getActiveBrand() };
  const reading = queue.then(async () => {
    if (!asked.some((w) => w())) throw new Error("Not wanted now");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const w = await page();
      return await Promise.race([
        w.__MGM_READ__!(type, sent),
        new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("Took too long to read")), LONGEST_MS))),
      ]);
    } catch (e) {
      drop(); // a page that's had an error starts afresh
      throw e;
    } finally {
      asked.length = 0;
      clearTimeout(timer);
    }
  });
  queue = reading.catch(() => {});
  kept.set(key, { reading, wanted: asked });
  reading.catch(() => kept.delete(key));
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return reading;
};

// Custom's words are in its canvas, and running its code again and again is slow.
const canCheck = (type: GraphicType, props: Props) => type !== "custom" && hasContent(type, props);

/** What's too quick to read in the graphic in the editor, a moment after it changes. */
export const useTooQuick = (type: GraphicType, props: Props): TooQuick | null => {
  const brand = useActiveBrand();
  const [found, setFound] = useState<{ type: GraphicType; quick: TooQuick | null } | null>(null);
  const can = canCheck(type, props);
  useEffect(() => {
    if (!can) return setFound(null);
    let live = true;
    const timer = setTimeout(() => {
      readingOf(type, props, () => live).then(
        (r) => live && setFound({ type, quick: tooQuick(r, props) }),
        () => live && setFound(null), // no warning is better than a wrong one
      );
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [type, props, brand, can]);
  return found?.type === type ? found.quick : null;
};

/** The same for each graphic on a list, by its `id`. */
export const useTooQuicks = (list: { id: string; type: GraphicType; props: Props }[]): Record<string, TooQuick> => {
  const brand = useActiveBrand();
  const [found, setFound] = useState<Record<string, TooQuick | null>>({});
  const key = JSON.stringify(list.map((g) => [g.id, g.type, g.props]));
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      const next: Record<string, TooQuick | null> = {};
      for (const g of list) {
        if (!live) return;
        if (canCheck(g.type, g.props)) next[g.id] = await readingOf(g.type, g.props, () => live).then((r) => tooQuick(r, g.props), () => null);
      }
      if (live) setFound(next);
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, brand]);
  return Object.fromEntries(list.flatMap((g) => (found[g.id] ? [[g.id, found[g.id]!]] : [])));
};
