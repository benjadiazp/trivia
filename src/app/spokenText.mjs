// The lines the games read aloud. Shared by the game (browser voice and
// recorded clips) and by scripts/generate-voice.mjs, so a recorded clip is
// always found under exactly the text the game asks for.

/** Expand things a voice would otherwise read letter by letter or as a time. */
export const toSpokenText = (/** @type {string} */ text) =>
  text
    .replace(/\ba\.\s?E\.\s?C\./g, "antes de la era común")
    .replace(/\bE\.\s?C\./g, "de la era común")
    .replace(/(\d+):(\d+)/g, "$1, versículo $2");

/** The narrator's reading of a step of a story on the map: its title, then its text. @param {{ title: string, text: string }} event */
export const storyStepToSpeech = (event) => toSpokenText(`${event.title}. ${event.text}`);

/** One option as read aloud: "A: Moisés." @param {string} answer @param {number} index */
export const optionToSpeech = (answer, index) => `${String.fromCharCode(65 + index)}: ${answer}.`;

/** @param {{ question: string, answers: string[] }} question */
export const questionToSpeech = (question) =>
  [question.question, ...question.answers.map(optionToSpeech)].join(" ");

// After 50/50 the two options left keep their letters (e.g. B and D): the
// question and each option are separate recordings, read one after another.
/** @param {{ question: string, answers: string[] }} question @param {number[]} removed */
export const reducedQuestionToSpeech = (question, removed) => [
  question.question,
  ...remainingOptionsToSpeech(question, removed),
];
/** @param {{ question: string, answers: string[] }} question @param {number[]} removed */
export const remainingOptionsToSpeech = (question, removed) =>
  question.answers.map(optionToSpeech).filter((_, i) => !removed.includes(i));

/** @param {string} hint */
export const hintToSpeech = (hint) => `Pista: ${hint}`;

// B and V sound the same in Spanish: the host says which one, briefly.
/** @type {Record<string, string>} */
export const LETTER_HINTS = { B: "de burro", V: "de vaca" };

// The letter is announced with emphasis, like a host ("¡Con A!", "¡Con B de
// burro!"), then the definition is read. The word itself is never said: it
// would give it away. `name` is how the recording spells the letter.
/** @param {string} letter @param {string} [name] */
export const letterToSpeech = (letter, name = letter) =>
  `¡Con ${name}${LETTER_HINTS[letter] ? ` ${LETTER_HINTS[letter]}` : ""}!`;
/** @param {{ letter: string, definition: string }} word */
export const wordToSpeech = (word) => [letterToSpeech(word.letter), word.definition];

/** @param {string} name */
export const turnToSpeech = (name) => `Turno de ${name}.`;

// Spanish letter names for the recordings, so H is read "Hache" and W
// "Doble ve". Spelled the way the recorded voice gets them right: "Ge" came
// out garbled; "Je" was heard as "Y".
export const LETTER_NAMES = {
  A: "A", B: "Be", C: "Ce", D: "De", E: "E", F: "Efe", G: "ge", H: "Hache",
  I: "i", J: "Jota", K: "Ka", L: "Ele", M: "Eme", N: "Ene", Ñ: "Eñe", O: "O",
  P: "Pe", Q: "Cu", R: "Erre", S: "Ese", T: "Te", U: "U", V: "Ve",
  W: "Doble ve", X: "Equis", Y: "Ye", Z: "Zeta",
};

// Host reactions (trivia). Picked at random so the game doesn't repeat itself.
export const CORRECT_REACTIONS = [
  "¡Correcto!",
  "¡Excelente!",
  "¡Muy bien!",
  "¡Así se hace!",
  "¡Impresionante!",
  "¡Exacto!",
];
export const randomReaction = () =>
  CORRECT_REACTIONS[Math.floor(Math.random() * CORRECT_REACTIONS.length)];

/** @param {number} streak */
export const streakToSpeech = (streak) => `¡Racha de ${streak}!`;
/** @param {string} prizeName e.g. "un oso" */
export const securedToSpeech = (prizeName) => `¡Aseguraste ${prizeName}!`;
/** @param {string} prizeName @param {boolean} won */
export const prizeToSpeech = (prizeName, won) => `¡${won ? "Ganaste" : "Te llevas"} ${prizeName}!`;
/** @param {string} answer */
export const correctAnswerToSpeech = (answer) => `La respuesta correcta era ${answer}.`;

// End of a rosco round. In a team game, after the first team's round and
// after both.
/** @param {number} guessed */
const aciertos = (guessed) => `${guessed} ${guessed === 1 ? "acierto" : "aciertos"}`;
/** @param {string} name @param {number} guessed @param {string} next */
export const roscoNextTeamToSpeech = (name, guessed, next) =>
  `${name} acertó ${guessed}. Ahora le toca a ${next}.`;
/** @param {number} guessed */
export const roscoTieToSpeech = (guessed) => `¡Empate! Ambos equipos acertaron ${guessed}.`;
/** @param {string} name @param {number} guessed */
export const roscoWinnerToSpeech = (name, guessed) => `¡Gana ${name} con ${aciertos(guessed)}!`;

export const ROSCO_TIME_UP = "¡Se acabó el tiempo!";
export const ROSCO_COMPLETED = "¡Rosco completado!";
/** @param {number} guessed @param {number} total */
export const roscoScoreToSpeech = (guessed, total) => `Acertaste ${guessed} de ${total}.`;
export const ROSCO_RATINGS = [
  "¡Perfecto!",
  "¡Excelente!",
  "¡Muy bien!",
  "¡Buen intento!",
  "¡A seguir practicando!",
];
/** @param {number} guessed @param {number} total */
export const rating = (guessed, total) => {
  const ratio = guessed / total;
  if (ratio === 1) return ROSCO_RATINGS[0];
  if (ratio >= 0.8) return ROSCO_RATINGS[1];
  if (ratio >= 0.6) return ROSCO_RATINGS[2];
  if (ratio >= 0.4) return ROSCO_RATINGS[3];
  return ROSCO_RATINGS[4];
};

// ¿Quién soy? Each clue is read as written (its own recording); when the
// character is guessed or given up, the name is announced.
/** @param {string} name */
export const revealToSpeech = (name) => `¡Es ${name}!`;
/** @param {number} points @param {number} max */
export const quienScoreToSpeech = (points, max) => `Hiciste ${points} de ${max} puntos.`;

// End of a team game (trivia and ¿Quién soy?).
export const TIE = "¡Empate!";
/** @param {string} name */
export const winnerToSpeech = (name) => `¡Gana ${name}!`;
