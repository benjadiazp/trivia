// Words for family roles and short date lines, shared by the family view and
// the timeline.
import { formatYear } from "../years.mjs";

/** @typedef {import("./genealogy.mjs").Person} Person */

const WORDS = {
  parent: ["padre", "madre"],
  child: ["hijo", "hija"],
  spouse: ["esposo", "esposa"],
  sibling: ["hermano", "hermana"],
};

/** "padre", "hija", "esposa"… by the person's sex. */
export const roleWord = (/** @type {Person} */ p, /** @type {keyof typeof WORDS} */ kind) =>
  WORDS[kind][p.sex === "f" ? 1 : 0];

/** "2018–1843 a.E.C.", "hacia 1773 a.E.C." or "Sin fechas en la Biblia". */
export const lifeLine = (/** @type {Person} */ p) => {
  if (p.birthYear === null) return "Sin fechas en la Biblia";
  if (!p.birthExact) return `Hacia ${formatYear(p.birthYear)}`;
  if (p.deathYear === null) return `Nació en ${formatYear(p.birthYear)}`;
  const sameEra = p.birthYear < 0 === p.deathYear < 0;
  return sameEra
    ? `${Math.abs(p.birthYear).toLocaleString("es")}–${formatYear(p.deathYear)}`
    : `${formatYear(p.birthYear)} – ${formatYear(p.deathYear)}`;
};

/**
 * Who a row is, in a few words, for the timeline: "hijo de Taré",
 * "esposa de Abrahán". A spouse placed next to her husband is named by the
 * marriage; anyone else by their parents.
 * @param {Person} p
 * @param {Map<string, Person>} byId
 * @param {string | undefined} rowAbove the id of the person in the row above
 */
export const caption = (p, byId, rowAbove) => {
  const above = rowAbove ? byId.get(rowAbove) : undefined;
  const spouseAbove = above && p.allSpouses.includes(above.id) ? above : undefined;
  const parentNames = [p.father, p.mother].map((id) => (id ? byId.get(id)?.name : undefined)).filter(Boolean);
  if (spouseAbove) return `${roleWord(p, "spouse")} de ${spouseAbove.name}`;
  // Wives placed under their own father also say whose wife they were.
  const spouses = p.sex === "f" ? p.allSpouses.map((id) => byId.get(id)?.name).filter(Boolean) : [];
  return [
    parentNames.length ? `${roleWord(p, "child")} de ${parentNames.join(" y ")}` : "",
    spouses.length ? `${roleWord(p, "spouse")} de ${spouses.join(" y ")}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
};
