/**
 * A short key for a line the narrator reads, for src/data/narration-seconds.json:
 * the line itself would double the text the page downloads. Made from the
 * text, so a line rewritten and not recorded again has no (wrong) length.
 * Shared by the page (stories.ts) and scripts/narration-seconds.mjs.
 * @param {string} text
 */
export const narrationKey = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};
