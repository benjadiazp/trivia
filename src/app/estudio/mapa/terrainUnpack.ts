// The height files' row differences undone (scripts/build-terrain.mjs
// stores each sample as its difference from the one before it in the row,
// the first of a row from the one above). Shared by terrain.ts and its
// worker (terrain.worker.ts), which must not load the rest of terrain.ts.
export function undelta(delta: Int16Array, width: number) {
  const h = new Int16Array(delta.length);
  for (let i = 0; i < delta.length; i++) h[i] = i % width === 0 ? delta[i] + (i >= width ? h[i - width] : 0) : delta[i] + h[i - 1];
  return h;
}
