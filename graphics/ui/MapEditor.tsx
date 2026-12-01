// The map editor, shared by every picture slot: views (what the camera shows and when),
// highlights, pins and labels, borders and look. A map is saved as its slot's string
// (src/mgm/mapSrc.ts), so the forms treat it like any picture.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { adjustPanned, adjustZoomed, landOf, MapDraw, markOffset, placeAtPoint, pointOfPlace, useMapReady, useMapStatus, viewAt } from "../src/mgm/map";
import { type Bounds, isMapSrc, type MapAdjust, type MapAspect, mapFromSrc, type MapGroup, type MapMark, type MapPlace, type MapRoute, mapSeconds, type MapSpec, mapToSrc, newMap } from "../src/mgm/mapSrc";
import { ROUTE_BEND, ROUTE_SIZE, ROUTE_WIDTH } from "../src/mgm/mapRoutes";
import { brandAccent, brandAccents, brandDarks, darkInk, withBrand } from "../src/mgm/shared";
import { ColourPicker } from "./ColourPicker";
import { Segmented, Slider } from "./controls";
import { LabelFields } from "./LabelFields";
import { type TlBar, type TlHandle, type TlRow, TimelineView } from "./Timeline";

type AreaRow = { id: string; name: string; kind: string; parent?: string; m: Bounds; continent?: string; subregion?: string };
type MapIndex = { areas: AreaRow[]; places: [string, number, number, string, number][]; viewpoints: [string, string][] };

let indexKept: MapIndex | null = null;
const fetchIndex = async (): Promise<MapIndex> => {
  const r = await fetch("/maps/index.json");
  if (!r.ok) throw new Error(`The server answered ${r.status}`);
  return r.json();
};

/** The names to search. Keeps trying, so they arrive once the server is back. */
const useMapIndex = () => {
  const [index, setIndex] = useState<MapIndex | null>(indexKept);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (indexKept) return;
    let live = true;
    (async () => {
      while (live) {
        try {
          indexKept = await fetchIndex();
          if (live) {
            setIndex(indexKept);
            setFailed(null);
          }
          return;
        } catch (e) {
          if (live) setFailed(e instanceof Error ? e.message : String(e));
          await new Promise((done) => setTimeout(done, 2000));
        }
      }
    })();
    return () => void (live = false);
  }, []);
  return { index, failed };
};

// Light or dark, for the land that shows up on a card of this colour.
const isDark = (hex: string) => {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 110;
};
// Graphics made before cards took any colour: "dark" was this navy, kept so they look the same.
const OLD_CARDS: Record<string, string> = { white: "#ffffff", pale: "#dce6ec", dark: "#000037" }; // leak-check: allow
// Neutrals, then the brand's own dark colours.
export const cardColours = () => withBrand(["#ffffff", "#f3f1ea", "#dce6ec", "#8f9ca6", "#2b3350"], brandDarks().slice(0, 3));
const LAND_COLOURS = ["#ffffff", "#e4e8eb", "#c7d1d6", "#9aa8b0", "#6d7a85", "#4a5568", "#2b3350"];
const lineColours = () => withBrand(["#ffffff", "#c7d1d6", "#6d7a85", "#2b3350"], [darkInk()]);

/** A few colours to hand, and the full picker for anything else. */
export const ColourRow: React.FC<{ value: string | null; colours: string[]; auto?: () => void; autoOn?: boolean; onPick: (hex: string) => void }> = ({ value, colours, auto, autoOn, onPick }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="map-chips">
        {auto && <button className={`chip${autoOn ? " on" : ""}`} onClick={auto}>Automatic</button>}
        {colours.map((c) => (
          <button key={c} className={`map-swatch${!autoOn && value?.toLowerCase() === c ? " on" : ""}`} style={{ background: c }} title={c} onClick={() => onPick(c)} />
        ))}
        <button className={`chip${open ? " on" : ""}`} onClick={() => setOpen(!open)}>Other…</button>
      </div>
      {open && <ColourPicker value={value ?? "#ffffff"} onChange={onPick} />}
    </>
  );
};

// Fixed, as a continent's countries reach far past it (France's territories, Russia).
const FRAME_PRESETS: [string, "world" | Bounds][] = [
  ["World", "world"],
  ["Europe", [-12, 35, 33, 62]],
  ["UK", [-11, 49.6, 3.2, 61]],
  ["Africa", [-19, -36, 53, 38]],
  ["Asia", [40, -10, 150, 55]],
  ["Middle East", [25, 12, 63, 42]],
  ["North America", [-135, 14, -52, 62]],
  ["South America", [-83, -56, -33, 14]],
  ["Oceania", [110, -48, 180, 0]],
];

// For areas: the brand's colours, then white.
const areaColours = () => withBrand(brandAccents().slice(0, 6), ["#ffffff"]);

const pad = ([w, s, e, n]: Bounds, by = 0.12): Bounds => {
  const dx = Math.max((e - w) * by, 0.05);
  const dy = Math.max((n - s) * by, 0.05);
  return [Math.max(-180, w - dx), Math.max(-85, s - dy), Math.min(180, e + dx), Math.min(85, n + dy)];
};
// Roomy enough to see where it is: close-ups much tighter than this run past the data's detail.
const aroundPlace = (lon: number, lat: number): Bounds => {
  const dy = 0.5;
  const dx = dy / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  return [lon - dx, lat - dy, lon + dx, lat + dy];
};
const unionOf = (list: Bounds[]): Bounds => [Math.min(...list.map((b) => b[0])), Math.min(...list.map((b) => b[1])), Math.max(...list.map((b) => b[2])), Math.max(...list.map((b) => b[3]))];

/** Searches countries, nations, regions and provinces, with whole continents for highlights. */
const AreaSearch: React.FC<{ index: MapIndex | null; placeholder: string; wholes?: boolean; towns?: boolean; onPick: (rows: AreaRow[], label: string) => void }> = ({ index, placeholder, wholes, towns, onPick }) => {
  const [q, setQ] = useState("");
  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!index || term.length < 2) return [];
    const out: { label: string; note: string; rows: AreaRow[] }[] = [];
    if (wholes) {
      const countries = index.areas.filter((a) => a.kind === "Country" && a.id !== "ATA");
      const names = new Set(countries.flatMap((c) => [c.continent, c.subregion]).filter(Boolean) as string[]);
      for (const name of names) {
        if (name.toLowerCase().includes(term)) {
          const rows = countries.filter((c) => c.continent === name || c.subregion === name);
          out.push({ label: `All of ${name}`, note: `${rows.length} countries`, rows });
        }
      }
    }
    const rank = (a: AreaRow) => (a.name.toLowerCase().startsWith(term) ? 0 : 1) * 10 + (a.kind === "Country" ? 0 : a.kind === "Nation" ? 1 : a.id.startsWith("G:") ? 2 : 3);
    index.areas
      .filter((a) => a.name.toLowerCase().includes(term))
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 12)
      .forEach((a) => out.push({ label: a.name, note: [a.kind, a.parent].filter(Boolean).join(", "), rows: [a] }));
    if (towns) {
      index.places
        .filter((p) => p[0].toLowerCase().includes(term))
        .slice(0, 6)
        .forEach((p) => out.push({ label: p[0], note: `Town or city, ${p[3]}`, rows: [{ id: `place:${p[0]}`, name: p[0], kind: "Place", m: aroundPlace(p[1], p[2]) }] }));
    }
    return out.sort((a, b) => Number(!a.label.toLowerCase().startsWith(term)) - Number(!b.label.toLowerCase().startsWith(term))).slice(0, 14);
  }, [index, q, wholes, towns]);
  return (
    <div className="map-search">
      <input value={q} placeholder={index ? placeholder : "Loading names…"} disabled={!index} onChange={(e) => setQ(e.target.value)} />
      {results.length > 0 && (
        <ul>
          {results.map((r) => (
            <li key={`${r.label}|${r.note}`}>
              <button onClick={() => (onPick(r.rows, r.label), setQ(""))}>
                {r.label} <span className="muted">{r.note}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const SecondsInput: React.FC<{ label: string; value: number; min?: number; onChange: (v: number) => void }> = ({ label, value, min = 0, onChange }) => (
  <label className="map-seconds">
    {label}
    <input type="number" step={0.1} min={min} value={value} onChange={(e) => onChange(Math.max(min, Number(e.target.value) || 0))} />
    s
  </label>
);

const GroupCard: React.FC<{ group: MapGroup; n: number; index: MapIndex | null; open: boolean; onToggle: () => void; onChange: (patch: Partial<MapGroup>) => void; onRemove: () => void }> = ({ group, n, index, open, onToggle, onChange, onRemove }) => {
  const [picking, setPicking] = useState(false);
  const nameOf = (id: string) => index?.areas.find((a) => a.id === id)?.name ?? id;
  const many = group.areas.length > 8;
  return (
    <div className="map-card">
      <div className="map-card-head">
        <button className="map-swatch" style={{ background: group.colour }} title="Colour" onClick={() => { setPicking(!picking); if (!open) onToggle(); }} />
        <button className="map-view-toggle" aria-expanded={open} onClick={onToggle}>
          <span className="caret">{open ? "▾" : "▸"}</span>
          <strong>{group.areas.length ? nameOf(group.areas[0]) + (group.areas.length > 1 ? ` +${group.areas.length - 1}` : "") : `Highlight ${n}`}</strong>
          {!open && <span className="muted">at {group.at}s</span>}
        </button>
        <button className="map-x" title="Remove" onClick={onRemove}>×</button>
      </div>
      {open && (
      <>
      {picking && <ColourPicker value={group.colour} onChange={(colour) => onChange({ colour })} />}
      <div className="map-chips">
        {many ? (
          <span className="chip-static">
            {group.areas.length} areas <button className="linkish" onClick={() => onChange({ areas: [] })}>Clear</button>
          </span>
        ) : (
          group.areas.map((id) => (
            <span key={id} className="chip-static">
              {nameOf(id)} <button className="map-x" onClick={() => onChange({ areas: group.areas.filter((a) => a !== id) })}>×</button>
            </span>
          ))
        )}
      </div>
      <AreaSearch index={index} wholes placeholder="Add a country, region or continent…" onPick={(rows) => onChange({ areas: [...new Set([...group.areas, ...rows.map((r) => r.id)])] })} />
      <div className="map-times">
        <SecondsInput label="Comes in at" value={group.at} onChange={(at) => onChange({ at })} />
        <SecondsInput label="Takes" value={group.seconds ?? 0.6} min={0.1} onChange={(seconds) => onChange({ seconds })} />
      </div>
      {group.areas.length > 1 && <Segmented value={group.reveal ?? "all"} options={[["all", "All together"], ["country", "Country by country"]]} onChange={(reveal) => onChange({ reveal })} />}
      <label className="check"><input type="checkbox" checked={!!group.outline} onChange={(e) => onChange({ outline: e.target.checked })} /> White outline</label>
      <label className="check"><input type="checkbox" checked={!!group.hatch} onChange={(e) => onChange({ hatch: e.target.checked })} /> Hatched</label>
      <label className="check">
        <input type="checkbox" checked={group.until != null} onChange={(e) => onChange({ until: e.target.checked ? group.at + 3 : null })} /> Fades out
        {group.until != null && <SecondsInput label=" at" value={group.until} onChange={(until) => onChange({ until })} />}
      </label>
      </>
      )}
    </div>
  );
};

const round1 = (v: number) => Math.round(v * 10) / 10;

const TRAVELLERS: [NonNullable<MapRoute["traveller"]>, string][] = [["plane", "Plane"], ["ship", "Ship"], ["train", "Train"], ["car", "Car"], ["dot", "Dot"], ["arrow", "Arrow"], ["none", "Nothing"]];
const routeColours = () => withBrand(["#ffffff"], [...brandAccents().slice(0, 4), darkInk()]);

/** A place from a search's pick: a town's own spot, or the middle of an area. */
const placeOfRow = (row: AreaRow, label: string): MapPlace => {
  const [w, s, e, n] = row.m;
  return { lon: Math.round(((w + e) / 2) * 10000) / 10000, lat: Math.round(((s + n) / 2) * 10000) / 10000, name: label };
};

/** One end of a route: its name, a search to change it, and picking it on the map. */
const RouteEnd: React.FC<{ label: string; place?: MapPlace; index: MapIndex | null; picking: boolean; onPick: (p: MapPlace) => void; onPickOnMap: () => void }> = ({ label, place, index, picking, onPick, onPickOnMap }) => (
  <div className="map-route-end">
    <label>
      {label}: <strong>{place?.name ?? (place ? "A place" : "…")}</strong>
    </label>
    <AreaSearch index={index} towns placeholder="Search towns, cities, countries…" onPick={(rows, name) => rows[0] && onPick(placeOfRow(rows[0], name))} />
    <button className={picking ? "on" : ""} onClick={onPickOnMap}>{picking ? "Click the map… (cancel)" : "Pick on the map"}</button>
  </div>
);

const RouteCard: React.FC<{
  route: MapRoute;
  n: number;
  index: MapIndex | null;
  open: boolean;
  picking: "from" | "to" | null;
  onToggle: () => void;
  onChange: (patch: Partial<MapRoute>) => void;
  onRemove: () => void;
  onPickOnMap: (end: "from" | "to") => void;
  onPinEnds: () => void;
}> = ({ route: r, n, index, open, picking, onToggle, onChange, onRemove, onPickOnMap, onPinEnds }) => {
  const colour = r.colour ?? "#ffffff";
  const kind = r.traveller ?? "plane";
  return (
    <div className="map-card">
      <div className="map-card-head">
        <span className="map-swatch" style={{ background: colour }} />
        <button className="map-view-toggle" aria-expanded={open} onClick={onToggle}>
          <span className="caret">{open ? "▾" : "▸"}</span>
          <strong>{r.from.name ?? `Route ${n}`} → {r.to.name ?? "…"}</strong>
          {!open && <span className="muted">{TRAVELLERS.find(([v]) => v === kind)?.[1]} · at {r.at}s</span>}
        </button>
        <button className="map-x" title="Remove" onClick={onRemove}>×</button>
      </div>
      {open && (
        <>
          <RouteEnd label="From" place={r.from} index={index} picking={picking === "from"} onPick={(from) => onChange({ from })} onPickOnMap={() => onPickOnMap("from")} />
          <RouteEnd label="To" place={r.to} index={index} picking={picking === "to"} onPick={(to) => onChange({ to })} onPickOnMap={() => onPickOnMap("to")} />
          <label>What travels</label>
          <div className="map-chips">
            {TRAVELLERS.map(([v, name]) => (
              <button key={v} className={`chip${kind === v ? " on" : ""}`} onClick={() => onChange({ traveller: v })}>{name}</button>
            ))}
          </div>
          <label>Path</label>
          <Segmented value={r.path ?? "curve"} options={[["curve", "Curved"], ["straight", "Straight"], ["great", "Great circle"]]} onChange={(path) => onChange({ path })} />
          {(r.path ?? "curve") === "curve" && (
            <Slider label="Bend" value={r.bend ?? ROUTE_BEND} min={-0.5} max={0.5} step={0.02} fmt={(v) => (v === 0 ? "None" : `${Math.round(Math.abs(v) * 100)}% ${v > 0 ? "north" : "south"}`)} onChange={(bend) => onChange({ bend })} />
          )}
          {r.path === "great" && <p className="hint">The real shortest path round the globe: it curves on the map, more the further it goes.</p>}
          <label>Line</label>
          <Segmented value={r.line ?? "dashed"} options={[["solid", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"], ["none", "None"]]} onChange={(line) => onChange({ line })} />
          {(r.line ?? "dashed") !== "none" && (
            <>
              <label>Line colour</label>
              <ColourRow value={colour} colours={routeColours()} onPick={(c) => onChange({ colour: c })} />
              <Slider label="Line thickness" value={r.width ?? ROUTE_WIDTH} min={1} max={14} step={0.5} fmt={(v) => `${v} px`} onChange={(width) => onChange({ width })} />
              <label className="check"><input type="checkbox" checked={r.stays !== false} onChange={(e) => onChange({ stays: e.target.checked ? undefined : false })} /> The line stays once it's there</label>
            </>
          )}
          {kind !== "none" && (
            <>
              <label>{TRAVELLERS.find(([v]) => v === kind)?.[1]} colour</label>
              <ColourRow value={r.travellerColour ?? colour} colours={routeColours()} auto={() => onChange({ travellerColour: undefined })} autoOn={!r.travellerColour} onPick={(travellerColour) => onChange({ travellerColour })} />
              <Slider label="Size" value={r.size ?? ROUTE_SIZE} min={16} max={160} step={2} fmt={(v) => `${v} px`} onChange={(size) => onChange({ size })} />
              <label className="check"><input type="checkbox" checked={!!r.parks} onChange={(e) => onChange({ parks: e.target.checked || undefined })} /> Stays at the end (rather than fading)</label>
            </>
          )}
          <div className="map-times">
            <SecondsInput label="Sets off at" value={r.at} onChange={(at) => onChange({ at })} />
            <SecondsInput label="Takes" value={r.seconds} min={0.2} onChange={(seconds) => onChange({ seconds })} />
          </div>
          <label className="check"><input type="checkbox" checked={r.ease !== false} onChange={(e) => onChange({ ease: e.target.checked ? undefined : false })} /> Speeds up and slows down (else one speed)</label>
          <label className="check">
            <input type="checkbox" checked={r.until != null} onChange={(e) => onChange({ until: e.target.checked ? round1(r.at + r.seconds + 2) : null })} /> Fades out
            {r.until != null && <SecondsInput label=" at" value={r.until} onChange={(until) => onChange({ until })} />}
          </label>
          <button onClick={onPinEnds} title="Adds a pin with its name at each end, timed to the route">Pin both ends</button>
        </>
      )}
    </div>
  );
};

/** A bar's or marker's drag along the timeline. */
/** One heading in the side column, folding what's under it. */
const MapFold: React.FC<{ title: string; note?: string; open: boolean; onToggle: () => void; children: React.ReactNode }> = ({ title, note, open, onToggle, children }) => (
  <section className={`map-fold${open ? " open" : ""}`}>
    <button className="map-fold-head" aria-expanded={open} onClick={onToggle}>
      <span className="caret">{open ? "▾" : "▸"}</span>
      <h3>{title}</h3>
      {note && <span className="muted">{note}</span>}
    </button>
    {open && <div className="map-fold-body">{children}</div>}
  </section>
);

/**
 * Everything's timing, under the map, as rows of bars. Drag a marker to change a start or an
 * end, and inside a bar to move the whole thing; the map shows that moment as it goes.
 */
const mapTimelineRows = (
  spec: MapSpec,
  span: number,
  nameOf: (id: string) => string,
  setShot: (i: number, p: Partial<MapSpec["shots"][number]>) => void,
  setGroup: (i: number, p: Partial<MapGroup>) => void,
  setMark: (i: number, p: Partial<MapMark>) => void,
  setRoute: (i: number, p: Partial<MapRoute>) => void,
): TlRow[] => {
  const rows: TlRow[] = [];
  if (spec.shots.length > 1) {
    const bars: TlBar[] = [];
    const handles: TlHandle[] = [];
    spec.shots.forEach((s, i) => {
      if (i === 0) return;
      const takes = s.move ?? 2;
      const from = s.at - takes;
      const floor = spec.shots[i - 1].at;
      const ceiling = spec.shots[i + 1] ? spec.shots[i + 1].at - (spec.shots[i + 1].move ?? 2) : Infinity;
      bars.push({
        key: `v${i}`,
        from,
        to: s.at,
        colour: "var(--accent)",
        label: s.name,
        title: `Camera moves to ${s.name ?? `view ${i + 1}`}. Drag to move it`,
        begin: () => (dt) => setShot(i, { at: round1(Math.max(floor + takes, Math.min(ceiling, s.at + dt))) }),
      });
      handles.push({
        key: `v${i}s`,
        at: from,
        title: "When the camera sets off",
        begin: () => (dt) => setShot(i, { move: round1(s.at - Math.max(floor, Math.min(s.at - 0.1, from + dt))) }),
      });
      handles.push({
        key: `v${i}e`,
        at: s.at,
        title: "When the camera arrives",
        begin: () => (dt) => {
          const at = round1(Math.max(from + 0.1, Math.min(ceiling, s.at + dt)));
          setShot(i, { at, move: round1(at - from) });
        },
      });
    });
    rows.push({ key: "views", name: "Views", bars, handles });
  }
  spec.groups.forEach((g, i) => {
    const takes = g.seconds ?? 0.6;
    const ends = g.at + takes;
    const to = g.until ?? span;
    rows.push({
      key: `g${i}`,
      name: g.areas.length ? nameOf(g.areas[0]) + (g.areas.length > 1 ? ` +${g.areas.length - 1}` : "") : `Highlight ${i + 1}`,
      title: g.areas.map(nameOf).join(", "),
      bars: [
        {
          key: "stays",
          from: g.at,
          to,
          colour: g.colour,
          opacity: 0.35,
          title: "Drag to move it",
          begin: () => (dt) => {
            const d = Math.max(-g.at, dt);
            setGroup(i, { at: round1(g.at + d), ...(g.until != null ? { until: round1(g.until + d) } : {}) });
          },
        },
        { key: "in", from: g.at, to: ends, colour: g.colour },
      ],
      handles: [
        {
          key: "s",
          at: g.at,
          title: "When it starts to come in",
          begin: () => (dt) => {
            const at = round1(Math.max(0, Math.min(ends - 0.1, g.at + dt)));
            setGroup(i, { at, seconds: round1(ends - at) });
          },
        },
        { key: "e", at: ends, title: "When it's fully in", begin: () => (dt) => setGroup(i, { seconds: round1(Math.max(0.1, takes + dt)) }) },
        ...(g.until != null
          ? [{ key: "o", at: g.until, className: "out", title: "When it fades out", begin: () => (dt: number) => setGroup(i, { until: round1(Math.max(ends, g.until! + dt)) }) }]
          : []),
      ],
    });
  });
  spec.marks.forEach((m, i) => {
    rows.push({
      key: `m${i}`,
      name: m.text || `Pin ${i + 1}`,
      title: m.text,
      bars: [
        {
          key: "stays",
          from: m.at,
          to: m.until ?? span,
          colour: "#fff",
          opacity: 0.25,
          title: "Drag to move it",
          begin: () => (dt) => {
            const d = Math.max(-m.at, dt);
            setMark(i, { at: round1(m.at + d), ...(m.until != null ? { until: round1(m.until + d) } : {}) });
          },
        },
      ],
      handles: [
        { key: "s", at: m.at, title: "When it comes in", begin: () => (dt) => setMark(i, { at: round1(Math.max(0, Math.min(m.until ?? Infinity, m.at + dt))) }) },
        ...(m.until != null
          ? [{ key: "o", at: m.until, className: "out", title: "When it fades out", begin: () => (dt: number) => setMark(i, { until: round1(Math.max(m.at, m.until! + dt)) }) }]
          : []),
      ],
    });
  });
  (spec.routes ?? []).forEach((r, i) => {
    const arrives = r.at + r.seconds;
    const colour = r.colour ?? "#ffffff";
    rows.push({
      key: `r${i}`,
      name: `${r.from.name ?? "Route"} → ${r.to.name ?? ""}`,
      bars: [
        { key: "stays", from: r.at, to: r.until ?? span, colour, opacity: 0.25, title: "Drag to move it", begin: () => (dt) => {
          const d = Math.max(-r.at, dt);
          setRoute(i, { at: round1(r.at + d), ...(r.until != null ? { until: round1(r.until + d) } : {}) });
        } },
        { key: "go", from: r.at, to: arrives, colour, title: "Travelling. Drag to move it", begin: () => (dt) => {
          const d = Math.max(-r.at, dt);
          setRoute(i, { at: round1(r.at + d), ...(r.until != null ? { until: round1(r.until + d) } : {}) });
        } },
      ],
      handles: [
        { key: "s", at: r.at, title: "When it sets off", begin: () => (dt) => {
          const at = round1(Math.max(0, Math.min(arrives - 0.2, r.at + dt)));
          setRoute(i, { at, seconds: round1(arrives - at) });
        } },
        { key: "e", at: arrives, title: "When it arrives", begin: () => (dt) => setRoute(i, { seconds: round1(Math.max(0.2, r.seconds + dt)) }) },
        ...(r.until != null
          ? [{ key: "o", at: r.until, className: "out", title: "When it fades out", begin: () => (dt: number) => setRoute(i, { until: round1(Math.max(arrives, r.until! + dt)) }) }]
          : []),
      ],
    });
  });
  return rows;
};

export const MapEditor: React.FC<{ initial: MapSpec; onDone: (spec: MapSpec) => void; onClose: () => void }> = ({ initial, onDone, onClose }) => {
  const [spec, setSpec] = useState<MapSpec>(initial);
  const patch = (p: Partial<MapSpec>) => setSpec((s) => ({ ...s, ...p }));
  const { index, failed } = useMapIndex();
  const { ready, problem } = useMapStatus("", spec);
  const card = !spec.sea || spec.sea === "none" ? null : (OLD_CARDS[spec.sea] ?? spec.sea);
  // The land is left alone unless it wouldn't show up on this card.
  const setCard = (colour: string) => {
    const l = landOf(spec);
    const lum = (hex: string) => {
      const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
      return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    };
    const shown = lum(l.fill) * l.opacity + lum(colour) * (1 - l.opacity);
    const lost = Math.abs(shown - lum(colour)) < 30;
    patch({ sea: colour, ...(lost ? (isDark(colour) ? { land: "#ffffff", landOpacity: 0.28 } : { land: "#c7d1d6", landOpacity: 1 }) : {}) });
  };
  const [openMark, setOpenMark] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [placeQ, setPlaceQ] = useState("");
  // One view open at a time, as a long list of them is mostly the same buttons.
  const [openShot, setOpenShot] = useState(initial.shots.length - 1);
  const total = Math.max(1, Math.ceil(mapSeconds(spec) + 1));
  const span = Math.max(6, Math.ceil(mapSeconds(spec) + 3));
  // What's open in the side column.
  const [folds, setFolds] = useState({ views: true, highlights: true, pins: true, routes: true, borders: false, look: false });
  const fold = (id: keyof typeof folds) => ({ open: folds[id], onToggle: () => setFolds((f) => ({ ...f, [id]: !f[id] })) });
  const [openGroup, setOpenGroup] = useState(0);
  const [openRoute, setOpenRoute] = useState(0);
  // A route being added (its ends so far), and which route end is being picked on the map.
  const [draft, setDraft] = useState<{ from?: MapPlace; to?: MapPlace } | null>(null);
  const [pickEnd, setPickEnd] = useState<{ route: number | "draft"; end: "from" | "to" } | null>(null);
  // Looking closer changes what's on screen here, not the view. Placing a pin starts it.
  const [look, setLook] = useState<MapAdjust | null>(null);
  const [lookFor, setLookFor] = useState(0);
  const [trimming, setTrimming] = useState(false);
  const trim = spec.trim ?? { t: 0, r: 0, b: 0, l: 0 };
  // Drags one edge, keeping at least a tenth of the map each way.
  const dragTrim = (edge: "t" | "r" | "b" | "l") => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const start = spec.trim ?? { t: 0, r: 0, b: 0, l: 0 };
    const opposite = { t: start.b, b: start.t, l: start.r, r: start.l }[edge];
    const move = (ev: PointerEvent) => {
      const r = canvasRef.current!.getBoundingClientRect();
      const x = (ev.clientX - r.left) / r.width;
      const y = (ev.clientY - r.top) / r.height;
      const v = { t: y, b: 1 - y, l: x, r: 1 - x }[edge];
      const next = { ...start, [edge]: Math.round(Math.min(Math.max(0, v), 0.9 - opposite) * 1000) / 1000 };
      patch({ trim: next.t || next.r || next.b || next.l ? next : null });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const secondsNow = useRef(seconds);
  secondsNow.current = seconds;
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const next = secondsNow.current + (now - last) / 1000;
      last = now;
      if (next >= total) {
        setSeconds(total);
        setPlaying(false);
        return;
      }
      setSeconds(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);

  const shape = { "16:9": 16 / 9, "4:3": 4 / 3, "1:1": 1, "3:4": 3 / 4 }[spec.aspect ?? "16:9"];
  // Drawn as it would be on a full-screen slide, then scaled to fit here.
  const W = shape >= 1 ? 1600 : 1000;
  const H = Math.round(W / shape);

  const setShot = (i: number, p: Partial<MapSpec["shots"][number]>) => patch({ shots: spec.shots.map((s, k) => (k === i ? { ...s, ...p } : s)) });
  // Choosing a framing starts afresh from it.
  const frameShot = (i: number, frame: MapSpec["shots"][number]["frame"], name: string) => {
    setShot(i, { frame, name, adjust: undefined });
    setSeconds(spec.shots[i].at);
    setLook(null);
  };
  const shown: MapSpec = look ? { ...spec, shots: spec.shots.map((s, k) => (k === lookFor ? { ...s, adjust: look } : s)) } : spec;

  const startLook = () => {
    const i = viewAt(spec.shots, seconds);
    setPlaying(false);
    setLookFor(i);
    setSeconds(spec.shots[i].at);
    setLook(spec.shots[i].adjust ?? {});
  };
  // Zooming and dragging apply to the view on screen, or to the closer look if there is one.
  const applyToView = (make: (shot: MapSpec["shots"][number]) => MapAdjust) => {
    if (look) return setLook(make(shown.shots[lookFor]));
    const i = viewAt(spec.shots, seconds);
    setPlaying(false);
    setOpenShot(i);
    setSeconds(spec.shots[i].at);
    setShot(i, { adjust: make(spec.shots[i]) });
  };
  const applyRef = useRef(applyToView);
  applyRef.current = applyToView;
  const canvasRef = useRef<HTMLDivElement>(null);
  const sizeRef = useRef({ W, H });
  sizeRef.current = { W, H };
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const { W: w, H: h } = sizeRef.current;
      const x = ((e.clientX - r.left) / r.width) * w;
      const y = ((e.clientY - r.top) / r.height) * h;
      const factor = Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.004);
      applyRef.current((shot) => adjustZoomed(shot, factor, x, y, w, h));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const toMap = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H] as const;
  };

  // Dragging the map moves it; a click without a drag places a pin, if that's what's on.
  const downOnMap = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    let [lastX, lastY] = toMap(e);
    const [startX, startY] = [lastX, lastY];
    let moved = false;
    const move = (ev: PointerEvent) => {
      const [x, y] = toMap(ev);
      if (!moved && Math.hypot(x - startX, y - startY) < 6) return;
      moved = true;
      applyRef.current((shot) => adjustPanned(shot, x - lastX, y - lastY, W, H));
      [lastX, lastY] = [x, y];
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!moved && pinningRef.current) placeRef.current(...toMap(ev));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // A pin's dot moves the place; its box moves only where the words sit.
  const downOnMark = (i: number, part: "dot" | "box", e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.button !== 0) return;
    const m = spec.marks[i];
    const [px, py] = toMap(e);
    const at0 = pointOfPlace(shown, seconds, W, H, m.lon, m.lat);
    if (!at0) return;
    const [ox, oy] = markOffset(m, spec.labelScale ?? 1);
    const grab = [px - (at0[0] + ox), py - (at0[1] + oy)];
    const move = (ev: PointerEvent) => {
      const [x, y] = toMap(ev);
      if (part === "box") {
        setMark(i, { offset: [Math.round(x - at0[0] - grab[0]), Math.round(y - at0[1] - grab[1])] });
        return;
      }
      const place = placeAtPoint(shown, seconds, W, H, x, y);
      if (!place) return setNote("The camera is moving at this moment. Go to a moment when it's still, then drag the pin.");
      setNote(null);
      setMark(i, { lon: Math.round(place[0] * 10000) / 10000, lat: Math.round(place[1] * 10000) / 10000 });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const allHighlights = () => (index ? spec.groups.flatMap((g) => g.areas).map((id) => index.areas.find((a) => a.id === id)?.m).filter((m): m is Bounds => !!m) : []);
  const addShot = () => {
    const at = spec.shots.length ? spec.shots[spec.shots.length - 1].at + 3 : 0;
    const next = [...spec.shots, { frame: spec.shots[spec.shots.length - 1]?.frame ?? ("world" as const), at, move: 2, name: spec.shots[spec.shots.length - 1]?.name }];
    patch({ shots: next });
    setOpenShot(next.length - 1);
    setSeconds(at);
  };
  const addGroup = () => {
    const at = spec.groups.length ? spec.groups[spec.groups.length - 1].at + 1.5 : 0.5;
    patch({ groups: [...spec.groups, { areas: [], colour: areaColours()[spec.groups.length % areaColours().length], at, seconds: 0.6 }] });
  };
  const setGroup = (i: number, p: Partial<MapGroup>) => patch({ groups: spec.groups.map((g, k) => (k === i ? { ...g, ...p } : g)) });
  const setMark = (i: number, p: Partial<MapMark>) => patch({ marks: spec.marks.map((m, k) => (k === i ? { ...m, ...p } : m)) });
  const routes = spec.routes ?? [];
  const setRoute = (i: number, p: Partial<MapRoute>) => patch({ routes: routes.map((r, k) => (k === i ? { ...r, ...p } : r)) });
  // A new route looks like the one before, and sets off once everything else has happened.
  const addRoute = (from: MapPlace, to: MapPlace) => {
    const before = routes[routes.length - 1];
    const look: Partial<MapRoute> = before
      ? { path: before.path, bend: before.bend, traveller: before.traveller, line: before.line, stays: before.stays, parks: before.parks, colour: before.colour, travellerColour: before.travellerColour, width: before.width, size: before.size, ease: before.ease }
      : { colour: brandAccent(), travellerColour: "#ffffff" };
    const at = round1(Math.max(lastView(), ...routes.map((r) => r.at + r.seconds)) + (routes.length ? 0.5 : 1));
    patch({ routes: [...routes, { from, to, at, seconds: 3, ...look }] });
    setOpenRoute(routes.length);
    setDraft(null);
    setSeconds(at + 1.5);
  };
  const setDraftEnd = (end: "from" | "to", place: MapPlace) => {
    const next = { ...draft, [end]: place };
    if (next.from && next.to) addRoute(next.from, next.to);
    else setDraft(next);
  };
  const pinEnds = (r: MapRoute) => {
    const before = spec.marks[spec.marks.length - 1];
    const look = before ? { look: before.look, colour: before.colour, rounded: before.rounded, lineEnd: before.lineEnd, enter: before.enter, bend: before.bend, textSize: before.textSize } : { look: "accent" as const, colour: brandAccent() };
    const pin = (p: MapPlace, at: number): MapMark => ({ lon: p.lon, lat: p.lat, text: p.name ?? "", at: round1(Math.max(0, at)), style: "pin", ...look });
    patch({ marks: [...spec.marks, pin(r.from, r.at - 0.4), pin(r.to, r.at + r.seconds - 0.2)] });
  };
  // Clicked on the map, it's already in at this moment, so it shows where it was put. From a
  // search, it comes in once the camera has reached the last view.
  const addMark = (lon: number, lat: number, text: string, at: number) => {
    // Looks like the one before, so a map's labels match. The first has the accent bar.
    const before = spec.marks[spec.marks.length - 1];
    const look = before ? { look: before.look, colour: before.colour, rounded: before.rounded, lineEnd: before.lineEnd, enter: before.enter, bend: before.bend, textSize: before.textSize } : { look: "accent" as const, colour: brandAccent() };
    patch({ marks: [...spec.marks, { lon, lat, text, at: Math.max(0, Math.round(at * 10) / 10), style: "pin", ...look }] });
    setOpenMark(spec.marks.length);
    setSeconds(Math.max(seconds, at + 0.4));
  };
  const lastView = () => spec.shots[spec.shots.length - 1]?.at ?? 0;
  const zoomToMark = (m: MapMark) => {
    // Follows whatever else is already happening, so the pin is seen before the camera goes.
    const at = Math.ceil(Math.max(lastView(), m.at + 0.4)) + 3;
    patch({ shots: [...spec.shots, { frame: aroundPlace(m.lon, m.lat), at, move: 2.5, name: m.text || "Pin" }] });
    setOpenShot(spec.shots.length);
    setSeconds(at);
  };

  const places = useMemo(() => {
    const term = placeQ.trim().toLowerCase();
    if (!index || term.length < 2) return [];
    return index.places.filter((p) => p[0].toLowerCase().includes(term)).slice(0, 8);
  }, [index, placeQ]);

  const placeRef = useRef((_x: number, _y: number) => {});
  placeRef.current = (x, y) => {
    const at = placeAtPoint(shown, seconds, W, H, x, y);
    if (!at) return setNote("The camera is moving at this moment. Go to a moment when it's still, then click the map.");
    setNote(null);
    if (pickEnd) {
      // Named after the nearest town in the list, if one's close.
      const near = (index?.places ?? [])
        .map((p) => ({ name: p[0], d: Math.hypot((p[1] - at[0]) * Math.cos((at[1] * Math.PI) / 180), p[2] - at[1]) }))
        .sort((a, b) => a.d - b.d)[0];
      const place: MapPlace = { lon: Math.round(at[0] * 10000) / 10000, lat: Math.round(at[1] * 10000) / 10000, name: near && near.d < 0.6 ? near.name : "A place" };
      if (pickEnd.route === "draft") setDraftEnd(pickEnd.end, place);
      else setRoute(pickEnd.route, { [pickEnd.end]: place });
      setPickEnd(null);
      setPinning(false);
      setLook(null);
      return;
    }
    addMark(Math.round(at[0] * 10000) / 10000, Math.round(at[1] * 10000) / 10000, "Label", seconds - 0.4);
    setPinning(false);
    setLook(null);
  };
  const pickOnMap = (route: number | "draft", end: "from" | "to") => {
    if (pickEnd && pickEnd.route === route && pickEnd.end === end) {
      setPickEnd(null);
      setPinning(false);
      setLook(null);
      return;
    }
    setPickEnd({ route, end });
    setPinning(true);
    startLook();
  };
  const pinningRef = useRef(pinning);
  pinningRef.current = pinning;

  return (
    <div className="modal">
      <div className="modal-body map-editor">
        <div className="editor-head">
          <h2>Map</h2>
          <span className="map-head-buttons">
            <button onClick={onClose}>Cancel</button>
            <button className="primary" disabled={!spec.shots.length} onClick={() => onDone(spec)}>Done</button>
          </span>
        </div>
        {(failed || problem) && (
          <p className="hint warn">
            Can't reach the app ({failed ?? problem}). It has probably stopped: start it again and this window will reload itself. A map you haven't clicked Done on will need doing again.
          </p>
        )}
        <div className="map-main">
          <div className="map-side">
            <MapFold title="Views" note={folds.views ? undefined : String(spec.shots.length)} {...fold("views")}>
            {spec.shots.map((shot, i) => (
              <div key={i} className="map-card">
                <div className="map-card-head">
                  <button className="map-view-toggle" aria-expanded={i === openShot} onClick={() => (setOpenShot(i), setPlaying(false), setLook(null), setSeconds(shot.at))}>
                    <span className="caret">{i === openShot ? "▾" : "▸"}</span>
                    <strong>{i + 1}. {shot.name ?? (shot.frame === "world" ? "World" : "Custom")}</strong>
                    {i !== openShot && i > 0 && <span className="muted">at {shot.at}s</span>}
                  </button>
                  {spec.shots.length > 1 && <button className="map-x" title="Remove" onClick={() => (patch({ shots: spec.shots.filter((_, k) => k !== i) }), setOpenShot(Math.max(0, i - 1)))}>×</button>}
                </div>
                {i === openShot && (
                <>
                <div className="map-chips">
                  {FRAME_PRESETS.map(([name, frame]) => (
                    <button key={name} className="chip" onClick={() => frameShot(i, frame, name)}>{name}</button>
                  ))}
                  {spec.groups.some((g) => g.areas.length) && (
                    <button className="chip" onClick={() => { const list = allHighlights(); if (list.length) frameShot(i, pad(unionOf(list)), "Fit to highlights"); }}>Fit to highlights</button>
                  )}
                </div>
                <AreaSearch index={index} towns placeholder="Or frame a country, region or town…" onPick={(rows, label) => frameShot(i, pad(unionOf(rows.map((r) => r.m))), label)} />
                <div className="map-nudges">
                  {([["←", "Move west", 120, 0], ["→", "Move east", -120, 0], ["↑", "Move north", 0, 90], ["↓", "Move south", 0, -90]] as const).map(([sign, title, dx, dy]) => (
                    <button key={title} title={title} onClick={() => (setSeconds(shot.at), setShot(i, { adjust: adjustPanned(shot, dx, dy, W, H) }))}>{sign}</button>
                  ))}
                  <button title="Closer" onClick={() => (setSeconds(shot.at), setShot(i, { adjust: adjustZoomed(shot, 1.15, W / 2, H / 2, W, H) }))}>+</button>
                  <button title="Further out" onClick={() => (setSeconds(shot.at), setShot(i, { adjust: adjustZoomed(shot, 1 / 1.15, W / 2, H / 2, W, H) }))}>−</button>
                  {shot.adjust && <button title="Back to how this view was framed" onClick={() => setShot(i, { adjust: undefined })}>Reset</button>}
                </div>
                {i > 0 && (
                  <div className="map-times">
                    <SecondsInput label="Arrives at" value={shot.at} onChange={(at) => setShot(i, { at })} />
                    <SecondsInput label="Takes" value={shot.move ?? 2} min={0.1} onChange={(move) => setShot(i, { move })} />
                  </div>
                )}
                </>
                )}
              </div>
            ))}
            <button onClick={addShot}>Add a view (zoom or move to it)</button>
            </MapFold>

            <MapFold title="Highlights" note={folds.highlights ? undefined : String(spec.groups.length)} {...fold("highlights")}>
            {spec.groups.map((g, i) => (
              <GroupCard key={i} group={g} n={i + 1} index={index} open={openGroup === i} onToggle={() => setOpenGroup(openGroup === i ? -1 : i)} onChange={(p) => setGroup(i, p)} onRemove={() => patch({ groups: spec.groups.filter((_, k) => k !== i) })} />
            ))}
            <button onClick={() => (addGroup(), setOpenGroup(spec.groups.length))}>Add a highlight</button>
            <label>Everything else</label>
            <Segmented value={spec.others ?? "shown"} options={[["shown", "Shown"], ["dim", "Dimmed"], ["hidden", "Hidden"]]} onChange={(others) => patch({ others })} />
            </MapFold>

            <MapFold title="Pins and labels" note={folds.pins ? undefined : String(spec.marks.length)} {...fold("pins")}>
            {spec.marks.map((m, i) => (
              <div key={i} className="map-card">
                <div className="map-card-head">
                  <button className="map-view-toggle" aria-expanded={i === openMark} onClick={() => setOpenMark(i === openMark ? -1 : i)}>
                    <span className="caret">{i === openMark ? "▾" : "▸"}</span>
                    <strong>{m.text || `Pin ${i + 1}`}</strong>
                    {i !== openMark && <span className="muted">at {m.at}s</span>}
                  </button>
                  <button className="map-x" title="Remove" onClick={() => patch({ marks: spec.marks.filter((_, k) => k !== i) })}>×</button>
                </div>
                {i === openMark && (
                  <>
                    <input value={m.text} placeholder="Words (a pin can have none)" onChange={(e) => setMark(i, { text: e.target.value })} />
                    <Segmented value={m.style} options={[["pin", "With a line to the place"], ["label", "On the place"]]} onChange={(style) => setMark(i, { style })} />
                    <Slider label="Text size" value={m.textSize ?? 34} min={20} max={80} step={2} fmt={(v) => `${v} px`} onChange={(textSize) => setMark(i, { textSize })} />
                    <LabelFields label={m} fallback="#FFFFFF" showLineEnd={m.style === "pin"} onChange={(p) => setMark(i, p)} />
                    <div className="map-times">
                      <SecondsInput label="Comes in at" value={m.at} onChange={(at) => setMark(i, { at })} />
                    </div>
                    <button onClick={() => zoomToMark(m)}>Zoom to this pin</button>
                    {m.offset && <button onClick={() => setMark(i, { offset: undefined })}>Put the words back</button>}
                    <label className="check">
                      <input type="checkbox" checked={m.until != null} onChange={(e) => setMark(i, { until: e.target.checked ? m.at + 3 : null })} /> Fades out
                      {m.until != null && <SecondsInput label=" at" value={m.until} onChange={(until) => setMark(i, { until })} />}
                    </label>
                  </>
                )}
              </div>
            ))}
            <div className="map-search">
              <input value={placeQ} placeholder={index ? "Add a pin: search towns and cities…" : "Loading names…"} disabled={!index} onChange={(e) => setPlaceQ(e.target.value)} />
              {places.length > 0 && (
                <ul>
                  {places.map((p) => (
                    <li key={`${p[0]}|${p[1]}|${p[2]}`}>
                      <button onClick={() => (addMark(p[1], p[2], p[0], lastView()), setPlaceQ(""))}>{p[0]} <span className="muted">{p[3]}</span></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button className={pinning && !pickEnd ? "on" : ""} onClick={() => { if (pinning) { setPinning(false); setPickEnd(null); setLook(null); } else { setPinning(true); startLook(); } }}>{pinning && !pickEnd ? "Cancel adding a pin" : "Add a pin by clicking the map"}</button>
            {pinning && !pickEnd && <p className="hint">Scroll and drag to get close, then click the exact spot. The view goes back afterwards.</p>}
            </MapFold>

            <MapFold title="Routes" note={folds.routes ? undefined : String(routes.length)} {...fold("routes")}>
            {routes.map((r, i) => (
              <RouteCard
                key={i}
                route={r}
                n={i + 1}
                index={index}
                open={openRoute === i}
                picking={pickEnd?.route === i ? pickEnd.end : null}
                onToggle={() => setOpenRoute(openRoute === i ? -1 : i)}
                onChange={(p) => setRoute(i, p)}
                onRemove={() => patch({ routes: routes.filter((_, k) => k !== i) })}
                onPickOnMap={(end) => pickOnMap(i, end)}
                onPinEnds={() => pinEnds(r)}
              />
            ))}
            {draft ? (
              <div className="map-card">
                <div className="map-card-head">
                  <strong>New route</strong>
                  <button className="map-x" title="Cancel" onClick={() => (setDraft(null), setPickEnd(null), setPinning(false), setLook(null))}>×</button>
                </div>
                {routes.length > 0 && !draft.from && (
                  <button onClick={() => setDraftEnd("from", routes[routes.length - 1].to)}>Start from the last one's end ({routes[routes.length - 1].to.name ?? "a place"})</button>
                )}
                <RouteEnd label="From" place={draft.from} index={index} picking={pickEnd?.route === "draft" && pickEnd.end === "from"} onPick={(p) => setDraftEnd("from", p)} onPickOnMap={() => pickOnMap("draft", "from")} />
                <RouteEnd label="To" place={draft.to} index={index} picking={pickEnd?.route === "draft" && pickEnd.end === "to"} onPick={(p) => setDraftEnd("to", p)} onPickOnMap={() => pickOnMap("draft", "to")} />
              </div>
            ) : (
              <button onClick={() => setDraft({})}>Add a route</button>
            )}
            {pickEnd && <p className="hint">Scroll and drag to get close, then click the place. The view goes back afterwards.</p>}
            </MapFold>

            <MapFold title="Borders" {...fold("borders")}>
            <select value={spec.borders ?? ""} onChange={(e) => patch({ borders: e.target.value || undefined })}>
              <option value="">United Kingdom (normal)</option>
              {(index?.viewpoints ?? []).map(([code, name]) => (
                <option key={code} value={code}>{code === "ground" ? name : `${name}'s view`}</option>
              ))}
            </select>
            <p className="hint">Boundaries are from Natural Earth and are for illustration. For a course on a disputed border, check the version with the lecturer.</p>
            </MapFold>

            <MapFold title="Look" {...fold("look")}>
            <label>Shape</label>
            <Segmented value={spec.aspect ?? "16:9"} options={[["16:9", "Wide"], ["4:3", "4:3"], ["1:1", "Square"], ["3:4", "Tall"]]} onChange={(aspect: MapAspect) => patch({ aspect })} />
            <label>On the background</label>
            <Segmented value={card ? "card" : "blend"} options={[["blend", "Blend in, soft edges"], ["card", "Card with a shadow"]]} onChange={(v) => (v === "card" ? setCard(card ?? "#ffffff") : patch({ sea: "none" }))} />
            {card && (
              <>
                <label>Card colour</label>
                <ColourRow value={card} colours={cardColours()} onPick={setCard} />
              </>
            )}
            <label>Land colour</label>
            <ColourRow value={landOf(spec).fill} colours={LAND_COLOURS} onPick={(land) => patch({ land, landOpacity: landOf(spec).opacity })} />
            <Slider label="Land strength" value={landOf(spec).opacity} min={0.1} max={1} step={0.02} fmt={(v) => (v === 1 ? "Solid" : `${Math.round(v * 100)}%`)} onChange={(landOpacity) => patch({ land: landOf(spec).fill, landOpacity })} />
            <label>Country borders</label>
            <ColourRow value={spec.lines ?? null} colours={lineColours()} auto={() => patch({ lines: undefined })} autoOn={!spec.lines} onPick={(lines) => patch({ lines })} />
            <Slider label="Border thickness" value={spec.lineScale ?? 1} min={0.5} max={4} step={0.25} fmt={(v) => `${v}×`} onChange={(lineScale) => patch({ lineScale })} />
            </MapFold>
          </div>
          <div className="map-stage">
            <div
              ref={canvasRef}
              className={`map-canvas${pinning ? " pinning" : ""}`}
              style={{ "--ar": W / H } as React.CSSProperties}
              onPointerDown={downOnMap}
            >
              {ready && spec.shots.length > 0 ? (
                <MapDraw spec={shown} untrimmed seconds={seconds} width={W} height={H} u={1} style={{ width: "100%", height: "100%" }} onMarkDown={pinning || trimming ? undefined : downOnMark} />
              ) : (
                <div className="map-loading">Loading the map…</div>
              )}
              {/* What's trimmed off, shaded here so it can be brought back. */}
              <div className="crop-shade" style={{ left: 0, right: 0, top: 0, height: `${trim.t * 100}%` }} />
              <div className="crop-shade" style={{ left: 0, right: 0, bottom: 0, height: `${trim.b * 100}%` }} />
              <div className="crop-shade" style={{ left: 0, top: `${trim.t * 100}%`, bottom: `${trim.b * 100}%`, width: `${trim.l * 100}%` }} />
              <div className="crop-shade" style={{ right: 0, top: `${trim.t * 100}%`, bottom: `${trim.b * 100}%`, width: `${trim.r * 100}%` }} />
              {trimming && (
                <div className="crop-frame" style={{ left: `${trim.l * 100}%`, right: `${trim.r * 100}%`, top: `${trim.t * 100}%`, bottom: `${trim.b * 100}%` }}>
                  <span className="crop-h crop-t" onPointerDown={dragTrim("t")} />
                  <span className="crop-h crop-b" onPointerDown={dragTrim("b")} />
                  <span className="crop-h crop-l" onPointerDown={dragTrim("l")} />
                  <span className="crop-h crop-r" onPointerDown={dragTrim("r")} />
                </div>
              )}
            </div>
            <div className="map-tools">
              <button onClick={() => { if (!playing && seconds >= total) setSeconds(0); setLook(null); setPlaying(!playing); }}>{playing ? "Pause" : "Play"}</button>
              <span className="muted">{seconds.toFixed(1)}s</span>
              <label className="check">
                <input type="checkbox" checked={!!look} onChange={(e) => (e.target.checked ? startLook() : setLook(null))} /> Look closer
              </label>
              <label className="check">
                <input type="checkbox" checked={trimming} onChange={(e) => setTrimming(e.target.checked)} /> Trim
              </label>
              {spec.trim && <button className="map-clear-trim" onClick={() => patch({ trim: null })}>Clear trim</button>}
              <span className="hint">
                {trimming ? "Drag the white handles to trim the map's edges, for the whole sequence. It then refits its space." : look ? "Scrolling and dragging only change your look, not the view. Drag pins and their words." : "Scroll to zoom and drag to move the view on screen. Drag a pin or its words to move them."}
              </span>
            </div>
            <TimelineView
              rows={mapTimelineRows(spec, span, (id) => index?.areas.find((a) => a.id === id)?.name ?? id, setShot, setGroup, setMark, setRoute)}
              span={span}
              seconds={seconds}
              snap={0.1}
              onSeek={(t) => {
                setPlaying(false);
                setSeconds(t);
              }}
            />
            {note && <p className="hint warn">{note}</p>}
            <p className="hint">Times run from when the map appears. Everything has happened by {mapSeconds(spec).toFixed(1)}s; the graphic gets longer to fit if it needs to.</p>
          </div>
        </div>
      </div>
    </div>
  );
};

/** "Add a map" for a slot: opens the editor, and hands back the slot's string. */
export const AddMapButton: React.FC<{ onAdd: (src: string) => void; label?: string }> = ({ onAdd, label = "Add a map…" }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="filebtn" onClick={() => setOpen(true)}>{label}</button>
      {open && <MapEditor initial={newMap()} onClose={() => setOpen(false)} onDone={(spec) => (onAdd(mapToSrc(spec)), setOpen(false))} />}
    </>
  );
};

/** On a slot holding a map, in place of Crop. */
export const EditMapButton: React.FC<{ src: string; onChange: (src: string) => void; className?: string }> = ({ src, onChange, className = "sa-crop has" }) => {
  const [open, setOpen] = useState(false);
  const spec = mapFromSrc(src);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>Edit map</button>
      {open && spec && <MapEditor initial={spec} onClose={() => setOpen(false)} onDone={(next) => (onChange(mapToSrc(next)), setOpen(false))} />}
    </>
  );
};

const MapThumb: React.FC<{ src: string }> = ({ src }) => {
  const spec = mapFromSrc(src);
  const ready = useMapReady("", spec);
  if (!spec || !ready || !spec.shots.length) return <span className="map-thumb-empty">Map</span>;
  // As it ends up, at a shape that fits the list's thumbnails.
  return <MapDraw spec={{ ...spec, marks: [], sea: spec.sea === "none" || !spec.sea ? "dark" : spec.sea }} seconds={mapSeconds(spec) + 1} width={240} height={135} u={0.4} style={{ width: "100%", height: "100%" }} />;
};

/** A slot's thumbnail, whether it holds a picture or a map. */
export const SlotThumb: React.FC<{ src: string; className?: string }> = ({ src, className }) =>
  isMapSrc(src) ? <span className={`map-thumb ${className ?? ""}`}><MapThumb src={src} /></span> : <img className={className} src={src} alt="" draggable={false} />;
