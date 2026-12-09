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

// --- Before Adán: the creative days ------------------------------------------
// Dated history starts with Adán. Before him the Bible gives no dates: the
// heavens and the earth may be billions of years old (Génesis 1:1), and each
// creative day lasted at least thousands of years, the Bible doesn't say how
// long (Perspicacia, «Creación» and «Día»). So the map shows those periods
// by name only, never with a year. Inside the code they are stand-in numbers
// before Adán's year, so the timeline, its events and its steps keep a single
// number line; formatYear turns any of them into the period's name, so a
// number can never reach the screen or the narrator.

/** Adán is created: the first date of the Bible's chronology (Toda Escritura, Estudio 3). */
export const ADAN_YEAR = -4026;
/** The periods before Adán, in order: index 0 is Génesis 1:1-2, then the six days. */
export const CREATION_PERIODS = [
  "En el principio",
  "Primer día creativo",
  "Segundo día creativo",
  "Tercer día creativo",
  "Cuarto día creativo",
  "Quinto día creativo",
  "Sexto día creativo",
];
// Stand-in numbers per period: internal only, never years.
const SPAN = 1000;
/** Where the stand-in numbers start (the beginning). */
export const CREATION_START = ADAN_YEAR - CREATION_PERIODS.length * SPAN;

/**
 * How far into creation a timeline value is: 0 at the beginning, 1 at the
 * start of the first day ... 7 at Adán; null from Adán on.
 * @param {number} year
 */
export const creationStage = (year) => (year < ADAN_YEAR ? Math.max(0, (year - CREATION_START) / SPAN) : null);

/** The timeline value of a stage (0 to 7). @param {number} stage */
export const stageYear = (stage) => Math.min(ADAN_YEAR - 1, Math.round(CREATION_START + stage * SPAN));

/** The name of the period a stage falls in. @param {number} stage */
export const periodName = (stage) => CREATION_PERIODS[Math.max(0, Math.min(CREATION_PERIODS.length - 1, Math.floor(stage)))];

/** "2018 a.E.C." or "33 E.C."; before Adán, the period's name (no year). */
export const formatYear = (/** @type {number} */ year) => {
  const stage = creationStage(year);
  if (stage !== null) return periodName(stage);
  return year < 0 ? `${(-year).toLocaleString("es")} a.E.C.` : `${year.toLocaleString("es")} E.C.`;
};

// --- The map's timeline ----------------------------------------------------------
// From the beginning to the end of Hechos. The slider isn't linear: each
// stretch between knots gets a share of its width (`weight`), so the busy
// first century (Jesús, Pablo's journeys) isn't squeezed into a few pixels,
// and the creative days take about a sixth of the bar, not almost all of it.
export const TIMELINE = [
  { from: CREATION_START, weight: 1.6 },
  { from: ADAN_YEAR, weight: 0.8 },
  { from: -2400, weight: 1 },
  { from: -2018, weight: 1 },
  { from: -1700, weight: 1 },
  { from: -1450, weight: 1 },
  { from: -1000, weight: 1 },
  { from: -500, weight: 1 },
  { from: -5, weight: 1 },
  { from: 40, weight: 1 },
  { from: 65, weight: 0 },
];
export const TIMELINE_END = TIMELINE[TIMELINE.length - 1].from;
export const TIMELINE_STEPS = 1000;
const TOTAL = TIMELINE.reduce((a, k) => a + k.weight, 0);
// Where each knot sits on the slider (0 to TIMELINE_STEPS).
const AT = TIMELINE.map((_, i) => (TIMELINE.slice(0, i).reduce((a, k) => a + k.weight, 0) / TOTAL) * TIMELINE_STEPS);
/** Where a knot starts on the slider (0 to TIMELINE_STEPS). @param {number} i */
export const knotPos = (i) => AT[i];

/** A timeline value's place on the slider. @param {number} year */
export const yearToPos = (year) => {
  const n = TIMELINE.length - 1;
  let i = TIMELINE.findIndex((k, j) => j < n && year >= k.from && year <= TIMELINE[j + 1].from);
  if (i < 0) i = year < TIMELINE[0].from ? 0 : n - 1;
  const [a, b] = [TIMELINE[i].from, TIMELINE[i + 1].from];
  return AT[i] + ((year - a) / (b - a)) * (AT[i + 1] - AT[i]);
};
/** The timeline value at a slider position. @param {number} pos */
export const posToYear = (pos) => {
  const n = TIMELINE.length - 1;
  let i = 0;
  while (i < n - 1 && pos > AT[i + 1]) i++;
  const [a, b] = [TIMELINE[i].from, TIMELINE[i + 1].from];
  return Math.round(a + (Math.min(Math.max(pos, AT[i]), AT[i + 1]) - AT[i]) / (AT[i + 1] - AT[i]) * (b - a));
};
