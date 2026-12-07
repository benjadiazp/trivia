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

// Only the letter and definition are read: saying the word would give it away.
// The letter is kept because the player can't see the screen.
/** @param {{ letter: string, definition: string }} word */
export const wordToSpeech = (word) => `${word.letter}. ${word.definition}`;

/** @param {string} name */
export const turnToSpeech = (name) => `Turno de ${name}.`;

// Spanish letter names, so "H." is read "Hache" and "W." "Doble ve".
export const LETTER_NAMES = {
  A: "A", B: "Be", C: "Ce", D: "De", E: "E", F: "Efe", G: "Ge", H: "Hache",
  I: "I", J: "Jota", K: "Ka", L: "Ele", M: "Eme", N: "Ene", Ñ: "Eñe", O: "O",
  P: "Pe", Q: "Cu", R: "Erre", S: "Ese", T: "Te", U: "U", V: "Ve",
  W: "Doble ve", X: "Equis", Y: "Ye", Z: "Zeta",
};
