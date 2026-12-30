// The picture's colour grades, made in code (webgpu/post.ts lays them on).
// Each mood is a function of a display colour (sRGB, 0-1). The moods in
// force are mixed by their weights into one 32³ LUT on the CPU when the
// weights move, so each pixel pays a single lookup.
import type { StoryGrade } from "../sky";

type RGB = [number, number, number];
export type Mood = "warm" | "golden" | "night" | "storm" | "dust";
export const MOODS: Mood[] = ["warm", "golden", "night", "storm", "dust"];
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const sat = (c: RGB, s: number): RGB => {
  const l = lum(c);
  return [l + (c[0] - l) * s, l + (c[1] - l) * s, l + (c[2] - l) * s];
};
const contrast = (c: RGB, k: number, pivot = 0.45): RGB => [(c[0] - pivot) * k + pivot, (c[1] - pivot) * k + pivot, (c[2] - pivot) * k + pivot];
const scale = (c: RGB, m: RGB): RGB => [c[0] * m[0], c[1] * m[1], c[2] * m[2]];
/** Shadows toward one colour, highlights toward another (split toning). */
const split = (c: RGB, shadow: RGB, light: RGB, k: number): RGB => {
  const l = Math.min(1, Math.max(0, lum(c)));
  const s = (1 - l) * (1 - l) * k;
  const h = l * l * k;
  return [c[0] + (shadow[0] - 1) * s * c[0] + (light[0] - 1) * h * c[0], c[1] + (shadow[1] - 1) * s * c[1] + (light[1] - 1) * h * c[1], c[2] + (shadow[2] - 1) * s * c[2] + (light[2] - 1) * h * c[2]];
};
const lift = (c: RGB, amount: number, tint: RGB): RGB => [c[0] * (1 - amount) + amount * tint[0], c[1] * (1 - amount) + amount * tint[1], c[2] * (1 - amount) + amount * tint[2]];
const GRADES: Record<Mood, (c: RGB) => RGB> = {
  // A warm afternoon: a touch warmer and richer.
  warm: (c) => contrast(sat(scale(c, [1.035, 1.0, 0.94]), 1.07), 1.04),
  // Golden hour: amber light, cool shade, more colour.
  golden: (c) => contrast(sat(split(scale(c, [1.08, 1.0, 0.84]), [0.94, 0.98, 1.1], [1.06, 0.99, 0.86], 0.6), 1.12), 1.06),
  // Night: cool, less colour, the blacks a little blue; but what lamps and
  // fires light (the bright and warm, like the feast hall) keeps its warmth.
  night: (c) => {
    const g = lift(sat(scale(c, [0.9, 0.98, 1.1]), 0.72), 0.03, [0.3, 0.4, 0.7]);
    const l = lum(c);
    const t = Math.min(1, Math.max(0, (l - 0.3) / 0.4));
    const lit = t * t * (3 - 2 * t) * 0.85 * (c[0] >= c[2] ? 1 : 0.4);
    return [g[0] + (c[0] - g[0]) * lit, g[1] + (c[1] - g[1]) * lit, g[2] + (c[2] - g[2]) * lit];
  },
  // A grey storm or overcast: flat light, little colour, harder contrast.
  storm: (c) => contrast(sat(scale(c, [0.96, 0.99, 1.03]), 0.7), 1.08, 0.4),
  // Dust haze (the east wind): yellowed, washed, blacks lifted.
  dust: (c) => lift(contrast(sat(scale(c, [1.07, 1.0, 0.8]), 0.82), 0.9), 0.05, [1, 0.82, 0.55]),
};
export const LUT = 32;

const LAST = LUT - 1;

// Each mood's own table, worked out the first time it is in force: only the
// weights move after that, up to twelve times a second while a story's look
// or the hour changes. Working every mood out again each time took three
// times as long (2.6 ms against 0.9 in Node) and made an array or more per
// entry and mood, for the garbage collector to clear in some later frame.
const tables = new Map<Mood, Float64Array>();
function tableOf(mood: Mood) {
  let table = tables.get(mood);
  if (!table) {
    table = new Float64Array(LUT * LUT * LUT * 3);
    let i = 0;
    for (let b = 0; b < LUT; b++)
      for (let g = 0; g < LUT; g++)
        for (let r = 0; r < LUT; r++) {
          const o = GRADES[mood]([r / LAST, g / LAST, b / LAST]);
          table[i++] = o[0];
          table[i++] = o[1];
          table[i++] = o[2];
        }
    tables.set(mood, table);
  }
  return table;
}

/** `story`: a step's own look (sky.ts setStoryGrade) laid over the moods' mix, and how much of it. */
export function bakeLut(data: Uint8Array, weights: Record<Mood, number>, story: StoryGrade | null, amount: number) {
  const told = story && amount > 0.005 ? story : null;
  const active = MOODS.filter((m) => weights[m] > 0.005);
  const rest = Math.max(0, 1 - active.reduce((s, m) => s + weights[m], 0));
  const parts = active.map(tableOf);
  const shares = active.map((m) => weights[m]);
  const tint = told?.tint ?? [1, 1, 1];
  const saturation = told?.saturation ?? 1;
  const hard = told?.contrast ?? 1;
  let i = 0;
  let k = 0;
  for (let b = 0; b < LUT; b++)
    for (let g = 0; g < LUT; g++)
      for (let r = 0; r < LUT; r++, k += 3) {
        let o0 = (r / LAST) * rest;
        let o1 = (g / LAST) * rest;
        let o2 = (b / LAST) * rest;
        for (let p = 0; p < parts.length; p++) {
          o0 += parts[p][k] * shares[p];
          o1 += parts[p][k + 1] * shares[p];
          o2 += parts[p][k + 2] * shares[p];
        }
        if (told?.mood) {
          const o = GRADES[told.mood]([o0, o1, o2]);
          o0 += (o[0] - o0) * amount;
          o1 += (o[1] - o1) * amount;
          o2 += (o[2] - o2) * amount;
        } else if (told) {
          // contrast(sat(scale(c, tint), saturation), hard), without its arrays.
          const t0 = o0 * tint[0];
          const t1 = o1 * tint[1];
          const t2 = o2 * tint[2];
          const l = 0.2126 * t0 + 0.7152 * t1 + 0.0722 * t2;
          o0 += ((l + (t0 - l) * saturation - 0.45) * hard + 0.45 - o0) * amount;
          o1 += ((l + (t1 - l) * saturation - 0.45) * hard + 0.45 - o1) * amount;
          o2 += ((l + (t2 - l) * saturation - 0.45) * hard + 0.45 - o2) * amount;
        }
        data[i++] = Math.round(255 * Math.min(1, Math.max(0, o0)));
        data[i++] = Math.round(255 * Math.min(1, Math.max(0, o1)));
        data[i++] = Math.round(255 * Math.min(1, Math.max(0, o2)));
        data[i++] = 255;
      }
}
