// The lines the games read aloud. Shared by the game (browser voice and
// recorded clips) and by scripts/generate-voice.mjs, so a recorded clip is
// always found under exactly the text the game asks for.

/** Expand things a voice would otherwise read letter by letter or as a time. */
export const toSpokenText = (/** @type {string} */ text) =>
  text
    .replace(/\ba\.\s?E\.\s?C\./g, "antes de la era común")
    .replace(/\bE\.\s?C\./g, "de la era común")
    .replace(/(\d+):(\d+)/g, "$1, versículo $2");

/** @param {{ question: string, answers: string[] }} question */
export const questionToSpeech = (question) =>
  [
    question.question,
    ...question.answers.map((answer, i) => `${String.fromCharCode(65 + i)}: ${answer}.`),
  ].join(" ");

/** @param {string} hint */
export const hintToSpeech = (hint) => `Pista: ${hint}`;

// The letter is announced with energy, like a host ("¡Con la A!"), then the
// definition is read. The word itself is never said: it would give it away.
/** @param {string} letter */
export const letterToSpeech = (letter) => `¡Con la ${letter}!`;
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

// End of a rosco round.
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
