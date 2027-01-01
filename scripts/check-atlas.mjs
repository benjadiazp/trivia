// Sanity checks for the map (places, journeys, events). Usage: npm run check:mapa
import { readFileSync } from "fs";
import { gunzipSync } from "zlib";
import { events, existsAt, features, journeys, placeById, places, whenOf } from "../src/app/estudio/mapa/atlas.mjs";
import { ADAN_YEAR, CREATION_PERIODS, TIMELINE, TIMELINE_STEPS, posToYear } from "../src/app/estudio/years.mjs";
import { formatYear, resolvePeople } from "../src/app/estudio/genealogia/genealogy.mjs";
import { SPOTS, degreesOf, townAt, townOver } from "../src/app/estudio/mapa/stageSpots.mjs";
import { shotProblems } from "../src/app/estudio/mapa/shots.mjs";
import { FLOOD_LENGTH } from "../src/app/estudio/mapa/floodTimes.ts";
import { spotFor } from "../src/app/estudio/mapa/floodSpots.ts";
import { drawableModels, landmarkProblems } from "./check-landmarks.mjs";
import { territoryProblems } from "./check-territories.mjs";
import { NARRATION_FILE, narrationSeconds } from "./narration-seconds.mjs";
import { narrationKey } from "../src/app/estudio/mapa/narrationKey.mjs";
import { storyStepToSpeech } from "../src/app/spokenText.mjs";
const tableaux = JSON.parse(readFileSync(new URL("../src/data/tableaux.json", import.meta.url), "utf8")).tableaux;
const drawable = drawableModels();
const townData = JSON.parse(readFileSync(new URL("../src/data/towns.json", import.meta.url), "utf8"));

const people = resolvePeople(JSON.parse(readFileSync(new URL("../src/data/people.json", import.meta.url), "utf8")));
const terrain = JSON.parse(readFileSync(new URL("../public/terrain/terrain.json", import.meta.url), "utf8"));
const problems = [];
const recordings = narrationSeconds();

// Heights, to check that every place is on land. The files hold row
// differences, gzipped (see scripts/build-terrain.mjs).
const unpacked = new Map();
const heightsOf = (r) => {
  if (!unpacked.has(r.file)) {
    const raw = gunzipSync(readFileSync(new URL(`../public${r.file}`, import.meta.url)));
    const delta = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
    const h = new Int16Array(delta.length);
    for (let i = 0; i < delta.length; i++) h[i] = i % r.width === 0 ? delta[i] + (i >= r.width ? h[i - r.width] : 0) : delta[i] + h[i - 1];
    unpacked.set(r.file, h);
  }
  return unpacked.get(r.file);
};
const heightAt = (name, lon, lat) => {
  const r = terrain.regions[name];
  if (lon < r.lon[0] || lon > r.lon[1] || lat < r.lat[0] || lat > r.lat[1]) return null;
  const heights = heightsOf(r);
  const col = Math.floor(((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * r.width);
  const row = Math.floor(((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * r.height);
  return heights[row * r.width + col];
};
// Below sea level but on land: the Jordan valley, the Dead Sea shore, the
// Sea of Galilee shore.
const RIFT = { lon: [35.2, 35.8], lat: [29.5, 33.4] };
const inRift = (p) => p.lon >= RIFT.lon[0] && p.lon <= RIFT.lon[1] && p.lat >= RIFT.lat[0] && p.lat <= RIFT.lat[1];

// Other names, for the search: one that is also another place's name would
// bring up the wrong place (Rabá was called Filadelfia, but not that one).
const plain = (name) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
// «Bet-San (Bet-Seán)» is both names.
const namesOf = (p) => [p.name, ...p.name.split(/[()]/)].map(plain).filter(Boolean);
const nameOwners = new Map(places.flatMap((p) => namesOf(p).map((n) => [n, p.id])));
const akaOwners = new Map();
for (const p of places) {
  if (p.aka === undefined) continue;
  if (!Array.isArray(p.aka) || !p.aka.length) problems.push(`${p.id}: "aka" must be a list with names`);
  else
    for (const aka of p.aka) {
      const name = typeof aka === "string" ? plain(aka) : "";
      if (!name) problems.push(`${p.id}: an empty name in "aka"`);
      else if (nameOwners.has(name)) problems.push(`${p.id}: "${aka}" in "aka" is already the name of ${nameOwners.get(name)}`);
      else if (akaOwners.has(name)) problems.push(`${p.id}: "${aka}" is in the "aka" of ${akaOwners.get(name)} too`);
      akaOwners.set(name, p.id);
    }
}

const ids = new Set();
for (const p of places) {
  if (ids.has(p.id)) problems.push(`${p.id}: repeated place`);
  ids.add(p.id);
  if (!p.refs?.length) problems.push(`${p.id}: no Bible reference`);
  const h = heightAt("detail", p.lon, p.lat) ?? heightAt("wide", p.lon, p.lat);
  if (h === null) problems.push(`${p.id}: outside the map`);
  // The sea crossing is in the water on purpose.
  else if (h <= 0 && !inRift(p) && p.id !== "mar-rojo") problems.push(`${p.id}: in the sea (${h} m)`);
}

for (const e of events) {
  const where = `${e.journey ?? "evento"} · ${e.title}`;
  // ("": no place, when the Bible doesn't say where, for a step filmed at a spot of its own.)
  if (!placeById.has(e.place) && !(e.place === "" && e.journey && e.scene?.at && e.scene.view)) problems.push(`${where}: unknown place ${e.place}`);
  if (e.year === undefined && e.around === undefined && e.period === undefined) problems.push(`${where}: no year`);
  if (e.year !== undefined && !e.source) problems.push(`${where}: a year needs its source`);
  if (e.around !== undefined && !e.note) problems.push(`${where}: an approximate year needs a note`);
  if (e.span && !(e.span.length === 2 && e.span.every(Number.isInteger) && e.span[0] < e.span[1] && e.around >= e.span[0] && e.around <= e.span[1]))
    problems.push(`${where}: span needs [first year, last year] with "around" between them`);
  if (e.span && !(existsAt(placeById.get(e.place) ?? {}, e.span[0]) && existsAt(placeById.get(e.place) ?? {}, e.span[1]))) problems.push(`${where}: ${e.place} isn't there during its whole span`);
  if (!e.refs?.length) problems.push(`${where}: no Bible reference`);
  // The timeline passes over it, so the journey must stop at its place in its year.
  if (e.toldBy && !events.some((s) => s.journey === e.toldBy && s.place === e.place && s.when === e.when)) problems.push(`${where}: "toldBy" needs a step of ${e.toldBy} at ${e.place} in the same year`);
  for (const id of e.people) {
    const p = people.get(id);
    if (!p) { problems.push(`${where}: unknown person ${id}`); continue; }
    // Somewhere in the span they must be alive.
    if (e.span && ((p.birthYear !== null && e.span[1] < p.birthYear) || (p.deathYear !== null && e.span[0] > p.deathYear)))
      problems.push(`${where}: its span misses ${p.name}'s life (${p.birthYear}..${p.deathYear})`);
    // Only when both are set by the Bible: the event falls inside their life.
    if (e.exact && p.birthExact && p.birthYear !== null && e.when < p.birthYear)
      problems.push(`${where}: ${formatYear(e.when)}, before ${p.name} was born (${formatYear(p.birthYear)})`);
    if (e.exact && p.deathExact && p.deathYear !== null && e.when > p.deathYear && !/Muere|entierr/i.test(e.title + e.text))
      problems.push(`${where}: ${formatYear(e.when)}, after ${p.name} died (${formatYear(p.deathYear)})`);
  }
}

// "Muere X" happens in the year X dies, and where they died (not where they
// were buried: that step is "Entierran a X").
for (const e of events) {
  const m = /^Muere ([A-ZÁÉÍÓÚÑ][^ ]*)$/.exec(e.title);
  if (!m) continue;
  const p = [...people.values()].find((x) => x.name === m[1] && e.people.includes(x.id));
  if (!p) problems.push(`${e.title}: no person named ${m[1]} in the event`);
  else if (p.deathYear !== null && p.deathYear !== e.when)
    problems.push(`${e.title}: the map says ${formatYear(e.when)}, the genealogy ${formatYear(p.deathYear)}`);
}

// A journey's steps go forward in time.
for (const j of journeys) {
  for (const id of j.people) if (!people.has(id)) problems.push(`${j.id}: unknown person ${id}`);
  const whens = j.steps.map(whenOf);
  for (let i = 1; i < whens.length; i++) {
    if (whens[i] < whens[i - 1]) problems.push(`${j.id}: step ${i + 1} (${j.steps[i].title}) goes back in time`);
  }
}

console.log(`${places.length} places, ${journeys.length} journeys, ${events.length} events`);
// When places existed: cities from their founding or first mention, never
// before the Flood, and never after an event that happens there.
const FLOOD = -2370;
for (const p of places) {
  if (!["city", "region", "natural"].includes(p.kind)) problems.push(`${p.id}: kind missing`);
  if (p.kind === "city" && p.from == null) problems.push(`${p.id}: a city needs "from"`);
  if (p.from != null && p.from < FLOOD) problems.push(`${p.id}: founded before the Flood (${p.from})`);
  if ((p.from != null || p.until != null) && !p.whenSource) problems.push(`${p.id}: "from"/"until" need whenSource`);
}
for (const e of events) {
  const p = placeById.get(e.place);
  if (p && !existsAt(p, e.when)) problems.push(`${e.id} (${e.title}): ${p.name} doesn't exist yet in ${formatYear(e.when)}`);
}

// Scenes: who travels, and effects that the map knows how to play.
const TRAVELS = ["none", "single", "pair", "family", "caravan", "crowd", "group", "ship"];
const actScenes = [...readFileSync(new URL("../src/app/estudio/mapa/acts.ts", import.meta.url), "utf8").matchAll(/scenes: \[([^\]]+)\]/g)].flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((n) => n[1]));
const EFFECTS = ["partSea", "pursuit", "pillar", "night", "wallsFall", "storm", "gabaon", "babylon", "weather", "tale", "stage", "flood", "tableau", "sign", "act", "inscription", "grade"];
// (signs.ts)
const SIGNS = ["hail", "gosen", "hailEnds", "assembly", "harvestThunder", "rainEnds", "plea", "dawn", "fireFalls", "smokeFar"];
for (const j of journeys) {
  if (!TRAVELS.includes(j.travel)) problems.push(`${j.id}: travel "${j.travel}" unknown`);
  j.steps.forEach((s, i) => {
    if (s.scene?.travel && !TRAVELS.includes(s.scene.travel)) problems.push(`${j.id} step ${i}: travel "${s.scene.travel}" unknown`);
    // Who of the people the step names is seen in it (none: []), and the spot they stand on.
    if (s.scene?.party != null && !(Array.isArray(s.scene.party) && s.scene.party.every((id) => (s.people ?? j.people ?? []).includes(id)))) problems.push(`${j.id} step ${i}: party must be some of the step's people`);
    if (s.scene?.at != null) {
      const p = placeById.get(s.place);
      const [lat, lon] = Array.isArray(s.scene.at) ? s.scene.at : [];
      if (!s.scene.party || (s.place !== "" && !(Math.hypot(lat - p?.lat, lon - p?.lon) < 0.1))) problems.push(`${j.id} step ${i}: "at" needs a party and to be within some 10 km of ${s.place}`);
    }
    // The camera: a shot list (shots.mjs), and the people's size it is measured in.
    if (s.scene?.shots != null) for (const p of shotProblems(s.scene.shots, (id) => placeById.has(id))) problems.push(`${j.id} step ${i}: ${p}`);
    if (s.scene?.scale != null && !(typeof s.scene.scale === "number" && s.scene.scale >= 1)) problems.push(`${j.id} step ${i}: scale must be a number ≥ 1 (times life size)`);
    // A filmed step's own length: every shot must start before it ends.
    // The towns of another year than its own, to show what fell in it before and after.
    if (s.scene?.standing != null && !(Number.isInteger(s.scene.standing) && s.scene.effects?.length)) problems.push(`${j.id} step ${i}: standing must be a year, of a step with effects`);
    if (s.scene?.seconds != null && !(typeof s.scene.seconds === "number" && s.scene.seconds > Math.max(3, ...(s.scene.shots ?? []).map((h) => h.at)) && s.scene.shots)) problems.push(`${j.id} step ${i}: seconds needs shots, and to outlast the last one's start`);
    for (const e of s.scene?.effects ?? []) {
      if (!EFFECTS.includes(e.type)) problems.push(`${j.id} step ${i}: effect "${e.type}" unknown`);
      // The sea opens between two shores: both on land, water between them.
      if (e.type === "partSea") {
        const h = (lat, lon) => heightAt("detail", lon, lat) ?? heightAt("wide", lon, lat);
        const water = [0.25, 0.5, 0.75].filter((t) => h(e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t) <= 0).length;
        if (h(...e.a) <= 0 || h(...e.b) <= 0 || water < 3) problems.push(`${j.id} step ${i}: partSea should go from shore to shore over water`);
      }
      // The battle for Gabaón: one of its phases (gabaon.ts GABAON_PHASES), with a scale for its people.
      if (e.type === "gabaon") {
        if (!["siege", "march", "rout", "hail", "sun", "cave", "kings"].includes(e.phase)) problems.push(`${j.id} step ${i}: gabaon phase "${e.phase}" unknown`);
        if (s.scene?.scale == null) problems.push(`${j.id} step ${i}: a gabaon step needs scene.scale`);
      }
      // A story told with the weather: one of its scenes (tales.ts TALE_SCENES), with a scale for its people.
      if (e.type === "tale") {
        if (!["carmel", "cloud", "run", "jonahStorm", "calm", "walkWater", "sinai", "march", "ascension", "bush", "mira", "cnido", "salmone", "cauda", "siracusa", "regio"].includes(e.scene)) problems.push(`${j.id} step ${i}: tale scene "${e.scene}" unknown`);
        if (s.scene?.scale == null) problems.push(`${j.id} step ${i}: a tale step needs scene.scale`);
      }
      // An account staged at its place: one of its scenes (stages.ts StageScene), at life size.
      if (e.type === "stage") {
        if (!["ladder", "chariot", "baptism", "lazarus", "gethsemane", "golgotha"].includes(e.scene)) problems.push(`${j.id} step ${i}: stage scene "${e.scene}" unknown`);
        if (s.scene?.scale !== 1) problems.push(`${j.id} step ${i}: a stage step needs scene.scale 1`);
        // On open ground: a town whose outline grew over it would stand its houses among the people.
        const over = SPOTS[e.scene] && townOver(e.scene, s.year ?? s.around, townData, places);
        if (over) problems.push(`${j.id} step ${i}: stage "${e.scene}" stands inside ${over} in ${s.year ?? s.around} (stageSpots.mjs SPOTS)`);
      }
      // The Flood: one of its scenes (floodTimes.ts FLOOD_SCENES), at life size, on its own spots (floodSpots.ts).
      if (e.type === "flood") {
        const seconds = recordings[narrationKey(storyStepToSpeech(s))];
        if (seconds != null && FLOOD_LENGTH[e.scene] < seconds + 2)
          problems.push(`${j.id} step ${i}: flood scene "${e.scene}" needs at least 2 s after its ${seconds} s narration (floodTimes.ts)`);
        if (!FLOOD_LENGTH[e.scene]) problems.push(`${j.id} step ${i}: flood scene "${e.scene}" unknown`);
        else if (!(s.scene.shots ?? []).every((h) => h.at < FLOOD_LENGTH[e.scene])) problems.push(`${j.id} step ${i}: a shot starts after the scene ends`);
        if (s.scene?.scale !== 1 || String(s.scene?.at) !== String(spotFor(e.scene).at)) problems.push(`${j.id} step ${i}: a flood step needs scene.scale 1 and its spot (floodSpots.ts) in "at"`);
      }
      // A few people set out at the place (src/data/tableaux.json).
      if (e.type === "tableau") {
        const t = tableaux[e.id];
        if (!t) problems.push(`${j.id} step ${i}: tableau "${e.id}" unknown`);
        else {
          if (s.scene?.scale !== 1 || s.scene?.travel !== "none") problems.push(`${j.id} step ${i}: a tableau step needs scene.scale 1 and travel "none"`);
          const p = placeById.get(s.place);
          if (!(Math.hypot(t.at[0] - p.lat, t.at[1] - p.lon) < (t.far ?? 0.06))) problems.push(`tableau ${e.id}: not within some 6 km of ${s.place}`);
          for (const c of t.cast) if (!c.model.startsWith("+") && !drawable.has(c.model)) problems.push(`tableau ${e.id}: model "${c.model}" unknown`);
          const over = t.inTown == null && townAt(t.cast.flatMap((c) => [[c.x, c.z], ...(c.to ? [c.to] : [])]).map((q) => degreesOf(t, q)), s.year ?? s.around, townData, places);
          if (over) problems.push(`${j.id} step ${i}: tableau "${e.id}" stands inside ${over} in ${s.year ?? s.around}`);
        }
      }
      // What comes from the sky over a tableau, in its metres (signs.ts).
      if (e.type === "sign") {
        if (!SIGNS.includes(e.scene)) problems.push(`${j.id} step ${i}: sign "${e.scene}" unknown`);
        if (!s.scene.effects.some((o) => o.type === "tableau") || !s.scene.seconds) problems.push(`${j.id} step ${i}: a sign needs a tableau and scene.seconds`);
      }
      // An account told in code: one of its module's scenes (acts.ts SCENES), at life size, as long as the step says.
      if (e.type === "act") {
        if (!actScenes.includes(e.scene)) problems.push(`${j.id} step ${i}: act "${e.scene}" unknown (acts.ts SCENES)`);
        if (s.scene?.scale !== 1 || s.scene?.travel !== "none" || !(s.scene?.seconds > 0)) problems.push(`${j.id} step ${i}: an act step needs scene.scale 1, travel "none" and its seconds`);
        else if (!(s.scene.shots ?? []).every((h) => h.at < s.scene.seconds)) problems.push(`${j.id} step ${i}: a shot starts after the scene ends`);
      }
      // The fall of Babilonia: one of its stages (babylon.ts BABYLON_STAGES).
      if (e.type === "babylon" && !["secure", "siege", "feast", "writing", "wade", "taken", "dawn"].includes(e.stage)) problems.push(`${j.id} step ${i}: babylon stage "${e.stage}" unknown`);
      // The step's own colours (webgpu/post.ts): one of the grade's moods, or numbers for a look of its own.
      if (e.type === "grade") {
        const inRange = (v, lo, hi) => v == null || (typeof v === "number" && v >= lo && v <= hi);
        const own = e.tint != null || e.saturation != null || e.contrast != null;
        const tint = e.tint == null || (Array.isArray(e.tint) && e.tint.length === 3 && e.tint.every((v) => v != null && inRange(v, 0.5, 1.5)));
        if ((e.mood == null) === !own || !tint || !inRange(e.saturation, 0, 2) || !inRange(e.contrast, 0.5, 1.5) || !inRange(e.amount, 0, 1) || (e.mood != null && !["warm", "golden", "night", "storm", "dust"].includes(e.mood)))
          problems.push(`${j.id} step ${i}: grade needs a mood, or tint (three 0.5-1.5), saturation (0-2) or contrast (0.5-1.5)`);
      }
      // Words on an altar (inscription.ts): only with what they say and the text that gives them.
      if (e.type === "inscription" && !(Array.isArray(e.at) && typeof e.facing === "number" && e.carved?.length && /\(.+ \d+:\d+\)/.test(e.note ?? ""))) problems.push(`${j.id} step ${i}: inscription needs at, facing, carved, and a note with its text`);
      // The walls that fall must be a real-size town standing in that year.
      if (e.type === "wallsFall") {
        const town = (townData.towns ?? townData).find((t) => t.id === e.town);
        const year = s.year ?? s.around;
        if (!town?.eras.some((era) => year >= era.from && year < era.until && era.walls.length && !era.razed))
          problems.push(`${j.id} step ${i}: wallsFall needs the walls of "${e.town}" standing in ${year}`);
      }
    }
  });
}

// Events outside the journeys may carry shots too (for when they play as scenes).
for (const e of events)
  if (!e.journey && e.scene?.shots != null) for (const p of shotProblems(e.scene.shots, (id) => placeById.has(id))) problems.push(`${e.id}: ${p}`);
// Music (score.ts): every cue named must be recorded (src/data/music.json,
// scripts/generate-music.mjs); a journey's or a step's single cue is a bed
// that loops; a list of cues goes in time order within the step.
const music = JSON.parse(readFileSync(new URL("../src/data/music.json", import.meta.url), "utf8"));
for (const f of Object.values(music)) {
  try {
    readFileSync(new URL(`../public${f.file}`, import.meta.url));
  } catch {
    problems.push(`music: ${f.file} is missing`);
  }
}
const checkMusic = (where, plan) => {
  if (plan == null) return;
  if (typeof plan === "string") {
    if (music[plan]?.kind !== "bed") problems.push(`${where}: music "${plan}" is not a recorded bed`);
    return;
  }
  if (!Array.isArray(plan)) return problems.push(`${where}: music should be a cue name or a list of { cue, at, fade }`);
  let last = -Infinity;
  for (const c of plan) {
    if (c.cue !== "silence" && !music[c.cue]) problems.push(`${where}: music cue "${c.cue}" is not recorded`);
    if (c.at != null && (typeof c.at !== "number" || c.at < 0)) problems.push(`${where}: music "${c.cue}" at ${c.at}`);
    if ((c.at ?? 0) < last) problems.push(`${where}: music cues out of order`);
    last = c.at ?? 0;
  }
};
for (const j of journeys) {
  checkMusic(j.id, j.music);
  j.steps.forEach((s, i) => checkMusic(`${j.id} step ${i}`, s.scene?.music));
}
for (const e of events) if (!e.journey) checkMusic(e.id, e.scene?.music);

// Named seas, rivers and lands: on the map, with a Bible reference when the
// Bible names them, and no id shared with a place.
for (const f of features) {
  if (!["sea", "lake", "river", "desert", "region"].includes(f.kind)) problems.push(`${f.id}: unknown kind ${f.kind}`);
  if (placeById.has(f.id)) problems.push(`${f.id}: same id as a place`);
  if ((f.from != null || f.until != null) && !f.whenSource) problems.push(`${f.id}: "from"/"until" need whenSource`);
  if (!(f.lat > 22 && f.lat < 43 && f.lon > 10 && f.lon < 50)) problems.push(`${f.id}: outside the map`);
}

// The name tags and info cards (landmarks.json).
problems.push(...landmarkProblems({ events, people }));
// The territories of each era (territories.json).
problems.push(...territoryProblems({ people, adan: ADAN_YEAR, box: terrain.regions.wide }));
// Before Adán there are no dates (owner, 2026-12-09): the creative days are
// long periods of unknown length, shown and read aloud by name only.
const DIGIT = /\d|a\.?\s?E\.?\s?C/;
for (const e of events) {
  const where = `${e.journey ?? "evento"} · ${e.title}`;
  for (const key of ["year", "around"]) if (e[key] !== undefined && e[key] < ADAN_YEAR) problems.push(`${where}: a ${key} before Adán; use "period" (no dates before ${ADAN_YEAR})`);
  if (e.period === undefined) continue;
  if (e.year !== undefined || e.around !== undefined) problems.push(`${where}: "period" with a year`);
  if (!(e.period >= 0 && e.period < CREATION_PERIODS.length)) problems.push(`${where}: period ${e.period} out of range`);
  if (!e.note) problems.push(`${where}: a period needs a note (how long, or that the Bible doesn't say)`);
  // Shown and read aloud: no numbers at all (the refs are exempt).
  for (const key of ["title", "text", "note"]) if (DIGIT.test(e[key] ?? "")) problems.push(`${where}: a number in its ${key} ("${e[key]}"): no dates before Adán`);
  const v = e.scene?.view;
  if (v && !(v.distance > 0 && v.lat > 22 && v.lat < 43 && v.lon > 10 && v.lon < 50)) problems.push(`${where}: scene.view off the map`);
}
// What the timeline shows: every position of the slider, and the names of
// its knots, read as a period's name before Adán.
for (let pos = 0; pos <= TIMELINE_STEPS; pos++) {
  const year = posToYear(pos);
  if (year < ADAN_YEAR && DIGIT.test(formatYear(year))) problems.push(`timeline: "${formatYear(year)}" shows a date before Adán`);
}
for (const k of TIMELINE) if (k.from < ADAN_YEAR && DIGIT.test(formatYear(k.from))) problems.push(`timeline: knot "${formatYear(k.from)}" shows a date`);
for (const p of [...places, ...features]) for (const key of ["from", "until"]) if (p[key] != null && p[key] < ADAN_YEAR) problems.push(`${p.id}: "${key}" before Adán`);

// The narrator's lengths, for the stories' durations. Said, not failed: a
// story without them only shows an estimate.
if (JSON.stringify(JSON.parse(readFileSync(NARRATION_FILE, "utf8"))) !== JSON.stringify(recordings))
  console.warn("Note: the recordings changed: run node scripts/narration-seconds.mjs (the durations in «Historias»)");

if (problems.length) {
  console.error(`\n${problems.length} problems:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("No problems found.");
