import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  brandDefaultBackgroundStyle,
  brandFavoriteFonts,
  brandIncludesSystemFonts,
  BrandProvider,
  brandUsableBackgroundSets,
  BUNDLED_FONTS,
  DEFAULT_BRAND,
  normalizeBackgroundStyle,
  primaryFontFamily,
  setActiveBrand,
  type BrandProfile,
} from "../src/brand";
import { hasTimelineTimes, onlyMarks } from "../src/mgm/beats";
import { applyLook, asText, contentOf, durationInFrames, examplesOf, GRAPHIC_TYPES, GRAPHICS, type GraphicType, hasContent, isOverlay, PAGE_RULES, showsExample, showsTextSize, suggestedName, upgradeProps, withContent } from "../src/mgm/registry";
import type { Example } from "../src/mgm/examples.mjs";
import { ExampleMenu } from "./ExampleMenu";
import { type ChartProps, chartSpecs } from "../src/mgm/chart";
import { SlideZoomEditor } from "./SlideZoomEditor";
import { CropEditor } from "./CropEditor";
import { type SectionId, SectionsContext, Segmented, Slider, Tip } from "./controls";
import { placing, usePlacing } from "./PlaceEditor";
import { ExtrasForm } from "./Extras";
import { placeable, type Placed } from "../src/mgm/placed";
import type { Crop } from "../src/mgm/templates";
import { SaveTemplateDialog, type Template, TemplatesDialog } from "./Templates";
import { api, type Config, FeaturesContext, newId, type Props, storage } from "./api";
import { ContentForm } from "./ContentForm";
import { ExportView, ExportsList, type Item, QuickExport, useExportItems, useExportSettings, useResolve } from "./Exports";
import { TeamGraphics } from "./TeamGraphics";
import { PodcastWorkspace } from "./Podcast";
import { type OpenedCue, ScriptWindow } from "./ScriptWindow";
import type { When } from "./scriptGraphics";
import { plainName } from "./scriptFiles";
import { cueWords, eachGraphic, exportOf, followLook, type Mark, markOf, movedTo, ownNames, putBackCues, restarted, savedAs, type ScriptSet, settled, signature, type Version } from "./scriptSet";
import { useScriptSet } from "./useScriptSet";
import { momentsOf, previewBeats } from "./Beats";
import { BackgroundOptions } from "./BackgroundPicker";
import { lookOf, madeAs, madeAsOptions, type MadeKey, typeOfKey } from "./madeAs";
import { Header } from "./Header";
import { Preview } from "./Preview";
import { SettingsModal, type SettingsTab } from "./SettingsModal";
import { useDraft } from "./useDraft";
import { useUndo } from "./useUndo";
import { useWindowDrop } from "./useWindowDrop";
import { useDeckImports } from "./useDeckImports";
import { asLastGraphic, type LastGraphic, readyForNew } from "./identity";
import { EditInRebuilder } from "./EditInRebuilder";

// The colour the graphics follow (27 Nov 2026): the last one picked, remembered on this Mac; Dark Green before any
// (the Full-screen slide's own Green no longer shows).
const COLOUR_KEY = "mgm-colour";
const FONT_KEY = "mgm-font";
const ownBackground = (t: GraphicType) => t === "lowerThird";
const currentColour = (): string => storage.get(COLOUR_KEY) ?? (GRAPHICS.sidePanel.defaults.colour as string);
const currentFont = (): string | undefined => storage.get(FONT_KEY) || undefined;

const startingProps = (t: GraphicType, brand: BrandProfile = DEFAULT_BRAND) =>
  ({
    ...GRAPHICS[t].defaults,
    colour: currentColour(),
    ...(ownBackground(t) ? {} : { backgroundStyle: brandDefaultBackgroundStyle(brand) }),
    ...(currentFont() ? { fontOverride: currentFont() } : {}),
  }) as Props;

// What's saved as the work in progress. Graphics still at their defaults are left out.
type Draft = {
  type: GraphicType;
  names: Record<string, string>;
  propsByType: Partial<Record<GraphicType, Props>>;
  beforeExample: Partial<Record<GraphicType, Props>>;
  savedAt: string;
};

// Whether a graphic has something in it worth noticing: not empty, and not the untouched example.
const asStarted = (t: GraphicType, p: Props) => {
  const d: Props = GRAPHICS[t].defaults;
  return Object.keys({ ...d, ...p }).every((k) => JSON.stringify(p[k] ?? null) === JSON.stringify(d[k] ?? null));
};
const holdsWork = (t: GraphicType, p: Props) => hasContent(t, p) && !showsExample(t, p) && !asStarted(t, p);

/**
 * A colour picked (or opened with a graphic) becomes the one the graphics follow: every graphic with nothing in it
 * takes it, in the same change, so it's one step to undo and switching graphics changes nothing. A graphic with work
 * keeps its own colour, so nothing made or exported is quietly repainted.
 */
const followColour = (all: Record<GraphicType, Props>, colour: string): Record<GraphicType, Props> => {
  storage.set(COLOUR_KEY, colour);
  return Object.fromEntries(
    GRAPHIC_TYPES.map((t) => [t, holdsWork(t, all[t]) || all[t].colour === colour ? all[t] : { ...all[t], colour }]),
  ) as Record<GraphicType, Props>;
};

/**
 * A font picked in the Stage card follows the same rule as colour: every empty graphic takes it in the same change
 * (remembered on this Mac), while graphics with work in them keep their own font. Choosing Brand default clears it.
 */
const followFont = (all: Record<GraphicType, Props>, font: string | undefined): Record<GraphicType, Props> => {
  const clean = font?.trim() || undefined;
  storage.set(FONT_KEY, clean ?? null);
  return Object.fromEntries(
    GRAPHIC_TYPES.map((t) => [
      t,
      holdsWork(t, all[t]) || (all[t].fontOverride ?? undefined) === clean ? all[t] : { ...all[t], fontOverride: clean },
    ]),
  ) as Record<GraphicType, Props>;
};

const fontAllowedByBrand = (brand: BrandProfile, font: string | undefined): boolean => {
  if (!font) return true;
  if (brandIncludesSystemFonts(brand)) return true;
  const defaults = [primaryFontFamily(brand.fonts?.sans), primaryFontFamily(brand.fonts?.serif)].filter(Boolean);
  return defaults.includes(font) || brandFavoriteFonts(brand).includes(font);
};

/** Applies the active brand's default background style to empty graphics and normalises invalid custom sets. */
const followBrandBackground = (all: Record<GraphicType, Props>, brand: BrandProfile): Record<GraphicType, Props> => {
  const def = brandDefaultBackgroundStyle(brand);
  return Object.fromEntries(
    GRAPHIC_TYPES.map((t) => {
      const cur = all[t];
      if (ownBackground(t)) return [t, cur];
      if (!holdsWork(t, cur)) return [t, cur.backgroundStyle === def ? cur : { ...cur, backgroundStyle: def }];
      const norm = normalizeBackgroundStyle(cur.backgroundStyle, brand);
      return [t, norm === cur.backgroundStyle ? cur : { ...cur, backgroundStyle: norm }];
    }),
  ) as Record<GraphicType, Props>;
};

const brandBgSignature = (brand: BrandProfile): string =>
  `${brand.scope ?? "builtin"}:${brand.id}:${brandDefaultBackgroundStyle(brand)}:${brandUsableBackgroundSets(brand)
    .map((s) => s.id)
    .join(",")}`;

// The background a script's graphics start with (24 Dec 2026): the last one picked with this brand, else the brand's
// own. Not the graphic on screen's, which may be old work with another.
const BACKGROUND_KEY = "mgm-background";
const rememberBackground = (brand: BrandProfile, style: string) => storage.set(BACKGROUND_KEY, JSON.stringify([brandBgSignature(brand), style]));
const currentBackground = (brand: BrandProfile): string => {
  try {
    const [sig, style] = JSON.parse(storage.get(BACKGROUND_KEY) ?? "[]");
    if (sig === brandBgSignature(brand) && typeof style === "string") return normalizeBackgroundStyle(style, brand);
  } catch {}
  return brandDefaultBackgroundStyle(brand);
};

// The row of graphics, by what each one mostly shows.
const TYPE_GROUPS: [string, GraphicType[]][] = [
  ["Words", ["sidePanel", "popupBox", "lowerThird", "quote", "framed", "callout"]],
  ["Data", ["stats", "chart", "table", "timeline", "flowchart"]],
  ["Pictures", ["fullSlide", "carousel", "pictures", "rebuilt", "clip", "custom"]],
];


// Graphics that share a tab, switched at the top of its form. Each keeps its own work and
// exports under its own name; the tab opens the one used last.
const TAB_KINDS: Partial<Record<GraphicType, [GraphicType, string][]>> = {
  timeline: [
    ["timeline", "Points"],
    ["eras", "Eras"],
  ],
};
const tabOf = (t: GraphicType) => (Object.entries(TAB_KINDS).find(([, kinds]) => kinds!.some(([k]) => k === t))?.[0] as GraphicType | undefined) ?? t;

const NOTE_SECONDS = 8;

const TAB_KEY = "mgm-form-tab";
const TAB_IDS: SectionId[] = ["content", "timing", "extras"];


export const App: React.FC = () => {
  const [type, setType] = useState<GraphicType>("sidePanel");
  const [propsByType, setPropsByType] = useState<Record<GraphicType, Props>>(
    () => Object.fromEntries(GRAPHIC_TYPES.map((t) => [t, startingProps(t)])) as Record<GraphicType, Props>,
  );
  const [names, setNames] = useState<Record<string, string>>({});
  const [teamOpen, setTeamOpen] = useState(false);
  // The Podcast workspace (18 Dec 2026): open or not, and on which episode (null: the list of them).
  const [podcast, setPodcast] = useState<{ id: string | null } | null>(null);
  // The script and its graphics (22 Dec 2026).
  const [scriptOpen, setScriptOpen] = useState(false);
  // Its saved set, and the last cue opened from it (what it can be made as, while the page is open).
  const sets = useScriptSet();
  const [cue, setCue] = useState<(OpenedCue & { set: string }) | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab | undefined>(undefined);
  // The desktop app's About Motion Graphics Maker (2 Dec 2026) opens Settings at About.
  useEffect(() => {
    const about = () => {
      setSettingsTab("about");
      setSettingsOpen(true);
    };
    window.addEventListener("mgm:about", about);
    return () => window.removeEventListener("mgm:about", about);
  }, []);
  const [brands, setBrands] = useState<BrandProfile[]>([DEFAULT_BRAND]);
  const [activeBrand, setActiveBrandState] = useState<BrandProfile>(DEFAULT_BRAND);
  const activeBrandRef = useRef<BrandProfile>(DEFAULT_BRAND);
  const lastBrandBgSigRef = useRef<string>(brandBgSignature(DEFAULT_BRAND));
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [origins, setOrigins] = useState<Record<string, { by?: string; at?: string }>>({});
  const [config, setConfig] = useState<Config | null>(null);
  // What each graphic had before Show example, for putting back.
  const [beforeExample, setBeforeExample] = useState<Partial<Record<GraphicType, Props>>>({});
  const [editingSlide, setEditingSlide] = useState<number | null>(null);
  const [croppingSlide, setCroppingSlide] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [templates, setTemplates] = useState<"pick" | "save" | null>(null);
  // Saving a past export as a template, from the exports list.
  const [saveFrom, setSaveFrom] = useState<Item | null>(null);
  const [templateNote, setTemplateNote] = useState("");
  // The Export view (20 Dec 2026): output settings, Resolve and Premiere, and the queue and history.
  const [exportOpen, setExportOpen] = useState(false);
  // Large preview: the form makes way for it.
  const [large, setLarge] = useState(false);
  // The kind each shared tab was last on (Points or Eras, on the Timeline tab).
  const [lastKind, setLastKind] = useState<Partial<Record<GraphicType, GraphicType>>>({});
  // Esc does what clicking outside the topmost dialog does: closes it, if that closes it
  // (the map editor and busy notes don't close that way, so they stay).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const top = [...document.querySelectorAll<HTMLElement>(".modal")].pop();
      if (top) top.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const tab = tabOf(type);
    if (tab !== type || TAB_KINDS[tab]) setLastKind((k) => (k[tab] === type ? k : { ...k, [tab]: type }));
  }, [type]);
  // Which tab of the form shows, remembered on this Mac for every graphic.
  const [formTab, setFormTabState] = useState<SectionId>(() => {
    const saved = storage.get(TAB_KEY) as SectionId | null;
    return saved && TAB_IDS.includes(saved) ? saved : "content";
  });
  const setFormTab = (id: SectionId) => {
    // The extras' boxes and Move and size never show on the preview together.
    if (id === "extras" && placing.get()) placing.set(false);
    setFormTabState(id);
    storage.set(TAB_KEY, id);
  };
  const placingOn = usePlacing();
  // The Stage card's drawer (Size and place): shut to begin with, open while placing.
  const [stageMore, setStageMore] = useState(false);
  useEffect(() => {
    if (placingOn) setStageMore(true);
  }, [placingOn]);
  const resolveEnabled = config?.resolveEnabled !== false;
  const premiereEnabled = config?.premiereEnabled === true;
  const teamConfigured = !!config?.teamConfigured;
  const resolve = useResolve(resolveEnabled);
  const exports = useExportItems();

  const props = propsByType[type];
  const rules = PAGE_RULES[type];
  const set = (patch: Props) =>
    setPropsByType((all) => {
      const was = all[type];
      const m = markOf(was);
      // A script's graphic timed again is where it should be: its words haven't moved since.
      const placed = m && patch.resolveAt && JSON.stringify(patch.resolveAt) !== JSON.stringify(was.resolveAt) ? { fromScript: { ...m, at: null } } : {};
      return { ...all, [type]: { ...was, ...patch, ...placed } };
    });
  const name = names[type] ?? suggestedName(type, props);

  const refreshAppState = useCallback(async () => {
    const [cfg, br] = await Promise.all([
      api<Config>("/api/config"),
      api<{ brands: BrandProfile[]; active: BrandProfile }>("/api/brands"),
    ]);
    setConfig(cfg);
    setBrands(br.brands);
    setActiveBrand(br.active);
    activeBrandRef.current = br.active;
    setActiveBrandState(br.active);
    const nextSig = brandBgSignature(br.active);
    const bgChanged = nextSig !== lastBrandBgSigRef.current;
    lastBrandBgSigRef.current = nextSig;
    const clearFont = !fontAllowedByBrand(br.active, currentFont());
    if (bgChanged || clearFont) {
      setPropsByType((all) => {
        let next = all;
        if (bgChanged) next = followBrandBackground(next, br.active);
        if (clearFont) next = followFont(next, undefined);
        return next;
      });
    }
  }, []);

  useEffect(() => {
    void refreshAppState().catch(() => {});
  }, [refreshAppState]);

  useEffect(() => {
    if (!brandIncludesSystemFonts(activeBrand)) return;
    if (systemFonts.length) return;
    api<{ fonts: string[] }>("/api/system-fonts")
      .then((r) => setSystemFonts(r.fonts ?? []))
      .catch(() => {});
  }, [activeBrand, systemFonts.length]);

  const switchBrand = async (value: string) => {
    const [scope, id] = value.split(":");
    const found = brands.find((b) => (b.scope ?? "builtin") === scope && b.id === id);
    if (!found) return;
    setActiveBrand(found);
    activeBrandRef.current = found;
    setActiveBrandState(found);
    lastBrandBgSigRef.current = brandBgSignature(found);
    setPropsByType((all) => followFont(followBrandBackground(all, found), undefined));
    await api("/api/settings", { activeBrandId: found.id, activeBrandScope: found.scope ?? "builtin" }).catch(() => {});
    await refreshAppState().catch(() => {});
    setTemplateNote(`Switched brand to “${found.name}”.`);
  };

  // What Clear all took away besides the graphics themselves, by the graphics it cleared, for Undo to bring back too.
  const alsoCleared = useRef(new WeakMap<object, { beforeExample: typeof beforeExample; origins: typeof origins }>());
  const history = useUndo({ propsByType, names }, type, (s, t) => {
    const also = alsoCleared.current.get(s.propsByType);
    if (also) {
      setBeforeExample(also.beforeExample);
      setOrigins(also.origins);
      setTemplateNote("");
    }
    setPropsByType(s.propsByType);
    setNames(s.names);
    setType(t);
  });

  // The work in progress comes back when the page opens, and is saved as it changes.
  const draftError = useDraft<Draft>(
    () => ({
      type,
      names,
      propsByType: Object.fromEntries(GRAPHIC_TYPES.filter((t) => JSON.stringify(propsByType[t]) !== JSON.stringify(GRAPHICS[t].defaults)).map((t) => [t, propsByType[t]])),
      beforeExample,
      savedAt: new Date().toISOString(),
    }),
    [type, names, propsByType, beforeExample],
    (saved) => {
      if (!saved) return;
      // Kinetic text is now part of Text. Its work moves there, unless there's Text work
      // already: then it waits, with a button to open it, so neither is lost.
      const oldKinetic = saved.propsByType.kinetic;
      if (oldKinetic && hasContent("kinetic", oldKinetic) && !hasContent("framed", saved.propsByType.framed ?? GRAPHICS.framed.defaults)) {
        saved.propsByType.framed = asText("kinetic", oldKinetic).props as typeof oldKinetic;
        delete saved.propsByType.kinetic;
      }
      if (saved.type === "kinetic") saved.type = "framed";
      const kept = GRAPHIC_TYPES.filter((t) => saved.propsByType[t]);
      if (!kept.length) return;
      history.forget();
      setPropsByType((all) => {
        const back = { ...all, ...Object.fromEntries(kept.map((t) => [t, { ...GRAPHICS[t].defaults, ...upgradeProps(t, saved.propsByType[t]!) }])) };
        return followBrandBackground(followFont(followColour(back, currentColour()), currentFont()), activeBrandRef.current);
      });
      setNames(saved.names ?? {});
      setBeforeExample(saved.beforeExample ?? {});
      if (GRAPHIC_TYPES.includes(saved.type)) setType(saved.type);
      if (kept.some((t) => holdsWork(t, saved.propsByType[t]!))) setTemplateNote("Picked up where you left off.");
    },
  );

  // A note in the heading goes by itself after a moment.
  useEffect(() => {
    if (!templateNote) return;
    const id = setTimeout(() => setTemplateNote(""), NOTE_SECONDS * 1000);
    return () => clearTimeout(id);
  }, [templateNote]);

  // The Exports button says what's happening, as the Export view is usually closed.
  const running = exports.items.filter((i) => ["queued", "rendering", "copying", "adding"].includes(i.status));
  const rendering = running.find((i) => i.status === "rendering");
  const anyFailed = exports.items.some((i) => i.status === "failed");
  const exportsLabel = running.length
    ? `Exporting${rendering ? ` ${Math.round((rendering.progress ?? 0) * 100)}%` : "…"}${running.length > 1 ? ` (+${running.length - 1})` : ""}`
    : `Exports${exports.total ? ` ${exports.total}` : ""}`;

  // Back to how this graphic starts, keeping its frame rate. Undo brings it back.
  const clearGraphic = () => {
    // It keeps the colour the graphics follow (the Logo goes back to its own).
    setPropsByType((all) => ({ ...all, [type]: { ...startingProps(type, activeBrand), fps: all[type].fps } }));
    setNames((n) => Object.fromEntries(Object.entries(n).filter(([k]) => k !== type)));
    setBeforeExample((b) => ({ ...b, [type]: undefined }));
    setOrigins((o) => ({ ...o, [type]: {} }));
    setTemplateNote("");
  };
  // Clear all (25 Dec 2026): every graphic at once, before starting on another video. A script's graphics stay in its
  // list. `some`: only these ones (a script's, as its list is cleared).
  const [clearings, setClearings] = useState(0);
  const inUse = GRAPHIC_TYPES.some((t) => holdsWork(t, propsByType[t]) || !!beforeExample[t]);
  const clearAll = (some: GraphicType[] = GRAPHIC_TYPES) => {
    const { propsByType: was, names: called } = now.current;
    const without = <V,>(all: Record<string, V>) => Object.fromEntries(Object.entries(all).filter(([k]) => !some.includes(k as GraphicType)));
    const cleared = { ...was, ...Object.fromEntries(some.map((t) => [t, { ...startingProps(t, activeBrand), fps: was[t].fps }])) };
    alsoCleared.current.set(was, { beforeExample, origins });
    alsoCleared.current.set(cleared, { beforeExample: without(beforeExample), origins: without(origins) });
    setPropsByType(cleared);
    setNames(without(called));
    setBeforeExample(without(beforeExample));
    setOrigins(without(origins));
    setError("");
    // The still behind the preview is from the last video too.
    if (some === GRAPHIC_TYPES) setClearings((n) => n + 1);
  };
  // A new slide, chart or table loaded over another starts with default timings, not the last one's. Over one that's been
  // exported it's a new graphic too (22 Dec 2026): its exports don't
  // replace the last one's or go to its place, and it's named afresh. Replace it instead (by Export) goes back.
  // Called before the new content goes in; what's loaded after a wait is checked against the graphic as it is then.
  const now = useRef({ propsByType, names });
  now.current = { propsByType, names };
  const startNew = (t: GraphicType) => {
    const was = now.current.propsByType[t];
    const wasName = now.current.names[t] ?? suggestedName(t, was);
    setPropsByType((all) => ({ ...all, [t]: readyForNew(t, all[t], wasName) }));
    if (!was.graphicId) return;
    setNames((n) => Object.fromEntries(Object.entries(n).filter(([k]) => k !== t)));
    setOrigins((o) => ({ ...o, [t]: {} }));
    setTemplateNote(`A new graphic: “${wasName}” stays as it was exported.`);
  };
  const replaceLast = () => {
    const last = props.lastGraphic as LastGraphic | undefined;
    if (!last) return;
    setPropsByType((all) => ({ ...all, [type]: asLastGraphic(all[type]) }));
    setNames((n) => ({ ...n, [type]: last.name }));
  };

  const decks = useDeckImports({ type, props, set, propsByType, setType, setPropsByType, setError, setTemplateNote, startNew });
  // Which cue of a script the graphic on screen is.
  const mark = markOf(props);
  // A cue's graphic is in one place in the editor: made or opened somewhere else, the old copy is only a graphic.
  const markedOnly = (all: Record<GraphicType, Props>, t: GraphicType, m: Mark): Record<GraphicType, Props> =>
    Object.fromEntries(
      GRAPHIC_TYPES.map((k) => {
        if (k === t) return [k, { ...all[k], fromScript: m }];
        const was = markOf(all[k]);
        return [k, was?.set === m.set && was.cue === m.cue ? { ...all[k], fromScript: undefined } : all[k]];
      }),
    ) as Record<GraphicType, Props>;
  const nameIt = (t: GraphicType, n: string | undefined) => setNames((all) => (n === undefined ? Object.fromEntries(Object.entries(all).filter(([k]) => k !== t)) : { ...all, [t]: n }));

  // A cue's graphic, as it was left if it's been made that way before, or from the script.
  const openCue = (key: string, from: OpenedCue, afresh = false) => {
    const set = sets.set;
    if (!set?.id) return;
    keepMoments();
    setCue({ ...from, set: set.id });
    const was = savedAs(set, from.cue, key);
    if (was && !afresh) {
      const t = was.type;
      const m: Mark = { ...(markOf(was.props) ?? {}), set: set.id, cue: from.cue, key };
      setPropsByType((all) => markedOnly({ ...all, [t]: { ...GRAPHICS[t].defaults, ...upgradeProps(t, was.props) } }, t, m));
      nameIt(t, was.name);
      setOrigins((o) => ({ ...o, [t]: {} }));
      setBeforeExample((b) => ({ ...b, [t]: undefined }));
      return setType(t);
    }
    const o = from.options.find((x) => x.key === key);
    if (!o) return;
    const m: Mark = { set: set.id, cue: from.cue, key, ...(from.when ? { at: from.when.at, exact: from.when.exact } : {}) };
    void decks.openFromScript(o, from.deck, from.when, { ...from.look, fontOverride: currentFont() }, (all, t) => {
      // Made again, it's still the same graphic: its next export is a new version of it.
      const next = { ...all, [t]: { ...all[t], lastGraphic: undefined, graphicId: (was?.type === t ? was.props.graphicId : undefined) ?? set.ids?.[from.cue]?.[t] } };
      return markedOnly(next, t, m);
    }, (t) => {
      nameIt(t, o.kind === "ask" ? o.name : o.kind === "clip" ? plainName(o.file.name) : o.kind === "files" ? (o.pics.length === 1 ? plainName(o.pics[0].name) : `Pictures ${o.pics.map((q) => plainName(q.name)).join(" ")}`).slice(0, 60) : o.kind === "beside" || o.kind === "fileBeside" ? `Quote ${o.words.replace(/[^\p{L}\p{N} ]/gu, "").trim().split(/\s+/).slice(0, 5).join(" ")}` : "slides" in o && o.slides ? `Slides ${o.slides.join(" ")}` : "slide" in o && t !== "chart" ? `Slide ${o.slide}` : undefined);
      setBeforeExample((b) => ({ ...b, [t]: undefined }));
    });
  };

  // Everything in the editor that came from a script goes back to its set as it changes.
  useEffect(() => {
    for (const t of GRAPHIC_TYPES) {
      const m = markOf(propsByType[t]);
      if (m) sets.putBack(m, { type: t, props: propsByType[t], name: names[t] });
    }
  }, [propsByType, names, sets.set?.id]);
  // With its moments (for markers on its clip), which only the graphic on screen can say.
  const keepMoments = () => {
    if (!mark || sets.set?.id !== mark.set) return;
    const moments = momentsOf(previewBeats.main);
    sets.change((x) => {
      const g = x.graphics[mark.cue];
      return !g || g.key !== mark.key || JSON.stringify(g.moments) === JSON.stringify(moments) ? x : { ...x, graphics: { ...x.graphics, [mark.cue]: { ...g, moments } } };
    });
  };
  const keepNow = useRef(keepMoments);
  keepNow.current = keepMoments;
  useEffect(() => {
    if (!mark) return;
    const id = setTimeout(() => keepNow.current(), 900);
    return () => clearTimeout(id);
  }, [props]);
  const showScript = () => (keepMoments(), setScriptOpen(true));

  // A change to the set's graphics, made to the ones in the editor as well.
  const changeSet = (fn: <V extends Version>(g: V, cue: string) => V, others = false) => {
    const id = sets.set?.id;
    sets.change((x) => eachGraphic(x, fn, others));
    setPropsByType((all) => {
      let next = all;
      for (const t of GRAPHIC_TYPES) {
        const m = markOf(all[t]);
        if (!m || m.set !== id) continue;
        const g = fn({ key: m.key, type: t, props: all[t] } as Version, m.cue);
        if (g.props !== all[t]) next = { ...next, [t]: g.props };
      }
      return next;
    });
  };
  // The script's background: its graphics follow, but not one that's been given its own.
  const cueLook = (was: Props, look: Props) => {
    sets.change((x) => ({ ...x, look }));
    changeSet((g) => followLook(g, was, look), true);
    if (look.colour !== was.colour) setPropsByType((all) => followColour(all, look.colour));
    if (look.backgroundStyle !== was.backgroundStyle) rememberBackground(activeBrand, look.backgroundStyle);
  };
  const settleCues = (whens: Record<string, When & { checked?: boolean }>) => changeSet((g, c) => (whens[c] ? settled(g, whens[c]) : g));
  // Timed from their markers in Resolve: where the editor put them, so right where their words are.
  const timeCues = (timed: Record<string, Props>) =>
    changeSet((g, c) => (timed[c] ? { ...g, moments: undefined, props: { ...timed[c], fromScript: { ...g.props.fromScript, at: null } } } : g));
  const moveCues = (moves: Record<string, When>) => changeSet((g, c) => (moves[c] ? movedTo(g, moves[c]) : g));

  // A video's cues from the start. Ones still in the editor are only graphics from here on.
  const loosen = (cues: string[]) => setPropsByType((all) => {
    const id = sets.set?.id;
    const its = (p: Props) => { const m = markOf(p); return !!m && m.set === id && cues.includes(m.cue); };
    return Object.fromEntries(GRAPHIC_TYPES.map((t) => [t, its(all[t]) ? { ...all[t], fromScript: undefined } : all[t]])) as Record<GraphicType, Props>;
  });
  const restartCues = (cues: string[]) => (loosen(cues), sets.change((x) => restarted(x, cues)));
  const undoRestart = (was: ScriptSet, cues: string[]) => (loosen(cues), sets.change((x) => putBackCues(x, was, cues)));

  // Its export went into the queue: what it was then, to tell when it's changed since.
  const noteSent = (t: GraphicType, sent: Props, n: string, id: string) => {
    const m = markOf(sent);
    if (!m || sets.set?.id !== m.set) return;
    sets.change((x) => {
      const g = x.graphics[m.cue];
      return g?.key === m.key ? { ...x, graphics: { ...x.graphics, [m.cue]: { ...g, name: n, sent: { id, sig: signature(t, sent, n) } } } } : x;
    });
    nameIt(t, n);
  };
  // Seen to finish, it's exported even once it's gone from the list.
  useEffect(() => {
    if (!sets.set) return;
    const done = new Set(exports.items.filter((i) => i.status === "done").map((i) => i.id));
    const finished = (g: Version) => {
      const e = g.sent && !g.sent.done ? exportOf(g, exports.items) : undefined;
      return !!e && done.has(e.id);
    };
    if (Object.values(sets.set.graphics).some(finished)) sets.change((x) => eachGraphic(x, (g) => (finished(g) ? { ...g, sent: { ...g.sent!, done: true } } : g)));
  }, [exports.items, sets.set]);

  /** The graphics of these cues to the export queue, one after another. One that can't go doesn't stop the rest. → what to say about them. */
  const exportAll = async (cues: string[], say: (text: string) => void): Promise<string> => {
    const set = sets.set;
    if (!set) return "";
    const nameOf = (g: Version) => g.name ?? suggestedName(g.type, g.props);
    const list = cues.flatMap((c) => (set.graphics[c] ? [{ cue: c, g: set.graphics[c] }] : []));
    const rest = Object.entries(set.graphics).filter(([c]) => !cues.includes(c)).map(([, g]) => ({ type: g.type, name: nameOf(g) }));
    const own = ownNames(list.map(({ g }) => ({ type: g.type, name: nameOf(g) })), rest);
    const failed: string[] = [];
    let unplaced = 0;
    // Resolve as it is now: its timeline may have been changed since the page last looked.
    const status = exportSettings.addToResolve ? await resolve.check() : null;
    for (const [i, { cue: c, g }] of list.entries()) {
      say(`Sending ${i + 1} of ${list.length} to the export queue…`);
      if (!hasContent(g.type, g.props)) {
        failed.push(`${own[i]}: there's nothing in it.`);
        continue;
      }
      try {
        const r = await exportSettings.exportOther({ type: g.type, props: g.props, name: own[i], moments: g.moments }, status);
        if (r.unplaced) unplaced++;
        const gone = (v: Props): Props => ({ ...v, graphicId: r.sent.graphicId, lastGraphic: undefined });
        // It keeps the name it went out with, so the next export is a new version of that file.
        const kept = own[i];
        sets.change((x) => {
          const now = x.graphics[c];
          return now?.key === g.key ? { ...x, graphics: { ...x.graphics, [c]: { ...now, name: kept, props: gone(now.props), sent: { id: r.id, sig: signature(g.type, r.sent, kept) } } } } : x;
        });
        setPropsByType((all) => {
          const t = GRAPHIC_TYPES.find((k) => markOf(all[k])?.set === set.id && markOf(all[k])?.cue === c);
          return t ? { ...all, [t]: gone(all[t]) } : all;
        });
        if (markOf(now.current.propsByType[g.type])?.cue === c) nameIt(g.type, kept);
      } catch (e) {
        failed.push(`${own[i]}: ${(e as Error).message}`);
      }
    }
    void exports.refresh();
    return [
      unplaced ? `${unplaced} ${unplaced === 1 ? "has" : "have"} no place on the open timeline, so ${unplaced === 1 ? "it goes" : "they go"} in the media pool only.` : "",
      failed.length ? `${failed.length} couldn't go. ${failed.join(" ")}` : "",
    ].filter(Boolean).join(" ");
  };

  // What the graphic on screen was made as, if the cue it's from is the last one opened.
  const cueKey = cue && mark && cue.set === mark.set && cue.cue === mark.cue ? mark.key : null;
  const makeCueAs = (key: string) => cue && key !== cueKey && openCue(key, { ...cue, look: lookOf(props) });
  // Any other graphic, made as another kind with what's in it now. Going back to one it was made from keeps that one's settings.
  const makeAs = (key: MadeKey) => {
    const to = typeOfKey(key);
    if (to === type) return set({ arrange: key === "grid" ? "grid" : "row" });
    const from = props;
    const back = !!from.madeFrom && propsByType[to].madeFrom === from.madeFrom;
    const label = GRAPHICS[to].label;
    if (!back && holdsWork(to, propsByType[to]) && !window.confirm(`${label} already has a graphic in it. Replace it with this one? Undo brings it back.`)) return;
    const id = from.madeFrom ?? newId();
    if (!back) startNew(to);
    setPropsByType((all) => {
      const next = { ...all, [type]: { ...all[type], madeFrom: id }, [to]: { ...madeAs(key, type, from, all[to], !back), madeFrom: id } };
      // A script's graphic is still its cue's.
      return mark ? markedOnly(next, to, { ...mark, key: `made:${key}` }) : next;
    });
    setNames((n) => (n[type] === undefined ? Object.fromEntries(Object.entries(n).filter(([k]) => k !== to)) : { ...n, [to]: n[type] }));
    setType(to);
  };
  const { dropFiles, importPptx, importPptxCharts, chartPicture, importDeck, addSlideFiles, importPptxTables, openRecentDecks, setChart } = decks;
  const dragging = useWindowDrop(dropFiles);

  const loadEntry = (e: Item) => {
    if ((e.type as string) === "podcast") return setPodcast({ id: typeof e.props?.projectId === "string" ? e.props.projectId : null });
    // A graphic of a type this version no longer has (the Logo, before 4.0).
    if (!(asText(e.type, {}).type in GRAPHICS)) return setError(`This version can't open a ${e.type} graphic.`);
    const { type: t, props: raw } = asText(e.type, upgradeProps(e.type, e.props));
    // One from the open script goes on being its cue's if it's what the script has; an older version is only a graphic.
    const m = markOf(raw);
    const its = m && sets.set?.id === m.set ? sets.set.graphics[m.cue] : undefined;
    const current = !!its && its.key === m!.key && its.props.graphicId === raw.graphicId && signature(t, its.props) === signature(t, raw);
    const p: Props = { ...raw, fromScript: current ? m : undefined };
    if (current) setPropsByType((all) => markedOnly(all, t, m!));
    setType(t);
    // It keeps its own colour, and the graphics with nothing in them follow it.
    setPropsByType((all) => {
      let next = { ...all, [t]: { ...GRAPHICS[t].defaults, ...p } };
      if (p.colour) next = followColour(next, p.colour);
      if (p.fontOverride && fontAllowedByBrand(activeBrand, p.fontOverride)) next = followFont(next, p.fontOverride);
      return next;
    });
    setNames((n) => ({ ...n, [t]: e.name }));
    setBeforeExample((b) => ({ ...b, [t]: undefined }));
    setOrigins((o) => ({ ...o, [t]: { by: (e as Item & { by?: string }).by, at: e.createdAt } }));
  };

  // Edit in Motion Graphics Maker, from Resolve's Scripts menu (lib/resolve-edit.lua): it leaves a request and brings
  // this window to the front, so the page asks when it opens, when its window comes to the front, and every few seconds
  // while it's showing. The graphic opens as Open in the exports list opens it (Undo brings back what was there).
  const openEntry = useRef(loadEntry);
  openEntry.current = loadEntry;
  useEffect(() => {
    if (!resolveEnabled) return;
    let asking = false;
    const ask = async () => {
      if (asking || document.hidden) return;
      asking = true;
      try {
        const r = await api<{ entry?: Item & { by?: string }; from?: "list" | "kept" | "shared"; error?: string }>("/api/resolve/edit-request");
        if (r.entry) {
          openEntry.current(r.entry);
          setError("");
          setTemplateNote(
            `Opened from Resolve: ${r.entry.name}${
              r.from === "kept"
                ? " (it's no longer in the exports list)"
                : r.from === "shared"
                  ? ` (${r.entry.by ? `${r.entry.by}'s graphic` : "made on another Mac"}, from the Team Folder: exporting it makes a new version of it)`
                  : ""
            }`,
          );
        } else if (r.error) setError(r.error);
      } catch {
        // The app is restarting: it asks again in a moment.
      } finally {
        asking = false;
      }
    };
    void ask();
    window.addEventListener("focus", ask);
    const every = setInterval(ask, 3000);
    return () => {
      window.removeEventListener("focus", ask);
      clearInterval(every);
    };
  }, [resolveEnabled]);

  // A "Look + text" template replaces the graphic; a "Look" one keeps its words and pictures.
  const useTemplate = (t: Template) => {
    const { type: to, props } = asText(t.type, upgradeProps(t.type, t.props));
    setPropsByType((all) => {
      let next = { ...all, [to]: t.includesText ? { ...GRAPHICS[to].defaults, ...props } : applyLook(to, all[to], props) };
      if (next[to].colour) next = followColour(next, next[to].colour);
      if (next[to].fontOverride && fontAllowedByBrand(activeBrand, next[to].fontOverride)) next = followFont(next, next[to].fontOverride);
      return next;
    });
    if (t.includesText) setNames((n) => Object.fromEntries(Object.entries(n).filter(([k]) => k !== to)));
    setTemplates(null);
    setTemplateNote(`Using “${t.name}”.`);
  };

  // Edit in Slide Rebuilder: the copy replaces what's in the Slide Rebuilder (Undo brings it back).
  const copyToRebuilder = (copy: Props) => {
    if (holdsWork("rebuilt", propsByType.rebuilt) && !window.confirm("The Slide Rebuilder already has a slide in it. Replace it with this copy? Undo brings it back.")) return;
    const from = GRAPHICS[type].label.toLowerCase();
    setPropsByType((all) => {
      const next = { ...all, rebuilt: { ...GRAPHICS.rebuilt.defaults, ...copy } };
      return mark ? markedOnly({ ...next, rebuilt: { ...next.rebuilt, resolveAt: props.resolveAt } }, "rebuilt", { ...mark, key: "made:rebuilt" }) : next;
    });
    // It's named as the graphic it came from.
    setNames((n) => ({ ...n, rebuilt: name }));
    setType("rebuilt");
    setTemplateNote(`A Slide Rebuilder copy of the ${from}. The ${from} is as it was.`);
  };

  // Show example fills the form; Clear example (or Back to what you had) puts back what was there.
  const exampleShowing = showsExample(type, props);
  const before = beforeExample[type];
  // Show me (16 Nov 2026): an example carries the settings it shows off, so everything that was there is kept to put
  // back, not only the words. The colour, background and text size stay yours unless the example sets them.
  const examples = examplesOf(type);
  const showExample = (ex: Example) => {
    if (!exampleShowing) setBeforeExample((b) => ({ ...b, [type]: props }));
    setPropsByType((all) => {
      const { colour, backgroundStyle, textScale, fps, assetBase } = all[type];
      // What the example keeps (a photo set): from what's there, or, going from one example to another, from what
      // was there before the first.
      const from = (k: string) => (all[type][k] !== undefined ? all[type][k] : exampleShowing ? before?.[k] : undefined);
      const kept = Object.fromEntries((ex.keep ?? []).filter((k) => from(k) !== undefined).map((k) => [k, from(k)]));
      return { ...all, [type]: { ...GRAPHICS[type].defaults, colour, backgroundStyle, textScale, fps, assetBase, ...ex.props, ...kept } };
    });
  };
  const putBack = () => {
    setBeforeExample((b) => ({ ...b, [type]: undefined }));
    // A draft from before 16 Nov kept only the words (no settings, so no fps): those go back into the settings now.
    setPropsByType((all) => ({
      ...all,
      [type]: before && "fps" in before ? before : { ...GRAPHICS[type].defaults, ...withContent(type, all[type], before ?? contentOf(type, GRAPHICS[type].defaults)) },
    }));
  };
  const canPutBack = examples.length > 0 && !exampleShowing && !!before && JSON.stringify(contentOf(type, before)) !== JSON.stringify(contentOf(type, GRAPHICS[type].defaults));
  const blocked = exampleShowing
    ? "This is the example: change it or clear it to export."
    : hasContent(type, props)
      ? ""
      : rules.empty;

  const setName = (n: string) => setNames((all) => ({ ...all, [type]: n }));
  const exportSettings = useExportSettings({
    type,
    props,
    name,
    onFps: (fps) => set({ fps }),
    onNewId: (sent) => {
      // A new id is a new graphic: whatever it was opened from no longer says whose it is.
      set({ graphicId: sent.graphicId, resolveAt: sent.resolveAt, premiereAt: sent.premiereAt, lastGraphic: undefined });
      setOrigins((o) => ({ ...o, [type]: {} }));
    },
    items: exports.items,
    opened: !!origins[type]?.at,
    recentFolders: config?.recentFolders,
    defaultFolder: config?.defaultExportFolder,
    defaultFormat: config?.defaultFormat,
    defaultSize: config?.defaultSize,
    blocked,
    resolve,
    onQueued: () => void exports.refresh(),
    onSent: noteSent,
  });

  const frames = durationInFrames(props as { durationInSeconds: number; fps: number });
  // The pictures the crop editor works on: the slides, or the carousel's, Pictures' or side panel's images.
  const croppable: string[] | undefined = rules.pictures ? props[rules.pictures.list] : undefined;
  const cropsKey = rules.pictures?.crops ?? "crops";
  const seconds = frames / props.fps;
  const brandSwatches = activeBrand.colours?.length ? activeBrand.colours : DEFAULT_BRAND.colours;
  const colour = brandSwatches.find((c) => c.id === props.colour) ?? brandSwatches[0];
  const hasWatermark = Boolean(activeBrand.backgrounds?.watermark?.file);
  const bgValue = normalizeBackgroundStyle(props.backgroundStyle, activeBrand);

  // Place it: a graphic over footage can be moved and sized on the preview.
  const canPlace = placeable(type, props);
  const placed = canPlace ? (props.placed as Placed | null | undefined) ?? null : null;

  // Made as: another kind of graphic with the same content. One opened from a script goes by what its cue could be.
  const others = exampleShowing || !hasContent(type, props) || cueKey !== null ? null : madeAsOptions(type, props);
  const cueRaw = mark && mark.set === sets.set?.id ? cueWords(sets.set, mark.cue) : "";
  const made =
    cueKey !== null || others || mark ? (
      <div className="made-as">
        {mark && cueRaw && <p className="hint" title={cueRaw}>From the list: {cueRaw}</p>}
        <div className="made-as-row">
          {cue && cueKey !== null ? (
            <>
              <label htmlFor="made-as">Made as</label>
              <select id="made-as" value={cueKey} onChange={(e) => makeCueAs(e.target.value)} title="Makes it again another way, at the same place. Changes you've made to this one are kept for if you change back.">
                {cue.options.filter((o) => o.kind !== "none").map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                {!cue.options.some((o) => o.key === cueKey) && <option value={cueKey}>{GRAPHICS[type].label} (as you made it)</option>}
              </select>
            </>
          ) : others ? (
            <>
              <label htmlFor="made-as">Made as</label>
              <select id="made-as" value={others.now} onChange={(e) => makeAs(e.target.value as MadeKey)} title="Makes it another kind of graphic, with the same words or pictures, background and place on the timeline.">
                {others.options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
            </>
          ) : null}
          {mark && mark.set === sets.set?.id && <button title="Back to the script's list. Your changes are kept." onClick={showScript}>Back to list</button>}
        </div>
      </div>
    ) : null;

  // What every graphic has round its own fields: the Stage card's colour, background, duration, text size and Move
  // and size, and the Timing tab's way back from timeline times.
  const sections = {
    tab: formTab,
    setTab: setFormTab,
    extras: <ExtrasForm type={type} props={props} set={set} />,
    extrasNote: (props.extras?.length ?? 0) > 0 ? String(props.extras.length) : undefined,
    timingNote: `${Number(seconds.toFixed(1))}s`,
    stageHead: [colour?.name, isOverlay(type, props) ? "ProRes 4444 + alpha" : "ProRes 422 HQ"].filter(Boolean).join(" · "),
    brandPicker: brands.length > 1 ? (
      <label className="stage-brand-row" title="Switch active Brand Profile">
        <span className="slider-name">Brand</span>
        <select
          aria-label="Active brand profile"
          value={`${activeBrand.scope ?? "builtin"}:${activeBrand.id}`}
          onChange={(e) => void switchBrand(e.target.value)}
        >
          {brands.map((b) => (
            <option key={`${b.scope ?? "builtin"}:${b.id}`} value={`${b.scope ?? "builtin"}:${b.id}`}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
    ) : null,
    // The Stage card's fixed rows are on every graphic, greyed where they don't apply, so they never move.
    swatches: (
      <div
        className="swatches stage-swatches"
        style={{ gridTemplateColumns: `repeat(${Math.min(12, Math.max(1, brandSwatches.length))}, minmax(0, 1fr))` }}
        role="radiogroup"
        aria-label="Colour"
      >
        {brandSwatches.map((c) => (
          <button key={c.id} title={c.name} role="radio" aria-checked={colour?.id === c.id} className={colour?.id === c.id ? "on" : ""} style={{ background: c.hex }} onClick={() => setPropsByType((all) => {
              const next = { ...all, [type]: { ...all[type], colour: c.id } };
              return followColour(next, c.id);
            })} />
        ))}
      </div>
    ),
    stageRow: (
      <>
        {rules.background(props) ? (
          <select className="stage-bg" title="Background" value={bgValue} onChange={(e) => (rememberBackground(activeBrand, e.target.value), set({ backgroundStyle: e.target.value }))}>
            <BackgroundOptions brand={activeBrand} />
          </select>
        ) : (
          <select className="stage-bg" disabled title="This graphic goes over footage, or has no background to choose" value="none">
            <option value="none">No background</option>
          </select>
        )}
        {rules.background(props) && hasWatermark && (
          <label className="check stage-wm" title="Show or hide your Brand Profile's corner watermark on this graphic">
            <input type="checkbox" checked={props.showWatermark !== false} onChange={(e) => set({ showWatermark: e.target.checked })} />
            <span>Watermark</span>
          </label>
        )}
        <label className="stage-duration" title={type === "fullSlide" || type === "carousel" ? "Set by the slides' (or images') times, under Content" : "How long the graphic is"}>
          {type === "fullSlide" || type === "carousel" ? (
            <input value={seconds.toFixed(1)} disabled />
          ) : (
            <input type="number" min={1} max={120} step={0.5} value={props.durationInSeconds} onChange={(e) => set({ durationInSeconds: Math.max(1, Number(e.target.value) || 1) })} />
          )}
          <span>s</span>
        </label>
      </>
    ),
    textSize: showsTextSize(type, props) ? (
      <Slider label="Text size" value={props.textScale} min={0.6} max={1.4} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ textScale: v })} />
    ) : (
      <Slider label="Text size" value={1} min={0.6} max={1.4} step={0.05} fmt={() => ""} onChange={() => {}} disabled title="This graphic has no words of its own to size" />
    ),
    fontPicker: (() => {
      if (!showsTextSize(type, props)) return null;
      const includeSys = brandIncludesSystemFonts(activeBrand);
      const defaults = [...new Set([primaryFontFamily(activeBrand.fonts?.sans), primaryFontFamily(activeBrand.fonts?.serif)].filter(Boolean))];
      const favorites = brandFavoriteFonts(activeBrand).filter((f) => !defaults.includes(f));
      const topSet = new Set([...defaults, ...favorites]);
      const bundledExtra = includeSys ? BUNDLED_FONTS.map((f) => f.family).filter((f) => !topSet.has(f)) : [];
      const macFonts = includeSys
        ? [...bundledExtra, ...systemFonts.filter((f) => !topSet.has(f) && !bundledExtra.includes(f))]
        : [];
      const current = String(props.fontOverride ?? "");
      const known = new Set([...defaults, ...favorites, ...macFonts]);
      return (
        <label className="stage-font-row" title="Choose a font for this graphic (follows across empty graphics like colour)">
          <span className="slider-name">Font</span>
          <select
            value={current}
            onChange={(e) => {
              const nextFont = e.target.value || undefined;
              setPropsByType((all) => {
                const next = { ...all, [type]: { ...all[type], fontOverride: nextFont } };
                return followFont(next, nextFont);
              });
            }}
          >
            <option value="">Brand default</option>
            {current && !known.has(current) && <option value={current}>{current}</option>}
            {defaults.length > 0 && (
              <optgroup label="Brand defaults">
                {defaults.map((f) => (
                  <option key={`d:${f}`} value={f}>{f}</option>
                ))}
              </optgroup>
            )}
            {favorites.length > 0 && (
              <optgroup label="Favourites">
                {favorites.map((f) => (
                  <option key={`f:${f}`} value={f}>{f}</option>
                ))}
              </optgroup>
            )}
            {macFonts.length > 0 && (
              <optgroup label="Installed on this Mac">
                {macFonts.map((f) => (
                  <option key={`m:${f}`} value={f}>{f}</option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      );
    })(),
    place: canPlace && (
      <>
        <label>
          Place <Tip text="Move it anywhere over the footage, and make it bigger or smaller, from where its layout puts it. The export matches the preview." />
        </label>
        <div className="tool-row">
          <button
            className={placingOn ? "on" : ""}
            onClick={() => {
              // The extras' boxes would sit over the move box.
              if (!placingOn && formTab === "extras") setFormTab("content");
              placing.set(!placingOn);
            }}
          >
            {placingOn ? "Done" : "Move and size…"}
          </button>
          {placed && <button onClick={() => (set({ placed: null }), placing.set(false))}>Back to its place</button>}
        </div>
        {placingOn && <p className="hint">Drag the box on the preview to move it, a corner to size it, or the round handle above it to turn it. It snaps to the safe areas, the middle and 15° turns; hold ⌥ to place it freely.</p>}
        {placed && (
          <>
            <Slider label="Size" value={placed.scale} min={0.3} max={3} step={0.01} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ placed: { ...placed, scale: v } })} />
            <Slider label="Turn" value={placed.rot ?? 0} min={-180} max={180} step={1} fmt={(v) => `${Math.round(v)}°`} onChange={(v) => set({ placed: { ...placed, rot: v } })} />
          </>
        )}
      </>
    ),
    moreOpen: stageMore,
    setMoreOpen: setStageMore,
    between: (TAB_KINDS[tabOf(type)] || ((hasContent(type, props) || mark) && !exampleShowing)) && (
      <>
        {made}
        {TAB_KINDS[tabOf(type)] && (
          <div className="tab-kinds">
            <Segmented
              value={type}
              options={TAB_KINDS[tabOf(type)]!.map(([k, label]) => [k, holdsWork(k, propsByType[k]) && k !== type ? `${label} •` : label] as [GraphicType, string])}
              onChange={(k) => setType(k)}
            />
          </div>
        )}
        {hasContent(type, props) && !exampleShowing && <EditInRebuilder type={type} props={props} onCopy={copyToRebuilder} />}
      </>
    ),
    timing: hasTimelineTimes(props.itemTimes) && (
      <button title="Things dragged on the timeline keep their own times, and the sliders here don't move them. This puts them all back (times from Resolve markers stay). Undo brings the times back." onClick={() => set({ itemTimes: onlyMarks(props.itemTimes) })}>
        Clear times set on the timeline
      </button>
    ),
  };

  return (
    <BrandProvider brand={activeBrand} fontOverride={props.fontOverride}>
    <FeaturesContext.Provider value={{ resolveEnabled, premiereEnabled, teamConfigured, teamAvailable: !!config?.teamAvailable }}>
    <div className="app">
      <Header
        config={config}
        pageDetails={() =>
          [
            `Graphic: ${GRAPHICS[type].label} (${type})`,
            `Brand: ${activeBrand.name} (${activeBrand.scope ?? "builtin"}:${activeBrand.id})`,
            `Browser: ${navigator.userAgent}`,
            `Window: ${window.innerWidth}×${window.innerHeight} at ${window.devicePixelRatio}×`,
          ].join("\n")
        }
      >
        <div className="header-tools">
          {/* First, so the buttons after it stay where they were before podcasts came in. */}
          <button title="Turn a podcast episode's audio and transcript into a branded video" onClick={() => setPodcast({ id: null })}>Podcast video…</button>
          <button title="The graphics for a whole video, from its script, or from a deck or pictures, each at its place on Resolve's timeline" onClick={showScript}>Script…</button>
          <button onClick={() => { setTemplateNote(""); setTemplates("pick"); }}>Templates…</button>
          <button onClick={() => { setTemplateNote(""); setTemplates("save"); }}>Save as template…</button>
          {teamConfigured && (
            <button title="Shared graphics in your Team Folder" onClick={() => setTeamOpen(true)}>Team graphics…</button>
          )}
          <button onClick={openRecentDecks}>Recent decks…</button>
        </div>
        <div className="header-status">
          {canPutBack && <button className="link" title="Puts back what was in the form before Show example" onClick={putBack}>Back to what you had</button>}
          {templateNote && <span className="hint" title={templateNote}>{templateNote}</span>}
          {draftError && (
            <span className="notice warn" title={`Your work is only in this window until this clears. ${draftError}`}>
              Not saving your work
            </span>
          )}
        </div>
        <div className="header-tools">
          <button disabled={!history.canUndo} title="Undo the last change to a graphic (⌘Z)" onClick={history.undo}>Undo</button>
          <button disabled={!history.canRedo} title="Redo (⇧⌘Z)" onClick={history.redo}>Redo</button>
          <button
            disabled={!holdsWork(type, props)}
            title="Clears this graphic's words, pictures and settings, ready for the next one. Undo brings them back."
            onClick={clearGraphic}
          >
            Clear
          </button>
          <button
            disabled={!inUse}
            title="Clears every graphic, ready for another video. Undo brings them back. Scripts' lists and exports stay."
            onClick={() => (clearAll(), setTemplateNote("Every graphic is cleared. Undo brings them back."))}
          >
            Clear all
          </button>
          {/* Always here, so the buttons don't move from one graphic to the next; greyed out where there's no example. */}
          <ExampleMenu examples={examples} showing={exampleShowing} onPick={showExample} onClear={putBack} />
          <button className={`exports-button${anyFailed && !running.length ? " failed" : ""}`} title={anyFailed ? "An export failed: open Export to see why" : "Export settings, and what's exporting and been exported"} onClick={() => setExportOpen(true)}>
            {exportsLabel}
          </button>
          <button
            className="settings-button"
            aria-label="Settings"
            title="Settings (Brands, Export, Team Folder, Integrations)"
            onClick={() => {
              setSettingsTab(undefined);
              setSettingsOpen(true);
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </Header>

      <nav className="types" hidden={large}>
        {TYPE_GROUPS.map(([group, list]) => (
          <div key={group} className="type-group">
            <span className="type-group-name">{group}</span>
            {list.map((t) => {
              const kinds = TAB_KINDS[t]?.map(([k]) => k) ?? [t];
              const busy = kinds.some((k) => holdsWork(k, propsByType[k]));
              return (
                <button
                  key={t}
                  className={`${tabOf(type) === t ? "on" : ""}${busy ? " in-use" : ""}`}
                  title={busy ? "Has work in it" : undefined}
                  onClick={() => { if (tabOf(type) !== t) setType(lastKind[t] ?? t); setTemplateNote(""); }}
                >
                  {GRAPHICS[t].label}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className={`layout${large ? " large" : ""}`}>
        {!large && (
        <aside>
          {type === "framed" && hasContent("kinetic", propsByType.kinetic) && (
            <div className="banner subtle banner-row kinetic-waiting">
              <span>You also have Kinetic text work waiting.</span>
              <button
                title="Puts it here, in place of what's here now. Undo brings this back."
                onClick={() =>
                  setPropsByType((all) => ({
                    ...all,
                    framed: { ...GRAPHICS.framed.defaults, ...asText("kinetic", all.kinetic).props },
                    kinetic: GRAPHICS.kinetic.defaults,
                  }))
                }
              >
                Open it
              </button>
            </div>
          )}
          <SectionsContext.Provider value={sections}>
            <ContentForm type={type} props={props} set={set} onPptx={importPptx} onPptxCharts={importPptxCharts} onChartPicture={chartPicture} onDeck={importDeck} onSlideFiles={addSlideFiles} onEditZoom={setEditingSlide} onCrop={setCroppingSlide} onPptxTables={importPptxTables} onError={setError} />
          </SectionsContext.Provider>
          {error && <p className="error">{error}</p>}
        </aside>
        )}

        <main>
          <Preview cleared={clearings} type={type} props={props} frames={frames} onPatch={set} large={large} onLarge={() => setLarge(!large)} extrasOn={formTab === "extras" && !large} />
          <QuickExport
            x={exportSettings}
            origin={origins[type]}
            onName={setName}
            onReplaceLast={replaceLast}
            onSettings={() => setExportOpen(true)}
          />
        </main>

      </div>

      {exportOpen && (
        <ExportView
          x={exportSettings}
          onName={setName}
          onClose={() => setExportOpen(false)}
          list={
            <ExportsList
              items={exports.items}
              total={exports.total}
              onShowAll={exports.showAll}
              refresh={exports.refresh}
              resolve={resolve}
              folder={exportSettings.folder}
              setFolder={exportSettings.setFolder}
              onOpen={(it) => {
                setExportOpen(false);
                loadEntry(it);
              }}
              onSaveTemplate={(it) => {
                setTemplateNote("");
                setSaveFrom(it);
              }}
            />
          }
        />
      )}
      {podcast && (
        <PodcastWorkspace
          projectId={podcast.id}
          config={config}
          colour={props.colour}
          exports={exports.items}
          onClose={() => setPodcast(null)}
          onQueued={() => void exports.refresh()}
        />
      )}
      {scriptOpen && (
        <ScriptWindow
          sets={sets}
          onOpen={(key, from, afresh) => (setScriptOpen(false), openCue(key, from, afresh))}
          brand={activeBrand}
          look={{ ...lookOf(props), backgroundStyle: currentBackground(activeBrand) }}
          onLook={cueLook}
          onMove={moveCues}
          onTimed={timeCues}
          onSettle={settleCues}
          onRestart={restartCues}
          onCleared={(id) => {
            const its = GRAPHIC_TYPES.filter((t) => markOf(now.current.propsByType[t])?.set === id);
            if (its.length) clearAll(its);
          }}
          onUndoRestart={undoRestart}
          onScreen={mark && mark.set === sets.set?.id ? mark.cue : null}
          items={exports.items}
          itemsLoaded={exports.loaded}
          x={exportSettings}
          onExportAll={exportAll}
          onExportSettings={() => (setScriptOpen(false), setExportOpen(true))}
          onClose={() => setScriptOpen(false)}
        />
      )}
      {teamOpen && (
        <TeamGraphics
          onOpen={(e) => {
            loadEntry(e);
            setError("");
            setTemplateNote(`Opened ${e.by ? `${e.by}'s graphic` : "a team graphic"}: ${e.name}. Replace (under the preview) makes a new version of it; Export as new makes one of your own from it.`);
          }}
          onClose={() => setTeamOpen(false)}
        />
      )}
      {editingSlide !== null && type === "fullSlide" && props.slides?.[editingSlide] && (
        <SlideZoomEditor
          slide={editingSlide}
          props={props}
          onSlideZoom={(zoom) => {
            const slideZooms: (string | null)[] = (props.slides ?? []).map((_: string, k: number) => props.slideZooms?.[k] ?? null);
            slideZooms[editingSlide] = zoom;
            set({ slideZooms });
          }}
          onSlideFocus={(focus) => {
            const slideFocus = (props.slides ?? []).map((_: string, k: number) => props.slideFocus?.[k] ?? null);
            slideFocus[editingSlide] = focus;
            set({ slideFocus });
          }}
          onSlideMove={(move) => {
            const slideMoves = (props.slides ?? []).map((_: string, k: number) => props.slideMoves?.[k] ?? null);
            slideMoves[editingSlide] = move;
            set({ slideMoves });
          }}
          onClose={() => setEditingSlide(null)}
        />
      )}

      {croppingSlide !== null && rules.pictures && croppable?.[croppingSlide] && (
        <CropEditor
          src={croppable[croppingSlide]}
          crop={props[cropsKey]?.[croppingSlide]}
          what={rules.pictures.noun}
          onChange={(crop) => {
            const crops: (Crop | null)[] = [...(props[cropsKey] ?? [])];
            while (crops.length <= croppingSlide) crops.push(null);
            crops[croppingSlide] = crop;
            set({ [cropsKey]: crops });
          }}
          onClose={() => setCroppingSlide(null)}
        />
      )}

      {croppingSlide !== null && type === "chart" && chartSpecs(props as ChartProps)[croppingSlide]?.image && (
        <CropEditor
          src={chartSpecs(props as ChartProps)[croppingSlide].image!}
          crop={chartSpecs(props as ChartProps)[croppingSlide].crop}
          what="picture"
          onChange={(crop) => setChart(croppingSlide, { crop })}
          onClose={() => setCroppingSlide(null)}
        />
      )}

      {dragging && editingSlide === null && croppingSlide === null && (
        <div className="drop-overlay">
          {rules.drop}
        </div>
      )}


      {decks.busy}

      {templates === "pick" && <TemplatesDialog type={type} onUse={useTemplate} onClose={() => setTemplates(null)} />}
      {(templates === "save" || saveFrom) && (
        <SaveTemplateDialog
          type={saveFrom?.type ?? type}
          props={saveFrom ? { ...GRAPHICS[saveFrom.type].defaults, ...upgradeProps(saveFrom.type, saveFrom.props) } : props}
          suggested={saveFrom?.name ?? name}
          onClose={() => {
            setTemplates(null);
            setSaveFrom(null);
          }}
          onSaved={(t) => {
            setTemplates(null);
            setSaveFrom(null);
            setTemplateNote(`Saved “${t.name}” to ${t.scope === "team" ? "Team" : "Mine"}${t.folder ? ` › ${t.folder}` : ""}.`);
          }}
        />
      )}

      {settingsOpen && <SettingsModal initialTab={settingsTab} onChanged={refreshAppState} onClose={() => setSettingsOpen(false)} />}
      {decks.dialogs}
    </div>
    </FeaturesContext.Provider>
    </BrandProvider>
  );
};
