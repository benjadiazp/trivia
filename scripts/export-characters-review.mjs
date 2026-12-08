// Writes docs/quien-soy.md, the list of ¿Quién soy? characters for review.
// Usage: npm run review:quien (generated file: never edit it by hand)
import { readFileSync, writeFileSync } from "fs";
import { QUIEN_CAST } from "./quien-cast.mjs";

const characters = JSON.parse(readFileSync(new URL("../src/data/characters.json", import.meta.url), "utf8"));
const lines = [
  "# ¿Quién soy? · personajes",
  "",
  "Generado con `npm run review:quien` desde `src/data/characters.json`. No editar a mano.",
  "",
  `${characters.length} personajes. Las pistas van de la más difícil (5 puntos) a la más fácil (1 punto).`,
  "Se leen en voz alta: ninguna dice el nombre.",
  "",
];
for (const { name, note, clues } of characters) {
  lines.push(`## ${name}${note ? ` (${note})` : ""}`, "", `Voz: ${QUIEN_CAST[name]?.name ?? "—"}`, "");
  clues.forEach(({ text, source }, i) => lines.push(`${i + 1}. ${text} *(${source})*`));
  lines.push("");
}
writeFileSync(new URL("../docs/quien-soy.md", import.meta.url), lines.join("\n"));
console.log(`docs/quien-soy.md: ${characters.length} characters`);
