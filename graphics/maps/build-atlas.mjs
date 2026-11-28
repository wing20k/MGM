// Builds the map data in maps/data from Natural Earth GeoJSON (public domain). Only needed
// to refresh the data; the built files are committed and ship with the app.
//   node maps/build-atlas.mjs <folder with the downloaded .geojson files>
//
// atlas-low.json    countries and UK nations, simplified, for world views
// atlas-high.json   the same at full detail, for close-ups
// regions.json      states, provinces and council areas, loaded when a map uses one
// viewpoints.json   what changes from the default borders for each viewpoint
// index.json        names to search: areas, places, viewpoints
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { geoArea } from "d3-geo";
import { topology } from "topojson-server";
import { presimplify, simplify } from "topojson-simplify";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.argv[2];
const load = (f) => JSON.parse(fs.readFileSync(path.join(src, `${f}.geojson`), "utf8"));
const round = (v) => Math.round(v * 100) / 100;

const polys = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);

// d3-geo reads ring direction: a backwards ring means "everything except this shape".
const fixWinding = (geometry) => ({
  type: "MultiPolygon",
  coordinates: polys(geometry).map((poly) =>
    geoArea({ type: "Polygon", coordinates: poly }) > 2 * Math.PI ? poly.map((ring) => [...ring].reverse()) : poly,
  ),
});

const ringBox = (poly) => {
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const ring of poly) for (const [x, y] of ring) {
    w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
  }
  return [w, s, e, n];
};
const union = (boxes) => [
  Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
  Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])),
];

// `b` is everything, for skipping what's off screen. `m` is the main part, for framing: the
// largest piece, big pieces, and anything close to it, so France frames without French
// Guiana and the UK with Northern Ireland and Shetland.
const boxes = (geometry) => {
  const parts = geometry.coordinates.map((poly) => ({ box: ringBox(poly), area: geoArea({ type: "Polygon", coordinates: poly }) }));
  const main = parts.reduce((a, c) => (c.area > a.area ? c : a));
  const near = (q) => q.box[0] < main.box[2] + 3 && q.box[2] > main.box[0] - 3 && q.box[1] < main.box[3] + 3 && q.box[3] > main.box[1] - 3;
  const kept = parts.filter((q) => q.area >= main.area * 0.2 || near(q));
  return { b: union(parts.map((q) => q.box)).map(round), m: union(kept.map((q) => q.box)).map(round) };
};

const feature = (id, name, raw, extra = {}) => {
  const geometry = fixWinding(raw);
  return { type: "Feature", properties: { id, name, ...boxes(geometry), ...extra }, geometry };
};
const collection = (features) => ({ type: "FeatureCollection", features });

const out = path.join(here, "data");
fs.mkdirSync(out, { recursive: true });
const write = (name, data) => {
  fs.writeFileSync(path.join(out, name), JSON.stringify(data));
  console.log(name, (fs.statSync(path.join(out, name)).size / 1e6).toFixed(2), "MB");
};

/* ---------------- countries, on the UK's borders ---------------- */

const idField = (code) => `ADM0_A3_${code.toUpperCase()}`;
const countryId = (p, code) => (p[idField(code)] && p[idField(code)] !== "-99" ? p[idField(code)] : p.ADM0_A3);

const units = load("ne_10m_admin_0_map_units");
const unitNamed = (name) => units.features.find((f) => f.properties.GEOUNIT === name);

// The UK viewpoint folds Kosovo into Serbia, though the UK has recognised Kosovo since 2008
// (DECISIONS, 6 Nov 2026). The map units hold them apart, so those two come from there.
const kosovoFix = { SRB: unitNamed("Serbia"), KOS: unitNamed("Kosovo") };
const ukFeatures = load("ne_10m_admin_0_countries_gbr").features;
const describe = (p) => ({ continent: p.CONTINENT, subregion: p.SUBREGION });
const serbia = ukFeatures.find((f) => countryId(f.properties, "gbr") === "SRB");
const countries = ukFeatures.map((f) => {
  const id = countryId(f.properties, "gbr");
  return feature(id, f.properties.NAME, id === "SRB" ? kosovoFix.SRB.geometry : f.geometry, describe(f.properties));
});
countries.push(feature("KOS", "Kosovo", kosovoFix.KOS.geometry, describe(serbia.properties)));

const nations = units.features
  .filter((f) => f.properties.ADM0_A3 === "GBR" && ["SCT", "ENG", "WLS", "NIR"].includes(f.properties.GU_A3))
  .map((f) => feature(f.properties.GU_A3, f.properties.GEOUNIT, f.geometry));

const objects = { countries: collection(countries), nations: collection(nations) };
write("atlas-high.json", topology(objects, 1e6));
// Triangle area in square degrees: 0.004 is about half a pixel on a full-width world.
write("atlas-low.json", simplify(presimplify(topology(objects, 1e5)), 0.004));

/* ---------------- regions ---------------- */

const admin1 = load("ne_10m_admin_1_states_provinces");
const regionFeatures = admin1.features.map((f) => {
  const p = f.properties;
  return feature(`R:${p.adm1_code}`, p.name ?? p.woe_name ?? p.adm1_code, f.geometry, {
    country: p.admin,
    a3: p.adm0_a3,
    kind: p.type_en ?? "Region",
    group: p.region || null,
  });
});
// About 1 km: admin-1 data has more detail than a close-up can show, and it adds up.
write("regions.json", simplify(presimplify(topology({ regions: collection(regionFeatures) }, 2e5)), 0.0001));

/* ---------------- viewpoints ---------------- */

const VIEWPOINTS = {
  arg: "Argentina", bra: "Brazil", chn: "China", deu: "Germany", egy: "Egypt", esp: "Spain", fra: "France", grc: "Greece",
  idn: "Indonesia", ind: "India", isr: "Israel", ita: "Italy", jpn: "Japan", kor: "South Korea", mar: "Morocco", nep: "Nepal",
  nld: "Netherlands", pak: "Pakistan", pol: "Poland", prt: "Portugal", pse: "Palestine", rus: "Russia", sau: "Saudi Arabia",
  swe: "Sweden", tur: "Turkey", twn: "Taiwan", ukr: "Ukraine", usa: "United States", vnm: "Vietnam",
};

const shape = (g) => JSON.stringify(fixWinding(g).coordinates);
const baseShapes = new Map(countries.map((f) => [f.properties.id, JSON.stringify(f.geometry.coordinates)]));
const deltas = {};
const changed = [];

const addDelta = (key, features, code) => {
  const ids = new Set();
  const here = [];
  for (const f of features) {
    const id = countryId(f.properties, code);
    ids.add(id);
    if (baseShapes.get(id) !== shape(f.geometry)) here.push(feature(id, f.properties.NAME, f.geometry, describe(f.properties)));
  }
  deltas[key] = { remove: [...baseShapes.keys()].filter((id) => !ids.has(id)) };
  here.forEach((f) => (f.properties.view = key));
  changed.push(...here);
  console.log(`  ${key}: ${here.length} changed, ${deltas[key].remove.length} gone`);
};

addDelta("ground", load("ne_10m_admin_0_countries").features, "none");
for (const code of Object.keys(VIEWPOINTS)) addDelta(code, load(`ne_10m_admin_0_countries_${code}`).features, code);
write("viewpoints.json", { deltas, shapes: topology({ changed: collection(changed) }, 1e6) });

/* ---------------- the search index ---------------- */

const places = load("ne_10m_populated_places_simple").features.map((f) => {
  const p = f.properties;
  return [p.name, round(p.longitude), round(p.latitude), p.adm0name, p.scalerank];
});
places.sort((a, b) => a[4] - b[4]);

const areaRow = (f, kind, parent) => {
  const p = f.properties;
  return { id: p.id, name: p.name, kind, parent, m: p.m, continent: p.continent, subregion: p.subregion };
};
const groupsSeen = new Map();
for (const f of regionFeatures) {
  const p = f.properties;
  if (!p.group) continue;
  const key = `G:${p.a3}:${p.group}`;
  const g = groupsSeen.get(key) ?? { id: key, name: p.group, kind: "Region", parent: p.country, boxes: [] };
  g.boxes.push(p.m);
  groupsSeen.set(key, g);
}
write("index.json", {
  areas: [
    ...countries.map((f) => areaRow(f, "Country")),
    ...nations.map((f) => areaRow(f, "Nation", "United Kingdom")),
    ...[...groupsSeen.values()].filter((g) => g.boxes.length > 1).map(({ boxes: list, ...g }) => ({ ...g, m: union(list) })),
    ...regionFeatures.map((f) => areaRow(f, f.properties.kind, f.properties.country)),
  ],
  places,
  viewpoints: [["ground", "Who controls it (no viewpoint)"], ...Object.entries(VIEWPOINTS)],
});
