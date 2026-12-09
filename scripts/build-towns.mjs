// Builds src/data/towns.json, the real-size towns of the map, from the
// research in plans/research/jerusalem.json (walls, gates and buildings by
// era, traced from the JW maps). Keeps only what the map draws: positions,
// measures and which model or shape stands for each building.
//   node scripts/build-towns.mjs
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const research = JSON.parse(readFileSync(new URL("plans/research/jerusalem.json", root), "utf8"));

// Buildings drawn with a model (the rest are drawn as stone blocks with the
// facade shader, in their measures). `fit`: scale the model to the
// building's measures from the maps.
const MODEL_FOR = {
  "templo-salomon": { model: "temple-salomon", fit: true },
  "altar-cobre": { model: "temple-altar", fit: true },
  "mar-fundido": { model: "temple-molten-sea", fit: true },
  "santuario-herodes": { model: "temple-herodes", fit: true },
  "altar-herodes": { model: "temple-altar", fit: true },
  "torre-fasael": { model: "wall-tower", fit: true },
  "torre-herodes-2": { model: "wall-tower", fit: true },
  "torre-herodes-3": { model: "wall-tower", fit: true },
  "torre-hananel": { model: "wall-tower", fit: true },
  "torre-meah": { model: "wall-tower", fit: true },
  "torre-hornos": { model: "wall-tower", fit: true },
  "torre-contrafuerte": { model: "wall-tower", fit: true },
  "tienda-arca": { model: "tent", fit: true },
  "casa-rahab": { model: "rahab-house", fit: false },
  "puerta-jerico": { model: "city-gate", fit: false },
  // Modelled with Meshy from how the Bible and the publications describe
  // them, fitted to the plan; Zerubbabel's temple comes with its walled
  // court, so it keeps its own proportions (along: turned to the plan).
  // `top`: the height of the model's highest part (its tallest tower), which
  // the plan's height (the walls) would squash: the Antonia's south-east
  // tower rose some 70 cubits; Herodes' palace had Fasael's tower, about 40 m.
  antonia: { model: "antonia", fit: true, top: 32 },
  "palacio-herodes": { model: "palacio-herodes", fit: true, top: 40 },
  "palacio-salomon": { model: "palacio-salomon", fit: true },
  "palacio-david": { model: "palacio-david", fit: true },
  "portico-trono": { model: "portico-trono", fit: true },
  "casa-bosque-libano": { model: "casa-bosque-libano", fit: true },
  "templo-zorobabel": { model: "templo-zorobabel", fit: false, along: true },
};
// Parts of a building already in its model.
const SKIP = new Set(["portico-salomon-templo", "jakin", "boaz", "carritos", "plataforma-cobre"]);
// Platforms other buildings stand on (Herodes' temple mount).
const PLATFORM = new Set(["monte-templo"]);
// Flat areas: paved courts and the like.
const FLAT = new Set(["patio-interior", "gran-patio", "era-arauna", "soreg", "recinto-templo", "escalera-templo"]);

const round = (x) => Math.round(x * 1e5) / 1e5;
const pt = ([lat, lon]) => [round(lat), round(lon)];
const building = (b) => {
  const m = MODEL_FOR[b.id];
  return {
    id: b.id,
    name: b.name,
    lat: round(b.lat),
    lon: round(b.lon),
    w: b.w_m,
    d: b.d_m,
    h: b.h_m,
    yaw: b.yaw_deg ?? 0,
    ...(m ? { model: m.model, fit: m.fit, ...(m.along ? { along: true } : {}), ...(m.top ? { top: m.top } : {}) } : {}),
    ...(FLAT.has(b.id) ? { flat: true } : {}),
    ...(PLATFORM.has(b.id) ? { platform: true } : {}),
    ...(b.state === "ruin" || /ruina/i.test(b.id) ? { ruin: true } : {}),
    ...(b.from != null ? { from: b.from } : {}),
    ...(b.until != null ? { until: b.until } : {}),
  };
};

const eras = research.eras.map((e) => ({
  id: e.id,
  from: e.from,
  until: e.until,
  razed: e.state === "razed",
  walls: e.state === "razed" ? [] : e.walls.map(pt),
  inner: (e.inner_walls ?? []).map((w) => ({ name: w.name, path: w.path.map(pt), ...(w.from != null ? { from: w.from } : {}) })),
  gates: e.state === "razed" ? [] : e.gates.map((g) => ({ name: g.name, lat: round(g.lat), lon: round(g.lon) })),
  buildings: e.buildings.filter((b) => !SKIP.has(b.id) && b.lat != null).map(building),
  water: (e.water ?? []).filter((w) => w.point).map((w) => ({ id: w.id, name: w.name, lat: round(w.point[0]), lon: round(w.point[1]), w: w.w_m ?? 20, d: w.d_m ?? 20 })),
}));

const j = research.jerico;
const jericho = {
  id: "jerico",
  // Its walls stood until they fell in 1473 a.E.C. (Josué 6:20); the town
  // the map shows before then. Rebuilt by Hiel some 940 a.E.C. (1 Reyes 16:34).
  eras: [
    {
      id: "jerico-josue",
      from: -2000,
      until: -1472,
      walls: j.walls.map(pt),
      inner: [],
      gates: j.buildings.filter((b) => b.id === "puerta-jerico").map((b) => ({ name: b.name, lat: round(b.lat), lon: round(b.lon) })),
      wallHouse: j.buildings.filter((b) => b.id === "casa-rahab").map((b) => ({ lat: round(b.lat), lon: round(b.lon) }))[0],
      buildings: [],
      water: [],
    },
  ],
};

const out = {
  about: "Built by scripts/build-towns.mjs from plans/research/jerusalem.json. Positions approximate (see the research).",
  towns: [{ id: "jerusalen", eras }, jericho],
};
writeFileSync(new URL("src/data/towns.json", root), JSON.stringify(out) + "\n");
console.log(`towns.json: ${out.towns.map((t) => `${t.id} (${t.eras.length} eras)`).join(", ")}`);
