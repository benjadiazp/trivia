// The map's units, in a module of its own that imports nothing, so any
// module can use them while it loads (models.ts and the ground's shaders
// import each other).

/** World units are 10 km: one metre is 0.0001. */
export const METER = 0.0001;
