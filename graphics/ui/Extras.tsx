// Extras (14 Nov 2026): the Extras tab (add, a plain list, the chosen one's settings, always in the
// same place) and, while that tab is open, the preview's boxes to drag and size them, as Place it's.
import React, { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LABEL_TEXT_SIZE, REVEAL_STYLES, type RevealStyle, type TextAlign } from "../src/mgm/callouts";
import { asCalloutDrawn, CLEAN_TEXT_SIZE, CLEAN_THICKNESS, CURVE, drawSecondsOf, pictureBox, type Extra, EXTRA_NAMES, type ExtraKind, extraName, extraTimes, isHand, isLine, onlyPinned, PINNABLE } from "../src/mgm/extras";
import { accentOf } from "../src/mgm/shared";
import { isMapSrc, mapHasShadow, mapNaturalSize } from "../src/mgm/mapSrc";
import { brandHasLogo, brandLogoSrc, brandLogoView, isBrandLogoSrc, type LogoOn, type LogoWhich, readBrandLogoSrc } from "../src/mgm/logos";
import { onWhite } from "../src/mgm/shared";
import { useActiveBrand } from "../src/brand";
import { type PictureLook } from "../src/mgm/pictureLook";
import { measureCutout, PictureLookControls } from "./PictureLook";
import { AddMapButton, EditMapButton } from "./MapEditor";
import { CropEditor } from "./CropEditor";
import { LabelFields, LineFields } from "./LabelFields";
import { fitReveal } from "./revealFit";
import { BUILD_FIRST, buildReveals, buildSeconds } from "./builds";
import { textReveals } from "./textItems";
import { deckLayoutOf } from "./remade";
import { isOverlay } from "../src/mgm/graphicTypes.mjs";
import type { GraphicType } from "../src/mgm/registry";
import { ColourPicker } from "./ColourPicker";
import { ItemMovesPicker } from "./ItemMovesPicker";
import { snapAngle, snapTo } from "./PlaceEditor";
import { Segmented, SectionsContext, Slider, Tip } from "./controls";
import { showBeat } from "./Beats";
import { MarkersButton } from "./ResolveMarkers";
import { IMAGE_ACCEPT, newId, type Props, upload } from "./api";

// Which extra is chosen, shared by the list and the preview's boxes.
let chosen: string | null = null;
const subs = new Set<() => void>();
export const chosenExtra = {
  get: () => chosen,
  set: (id: string | null) => {
    chosen = id;
    subs.forEach((f) => f());
  },
  sub: (f: () => void) => {
    subs.add(f);
    return () => void subs.delete(f);
  },
};
const useChosen = () => useSyncExternalStore(chosenExtra.sub, chosenExtra.get);

const ADD: ExtraKind[] = ["box", "rounded", "circle", "line", "arrow", "words", "scribble", "highlight", "label", "spotlight"];
// Only on a slide's picture: a zoom on a full-screen slide's, a reveal on a slide or carousel image.
const ADD_PINNED = (type: string): ExtraKind[] => (type === "fullSlide" ? ["zoom", "reveal"] : type === "carousel" ? ["reveal"] : []);
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** A new one, in the middle of the frame: white, half solid for a box (a backing for words), a fade in and out. */
const fresh = (kind: ExtraKind): Extra => {
  const id = newId();
  // A new arrow is drawn, as the clean circle's is (27 Nov 2026); a line is straight.
  if (kind === "arrow") return { id, kind, x: 0.35, y: 0.55, w: 0.25, h: -0.1, lineStyle: "drawn", draw: true };
  if (isLine({ kind })) return { id, kind, x: 0.35, y: 0.5, w: 0.3, h: 0 };
  if (kind === "words") return { id, kind, x: 0.38, y: 0.45, w: 0.24, h: 0.1, text: "Words" };
  if (kind === "circle") return { id, kind, x: 0.43, y: 0.38, w: 0.14, h: 0.25, fill: "outline" };
  // Hand-drawn: drawn on, as by hand; a circle in one clean white stroke (27 Nov 2026), a highlighter yellow and see-through, over words.
  if (kind === "scribble") return { id, kind, x: 0.4, y: 0.3, w: 0.2, h: 0.3, draw: true, pen: "clean", rough: 0.5 };
  if (kind === "highlight") return { id, kind, x: 0.3, y: 0.46, w: 0.4, h: 0.08, draw: true, pen: "marker", colour: "#FFE14D", alpha: 0.5, behind: true };
  // As callouts were: a label in the brand colour, a spotlight darkening round it, a zoom and a reveal on a slide.
  if (kind === "label") return { id, kind, x: 0.35, y: 0.45, w: 0.3, h: 0.09, text: "Label" };
  if (kind === "spotlight" || kind === "zoom") return { id, kind, x: 0.35, y: 0.3, w: 0.3, h: 0.4 };
  if (kind === "reveal") return { id, kind, x: 0.3, y: 0.35, w: 0.4, h: 0.3 };
  return { id, kind, x: 0.3, y: 0.38, w: 0.4, h: 0.24, colour: "#000000", alpha: 0.5 };
};

/** A picture's width over its height: an upload's own, a map's frame, or the brand logo's drawn area. */
const shapeOf = (src: string, colour = ""): Promise<number> => {
  if (isBrandLogoSrc(src)) return Promise.resolve(brandLogoView(src, onWhite(colour))?.aspect ?? 2.5);
  if (isMapSrc(src)) {
    const n = mapNaturalSize(src);
    return Promise.resolve(n ? n.w / n.h : 16 / 9);
  }
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => done(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1);
    img.onerror = () => done(1);
    img.src = src;
  });
};

/** How a picture starts: measured as the slots' pictures are (a see-through one is a cut-out; one dark colour starts in white). */
const lookOf = async (src: string): Promise<PictureLook | null> => {
  if (isMapSrc(src) || isBrandLogoSrc(src)) return null;
  const m = await measureCutout(src);
  return m.cutout ? { of: src, cutout: true, tint: m.dark ? "ink" : null, shadow: !m.dark } : null;
};

/** A box of the new shape `aspect` about `e`'s middle, as tall as it was (at most 60% wide). */
const keepMiddle = (e: Extra, aspect: number, area: number) => pictureBox(aspect, { x: e.x + e.w / 2, y: e.y + e.h / 2 }, Math.abs(e.h), area);
const mapCard = (src: string) => mapHasShadow(src);

/** A picture extra for `src`, sized to its shape in an area of shape `area`, and measured. */
const freshPicture = async (src: string, area = 16 / 9, colour = ""): Promise<Extra> => {
  const [aspect, look] = await Promise.all([shapeOf(src, colour), lookOf(src)]);
  // A logo starts smaller than a picture (a sixth of the height), with no shadow.
  if (isBrandLogoSrc(src)) return { id: newId(), kind: "picture", src, noShadow: true, ...pictureBox(aspect, undefined, 1 / 6, area) };
  return { id: newId(), kind: "picture", src, ...pictureBox(aspect, undefined, undefined, area), ...(look ? { pictureLook: look } : {}) };
};

/**
 * A slide's (or carousel image's) way to its extras, on its row in Content (16 Nov 2026; it opened the callout editor
 * before): the Extras tab, with the preview paused on that slide, where a new one goes on it.
 */
export const ExtrasOnSlide: React.FC<{ beat: string; count: number; what: string }> = ({ beat, count, what }) => {
  const { setTab } = useContext(SectionsContext);
  return (
    <button
      className={count ? "has" : ""}
      title={`Shapes, labels, arrows, spotlights and more on this ${what}: opens the Extras tab with the preview on it`}
      onClick={() => {
        showBeat("main", beat, 0.6);
        chosenExtra.set(null);
        setTab("extras");
      }}
    >
      Extras{count ? ` (${count})` : ""}
    </button>
  );
};

/** The slide (or carousel image) on screen in the preview now, if any: the most visible one the player draws. */
export const slideOnScreen = (): number | null => {
  const root = document.querySelector(".stage .mgm-player");
  if (!root) return null;
  let best: { i: number; area: number } | null = null;
  for (const el of root.querySelectorAll<HTMLElement>("[data-pin-slide]")) {
    let shown = 1;
    for (let x: HTMLElement | null = el; x && x !== root; x = x.parentElement) {
      const cs = getComputedStyle(x);
      if (cs.display === "none" || cs.visibility === "hidden") shown = 0;
      shown *= parseFloat(cs.opacity) || 0;
    }
    const r = el.getBoundingClientRect();
    const area = r.width * r.height * shown;
    if (shown > 0.5 && (!best || area > best.area)) best = { i: Number(el.dataset.pinSlide), area };
  }
  return best ? best.i : null;
};

const nameOf = extraName;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Where a new line to a spot goes: off the box towards the middle of the picture. */
const spotFor = (e: Extra) => ({
  x: r4(clamp01(e.x + e.w / 2 < 0.5 ? e.x + e.w + 0.1 : e.x - 0.1)),
  y: r4(clamp01(e.y + e.h / 2 < 0.5 ? e.y + e.h + 0.1 : e.y - 0.1)),
});

/** Whether its words have a size of their own that follows its box: a label's, or those inside a box or circle. */
const sizedWords = (e: Extra) => e.kind === "label" || ((e.kind === "box" || e.kind === "circle") && !!e.text?.trim());

/**
 * Its box fitted to its words as the preview draws them now: a label round its words on one line each, keeping its
 * top-left; a box or circle round its words with room inside, about its middle. A note, if it isn't showing.
 */
const fitBoxToWords = (e: Extra, props: Props, type: string): Partial<Extra> | string => {
  const not = "It isn't showing on the preview now: move the playhead to where it is, then try again.";
  const root = document.querySelector<HTMLElement>(".stage .mgm-player");
  const wrap = root?.querySelector<HTMLElement>(`[data-extra="${e.id}"]`);
  const el = wrap?.querySelector<HTMLElement>(e.kind === "label" ? "[data-label]" : "[data-words]");
  const m = mappingOf(e, props, type, root ?? null);
  if (!root || !wrap || !el || !m || !wrap.offsetWidth) return not;
  // Measured as it would be with room to spread out: a hidden copy beside it, unwrapped.
  const probe = el.cloneNode(true) as HTMLElement;
  Object.assign(probe.style, e.kind === "label"
    ? { width: "auto", minHeight: "0", height: "auto", whiteSpace: "pre", clipPath: "none", translate: "none", visibility: "hidden" }
    : { inset: "auto", left: "0", top: "0", width: "auto", height: "auto", whiteSpace: "pre", visibility: "hidden" });
  el.parentElement!.appendChild(probe);
  const r = probe.getBoundingClientRect();
  probe.remove();
  const L = root.getBoundingClientRect();
  if (!r.width || !r.height) return not;
  const at = m.toLayer(e);
  let w = r.width / L.width;
  let h = r.height / L.height;
  if (e.kind === "label") {
    const g = m.fromLayer({ x: at.x, y: at.y, w, h });
    return { w: r4(g.w), h: r4(g.h) };
  }
  // The room it keeps round its words: a circle's words sit in its middle 70%; a box's, inside its edge.
  const scale = wrap.getBoundingClientRect().width / wrap.offsetWidth;
  const inset = parseFloat(getComputedStyle(el).left) * scale;
  if (e.kind === "circle") (w /= 0.7), (h /= 0.7);
  else (w += (2 * inset) / L.width), (h += (2 * inset) / L.height);
  const g = m.fromLayer({ x: at.x + at.w / 2 - w / 2, y: at.y + at.h / 2 - h / 2, w, h });
  return { x: r4(g.x), y: r4(g.y), w: r4(g.w), h: r4(g.h) };
};

/** A reveal's cover matched to its slide's picture (and its box nudged clear of what it cuts through), or null if it can't be. */
const matchCover = (e: Extra, props: Props, type: string): Promise<Partial<Extra> | null> =>
  new Promise((done) => {
    const src: string | undefined = typeof e.slide === "number" ? (type === "carousel" ? props.images : props.slides)?.[e.slide] : undefined;
    if (!src || isMapSrc(src)) return done(null);
    const img = new Image();
    img.onload = () => {
      const fit = fitReveal(img, e);
      done(fit.cover ? { ...fit, ...(e.coverManual ? { cover: e.cover } : {}) } : null);
    };
    img.onerror = () => done(null);
    img.src = src;
  });

/** The Extras tab. */
export const ExtrasForm: React.FC<{ type: GraphicType; props: Props; set: (p: Props) => void }> = ({ type, props, set }) => {
  const list: Extra[] = props.extras ?? [];
  const id = useChosen();
  const e = list.find((x) => x.id === id) ?? null;
  const seconds = props.durationInSeconds ?? 8;
  const update = (patch: Partial<Extra>) => e && set({ extras: list.map((x) => (x.id === e.id ? { ...x, ...patch } : x)) });
  // On a graphic of slides, a new one goes on the slide on screen; with none there, on the frame.
  const pinnable = PINNABLE.has(type);
  const slideCount: number = pinnable ? ((type === "carousel" ? props.images : props.slides) ?? []).length : 0;
  const slideWord = type === "carousel" ? "Image" : "Slide";
  const add = (kind: ExtraKind, ready?: Extra) => {
    const n = ready ?? fresh(kind);
    // A zoom or reveal is always on a slide: the one on screen, else the first.
    const on = pinnable ? (slideOnScreen() ?? (onlyPinned(n) ? 0 : null)) : null;
    const made: Extra = on === null ? n : { ...n, slide: on, behind: undefined };
    // A picture arrives after its upload: added to the extras as they are by then.
    set({ extras: [...(ready ? (latest.current.extras ?? []) : list), made] });
    chosenExtra.set(n.id);
    if (kind === "reveal") void matchCover(made, props, type).then((fit) => fit && setLatest(made.id, fit));
  };
  // A picture or map: uploaded first, sized to its shape on the frame, or on the slide's picture if it goes on one.
  const [pictureNote, setPictureNote] = useState("");
  const [cropping, setCropping] = useState(false);
  // The shape of what a picture's place is a fraction of: slide `on`'s whole picture, or the frame.
  const areaOf = async (on: number | null | undefined): Promise<number> => {
    const slideSrc: string | undefined = typeof on === "number" ? (type === "carousel" ? props.images : props.slides)?.[on] : undefined;
    return slideSrc ? shapeOf(slideSrc) : 16 / 9;
  };
  const addPicture = async (src: string) => add("picture", await freshPicture(src, await areaOf(pinnable ? slideOnScreen() : null), props.colour));
  const brandNow = useActiveBrand();
  /** The chosen picture's box after its picture or crop changes: the new shape, about its middle, as tall. */
  const reshape = async (x: Extra, aspect: number) => keepMiddle(x, aspect, await areaOf(pinnable ? x.slide : null));
  const uploadPicture = async (file: File | undefined, then: (src: string) => void) => {
    if (!file) return;
    setPictureNote("Adding the picture…");
    try {
      const { url } = await upload(file);
      setPictureNote("");
      then(url);
    } catch (err) {
      setPictureNote(`Couldn't add it: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  // A change after a wait (a reveal's cover, matched once its picture loads), to the extra as it is by then.
  const latest = useRef(props);
  latest.current = props;
  const setLatest = (xid: string, patch: Partial<Extra>) =>
    set({ extras: (latest.current.extras ?? []).map((x: Extra) => (x.id === xid ? { ...x, ...patch } : x)) });
  const pinned = !!e && pinnable && typeof e.slide === "number";
  // A reveal for each bullet or paragraph after the top line of the slide on screen, after its extras; on a full-screen
  // slide its time grows to fit them (a carousel image is held for them by itself).
  const [textNote, setTextNote] = useState("");
  const revealText = async () => {
    const on = slideOnScreen();
    const src: string | undefined = on === null ? undefined : (type === "carousel" ? props.images : props.slides)?.[on];
    if (on === null || !src) return setTextNote(`Move the playhead to the ${slideWord.toLowerCase()} first.`);
    if (isMapSrc(src)) return setTextNote("A map has no text to reveal.");
    setTextNote("Finding the text…");
    try {
      // A slide from a deck still in Recent decks is read with the deck's layout, as when it was added.
      const deck = await deckLayoutOf(src);
      const reveals = await textReveals(src, deck?.paragraphs, deck?.layout);
      if (!reveals.length) return setTextNote("No text found to reveal. It works on text on a plain background.");
      const now: Extra[] = latest.current.extras ?? [];
      const mine = now.filter((x) => x.slide === on);
      const first = mine.length ? Math.round(Math.max(...mine.map((x) => (x.kind === "reveal" ? (x.at ?? 0.5) + drawSecondsOf(x) + 1 : (x.at ?? 0.5) + 0.3))) * 100) / 100 : BUILD_FIRST;
      const added = buildReveals({ reveals }, on, newId, first);
      const own = props.slideTimes?.[on] || props.slideSeconds || 8;
      const needed = type === "fullSlide" ? Math.ceil(buildSeconds(reveals.length + 1, first) * 2) / 2 : 0;
      const slideTimes = needed > own ? (props.slides ?? []).map((_: string, k: number) => (k === on ? needed : (props.slideTimes?.[k] ?? null))) : undefined;
      set({ extras: [...now, ...added], ...(slideTimes ? { slideTimes } : {}) });
      chosenExtra.set(added[0].id);
      setTextNote(`Added ${added.length} reveal${added.length === 1 ? "" : "s"} on ${slideWord.toLowerCase()} ${on + 1}${slideTimes ? `, and it's now ${needed}s` : ""}. Remove or resize any that split the text wrongly.`);
    } catch (err) {
      setTextNote(`Couldn't read the ${slideWord.toLowerCase()} (${(err as Error).message}).`);
    }
  };
  // Moving it on or off a slide: its times start again from the slide's (or the graphic's) default.
  // It stays where it is on screen: its box is measured through the slide as the preview shows it now (if that slide
  // isn't showing, it can't be, and keeps its numbers).
  const [onNote, setOnNote] = useState("");
  const [fitNote, setFitNote] = useState("");
  useEffect(() => (setOnNote(""), setFitNote("")), [id]);
  const fitBox = () => {
    if (!e) return;
    const fit = fitBoxToWords(e, props, type);
    if (typeof fit === "string") return setFitNote(fit);
    setFitNote("");
    update(fit);
  };
  // Left, centre or right for the words in their box (2 Dec 2026); `usual` is what an extra of this kind does unset.
  const alignField = (usual: TextAlign) => (
    <>
      <label>Align</label>
      <Segmented
        value={e?.textAlign ?? usual}
        options={[["left", "Left"], ["center", "Centre"], ["right", "Right"]]}
        onChange={(v: TextAlign) => update({ textAlign: v === usual ? undefined : v })}
      />
    </>
  );
  const fitButton = (
    <>
      <div className="tool-row">
        <button onClick={fitBox} title="Make its box just big enough for its words, as the preview shows them now">Fit box to text</button>
      </div>
      {fitNote && <p className="hint warn">{fitNote}</p>}
    </>
  );
  // Their order is the order they're drawn in: higher in the list is underneath.
  const shift = (i: number, by: number) => {
    const next = [...list];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x);
    set({ extras: next });
  };
  const setOn = (v: string) => {
    if (!e) return;
    const { [`extra:${e.id}`]: _drop, ...rest } = props.itemTimes ?? {};
    const times = Object.keys(rest).length ? rest : null;
    const next: Extra = v === "frame" ? { ...e, slide: undefined, at: undefined, until: undefined } : { ...e, slide: Number(v), at: e.at ?? 0.5, behind: undefined };
    const layer = document.querySelector<HTMLElement>(".stage .mgm-player");
    const from = mappingOf(e, props, type, layer);
    const to = mappingOf(next, props, type, layer);
    const r4b = (n: number) => Math.round(n * 10000) / 10000;
    let place = {};
    if (from && to) {
      const g = to.fromLayer(from.toLayer(e));
      place = { x: r4b(g.x), y: r4b(g.y), w: r4b(g.w), h: r4b(g.h) };
      setOnNote("");
    } else setOnNote(`${slideWord} ${(from ? next.slide : e.slide)! + 1} isn't on the preview now, so it couldn't keep its place: move the playhead there and drag it.`);
    set({ extras: list.map((x) => (x.id === e.id ? { ...next, ...place } : x)), itemTimes: times });
  };
  const remove = (x: Extra) => {
    const { [`extra:${x.id}`]: _gone, ...rest } = props.itemTimes ?? {};
    set({ extras: list.filter((y) => y.id !== x.id), itemTimes: Object.keys(rest).length ? rest : null });
    if (id === x.id) chosenExtra.set(null);
  };
  // Its own times, in itemTimes, as the timeline sets them.
  const setTime = (part: "at" | "until", v: number | null) => {
    if (!e) return;
    const key = `extra:${e.id}`;
    const own = { ...(props.itemTimes?.[key] ?? {}) };
    if (v === null) delete own[part];
    else own[part] = r2(Math.max(0, v));
    const times = { ...(props.itemTimes ?? {}), [key]: own };
    if (!Object.keys(own).length) delete times[key];
    set({ itemTimes: Object.keys(times).length ? times : null });
  };
  const t = e ? (pinned ? { at: e.at ?? 0.5, until: e.until ?? null } : extraTimes(e, props.itemTimes, seconds, props.animation)) : null;
  const ownUntil = e ? (pinned ? e.until : props.itemTimes?.[`extra:${e.id}`]?.until) : null;
  const setWhen = (part: "at" | "until", v: number | null) =>
    pinned ? update(part === "at" ? { at: v === null ? undefined : r2(Math.max(0, v)) } : { until: v === null ? undefined : r2(Math.max(0, v)) }) : setTime(part, v);
  const shape = e && (e.kind === "box" || e.kind === "rounded" || e.kind === "circle");
  // Drawn by the callouts' code: they come in their own way, so the moves, turning and outline aren't theirs.
  const callout = !!e && asCalloutDrawn(e);
  const canDraw = e && !callout && (isLine(e) || isHand(e) || (shape && e.fill === "outline"));
  const brand = !isOverlay(type as Parameters<typeof isOverlay>[0], props);
  const brandHex = accentOf(props.colour ?? "");
  const pointed = !!e && (e.kind === "label" || e.kind === "box" || e.kind === "circle");
  const plain = !!e && !callout;

  return (
    <>
      <label>
        Add <Tip text="Shapes, lines, arrows, words, pictures and maps on top of the graphic, each with its own place and time. Drag them on the preview while this tab is open." />
      </label>
      <div className="tool-row extras-add">
        {[...ADD, ...ADD_PINNED(type)].map((k) => (
          <button key={k} onClick={() => add(k)} title={onlyPinned({ kind: k }) ? `On a ${slideWord.toLowerCase()}: ${k === "zoom" ? "zooms in on an area of it" : "uncovers an area of it"}` : undefined}>{EXTRA_NAMES[k]}</button>
        ))}
        <label className="filebtn" title="A picture, logo or icon from this Mac, placed and timed like the others">
          Picture…
          <input type="file" accept={IMAGE_ACCEPT} hidden onChange={(ev) => (void uploadPicture(ev.target.files?.[0], (src) => void addPicture(src)), (ev.target.value = ""))} />
        </label>
        <AddMapButton label="Map…" onAdd={(src) => void addPicture(src)} />
        <button onClick={() => void addPicture(brandLogoSrc("primary"))} title="The brand's logo, in the version for the graphic's colour">Logo</button>
      </div>
      {!brandHasLogo(brandNow, "primary") && list.some((x) => isBrandLogoSrc(x.src)) && <p className="hint">This brand has no logo yet: add one in Settings › Brands. Until then it shows as an outline.</p>}
      {pictureNote && <p className="hint">{pictureNote}</p>}
      {pinnable && (
        <>
          <div className="tool-row">
            <button onClick={() => void revealText()} title={`A reveal for each bullet or paragraph on the ${slideWord.toLowerCase()} on the preview, one after another; the top line stays`}>
              Reveal the text
            </button>
          </div>
          {textNote && <p className="hint">{textNote}</p>}
        </>
      )}
      {list.length > 0 && (
        <div className="extras-list">
          {list.map((x, i) => {
            const onSlide = pinnable && typeof x.slide === "number";
            const xt = onSlide ? { at: x.at ?? 0.5 } : extraTimes(x, props.itemTimes, seconds, props.animation);
            return (
              <div key={x.id} className={`extras-row${x.id === id ? " on" : ""}`} onClick={() => chosenExtra.set(x.id === id ? null : x.id)}>
                <span className="extras-name">{nameOf(x)}</span>
                <span className="muted">{onSlide ? `${slideWord} ${x.slide! + 1} · ` : ""}{xt.at}s{x.behind && !onSlide ? " · behind" : ""}</span>
                <button className="nudge" title="Up the list: drawn under the ones below it" disabled={i === 0} onClick={(ev) => (ev.stopPropagation(), shift(i, -1))}>↑</button>
                <button className="nudge" title="Down the list: drawn over the ones above it" disabled={i === list.length - 1} onClick={(ev) => (ev.stopPropagation(), shift(i, 1))}>↓</button>
                <button className="remove" title="Remove it" onClick={(ev) => (ev.stopPropagation(), remove(x))}>×</button>
              </div>
            );
          })}
        </div>
      )}
      {/* Every graphic's extras can be timed from Resolve markers (16 Nov 2026), in a colour of their own beside the graphic's
          own markers. Pinned to a full-screen slide's slides, they're timed with the slides, from its Timing tab. */}
      {type !== "callout" && list.some((x) => !(pinnable && typeof x.slide === "number") || type === "carousel") && (
        <>
          <MarkersButton type={type} props={props} set={set} />
          <p className="hint">Mark where each extra should come in. On a graphic with markers of its own, give the extras' markers a colour of their own.</p>
        </>
      )}
      {!list.length && <p className="hint">Nothing added yet. A box behind the words helps them read over busy footage; an arrow or a label points something out.</p>}
      {list.length > 0 && !e && <p className="hint">Choose one in the list, or click it on the preview, to change it.</p>}
      {e && t && (
        <>
          <h3 className="sub-head">{isBrandLogoSrc(e.src) ? "Logo" : EXTRA_NAMES[e.kind]}</h3>
          {pinnable && (
            <>
              <label>
                On <Tip text={`On a ${slideWord.toLowerCase()}, it's pinned to its picture: it follows the crop and zoom, moves with it in the list, and its times are from when it comes in. On the frame, it's on the screen for the whole graphic.`} />
              </label>
              <select value={pinned ? String(e.slide) : "frame"} onChange={(ev) => setOn(ev.target.value)}>
                {!onlyPinned(e) && <option value="frame">The frame</option>}
                {Array.from({ length: slideCount }, (_, i) => (
                  <option key={i} value={i}>{slideWord} {i + 1}</option>
                ))}
              </select>
              {onNote && <p className="hint warn">{onNote}</p>}
              {pinned && slideOnScreen() !== e.slide && <p className="hint">Move the playhead to {slideWord.toLowerCase()} {e.slide! + 1} to drag it on the preview.</p>}
            </>
          )}
          {e.kind === "picture" && isBrandLogoSrc(e.src) && (
            <LogoFields
              src={e.src}
              hasSecondary={brandHasLogo(brandNow, "secondary")}
              noShadow={!!e.noShadow}
              onShadow={(on) => update({ noShadow: !on || undefined })}
              onChange={(src) => void shapeOf(src, props.colour).then((a) => reshape(e, a)).then((box) => setLatest(e.id, { src, ...box }))}
            />
          )}
          {e.kind === "picture" && e.src && !isBrandLogoSrc(e.src) && (
            <>
              <div className="tool-row">
                {isMapSrc(e.src) ? (
                  <EditMapButton className="" src={e.src} onChange={(src) => void shapeOf(src).then((a) => reshape(e, a)).then((box) => setLatest(e.id, { src, ...box }))} />
                ) : (
                  <>
                    <label className="filebtn" title="Another picture in its place, sized to its shape">
                      Replace…
                      <input type="file" accept={IMAGE_ACCEPT} hidden onChange={(ev) => (void uploadPicture(ev.target.files?.[0], (src) => void Promise.all([shapeOf(src).then((a) => reshape(e, a)), lookOf(src)]).then(([box, look]) => setLatest(e.id, { src, crop: undefined, pictureLook: look ?? undefined, ...box }))), (ev.target.value = ""))} />
                    </label>
                    <button className={e.crop ? "has" : ""} onClick={() => setCropping(true)}>{e.crop ? "Cropped" : "Crop"}</button>
                  </>
                )}
              </div>
              {cropping && !isMapSrc(e.src) && (
                <CropEditor
                  src={e.src}
                  crop={e.crop}
                  what="picture"
                  onClose={() => setCropping(false)}
                  // Its box takes the new shape, about its middle.
                  onChange={(crop) => void shapeOf(e.src!).then((a) => reshape(e, crop ? (a * (1 - crop.l - crop.r)) / (1 - crop.t - crop.b || 1) : a)).then((box) => setLatest(e.id, { crop: crop ?? undefined, ...box }))}
                />
              )}
              <PictureLookControls src={e.src} look={e.pictureLook && (!e.pictureLook.of || e.pictureLook.of === e.src) ? e.pictureLook : {}} colour={props.colour} colourOnly onChange={(l) => update({ pictureLook: { ...l, of: e.src } })} />
              {(!isMapSrc(e.src) || mapCard(e.src)) && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={e.pictureLook?.cutout && e.pictureLook.of === e.src ? !!e.pictureLook.shadow : !e.noShadow}
                    onChange={(ev) => (e.pictureLook?.cutout && e.pictureLook.of === e.src ? update({ pictureLook: { ...e.pictureLook, shadow: ev.target.checked } }) : update({ noShadow: !ev.target.checked || undefined }))}
                  />{" "}
                  Shadow
                </label>
              )}
            </>
          )}
          {e.kind === "words" && (
            <>
              <label>Words</label>
              <textarea rows={2} value={e.text ?? ""} onChange={(ev) => update({ text: ev.target.value })} />
              {alignField("center")}
              <p className="hint">The words fill their box: drag a corner on the preview to make them bigger or smaller.</p>
            </>
          )}
          {e.kind === "label" && (
            <>
              <label>Words</label>
              <textarea rows={2} value={e.text ?? ""} onChange={(ev) => update({ text: ev.target.value })} />
              <Slider label="Text size" value={e.textSize ?? LABEL_TEXT_SIZE} min={16} max={120} step={2} fmt={(v) => `${v} px`} onChange={(v) => update({ textSize: v })} />
              {alignField("left")}
              {fitButton}
              <p className="hint">The box is as wide as you draw it, and as tall as its words need. Sizing it by a corner sizes the words with it.</p>
              <LabelFields label={e} fallback={brandHex} backTo="the brand colour" showLineEnd={false} onChange={(patch) => update(patch as Partial<Extra>)} />
              {e.look !== "outline" && (
                <label className="check">
                  <input type="checkbox" checked={!!e.outline} onChange={(ev) => update({ outline: ev.target.checked || undefined })} /> Outline round the box
                </label>
              )}
            </>
          )}
          {shape && (
            <>
              <label>Shape</label>
              <Segmented value={e.fill ?? "solid"} options={[["solid", "Filled"], ["outline", "Outline"]]} onChange={(v) => update({ fill: v as Extra["fill"], ...(v === "solid" ? { draw: undefined } : {}) })} />
            </>
          )}
          {(e.kind === "box" || e.kind === "circle") && (
            <>
              <label>
                Words inside <span className="muted">(optional)</span>
              </label>
              <textarea rows={2} value={e.text ?? ""} onChange={(ev) => update({ text: ev.target.value || undefined })} />
              {!!e.text?.trim() && (
                <>
                  <Slider label="Text size" value={e.textSize ?? LABEL_TEXT_SIZE} min={16} max={120} step={2} fmt={(v) => `${v} px`} onChange={(v) => update({ textSize: v })} />
                  {alignField("center")}
                  {fitButton}
                  <label>Text colour</label>
                  <Segmented value={e.textColour ? "one" : "auto"} options={[["auto", e.fill === "outline" ? "White" : "Automatic"], ["one", "A colour"]]} onChange={(v) => update({ textColour: v === "one" ? "#FFFFFF" : undefined })} />
                  {e.textColour && <ColourPicker value={e.textColour} onChange={(c) => update({ textColour: c })} />}
                </>
              )}
            </>
          )}
          {pointed && (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!e.pointer}
                  onChange={(ev) => update(ev.target.checked ? { pointer: spotFor(e), ...(e.kind === "label" ? {} : { bend: e.bend ?? true, lineEnd: e.lineEnd ?? "diamond" }) } : { pointer: undefined })}
                />{" "}
                A line to a spot
              </label>
              {e.pointer && (
                <>
                  <LineFields line={e} onChange={(patch) => update(patch)} />
                  <Slider label="Line thickness" value={e.lineW ?? 1} min={0.5} max={3} step={0.1} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => update({ lineW: v })} />
                  <p className="hint">Drag the spot's handle on the preview to say where it points.</p>
                </>
              )}
              {callout && e.kind !== "label" && <p className="hint">With words inside or a line to a spot, it draws itself on (the spot, the line, then the outline) and off again, as a callout did.</p>}
            </>
          )}
          {isLine(e) && (
            <>
              <label>
                Style <Tip text="Drawn: a curving line with an open head and a faint dark edge, as the clean hand-drawn circle's arrow." />
              </label>
              <Segmented value={e.lineStyle ?? "straight"} options={[["straight", "Straight"], ["drawn", "Drawn"]]} onChange={(v) => update({ lineStyle: v === "drawn" ? "drawn" : undefined, thickness: undefined })} />
              <Slider label="Thickness" value={e.thickness ?? (e.lineStyle === "drawn" ? CLEAN_THICKNESS : 6)} min={2} max={30} step={1} fmt={(v) => `${v} px`} onChange={(v) => update({ thickness: v })} />
              {e.lineStyle === "drawn" && (
                <>
                  <BendFields e={e} update={update} />
                  <ShadeCheck e={e} update={update} />
                </>
              )}
            </>
          )}
          {shape && !callout && e.fill === "outline" && (
            <Slider label="Line thickness" value={e.thickness ?? 0} min={0} max={30} step={1} fmt={(v) => (v ? `${v} px` : "To its size")} onChange={(v) => update({ thickness: v || undefined })} />
          )}
          {e.kind === "spotlight" && (
            <>
              <label>Shape</label>
              <Segmented value={e.shape ?? "rect"} options={[["rect", "Box"], ["ellipse", "Circle"]]} onChange={(v) => update({ shape: v === "ellipse" ? "ellipse" : undefined })} />
              <p className="hint">Everything round it darkens while it's on.</p>
            </>
          )}
          {e.kind === "zoom" && <p className="hint">The slide zooms in on this area when it comes in, and back out when it goes.</p>}
          {e.kind === "reveal" && (
            <>
              <label>Uncovers</label>
              <Segmented value={e.reveal ?? "fade"} options={REVEAL_STYLES} onChange={(v: RevealStyle) => update({ reveal: v === "fade" ? undefined : v })} />
              <Slider label="Takes" value={drawSecondsOf(e)} min={0.2} max={5} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={(v) => update({ drawSeconds: v })} />
              <label>Cover colour</label>
              <ColourPicker value={e.cover ?? "#FFFFFF"} onChange={(c) => update({ cover: c, coverManual: true })} />
              <div className="tool-row">
                <span className="muted">{e.coverManual ? "Set by hand" : `Matched to the ${slideWord.toLowerCase()}`}</span>
                <button onClick={() => void matchCover({ ...e, coverManual: false }, props, type).then((fit) => fit && setLatest(e.id, { ...fit, coverManual: undefined }))}>
                  Match to the {slideWord.toLowerCase()}
                </button>
              </div>
              <p className="hint">It covers the area until it's time, then uncovers what's there. Match it again after moving or sizing the box.</p>
            </>
          )}
          {isHand(e) && (
            <>
              <label>
                Pen{e.kind === "scribble" && <Tip text="Clean: one smooth line with a faint dark edge, as Custom's Drawn on the shot. Marker and Pencil: a textured stroke, as on paper." />}
              </label>
              <Segmented
                value={e.pen ?? "pencil"}
                options={e.kind === "scribble" ? [["clean", "Clean"], ["marker", "Marker"], ["pencil", "Pencil"]] : [["pencil", "Pencil"], ["marker", "Marker"]]}
                // Each pen starts at its own thickness.
                onChange={(v) => update({ pen: v as Extra["pen"], thickness: undefined })}
              />
              {e.kind === "scribble" && (
                <>
                  <Slider label="Thickness" value={e.thickness ?? (e.pen === "clean" ? CLEAN_THICKNESS : (e.pen ?? "pencil") === "pencil" ? 6 : 12)} min={2} max={30} step={1} fmt={(v) => `${v} px`} onChange={(v) => update({ thickness: v })} />
                  <label>Goes round</label>
                  <Segmented value={String(e.loops ?? 1)} options={[["1", "Once"], ["2", "Twice"]]} onChange={(v) => update({ loops: Number(v) as 1 | 2 })} />
                </>
              )}
              <Slider label={e.pen === "clean" ? "Wobble" : "How rough"} value={e.rough ?? 0.5} min={0} max={1} step={0.05} fmt={(v) => (v < 0.15 ? "Neat" : v < 0.6 ? "A little" : "Very")} onChange={(v) => update({ rough: v })} />
              {e.kind === "scribble" && e.pen === "clean" && (
                <>
                  <ShadeCheck e={e} update={update} />
                  <label className="check">
                    <input type="checkbox" checked={!!e.pointer} onChange={(ev) => update(ev.target.checked ? { pointer: spotFor(e) } : { pointer: undefined, text: undefined, textSize: undefined })} /> With an arrow
                  </label>
                  {e.pointer && (
                    <>
                      <BendFields e={e} update={update} />
                      <label>
                        Words at its tail <span className="muted">(optional)</span>
                      </label>
                      <input value={e.text ?? ""} onChange={(ev) => update({ text: ev.target.value || undefined })} />
                      {!!e.text?.trim() && <Slider label="Text size" value={e.textSize ?? CLEAN_TEXT_SIZE} min={20} max={140} step={2} fmt={(v) => `${v} px`} onChange={(v) => update({ textSize: v })} />}
                      <p className="hint">Drag the arrow's tail on the preview. It draws on after the circle, then the words write in.</p>
                    </>
                  )}
                </>
              )}
              {e.kind === "highlight" && <p className="hint">Size its box to the words: the stroke fills its height. Behind keeps the words on top.</p>}
            </>
          )}
          {((plain && e.kind !== "picture") || e.kind === "box" || e.kind === "circle") && (
            <>
              <label>Colour</label>
              <ColourPicker value={e.colour ?? "#FFFFFF"} onChange={(c) => update({ colour: c })} />
            </>
          )}
          {plain && (
            <>
          <label>
            Outline <Tip text="A line round it, to stand out over busy footage or a slide." />
          </label>
          <Segmented value={e.edge ? "on" : "none"} options={[["none", "None"], ["on", "A colour"]]} onChange={(v) => update({ edge: v === "on" ? (e.colour && e.colour.toUpperCase() !== "#000000" ? "#000000" : "#FFFFFF") : undefined })} />
            </>
          )}
          {plain && e.edge && (
            <>
              <ColourPicker value={e.edge} onChange={(c) => update({ edge: c })} />
              <Slider label="Outline width" value={e.edgeW ?? 3} min={1} max={14} step={0.5} fmt={(v) => `${v} px`} onChange={(v) => update({ edgeW: v })} />
            </>
          )}
          {!onlyPinned(e) && <Slider label="Solid" value={e.alpha ?? 1} min={0.1} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => update({ alpha: v })} />}
          {plain && !isLine(e) && <Slider label="Turn" value={e.rot ?? 0} min={-180} max={180} step={1} fmt={(v) => `${Math.round(v)}°`} onChange={(v) => update({ rot: v || undefined })} />}
          {!pinned && plain && (
            <>
              <label>
                Sits <Tip text={brand ? "Behind: just over the brand background, under everything else." : "Behind: just over the footage, under the graphic."} />
              </label>
              <Segmented value={e.behind ? "behind" : "front"} options={[["front", "In front"], ["behind", "Behind"]]} onChange={(v) => update({ behind: v === "behind" || undefined })} />
            </>
          )}
          <label>{e.kind === "reveal" ? "Uncovers at" : "Comes in at"} (s{pinned ? ` into the ${slideWord.toLowerCase()}` : ""})</label>
          <input type="number" step={0.1} min={0} value={t.at} onChange={(ev) => setWhen("at", ev.target.value === "" ? null : Number(ev.target.value))} />
          {e.kind !== "reveal" && (
            <>
          <label>Goes at (s{pinned ? ` into the ${slideWord.toLowerCase()}` : ""})</label>
          <input
            type="number"
            step={0.1}
            min={0}
            value={typeof ownUntil === "number" ? ownUntil : ""}
            placeholder={pinned ? `With the ${slideWord.toLowerCase()}` : t.until === null ? "At the end" : `${r2(t.until)} (with the graphic)`}
            onChange={(ev) => setWhen("until", ev.target.value === "" ? null : Number(ev.target.value))}
          />
            </>
          )}
          {canDraw && (
            <label className="check">
              <input type="checkbox" checked={!!e.draw} onChange={(ev) => update({ draw: ev.target.checked || undefined })} /> Draws itself on
            </label>
          )}
          {canDraw && e.draw && (
            <Slider label="Draws on in" value={drawSecondsOf(e)} min={0.2} max={5} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={(v) => update({ drawSeconds: v })} />
          )}
          {plain && (!(canDraw && e.draw) ? (
            <ItemMovesPicker value={e.moves ?? { in: "fade-in", out: "fade-out" }} onChange={(m) => update({ moves: m })} />
          ) : (
            <ItemMovesPicker value={{ in: "fade-in", ...e.moves, out: e.moves?.out ?? "fade-out" }} onChange={(m) => update({ moves: { ...m, in: "fade-in" } })} goes />
          ))}
          <p className="hint">Drag it on the preview to move it, or {isLine(e) ? "an end to change where it runs" : plain ? "a corner to size it, or the round handle to turn it" : "a corner to size it"}. Its times can be dragged on the timeline too.</p>
        </>
      )}
    </>
  );
};

/** The faint dark edge under a clean circle or a drawn line. */
const ShadeCheck: React.FC<{ e: Extra; update: (patch: Partial<Extra>) => void }> = ({ e, update }) => (
  <label className="check" title="A faint dark edge under the line, so it reads on a bright shot">
    <input type="checkbox" checked={!e.noShade} onChange={(ev) => update({ noShade: !ev.target.checked || undefined })} /> Faint dark edge
  </label>
);

/** How far a drawn line bows, and which way. */
const BendFields: React.FC<{ e: Extra; update: (patch: Partial<Extra>) => void }> = ({ e, update }) => {
  const c = e.curve ?? CURVE;
  return (
    <>
      <Slider label="Bend" value={Math.abs(c)} min={0} max={1} step={0.05} fmt={(v) => (v < 0.05 ? "Straight" : v < 0.6 ? "A little" : "A lot")} onChange={(v) => update({ curve: r2(c < 0 ? -v : v) })} />
      <div className="tool-row">
        <button disabled={Math.abs(c) < 0.05} onClick={() => update({ curve: -c })} title="Bow it the other way">Flip the bend</button>
      </div>
    </>
  );
};

/** The preview's boxes for the extras, while the Extras tab is open: click to choose, drag to move, a corner (or a line's end) to change it. */
type Geom = Pick<Extra, "x" | "y" | "w" | "h">;
/** Where an extra's box is on the preview's layer (fractions of it), and back: itself on the frame; on a slide, through that slide's picture as drawn now (its crop, zoom and place), or null if it isn't on screen. */
const mappingOf = (e: Extra, props: Props, type: string, layer: HTMLElement | null) => {
  const id = (g: Geom) => g;
  if (!PINNABLE.has(type) || typeof e.slide !== "number") return { toLayer: id, fromLayer: id };
  if (slideOnScreen() !== e.slide || !layer) return null;
  const el = document.querySelector<HTMLElement>(`.stage .mgm-player [data-pin-slide="${e.slide}"]`);
  if (!el) return null;
  const L = layer.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const R = { l: (r.left - L.left) / L.width, t: (r.top - L.top) / L.height, w: r.width / L.width, h: r.height / L.height };
  const k = props.crops?.[e.slide] ?? { t: 0, r: 0, b: 0, l: 0 };
  const cw = 1 - k.l - k.r || 1;
  const ch = 1 - k.t - k.b || 1;
  return {
    toLayer: (g: Geom): Geom => ({ x: R.l + ((g.x - k.l) / cw) * R.w, y: R.t + ((g.y - k.t) / ch) * R.h, w: (g.w / cw) * R.w, h: (g.h / ch) * R.h }),
    fromLayer: (g: Geom): Geom => ({ x: k.l + ((g.x - R.l) / R.w) * cw, y: k.t + ((g.y - R.t) / R.h) * ch, w: (g.w / R.w) * cw, h: (g.h / R.h) * ch }),
  };
};

export const ExtrasEditor: React.FC<{ type: string; props: Props; onPatch: (patch: Props) => void }> = ({ type, props, onPatch }) => {
  const list: Extra[] = props.extras ?? [];
  const id = useChosen();
  const layer = useRef<HTMLDivElement>(null);
  // While a drag runs, the box is worked in the layer's terms (`e`), then put back in the extra's own (`back`).
  const drag = useRef<{ id: string; part: string; x: number; y: number; e: Extra; back: (g: Geom) => Geom; spot?: { x: number; y: number }; xs: number[]; ys: number[] } | null>(null);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  // Slides move and change as the preview plays, so the boxes on them are looked at again a few times a second.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => !drag.current && tick((n) => n + 1), 300);
    return () => clearInterval(t);
  }, []);
  const patch = (g: Extra) => {
    const d = drag.current;
    const own = list.find((x) => x.id === g.id);
    if (!own) return;
    const r4b = (v: number) => Math.round(v * 10000) / 10000;
    const back = d ? d.back({ x: g.x, y: g.y, w: g.w, h: g.h }) : g;
    onPatch({ extras: list.map((x) => (x.id === g.id ? { ...own, ...g, x: r4b(back.x), y: r4b(back.y), w: r4b(back.w), h: r4b(back.h) } : x)) });
  };

  const start = (e: Extra, part: string) => (ev: React.PointerEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    chosenExtra.set(e.id);
    const m = mappingOf(e, props, type, layer.current);
    if (!m) return;
    const spot = e.pointer ? m.toLayer({ ...e.pointer, w: 0, h: 0 }) : undefined;
    // The other extras on the same picture (2 Dec 2026): their edges and middles are lines to snap to as well.
    const xs: number[] = [];
    const ys: number[] = [];
    for (const o of list) {
      if (o.id === e.id || o.slide !== e.slide) continue;
      const om = mappingOf(o, props, type, layer.current);
      if (!om) continue;
      const b = om.toLayer(o);
      const [l, r] = [Math.min(b.x, b.x + b.w), Math.max(b.x, b.x + b.w)];
      const [t, bt] = [Math.min(b.y, b.y + b.h), Math.max(b.y, b.y + b.h)];
      xs.push(l, (l + r) / 2, r);
      ys.push(t, (t + bt) / 2, bt);
    }
    drag.current = { id: e.id, part, x: ev.clientX, y: ev.clientY, e: { ...e, ...m.toLayer(e) }, back: m.fromLayer, spot, xs, ys };
  };
  const move = (ev: React.PointerEvent) => {
    const d = drag.current;
    const area = layer.current?.getBoundingClientRect();
    if (!d || !area) return;
    const dx = (ev.clientX - d.x) / area.width;
    const dy = (ev.clientY - d.y) / area.height;
    const e0 = d.e;
    const g: { x?: number; y?: number } = {};
    const centre = { x: area.left + (e0.x + e0.w / 2) * area.width, y: area.top + (e0.y + e0.h / 2) * area.height };
    if (d.part === "spot" && d.spot) {
      // The spot a line points to: anywhere on the picture, snapping as an end does.
      let px = Math.min(1, Math.max(0, d.spot.x + dx));
      let py = Math.min(1, Math.max(0, d.spot.y + dy));
      if (!ev.altKey) {
        const sx = snapTo([px], d.xs);
        const sy = snapTo([py], d.ys);
        if (sx) (px += sx.by), (g.x = sx.line);
        if (sy) (py += sy.by), (g.y = sy.line);
      }
      setGuides(g);
      const own = d.back({ x: px, y: py, w: 0, h: 0 });
      return onPatch({ extras: list.map((x) => (x.id === d.id ? { ...x, pointer: { x: r4(own.x), y: r4(own.y) } } : x)) });
    }
    if (d.part === "turn") {
      const a0 = Math.atan2(d.y - centre.y, d.x - centre.x);
      const a1 = Math.atan2(ev.clientY - centre.y, ev.clientX - centre.x);
      return patch({ ...e0, rot: snapAngle((e0.rot ?? 0) + ((a1 - a0) * 180) / Math.PI, ev.altKey) || undefined });
    }
    // Turned, a corner sizes it evenly about its middle (its shape kept), as Place it does.
    if (e0.rot && /^[tb][lr]$/.test(d.part)) {
      const f = Math.max(0.1, Math.hypot(ev.clientX - centre.x, ev.clientY - centre.y) / (Math.hypot(d.x - centre.x, d.y - centre.y) || 1));
      const w = Math.max(0.01, e0.w * f);
      const h = Math.max(0.01, e0.h * f);
      return patch({ ...e0, x: r4(e0.x + (e0.w - w) / 2), y: r4(e0.y + (e0.h - h) / 2), w: r4(w), h: r4(h) });
    }
    if (d.part === "move") {
      // The box, kept on the frame, snapping by its edges and middle.
      const l0 = Math.min(e0.x, e0.x + e0.w);
      const t0 = Math.min(e0.y, e0.y + e0.h);
      const bw = Math.abs(e0.w);
      const bh = Math.abs(e0.h);
      let l = Math.min(1 - bw, Math.max(0, l0 + dx));
      let t = Math.min(1 - bh, Math.max(0, t0 + dy));
      if (!ev.altKey) {
        const sx = snapTo([l, l + bw / 2, l + bw], d.xs);
        const sy = snapTo([t, t + bh / 2, t + bh], d.ys);
        if (sx) (l += sx.by), (g.x = sx.line);
        if (sy) (t += sy.by), (g.y = sy.line);
      }
      setGuides(g);
      return patch({ ...e0, x: r4(e0.x + l - l0), y: r4(e0.y + t - t0) });
    }
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    if (d.part === "a" || d.part === "b") {
      // A line's end.
      let px = clamp((d.part === "a" ? e0.x : e0.x + e0.w) + dx);
      let py = clamp((d.part === "a" ? e0.y : e0.y + e0.h) + dy);
      if (!ev.altKey) {
        const sx = snapTo([px], d.xs);
        const sy = snapTo([py], d.ys);
        if (sx) (px += sx.by), (g.x = sx.line);
        if (sy) (py += sy.by), (g.y = sy.line);
      }
      setGuides(g);
      if (d.part === "a") return patch({ ...e0, x: r4(px), y: r4(py), w: r4(e0.x + e0.w - px), h: r4(e0.y + e0.h - py) });
      return patch({ ...e0, w: r4(px - e0.x), h: r4(py - e0.y) });
    }
    // A corner: that corner moves, the opposite one stays.
    let l = e0.x;
    let t = e0.y;
    let r = e0.x + e0.w;
    let b = e0.y + e0.h;
    if (d.part.includes("l")) l = clamp(l + dx);
    if (d.part.includes("r")) r = clamp(r + dx);
    if (d.part.includes("t")) t = clamp(t + dy);
    if (d.part.includes("b")) b = clamp(b + dy);
    if (!ev.altKey) {
      const ex = d.part.includes("l") ? l : r;
      const ey = d.part.includes("t") ? t : b;
      const sx = snapTo([ex], d.xs);
      const sy = snapTo([ey], d.ys);
      if (sx) (d.part.includes("l") ? (l += sx.by) : (r += sx.by), (g.x = sx.line));
      if (sy) (d.part.includes("t") ? (t += sy.by) : (b += sy.by), (g.y = sy.line));
    }
    setGuides(g);
    const min = 0.01;
    let w = Math.max(min, r - l);
    let h = Math.max(min, b - t);
    // A picture keeps its shape: the corner goes by whichever way it moved most, the opposite corner staying.
    if (e0.kind === "picture" && e0.w && e0.h) {
      const f = Math.max(w / Math.abs(e0.w), h / Math.abs(e0.h));
      w = Math.abs(e0.w) * f;
      h = Math.abs(e0.h) * f;
      if (d.part.includes("l")) l = e0.x + e0.w - w;
      else r = l + w;
      if (d.part.includes("t")) t = e0.y + e0.h - h;
      else b = t + h;
    }
    // Words with a size of their own grow and shrink with the box.
    const words = sizedWords(e0) ? { textSize: Math.max(8, Math.round((e0.textSize ?? LABEL_TEXT_SIZE) * Math.sqrt((w / Math.abs(e0.w || 1)) * (h / Math.abs(e0.h || 1))))) } : {};
    patch({ ...e0, ...words, x: r4(Math.min(l, r - min)), y: r4(Math.min(t, b - min)), w: r4(w), h: r4(h) });
  };
  const end = () => {
    drag.current = null;
    setGuides({});
  };

  const pct = (v: number) => `${v * 100}%`;
  return (
    <div ref={layer} className="place-layer extras-layer" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      {guides.x !== undefined && <div className="place-guide across" style={{ left: pct(guides.x) }} />}
      {guides.y !== undefined && <div className="place-guide down" style={{ top: pct(guides.y) }} />}
      {list.map((own) => {
        const m = mappingOf(own, props, type, layer.current);
        if (!m) return null;
        const e = { ...own, ...m.toLayer(own) };
        const on = e.id === id;
        if (isLine(e)) {
          const x1 = e.x;
          const y1 = e.y;
          const x2 = e.x + e.w;
          const y2 = e.y + e.h;
          return (
            <React.Fragment key={e.id}>
              <svg className="extras-line" viewBox="0 0 100 56.25" preserveAspectRatio="none">
                <line x1={x1 * 100} y1={y1 * 56.25} x2={x2 * 100} y2={y2 * 56.25} className={on ? "on" : ""} />
                <line x1={x1 * 100} y1={y1 * 56.25} x2={x2 * 100} y2={y2 * 56.25} className="hit" onPointerDown={start(own, "move")} />
              </svg>
              {on && (
                <>
                  <span className="place-corner extras-end" style={{ left: pct(x1), top: pct(y1) }} onPointerDown={start(own, "a")} title="Drag to move this end" />
                  <span className="place-corner extras-end" style={{ left: pct(x2), top: pct(y2) }} onPointerDown={start(own, "b")} title="Drag to move this end" />
                </>
              )}
            </React.Fragment>
          );
        }
        const callout = asCalloutDrawn(own);
        const spot = on && own.pointer ? m.toLayer({ ...own.pointer, w: 0, h: 0 }) : null;
        return (
          <React.Fragment key={e.id}>
            <div
              className={`place-box extras-box${on ? " on" : ""}`}
              style={{ left: pct(e.x), top: pct(e.y), width: pct(e.w), height: pct(e.h), rotate: e.rot && !callout ? `${e.rot}deg` : undefined }}
              onPointerDown={start(own, "move")}
              title={`${nameOf(e)}: drag to move`}
            >
              {on && !callout && <span className="place-turn" onPointerDown={start(own, "turn")} title="Drag to turn it (⌥ for any angle)" />}
              {on && (["tl", "tr", "bl", "br"] as const).map((c) => <span key={c} className={`place-corner ${c}`} onPointerDown={start(own, c)} title="Drag to size it" />)}
            </div>
            {spot && <span className="place-corner extras-end extras-spot" style={{ left: pct(spot.x), top: pct(spot.y) }} onPointerDown={start(own, "spot")} title="Drag to move the spot its line points to" />}
          </React.Fragment>
        );
      })}
    </div>
  );
};

/** A brand logo's choices: which logo, and which version (for the graphic's colour, or always the light or dark one). */
export const LogoFields: React.FC<{ src: string; hasSecondary: boolean; noShadow?: boolean; onShadow?: (on: boolean) => void; onChange: (src: string) => void }> = ({ src, hasSecondary, noShadow, onShadow, onChange }) => {
  const { which, on } = readBrandLogoSrc(src);
  return (
    <>
      {(hasSecondary || which === "secondary") && (
        <>
          <label>Logo</label>
          <Segmented value={which} options={[["primary", "Primary"], ["secondary", "Secondary"]]} onChange={(w: LogoWhich) => onChange(brandLogoSrc(w, on))} />
        </>
      )}
      <label>
        Version <Tip text="Which of the brand's logo files: the one for the graphic's colour, or always the one for light or dark backgrounds (over footage, pick the one that reads on it)." />
      </label>
      <Segmented value={on} options={[["auto", "For the colour"], ["light", "For light"], ["dark", "For dark"]]} onChange={(o: LogoOn) => onChange(brandLogoSrc(which, o))} />
      {onShadow && (
        <label className="check">
          <input type="checkbox" checked={!noShadow} onChange={(ev) => onShadow(ev.target.checked)} /> Shadow
        </label>
      )}
    </>
  );
};
