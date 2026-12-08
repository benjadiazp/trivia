// Writes docs/genealogia.md, the genealogy's people for review.
// Usage: npm run review:genealogia (generated file: never edit it by hand)
import { readFileSync, writeFileSync } from "fs";
import { birthText, deathText, resolvePeople, rowOrder } from "../src/app/estudio/genealogia/genealogy.mjs";

const data = JSON.parse(readFileSync(new URL("../src/data/people.json", import.meta.url), "utf8"));
const byId = resolvePeople(data);
const name = (id) => byId.get(id)?.name ?? id;
const imported = data.filter((p) => p.auto);
const lines = [
  "# Genealogía · personas",
  "",
  "Generado con `npm run review:genealogia` desde `src/data/people.json`. No editar a mano.",
  "",
  `${byId.size} personas: ${byId.size - imported.length} escritas a mano, con fechas de la cronología de "Toda Escritura", Estudio 3, y ${imported.length} tomadas de la Biblia con Perspicacia para distinguir a quienes comparten nombre (ver \`plans/genealogia-import.md\`).`,
  "",
  "## Personas con fechas (escritas a mano)",
  "",
];
for (const id of rowOrder(byId)) {
  const p = byId.get(id);
  if (p.auto) continue;
  const born = p.birthExact ? `nació en ${birthText(p)}` : `fecha aproximada. ${birthText(p)}`;
  const death = deathText(p);
  const died = death ? `; ${death.charAt(0).toLowerCase()}${death.slice(1)}` : "";
  const family = [
    p.father && `padre: ${name(p.father)}`,
    p.mother && `madre: ${name(p.mother)}`,
    p.allSpouses.length && `esposa(s)/esposo: ${p.allSpouses.map(name).join(", ")}`,
  ].filter(Boolean).join("; ");
  lines.push(`### ${p.names.join(" / ")}${p.note ? ` (${p.note})` : ""}`, "");
  lines.push(`- **Fechas:** ${born}${died}`);
  const sources = [p.born?.source, p.died?.source].filter(Boolean);
  if (sources.length) lines.push(`- **Fuente de las fechas:** ${sources.join("; ")}`);
  if (family) lines.push(`- **Familia:** ${family}`);
  if (p.about) lines.push(`- ${p.about}`);
  if (p.it) lines.push(`- **Perspicacia:** «${p.it}»`);
  lines.push(`- **Textos:** ${p.refs.join("; ")}`, "");
}

// The imported people, by the book where the Bible first names them.
const bookOf = (p) => (p.refs?.[0] ?? "Sin texto").replace(/\s+\d.*$/, "");
const cell = (s) => String(s ?? "").replace(/\|/g, "/");
let book = null;
for (const p of imported) {
  const b = bookOf(p);
  if (b !== book) {
    book = b;
    lines.push("", `## ${b}`, "", "| Nombre | Quién es | Padre | Madre | Cónyuges | Textos | Perspicacia |", "|---|---|---|---|---|---|---|");
  }
  const q = byId.get(p.id);
  lines.push(
    `| ${cell(p.names.join(" / "))} | ${cell(p.note)} | ${cell(p.father && name(p.father))} | ${cell(p.mother && name(p.mother))} | ${cell(q.allSpouses.map(name).join(", "))} | ${cell(p.refs.join("; "))} | ${cell(p.it)} |`
  );
}
writeFileSync(new URL("../docs/genealogia.md", import.meta.url), lines.join("\n") + "\n");
console.log(`docs/genealogia.md: ${byId.size} people (${imported.length} imported)`);
