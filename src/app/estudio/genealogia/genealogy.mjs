// Genealogy logic, shared by the page and scripts/check-people.mjs: dates
// worked out from the ages the Bible gives, how two people are related, and
// the order of the rows.
//
// Years are numbers: negative before the common era (-2018 = 2018 a.E.C.),
// positive after it. There is no year 0: 1 a.E.C. is followed by 1 E.C.

/**
 * @typedef {{ year?: number, fatherAge?: number, afterPerson?: string, years?: number,
 *   around?: number, note?: string, source?: string }} Birth
 * @typedef {{ age?: number, afterChild?: number, year?: number, source?: string, how?: string }} Death
 * @typedef {{ id: string, names: string[], note?: string, sex: "m" | "f", father?: string,
 *   mother?: string, spouses?: string[], halfSiblings?: string[], born?: Birth, died?: Death,
 *   about?: string, refs?: string[], it?: string, itId?: string, auto?: boolean,
 *   unnamed?: boolean, reign?: Reign }} PersonData
 * @typedef {PersonData & { name: string, birthYear: number | null, birthExact: boolean,
 *   deathYear: number | null, deathExact: boolean, children: string[],
 *   allSpouses: string[] }} Person
 */

import { addYears, formatYear, yearsBetween } from "../years.mjs";

export { addYears, formatYear };

/** Works out every person's years and the links in both directions. */
export const resolvePeople = (/** @type {PersonData[]} */ data) => {
  /** @type {Map<string, Person>} */
  const byId = new Map(
    data.map((p) => [
      p.id,
      { ...p, name: p.names[0], birthYear: null, birthExact: false, deathYear: null, deathExact: false, children: [], allSpouses: [] },
    ])
  );
  for (const p of byId.values()) {
    for (const parent of [p.father, p.mother]) if (parent) byId.get(parent)?.children.push(p.id);
    for (const spouse of p.spouses ?? []) {
      if (!p.allSpouses.includes(spouse)) p.allSpouses.push(spouse);
      const other = byId.get(spouse);
      if (other && !other.allSpouses.includes(p.id)) other.allSpouses.push(p.id);
    }
  }

  /** @type {Set<string>} */
  const visiting = new Set();
  const birthOf = (/** @type {Person} */ p) => {
    if (p.birthYear !== null || !p.born) return;
    if (visiting.has(p.id)) throw new Error(`Birth dates depend on each other: ${p.id}`);
    visiting.add(p.id);
    const b = p.born;
    if (b.year !== undefined) {
      p.birthYear = b.year;
      p.birthExact = true;
    } else if (b.fatherAge !== undefined && p.father) {
      const father = /** @type {Person} */ (byId.get(p.father));
      birthOf(father);
      if (father.birthYear !== null) {
        p.birthYear = addYears(father.birthYear, b.fatherAge);
        p.birthExact = father.birthExact;
      }
    } else if (b.afterPerson && b.years !== undefined) {
      const other = /** @type {Person} */ (byId.get(b.afterPerson));
      birthOf(other);
      if (other.birthYear !== null) {
        p.birthYear = addYears(other.birthYear, b.years);
        p.birthExact = other.birthExact;
      }
    } else if (b.around !== undefined) {
      p.birthYear = b.around;
    }
    visiting.delete(p.id);
  };
  for (const p of byId.values()) birthOf(p);

  for (const p of byId.values()) {
    const d = p.died;
    if (!d || p.birthYear === null) continue;
    if (d.year !== undefined) {
      p.deathYear = d.year;
      p.deathExact = true;
    } else if (d.age !== undefined) {
      p.deathYear = addYears(p.birthYear, d.age);
      p.deathExact = p.birthExact;
    } else if (d.afterChild !== undefined) {
      // "After fathering X, he lived N more years" (Génesis 11).
      const child = p.children.map((id) => byId.get(id)).find((c) => c?.born?.fatherAge !== undefined);
      if (child?.born?.fatherAge !== undefined) {
        p.deathYear = addYears(p.birthYear, child.born.fatherAge + d.afterChild);
        p.deathExact = p.birthExact;
      }
    }
  }
  // Children by birth year; the ones without a year after them, in the order
  // the Bible lists them (the order of the data).
  const order = new Map([...byId.keys()].map((id, i) => [id, i]));
  const when = (/** @type {string} */ id) => byId.get(id)?.birthYear ?? Infinity;
  for (const p of byId.values()) {
    p.children.sort((a, b) => when(a) - when(b) || (order.get(a) ?? 0) - (order.get(b) ?? 0));
  }
  return byId;
};

/** Age at death, when both years are known. */
export const lifespan = (/** @type {Person} */ p) =>
  p.died?.age ?? (p.birthYear !== null && p.deathYear !== null ? yearsBetween(p.birthYear, p.deathYear) : null);

/** When they were born, in words: a year only when the Bible sets it. */
export const birthText = (/** @type {Person} */ p) =>
  p.birthExact && p.birthYear !== null ? formatYear(p.birthYear) : p.born?.note ?? "La Biblia no da fechas de su vida.";

/** Names compared without accents or capitals ("efrain" finds Efraín). */
export const plain = (/** @type {string} */ s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

/**
 * People whose name (or other name) matches what was typed: exact names
 * first, then names that start with it, then the rest. At most `limit`.
 * @param {Iterable<Person>} people @param {string} query @param {number} [limit]
 */
export const searchPeople = (people, query, limit = 40) => {
  const q = plain(query);
  if (!q) return [];
  /** @type {[Person, number][]} */
  const found = [];
  for (const p of people) {
    let rank = 9;
    for (const [i, n] of p.names.entries()) {
      const name = plain(n);
      const r = name === q ? 0 : name.startsWith(q) ? 2 : name.includes(q) ? 4 : 9;
      rank = Math.min(rank, r + (i > 0 ? 1 : 0));
    }
    if (rank < 9) found.push([p, rank]);
  }
  return found
    .sort((a, b) => a[1] - b[1] || a[0].name.localeCompare(b[0].name, "es"))
    .slice(0, limit)
    .map(([p]) => p);
};

/** When they died, in words; null when the Bible doesn't say. */
export const deathText = (/** @type {Person} */ p) => {
  const age = lifespan(p);
  const how = p.died?.how ?? "Murió";
  if (p.deathExact && p.deathYear !== null) return `${how} en ${formatYear(p.deathYear)}${age ? `, a los ${age} años` : ""}`;
  if (age) return `Vivió ${age} años`;
  return null;
};

// --- Relationships ---------------------------------------------------------

const parentsOf = (/** @type {Person} */ p) => /** @type {string[]} */ ([p.father, p.mother].filter(Boolean));

/** Every ancestor with its distance in generations (the person is 0). */
const ancestors = (/** @type {Map<string, Person>} */ byId, /** @type {string} */ id) => {
  /** @type {Map<string, number>} */
  const depth = new Map([[id, 0]]);
  const queue = [id];
  while (queue.length) {
    const current = /** @type {string} */ (queue.shift());
    const person = byId.get(current);
    if (!person) continue;
    for (const parent of parentsOf(person)) {
      if (!depth.has(parent)) {
        depth.set(parent, /** @type {number} */ (depth.get(current)) + 1);
        queue.push(parent);
      }
    }
  }
  return depth;
};

/** The chain of ids from `from` up to its ancestor `to`. */
const lineUp = (/** @type {Map<string, Person>} */ byId, /** @type {string} */ from, /** @type {string} */ to) => {
  /** @type {Map<string, string | null>} */
  const prev = new Map([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const current = /** @type {string} */ (queue.shift());
    if (current === to) break;
    const person = byId.get(current);
    if (!person) continue;
    for (const parent of parentsOf(person)) {
      if (!prev.has(parent)) {
        prev.set(parent, current);
        queue.push(parent);
      }
    }
  }
  /** @type {string[]} */
  const path = [];
  for (let at = /** @type {string | null | undefined} */ (to); at; at = prev.get(at)) path.unshift(at);
  return path; // from … to
};

const g = (/** @type {"m" | "f"} */ sex, /** @type {string} */ m, /** @type {string} */ f) => (sex === "f" ? f : m);

const DOWN = [
  null,
  ["hijo", "hija"],
  ["nieto", "nieta"],
  ["bisnieto", "bisnieta"],
  ["tataranieto", "tataranieta"],
];
const UP = [
  null,
  ["padre", "madre"],
  ["abuelo", "abuela"],
  ["bisabuelo", "bisabuela"],
  ["tatarabuelo", "tatarabuela"],
];

/** B's blood relationship to A, from their generations below the shared ancestor. */
const bloodTerm = (/** @type {"m" | "f"} */ sex, /** @type {number} */ a, /** @type {number} */ b, /** @type {boolean} */ fullSiblings) => {
  if (a === 0) {
    const t = DOWN[b];
    return t ? g(sex, t[0], t[1]) : g(sex, `descendiente (${b} generaciones después)`, `descendiente (${b} generaciones después)`);
  }
  if (b === 0) {
    const t = UP[a];
    return t ? g(sex, t[0], t[1]) : g(sex, `antepasado (${a} generaciones antes)`, `antepasada (${a} generaciones antes)`);
  }
  if (a === 1 && b === 1) return fullSiblings ? g(sex, "hermano", "hermana") : g(sex, "medio hermano", "media hermana");
  if (a === 1 && b === 2) return g(sex, "sobrino", "sobrina");
  if (a === 2 && b === 1) return g(sex, "tío", "tía");
  if (a === 1 && b === 3) return g(sex, "sobrino nieto", "sobrina nieta");
  if (a === 3 && b === 1) return g(sex, "tío abuelo", "tía abuela");
  if (a === 2 && b === 2) return g(sex, "primo hermano", "prima hermana");
  if (a === 2 && b === 3) return g(sex, "sobrino segundo", "sobrina segunda");
  if (a === 3 && b === 2) return g(sex, "tío segundo", "tía segunda");
  if (a === 3 && b === 3) return g(sex, "primo segundo", "prima segunda");
  return g(sex, "pariente", "pariente");
};

/**
 * How B is related to A, in words, and the people that link them.
 * @param {Map<string, Person>} byId @param {string} aId @param {string} bId
 * @returns {{ lines: string[], path: string[] }}
 */
export const relate = (byId, aId, bId) => {
  const a = /** @type {Person} */ (byId.get(aId));
  const b = /** @type {Person} */ (byId.get(bId));
  if (aId === bId) return { lines: [`Es la misma persona.`], path: [aId] };
  /** @type {string[]} */
  const lines = [];
  /** @type {string[]} */
  let path = [];
  const say = (/** @type {string} */ term) => `${b.name} es ${term} de ${a.name}`;

  if (a.allSpouses.includes(bId)) {
    lines.push(say(g(b.sex, "esposo", "esposa")));
    path = [aId, bId];
  }

  // Blood: the shared ancestor closest to both.
  const upA = ancestors(byId, aId);
  const upB = ancestors(byId, bId);
  let best = /** @type {{ id: string, a: number, b: number } | null} */ (null);
  for (const [id, da] of upA) {
    const db = upB.get(id);
    if (db === undefined) continue;
    if (!best || da + db < best.a + best.b) best = { id, a: da, b: db };
  }
  if (best) {
    const sameFather = !!a.father && a.father === b.father;
    const sameMother = !!a.mother && a.mother === b.mother;
    // Half siblings only when the Bible says the other parent differs.
    const otherDiffers =
      (sameFather && !!a.mother && !!b.mother && a.mother !== b.mother) ||
      (sameMother && !!a.father && !!b.father && a.father !== b.father) ||
      !!a.halfSiblings?.includes(bId) ||
      !!b.halfSiblings?.includes(aId);
    const term = bloodTerm(b.sex, best.a, best.b, !otherDiffers);
    const shared = /** @type {Person} */ (byId.get(best.id));
    let detail = "";
    if (best.a === 1 && best.b === 1 && otherDiffers) {
      detail = sameFather ? ` (mismo padre: ${shared.name})` : ` (misma madre: ${shared.name})`;
    } else if (best.a > 0 && best.b > 0 && !(best.a === 1 && best.b === 1)) {
      detail = ` (antepasado en común: ${shared.name})`;
    }
    lines.push(say(term) + detail);
    const left = lineUp(byId, aId, best.id); // a … shared
    const right = lineUp(byId, bId, best.id).reverse(); // shared … b
    if (!path.length) path = [...left, ...right.slice(1)];
  }

  // In-laws, through a spouse.
  const siblings = (/** @type {Person} */ x, /** @type {Person} */ y) =>
    x.id !== y.id && parentsOf(x).some((p) => parentsOf(y).includes(p));
  const married = a.allSpouses.includes(bId);
  for (const spouseId of a.allSpouses) {
    const spouse = /** @type {Person} */ (byId.get(spouseId));
    if (parentsOf(spouse).includes(bId)) lines.push(say(g(b.sex, "suegro", "suegra")));
    if (!married && siblings(spouse, b)) lines.push(say(g(b.sex, "cuñado", "cuñada")));
  }
  for (const childId of a.children) {
    if (byId.get(childId)?.allSpouses.includes(bId)) lines.push(say(g(b.sex, "yerno", "nuera")));
  }
  for (const spouseId of b.allSpouses) {
    if (!married && siblings(/** @type {Person} */ (byId.get(spouseId)), a)) lines.push(say(g(b.sex, "cuñado", "cuñada")));
  }

  // The spouse of one's father or mother, who is not a parent (José, the
  // husband of María, and Jesús).
  const stepParent = (/** @type {Person} */ x, /** @type {Person} */ y) => {
    for (const parent of parentsOf(y)) {
      const p = /** @type {Person} */ (byId.get(parent));
      if (p.allSpouses.includes(x.id) && !parentsOf(y).includes(x.id)) {
        lines.push(`${x.name} es ${g(x.sex, "esposo", "esposa")} de ${p.name}, ${g(p.sex, "el padre", "la madre")} de ${y.name}.`);
        if (!path.length) path = [x.id, p.id, y.id];
      }
    }
  };
  stepParent(a, b);
  stepParent(b, a);

  // An empty answer only means the links aren't in the tree yet.
  if (!lines.length) lines.push(`Este árbol todavía no muestra un parentesco entre ${a.name} y ${b.name}.`);
  return { lines: [...new Set(lines)], path };
};

// --- Layout ----------------------------------------------------------------

/**
 * The order of the rows: each person under their parents, children by birth,
 * and a spouse who has no parents in the tree right after their partner.
 * @param {Map<string, Person>} byId
 * @returns {string[]}
 */
export const rowOrder = (byId) => {
  /** @type {string[]} */
  const order = [];
  const placed = new Set();
  const place = (/** @type {string} */ id) => {
    if (placed.has(id)) return;
    placed.add(id);
    order.push(id);
    const person = /** @type {Person} */ (byId.get(id));
    // Spouses right after their partner, so couples sit together.
    // (A spouse whose parents are in the tree but not placed yet stays
    // under them instead.)
    for (const spouseId of person.allSpouses) {
      const spouse = /** @type {Person} */ (byId.get(spouseId));
      if (parentsOf(spouse).filter((p) => byId.has(p)).every((p) => placed.has(p))) place(spouseId);
    }
    // Children through the father first; a mother's children follow her
    // husband's line, so they are placed from the father.
    for (const childId of person.children) {
      const child = /** @type {Person} */ (byId.get(childId));
      const placedBy = child.father && byId.has(child.father) ? child.father : child.mother;
      if (placedBy === id) place(childId);
    }
  };
  const roots = [...byId.values()]
    .filter((p) => !parentsOf(p).some((id) => byId.has(id)))
    .filter((p) => !p.allSpouses.some((s) => placed.has(s)))
    .sort((a, b) => (a.birthYear ?? 0) - (b.birthYear ?? 0));
  for (const root of roots) {
    const hasPartnerWithParents = root.allSpouses.some((s) => parentsOf(/** @type {Person} */ (byId.get(s))).some((p) => byId.has(p)));
    if (!hasPartnerWithParents) place(root.id);
  }
  for (const id of byId.keys()) if (!placed.has(id)) place(id);
  return order;
};

// --- Depth -----------------------------------------------------------------

/**
 * The line of ancestors above a person, father first (mother when the father
 * isn't known), up to the oldest one in the tree: [parent, grandparent, …].
 * @param {Map<string, Person>} byId @param {string} id
 */
export const ancestorLine = (byId, id) => {
  /** @type {Person[]} */
  const line = [];
  const seen = new Set([id]);
  let p = byId.get(id);
  while (p) {
    const up = byId.get(p.father ?? "") ?? byId.get(p.mother ?? "");
    if (!up || seen.has(up.id)) break;
    seen.add(up.id);
    line.push(up);
    p = up;
  }
  return line;
};

/**
 * How far a person's descendants go: the number of generations, how many
 * people, and one of the furthest (the latest born, when years are known).
 * @param {Map<string, Person>} byId @param {string} id
 */
export const descendantsOf = (byId, id) => {
  let level = [id];
  const seen = new Set([id]);
  let generations = 0;
  let count = 0;
  /** @type {string[]} */
  let last = [];
  while (level.length) {
    /** @type {string[]} */
    const next = [];
    for (const x of level)
      for (const c of byId.get(x)?.children ?? [])
        if (!seen.has(c)) {
          seen.add(c);
          next.push(c);
        }
    if (!next.length) break;
    generations++;
    count += next.length;
    last = next;
    level = next;
  }
  const furthest = last
    .map((x) => /** @type {Person} */ (byId.get(x)))
    .sort((a, b) => (b.birthYear ?? -Infinity) - (a.birthYear ?? -Infinity))[0];
  return { generations, count, furthest: furthest ?? null };
};

// --- Reigns ------------------------------------------------------------------

/**
 * @typedef {{ id: string, kingdom: string, united?: boolean, from: number, to: number,
 *   approx?: boolean | string[], ageAtStart?: number, ageVerse?: string, source: string,
 *   note?: string }} Reign
 */

/**
 * Adds each king's reign (src/data/reigns.json) to their person and, when
 * the Bible gives their age when the reign began ("Josías tenía 8 años",
 * 2 Reyes 22:1), the birth year that follows from the JW date of the reign.
 * @param {PersonData[]} data @param {Reign[]} reigns
 * @returns {(PersonData & { reign?: Reign })[]}
 */
export const withReigns = (data, reigns) => {
  const byId = new Map(reigns.map((r) => [r.id, r]));
  return data.map((p) => {
    const r = byId.get(p.id);
    if (!r) return p;
    const q = { ...p, reign: r };
    if (!p.born && r.ageAtStart !== undefined) {
      const fromApprox = r.approx === true || (Array.isArray(r.approx) && r.approx.includes("from"));
      const year = addYears(r.from, -r.ageAtStart);
      q.born = fromApprox
        ? { around: year, note: `Tenía ${r.ageAtStart} años al empezar a reinar, hacia ${formatYear(r.from)} (${r.ageVerse}).` }
        : { year, source: `${r.ageVerse}; ${r.source}` };
    }
    return q;
  });
};

/** "Rey de Judá, 659–628 a.E.C." (the years as the JW chronology gives them). */
export const reignText = (/** @type {Reign} */ r, /** @type {"m" | "f"} */ sex) => {
  const title = sex === "f" ? "Reina" : "Rey";
  const where = r.united ? "de Israel (reino unido)" : `de ${r.kingdom}`;
  const approx = r.approx ? "hacia " : "";
  return `${title} ${where}, ${approx}${Math.abs(r.from)}–${formatYear(r.to)}`;
};

/** @type {WeakMap<Map<string, Person>, Map<string, { up: number, down: number }>>} */
const depthCache = new WeakMap();
/**
 * Generations above (to the oldest ancestor in the tree) and below (to the
 * furthest descendant), remembered per person: the cards show them everywhere.
 * @param {Map<string, Person>} byId @param {string} id
 */
export const generationsOf = (byId, id) => {
  let cache = depthCache.get(byId);
  if (!cache) depthCache.set(byId, (cache = new Map()));
  let d = cache.get(id);
  if (!d) cache.set(id, (d = { up: ancestorLine(byId, id).length, down: descendantsOf(byId, id).generations }));
  return d;
};
