// Years shared by the study tools. Numbers: negative before the common era
// (-2018 = 2018 a.E.C.), positive after it. There is no year 0: 1 a.E.C. is
// followed by 1 E.C.

/** Adds years across the boundary between the eras. */
export const addYears = (/** @type {number} */ year, /** @type {number} */ years) => {
  const astronomical = (year < 0 ? year + 1 : year) + years;
  return astronomical <= 0 ? astronomical - 1 : astronomical;
};

/** Years between two dates, across the boundary between the eras. */
export const yearsBetween = (/** @type {number} */ from, /** @type {number} */ to) =>
  to - from - (from < 0 && to > 0 ? 1 : 0);

/** "2018 a.E.C." or "33 E.C." */
export const formatYear = (/** @type {number} */ year) =>
  year < 0 ? `${(-year).toLocaleString("es")} a.E.C.` : `${year.toLocaleString("es")} E.C.`;
