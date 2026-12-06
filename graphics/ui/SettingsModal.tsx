// Settings modal: fixed-size sidebar layout for Brand Profiles (with .mgmbrand.zip import/export,
// colours, fonts, backgrounds, watermark, and auto-measured logos), Export defaults, Team Folder, and Integrations.
import React, { useEffect, useState } from "react";
import {
  bgStyleForSet,
  type BrandBackgroundSet,
  type BrandColour,
  brandCustomBackgroundSets,
  brandDefaultBackgroundStyle,
  brandFavoriteFonts,
  brandIncludesSystemFonts,
  type BrandLogoSlot,
  type BrandProfile,
  BUNDLED_FONTS,
  DEFAULT_BRAND,
  DEFAULT_DARK_INK,
  isLightColour,
  makeFontStack,
  normalizeBrandHex,
  primaryFontFamily,
} from "../src/brand";
import { api } from "./api";
import { FRAME_RATES, rateLabel } from "./frameRates";
import { usePremiere } from "./premiere";
import { ConfirmModal } from "./ConfirmModal";
import { OldVersion } from "./OldVersion";
import { AboutPane } from "./About";
import { Segmented, Slider } from "./controls";

export type SettingsTab = "brands" | "export" | "team" | "integrations" | "updates" | "about";

export type AppSettings = {
  activeBrandId: string;
  activeBrandScope: "builtin" | "local" | "team";
  teamFolder: string;
  teamAvailable: boolean;
  defaultExportFolder: string;
  defaultFormat: "prores" | "mp4";
  defaultSize: "4k" | "1080";
  defaultFps: number;
  resolveEnabled: "auto" | "off";
  premiereEnabled?: boolean;
  updateSource: "github" | "team" | "off";
  githubRepo: string;
  skippedVersion?: string;
  supportContact: string;
};

type UpdateCheckResult = {
  current: string;
  latest: string | null;
  available: boolean;
  configured: boolean;
  source: "github" | "team" | "off";
  skipped?: boolean;
  url?: string | null;
  downloadUrl?: string | null;
};

type BrandListResponse = {
  brands: BrandProfile[];
  active: BrandProfile;
  teamAvailable: boolean;
};

const LOGO_SLOTS: {
  key: keyof NonNullable<BrandProfile["logos"]>;
  label: string;
  hint: string;
  preview: "light" | "dark";
}[] = [
    {
      key: "primary",
      label: "Primary logo (for light backgrounds)",
      hint: "Dark-text or full-colour logo for White and light backgrounds (also used on dark ones if there's no dark-background version).",
      preview: "light",
    },
    {
      key: "primaryLight",
      label: "Primary logo (for dark backgrounds)",
      hint: "White-text or light-coloured variant used on dark brand colours.",
      preview: "dark",
    },
    {
      key: "secondary",
      label: "Secondary logo (for light backgrounds)",
      hint: "Optional department, programme, or sub-brand mark for White and light backgrounds.",
      preview: "light",
    },
    {
      key: "secondaryLight",
      label: "Secondary logo (for dark backgrounds)",
      hint: "Optional white or light-coloured secondary variant for dark brand colours.",
      preview: "dark",
    },
];

const prepareBrandForEdit = (b: BrandProfile): BrandProfile => {
  const copy: BrandProfile = JSON.parse(JSON.stringify(b));
  const sets = brandCustomBackgroundSets(copy);
  copy.darkInk = normalizeBrandHex(copy.darkInk, DEFAULT_DARK_INK);
  copy.backgrounds = {
    ...copy.backgrounds,
    defaultStyle: brandDefaultBackgroundStyle(copy),
    customSets: sets,
  };
  return copy;
};

const matchColourForFilename = (filename: string, colours: BrandColour[]): string | null => {
  const stem = slugId(filename.replace(/\.[^.]+$/, ""));
  if (!stem) return null;
  if (stem === "default" || stem === "_default" || stem === "all") return "_default";
  const stripped = stem.replace(/^(?:bg|background|slide)-/, "");
  const sorted = [...colours].sort((a, b) => b.id.length - a.id.length);
  for (const c of sorted) {
    const nameSlug = slugId(c.name);
    if (stripped === c.id || stem === c.id || stripped === nameSlug || stem === nameSlug) return c.id;
  }
  for (const c of sorted) {
    const nameSlug = slugId(c.name);
    if (
      stem.endsWith(`-${c.id}`) ||
      stem.includes(`-${c.id}-`) ||
      (nameSlug && (stem.endsWith(`-${nameSlug}`) || stem.includes(`-${nameSlug}-`)))
    ) {
      return c.id;
    }
  }
  return null;
};

const slugId = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32) || "brand";

/** Measures an image's natural size and exact non-transparent bounding box (0–1 fractions). */
const measureLogoFile = (file: File): Promise<{ width: number; height: number; box: BrandLogoSlot["box"] }> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || 400;
        const h = img.naturalHeight || 200;
        // Scale down only if huge so alpha scanning stays instant.
        const max = 1024;
        const k = Math.min(1, max / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * k));
        const ch = Math.max(1, Math.round(h * k));
        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve({ width: w, height: h, box: { l: 0, t: 0, w: 1, h: 1 } });
        ctx.drawImage(img, 0, 0, cw, ch);
        const data = ctx.getImageData(0, 0, cw, ch).data;
        let minX = cw;
        let minY = ch;
        let maxX = -1;
        let maxY = -1;
        for (let y = 0; y < ch; y++) {
          for (let x = 0; x < cw; x++) {
            if (data[(y * cw + x) * 4 + 3] > 8) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        const box =
          maxX >= minX && maxY >= minY
            ? {
              l: Math.round((minX / cw) * 10000) / 10000,
              t: Math.round((minY / ch) * 10000) / 10000,
              w: Math.round(((maxX - minX + 1) / cw) * 10000) / 10000,
              h: Math.round(((maxY - minY + 1) / ch) * 10000) / 10000,
            }
            : { l: 0, t: 0, w: 1, h: 1 };
        resolve({ width: w, height: h, box });
      } catch {
        resolve({ width: img.naturalWidth || 400, height: img.naturalHeight || 200, box: { l: 0, t: 0, w: 1, h: 1 } });
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 400, height: 200, box: { l: 0, t: 0, w: 1, h: 1 } });
    };
    img.src = url;
  });

const uploadBrandAsset = async (scope: string, brandId: string, file: File): Promise<string> => {
  const res = await fetch(`/api/brands/${encodeURIComponent(scope)}/${encodeURIComponent(brandId)}/asset?name=${encodeURIComponent(file.name)}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data.url as string;
};

const BrandFontsEditor: React.FC<{
  fonts: BrandProfile["fonts"];
  systemFonts: string[];
  onChange: (next: BrandProfile["fonts"]) => void;
}> = ({ fonts, systemFonts, onChange }) => {
  const [search, setSearch] = useState("");
  const bundledFamilies = BUNDLED_FONTS.map((f) => f.family);
  const macFonts = systemFonts.filter((f) => !bundledFamilies.includes(f));
  const allFonts = [...bundledFamilies, ...macFonts];
  const known = new Set(allFonts);
  const sansPrimary = primaryFontFamily(fonts.sans);
  const serifPrimary = primaryFontFamily(fonts.serif);
  const favorites = fonts.favorites ?? fonts.allowedFonts ?? [];
  const includeSystemFonts =
    fonts.includeSystemFonts !== undefined ? Boolean(fonts.includeSystemFonts) : fonts.pickerMode === "all";
  const query = search.trim().toLowerCase();
  const filteredFonts = query ? allFonts.filter((f) => f.toLowerCase().includes(query)) : allFonts;

  const toggleFavorite = (family: string) => {
    const exists = favorites.includes(family);
    const next = exists ? favorites.filter((f) => f !== family) : [...favorites, family];
    onChange({ ...fonts, favorites: next, allowedFonts: undefined, pickerMode: undefined });
  };

  const renderFontOptions = (currentPrimary: string) => (
    <>
      {currentPrimary && !known.has(currentPrimary) && (
        <option value={currentPrimary}>{currentPrimary} (current)</option>
      )}
      <optgroup label="Bundled fonts">
        {bundledFamilies.map((f) => (
          <option key={`b:${f}`} value={f}>{f}</option>
        ))}
      </optgroup>
      {macFonts.length > 0 && (
        <optgroup label="Installed on this Mac">
          {macFonts.map((f) => (
            <option key={`m:${f}`} value={f}>{f}</option>
          ))}
        </optgroup>
      )}
    </>
  );

  return (
    <>
      <p className="hint" style={{ marginTop: 4 }}>
        Uses fonts already installed on your Mac (no font files to upload).
      </p>
      <div className="row">
        <div>
          <label>Default Sans font (headings, panels, charts)</label>
          <select
            value={sansPrimary}
            onChange={(e) => onChange({ ...fonts, sans: makeFontStack(e.target.value, "sans") })}
          >
            {renderFontOptions(sansPrimary)}
          </select>
        </div>
        <div>
          <label>Default Serif font (lower thirds, quotes, logo URL)</label>
          <select
            value={serifPrimary}
            onChange={(e) => onChange({ ...fonts, serif: makeFontStack(e.target.value, "serif") })}
          >
            {renderFontOptions(serifPrimary)}
          </select>
        </div>
      </div>

      <div className="font-specimen-grid">
        <div className="font-specimen">
          <span className="font-specimen-tag">Sans · {sansPrimary || "Default"}</span>
          <div className="font-specimen-sample" style={{ fontFamily: fonts.sans }}>
            <strong>Motion Graphics Maker</strong> — Clear, readable titles and data.
          </div>
        </div>
        <div className="font-specimen">
          <span className="font-specimen-tag">Serif · {serifPrimary || "Default"}</span>
          <div className="font-specimen-sample" style={{ fontFamily: fonts.serif }}>
            <strong>Dr. Alex Morgan</strong> · Professor of Media Production
          </div>
        </div>
      </div>

      <div className="font-multi-picker" style={{ marginTop: 10 }}>
        <div className="font-multi-head">
          <span className="hint" style={{ margin: 0 }}>
            <strong>Favourite fonts</strong> — pinned at the top of the Font picker alongside your defaults ({favorites.length} selected)
          </span>
          {favorites.length > 0 && (
            <button
              className="link"
              onClick={() => onChange({ ...fonts, favorites: [], allowedFonts: undefined, pickerMode: undefined })}
            >
              Clear all
            </button>
          )}
        </div>

        {favorites.length > 0 && (
          <div className="font-chip-list">
            {favorites.map((f) => (
              <span key={f} className="font-chip" style={{ fontFamily: makeFontStack(f, "sans") }}>
                {f}
                <button type="button" title={`Remove ${f}`} onClick={() => toggleFavorite(f)}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        <input
          type="search"
          placeholder={`Search ${allFonts.length} installed fonts to add favourites…`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="font-multi-list" role="listbox" aria-multiselectable="true">
          {filteredFonts.map((f) => {
            const checked = favorites.includes(f);
            return (
              <label key={f} className={`font-multi-item${checked ? " on" : ""}`}>
                <input type="checkbox" checked={checked} onChange={() => toggleFavorite(f)} />
                <span className="font-multi-name" style={{ fontFamily: makeFontStack(f, "sans") }}>
                  {f}
                </span>
              </label>
            );
          })}
          {filteredFonts.length === 0 && (
            <div className="hint" style={{ padding: "10px 12px", margin: 0 }}>
              No installed fonts match “{search}”.
            </div>
          )}
        </div>
      </div>

      <label className="integration-item compact" style={{ marginTop: 8 }}>
        <input
          type="checkbox"
          checked={includeSystemFonts}
          onChange={(e) =>
            onChange({
              ...fonts,
              includeSystemFonts: e.target.checked,
              pickerMode: undefined,
            })
          }
        />
        <div className="integration-meta">
          <strong>Include all installed Mac fonts in the Font picker</strong>
          <span>
            Off: the Font picker only shows your brand defaults and favourites. On: defaults and favourites stay pinned at the top with all installed Mac fonts listed below.
          </span>
        </div>
      </label>
    </>
  );
};

export const SettingsModal: React.FC<{
  initialTab?: SettingsTab;
  onChanged: () => Promise<void>;
  onClose: () => void;
}> = ({ initialTab = "brands", onChanged, onClose }) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [brands, setBrands] = useState<BrandProfile[]>([]);
  const [activeBrand, setActiveBrand] = useState<BrandProfile>(DEFAULT_BRAND);
  const [teamAvailable, setTeamAvailable] = useState(false);
  const [editing, setEditing] = useState<BrandProfile | null>(null);
  const [editScope, setEditScope] = useState<"local" | "team">("local");
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [updateCheck, setUpdateCheck] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<BrandProfile | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  // The Team Folder as last saved: its status is about that one, so a folder chosen but not saved says so (2 Dec 2026).
  const [savedTeamFolder, setSavedTeamFolder] = useState("");
  const loadAll = async () => {
    try {
      const [s, b] = await Promise.all([api<AppSettings>("/api/settings"), api<BrandListResponse>("/api/brands")]);
      setSettings(s);
      setSavedTeamFolder(s.teamFolder ?? "");
      setBrands(b.brands);
      setActiveBrand(b.active);
      setTeamAvailable(b.teamAvailable);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    void loadAll();
    api<{ fonts: string[] }>("/api/system-fonts")
      .then((r) => setSystemFonts(r.fonts ?? []))
      .catch(() => { });
  }, []);

  const flash = (msg: string) => {
    setError("");
    setNote(msg);
  };

  const updateActiveBrandFonts = async (nextFonts: BrandProfile["fonts"]) => {
    const updatedBrand = { ...activeBrand, fonts: nextFonts };
    setActiveBrand(updatedBrand);
    setBrands((prev) =>
      prev.map((b) =>
        b.id === activeBrand.id && (b.scope ?? "builtin") === (activeBrand.scope ?? "builtin")
          ? updatedBrand
          : b,
      ),
    );
    setError("");
    try {
      if (!activeBrand.scope || activeBrand.scope === "builtin") {
        await api("/api/settings", { defaultFonts: nextFonts });
      } else {
        await api("/api/brands", {
          brand: updatedBrand,
          scope: activeBrand.scope === "team" ? "team" : "local",
          activate: true,
        });
      }
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
      await loadAll();
    }
  };

  const activateBrand = async (b: BrandProfile) => {
    setBusy(true);
    try {
      await api("/api/settings", { activeBrandId: b.id, activeBrandScope: b.scope ?? "builtin" });
      await loadAll();
      await onChanged();
      flash(`Active brand switched to “${b.name}”.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const startNewBrand = (from: BrandProfile = DEFAULT_BRAND) => {
    const baseName = from.id === "default" ? "University Brand" : `${from.name} copy`;
    const id = `${slugId(baseName)}-${Math.random().toString(36).slice(2, 6)}`;
    const copy: BrandProfile = {
      ...prepareBrandForEdit(from),
      id,
      name: baseName,
      scope: "local",
    };
    setEditScope("local");
    setEditing(copy);
    setNote("");
    setError("");
  };

  const openEditor = (b: BrandProfile) => {
    if (b.scope === "builtin") {
      startNewBrand(b);
      return;
    }
    setEditScope(b.scope === "team" ? "team" : "local");
    setEditing(prepareBrandForEdit(b));
    setNote("");
    setError("");
  };

  const saveEditingBrand = async (activate = true) => {
    if (!editing) return;
    if (!editing.name.trim()) return setError("Give the brand profile a name.");
    if (!editing.colours.length) return setError("Add at least one brand colour.");
    setBusy(true);
    setError("");
    try {
      const cleanedSets = (editing.backgrounds?.customSets ?? []).map((s, idx) => ({
        id: s.id || `set-${idx + 1}`,
        name: s.name.trim() || `Background ${idx + 1}`,
        images: Object.fromEntries(Object.entries(s.images ?? {}).filter(([, v]) => Boolean(v))),
      }));
      const draft: BrandProfile = {
        ...editing,
        name: editing.name.trim(),
        darkInk: normalizeBrandHex(editing.darkInk, DEFAULT_DARK_INK),
        backgrounds: {
          ...editing.backgrounds,
          customSets: cleanedSets,
          custom: {},
        },
      };
      draft.backgrounds.defaultStyle = brandDefaultBackgroundStyle(draft);
      const r = await api<{ brand: BrandProfile }>("/api/brands", {
        brand: draft,
        scope: editScope,
        activate,
      });
      setEditing(prepareBrandForEdit(r.brand));
      await loadAll();
      await onChanged();
      flash(`Saved brand “${r.brand.name}”.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const deleteBrand = async (b: BrandProfile) => {
    if (!b.scope || b.scope === "builtin") return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/brands/${encodeURIComponent(b.scope)}/${encodeURIComponent(b.id)}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? res.statusText);
      setConfirmDelete(null);
      if (editing?.id === b.id && editScope === b.scope) setEditing(null);
      await loadAll();
      await onChanged();
      flash(`Deleted “${b.name}”.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // A brand on this Mac copied to the Team Folder, or its team copy brought up to date (2 Dec 2026).
  const shareBrand = async (b: BrandProfile) => {
    setBusy(true);
    setError("");
    try {
      const had = brands.some((t) => t.scope === "team" && t.id === b.id);
      await api(`/api/brands/local/${encodeURIComponent(b.id)}/share`, {});
      await loadAll();
      flash(had ? `Updated the team's copy of “${b.name}”.` : `“${b.name}” is in the Team Folder: everyone on the team can use it.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const importBrandPack = async (file: File, scope: "local" | "team") => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/brands/import?scope=${scope}`, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? res.statusText);
      await loadAll();
      await onChanged();
      flash(`Imported and activated “${data.brand.name}”.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async (patch: Partial<AppSettings>, message = "Settings saved.") => {
    setBusy(true);
    setError("");
    try {
      await api("/api/settings", patch);
      await loadAll();
      await onChanged();
      flash(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const chooseFolderFor = async (field: "teamFolder" | "defaultExportFolder", prompt: string) => {
    try {
      const r = await api<{ folder: string | null }>("/api/choose-folder", { current: settings?.[field] ?? "", prompt });
      if (r.folder && settings) setSettings({ ...settings, [field]: r.folder });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const updateColour = (idx: number, patch: Partial<BrandColour>) => {
    if (!editing) return;
    const next = editing.colours.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    setEditing({ ...editing, colours: next });
  };

  const moveColour = (idx: number, dir: -1 | 1) => {
    if (!editing) return;
    const to = idx + dir;
    if (to < 0 || to >= editing.colours.length) return;
    const next = [...editing.colours];
    [next[idx], next[to]] = [next[to], next[idx]];
    setEditing({ ...editing, colours: next });
  };

  const addColour = () => {
    if (!editing || editing.colours.length >= 16) return;
    const id = `colour-${editing.colours.length + 1}`;
    setEditing({ ...editing, colours: [...editing.colours, { id, name: "New colour", hex: "#2A6F97", ink: "auto" }] });
  };

  const handleLogoUpload = async (slot: keyof NonNullable<BrandProfile["logos"]>, file: File) => {
    if (!editing) return;
    setBusy(true);
    setError("");
    try {
      const measured = await measureLogoFile(file);
      const url = await uploadBrandAsset(editScope, editing.id, file);
      setEditing({
        ...editing,
        logos: { ...(editing.logos ?? {}), [slot]: { file: url, ...measured } },
      });
      flash(`Uploaded ${slot} logo (${measured.width} × ${measured.height}). Click Save brand to apply.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const updateBackgroundSets = (updater: (sets: BrandBackgroundSet[]) => BrandBackgroundSet[]) => {
    if (!editing) return;
    const currentSets = editing.backgrounds?.customSets ?? brandCustomBackgroundSets(editing);
    const nextSets = updater(currentSets);
    setEditing({
      ...editing,
      backgrounds: {
        ...editing.backgrounds,
        customSets: nextSets,
        custom: {},
      },
    });
  };

  const addBackgroundSet = () => {
    if (!editing) return;
    const currentSets = editing.backgrounds?.customSets ?? brandCustomBackgroundSets(editing);
    if (currentSets.length >= 6) return;
    const n = currentSets.length + 1;
    let id = `set-${n}`;
    const used = new Set(currentSets.map((s) => s.id));
    while (used.has(id)) id = `set-${Math.random().toString(36).slice(2, 6)}`;
    updateBackgroundSets((sets) => [...sets, { id, name: `Background ${n}`, images: {} }]);
  };

  const handleSetImageUpload = async (setIdx: number, colourKey: string, file: File) => {
    if (!editing) return;
    setBusy(true);
    setError("");
    try {
      const url = await uploadBrandAsset(editScope, editing.id, file);
      updateBackgroundSets((sets) =>
        sets.map((s, i) => (i === setIdx ? { ...s, images: { ...s.images, [colourKey]: url } } : s)),
      );
      flash("Uploaded background image. Click Save & use to apply.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSetBatchUpload = async (setIdx: number, files: FileList) => {
    if (!editing || !files.length) return;
    setBusy(true);
    setError("");
    try {
      const additions: Record<string, string> = {};
      const unmatched: string[] = [];
      for (const file of Array.from(files)) {
        const key = matchColourForFilename(file.name, editing.colours);
        if (!key) {
          unmatched.push(file.name);
          continue;
        }
        additions[key] = await uploadBrandAsset(editScope, editing.id, file);
      }
      const matchedCount = Object.keys(additions).length;
      if (matchedCount > 0) {
        updateBackgroundSets((sets) =>
          sets.map((s, i) => (i === setIdx ? { ...s, images: { ...s.images, ...additions } } : s)),
        );
      }
      if (unmatched.length) {
        setError(
          `Uploaded ${matchedCount} image${matchedCount === 1 ? "" : "s"}, but couldn't match filename${unmatched.length === 1 ? "" : "s"} to a colour: ${unmatched.join(", ")}. Upload those individually below.`,
        );
      } else {
        flash(`Matched and uploaded ${matchedCount} background image${matchedCount === 1 ? "" : "s"}. Click Save & use to apply.`);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleWatermarkUpload = async (file: File) => {
    if (!editing) return;
    setBusy(true);
    setError("");
    try {
      const url = await uploadBrandAsset(editScope, editing.id, file);
      setEditing({
        ...editing,
        backgrounds: {
          ...editing.backgrounds,
          watermark: {
            corner: editing.backgrounds?.watermark?.corner ?? "bottomRight",
            widthPct: editing.backgrounds?.watermark?.widthPct ?? 14,
            opacity: editing.backgrounds?.watermark?.opacity ?? 0.25,
            file: url,
          },
        },
      });
      flash("Uploaded corner watermark. Click Save brand to apply.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h3>Settings</h3>
          <button onClick={onClose}>Done</button>
        </div>

        <div className="settings-layout">
          <nav className="settings-nav" aria-label="Settings sections">
            {(
              [
                ["brands", "Brands"],
                ["export", "Export"],
                ["team", "Team Folder"],
                ["integrations", "Integrations"],
                ["updates", "Updates"],
                ["about", "About"],
              ] as [SettingsTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                className={tab === id ? "on" : ""}
                aria-current={tab === id ? "page" : undefined}
                onClick={() => {
                  setTab(id);
                  setNote("");
                  setError("");
                }}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="settings-content">
            {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
            {note && <p className="hint" style={{ margin: 0, color: "var(--accent)" }}>{note}</p>}

            {tab === "brands" && (
              <div className="settings-pane">
                {!editing ? (
                  <>
                    <h4 className="settings-pane-title">Brand Profiles</h4>
                    <p className="hint" style={{ marginTop: 0 }}>
                      Brand Profiles control your colours, fonts, backgrounds, watermark, and logos across every graphic. Share a brand with your team from its card (with a Team Folder set), or export a <code>.mgmbrand.zip</code> pack to pass it to someone else.
                    </p>
                    <div className="tool-row" style={{ marginTop: 4 }}>
                      <button className="primary" style={{ width: "auto", margin: 0, padding: "6px 12px" }} onClick={() => startNewBrand(activeBrand)}>
                        + New brand profile
                      </button>
                      <label className="filebtn" style={{ margin: 0 }}>
                        Import Brand Pack…
                        <input
                          type="file"
                          accept=".zip,.mgmbrand.zip"
                          hidden
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f) void importBrandPack(f, "local");
                          }}
                        />
                      </label>
                    </div>

                    <div className="brand-list">
                      {brands.map((b) => {
                        const isActive = b.id === activeBrand.id && (b.scope ?? "builtin") === (activeBrand.scope ?? "builtin");
                        return (
                          <div key={`${b.scope}:${b.id}`} className={`brand-card${isActive ? " on" : ""}`}>
                            <div className="brand-card-head">
                              <div className="brand-card-title">
                                <strong>{b.name}</strong>
                                <span className="tag">{b.scope === "builtin" ? "Built-in" : b.scope === "team" ? "Team" : "Local"}</span>
                                {isActive && <span className="tag active-tag">Active</span>}
                              </div>
                              <div className="brand-card-actions">
                                {!isActive && (
                                  <button disabled={busy} onClick={() => void activateBrand(b)}>
                                    Use
                                  </button>
                                )}
                                <button disabled={busy} onClick={() => openEditor(b)}>
                                  {b.scope === "builtin" ? "Duplicate & edit" : "Edit"}
                                </button>
                                {b.scope === "local" && teamAvailable && (
                                  <button
                                    disabled={busy}
                                    title="Copies this brand into the Team Folder, so everyone on the team can use it"
                                    onClick={() => void shareBrand(b)}
                                  >
                                    {brands.some((t) => t.scope === "team" && t.id === b.id) ? "Update team copy" : "Share with team"}
                                  </button>
                                )}
                                {b.scope !== "builtin" && (
                                  <a className="filebtn" style={{ margin: 0, textDecoration: "none" }} href={`/api/brands/${encodeURIComponent(b.scope ?? "local")}/${encodeURIComponent(b.id)}/export`}>
                                    Export pack
                                  </a>
                                )}
                                {b.scope !== "builtin" && (
                                  <button disabled={busy} onClick={() => setConfirmDelete(b)}>
                                    Delete
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="brand-swatch-strip">
                              {b.colours.map((c) => (
                                <span key={c.id} title={`${c.name} (${c.hex})`} style={{ background: c.hex }} />
                              ))}
                            </div>
                            <div className="brand-card-meta">
                              Fonts: {primaryFontFamily(b.fonts?.sans) || "Source Sans 3"} / {primaryFontFamily(b.fonts?.serif) || "Source Serif 4"}
                              {brandFavoriteFonts(b).length > 0 ? ` · ${brandFavoriteFonts(b).length} favourite${brandFavoriteFonts(b).length === 1 ? "" : "s"}` : ""}
                              {brandIncludesSystemFonts(b) ? " · + all Mac fonts" : ""}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="sub-head" style={{ marginTop: 14 }}>
                      Fonts ({activeBrand.name})
                    </div>
                    <BrandFontsEditor
                      fonts={activeBrand.fonts ?? DEFAULT_BRAND.fonts}
                      systemFonts={systemFonts}
                      onChange={(next) => void updateActiveBrandFonts(next)}
                    />
                  </>
                ) : (
                  <div className="brand-editor">
                    <div className="tool-row" style={{ marginTop: 0, justifyContent: "space-between" }}>
                      <button onClick={() => setEditing(null)}>← All brands</button>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button disabled={busy} onClick={() => void saveEditingBrand(false)}>
                          Save
                        </button>
                        <button className="primary" style={{ width: "auto", margin: 0, padding: "6px 14px" }} disabled={busy} onClick={() => void saveEditingBrand(true)}>
                          Save & use
                        </button>
                      </div>
                    </div>

                    <div className="row">
                      <div>
                        <label>Brand name</label>
                        <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. University of Example" />
                      </div>
                      <div>
                        <label>Support contact (optional)</label>
                        <input
                          value={editing.supportContact ?? ""}
                          onChange={(e) => setEditing({ ...editing, supportContact: e.target.value })}
                          placeholder="e.g. media-team@example.edu"
                        />
                      </div>
                    </div>

                    {teamAvailable && (
                      <>
                        <label>Save location</label>
                        <Segmented
                          value={editScope}
                          options={[
                            ["local", "This Mac only"],
                            ["team", "Team Folder (shared)"],
                          ]}
                          onChange={(v) => setEditScope(v as "local" | "team")}
                        />
                      </>
                    )}

                    <div className="sub-head">Brand colours ({editing.colours.length}/16)</div>
                    <p className="hint" style={{ marginTop: 4 }}>
                      Text ink switches automatically between light and dark using WCAG contrast (or override per swatch).
                    </p>
                    <div className="brand-colours-edit">
                      {editing.colours.map((c, idx) => {
                        const light = isLightColour(c.hex, c.ink);
                        return (
                          <div key={idx} className="brand-colour-row">
                            <input
                              type="color"
                              value={/^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : "#162032"}
                              onChange={(e) => updateColour(idx, { hex: e.target.value.toUpperCase() })}
                            />
                            <input
                              value={c.name}
                              placeholder="Name"
                              onChange={(e) => updateColour(idx, { name: e.target.value, id: slugId(e.target.value) || c.id })}
                            />
                            <input
                              className="hex-input"
                              value={c.hex}
                              onChange={(e) => updateColour(idx, { hex: e.target.value })}
                            />
                            <select
                              value={c.ink ?? "auto"}
                              onChange={(e) => updateColour(idx, { ink: e.target.value as BrandColour["ink"] })}
                              title="Text colour on this background"
                            >
                              <option value="auto">Ink: Auto ({light ? "Dark" : "White"})</option>
                              <option value="light">Ink: White</option>
                              <option value="dark">Ink: Dark</option>
                            </select>
                            <button disabled={idx === 0} title="Move up" onClick={() => moveColour(idx, -1)}>↑</button>
                            <button disabled={idx === editing.colours.length - 1} title="Move down" onClick={() => moveColour(idx, 1)}>↓</button>
                            <button
                              disabled={editing.colours.length <= 1}
                              title="Remove colour"
                              onClick={() => setEditing({ ...editing, colours: editing.colours.filter((_, i) => i !== idx) })}
                            >
                              ×
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    {editing.colours.length < 16 && (
                      <button style={{ marginTop: 6 }} onClick={addColour}>
                        + Add colour
                      </button>
                    )}

                    <div className="brand-asset-row" style={{ marginTop: 10 }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <strong>Dark text colour (on light backgrounds)</strong>
                        <span className="hint" style={{ margin: 0 }}>
                          Text, rules, and accents drawn on White and other light swatches (default {DEFAULT_DARK_INK}).
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <input
                          type="color"
                          value={normalizeBrandHex(editing.darkInk, DEFAULT_DARK_INK)}
                          onChange={(e) => setEditing({ ...editing, darkInk: e.target.value.toUpperCase() })}
                          style={{ width: 36, height: 30, padding: 1, cursor: "pointer" }}
                        />
                        <input
                          className="hex-input"
                          style={{ width: 88, fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12.5 }}
                          value={editing.darkInk ?? DEFAULT_DARK_INK}
                          onChange={(e) => setEditing({ ...editing, darkInk: e.target.value })}
                        />
                        {normalizeBrandHex(editing.darkInk, DEFAULT_DARK_INK) !== DEFAULT_DARK_INK && (
                          <button onClick={() => setEditing({ ...editing, darkInk: DEFAULT_DARK_INK })}>Reset</button>
                        )}
                      </div>
                    </div>

                    <div className="sub-head">Fonts</div>
                    <BrandFontsEditor
                      fonts={editing.fonts}
                      systemFonts={systemFonts}
                      onChange={(next) => setEditing({ ...editing, fonts: next })}
                    />

                    <div className="sub-head">Backgrounds & corner watermark</div>
                    {(() => {
                      const bgSets = editing.backgrounds?.customSets ?? brandCustomBackgroundSets(editing);
                      const usableSets = bgSets.filter((s) => Object.values(s.images ?? {}).some(Boolean));
                      const defaultBgVal = brandDefaultBackgroundStyle({
                        ...editing,
                        backgrounds: { ...editing.backgrounds, customSets: bgSets, custom: {} },
                      });
                      return (
                        <>
                          <label>Default background style</label>
                          <select
                            value={defaultBgVal}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                backgrounds: { ...editing.backgrounds, defaultStyle: e.target.value },
                              })
                            }
                          >
                            <option value="gradient">Subtle gradient</option>
                            <option value="solid">Solid colour</option>
                            {usableSets.map((s) => (
                              <option key={s.id} value={bgStyleForSet(s)}>
                                {s.name.trim() || s.id}
                              </option>
                            ))}
                          </select>

                          <div className="brand-bg-sets" style={{ marginTop: 8 }}>
                            <div className="brand-bg-sets-head">
                              <span className="hint" style={{ margin: 0 }}>
                                <strong>Custom background sets</strong> — add one or more named image sets (e.g. Plain artwork, With circles). Each set can have a single image or one per brand colour.
                              </span>
                              {bgSets.length < 6 && (
                                <button type="button" onClick={addBackgroundSet}>
                                  + Add background set
                                </button>
                              )}
                            </div>

                            {bgSets.map((set, setIdx) => {
                              const perColourCount = editing.colours.filter((c) => Boolean(set.images?.[c.id])).length;
                              const hasDefaultImg = Boolean(set.images?._default);
                              return (
                                <div key={set.id} className="brand-bg-set-card">
                                  <div className="brand-bg-set-top">
                                    <input
                                      value={set.name}
                                      placeholder="Background name (e.g. Artwork, With circles)"
                                      onChange={(e) =>
                                        updateBackgroundSets((sets) =>
                                          sets.map((s, i) => (i === setIdx ? { ...s, name: e.target.value } : s)),
                                        )
                                      }
                                    />
                                    <label className="filebtn small" style={{ margin: 0 }} title="Select multiple images named after your brand colours (e.g. bg-blue.png)">
                                      Upload multiple…
                                      <input
                                        type="file"
                                        accept="image/png,image/jpeg,image/webp"
                                        multiple
                                        hidden
                                        onChange={(e) => {
                                          const fl = e.target.files;
                                          if (fl?.length) void handleSetBatchUpload(setIdx, fl);
                                          e.target.value = "";
                                        }}
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => updateBackgroundSets((sets) => sets.filter((_, i) => i !== setIdx))}
                                    >
                                      Remove set
                                    </button>
                                  </div>

                                  <div className="brand-bg-default-row">
                                    <span>
                                      Fallback image (all colours): {hasDefaultImg ? "Uploaded" : "None"}
                                    </span>
                                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                                      {hasDefaultImg && (
                                        <img className="brand-bg-thumb" src={set.images._default} alt="" />
                                      )}
                                      <label className="filebtn small" style={{ margin: 0 }}>
                                        {hasDefaultImg ? "Replace…" : "Upload…"}
                                        <input
                                          type="file"
                                          accept="image/png,image/jpeg,image/webp"
                                          hidden
                                          onChange={(e) => {
                                            const f = e.target.files?.[0];
                                            e.target.value = "";
                                            if (f) void handleSetImageUpload(setIdx, "_default", f);
                                          }}
                                        />
                                      </label>
                                      {hasDefaultImg && (
                                        <button
                                          type="button"
                                          className="link"
                                          onClick={() =>
                                            updateBackgroundSets((sets) =>
                                              sets.map((s, i) => {
                                                if (i !== setIdx) return s;
                                                const nextImages = { ...s.images };
                                                delete nextImages._default;
                                                return { ...s, images: nextImages };
                                              }),
                                            )
                                          }
                                        >
                                          Remove
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <details className="brand-bg-colours-details">
                                    <summary>
                                      Per-colour images ({perColourCount}/{editing.colours.length} set)
                                    </summary>
                                    <div className="brand-bg-colours-list">
                                      {editing.colours.map((c) => {
                                        const imgUrl = set.images?.[c.id];
                                        return (
                                          <div key={c.id} className="brand-bg-colour-item">
                                            <span className="brand-bg-swatch" style={{ background: c.hex }} />
                                            <span className="brand-bg-colour-name">{c.name}</span>
                                            {imgUrl ? (
                                              <img className="brand-bg-thumb" src={imgUrl} alt="" />
                                            ) : (
                                              <span className="hint" style={{ margin: 0 }}>Not set</span>
                                            )}
                                            <label className="filebtn small" style={{ margin: 0 }}>
                                              {imgUrl ? "Replace…" : "Upload…"}
                                              <input
                                                type="file"
                                                accept="image/png,image/jpeg,image/webp"
                                                hidden
                                                onChange={(e) => {
                                                  const f = e.target.files?.[0];
                                                  e.target.value = "";
                                                  if (f) void handleSetImageUpload(setIdx, c.id, f);
                                                }}
                                              />
                                            </label>
                                            {imgUrl && (
                                              <button
                                                type="button"
                                                className="link"
                                                onClick={() =>
                                                  updateBackgroundSets((sets) =>
                                                    sets.map((s, i) => {
                                                      if (i !== setIdx) return s;
                                                      const nextImages = { ...s.images };
                                                      delete nextImages[c.id];
                                                      return { ...s, images: nextImages };
                                                    }),
                                                  )
                                                }
                                              >
                                                Remove
                                              </button>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </details>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      );
                    })()}

                    <div className="brand-asset-row" style={{ marginTop: 8 }}>
                      <span>
                        Corner watermark (optional): {editing.backgrounds?.watermark?.file ? "Uploaded" : "None"}
                      </span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <label className="filebtn" style={{ margin: 0 }}>
                          Upload PNG/SVG…
                          <input
                            type="file"
                            accept="image/png,image/svg+xml,image/webp"
                            hidden
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              if (f) void handleWatermarkUpload(f);
                            }}
                          />
                        </label>
                        {editing.backgrounds?.watermark?.file && (
                          <button
                            onClick={() =>
                              setEditing({
                                ...editing,
                                backgrounds: { ...editing.backgrounds, watermark: null },
                              })
                            }
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                    {editing.backgrounds?.watermark?.file && (
                      <div className="props" style={{ marginTop: 6 }}>
                        <label>Corner</label>
                        <Segmented
                          value={editing.backgrounds.watermark.corner}
                          options={[
                            ["topLeft", "Top left"],
                            ["topRight", "Top right"],
                            ["bottomLeft", "Bottom left"],
                            ["bottomRight", "Bottom right"],
                          ]}
                          onChange={(v) =>
                            setEditing({
                              ...editing,
                              backgrounds: {
                                ...editing.backgrounds,
                                watermark: { ...editing.backgrounds.watermark!, corner: v as any },
                              },
                            })
                          }
                        />
                        <Slider
                          label="Size"
                          value={editing.backgrounds.watermark.widthPct}
                          min={5}
                          max={35}
                          step={1}
                          fmt={(v) => `${v}% width`}
                          onChange={(v) =>
                            setEditing({
                              ...editing,
                              backgrounds: {
                                ...editing.backgrounds,
                                watermark: { ...editing.backgrounds.watermark!, widthPct: v },
                              },
                            })
                          }
                        />
                        <Slider
                          label="Opacity"
                          value={editing.backgrounds.watermark.opacity}
                          min={0.05}
                          max={1}
                          step={0.05}
                          fmt={(v) => `${Math.round(v * 100)}%`}
                          onChange={(v) =>
                            setEditing({
                              ...editing,
                              backgrounds: {
                                ...editing.backgrounds,
                                watermark: { ...editing.backgrounds.watermark!, opacity: v },
                              },
                            })
                          }
                        />
                      </div>
                    )}

                    <div className="sub-head">Logos</div>
                    <p className="hint" style={{ marginTop: 4 }}>
                      Transparent PNG or SVG logos are measured to their drawn edges. Add one to any graphic as a Logo extra, or as a piece in the Slide Rebuilder: it picks the version for the background.
                    </p>
                    <div className="brand-logo-grid">
                      {LOGO_SLOTS.map((s) => {
                        const current = editing.logos?.[s.key];
                        return (
                          <div key={s.key} className="brand-logo-slot">
                            <div className={`brand-logo-preview ${s.preview === "light" ? "on-light" : "on-dark"}`}>
                              {current ? <img src={current.file} alt={s.label} /> : <span className="muted">Not set</span>}
                            </div>
                            <div className="brand-logo-meta">
                              <strong>{s.label}</strong>
                              <span className="hint" style={{ margin: 0 }}>{s.hint}</span>
                              <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                                <label className="filebtn small" style={{ margin: 0 }}>
                                  {current ? "Replace…" : "Upload…"}
                                  <input
                                    type="file"
                                    accept="image/png,image/svg+xml,image/webp"
                                    hidden
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      e.target.value = "";
                                      if (f) void handleLogoUpload(s.key, f);
                                    }}
                                  />
                                </label>
                                {current && (
                                  <button
                                    className="link"
                                    onClick={() => {
                                      const nextLogos = { ...(editing.logos ?? {}) };
                                      delete nextLogos[s.key];
                                      setEditing({ ...editing, logos: nextLogos });
                                    }}
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "export" && settings && (
              <div className="settings-pane">
                <h4 className="settings-pane-title">Export defaults</h4>
                <label>Default export format</label>
                <Segmented
                  value={settings.defaultFormat}
                  options={[
                    ["prores", "ProRes (.mov — 4444 alpha / 422 HQ)"],
                    ["mp4", "H.264 (.mp4 — web & review)"],
                  ]}
                  onChange={(v) => setSettings({ ...settings, defaultFormat: v as "prores" | "mp4" })}
                />
                <p className="hint">
                  ProRes works natively in DaVinci Resolve, Adobe Premiere Pro, Final Cut Pro, and Avid Media Composer (overlays export with alpha in ProRes 4444). You can still switch format per export on the Export bar.
                </p>

                <label>Default resolution</label>
                <Segmented
                  value={settings.defaultSize}
                  options={[
                    ["4k", "4K (3840 × 2160)"],
                    ["1080", "1080p (1920 × 1080)"],
                  ]}
                  onChange={(v) => setSettings({ ...settings, defaultSize: v as "4k" | "1080" })}
                />

                <label>Default frame rate</label>
                <Segmented
                  value={String(settings.defaultFps)}
                  options={FRAME_RATES.map((f): [string, string] => [String(f), rateLabel(f)])}
                  onChange={(v) => setSettings({ ...settings, defaultFps: Number(v) })}
                />

                <label>Default export folder (optional)</label>
                <div className="folder">
                  <input
                    value={settings.defaultExportFolder}
                    placeholder="Last used folder"
                    onChange={(e) => setSettings({ ...settings, defaultExportFolder: e.target.value })}
                  />
                  <button onClick={() => void chooseFolderFor("defaultExportFolder", "Choose default export folder:")}>Choose…</button>
                  {settings.defaultExportFolder && (
                    <button onClick={() => setSettings({ ...settings, defaultExportFolder: "" })}>Clear</button>
                  )}
                </div>

                <div className="deck-actions" style={{ marginTop: 14 }}>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      void saveSettings({
                        defaultFormat: settings.defaultFormat,
                        defaultSize: settings.defaultSize,
                        defaultFps: settings.defaultFps,
                        defaultExportFolder: settings.defaultExportFolder,
                      })
                    }
                  >
                    Save export defaults
                  </button>
                </div>
              </div>
            )}

            {tab === "team" && settings && (
              <div className="settings-pane">
                <h4 className="settings-pane-title">Team Folder</h4>
                <p className="hint" style={{ marginTop: 0 }}>
                  Point to any folder synced across your media team — SharePoint / OneDrive, Google Drive, Dropbox, or a mounted network share (SMB/NAS) — to share <b>Brand Profiles</b>, <b>Team Templates</b>, and <b>Team Graphics</b> automatically. Leave blank to run in solo mode.
                </p>

                <label>Shared Team Folder</label>
                <div className="folder">
                  <input
                    value={settings.teamFolder}
                    placeholder="Not configured (solo mode)"
                    onChange={(e) => setSettings({ ...settings, teamFolder: e.target.value })}
                  />
                  <button onClick={() => void chooseFolderFor("teamFolder", "Choose shared Team Folder:")}>Choose…</button>
                  {settings.teamFolder && (
                    <button onClick={() => setSettings({ ...settings, teamFolder: "" })}>Clear</button>
                  )}
                </div>

                <p className="hint">
                  Status:{" "}
                  {settings.teamFolder.trim() !== savedTeamFolder.trim() ? (
                    <span>Not saved yet: press Save Team settings to connect</span>
                  ) : !settings.teamFolder ? (
                    <span>Solo mode (no Team Folder set)</span>
                  ) : settings.teamAvailable ? (
                    <span style={{ color: "var(--accent)" }}>Connected</span>
                  ) : (
                    <span style={{ color: "var(--danger)" }}>Folder not currently reachable</span>
                  )}
                </p>

                <label>Team support contact (optional, shown in Debug Info)</label>
                <input
                  value={settings.supportContact}
                  placeholder="e.g. media-support@example.edu"
                  onChange={(e) => setSettings({ ...settings, supportContact: e.target.value })}
                />

                <div className="deck-actions" style={{ marginTop: 14 }}>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      void saveSettings(
                        {
                          teamFolder: settings.teamFolder.trim(),
                          supportContact: settings.supportContact.trim(),
                        },
                        "Team settings saved.",
                      )
                    }
                  >
                    Save Team settings
                  </button>
                </div>
              </div>
            )}

            {tab === "integrations" && settings && (
              <div className="settings-pane">
                <h4 className="settings-pane-title">Integrations</h4>
                <p className="hint" style={{ marginTop: 0 }}>
                  Enable integrations for the video editing software you use. Turning an integration off hides its buttons and panels cleanly from the app.
                </p>

                <div className="integration-list">
                  <label className="integration-item">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={settings.resolveEnabled !== "off"}
                      onChange={(e) => {
                        const next: "auto" | "off" = e.target.checked ? "auto" : "off";
                        setSettings({ ...settings, resolveEnabled: next });
                        void saveSettings(
                          { resolveEnabled: next },
                          e.target.checked ? "DaVinci Resolve integration enabled." : "DaVinci Resolve integration disabled.",
                        );
                      }}
                    />
                    <div className="integration-meta">
                      <strong>DaVinci Resolve</strong>
                      <span>
                        Import exports into the Media Pool, place clips on the timeline, grab video frames, time graphics to markers, and reopen graphics from Resolve.
                      </span>
                    </div>
                  </label>
                  <label className="integration-item">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={settings.premiereEnabled === true}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setSettings({ ...settings, premiereEnabled: next });
                        void saveSettings({ premiereEnabled: next }, next ? "Adobe Premiere Pro integration enabled." : "Adobe Premiere Pro integration disabled.");
                      }}
                    />
                    <div className="integration-meta">
                      <strong>Adobe Premiere Pro</strong>
                      <span>
                        Add exports to the open project and sequence, by themselves, through a small panel installed in Premiere; and time graphics to markers from a
                        Premiere markers file (File › Export › Markers).
                      </span>
                    </div>
                  </label>
                </div>
                {settings.premiereEnabled && <PremierePanelInstall />}

                <p className="hint" style={{ marginTop: 6 }}>
                  Exports in ProRes (.mov) and H.264 (.mp4) work in any editor, including Final Cut Pro and Avid Media Composer, with or without an integration ticked.
                </p>
              </div>
            )}

            {tab === "about" && <AboutPane />}

            {tab === "updates" && settings && (
              <div className="settings-pane">
                <h4 className="settings-pane-title">Updates</h4>
                <p className="hint" style={{ marginTop: 0 }}>
                  Motion Graphics Maker can check quietly for new releases when it opens. Updates are never installed automatically — you always choose whether to download or skip a version.
                </p>

                <div className="integration-list">
                  <label className="integration-item">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={settings.updateSource !== "off"}
                      onChange={(e) => {
                        const next: "github" | "off" = e.target.checked ? "github" : "off";
                        setSettings({ ...settings, updateSource: next });
                        void saveSettings(
                          { updateSource: next },
                          e.target.checked ? "Automatic update checks enabled." : "Automatic update checks turned off.",
                        );
                      }}
                    />
                    <div className="integration-meta">
                      <strong>Automatically check for updates</strong>
                      <span>Show a banner with release notes when a newer version is available, so you can choose to download it or skip it.</span>
                    </div>
                  </label>
                </div>

                {settings.skippedVersion && (
                  <div className="brand-asset-row" style={{ marginTop: 8 }}>
                    <span>Skipped version: <strong>{settings.skippedVersion}</strong></span>
                    <button
                      disabled={busy}
                      onClick={() => void saveSettings({ skippedVersion: "" }, "Cleared skipped version.")}
                    >
                      Clear
                    </button>
                  </div>
                )}

                <div className="deck-actions" style={{ marginTop: 12 }}>
                  <button
                    disabled={busy || checkingUpdate}
                    onClick={async () => {
                      setCheckingUpdate(true);
                      setError("");
                      try {
                        const r = await api<UpdateCheckResult>("/api/update?includeSkipped=1");
                        setUpdateCheck(r);
                      } catch (e) {
                        setError((e as Error).message);
                      } finally {
                        setCheckingUpdate(false);
                      }
                    }}
                  >
                    {checkingUpdate ? "Checking…" : "Check for updates now"}
                  </button>
                </div>

                {updateCheck && (
                  <div className="brand-asset-row" style={{ marginTop: 10 }}>
                    <span>
                      {!updateCheck.configured
                        ? updateCheck.source === "off"
                          ? `Update checks are turned off (installed: v${updateCheck.current}).`
                          : `You're running v${updateCheck.current} (release feed will activate once published).`
                        : updateCheck.available && updateCheck.latest
                          ? `Version ${updateCheck.latest} is available (you have ${updateCheck.current}).`
                          : `You're up to date (v${updateCheck.current}).`}
                    </span>
                    {updateCheck.available && updateCheck.latest && (
                      <button
                        onClick={async () => {
                          try {
                            await api("/api/update/download", {});
                            flash(`Downloading version ${updateCheck.latest} to your Downloads folder…`);
                          } catch (e) {
                            setError((e as Error).message);
                          }
                        }}
                      >
                        {updateCheck.downloadUrl ? "Download update" : "View release"}
                      </button>
                    )}
                  </div>
                )}

                <OldVersion flash={flash} />
              </div>
            )}
          </div>
        </div>
      </div>
      {confirmDelete && (
        <ConfirmModal
          title="Delete brand profile?"
          message={`Delete “${confirmDelete.name}”? Existing exports are never touched.`}
          confirmLabel={busy ? "Deleting…" : "Delete"}
          danger
          busy={busy}
          onConfirm={() => void deleteBrand(confirmDelete)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
};

// Installs (or updates) the panel in Premiere with Adobe's own installer (4 Dec 2026), says whether it's connected and
// up to date, and removes it (6 Dec 2026).
const PremierePanelInstall: React.FC = () => {
  const [state, setState] = useState<"" | "installing" | "removing" | "installed" | "removed" | string>("");
  const status = usePremiere();
  const run = async (what: "install" | "uninstall") => {
    setState(what === "install" ? "installing" : "removing");
    try {
      await api(`/api/premiere/${what}`, {});
      setState(what === "install" ? "installed" : "removed");
    } catch (e) {
      setState((e as Error).message);
    }
  };
  const working = state === "installing" || state === "removing";
  return (
    <div className="premiere-install">
      <p className="hint">
        Adding exports to Premiere, and timing from its markers, need the Motion Graphics Maker panel in Premiere (Premiere Pro 2026, version 26.0, or
        later). Install it once (again when this says it's out of date); a running Premiere picks it up within a few seconds, or when it next opens. It works in the background: the panel needn't be
        open (Window › UXP Plugins › Motion Graphics Maker shows it).
      </p>
      <p className={`hint${status?.outOfDate ? " warn" : ""}`}>
        {!status?.connected
          ? "Not connected: Premiere isn't open, or the panel isn't installed."
          : status.outOfDate
            ? `Connected, but the panel (${status.panelVersion || "an older one"}) is out of date: install it again.`
            : `Connected: panel ${status.panelVersion}${status.project ? `, ${status.project.name} open` : ""}.`}
      </p>
      <div className="row">
        <button disabled={working} onClick={() => void run("install")}>
          {state === "installing" ? "Installing…" : "Install the Premiere panel"}
        </button>{" "}
        <button disabled={working} onClick={() => void run("uninstall")}>
          {state === "removing" ? "Removing…" : "Remove the Premiere panel"}
        </button>
      </div>
      {state === "installed" && <p className="hint">Installed. If this doesn't say Connected within a few seconds, quit and reopen Premiere.</p>}
      {state === "removed" && <p className="hint">Removed. It goes from Premiere when Premiere next opens.</p>}
      {state && !working && state !== "installed" && state !== "removed" && <p className="error">{state}</p>}
    </div>
  );
};
