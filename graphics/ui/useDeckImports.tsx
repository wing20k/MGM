// Decks and pictures coming in: a .pptx's text, charts and tables, a deck's slide
// pictures (with their builds and text reveals), a slide's separate pictures, image
// files, and files dropped on the window. Holds the pickers' state and draws them.
import React, { useEffect, useRef, useState } from "react";
import { type GraphicType, hasContent, PAGE_RULES } from "../src/mgm/registry";
import { type ChartProps, type ChartSpec, chartSpecs } from "../src/mgm/chart";
import { MAX_GRID, maxPictures } from "../src/mgm/pictures";
import { parsePoints, timelineSeconds } from "../src/mgm/timeline";
import { analyseBuilds, buildReveals, groupSteps, type Reveal, type SlideBuilds } from "./builds";
import { type DeckInfo, slideTitle, type Suggestion } from "./suggest";
import { lineReveals, textReveals } from "./textItems";
import { animatedNote, api, newId, deckApi, deckIsAt, isDeck, isImage, type Props, upload, uploadPiece } from "./api";
import { pictureAsPiece, pictureSize, type Scene, sceneProps } from "./rebuiltImport";
import { frameWidth, type Piece, type RebuiltProps, refitTo, stepsEnd } from "../src/mgm/rebuilt";
import {
  chartFromDeck,
  cleanLine,
  type Deck,
  type DeckChart,
  type DeckSlide,
  type DeckTable,
  type RecentDeck,
  type Slide,
  type SlidePicture,
  combinePictures,
  slideProps,
  tableText,
  withPickedSlides,
} from "./deck";
import { ChartPicker, DeckPicker, PicturePicker, RecentDecks, SlidePicker, type Suggest, TablePicker } from "./DeckPickers";
import { withPicturesAdded } from "./pictureLists";
import { besidePicture, mainPicture } from "./beside";
import { measured } from "./EditInRebuilder";
import { withDeckWords } from "./deckWords";
import { clipPatch, isClip, takeClip } from "./clips";
import { withoutTimesOf } from "./identity";
import { plainName } from "./scriptFiles";
import type { Crop } from "../src/mgm/templates";
import { linesInTurn, type ScriptOption, timedEach, type When } from "./scriptGraphics";

const tooManyPictures = (room: number, p: Props) => {
  const most = maxPictures(p);
  const more = most < MAX_GRID ? ` Its Grid layout takes up to ${MAX_GRID}.` : "";
  return `${room > 0 ? `Pictures takes up to ${most}${more ? " side by side" : ""}, so only the first ${room} of those went in.` : `Pictures already has ${most}. Remove one to add another.`}${more}`;
};
/** Where each kind of graphic keeps its pictures, and what goes with them. */
const PICTURE_LISTS = {
  fullSlide: { list: "slides", crops: "crops", captions: "captions", empty: ["slideTimes", "slideZooms", "slideFocus", "slideMoves"] },
  pictures: { list: "pictures", crops: "crops", captions: "captions", empty: [] as string[] },
  carousel: { list: "images", crops: "crops", captions: "captions", empty: ["imageTimes"] },
};

const mostOf = (as: keyof typeof PICTURE_LISTS, grid?: boolean) => (as === "pictures" ? maxPictures({ arrange: grid ? "grid" : "row" }) : Infinity);
/** A graphic with only these pictures: nothing of the ones that were there before. `captions`: what's said of each is its caption. */
const onlyPictures = (as: keyof typeof PICTURE_LISTS, pics: { url: string; crop: Crop | null; alt?: string; notes?: string }[], grid?: boolean, captions = true) => (p: Props): Props => {
  const lists = PICTURE_LISTS[as];
  const cleared = Object.fromEntries([lists.crops, lists.captions, ...lists.empty, "looks", "slideText", "slideWords"].map((k) => [k, undefined]));
  const how = as === "pictures" ? { arrange: grid ? "grid" : "row" } : {};
  return withPicturesAdded({ ...p, ...cleared, ...(as === "fullSlide" ? {} : { title: "" }), deckWords: undefined, ...how, extras: [], callouts: [], [lists.list]: [] }, lists, pics.slice(0, mostOf(as, grid)), captions);
};

/** The Slide Rebuilder with a slide's pieces in it. */
const rebuiltWith = (p: Props, patch: Props, scene: Scene): Props => {
  // A slide is laid out full screen; on a side panel it's fitted into the panel.
  const fitted = p.layout === "panel" ? refitTo({ ...patch, layout: "full" } as RebuiltProps, p) : {};
  const next: Props = { ...p, ...patch, ...fitted, itemTimes: {}, leftOut: scene.skipped };
  return { ...next, durationInSeconds: Math.max(5, Math.ceil(stepsEnd(next as RebuiltProps) + 2)) };
};

type Setter<T> = React.Dispatch<React.SetStateAction<T>>;

export const useDeckImports = ({
  type,
  props,
  set,
  propsByType,
  setType,
  setPropsByType,
  setError,
  setTemplateNote,
  startNew,
}: {
  type: GraphicType;
  props: Props;
  set: (patch: Props) => void;
  propsByType: Record<GraphicType, Props>;
  setType: (t: GraphicType) => void;
  setPropsByType: Setter<Record<GraphicType, Props>>;
  setError: (e: string) => void;
  setTemplateNote: (n: string) => void;
  // Puts that type's timings back to default, and makes it a new graphic if it's been exported: called before new content
  // takes the old one's place.
  startNew: (t: GraphicType) => void;
}) => {
  // Pictures go on the end of what's there, which is still the same graphic; into an emptied one, they're a new one.
  const startIfEmpty = (t: GraphicType) => {
    if (!hasContent(t, latest.current[t])) startNew(t);
  };
  const latest = useRef(propsByType);
  latest.current = propsByType;
  // A chart or table is a new graphic when it's the only one; one of several is a change to the same graphic.
  const startChart = (n: number) => {
    if (chartSpecs(latest.current.chart as ChartProps).length < 2) return startNew("chart");
    setPropsByType((all) => ({ ...all, chart: { ...all.chart, itemTimes: withoutTimesOf(all.chart.itemTimes, `chart:${n}`) } }));
  };
  const [slides, setSlides] = useState<Slide[] | null>(null);
  // The last .pptx dropped or imported, read for suggestions (shown in its pickers).
  const [suggestions, setSuggestions] = useState<{ file: File; slides: DeckInfo[]; charts: DeckChart[] } | null>(null);
  // Hidden each time a deck's picker opens (not remembered); the button shows them.
  const [showSuggestions, setShowSuggestions] = useState(false);
  const toggleSuggestions = () => setShowSuggestions((v) => !v);
  // Recently imported decks on this Mac, while the list is open.
  const [recentDecks, setRecentDecks] = useState<RecentDeck[] | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  // The separate pictures of a slide or several, open in the picture picker (over the deck picker).
  const [slidePics, setSlidePics] = useState<{
    slides: number[];
    empty?: number[];
    repeats?: number;
    pictures: SlidePicture[];
    skipped: { name: string; why: string }[];
    forPanel: boolean;
  } | null>(null);
  // The .pptx whose text picker is open, so its images can be used instead.
  const [slidesFile, setSlidesFile] = useState<File | null>(null);
  const [deckBusy, setDeckBusy] = useState("");
  const [deckCharts, setDeckCharts] = useState<DeckChart[] | null>(null);
  const [deckTables, setDeckTables] = useState<DeckTable[] | null>(null);
  // Which chart (of up to three) an import or picture goes to.
  const [chartTarget, setChartTarget] = useState(0);
  // Which table a table picked from a deck goes into (0 is the first).
  const [tableTarget, setTableTarget] = useState(0);

  // Reads a .pptx for suggestions, alongside whichever picker it opens.
  const loadSuggestions = async (file: File) => {
    if (!/\.pptx$/i.test(file.name)) return setSuggestions(null);
    if (suggestions?.file === file) return;
    try {
      const r = await deckApi<{ slides: DeckInfo[]; charts: DeckChart[] }>(`/api/pptx-deck?name=${encodeURIComponent(file.name)}`, file);
      setSuggestions({ file, ...r });
    } catch {
      setSuggestions(null); // the picker still works without them
    }
  };

  const importPptx = async (file: File) => {
    setError("");
    loadSuggestions(file);
    try {
      const r = await deckApi<{ slides: Slide[] }>("/api/pptx", file);
      setSlidesFile(file);
      setSlides(r.slides);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const setChart = (i: number, patch: Partial<ChartSpec>) => {
    // From the chart as it is by then: loading one may have just reset its timings.
    setPropsByType((all) => ({ ...all, [type]: { ...all[type], charts: chartSpecs(all[type] as ChartProps).map((c, k) => (k === i ? { ...c, ...patch } : c)) } }));
  };

  // Real charts in a .pptx, to bring their numbers into one of the charts.
  const importPptxCharts = async (file: File, chart = 0) => {
    setError("");
    setChartTarget(chart);
    loadSuggestions(file);
    try {
      const r = await deckApi<{ charts: DeckChart[] }>("/api/pptx-charts", file);
      // With no charts, the list still opens for the deck's suggestions.
      setDeckCharts(r.charts);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // Real tables in a .pptx, read with what's on each slide (which also gives its suggestions).
  const importPptxTables = async (file: File, table = 0) => {
    setError("");
    setTableTarget(table);
    try {
      const r = await deckApi<{ slides: DeckInfo[]; charts: DeckChart[] }>(`/api/pptx-deck?name=${encodeURIComponent(file.name)}`, file);
      setSuggestions({ file, ...r });
      setDeckTables(r.slides.flatMap((sl) => sl.tables.map((rows) => ({ slide: sl.n, title: slideTitle(sl), rows }))));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const pickChart = (c: DeckChart) => {
    startChart(chartTarget);
    setPropsByType((all) => ({ ...all, chart: { ...all.chart, ...chartFromDeck(all.chart as ChartProps, chartTarget, c) } }));
    setDeckCharts(null);
  };

  // A picture of a chart: an image goes straight in; a PDF or deck opens its pages to pick one.
  const chartPicture = async (file: File, chart = 0) => {
    setError("");
    setChartTarget(chart);
    if (isDeck(file)) return importDeck(file);
    try {
      const r = await upload(file);
      startChart(chart);
      setChart(chart, { image: r.url, chartType: "picture", crop: null, focus: null });
      if (r.animated) setTemplateNote(animatedNote([file.name]));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // Full-screen slide, carousel or side panel images. Files are added in name order,
  // so PowerPoint's Slide1.png, Slide2.png… land in sequence.
  const addSlideFiles = async (files: File[]) => {
    const list = files.filter(isImage).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    // Into this graphic's pictures, or onto the full-screen slide for a graphic with none.
    const target: GraphicType = PAGE_RULES[type].pictures ? type : "fullSlide";
    const slots = PAGE_RULES[target].pictures!;
    const key = slots.list;
    try {
      const urls: string[] = [];
      // Side by side has room for four; say so rather than leave some out quietly.
      const room = target === "pictures" ? maxPictures(props) - (props[key]?.length ?? 0) : list.length;
      if (list.length > room) setError(tooManyPictures(room, props));
      const animated: string[] = [];
      for (const f of list.slice(0, Math.max(0, room))) {
        const r = await upload(f);
        urls.push(r.url);
        if (r.animated) animated.push(f.name);
      }
      startIfEmpty(target);
      setPropsByType((all) => ({ ...all, [target]: { ...all[target], [key]: [...(all[target][key] ?? []), ...urls] } }));
      if (animated.length) setTemplateNote(animatedNote(animated));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // `then` adjusts the picker once it's open (a suggestion picks its slide).
  const importDeck = async (file: File, target: GraphicType = type, then?: (d: Deck) => Deck) => {
    setError("");
    // A chart, carousel or side panel only wants the slide pictures (no suggestions, builds or text).
    const picturesOnly = target === "chart" || target === "carousel" || target === "sidePanel" || target === "pictures" || target === "rebuilt";
    if (!picturesOnly) loadSuggestions(file);
    setDeckBusy(`Opening ${file.name}… (first time can take a minute: it goes through Keynote)`);
    try {
      const r = await deckApi<{ slides: DeckSlide[]; steps: DeckSlide[] }>(`/api/deck-images?name=${encodeURIComponent(file.name)}`, file);
      const steps = r.steps ?? [];
      const pptx = /\.pptx$/i.test(file.name);
      const fresh: Deck = {
        slides: r.slides,
        picked: [],
        builds: steps.length ? null : {},
        as: "reveals",
        fallback: "steps",
        text: null,
        textAs: "none",
        zoomed: [],
        ...(pptx ? { file, pictures: null } : {}),
      };
      setDeck(then ? then(fresh) : fresh);
      if (pptx) countPictures(r.slides, file);
      if (!picturesOnly) {
        if (steps.length) findBuilds(r.slides, steps);
        findText(r.slides, file);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeckBusy("");
    }
  };

  // How many separate pictures each slide has, for the pictures buttons.
  const countPictures = async (slides: DeckSlide[], file: File) => {
    try {
      const r = await deckApi<{ counts: { n: number; total: number; decoration: number }[] }>("/api/pptx-pictures", file);
      const pictures = Object.fromEntries(r.counts.map((c) => [c.n, { total: c.total, decoration: c.decoration }]));
      setDeck((d) => (d && d.slides === slides ? { ...d, pictures } : d));
    } catch {
      // Without counts there are just no pictures buttons.
    }
  };

  // `file`: the open deck's, or the deck a suggestion came from.
  const openSlidePictures = async (n: number, file = deck?.file, forPanel = false) => {
    if (!file) return;
    setError("");
    setDeckBusy(`Taking the pictures out of slide ${n}…`);
    try {
      const r = await deckApi<{ pictures: SlidePicture[]; skipped: { name: string; why: string }[] }>(`/api/pptx-pictures?slide=${n}`, file);
      setSlidePics({ slides: [n], ...r, forPanel });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeckBusy("");
    }
  };

  // The picked slides' pictures together. Slides with none are named in the picker.
  const openPickedPictures = async () => {
    if (!deck?.file) return;
    const picked = [...deck.picked].sort((a, b) => a - b);
    const withPictures = picked.filter((n) => deck.pictures?.[n]?.total);
    setError("");
    setDeckBusy(`Taking the pictures out of ${picked.length} slides…`);
    try {
      const r = await deckApi<{ slides: { n: number; pictures: SlidePicture[]; skipped: { name: string; why: string }[] }[] }>(
        `/api/pptx-pictures?slides=${withPictures.join(",")}`,
        deck.file,
      );
      setSlidePics({
        slides: picked,
        empty: picked.filter((n) => !withPictures.includes(n)),
        ...combinePictures(r.slides),
        forPanel: type === "sidePanel",
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeckBusy("");
    }
  };

  // Ticked pictures go on the end of the carousel, each with its crop (and caption).
  const makeCarousel = (pics: SlidePicture[], altAsCaptions: boolean) => {
    startIfEmpty("carousel");
    setPropsByType((all) => ({
      ...all,
      carousel: withPicturesAdded(all.carousel, { list: "images", crops: "crops", captions: "captions", empty: ["imageTimes"] }, pics, altAsCaptions),
    }));
    setType("carousel");
    setSlidePics(null);
    setDeck(null);
  };

  // Or side by side on the Pictures graphic, each with its crop (and caption).
  const showSideBySide = (pics: SlidePicture[], altAsCaptions: boolean) => {
    startIfEmpty("pictures");
    setPropsByType((all) => ({
      ...all,
      pictures: withPicturesAdded(all.pictures, { list: "pictures", crops: "crops", captions: "captions" }, pics, altAsCaptions),
    }));
    setType("pictures");
    setSlidePics(null);
    setDeck(null);
  };

  // Or on the end of the side panel's images, each with its crop (and caption).
  const addToPanel = (pics: SlidePicture[], altAsCaptions: boolean) => {
    startIfEmpty("sidePanel");
    setPropsByType((all) => ({
      ...all,
      sidePanel: withPicturesAdded(all.sidePanel, { list: "panelImages", crops: "panelCrops", captions: "panelCaptions" }, pics, altAsCaptions),
    }));
    setSlidePics(null);
    setDeck(null);
  };

  // Or each on its own full-screen slide, on the end of the slides, with its crop (and caption).
  const showOneAtATime = (pics: SlidePicture[], altAsCaptions: boolean) => {
    startIfEmpty("fullSlide");
    setPropsByType((all) => ({
      ...all,
      fullSlide: withPicturesAdded(
        all.fullSlide,
        { list: "slides", crops: "crops", captions: "captions", empty: ["slideTimes", "slideZooms", "slideFocus", "slideMoves"] },
        pics,
        altAsCaptions,
      ),
    }));
    setType("fullSlide");
    setSlidePics(null);
    setDeck(null);
  };

  // Works out each slide's builds while the picker is open.
  const findBuilds = async (slides: DeckSlide[], steps: DeckSlide[]) => {
    const done = (builds: Record<number, SlideBuilds>, buildsNote?: string) =>
      setDeck((d) => (d && d.slides === slides ? { ...d, builds, buildsNote } : d));
    try {
      const groups = await groupSteps(slides.map((s) => s.url), steps.map((s) => s.url));
      if (!groups) return done({}, "The deck's builds couldn't be matched to its slides, so slides come in finished.");
      const builds: Record<number, SlideBuilds> = {};
      for (const [i, g] of groups.entries()) if (g.length > 1) builds[slides[i].n] = await analyseBuilds(g);
      done(builds);
    } catch (e) {
      done({}, `The deck's builds couldn't be read (${(e as Error).message}), so slides come in finished.`);
    }
  };

  // Finds each slide's text items while the picker is open. A .pptx says how many
  // paragraphs each slide has, which helps split them, and where its pictures, charts
  // and tables are, which are left out; used only if the slide counts match.
  const findText = async (slides: DeckSlide[], file: File) => {
    let read: Slide[] | null = null;
    if (/\.pptx$/i.test(file.name)) {
      try {
        const r = await deckApi<{ slides: Slide[] }>("/api/pptx", file);
        if (r.slides.length === slides.length) read = r.slides;
      } catch {
        // Without them the text is still found from the pictures.
      }
    }
    // Each slide's own words (at most 600 letters), for timing the slides to what's said: kept as soon as they're read,
    // as finding the text reveals takes longer.
    const words: Record<number, string> = {};
    for (const [i, s] of slides.entries()) {
      const said = read?.[i]?.lines.join("\n").trim().slice(0, 600);
      if (said) words[s.n] = said;
    }
    setDeck((d) => (d && d.slides === slides ? { ...d, words } : d));
    const text: Record<number, Reveal[]> = {};
    for (const [i, s] of slides.entries()) {
      try {
        const r = read?.[i];
        const layout = r?.pictures && r.textBoxes ? { pictures: r.pictures, shapes: r.shapes, textBoxes: r.textBoxes, paragraphs: r.textLines } : undefined;
        const reveals = await textReveals(s.url, r?.lines.length, layout);
        if (reveals.length) text[s.n] = reveals;
      } catch {
        // A slide that can't be read just has no text reveals.
      }
    }
    setDeck((d) => (d && d.slides === slides ? { ...d, text } : d));
  };

  const addPicked = () => {
    if (!deck) return;
    const slots = PAGE_RULES[type].pictures;
    if (slots && type !== "fullSlide") {
      // Picked slide pictures become images, in deck order.
      const picked = [...deck.picked].sort((a, b) => a - b).map((n) => deck.slides[n - 1].url);
      const room = type === "pictures" ? Math.max(0, maxPictures(props) - (props.pictures?.length ?? 0)) : picked.length;
      setError(picked.length > room ? tooManyPictures(room, props) : "");
      const urls = picked.slice(0, room);
      const key = slots.list;
      startIfEmpty(type);
      setPropsByType((all) => ({ ...all, [type]: { ...all[type], [key]: [...(all[type][key] ?? []), ...urls] } }));
      return setDeck(null);
    }
    startIfEmpty("fullSlide");
    // What the deck says about each one's picture, to choose a caption from.
    const infos = deck.file && suggestions?.file === deck.file ? suggestions.slides : [];
    const about = deck.picked.flatMap((n) => {
      const s = infos.find((x) => x.n === n);
      return s ? [{ url: deck.slides[n - 1].url, alt: s.alts?.length === 1 ? s.alts[0] : "", notes: s.notes }] : [];
    });
    setPropsByType((all) => ({ ...all, fullSlide: { ...withPickedSlides(all.fullSlide, deck), deckWords: withDeckWords(all.fullSlide.deckWords, about) } }));
    // Asked for text reveals, but some slides' text couldn't be split from the picture.
    const missed = deck.textAs === "reveals" && deck.text ? deck.picked.filter((n) => !deck.text![n] && !deck.builds?.[n]).sort((a, b) => a - b) : [];
    setError(
      missed.length
        ? `Slide${missed.length === 1 ? "" : "s"} ${missed.join(", ")} came in without text reveals: pictures or a busy layout got in the way of finding the lines. Add reveals by hand in Callouts.`
        : "",
    );
    setDeck(null);
  };

  const openRecentDecks = async () => {
    setError("");
    try {
      setRecentDecks((await api<{ decks: RecentDeck[] }>("/api/recent-decks")).decks);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  // A recent deck goes to the current graphic as if it had been dropped.
  const openRecentDeck = async (d: RecentDeck) => {
    setRecentDecks(null);
    try {
      const r = await fetch(`/decks/${encodeURIComponent(d.file)}`);
      if (!r.ok) throw new Error("That deck's copy has gone. Drop it in again.");
      const file = new File([await r.blob()], d.name);
      deckIsAt(file, d.file); // it's on the server already
      dropFiles([file]);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // A rebuilt slide: one slide of the open deck taken apart into pieces, with its own animation.
  const rebuildSlide = async (n: number, slideUrl: string) => {
    if (!deck?.file) return;
    setError("");
    setDeckBusy(`Taking slide ${n} apart…`);
    try {
      const scene = await deckApi<Scene>(`/api/pptx-scene?slide=${n}`, deck.file);
      if (!scene.pieces.length) throw new Error(`Slide ${n} has no pictures or words that can come in${scene.skipped.length ? ` (it has ${scene.skipped.map((s) => s.why).join("; ")})` : ""}.`);
      const patch = await sceneProps(scene, slideUrl);
      startNew("rebuilt");
      setPropsByType((all) => ({ ...all, rebuilt: rebuiltWith(all.rebuilt, patch, scene) }));
      setType("rebuilt");
      setDeck(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeckBusy("");
    }
  };

  const linesOfSlide = async (o: Extract<ScriptOption, { kind: "slide" }>, url: string, file: File) => {
    if (o.lines?.boxes) return lineReveals(url, o.lines.boxes, o.lines.pictures);
    const s = (await deckApi<{ slides: Slide[] }>("/api/pptx", file)).slides.find((x) => x.n === o.slide);
    return s?.textBoxes ? lineReveals(url, s.textBoxes.map((b) => ({ ...b, paras: b.paras ?? [] })), s.pictures, s.shapes) : null;
  };

  // A graphic a script asks for (Script.tsx), filled in and, with `when`, timed to what's said and put in its place.
  // `look` is the script's colour and background, over whatever that kind of graphic had last; `placed` finishes it off
  // (which cue it is).
  const openFromScript = async (o: ScriptOption, file: File | null, when: When | null, look: Props, placed: (all: Record<GraphicType, Props>, t: GraphicType) => Record<GraphicType, Props>, opened: (t: GraphicType) => void) => {
    setError("");
    const place = (t: GraphicType, make: (p: Props) => Props, from: number[] = []) => {
      startNew(t);
      setPropsByType((all) => {
        const next: Props = { ...make({ ...all[t], ...look }), ...look };
        return placed({ ...all, [t]: when ? timedEach(t, next, when, from) : next }, t);
      });
      opened(t);
      setType(t);
    };
    if (o.kind === "patch") return place(o.type, (p) => ({ ...p, ...o.patch }));
    if (o.kind === "none" || o.kind === "footage") return;
    if (o.kind === "clip") {
      const { file: f } = o;
      const patch = clipPatch({}, { name: f.name, sound: f.sound! }, undefined, o.picture);
      return place("clip", (p) => ({ ...p, pictures: [], crops: undefined, detail: "", extras: [], itemTimes: undefined, animation: "inOut", ...patch }));
    }
    if (o.kind === "files") return place(o.as, onlyPictures(o.as, o.pics.map((q) => ({ url: q.url, crop: null, alt: q.caption })), o.grid), o.pics.map((q) => q.of));
    if (o.kind === "fileBeside") {
      try {
        const { w, h } = await pictureSize(o.pic.url);
        const made = besidePicture({ url: o.pic.url, name: plainName(o.pic.name), crop: null, aspect: w / h }, o.words, o.source, await measured());
        return place("rebuilt", (p) => ({ ...p, ...made, notes: undefined }));
      } catch (e) {
        return setError((e as Error).message);
      }
    }
    // Nothing of the last Custom graphic: it's drawn like the script's other graphics, until it's changed.
    if (o.kind === "ask") return place("custom", (p) => ({ ...p, title: "", description: o.ask, heard: undefined, code: "", codeSettings: null, pictures: [], photos: [], extras: [], itemTimes: undefined, freeRein: false, backdrop: "brand", noCard: undefined, animation: "inOut" }));
    if (o.kind === "chart") return place("chart", (p) => ({ ...p, charts: undefined, ...chartFromDeck({ ...p, charts: undefined } as ChartProps, 0, o.chart) }));
    if (!file) return;
    setDeckBusy(`Opening slide${"slides" in o && o.slides ? `s ${o.slides.join(", ")}` : ` ${o.slide}`} of ${file.name}…${/\.pdf$/i.test(file.name) ? "" : " (a deck's first time can take a minute: it goes through Keynote)"}`);
    try {
      type Taken = { slides: { n: number; pictures: SlidePicture[]; skipped: { name: string; why: string }[]; notes?: string }[] };
      if (o.kind === "beside") {
        const pic = mainPicture(combinePictures((await deckApi<Taken>(`/api/pptx-pictures?slides=${o.slide}`, file)).slides).pictures);
        if (!pic) throw new Error(`No picture could be taken out of slide ${o.slide}. Choose another way to make this one.`);
        const { w, h } = await pictureSize(pic.url);
        const k = pic.crop ?? { t: 0, r: 0, b: 0, l: 0 };
        const made = besidePicture({ ...pic, name: pic.name, aspect: (w * (1 - k.l - k.r)) / (h * (1 - k.t - k.b)) }, o.words, o.source, await measured());
        return place("rebuilt", (p) => ({ ...p, ...made, notes: pic.notes || undefined }));
      }
      if (o.kind === "pictures") {
        const pics = combinePictures((await deckApi<Taken>(`/api/pptx-pictures?slides=${(o.slides ?? [o.slide]).join(",")}`, file)).slides).pictures.filter((p) => !p.decoration);
        if (!pics.length) throw new Error(`No pictures could be taken out of slide ${o.slide}. Choose The slide's picture for it instead.`);
        return place(o.as, onlyPictures(o.as, pics, o.grid, false), o.slides ? pics.slice(0, mostOf(o.as, o.grid)).map((q) => q.slide!) : []);
      }
      const { slides } = await deckApi<{ slides: DeckSlide[] }>(`/api/deck-images?name=${encodeURIComponent(file.name)}`, file);
      if (o.kind === "slides") {
        const urls = o.about.map((a) => slides.find((s) => s.n === (a.page ?? a.slide))?.url);
        const gone = o.slides.filter((_, i) => !urls[i]);
        if (gone.length) throw new Error(`${file.name} has no slide ${gone.join(" or ")}.`);
        const cleared = Object.fromEntries([PICTURE_LISTS.fullSlide.crops, PICTURE_LISTS.fullSlide.captions, ...PICTURE_LISTS.fullSlide.empty, "looks", "slideText", "slideWords"].map((k) => [k, undefined]));
        const deckWords = withDeckWords(undefined, o.about.map((a, i) => ({ ...a, url: urls[i]! })));
        return place("fullSlide", (p) => ({ ...p, ...cleared, slides: urls, extras: [], deckWords }), o.slides);
      }
      const url = slides.find((s) => s.n === (((o.kind === "slide" || o.kind === "remade") && o.page) || o.slide))?.url;
      if (!url) throw new Error(`${file.name} has no slide ${o.slide}.`);
      if (o.kind === "slide") {
        const none = { slides: [url], extras: [], crops: undefined, captions: undefined, slideTimes: undefined, slideZooms: undefined, slideFocus: undefined, slideMoves: undefined, slideText: undefined, slideWords: o.words ? [o.words] : undefined, deckWords: withDeckWords(undefined, [{ url, alt: o.alt, notes: o.notes }]) };
        if (!o.lines) return place("fullSlide", (p) => ({ ...p, ...none }));
        // Each line covered until it's said. A slide whose lines can't be told apart comes in whole, and says so.
        const reveals = await linesOfSlide(o, url, file).catch(() => null);
        const clean = reveals?.map((r) => ({ ...r, says: r.says.map((t) => cleanLine(t.trim())) }));
        place("fullSlide", (p) => ({ ...p, ...none, extras: clean ? buildReveals({ reveals: clean }, 0, newId) : [] }));
        if (!clean) setError(`Slide ${o.slide}'s lines couldn't be told apart on its picture, so it's all there from the start. Reveal the text, in Extras, may find some of them.`);
        return;
      }
      if (o.kind === "remade") {
        const cleared = Object.fromEntries([PICTURE_LISTS.fullSlide.crops, PICTURE_LISTS.fullSlide.captions, ...PICTURE_LISTS.fullSlide.empty, "looks"].map((k) => [k, undefined]));
        const slideText = [{ ...o.text, pictures: [{ src: url, crop: o.text.page }] }];
        const slideWords = [[o.text.heading, ...(o.text.bullets ?? [])].join("\n")];
        return place("fullSlide", (p) => ({ ...p, ...cleared, slides: [url], extras: [], slideText, slideWords, deckWords: withDeckWords(undefined, [{ url, notes: o.notes }]) }));
      }
      const scene = await deckApi<Scene>(`/api/pptx-scene?slide=${o.slide}`, file);
      if (!scene.pieces.length) throw new Error(`Slide ${o.slide} has nothing that can be taken apart. Choose The slide's picture for it instead.`);
      const patch = await sceneProps(scene, url);
      if (!patch.steps.length) patch.steps = linesInTurn(patch.pieces);
      place("rebuilt", (p) => rebuiltWith({ ...p, layout: "full" }, patch, scene));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeckBusy("");
    }
  };

  // Pictures dropped on a rebuilt slide come in as new pieces.
  const addPieces = async (files: File[]) => {
    try {
      const added: Piece[] = [];
      for (const f of files) {
        const r = await uploadPiece(f);
        added.push(await pictureAsPiece(r.url, f.name, [...(propsByType.rebuilt.pieces ?? []), ...added], frameWidth(propsByType.rebuilt) / 1080));
      }
      setPropsByType((all) => ({ ...all, rebuilt: { ...all.rebuilt, pieces: [...(all.rebuilt.pieces ?? []), ...added] } }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // Files dropped anywhere in the window go to the current graphic.
  const dropFiles = (files: File[]) => {
    if (type === "callout") {
      const still = files.find(isImage);
      if (!still) return setError("Drop a still image to draw on.");
      void upload(still).then((r) => set({ frameStill: r.url }), (e: Error) => setError(e.message));
      return;
    }
    if (type === "clip") {
      const clip = files.find((f) => isClip(f.name));
      const picture = files.find(isImage);
      if (!clip && !picture) return setError("Drop a sound or video clip, or a picture for its card.");
      setDeckBusy(`Reading ${(clip ?? picture)!.name}…`);
      return void (async () => {
        const url = picture && (await upload(picture)).url;
        const taken = clip && (await takeClip(clip));
        const now = propsByType.clip;
        set({ ...(taken ? clipPatch(now, taken, undefined, now.pictures?.length ? undefined : taken.still) : {}), ...(url ? { pictures: [url], crops: undefined } : {}) });
      })().catch((e: Error) => setError(e.message)).finally(() => setDeckBusy(""));
    }
    const deckFile = files.find(isDeck);
    if (type === "rebuilt") {
      if (deckFile) return /\.pptx$/i.test(deckFile.name) ? void importDeck(deckFile) : setError("The Slide Rebuilder needs the .pptx: Keynote and PDF slides can't be taken apart.");
      const pictures = files.filter((f) => isImage(f) || /\.svg$/i.test(f.name));
      if (pictures.length) return void addPieces(pictures);
      return setError("Drop a .pptx to rebuild one of its slides, or pictures to add as pieces.");
    }
    if (type === "fullSlide" || type === "carousel" || type === "pictures") {
      if (deckFile) importDeck(deckFile);
      else if (files.some(isImage)) addSlideFiles(files);
      else setError("Drop slide images, or a .pptx, Keynote or PDF file.");
    } else if (type === "chart") {
      // A deck's charts go to the first drawn chart; a picture to the first picture chart.
      const image = files.find(isImage);
      const specs = chartSpecs(props as ChartProps);
      const drawnAt = specs.findIndex((c) => (c.chartType ?? "bar") !== "picture");
      const pictureAt = Math.max(0, specs.findIndex((c) => c.chartType === "picture"));
      if (deckFile && /\.pptx$/i.test(deckFile.name) && drawnAt >= 0) importPptxCharts(deckFile, drawnAt);
      else if (deckFile) chartPicture(deckFile, pictureAt);
      else if (image) chartPicture(image, pictureAt);
      else setError("Drop a .pptx with a chart, or a picture, PDF or deck page of one.");
    } else if (type === "table") {
      if (deckFile && /\.pptx$/i.test(deckFile.name)) importPptxTables(deckFile);
      else setError("Drop a .pptx with a table in it, or paste the table from Excel or Word.");
    } else if (type === "sidePanel" && deckFile && !/\.pptx$/i.test(deckFile.name)) {
      // A Keynote or PDF has no text to read, only its pages' pictures.
      importDeck(deckFile);
    } else if (type === "sidePanel" && !deckFile && files.some(isImage)) {
      addSlideFiles(files);
    } else if (type === "framed" && !deckFile && files.some(isImage)) {
      // The picture the corners close on at the end (Corners only).
      if ((props.style ?? "corners") !== "corners") return setError("A picture to close on works with the Corners style: choose it under Style first.");
      void upload(files.find(isImage)!).then((r) => set({ closePicture: r.url }), (e: Error) => setError(e.message));
    } else if (type === "custom") {
      // A deck's text has nowhere to go on Custom (it used to land in props Custom never reads).
      setError("Nothing to drop on Custom: add its pictures and photos in the form.");
    } else if (type !== "lowerThird") {
      if (deckFile && /\.pptx$/i.test(deckFile.name)) importPptx(deckFile);
      else setError("Drop a .pptx here to import its text. Slide images go on Slides.");
    } else {
      setError("Nothing to drop on the lower third.");
    }
  };

  const pickSlide = (sl: Slide) => {
    const r = slideProps(type, sl.lines);
    if (r.patch) {
      startNew(type);
      set(r.patch);
    }
    else setError(r.error);
    setSlides(null);
  };

  // A suggestion: the graphic opens with the slide in it. A full-screen slide
  // opens the slide picker with it picked, ready to add.
  const applySuggestion = (sg: Suggestion, n: number) => {
    if (!suggestions) return;
    const closeAll = () => (setSlides(null), setDeck(null), setDeckCharts(null), setDeckTables(null));
    if (sg.kind === "text") {
      const r = sg.type === "sidePanel" ? { patch: { heading: sg.lines[0], bullets: sg.lines.slice(1).map(cleanLine) } } : slideProps(sg.type, sg.lines);
      if (!r.patch) return setError(r.error);
      // A short statement comes in word by word on the brand background, as it always has.
      const patch = sg.type === "framed" ? { ...r.patch, style: "words", backdrop: "brand", mark: "highlight" } : r.patch;
      startNew(sg.type);
      setPropsByType((all) => ({ ...all, [sg.type]: { ...all[sg.type], ...patch } }));
      setType(sg.type);
      return closeAll();
    }
    if (sg.kind === "timeline") {
      startNew("timeline");
      setPropsByType((all) => {
        // New points: any colours picked for the old ones don't carry over.
        const next: Props = { ...all.timeline, title: sg.title, points: parsePoints(sg.lines.join("\n")), pointsText: undefined, itemColours: undefined };
        const needs = Math.ceil(timelineSeconds(next) + 1.5);
        return { ...all, timeline: { ...next, durationInSeconds: Math.max(next.durationInSeconds ?? 10, needs) } };
      });
      setType("timeline");
      return closeAll();
    }
    if (sg.kind === "table") {
      startNew("table");
      setPropsByType((all) => ({ ...all, table: { ...all.table, title: sg.title, dataText: tableText(sg.rows) } }));
      setType("table");
      return closeAll();
    }
    if (sg.kind === "pictures") {
      // The pictures picker opens over the deck picker (if that's open), so Back returns to it.
      setSlides(null);
      setDeckCharts(null);
      setDeckTables(null);
      return void openSlidePictures(n, suggestions.file);
    }
    if (sg.kind === "chart") {
      const c = suggestions.charts[sg.chart];
      startChart(0);
      setPropsByType((all) => ({ ...all, chart: { ...all.chart, ...chartFromDeck(all.chart as ChartProps, 0, c) } }));
      setType("chart");
      return closeAll();
    }
    const pick = (d: Deck): Deck => ({
      ...d,
      ...(sg.mode === "builds" ? { as: "reveals" as const } : sg.mode === "text" ? { textAs: "reveals" as const } : {}),
      picked: d.picked.includes(n) ? d.picked : [...d.picked, n],
      zoomed: sg.mode === "zoom" && !d.zoomed.includes(n) ? [...d.zoomed, n] : d.zoomed,
    });
    if (deck && type === "fullSlide") return setDeck(pick(deck));
    setSlides(null);
    setDeckCharts(null);
    setDeckTables(null);
    setType("fullSlide");
    importDeck(suggestions.file, "fullSlide", pick);
  };

  // Once every deck picker is closed, the next one opens with the suggestions hidden.
  const pickerOpen = !!(slides || deck || deckTables || deckCharts || slidePics);
  useEffect(() => {
    if (!pickerOpen) setShowSuggestions(false);
  }, [pickerOpen]);
  const suggest: Suggest | null = suggestions && { info: suggestions, open: showSuggestions, onToggle: toggleSuggestions, onApply: applySuggestion };

  // The busy note, and the pickers, drawn where the app puts them.
  const busy = (
    <>
      {deckBusy && (
        <div className="modal">
          <div className="modal-body"><p>{deckBusy}</p></div>
        </div>
      )}
    </>
  );
  const dialogs = (
    <>
      {slidePics && (
        <PicturePicker
          slides={slidePics.slides}
          empty={slidePics.empty}
          repeats={slidePics.repeats}
          pictures={slidePics.pictures}
          skipped={slidePics.skipped}
          onMake={makeCarousel}
          onShow={showOneAtATime}
          onSide={showSideBySide}
          sideRoom={maxPictures(propsByType.pictures) - (propsByType.pictures.pictures?.length ?? 0)}
          sideFirst={type === "pictures"}
          onPanel={slidePics.forPanel ? addToPanel : undefined}
          onBack={() => setSlidePics(null)}
          onClose={() => (setSlidePics(null), setDeck(null))}
        />
      )}
      {deck && !slidePics && (
        <DeckPicker
          deck={deck}
          forChart={type === "chart"}
          picturesOnly={type === "carousel" || type === "sidePanel" || type === "pictures"}
          suggest={suggest}
          onChange={setDeck}
          onChartPage={(url) => {
            startChart(chartTarget);
            setChart(chartTarget, { image: url, chartType: "picture", crop: null, focus: null });
            setDeck(null);
          }}
          onAdd={addPicked}
          onPictures={(n) => openSlidePictures(n, undefined, type === "sidePanel")}
          onPickedPictures={openPickedPictures}
          onRebuild={type === "rebuilt" ? rebuildSlide : undefined}
          onClose={() => setDeck(null)}
        />
      )}
      {slides && (
        <SlidePicker
          slides={slides}
          type={type}
          suggest={suggest}
          onPick={pickSlide}
          onPictures={type === "sidePanel" && slidesFile ? () => (setSlides(null), importDeck(slidesFile)) : undefined}
          onClose={() => setSlides(null)}
        />
      )}
      {recentDecks && <RecentDecks decks={recentDecks} onOpen={openRecentDeck} onClose={() => setRecentDecks(null)} />}
      {deckTables && (
        <TablePicker
          tables={deckTables}
          suggest={suggest}
          onPick={(t) => {
            if (!props.more?.length) startNew("table");
            else set({ itemTimes: withoutTimesOf(props.itemTimes, `table:${tableTarget}`) });
            if (tableTarget === 0) set({ title: t.title, dataText: tableText(t.rows) });
            else set({ more: (props.more ?? []).map((m: Props, i: number) => (i === tableTarget - 1 ? { ...m, heading: m.heading || t.title, dataText: tableText(t.rows) } : m)) });
            setDeckTables(null);
          }}
          onClose={() => setDeckTables(null)}
        />
      )}
      {deckCharts && <ChartPicker charts={deckCharts} suggest={suggest} onPick={pickChart} onClose={() => setDeckCharts(null)} />}
    </>
  );

  return { dropFiles, importPptx, importPptxCharts, chartPicture, importDeck, addSlideFiles, importPptxTables, openRecentDecks, openFromScript, setChart, busy, dialogs };
};
