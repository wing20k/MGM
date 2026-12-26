// Templates: pick a saved starting point for this graphic type, or save the
// current graphic as one. Team templates are shared via the Team Folder; Mine are on
// this Mac. They're grouped by folder, and the search looks through both.
import React, { useEffect, useMemo, useState } from "react";
import { applyLook, GRAPHICS, type GraphicType, hasContent, lookOnly, upgradeProps } from "../src/mgm/registry";
import { useFeatures } from "./api";
import { Segmented } from "./controls";

type Props = Record<string, any>;
type Scope = "team" | "mine";
export type Template = {
  id: string;
  type: GraphicType;
  name: string;
  folder: string;
  includesText: boolean;
  props: Props;
  owner: string;
  ownerName: string;
  updatedAt: string;
  scope: Scope;
  thumb?: boolean; // has a preview picture
};
type Deleted = { entry: string; id: string; type: GraphicType; name: string; folder: string; owner: string; ownerName: string; deletedAt: string; scope: Scope };
type Listing = { templates: Template[]; teamAvailable: boolean; user: { id: string; name: string }; admin: boolean; recent: string[] };

const post = async <T,>(url: string, body: unknown): Promise<T> => {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data as T;
};
const useListing = () => {
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState("");
  const load = () =>
    fetch("/api/templates")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setListing)
      .catch(() => setError("Couldn't load the templates."));
  useEffect(() => {
    load();
  }, []);
  return { listing, error, setError, reload: load };
};

// What "Include…" keeps, on the graphics that hold more than words.
const PICTURES = "the text and pictures";
const INCLUDES: Partial<Record<GraphicType, string>> = { fullSlide: PICTURES, chart: PICTURES, carousel: PICTURES, pictures: PICTURES, sidePanel: PICTURES, callout: "the extras and still" };

const SCOPES: [Scope, string][] = [["team", "Team"], ["mine", "Mine"]];
const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The whole graphic a template makes: a look-only one shown with the example's words. */
export const templateGraphic = (t: Template) => {
  const defaults = GRAPHICS[t.type].defaults as Props;
  const props = upgradeProps(t.type, t.props);
  return t.includesText ? { ...defaults, ...props } : applyLook(t.type, upgradeProps(t.type, { ...defaults, ...GRAPHICS[t.type].example }), props);
};

// Kinetic text's templates show with Text's, as they open there.
const forTab = (t: Pick<Template, "type">, type: GraphicType) => t.type === type || (type === "framed" && t.type === "kinetic");

/**
 * A template's preview picture. One saved before pictures (or whose picture
 * didn't render) asks the server to make it, then shows it.
 */
const Thumb: React.FC<{ t: Template }> = ({ t }) => {
  const [ready, setReady] = useState(!!t.thumb);
  useEffect(() => {
    if (ready) return;
    let live = true;
    post<{ ok: boolean }>("/api/templates/thumb", { scope: t.scope, id: t.id, type: t.type, props: templateGraphic(t) })
      .then((r) => live && r.ok && setReady(true))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [t.id, t.updatedAt]);
  return (
    <div className="template-thumb">
      {ready && <img src={`/api/templates/thumb?scope=${t.scope}&id=${t.id}&v=${encodeURIComponent(t.updatedAt)}`} alt="" />}
    </div>
  );
};

/** Folders A–Z, with the templates outside any folder first. */
const byFolder = (ts: Template[]) => {
  const groups = new Map<string, Template[]>();
  for (const t of [...ts].sort((a, b) => a.name.localeCompare(b.name))) {
    const f = t.folder ?? "";
    groups.set(f, [...(groups.get(f) ?? []), t]);
  }
  return [...groups.entries()].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));
};

export const TemplatesDialog: React.FC<{ type: GraphicType; onUse: (t: Template) => void; onClose: () => void }> = ({ type, onUse, onClose }) => {
  const { teamConfigured } = useFeatures();
  const { listing, error, setError, reload } = useListing();
  const [scope, setScope] = useState<Scope>(teamConfigured ? "team" : "mine");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string; folder: string } | null>(null);
  const [deleted, setDeleted] = useState<Deleted[] | null>(null);

  const ofType = useMemo(() => (listing?.templates ?? []).filter((t) => forTab(t, type)), [listing, type]);
  const q = query.trim().toLowerCase();
  // Searching looks through Team and Mine; otherwise one tab at a time.
  const shown = q ? ofType.filter((t) => `${t.name} ${t.folder} ${t.ownerName}`.toLowerCase().includes(q)) : ofType.filter((t) => t.scope === scope);
  const groups = byFolder(shown);
  // The last few used on this Mac, of this type, while not searching.
  const recent = q
    ? []
    : (listing?.recent ?? [])
        .map((k) => ofType.find((t) => `${t.scope}:${t.id}` === k))
        .filter((t): t is Template => !!t)
        .slice(0, 4);
  const canDelete = (t: Template) => mayChange(t);

  const use = async (t: Template) => {
    setBusy(t.id);
    try {
      const { template } = await post<{ template: Template }>("/api/templates/use", { scope: t.scope, id: t.id });
      onUse(template);
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  };
  const remove = async (t: Template) => {
    try {
      await post("/api/templates/delete", { scope: t.scope, id: t.id });
      setConfirming(null);
      reload();
      if (deleted) loadDeleted(scope);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const saveEdit = async (t: Template) => {
    if (!editing) return;
    try {
      await post("/api/templates/edit", { scope: t.scope, id: t.id, name: editing.name, folder: editing.folder });
      setEditing(null);
      setError("");
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  // Deleted templates of this type, for the tab showing (kept in .history).
  const loadDeleted = (s: Scope) =>
    fetch(`/api/templates/deleted?scope=${s}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { deleted: Deleted[] }) => setDeleted(d.deleted.filter((t) => forTab(t, type))))
      .catch(() => setError("Couldn't load the deleted templates."));
  useEffect(() => {
    if (deleted) loadDeleted(scope);
  }, [scope]);
  const restore = async (d: Deleted) => {
    try {
      const { template } = await post<{ template: Template }>("/api/templates/restore", { scope: d.scope, entry: d.entry });
      setError("");
      reload();
      loadDeleted(d.scope);
      if (template.name !== d.name) setError(`Brought back as “${template.name}”, as “${d.name}” is in use.`);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const mayChange = (t: { scope: Scope; owner: string }) => !!listing && (t.scope === "mine" || t.owner === listing.user.id || listing.admin);
  const folderNames = [...new Set(ofType.filter((t) => t.scope === scope && t.folder).map((t) => t.folder))].sort();

  const row = (t: Template, inFolder: boolean, showScope = false) => (
    <div key={`${t.scope}-${t.id}`} className={`template-row${inFolder ? " in-folder" : ""}`}>
      <Thumb t={t} />
      <div className="template-main">
        <strong>{t.name}</strong>
        <span className="tag">{t.includesText ? "Look + text" : "Look"}</span>
        {(q || showScope) && <span className="tag">{t.scope === "team" ? "Team" : "Mine"}</span>}
        <div className="muted small">
          {t.scope === "team" ? `by ${t.ownerName} · ` : ""}
          {date(t.updatedAt)}
        </div>
      </div>
      {editing?.id === t.id ? (
        <div className="template-actions template-edit">
          <input aria-label="Name" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && saveEdit(t)} autoFocus />
          <input aria-label="Folder" list="template-edit-folders" placeholder="No folder" value={editing.folder} onChange={(e) => setEditing({ ...editing, folder: e.target.value })} onKeyDown={(e) => e.key === "Enter" && saveEdit(t)} />
          <button className="primary" disabled={!editing.name.trim()} onClick={() => saveEdit(t)}>Save</button>
          <button onClick={() => setEditing(null)}>Cancel</button>
        </div>
      ) : confirming === t.id ? (
        <div className="template-actions">
          <span className="muted small">Delete?</span>
          <button className="danger" onClick={() => remove(t)}>Delete</button>
          <button onClick={() => setConfirming(null)}>Keep</button>
        </div>
      ) : (
        <div className="template-actions">
          <button className="use" disabled={!!busy} onClick={() => use(t)}>
            {busy === t.id ? "Opening…" : "Use"}
          </button>
          {canDelete(t) && (
            <button title="Rename it or move it to another folder" onClick={() => setEditing({ id: t.id, name: t.name, folder: t.folder ?? "" })}>
              Edit
            </button>
          )}
          {canDelete(t) && (
            <button className="remove" title="Delete this template" onClick={() => setConfirming(t.id)}>
              ×
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body templates" onClick={(e) => e.stopPropagation()}>
        <h2>{GRAPHICS[type].label} templates</h2>
        <div className="templates-bar">
          {teamConfigured && <Segmented value={scope} options={SCOPES} onChange={(v) => setScope(v as Scope)} />}
          <input type="search" placeholder="Search names, folders, people" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
        </div>
        {error && <p className="error">{error}</p>}
        {recent.length > 0 && (
          <div className="template-group">
            <div className="template-folder muted">Recently used</div>
            {recent.map((t) => row(t, false, true))}
            <div className="template-folder muted">{scope === "team" ? "Team" : "Mine"}</div>
          </div>
        )}
        {!listing ? (
          <p className="muted">Loading…</p>
        ) : !q && scope === "team" && !listing.teamAvailable ? (
          <p className="hint warn">Your Team Folder isn't reachable right now, so team templates can't be shown.</p>
        ) : shown.length === 0 ? (
          <p className="muted">
            {q
              ? "Nothing matches."
              : scope === "team"
                ? `No team templates for the ${GRAPHICS[type].label.toLowerCase()} yet.`
                : `You haven't saved any ${GRAPHICS[type].label.toLowerCase()} templates yet.`}{" "}
            {!q && "Use Save as template to make one."}
          </p>
        ) : (
          <div className="template-list">
            {groups.map(([folder, ts]) => {
              // Folders start closed, except when searching or there's only one.
              const isOpen = folder === "" || !!q || groups.length === 1 || open.has(folder);
              return (
                <div key={folder} className="template-group">
                  {folder && (
                    <button
                      className={`template-folder${isOpen ? " on" : ""}`}
                      onClick={() => setOpen((o) => {
                        const n = new Set(o);
                        if (n.has(folder)) n.delete(folder);
                        else n.add(folder);
                        return n;
                      })}
                    >
                      <span className="caret">{isOpen ? "▾" : "▸"}</span> {folder} <span className="muted">{ts.length}</span>
                    </button>
                  )}
                  {isOpen &&
                    ts.map((t) => row(t, !!folder))}
                </div>
              );
            })}
          </div>
        )}
        <datalist id="template-edit-folders">
          {folderNames.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
        {deleted && (
          <div className="template-group">
            <div className="template-folder muted">Deleted {scope === "team" ? "team" : "Mine"} templates</div>
            {deleted.length === 0 ? (
              <p className="muted small">None.</p>
            ) : (
              deleted.map((d) => (
                <div key={d.entry} className="template-row">
                  <div className="template-main">
                    <strong>{d.name}</strong>
                    <div className="muted small">
                      {d.folder ? `${d.folder} · ` : ""}
                      {d.scope === "team" ? `by ${d.ownerName} · ` : ""}deleted {date(d.deletedAt)}
                    </div>
                  </div>
                  <div className="template-actions">{mayChange(d) && <button onClick={() => restore(d)}>Restore</button>}</div>
                </div>
              ))
            )}
          </div>
        )}
        <p className="hint">
          A "Look" template changes the colour, layout, style and timings and keeps your words; "Look + text" replaces everything.
        </p>
        <div className="deck-actions">
          <button onClick={() => (deleted ? setDeleted(null) : loadDeleted(scope))}>{deleted ? "Hide deleted" : "Deleted templates…"}</button>
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
};

export const SaveTemplateDialog: React.FC<{ type: GraphicType; props: Props; suggested: string; onClose: () => void; onSaved: (t: Template) => void }> = ({
  type,
  props,
  suggested,
  onClose,
  onSaved,
}) => {
  const { teamConfigured } = useFeatures();
  const { listing, error, setError } = useListing();
  const [name, setName] = useState(suggested);
  const [folder, setFolder] = useState("");
  const [scope, setScope] = useState<Scope>("mine");
  const [includesText, setIncludesText] = useState(false);
  const [exists, setExists] = useState<{ name: string; ownerName: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const teamOff = listing && !listing.teamAvailable;
  const folders = [...new Set((listing?.templates ?? []).filter((t) => forTab(t, type) && t.scope === scope && t.folder).map((t) => t.folder))].sort();

  const save = async (mode?: "replace" | "version") => {
    setBusy(true);
    setError("");
    try {
      const r = await post<{ exists?: { name: string; ownerName: string }; template?: Template }>("/api/templates", {
        type,
        name,
        folder,
        scope,
        includesText,
        // Where it was timed on a Resolve timeline belongs to this graphic, not a template.
        props: includesText ? withoutTimelineSpot(props) : lookOnly(type, withoutTimelineSpot(props)),
        // An empty graphic's picture has the example's words, so there's something to see.
        previewProps: hasContent(type, props) ? props : { ...props, ...GRAPHICS[type].example },
        mode,
      });
      if (r.exists) setExists(r.exists);
      else if (r.template) onSaved(r.template);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body" onClick={(e) => e.stopPropagation()}>
        <h2>Save as a {GRAPHICS[type].label.toLowerCase()} template</h2>
        {exists ? (
          <>
            <p>
              {scope === "team" ? "A team" : "A"} template called <strong>{exists.name}</strong>
              {folder ? ` in ${folder}` : ""} already exists{scope === "team" ? ` (saved by ${exists.ownerName})` : ""}.
            </p>
            <p className="muted">Replacing it changes it for {scope === "team" ? "everyone" : "you"}. A new version keeps both.</p>
            {error && <p className="error">{error}</p>}
            <div className="deck-actions">
              <button className="primary" disabled={busy} onClick={() => save("version")}>Save as a new version</button>
              <button disabled={busy} onClick={() => save("replace")}>Replace it</button>
              <button onClick={() => setExists(null)}>Cancel</button>
            </div>
          </>
        ) : (
          <>
            <label>Name</label>
            <input value={name} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && save()} />
            {teamConfigured && (
              <>
                <label>Save for</label>
                <Segmented value={scope} options={SCOPES} onChange={(v) => setScope(v as Scope)} />
                {scope === "team" && teamOff && <p className="hint warn">Your Team Folder isn't reachable right now, so team templates can't be saved.</p>}
                <p className="hint">{scope === "team" ? "Everyone sharing the Team Folder will see it." : "Only on this Mac."}</p>
              </>
            )}
            <label>Folder <span className="muted">(optional; pick one or type a new name)</span></label>
            <input list="template-folders" value={folder} placeholder="No folder" onChange={(e) => setFolder(e.target.value)} />
            <datalist id="template-folders">
              {folders.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            <label className="check">
              <input type="checkbox" checked={includesText} onChange={(e) => setIncludesText(e.target.checked)} /> Include {INCLUDES[type] ?? "the text"}
            </label>
            <p className="hint">
              {includesText
                ? "Saves everything, e.g. a regular speaker's lower third."
                : "Saves the look only: colour, layout, style, timings and text size."}
            </p>
            {error && <p className="error">{error}</p>}
            <div className="deck-actions">
              <button className="primary" disabled={busy || !name.trim() || (scope === "team" && !!teamOff)} onClick={() => save()}>
                {busy ? "Saving…" : "Save template"}
              </button>
              <button onClick={onClose}>Cancel</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// Where it went on a timeline, and which graphic it is (`graphicId`): each graphic made from a template is its own.
const withoutTimelineSpot = (props: Props) => Object.fromEntries(Object.entries(props).filter(([k]) => k !== "resolveAt" && k !== "premiereAt" && k !== "graphicId" && k !== "lastGraphic" && k !== "fromScript" && k !== "madeFrom" && k !== "readOut"));
