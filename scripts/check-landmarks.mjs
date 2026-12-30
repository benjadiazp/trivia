// Checks for src/data/landmarks.json (the map's name tags and info cards),
// run by check-atlas.mjs (npm run check:mapa). Errors are the file's own
// mistakes; what still has no entry is only counted, since other work keeps
// adding buildings and models.
import { readFileSync } from "fs";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

/** Same as slug() in src/app/estudio/mapa/landmarks.ts. */
const slug = (text) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// "Josué 2:6, 15, 18", "Salmo 42:1", "1 Reyes 7:2-5".
const REF = /^(\d )?[A-ZÁÉÍÓÚ][a-záéíóúñ]+( de [A-Z][a-z]+)? \d+:\d+([-–]\d+)?((, ?| y )\d+([-–]\d+)?)*$/;

/** Whether the map can draw a model of this name: made by Meshy, in code (buildings.ts), a tree or an alias. */
export function drawableModels() {
  const code = readFileSync(new URL("../src/app/estudio/mapa/buildings.ts", import.meta.url), "utf8");
  const trees = readFileSync(new URL("../src/app/estudio/mapa/trees.ts", import.meta.url), "utf8");
  const names = new Set([...Object.keys(read("../src/data/models.json")), ...Object.keys(read("../src/data/aliases.json").aliases), ...[...code.matchAll(/add\("([a-z0-9-]+)"/g)].map((m) => m[1])]);
  for (const [, tree, n] of trees.matchAll(/^ {2}([a-z]+): \{ species:.*variants: (\d+)/gm)) for (let v = 0; v < +n; v++) names.add(`${tree}-${v}`);
  for (const [, v] of trees.matchAll(/const reeds = \[([\d, ]+)\]/g)) for (const k of v.split(",")) names.add(`reeds-${k.trim()}`);
  return names;
}

/** @param {{ events: { title: string }[], people: Map<string, unknown> }} atlas */
export function landmarkProblems({ events, people }) {
  const problems = [];
  const data = read("../src/data/landmarks.json");
  const towns = read("../src/data/towns.json").towns;
  const models = read("../src/data/models.json");
  // Models made in code (buildings.ts): add("well", ...).
  const procedural = [...readFileSync(new URL("../src/app/estudio/mapa/buildings.ts", import.meta.url), "utf8").matchAll(/add\("([a-z0-9-]+)"|add\(`(cottage)-\$\{v\}`/g)].map((m) => m[1] ?? m[2]);
  // The trees grown in code (trees.ts), by species: `oak: { species: OAK...` and the reeds' id.
  const grown = [...readFileSync(new URL("../src/app/estudio/mapa/trees.ts", import.meta.url), "utf8").matchAll(/^ {2}([a-z]+): \{ species:|id: `([a-z]+)-\$/gm)].map((m) => m[1] ?? m[2]);
  // People made from another person's model (aliases.ts).
  const { aliases, bases } = read("../src/data/aliases.json");
  const zones = read("../src/data/dress-zones.json");
  const worn = readFileSync(new URL("../src/app/estudio/mapa/webgpu/garments.ts", import.meta.url), "utf8");
  for (const [id, a] of Object.entries(aliases)) {
    const where = `alias ${id}`;
    if (models[id] || procedural.includes(id)) problems.push(`${where}: a model has this id already`);
    if (!models[a.base]?.anim) problems.push(`${where}: its base ${a.base} is no model that walks`);
    if (!zones[a.base]) problems.push(`${where}: its base ${a.base} has no colour groups (scripts/models/dress-zones.mjs)`);
    if (a.named && !people.has(id)) problems.push(`${where}: not in people.json`);
    if (!a.looks?.length) problems.push(`${where}: no look`);
    for (const look of a.looks ?? [])
      for (const [garment, paint] of Object.entries(look)) {
        const colours = garment === "bands" ? paint.map((b) => b[3]) : [paint];
        if (garment !== "bands" && !bases[a.base]?.[garment]) problems.push(`${where}: ${a.base} has no garment "${garment}" (bases)`);
        if (garment === "bands" && paint.length > 2) problems.push(`${where}: more than two bands`);
        for (const c of colours) if (!/^#[0-9a-f]{6}$/.test(c)) problems.push(`${where}: "${c}" is no colour`);
      }
    for (const w of a.wears ?? []) {
      if (w.piece !== "satchel" && !new RegExp(`^  ${w.piece}[:,]`, "m").test(worn)) problems.push(`${where}: no piece "${w.piece}" (webgpu/garments.ts)`);
      if (!w.colour.startsWith("#") && !a.looks.every((l) => l[w.colour])) problems.push(`${where}: "${w.colour}" is no garment of every look`);
    }
  }
  const modelIds = new Set([...Object.keys(models), ...Object.keys(aliases), ...procedural, ...grown]);

  const buildings = new Set();
  const gates = new Set();
  const eras = new Set();
  for (const t of towns)
    for (const era of t.eras) {
      eras.add(`${t.id}/${era.id}`);
      for (const b of [...era.buildings, ...era.water]) buildings.add(b.id);
      for (const g of era.gates) gates.add(`${t.id}/${slug(g.name)}`);
    }
  // Those made in code of the towns without a researched plan (a modelled one goes by its model).
  for (const list of Object.values(read("../src/data/sites.json").sites)) for (const b of list) if (!b.model) buildings.add(b.id);
  const titles = new Set(events.map((e) => e.title));
  const checkRefs = (where, refs, needed) => {
    if (!Array.isArray(refs)) return problems.push(`${where}: refs must be a list`);
    if (needed && !refs.length) problems.push(`${where}: no Bible reference`);
    for (const r of refs) if (!REF.test(r)) problems.push(`${where}: reference "${r}" doesn't look like "Libro 1:2"`);
  };
  const text = (where, key, value) => {
    if (typeof value !== "string" || !value.trim()) problems.push(`${where}: ${key} missing`);
  };

  for (const key of Object.keys(data.eras)) if (!eras.has(key)) problems.push(`eras: ${key} is no era of towns.json`);
  const oneOfAKind = new Set(Object.values(data.models));
  for (const [id, l] of Object.entries(data.landmarks)) {
    const where = `landmark ${id}`;
    if (!buildings.has(id) && !oneOfAKind.has(id)) problems.push(`${where}: no building of towns.json and no model ("models") has this id`);
    text(where, "tag", l.tag);
    text(where, "what", l.what);
    text(where, "summary", l.summary);
    // Read aloud on a TV, the tag must stay short.
    if (l.tag && l.tag.length > 32) problems.push(`${where}: tag longer than 32 letters`);
    if (!Array.isArray(l.sources) || !l.sources.length) problems.push(`${where}: no source`);
    // Torres de Herodes: the Bible doesn't name them, the sources do.
    checkRefs(where, l.refs, false);
    if (!(l.refs?.length || l.sources?.length)) problems.push(`${where}: nothing to back it`);
    if (typeof l.priority !== "number" || l.priority < 0 || l.priority > 10) problems.push(`${where}: priority must be 0–10`);
    if (l.stood && !l.stoodSource) problems.push(`${where}: "stood" needs stoodSource`);
    for (const t of l.events ?? []) if (!titles.has(t)) problems.push(`${where}: no event titled "${t}"`);
  }
  for (const [key, g] of Object.entries(data.gates)) {
    const where = `gate ${key}`;
    if (!gates.has(key)) problems.push(`${where}: no gate of towns.json has this name`);
    text(where, "tag", g.tag);
    text(where, "summary", g.summary);
    if (!Array.isArray(g.sources) || !g.sources.length) problems.push(`${where}: no source`);
    checkRefs(where, g.refs, false);
    if (typeof g.priority !== "number" || g.priority < 0 || g.priority > 10) problems.push(`${where}: priority must be 0–10`);
  }
  for (const [model, id] of Object.entries(data.models)) {
    if (!modelIds.has(model)) problems.push(`models: ${model} is no model`);
    if (!data.landmarks[id]) problems.push(`models: ${model} → ${id}, which is no landmark`);
  }
  for (const [model, id] of Object.entries(data.people)) {
    if (!modelIds.has(model)) problems.push(`people: ${model} is no model`);
    if (!people.has(id)) problems.push(`people: ${model} → ${id}, who is not in people.json`);
  }
  for (const [key, k] of Object.entries(data.kinds)) {
    const where = `kind ${key}`;
    // A model, or the start of a family of them (house-isr → house-isr-m0...).
    if (!modelIds.has(key) && ![...modelIds].some((m) => m.startsWith(`${key}-m`))) problems.push(`${where}: no model has this id`);
    text(where, "name", k.name);
    text(where, "about", k.about);
    if (!data.groups[k.group]) problems.push(`${where}: unknown group ${k.group}`);
    checkRefs(where, k.refs, false);
  }

  // Coverage, for the owner: what the tags still name only from the research.
  const bare = [...buildings].filter((id) => !data.landmarks[id]);
  const kindOf = (m) => data.kinds[m] ?? data.kinds[m.replace(/-m\d+$/, "")];
  const nameless = [...modelIds].filter((m) => !kindOf(m) && !data.models[m] && !people.has(data.people[m] ?? m) && !/^(temple|templo|palacio|portico|casa-bosque|antonia)/.test(m));
  console.log(
    `${Object.keys(data.landmarks).length} landmarks, ${Object.keys(data.gates).length} gates, ${Object.keys(data.kinds).length} kinds` +
      (bare.length ? `; buildings named only from the research: ${bare.join(", ")}` : "") +
      (nameless.length ? `; models with no kind: ${nameless.join(", ")}` : "")
  );
  return problems;
}
