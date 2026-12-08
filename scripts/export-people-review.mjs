// Writes docs/genealogia.md, the genealogy's people for review.
// Usage: npm run review:genealogia (generated file: never edit it by hand)
import { readFileSync, writeFileSync } from "fs";
import { formatYear, lifespan, resolvePeople, rowOrder } from "../src/app/estudio/genealogia/genealogy.mjs";

const byId = resolvePeople(JSON.parse(readFileSync(new URL("../src/data/people.json", import.meta.url), "utf8")));
const name = (id) => byId.get(id)?.name ?? id;
const lines = [
  "# Genealogía · personas",
  "",
  "Generado con `npm run review:genealogia` desde `src/data/people.json`. No editar a mano.",
  "",
  `${byId.size} personas, de Adán a los hijos de Jacob. Las fechas siguen la cronología de "Toda Escritura", Estudio 3; las que la Biblia no da se marcan como aproximadas.`,
  "",
  "Fuera de esta primera versión: la línea de Caín, las naciones de Génesis 10, los descendientes de Ismael y de Esaú, y los nietos de Jacob (salvo Manasés y Efraín).",
  "",
];
for (const id of rowOrder(byId)) {
  const p = byId.get(id);
  const born = p.birthYear === null ? "—" : `${p.birthExact ? "" : "hacia "}${formatYear(p.birthYear)}`;
  const died = p.deathYear === null ? "" : ` → ${p.deathExact ? "" : "hacia "}${formatYear(p.deathYear)} (${lifespan(p)} años${p.died?.how ? `; ${p.died.how}` : ""})`;
  const family = [
    p.father && `padre: ${name(p.father)}`,
    p.mother && `madre: ${name(p.mother)}`,
    p.allSpouses.length && `esposa(s)/esposo: ${p.allSpouses.map(name).join(", ")}`,
  ].filter(Boolean).join("; ");
  lines.push(`## ${p.names.join(" / ")}${p.note ? ` (${p.note})` : ""}`, "");
  lines.push(`- **Fechas:** ${born}${died}`);
  const sources = [p.born?.source, p.born?.note, p.died?.source].filter(Boolean);
  if (sources.length) lines.push(`- **Fuente de las fechas:** ${sources.join("; ")}`);
  if (family) lines.push(`- **Familia:** ${family}`);
  if (p.about) lines.push(`- ${p.about}`);
  lines.push(`- **Textos:** ${p.refs.join("; ")}`, "");
}
writeFileSync(new URL("../docs/genealogia.md", import.meta.url), lines.join("\n"));
console.log(`docs/genealogia.md: ${byId.size} people`);
