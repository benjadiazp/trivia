// Sanity checks for the genealogy (src/data/people.json). Usage: npm run check:genealogia
import { readFileSync } from "fs";
import { formatYear, relate, resolvePeople, withReigns } from "../src/app/estudio/genealogia/genealogy.mjs";

const data = JSON.parse(readFileSync(new URL("../src/data/people.json", import.meta.url), "utf8"));
const problems = [];
const ids = new Set();
for (const p of data) {
  if (ids.has(p.id)) problems.push(`${p.id}: repeated id`);
  ids.add(p.id);
  if (!p.names?.length) problems.push(`${p.id}: no name`);
  if (p.sex !== "m" && p.sex !== "f") problems.push(`${p.id}: sex must be "m" or "f"`);
  for (const link of ["father", "mother"]) if (p[link] && !ids.has(p[link]) && !data.some((q) => q.id === p[link])) problems.push(`${p.id}: unknown ${link} ${p[link]}`);
  for (const s of [...(p.spouses ?? []), ...(p.halfSiblings ?? [])]) if (!data.some((q) => q.id === s)) problems.push(`${p.id}: unknown person ${s}`);
  if (!p.refs?.length) problems.push(`${p.id}: no Bible reference`);
  // Most people have no dates; the ones that do must say where they come from.
  const b = p.born;
  if (b && b.around === undefined && !b.source) problems.push(`${p.id}: a birth worked out from the Bible needs its source`);
  if (b && b.around !== undefined && !b.note) problems.push(`${p.id}: an approximate birth needs a note saying why`);
  if (p.auto && !p.it) problems.push(`${p.id}: imported without its Perspicacia article`);
  if (p.auto && (p.born || p.died)) problems.push(`${p.id}: imported people get dates by hand only (move it out of the import)`);
  if (p.died && !p.died.source) problems.push(`${p.id}: death without a source`);
}

// Kings' reigns (TNM apéndice A6; Perspicacia, «Cronología»): each one names
// a real person, ends after it starts, and the birth years worked out from
// the age at the start must fit the family (checked below with the rest).
const { reigns } = JSON.parse(readFileSync(new URL("../src/data/reigns.json", import.meta.url), "utf8"));
for (const r of reigns) {
  if (!ids.has(r.id)) problems.push(`reign: unknown person ${r.id}`);
  if (r.to < r.from) problems.push(`reign of ${r.id} ends before it starts`);
  if (!r.source) problems.push(`reign of ${r.id} has no source`);
  if ((r.ageAtStart === undefined) !== (r.ageVerse === undefined)) problems.push(`reign of ${r.id}: an age needs its verse`);
}
const byId = resolvePeople(withReigns(data, reigns));

// The years worked out from the ages must land on the dates of the JW
// chronology ("Toda Escritura", Estudio 3; Perspicacia, "Cronología").
const ANCHORS = {
  "adan born": -4026,
  "noe born": -2970,
  "matusalen died": -2370, // the year of the Flood
  "sem born": -2468,
  "arpaksad born": -2368, // two years after the Flood
  "tare died": -1943, // Abrahán crosses the Éufrates, at 75
  "abrahan born": -2018,
  "abrahan died": -1843,
  "isaac born": -1918,
  "isaac died": -1738,
  "ismael born": -1932,
  "ismael died": -1795,
  "sara died": -1881,
  "jacob born": -1858,
  "jacob died": -1711,
  "jose born": -1767,
  "jose died": -1657,
  "moises born": -1593,
  "moises died": -1473, // 120 years old (Deuteronomio 34:7)
  "aaron born": -1597, // died 1474 at 123 (Perspicacia, «Aarón»)
  "aaron died": -1474,
  "jesus born": -2,
  "jesus died": 33,
  "juan-bautista born": -2,
};
for (const [key, expected] of Object.entries(ANCHORS)) {
  const [id, which] = key.split(" ");
  const p = byId.get(id);
  const got = which === "born" ? p?.birthYear : p?.deathYear;
  if (got !== expected) problems.push(`${key}: worked out ${got === null || got === undefined ? "nothing" : formatYear(got)}, the chronology says ${formatYear(expected)}`);
}
// Jacob was 130 when he entered Egypt in 1728 a.E.C. (Génesis 47:9).
if (byId.get("jacob")?.birthYear !== -1728 - 130) problems.push("jacob: 130 years old in 1728 a.E.C. doesn't match");

// Jacob married Lea and Raquel in 1774 a.E.C. and went back to Canaán in
// 1761 a.E.C.: his children but Benjamín are born in between, Benjamín after.
for (const p of byId.values()) {
  if (p.father !== "jacob" || p.birthYear === null) continue;
  const [from, to] = p.id === "benjamin" ? [-1761, -1750] : [-1774, -1761];
  if (p.birthYear <= from || p.birthYear > to) problems.push(`${p.id}: born ${formatYear(p.birthYear)}, outside ${formatYear(from)}–${formatYear(to)}`);
}

// Nobody born before the Flood outlives it, except Noé and his sons.
const FLOOD = -2370;
const survivors = new Set(["noe", "sem", "cam", "jafet"]);
for (const p of byId.values()) {
  if (p.birthYear !== null && p.birthYear < FLOOD && p.deathYear !== null && p.deathYear > FLOOD && !survivors.has(p.id))
    problems.push(`${p.id}: born before the Flood but dies after it`);
}

// Fathers are men and mothers are women.
for (const p of byId.values()) {
  if (p.father && byId.get(p.father)?.sex !== "m") problems.push(`${p.id}: father ${p.father} is not a man`);
  if (p.mother && byId.get(p.mother)?.sex !== "f") problems.push(`${p.id}: mother ${p.mother} is not a woman`);
}

// People who share a name need a note to tell them apart.
const byName = new Map();
for (const p of byId.values()) byName.set(p.name, [...(byName.get(p.name) ?? []), p]);
for (const [name, group] of byName) {
  if (group.length > 1) for (const p of group) if (!p.note) problems.push(`${p.id}: shares the name ${name} but has no note`);
}

// Children are born after their parents and while their father is alive.
for (const p of byId.values()) {
  for (const parentId of [p.father, p.mother].filter(Boolean)) {
    const parent = byId.get(parentId);
    if (parent?.birthYear != null && p.birthYear != null && p.birthYear <= parent.birthYear)
      problems.push(`${p.id}: born before or with their parent ${parentId}`);
  }
  if (p.birthExact && p.deathYear !== null && p.deathYear < p.birthYear) problems.push(`${p.id}: dies before being born`);
}

// No one is their own ancestor.
for (const p of byId.values()) {
  const seen = new Set();
  const stack = [p.father, p.mother].filter(Boolean);
  while (stack.length) {
    const id = stack.pop();
    if (id === p.id) { problems.push(`${p.id}: is their own ancestor`); break; }
    if (seen.has(id)) continue;
    seen.add(id);
    const q = byId.get(id);
    if (q) stack.push(...[q.father, q.mother].filter(Boolean));
  }
}

// Known relationships, as the tool must say them.
const EXPECTED = [
  ["jose", "benjamin", "Benjamín es hermano de José"],
  ["jose", "ruben", "Rubén es medio hermano de José (mismo padre: Jacob)"],
  ["isaac", "ismael", "Ismael es medio hermano de Isaac (mismo padre: Abrahán)"],
  ["abrahan", "lot", "Lot es sobrino de Abrahán"],
  ["jacob", "laban", "Labán es tío de Jacob"],
  ["jacob", "laban", "Labán es suegro de Jacob"],
  ["abrahan", "sara", "Sara es esposa de Abrahán"],
  ["abrahan", "sara", "Sara es media hermana de Abrahán (mismo padre: Taré)"],
  ["noe", "abrahan", "Abrahán es descendiente (10 generaciones después) de Noé"],
  ["jacob", "esau", "Esaú es hermano de Jacob"],
  ["jacob", "lea", "Lea es prima hermana de Jacob"],
  ["isaac", "jacob", "Jacob es hijo de Isaac"],
  ["jose", "abrahan", "Abrahán es bisabuelo de José"],
  ["moises", "aaron", "Aarón es hermano de Moisés"],
  ["moises", "levi", "Leví es bisabuelo de Moisés"],
  ["timoteo", "loida", "Loida es abuela de Timoteo"],
  ["jesus", "jose-carpintero", "José es esposo de María, la madre de Jesús."],
  ["abrahan", "david", "David es descendiente (13 generaciones después) de Abrahán"],
  ["david", "salomon", "Salomón es hijo de David"],
  ["boaz", "rut", "Rut es esposa de Boaz"],
  ["rut", "david", "David es bisnieto de Rut"],
  ["samuel", "elcana-4", "Elcaná es padre de Samuel"],
  ["maria", "heli", "Helí es padre de María"],
];

// The long lines the Bible gives must stay unbroken, father to father, back
// to Adán: the kings of Judá to Zorobabel (1 Crónicas 3), Mateo 1 and Lucas 3
// (María's line, through her father Helí).
for (const [from, steps] of [["zorobabel", 53], ["jose-carpintero", 63], ["heli", 71], ["maria", 72]]) {
  let p = byId.get(from);
  let n = 0;
  while (p && p.id !== "adan") {
    p = byId.get(p.father ?? "");
    n++;
  }
  if (!p || n !== steps - 1) problems.push(`line ${from} → adan: broken or changed (${p ? n + 1 : "broken at " + n} generations, expected ${steps})`);
}
for (const [a, b, line] of EXPECTED) {
  const { lines } = relate(byId, a, b);
  if (!lines.some((l) => l.startsWith(line))) problems.push(`relation ${a} → ${b}: expected "${line}", got "${lines.join(" | ")}"`);
}

const exact = [...byId.values()].filter((p) => p.birthExact).length;
console.log(`${byId.size} people, ${exact} with exact dates`);
if (problems.length) {
  console.error(`\n${problems.length} problems:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("No problems found.");
