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
//
// An alias (aliases.ts: a Philistine made from the Greek man's model) wears
// one of its fixed looks instead: its code holds the look's number, and the
// look's colours are rows of one table all the people's shaders share, so an
// alias is drawn with its base's own material and pipeline.
import * as THREE from "three/webgpu";
import { float, fract, max, min, mix, smoothstep, uint, uniformArray, vec3 } from "three/tsl";
import ZONES from "@/data/dress-zones.json";
import { ALIASES, GARMENTS, LOOKS, baseOf, isGeneric, lookOf } from "../aliases";
import { kitPick, Piece } from "./kit";

// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;

const rgbOf = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
/** Wool and linen as they come: bleached, cream, oatmeal, grey, sand, brown, goat hair, dun. */
const NATURAL = ["#ece6d8", "#e3dac6", "#cdbf9f", "#b9b3a6", "#c8b28a", "#a88b66", "#6b5440", "#8c8070"].map(rgbOf);
/** The dyes, faded as clothes worn in the sun are; the last but one is purple. */
const DYES = ["#8e3b2e", "#a8574a", "#3e4f72", "#6d7f9a", "#c49a3a", "#b07c3a", "#6b6f3e", "#5e4532", "#3a302a", "#9a5a3c", "#4f6660", "#7d6248", "#9c6b5a", "#8a9bb0", "#5c3a55", "#ddd2b8"].map(rgbOf);
const PURPLE = DYES.length - 2;
// The dyes anyone may wear (purple is picked apart, rarely): made once, not per copy placed.
const COMMON = DYES.map((_, i) => i).filter((i) => i !== PURPLE);

/** The dark cord modelled round the headcloth of the generic man and the elder (metres up; the slot of the cloth it goes round): today's, so it is painted as a twisted band of that cloth. */
const CORD: Record<string, [from: number, to: number, slot: number]> = { "israelite-man": [1.648, 1.718, 0], "israelite-elder": [1.62, 1.684, 1] };

type Zone = [number, number, number, number, number];
const zones = ZONES as unknown as Record<string, { face: [number, number]; groups: Zone[] }>;
// ?vestir=0: everyone as modelled, to compare; ?vestirmascaras: what each
// texel was taken for (green skin, blue hair, white undyed, red dyed, grey kept).
const query = typeof window === "undefined" ? null : new URLSearchParams(location.search);
const ON = query?.get("vestir") !== "0";
const MASKS = query?.has("vestirmascaras") ?? false;
// ?llevar=N: everyone carries pick N (webgpu/kit.ts), to look at them.
const CARRY = query?.get("llevar") ? Number(query.get("llevar")) : null;

/** Whether a model's copies are dressed by their code: each their own way, or an alias in one of its looks. */
export const dressable = (model: string) => {
  let d = dressables.get(model);
  if (d === undefined) dressables.set(model, (d = ON && (isGeneric(model) || model in ALIASES)));
  return d;
};
// Asked for every copy written, 435,000 a whole list.
const dressables = new Map<string, boolean>();

// --- The fixed looks -------------------------------------------------------------------
// A row a colour group (its new colour; w 0: as the base has it, else how
// much of the folds' light and dark is kept, negative for shoes), then two
// rows a painted band:
// [from, to, stripe width, 1: used], [colour].
const GROUPS = 10;
const BANDS = 2;
const LOOK_ROWS = GROUPS + BANDS * 2;
const luminance = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** A dye named in the data as it is worn: a little faded by the sun, as the crowd's (dressAlbedo). */
export const worn = (h: string): [number, number, number] => {
  const c = rgbOf(h);
  const l = luminance(c);
  return c.map((v) => (v * 0.78 + l * 0.22) * 0.9) as [number, number, number];
};
const lookRows = LOOKS.flatMap((look) => {
  const rows = Array.from({ length: LOOK_ROWS }, () => new THREE.Vector4(0, 0, 0, 0));
  const groups = zones[look.base]?.groups;
  for (const [name, paint] of Object.entries(look.paint)) {
    if (Array.isArray(paint)) {
      paint.slice(0, BANDS).forEach(([from, to, width, colour], i) => {
        rows[GROUPS + i * 2].set(from, to, width, 1);
        rows[GROUPS + i * 2 + 1].set(...worn(colour), 0);
      });
      continue;
    }
    for (const g of GARMENTS[look.base]?.[name] ?? []) {
      // Dark cloth's folds are a large part of its little light: painted
      // pale at full strength they came out as black blotches.
      const keep = groups ? Math.min(1, 0.12 + luminance(groups[g]) * 1.8) : 1;
      rows[g].set(...worn(paint), name === "shoes" ? -keep : keep);
    }
  }
  return rows;
});
const lookTable: N = lookRows.length ? uniformArray(lookRows, "vec4") : null;
/** Bit 21 of the code: a fixed look, its number in the low 7 bits (in place of the shades it doesn't use). */
const FIXED = 1 << 21;
/** The code of an alias in its first look, as its card is baked. */
export const cardCode = (model: string) => (model in ALIASES ? codeOfLook(lookOf(model), 3, 5, 3, 0) : 0);
const codeOfLook = (look: number, skin: number, hair: number, light: number, carries: number) => -((look | (skin << 9) | (hair << 12) | (light << 15) | (carries << 18) | FIXED) + 1);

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
  const alias = ALIASES[model];
  // A person of the Bible is always the same; a kind's copies differ in
  // their look, and a little in their skin, hair and wear.
  if (alias?.named) return codeOfLook(lookOf(model), 3, 5, 3, 0);
  if (alias) return codeOfLook(lookOf(model, rand(seed, 2)), pick(5, 8), pick(6, 7), pick(7, 8), alias.carries ? (CARRY ?? kitPick(model, rand(seed, 11))) : 0);
  const dye = rand(seed, 9) < 0.01 ? PURPLE : COMMON[pick(3, COMMON.length)];
  const code = pick(2, 8) | (dye << 3) | (pick(4, 4) << 7) | (pick(5, 8) << 9) | (pick(6, 8) << 12) | (pick(7, 8) << 15) | ((CARRY ?? kitPick(model, rand(seed, 11))) << 18);
  return -(code + 1);
}

/** What a copy carries (its 3-bit pick, webgpu/kit.ts), from its second tint. */
export const kitOf = (t: N): N => field(uint(max(t.negate().sub(1), 0)), 18, 3);
/** The number of a copy's look when it is an alias, from its second tint (else a number no piece has). */
export const lookOfCode = (t: N): N => {
  const code: N = uint(max(t.negate().sub(1), 0));
  return field(code, 21, 1).equal(uint(1)).select(field(code, 0, 7), uint(200));
};
const field = (code: N, shift: number, bits: number): N => code.shiftRight(uint(shift)).bitAnd(uint((1 << bits) - 1));
const luma = (c: N): N => c.dot(vec3(0.2126, 0.7152, 0.0722));
/** A pick from a constant list by a node index: a chain of selects, the lists are short. */
const pickOf = (list: number[][], i: N): N => {
  let out: N = vec3(...list[0]);
  for (let k = 1; k < list.length; k++) out = i.equal(uint(k)).select(vec3(...list[k]), out);
  return out;
};

/**
 * The groups as garments: shades of one cloth (its folds, worn places) come
 * as several groups, and each took a colour of its own: a plain tunic came
 * out blotched like a cow's hide. Those of about the same colour, however
 * light, are dyed together: one role, one slot, one brightness to be
 * lighter or darker than.
 */
function garmentsOf(groups: number[][]): { role: number; slot: number; light: number }[] {
  const tone = (g: number[]) => g.slice(0, 3).map((v) => v / Math.max(g[0] + g[1] + g[2], 0.01));
  const alike = (a: number[], b: number[]) => {
    const [p, q] = [tone(a), tone(b)];
    // Blues are few on these models and always one garment's, dark or pale.
    const blue = (g: number[]) => g[2] > g[0] * 1.15 && g[2] > g[1];
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.035 || (blue(a) && blue(b));
  };
  const one = groups.map((_, i) => i);
  groups.forEach((a, i) => {
    if (a[3] >= 3) groups.forEach((b, j) => {
      if (j < i && b[3] >= 3 && one[j] !== one[i] && alike(a, b)) {
        const [from, to] = [one[i], one[j]];
        one.forEach((o, k) => o === from && (one[k] = to));
      }
    });
  });
  return groups.map((g, i) => {
    const same = groups.filter((_, k) => one[k] === one[i]);
    return { role: Math.min(...same.map((x) => x[3])), slot: Math.min(...same.map((x) => x[4])), light: same.reduce((t, x) => t + luminance(x), 0) / same.length };
  });
}

/**
 * The colour of a texel of a dressed person of this model (linear `rgb`);
 * `t` is the copy's second tint, its code when negative; `at` where the
 * texel is on the body (the model's metres, its own pose).
 */
export function dressAlbedo(model: string, rgb: N, t: N, at: N): N {
  const zone = zones[baseOf(model)];
  if (!zone) return rgb;
  const groups = zone.groups;
  const garments = garmentsOf(groups);
  // The face: no dye there, whatever colour a lit cheek comes nearest.
  const face: N = smoothstep(zone.face[0] - 0.015, zone.face[0] + 0.015, at.y).mul(smoothstep(zone.face[1] - 0.015, zone.face[1] + 0.015, at.z));
  // The features alone, for a fixed look: not the cloth or hair beside them.
  const side = baseOf(model) === "nehemias" ? 0.085 : 0.055; // his cheeks are the colour of his gold hems
  const features: N = face.mul(float(1).sub(smoothstep(side, side + 0.015, at.x.abs()))).mul(float(1).sub(smoothstep(zone.face[0] + 0.15, zone.face[0] + 0.17, at.y)));
  const code: N = uint(max(t.negate().sub(1), 0));
  const on: N = t.lessThan(-0.5);
  const nat: N = field(code, 0, 3);
  const dye: N = field(code, 3, 4);
  const fixed: N = field(code, 21, 1).equal(uint(1));
  const look: N = field(code, 0, 7).mul(uint(LOOK_ROWS));
  // A look's garments it doesn't name stay as made.
  const asMade: N = float(field(code, 7, 2).equal(uint(0)).or(fixed));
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
  let cloth: N = float(0);
  groups.forEach(([r, g, b, role], k) => {
    let w: N = d2[k].sub(near).div(-0.004).exp();
    const row: N = lookTable ? lookTable.element(look.add(uint(k))) : null;
    // Cloth isn't painted down at the feet, nor shoes above the shins: a
    // group's colour is often in both.
    const painted: N = row ? fixed.and(row.w.greaterThan(0).and(at.y.greaterThan(0.1)).or(row.w.lessThan(0).and(at.y.lessThan(0.5)))) : null;
    if (role === 4) w = w.mul(float(1).sub(face));
    // Nor is a face: a look may paint a group taken for skin (a pink veil) or hair (a shaved head).
    if (painted) w = w.mul(float(1).sub(features.mul(float(painted))));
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
      const { role: own, slot, light } = garments[k];
      let pal: N;
      if (own === 3) pal = pickOf(NATURAL, nat.add(uint(slot * 3)).mod(uint(NATURAL.length)));
      else if (slot === 0) pal = pickOf(DYES, dye);
      else {
        const i: N = dye.add(uint(slot * 5)).mod(uint(DYES.length));
        pal = pickOf(DYES, i.equal(uint(PURPLE)).select(uint(8), i));
      }
      // The new colour at the group's brightness, each texel lighter or
      // darker as it was against its group (folds, weave, wear).
      const fold: N = luma(c).div(Math.max(light, 0.02));
      // Sun and washing faded every dye a little toward grey.
      const faded: N = own === 4 ? mix(pal, vec3(luma(pal)), 0.25) : pal;
      const dyed: N = faded.mul(fold).mul(lightness).min(vec3(1));
      to = mix(dyed, c, asMade);
    } else to = c;
    if (painted) {
      const fold: N = mix(float(1), luma(c).div(max(luma(ref), 0.02)), row.w.abs()).clamp(0.3, 1.5);
      to = painted.select(row.rgb.mul(fold).mul(lightness).min(vec3(1)), to);
      if (role !== 2) cloth = cloth.add(role >= 3 ? w : w.mul(float(painted)));
    }
    sum = sum.add(w);
    out = out.add(to.mul(w));
  });
  // (A face texel nearest a dye alone keeps its own colour.)
  let mixed: N = out.add(c.mul(1e-6)).div(sum.add(1e-6));
  const cord = CORD[baseOf(model)];
  if (cord) {
    const round: N = smoothstep(cord[0] - 0.006, cord[0] + 0.006, at.y).mul(float(1).sub(smoothstep(cord[1] - 0.006, cord[1] + 0.006, at.y)));
    const dark: N = float(1).sub(smoothstep(0.26, 0.46, luma(c)));
    const cloth: N = mix(pickOf(NATURAL, nat.add(uint(cord[2] * 3)).mod(uint(NATURAL.length))), vec3(0.8, 0.72, 0.62), asMade);
    const twist: N = at.x.add(at.z).mul(70).add(at.y.mul(130)).sin().mul(0.1).add(0.72);
    mixed = mix(mixed, cloth.mul(twist), round.mul(dark));
  }
  // A look's bands across its cloth: a hem, a fringe, a striped skirt.
  if (lookTable) {
    const share: N = cloth.div(sum.add(1e-6)).mul(float(fixed));
    const shade: N = luma(mixed);
    for (let i = 0; i < BANDS; i++) {
      const span: N = lookTable.element(look.add(uint(GROUPS + i * 2)));
      const colour: N = lookTable.element(look.add(uint(GROUPS + i * 2 + 1))).rgb;
      const within: N = smoothstep(span.x.sub(0.004), span.x.add(0.004), at.y).mul(float(1).sub(smoothstep(span.y.sub(0.004), span.y.add(0.004), at.y)));
      const stripe: N = span.z.greaterThan(0).select(float(fract(at.y.div(max(span.z, 0.01))).lessThan(0.5)), float(1));
      // Lit and folded as the cloth under it.
      mixed = mix(mixed, colour.mul(shade.mul(1.1).add(0.25).clamp(0.35, 1.05)), within.mul(stripe).mul(share).mul(span.w));
    }
  }
  const linear: N = mixed.pow(vec3(2.2));
  return on.select(linear, rgb);
}

/** The cloths a bundle is tied in. */
const BUNDLES = ["#a08a68", "#7a5a3e", "#7e4a3a", "#5d6a78", "#9a8f74", "#8c6f3c", "#5f6b4a", "#c0b496"].map((h) => new THREE.Color(h).toArray() as number[]);
/** What a kit vertex's colour is multiplied by: the bundle's cloth by the copy's code (its skin and hair bits, which an alias has too), 1 on the other pieces. */
export const bundleTint = (t: N, piece: N): N => {
  const code: N = uint(max(t.negate().sub(1), 0));
  return piece.equal(uint(Piece.Bundle)).select(pickOf(BUNDLES, field(code, 9, 6).mod(uint(BUNDLES.length))), vec3(1));
};

const linear = (list: number[][]) => list.map((c) => c.map((v) => (v * 0.9) ** 2.2));
const NATURAL_LINEAR = linear(NATURAL);
const DYES_LINEAR = linear(DYES.map((c) => c.map((v) => v * 0.75 + luminance(c) * 0.25)));
/**
 * A person's far card in the colours the copy wears near by: its undyed
 * wool and its dye for the copy's code `t`, in the two numbers a house's
 * card has its tints in (`plaster`, `roof`; a card's shader has no room for
 * more between its stages), the first negative to tell them apart. An
 * alias's card is already in its own clothes, and one in four wears them as
 * made: theirs stay as given.
 */
export function cardColours(t: N, plaster: N, roof: N) {
  const code: N = uint(max(t.negate().sub(1), 0));
  const on: N = t.lessThan(-0.5).and(field(code, 21, 1).equal(uint(0))).and(field(code, 7, 2).notEqual(uint(0)));
  return {
    plaster: on.select(pickOf(NATURAL_LINEAR, field(code, 0, 3)).negate(), plaster),
    roof: on.select(pickOf(DYES_LINEAR, field(code, 3, 4)), roof),
  };
}
/**
 * The card's picture `rgb` in those colours, else `tinted`. One picture
 * serves the kind and a person is a few pixels high there, so it is enough
 * to tell its coloured cloth from its pale, each at the picture's own light.
 */
export function cardDress(rgb: N, plaster: N, roof: N, tinted: N): N {
  const l: N = luma(rgb);
  const high: N = max(rgb.r, max(rgb.g, rgb.b));
  const spread: N = high.sub(min(rgb.r, min(rgb.g, rgb.b))).div(high.max(0.01));
  // The picture's light over a middling cloth's: folds and the shaded side stay.
  const worn: N = mix(plaster.negate().mul(l.div(0.3).clamp(0.35, 1.5)), roof.mul(l.div(0.12).clamp(0.45, 1.8)), smoothstep(0.45, 0.65, spread));
  // Hair, beards and shadows stay dark.
  return plaster.x.lessThan(0).select(mix(rgb, worn, smoothstep(0.02, 0.06, l).mul(0.8)), tinted);
}
