// Which letters the rosco plays. A letter with too few words would repeat the
// same ones game after game (and with two teams each needs its own word), so
// it stays off the wheel until it has at least MIN_WORDS. Its words are kept:
// add more and it comes back on its own.
export const MIN_WORDS = 5;

/**
 * @template T
 * @param {Record<string, T[]>} wordsByLetter
 * @returns {Record<string, T[]>}
 */
export const activeLetters = (wordsByLetter) =>
  Object.fromEntries(Object.entries(wordsByLetter).filter(([, words]) => words.length >= MIN_WORDS));
