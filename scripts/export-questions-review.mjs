// Writes docs/preguntas-nuevas.md: a readable list of the new questions to
// review. Usage: npm run review:questions
import { mkdirSync, writeFileSync } from "fs";
import { loadQuestions } from "./questions-lib.mjs";

const { added } = loadQuestions();
const letters = "ABCDEFG";

const byCategory = {};
for (const q of added) (byCategory[q.category] ??= []).push(q);

let md = `# Preguntas nuevas para revisar

${added.length} preguntas escritas a partir del texto de la TNM en wol.jw.org.
Cada una indica el texto con el que se comprobó (**Fuente**). La respuesta
correcta está marcada con ✅.

Este archivo se genera desde \`src/data/questions-new.ts\` con
\`npm run review:questions\`: para corregir algo, edita ese archivo (o pídeselo
a Claude) y vuelve a generar este.
`;

let n = 0;
for (const [category, questions] of Object.entries(byCategory)) {
  md += `\n## ${category} (${questions.length})\n`;
  for (const q of questions) {
    n++;
    md += `\n### ${n}. ${q.question}\n\n`;
    q.answers.forEach((answer, i) => {
      const correct = i === q.correctAnswerIndex;
      md += `- ${correct ? "✅ " : ""}${letters[i]}) ${correct ? `**${answer}**` : answer}\n`;
    });
    md += `\n- **Pista:** ${q.hint}\n- **Fuente:** ${q.source}\n- **Dificultad:** ${q.difficulty}/10 · \`${q._id}\`\n`;
  }
}

mkdirSync(new URL("../docs/", import.meta.url), { recursive: true });
writeFileSync(new URL("../docs/preguntas-nuevas.md", import.meta.url), md);
console.log(`Wrote docs/preguntas-nuevas.md (${added.length} questions)`);
