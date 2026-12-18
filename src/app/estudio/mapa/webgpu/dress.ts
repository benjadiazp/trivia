// Each person in a crowd dressed in their own colours (plans/estudio.md
// "People that don't repeat"). The generic people (an Israelite man, a
// woman, a farmer...) are a handful of Meshy models whose clothes are painted
// into their pictures, so the same tunic walked by again and again.
//
// scripts/models/dress-zones.mjs groups each model's picture into a few
// colours and says what each is (src/data/dress-zones.json): skin, hair,
// undyed cloth (linen, wool), dyed cloth, or something kept (belts,
// sandals). Each copy carries a code (packed here, in its second tint) and
// the shader moves every texel's group to the copy's own colours, keeping
// its folds and weave:
// - undyed cloth takes another natural shade, bleached linen to goat hair;
// - dyed cloth takes a dye of the time: madder, kermes, indigo, woad,
//   saffron, weld, walnut, pomegranate; purple only for one in a hundred;
// - skin a little lighter or darker, hair black to brown or going grey;
// - one person in four keeps the clothes the model was made with.
// Named characters keep their look (Jesús as the JW illustrations show
// him), soldiers and priests their uniform.
import { float, max, min, mix, smoothstep, uint, vec3 } from "three/tsl";
import ZONES from "@/data/dress-zones.json";
import { kitPick } from "./kit";

// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;

const rgbOf = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
/** Wool and linen as they come: bleached, cream, oatmeal, grey, sand, brown, goat hair, dun. */
const NATURAL = ["#ece6d8", "#e3dac6", "#cdbf9f", "#b9b3a6", "#c8b28a", "#a88b66", "#6b5440", "#8c8070"].map(rgbOf);
/** The dyes, faded as clothes worn in the sun are; the last but one is purple. */
const DYES = ["#8e3b2e", "#a8574a", "#3e4f72", "#6d7f9a", "#c49a3a", "#b07c3a", "#6b6f3e", "#5e4532", "#3a302a", "#9a5a3c", "#4f6660", "#7d6248", "#9c6b5a", "#8a9bb0", "#5c3a55", "#ddd2b8"].map(rgbOf);
const PURPLE = DYES.length - 2;
// The dyes anyone may wear (purple is picked apart, rarely): made once, not per copy placed.
const COMMON = DYES.map((_, i) => i).filter((i) => i !== PURPLE);

type Zone = [number, number, number, number, number];
const zones = ZONES as unknown as Record<string, { face: [number, number]; groups: Zone[] }>;
// ?vestir=0: everyone as modelled, to compare; ?vestirmascaras: what each
// texel was taken for (green skin, blue hair, white undyed, red dyed, grey kept).
const query = typeof window === "undefined" ? null : new URLSearchParams(location.search);
const ON = query?.get("vestir") !== "0";
const MASKS = query?.has("vestirmascaras") ?? false;
// ?llevar=N: everyone carries pick N (webgpu/kit.ts), to look at them.
const CARRY = query?.get("llevar") ? Number(query.get("llevar")) : null;

/** Whether a model's copies are dressed each their own way. */
export const dressable = (model: string) => ON && model in zones;

const rand = (seed: number, salt: number) => {
  let h = Math.imul(seed ^ Math.imul(salt, 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/**
 * A number per copy, from where it was first seen: a walker never changes
 * clothes as it moves, and a town built again (the same people in the same
 * places) dresses them the same. A copy not placed yet (at the origin, as
 * the countryside's pooled workers start) takes a running count instead,
 * or all of them would dress alike.
 */
const seeds = new WeakMap<object, number>();
let next = 1;
const seedOf = (copy: { position: { x: number; z: number } }) => {
  let seed = seeds.get(copy);
  if (seed === undefined) {
    const { x, z } = copy.position;
    seed = x === 0 && z === 0 ? Math.imul(next++, 0x9e3779b1) >>> 0 : (Math.imul(Math.round(x * 1e5), 73856093) ^ Math.imul(Math.round(z * 1e5), 19349663)) >>> 0;
    seeds.set(copy, seed);
  }
  return seed;
};

/**
 * The copy's code, written negative in its second tint (a house's roof tint
 * is positive; 0 none): natural shade (3 bits), dye (4), kept as modelled
 * (2: 0 kept), skin (3), hair (3: 7 grey), how light the clothes (3), what
 * they carry (3: webgpu/kit.ts). 21 bits, exact in a float.
 */
export function dressCode(model: string, copy: { position: { x: number; z: number } }): number {
  if (!dressable(model)) return 0;
  const seed = seedOf(copy);
  const pick = (salt: number, n: number) => Math.min(n - 1, Math.floor(rand(seed, salt) * n));
  const dye = rand(seed, 9) < 0.01 ? PURPLE : COMMON[pick(3, COMMON.length)];
  const code = pick(2, 8) | (dye << 3) | (pick(4, 4) << 7) | (pick(5, 8) << 9) | (pick(6, 8) << 12) | (pick(7, 8) << 15) | ((CARRY ?? kitPick(model, rand(seed, 11))) << 18);
  return -(code + 1);
}

/** What a copy carries (its 3-bit pick, webgpu/kit.ts), from its second tint. */
export const kitOf = (t: N): N => field(uint(max(t.negate().sub(1), 0)), 18, 3);
const field = (code: N, shift: number, bits: number): N => code.shiftRight(uint(shift)).bitAnd(uint((1 << bits) - 1));
const luma = (c: N): N => c.dot(vec3(0.2126, 0.7152, 0.0722));
/** A pick from a constant list by a node index: a chain of selects, the lists are short. */
const pickOf = (list: number[][], i: N): N => {
  let out: N = vec3(...list[0]);
  for (let k = 1; k < list.length; k++) out = i.equal(uint(k)).select(vec3(...list[k]), out);
  return out;
};

/**
 * The colour of a texel of a dressed person of this model (linear `rgb`);
 * `t` is the copy's second tint, its code when negative; `at` where the
 * texel is on the body (the model's metres, its own pose).
 */
export function dressAlbedo(model: string, rgb: N, t: N, at: N): N {
  const zone = zones[model];
  if (!zone) return rgb;
  const groups = zone.groups;
  // The face: no dye there, whatever colour a lit cheek comes nearest.
  const face: N = smoothstep(zone.face[0] - 0.015, zone.face[0] + 0.015, at.y).mul(smoothstep(zone.face[1] - 0.015, zone.face[1] + 0.015, at.z));
  const code: N = uint(max(t.negate().sub(1), 0));
  const on: N = t.lessThan(-0.5);
  const nat: N = field(code, 0, 3);
  const dye: N = field(code, 3, 4);
  const asMade: N = float(field(code, 7, 2).equal(uint(0)));
  const skinTone: N = float(field(code, 9, 3)).mul(0.05).add(0.83);
  const hairTone: N = float(field(code, 12, 3)).mul(0.12).add(0.45);
  const lightness: N = float(field(code, 15, 3)).mul(0.04).add(0.86);

  // In sRGB, where the groups were made.
  const c: N = rgb.max(vec3(0)).pow(vec3(1 / 2.2));
  // Each group's weight falls off with the texel's distance to it, so the
  // texels between two groups (a hem, a fold's edge) blend instead of
  // flickering from one to the other.
  // Skin wins a close call: a face with a patch of dye is far worse than
  // a hem left its own colour.
  const d2 = groups.map(([r, g, b, role]) => {
    const d: N = c.sub(vec3(r, g, b)).dot(c.sub(vec3(r, g, b)));
    return role === 1 ? max(d.sub(0.004), 0) : d;
  });
  let near: N = d2[0];
  for (const d of d2.slice(1)) near = min(near, d);
  let sum: N = float(0);
  let out: N = vec3(0);
  groups.forEach(([r, g, b, role, slot], k) => {
    let w: N = d2[k].sub(near).div(-0.004).exp();
    if (role === 4) w = w.mul(float(1).sub(face));
    const ref = vec3(r, g, b);
    let to: N;
    if (MASKS) to = vec3(...[[0.5, 0.5, 0.5], [0, 1, 0], [0, 0, 1], [1, 1, 1], [1, 0, 0]][role]);
    else if (role === 1) to = c.mul(vec3(skinTone, skinTone.mul(0.985), skinTone.mul(0.97)));
    else if (role === 2) {
      // Black to brown; one in eight going grey.
      const grey: N = float(field(code, 12, 3).equal(uint(7)));
      to = mix(c.mul(hairTone), vec3(luma(c).mul(2.4).add(0.18)), grey.mul(0.75));
    }
    else if (role >= 3) {
      // Each garment its own colour: the copy's pick moved along by the slot.
      let pal: N;
      if (role === 3) pal = pickOf(NATURAL, nat.add(uint(slot * 3)).mod(uint(NATURAL.length)));
      else if (slot === 0) pal = pickOf(DYES, dye);
      else {
        const i: N = dye.add(uint(slot * 5)).mod(uint(DYES.length));
        pal = pickOf(DYES, i.equal(uint(PURPLE)).select(uint(8), i));
      }
      // The new colour at the group's brightness, each texel lighter or
      // darker as it was against its group (folds, weave, wear).
      const fold: N = luma(c).div(max(luma(ref), 0.02));
      // Sun and washing faded every dye a little toward grey.
      const faded: N = role === 4 ? mix(pal, vec3(luma(pal)), 0.25) : pal;
      const dyed: N = faded.mul(fold).mul(lightness).min(vec3(1));
      to = mix(dyed, c, asMade);
    } else to = c;
    sum = sum.add(w);
    out = out.add(to.mul(w));
  });
  // (A face texel nearest a dye alone keeps its own colour.)
  const linear: N = out.add(c.mul(1e-6)).div(sum.add(1e-6)).pow(vec3(2.2));
  return on.select(linear, rgb);
}
