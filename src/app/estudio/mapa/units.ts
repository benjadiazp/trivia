// The map's units, in a module of its own that imports nothing, so any
// module can use them while it loads (models.ts and the ground's shaders
// import each other).

/** World units are 10 km. */
export const UNIT_KM = 10;
export const METER = 1 / (UNIT_KM * 1000);

/** The wide map exaggerates heights sevenfold. At street level keep 1.5×. */
export const EXAGGERATION = 7;
export const NEAR_RELIEF = 1.5 / EXAGGERATION;
