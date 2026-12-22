import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  bgStyleForSet,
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
import { api, type Config, FeaturesContext, type Props, storage } from "./api";
import { ContentForm } from "./ContentForm";
import { ExportView, ExportsList, type Item, QuickExport, useExportItems, useExportSettings, useResolve } from "./Exports";
import { TeamGraphics } from "./TeamGraphics";
import { PodcastWorkspace } from "./Podcast";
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

// The row of graphics, by what each one mostly shows.
const TYPE_GROUPS: [string, GraphicType[]][] = [
  ["Words", ["sidePanel", "popupBox", "lowerThird", "quote", "framed", "callout"]],
  ["Data", ["stats", "chart", "table", "timeline", "flowchart"]],
  ["Pictures", ["fullSlide", "carousel", "pictures", "rebuilt", "custom"]],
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
  const set = (patch: Props) => setPropsByType((all) => ({ ...all, [type]: { ...all[type], ...patch } }));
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

  const history = useUndo({ propsByType, names }, type, (s, t) => {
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
  const { dropFiles, importPptx, importPptxCharts, chartPicture, importDeck, addSlideFiles, importPptxTables, openRecentDecks, setChart } = decks;
  const dragging = useWindowDrop(dropFiles);

  const loadEntry = (e: Item) => {
    if ((e.type as string) === "podcast") return setPodcast({ id: typeof e.props?.projectId === "string" ? e.props.projectId : null });
    // A graphic of a type this version no longer has (the Logo, before 4.0).
    if (!(asText(e.type, {}).type in GRAPHICS)) return setError(`This version can't open a ${e.type} graphic.`);
    const { type: t, props: p } = asText(e.type, upgradeProps(e.type, e.props));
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
    setPropsByType((all) => ({ ...all, rebuilt: { ...GRAPHICS.rebuilt.defaults, ...copy } }));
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
  });

  const frames = durationInFrames(props as { durationInSeconds: number; fps: number });
  // The pictures the crop editor works on: the slides, or the carousel's, Pictures' or side panel's images.
  const croppable: string[] | undefined = rules.pictures ? props[rules.pictures.list] : undefined;
  const cropsKey = rules.pictures?.crops ?? "crops";
  const seconds = frames / props.fps;
  const brandSwatches = activeBrand.colours?.length ? activeBrand.colours : DEFAULT_BRAND.colours;
  const colour = brandSwatches.find((c) => c.id === props.colour) ?? brandSwatches[0];
  const customBgSets = brandUsableBackgroundSets(activeBrand);
  const hasWatermark = Boolean(activeBrand.backgrounds?.watermark?.file);
  const bgValue = normalizeBackgroundStyle(props.backgroundStyle, activeBrand);

  // Place it: a graphic over footage can be moved and sized on the preview.
  const canPlace = placeable(type, props);
  const placed = canPlace ? (props.placed as Placed | null | undefined) ?? null : null;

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
          <select className="stage-bg" title="Background" value={bgValue} onChange={(e) => set({ backgroundStyle: e.target.value })}>
            <option value="gradient">Subtle gradient</option>
            <option value="solid">Solid colour</option>
            {customBgSets.map((s) => (
              <option key={s.id} value={bgStyleForSet(s)}>
                {s.name}
              </option>
            ))}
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
    between: (TAB_KINDS[tabOf(type)] || (hasContent(type, props) && !exampleShowing)) && (
      <>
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
          <Preview type={type} props={props} frames={frames} onPatch={set} large={large} onLarge={() => setLarge(!large)} extrasOn={formTab === "extras" && !large} />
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
