// Sanity checks for all trivia questions. Usage: npm run check:questions
import { loadQuestions } from "./questions-lib.mjs";

// Games need this many questions; each category must be able to fill one.
const QUESTIONS_PER_GAME = 16;

const { existing, added } = loadQuestions();
const all = [...existing, ...added];
const problems = [];
const ids = new Set();

for (const q of all) {
  const where = `${q._id} (“${q.question.slice(0, 40)}…”)`;
  if (ids.has(q._id)) problems.push(`${where}: duplicate _id`);
  ids.add(q._id);
  for (const field of ["question", "answers", "correctAnswerIndex", "difficulty", "time", "category"]) {
    if (q[field] === undefined) problems.push(`${where}: missing ${field}`);
  }
  if (!Number.isInteger(q.correctAnswerIndex) || !q.answers[q.correctAnswerIndex]) {
    problems.push(`${where}: correctAnswerIndex doesn't point to an answer`);
  }
  const normalized = q.answers.map((a) => a.trim().toLowerCase());
  if (new Set(normalized).size !== normalized.length) {
    problems.push(`${where}: duplicate answer options`);
  }
  const answer = q.answers[q.correctAnswerIndex]?.toLowerCase();
  if (q.hint && answer && q.hint.toLowerCase().includes(answer)) {
    problems.push(`${where}: hint contains the answer`);
  }
}

const byCategory = {};
for (const q of all) byCategory[q.category] = (byCategory[q.category] ?? 0) + 1;
for (const [category, count] of Object.entries(byCategory)) {
  if (count < QUESTIONS_PER_GAME) {
    problems.push(`category “${category}” has ${count} questions, needs ${QUESTIONS_PER_GAME}`);
  }
}

console.log(`${all.length} questions (${existing.length} existing + ${added.length} new)`);
for (const [category, count] of Object.entries(byCategory)) console.log(`  ${category}: ${count}`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  problems.forEach((p) => console.log(`  - ${p}`));
  process.exit(1);
}
console.log("All checks passed.");
