// Settings modal: fixed-size sidebar layout for Brand Profiles (with .mgmbrand.zip import/export,
// colours, fonts, backgrounds, watermark, and auto-measured logos), Export defaults, Team Folder, and Integrations.
import React, { useEffect, useState } from "react";
import {
  type BrandColour,
  type BrandLogoSlot,
  type BrandProfile,
  DEFAULT_BRAND,
  isLightColour,
} from "../src/brand";
import { api } from "./api";
import { Segmented, Slider } from "./controls";

type SettingsTab = "brands" | "export" | "team" | "integrations";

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
  updateSource: "github" | "team" | "off";
  githubRepo: string;
  supportContact: string;
};

type BrandListResponse = {
  brands: BrandProfile[];
  active: BrandProfile;
  teamAvailable: boolean;
};

const LOGO_SLOTS: { key: keyof NonNullable<BrandProfile["logos"]>; label: string; hint: string }[] = [
  { key: "primary", label: "Primary logo", hint: "Main logo (used on dark backgrounds, or all backgrounds if no light variant is set)." },
  { key: "primaryLight", label: "Primary (light bg)", hint: "Optional darker/colour variant used on White and light backgrounds." },
  { key: "secondary", label: "Secondary logo", hint: "Optional department, programme, or sub-brand mark." },
  { key: "secondaryLight", label: "Secondary (light bg)", hint: "Optional secondary variant for light backgrounds." },
  { key: "bug", label: "Corner bug", hint: "Optional mark for the Logo graphic's Corner bug mode (falls back to Secondary/Primary)." },
  { key: "bugLight", label: "Corner bug (light bg)", hint: "Optional dark variant of the corner bug." },
];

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
  const [newFontFamily, setNewFontFamily] = useState("");
  const [newFontWeight, setNewFontWeight] = useState("400");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const loadAll = async () => {
    try {
      const [s, b] = await Promise.all([api<AppSettings>("/api/settings"), api<BrandListResponse>("/api/brands")]);
      setSettings(s);
      setBrands(b.brands);
      setActiveBrand(b.active);
      setTeamAvailable(b.teamAvailable);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const flash = (msg: string) => {
    setError("");
    setNote(msg);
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
      ...JSON.parse(JSON.stringify(from)),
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
    setEditing(JSON.parse(JSON.stringify(b)));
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
      const r = await api<{ brand: BrandProfile }>("/api/brands", {
        brand: { ...editing, name: editing.name.trim() },
        scope: editScope,
        activate,
      });
      setEditing(r.brand);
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
    if (!window.confirm(`Delete brand profile “${b.name}”? Existing exports are never touched.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/brands/${encodeURIComponent(b.scope)}/${encodeURIComponent(b.id)}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? res.statusText);
      if (editing?.id === b.id) setEditing(null);
      await loadAll();
      await onChanged();
      flash(`Deleted “${b.name}”.`);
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

  const handleFontUpload = async (file: File) => {
    if (!editing) return;
    setBusy(true);
    setError("");
    try {
      const url = await uploadBrandAsset(editScope, editing.id, file);
      const family = newFontFamily.trim() || file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
      const files = [...(editing.fonts?.files ?? []), { family, weight: newFontWeight, style: "normal", file: url }];
      setEditing({ ...editing, fonts: { ...editing.fonts, files } });
      setNewFontFamily("");
      flash(`Uploaded font “${family}”. Set it in Sans or Serif below and click Save brand.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCustomBgUpload = async (file: File) => {
    if (!editing) return;
    setBusy(true);
    setError("");
    try {
      const url = await uploadBrandAsset(editScope, editing.id, file);
      setEditing({
        ...editing,
        backgrounds: {
          ...editing.backgrounds,
          custom: { ...(editing.backgrounds?.custom ?? {}), _default: url },
        },
      });
      flash("Uploaded custom background image. Click Save brand to apply.");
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
                  Brand Profiles control your colours, fonts, backgrounds, watermark, and logos across every graphic. Export a <code>.mgmbrand.zip</code> pack to share your university's brand with colleagues.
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
                  {teamAvailable && (
                    <label className="filebtn" style={{ margin: 0 }}>
                      Import to Team Folder…
                      <input
                        type="file"
                        accept=".zip,.mgmbrand.zip"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) void importBrandPack(f, "team");
                        }}
                      />
                    </label>
                  )}
                </div>

                <div className="brand-list">
                  {brands.map((b) => {
                    const isActive = b.id === activeBrand.id && (b.scope ?? "builtin") === (activeBrand.scope ?? "builtin");
                    return (
                      <div key={`${b.scope}:${b.id}`} className={`brand-card${isActive ? " on" : ""}`}>
                        <div className="brand-card-head">
                          <div>
                            <strong>{b.name}</strong>{" "}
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
                            {b.scope !== "builtin" && (
                              <a className="filebtn" style={{ margin: 0, textDecoration: "none" }} href={`/api/brands/${encodeURIComponent(b.scope ?? "local")}/${encodeURIComponent(b.id)}/export`}>
                                Export pack
                              </a>
                            )}
                            {b.scope !== "builtin" && (
                              <button disabled={busy} onClick={() => void deleteBrand(b)}>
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
                      </div>
                    );
                  })}
                </div>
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

                <div className="sub-head">Typography</div>
                <div className="row">
                  <div>
                    <label>Sans-serif font stack</label>
                    <input
                      value={editing.fonts.sans}
                      onChange={(e) => setEditing({ ...editing, fonts: { ...editing.fonts, sans: e.target.value } })}
                    />
                  </div>
                  <div>
                    <label>Serif font stack (Lower third, quotes, logo URL)</label>
                    <input
                      value={editing.fonts.serif}
                      onChange={(e) => setEditing({ ...editing, fonts: { ...editing.fonts, serif: e.target.value } })}
                    />
                  </div>
                </div>
                <div className="tool-row" style={{ marginTop: 8 }}>
                  <input
                    style={{ width: 180 }}
                    placeholder="Font family name"
                    value={newFontFamily}
                    onChange={(e) => setNewFontFamily(e.target.value)}
                  />
                  <select style={{ width: 110 }} value={newFontWeight} onChange={(e) => setNewFontWeight(e.target.value)}>
                    <option value="400">Regular (400)</option>
                    <option value="600">Semibold (600)</option>
                    <option value="700">Bold (700)</option>
                  </select>
                  <label className="filebtn" style={{ margin: 0 }}>
                    Upload font (.woff2 / .ttf / .otf)…
                    <input
                      type="file"
                      accept=".woff2,.woff,.ttf,.otf"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) void handleFontUpload(f);
                      }}
                    />
                  </label>
                </div>
                {(editing.fonts.files ?? []).length > 0 && (
                  <div className="brand-font-list">
                    {(editing.fonts.files ?? []).map((f, i) => (
                      <div key={i} className="brand-asset-row">
                        <span>
                          <strong>{f.family}</strong> ({f.weight ?? "400"})
                        </span>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            onClick={() =>
                              setEditing({ ...editing, fonts: { ...editing.fonts, sans: `"${f.family}", ${DEFAULT_BRAND.fonts.sans}` } })
                            }
                          >
                            Use as Sans
                          </button>
                          <button
                            onClick={() =>
                              setEditing({ ...editing, fonts: { ...editing.fonts, serif: `"${f.family}", ${DEFAULT_BRAND.fonts.serif}` } })
                            }
                          >
                            Use as Serif
                          </button>
                          <button
                            onClick={() =>
                              setEditing({
                                ...editing,
                                fonts: { ...editing.fonts, files: (editing.fonts.files ?? []).filter((_, k) => k !== i) },
                              })
                            }
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="sub-head">Backgrounds & corner watermark</div>
                <label>Default background style</label>
                <Segmented
                  value={editing.backgrounds?.defaultStyle ?? "gradient"}
                  options={[
                    ["gradient", "Subtle gradient"],
                    ["solid", "Solid colour"],
                    ["custom", "Custom image"],
                  ]}
                  onChange={(v) =>
                    setEditing({
                      ...editing,
                      backgrounds: { ...editing.backgrounds, defaultStyle: v as "gradient" | "solid" | "custom" },
                    })
                  }
                />
                <div className="brand-asset-row" style={{ marginTop: 8 }}>
                  <span>
                    Custom background image: {editing.backgrounds?.custom?._default ? "Uploaded" : "None (uses Gradient/Solid)"}
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <label className="filebtn" style={{ margin: 0 }}>
                      Upload background…
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) void handleCustomBgUpload(f);
                        }}
                      />
                    </label>
                    {editing.backgrounds?.custom?._default && (
                      <button
                        onClick={() =>
                          setEditing({
                            ...editing,
                            backgrounds: { ...editing.backgrounds, custom: undefined },
                          })
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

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
                  Transparent PNG or SVG logos are automatically measured so they align cleanly in the Logo graphic and Corner bug.
                </p>
                <div className="brand-logo-grid">
                  {LOGO_SLOTS.map((s) => {
                    const current = editing.logos?.[s.key];
                    return (
                      <div key={s.key} className="brand-logo-slot">
                        <div className="brand-logo-preview">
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
              options={[
                ["24", "24 fps"],
                ["25", "25 fps"],
                ["30", "30 fps"],
                ["50", "50 fps"],
              ]}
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
              {!settings.teamFolder ? (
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
            </div>

            <p className="hint" style={{ marginTop: 6 }}>
              Exports in ProRes (.mov) and H.264 (.mp4) work in any editor — including Adobe Premiere Pro, Final Cut Pro, and Avid Media Composer. Direct integrations for additional editors can be added here in future releases.
            </p>
          </div>
        )}
          </div>
        </div>
      </div>
    </div>
  );
};
