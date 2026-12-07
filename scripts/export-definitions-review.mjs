// Writes docs/rosco-palabras.md: every rosco word, letter by letter, to
// review. Usage: npm run review:rosco
import { mkdirSync, writeFileSync } from "fs";
import { loadDefinitions } from "./definitions-lib.mjs";
import { MIN_WORDS } from "../src/data/rosco-letters.mjs";

const { existing, added, all, active } = loadDefinitions();
const off = Object.keys(all).filter((letter) => !active[letter]);

// Original words that were corrected, and ones worth a second look.
const NOTES = {
  "Abrahán": "Corregida: antes decía «Padre de la fe, primer patriarca, amigo de Dios» (Romanos 4:11; Santiago 2:23).",
  "Atalaya": "Corregida: antes decía «Revista que publica las buenas nuevas del Reino» (ahora usa el lema de la revista).",
  "Canaán": "Corregida: decía «Abraham» en vez de «Abrahán», como en la TNM.",
  "David": "Corregida: «Rey» con minúscula.",
  "Ébed-Mélec": "Corregida la ortografía: la TNM escribe «Ébed-Mélec» (Jeremías 38:7).",
  "Gehena": "Corregida: antes decía «Lugar de destrucción eterna»; la Gehena es un símbolo, no un lugar.",
  "Hormiga": "Corregida: antes decía «ejemplo de perseverancia y determinación» (Proverbios 6:6).",
  "Isaac": "Corregida: decía «Abraham» en vez de «Abrahán».",
  "Míriam": "Corregida la ortografía: la TNM escribe «Míriam» (Éxodo 15:20).",
  "Nehemías": "Corregida: era gobernador de Judá, y la TNM habla de «la muralla» (Nehemías 2:17).",
  "Zacarías": "Corregida: tenía la misma definición que Isaías (Esdras 5:1).",
  "Vida": "Para revisar: la definición es muy general.",
  "Tumba": "Para revisar: la definición es muy general.",
  "Vino": "Para revisar: la definición es muy general.",
};

const count = (set) => Object.values(set).reduce((sum, words) => sum + words.length, 0);
const isNew = (letter, word) => added[letter]?.some((w) => w.word === word);

let md = `# Palabras del Rosco para revisar

${count(all)} palabras: ${count(existing)} que ya estaban y ${count(added)} nuevas (🆕).
Las nuevas se escribieron a partir de la biblioteca de wol.jw.org y jw.org (TNM, Perspicacia, revistas) e indican
el texto con el que se comprobaron (**Fuente**). Las que ya estaban y se
corrigieron, o que conviene mirar, tienen una nota (📝).

En cada partida se elige una palabra al azar por letra (con dos equipos, una
distinta para cada equipo). Cada definición se lee en voz alta: «¡Con A!» y
luego la definición, sin decir la palabra. La B y la V se anuncian «¡Con B de
burro!» y «¡Con V de vaca!», porque suenan igual.

Una letra con menos de ${MIN_WORDS} palabras no aparece en el rosco (se
repetirían mucho); sus palabras se guardan y vuelve sola al tener ${MIN_WORDS}.
${off.length ? `Ahora el rosco tiene ${Object.keys(active).length} letras; fuera: ${off.join(", ")} (⏸️ en la tabla).` : `Ahora el rosco tiene las ${Object.keys(active).length} letras.`}

Este archivo se genera desde \`src/data/definitions.ts\` y
\`src/data/definitions-new.ts\` con \`npm run review:rosco\`: para corregir algo,
edita esos archivos (o pídeselo a Claude) y vuelve a generar este.

| Letra | Palabras |
| --- | --- |
${Object.entries(all).map(([l, w]) => `| ${l}${active[l] ? "" : " ⏸️"} | ${w.length} |`).join("\n")}
`;

for (const [letter, words] of Object.entries(all)) {
  md += `\n## ${letter} (${words.length})${active[letter] ? "" : " ⏸️ fuera del rosco"}\n\n`;
  for (const { word, definition, source } of words) {
    md += `- ${isNew(letter, word) ? "🆕 " : ""}**${word}**: ${definition}`;
    if (source) md += `  \n  *Fuente: ${source}*`;
    if (NOTES[word]) md += `  \n  📝 ${NOTES[word]}`;
    md += "\n";
  }
}

mkdirSync(new URL("../docs/", import.meta.url), { recursive: true });
writeFileSync(new URL("../docs/rosco-palabras.md", import.meta.url), md);
console.log(`Wrote docs/rosco-palabras.md (${count(all)} words)`);
