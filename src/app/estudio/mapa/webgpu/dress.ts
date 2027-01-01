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
//
// Each model's own colour groups are rows of that table too, not numbers in
// its shader: every person is drawn by the same shader (webgpu/models.ts), and
// a story's first step waits for one pipeline instead of one for each kind.
import * as THREE from "three/webgpu";
import { Fn, If, Loop, float, fract, max, min, mix, renderGroup, smoothstep, storage, uint, uniformArray, vec3 } from "three/tsl";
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

/**
 * What the grouping by colour alone gets wrong, model by model, seen on the
 * models one by one (2026-12-31). A shade of a cloth can lie nearer
 * somebody's skin or hair than its own cloth, and kept its old colour there:
 * a white dress with stains like blood, a mantle with holes of dark blue.
 * `one`: groups that are one garment, folds and all. `hair`: a group that is hair, not cloth.
 * (These are numbers in src/data/dress-zones.json: when scripts/models/dress-zones.mjs makes
 * somebody's groups again they come in another order, and theirs here must be written again.)
 * `body`: between these heights (metres), no farther from the middle than
 * `half` (below 0: past it on that side, for the elder, whose hand and staff are in the middle) and no nearer the front than `front`, there is only cloth: a group
 * found there counts as another, [found, is]. `more`: the same, in up to two
 * more boxes [from, to, half] (a skirt wider than between the hands). `brow`: how far above the chin
 * the bare forehead goes, where not 15 cm, and `cheek` how far to each side the
 * features do, where not 5.5 (Nehemías's cheeks are the colour of his gold hems). `veil`: one
 * that comes as far forward as the cheeks: a look's colour reaches all of it but the features
 * (made from Rebeca, Lidia's cream veil kept a bright orange edge).
 */
type Mend = { one?: number[][]; hair?: number; brow?: number; cheek?: number; veil?: boolean; body?: { from: number; to: number; half: number; front?: number; as: [number, number][]; more?: [number, number, number][] } };
export const MENDS: Record<string, Mend> = {
  "israelite-woman": { one: [[4, 6, 8], [2, 3]], body: { from: 0.28, to: 1.2, half: 0.26, as: [[3, 4], [7, 6]] } },
  "israelite-man": { one: [[0, 2, 5, 8, 9]], body: { from: 0.3, to: 1.4, half: 1, as: [[3, 6]] } },
  "israelite-elder": { one: [[0, 7, 8]], body: { from: 0.36, to: 1.38, half: -0.12, as: [[5, 0], [9, 0], [4, 0], [3, 7]] } },
  "israelite-fisherman": { body: { from: 0.4, to: 0.86, half: 1, as: [[0, 6], [2, 1], [8, 7]] } },
  "israelite-child": { hair: 1 },
  "water-carrier": { body: { from: 0.5, to: 0.94, half: 0.21, as: [[4, 2], [5, 2]], more: [[0.255, 0.5, 0.35], [0.94, 1.24, 0.35]] } },
  merchant: { one: [[1, 6, 9]] },
  isaac: { one: [[2, 7, 8], [0, 6]], body: { from: 0.25, to: 1.42, half: 1, as: [[1, 6], [3, 8], [8, 7]] } },
  noe: { one: [[1, 4, 7, 9]] },
  nehemias: { cheek: 0.085 },
  rebeca: { veil: true },
  "greek-man": { one: [[2, 6, 7]], body: { from: 0.64, to: 0.98, half: 0.19, front: 0.03, as: [[0, 7], [4, 7], [3, 7], [9, 7]] } },
  sara: { brow: 0.19, cheek: 0.068, body: { from: 0.3, to: 1.4, half: 1, front: 0.01, as: [[3, 2], [5, 2]] } },
};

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
function garmentsOf(groups: number[][], together: number[][] = []): { role: number; slot: number; light: number }[] {
  const tone = (g: number[]) => g.slice(0, 3).map((v) => v / Math.max(g[0] + g[1] + g[2], 0.01));
  const alike = (a: number[], b: number[]) => {
    const [p, q] = [tone(a), tone(b)];
    // Blues are few on these models and always one garment's, dark or pale.
    const blue = (g: number[]) => g[2] > g[0] * 1.15 && g[2] > g[1];
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.035 || (blue(a) && blue(b));
  };
  const one = groups.map((_, i) => together.find((set) => set.includes(i))?.[0] ?? i);
  groups.forEach((a, i) => {
    if (a[3] >= 3) groups.forEach((b, j) => {
      if (j < i && b[3] >= 3 && one[j] !== one[i] && alike(a, b)) {
        const [from, to] = [one[i], one[j]];
        one.forEach((o, k) => o === from && (one[k] = to));
      }
    });
  });
  return groups.map((_, i) => {
    const same = groups.filter((_, k) => one[k] === one[i]);
    return { role: Math.min(...same.map((x) => x[3])), slot: Math.min(...same.map((x) => x[4])), light: same.reduce((t, x) => t + luminance(x), 0) / same.length };
  });
}

// --- The tables the shader reads -------------------------------------------------------
// The fixed looks' rows in a storage buffer. Each model's (ZONE_ROWS: its
// face, its cord, two rows a colour group), then the natural shades and the
// dyes, in a uniform one: a dyed pixel reads some thirty of these. (On the
// GTX 1080 Ti neither kind costs more than the numbers in the shader's text
// did.) One for the whole render (renderGroup), or three keeps a copy for
// every draw.
// (And four of what is put right by hand, MENDS.)
const ZONE_ROWS = 6 + GROUPS * 2;
const MEND_AT = 2 + GROUPS * 2;
const zoneNames = Object.keys(zones);
const NATURAL_AT = zoneNames.length * ZONE_ROWS;
const DYES_AT = NATURAL_AT + NATURAL.length;
const looks: N = storage(new THREE.StorageBufferAttribute(new Float32Array(lookRows.flatMap((r) => [r.x, r.y, r.z, r.w])), 4), "vec4", lookRows.length).toReadOnly();
const table: N = (() => {
  const data = new Float32Array((DYES_AT + DYES.length) * 4);
  zoneNames.forEach((name, z) => {
    const mend = MENDS[name];
    const { face } = zones[name];
    const groups = zones[name].groups.map((g, k) => (k === mend?.hair ? [...g.slice(0, 3), 2, 0] : g)) as Zone[];
    if (groups.length > GROUPS) throw new Error(`${name}: more than ${GROUPS} colour groups`);
    const at = z * ZONE_ROWS * 4;
    // (The brow below 0: `veil`.)
    data.set([face[0], face[1], mend?.cheek ?? 0.055, (mend?.brow ?? 0.15) * (mend?.veil ? -1 : 1)], at);
    const cord = CORD[name];
    if (cord) data.set([...cord, 1], at + 4);
    const garments = garmentsOf(groups, mend?.one);
    const body = mend?.body;
    data.set(body ? [body.from, body.to, body.half, body.front ?? 9] : [0, -1, 0, 0], at + MEND_AT * 4);
    // (Four at most: 16 times the group found, and the one it is.)
    data.set([0, 1, 2, 3].map((i) => (body?.as[i] ? body.as[i][0] * 16 + body.as[i][1] : -1)), at + MEND_AT * 4 + 4);
    [0, 1].forEach((i) => data.set(body?.more?.[i] ? [...body.more[i], body.front ?? 9] : [0, -1, 0, 0], at + (MEND_AT + 2 + i) * 4));
    for (let k = 0; k < GROUPS; k++) {
      const g = groups[k];
      // (One it doesn't have is a colour no texel is near.)
      if (!g) data.set([99, 99, 99, 0], at + 8 + k * 8);
      else data.set([g[0], g[1], g[2], g[3], garments[k].role, garments[k].slot, Math.max(garments[k].light, 0.02), Math.max(luminance(g), 0.02)], at + 8 + k * 8);
    }
  });
  NATURAL.forEach((c, i) => data.set(c, (NATURAL_AT + i) * 4));
  DYES.forEach((c, i) => data.set(c, (DYES_AT + i) * 4));
  const rows = Array.from({ length: data.length / 4 }, (_, i) => new THREE.Vector4().fromArray(data, i * 4));
  return (uniformArray(rows, "vec4") as N).setGroup(renderGroup);
})();
/** Where a model's colour groups are in the table (-1: it has none, and is drawn as made). */
export const zoneOf = (model: string) => zoneNames.indexOf(baseOf(model));

/**
 * The colour of a texel of a dressed person (linear `rgb`); `zone` its
 * model's (zoneOf), `t` the copy's second tint, its code when negative; `at`
 * where the texel is on the body (the model's metres, its own pose).
 */
export function dressAlbedo(zone: N, rgb: N, t: N, at: N): N {
  return Fn(() => {
    const result: N = vec3(rgb).toVar();
    // Nobody in clothes of their own (a named person, a beast) pays for the rest.
    If(t.lessThan(-0.5).and(zone.greaterThan(-0.5)), () => {
      const from: N = uint(zone).mul(uint(ZONE_ROWS)).toVar();
      const head: N = table.element(from).toVar();
      // The face: no dye there, whatever colour a lit cheek comes nearest.
      const face: N = smoothstep(head.x.sub(0.015), head.x.add(0.015), at.y).mul(smoothstep(head.y.sub(0.015), head.y.add(0.015), at.z)).toVar();
      // The features alone, for a fixed look: not the cloth or hair beside them.
      const features: N = face.mul(float(1).sub(smoothstep(head.z, head.z.add(0.015), at.x.abs()))).mul(float(1).sub(smoothstep(head.x.add(head.w.abs()), head.x.add(head.w.abs()).add(0.02), at.y))).toVar();
      const code: N = uint(max(t.negate().sub(1), 0)).toVar();
      const nat: N = field(code, 0, 3);
      const dye: N = field(code, 3, 4);
      const fixed: N = field(code, 21, 1).equal(uint(1)).toVar();
      const look: N = field(code, 0, 7).mul(uint(LOOK_ROWS)).toVar();
      // A look's garments it doesn't name stay as made.
      const asMade: N = float(field(code, 7, 2).equal(uint(0)).or(fixed)).toVar();
      const skinTone: N = float(field(code, 9, 3)).mul(0.05).add(0.83).toVar();
      const hairTone: N = float(field(code, 12, 3)).mul(0.12).add(0.45).toVar();
      const lightness: N = float(field(code, 15, 3)).mul(0.04).add(0.86).toVar();
      const natural = (i: N): N => table.element(i.mod(uint(NATURAL.length)).add(uint(NATURAL_AT))).rgb;

      // In sRGB, where the groups were made.
      const c: N = result.max(vec3(0)).pow(vec3(1 / 2.2)).toVar();
      const own: N = luma(c).toVar();
      // Each group's weight falls off with the texel's distance to it, so the
      // texels between two groups (a hem, a fold's edge) blend instead of
      // flickering from one to the other.
      // Skin wins a close call: a face with a patch of dye is far worse than
      // a hem left its own colour.
      const group = (k: N): N => table.element(from.add(uint(2)).add(k.mul(uint(2))));
      // By their hue as well as their light, but for the darkest, which have
      // none to speak of: the lit folds of a crimson dress are as near a tanned
      // skin as the dress's own middle colour, and half kept theirs.
      const hueOf = (v: N): N => v.div(v.x.add(v.y).add(v.z).add(0.05));
      const hue: N = hueOf(c).toVar();
      const told: N = own.mul(5).min(1).toVar();
      const distance = (g: N): N => {
        const off: N = hue.sub(hueOf(g.xyz)).toVar();
        const d: N = c.sub(g.xyz).dot(c.sub(g.xyz)).add(off.dot(off).mul(told));
        return g.w.equal(1).select(max(d.sub(0.004), 0), d);
      };
      const each = (then: (k: N) => void) => Loop({ start: uint(0), end: uint(GROUPS), type: "uint", condition: "<" }, ({ i }: N) => then(i));
      const as: N = table.element(from.add(uint(MEND_AT + 1))).toVar();
      const within = (row: number): N => {
        const box: N = table.element(from.add(uint(row))).toVar();
        return at.y.greaterThan(box.x).and(at.y.lessThan(box.y)).and(box.z.greaterThan(0).select(at.x.abs(), at.x).lessThan(box.z)).and(at.z.lessThan(box.w));
      };
      const inBody: N = within(MEND_AT).or(within(MEND_AT + 2)).or(within(MEND_AT + 3)).toVar();
      const near: N = float(1e9).toVar();
      each((k) => {
        near.assign(min(near, distance(group(k))));
      });
      const sum: N = float(0).toVar();
      const out: N = vec3(0).toVar();
      const cloth: N = float(0).toVar();
      each((found) => {
        const past: N = distance(group(found)).sub(near).toVar();
        // A group this far from the texel adds nothing that can be seen (its weight under 1e-8), not even on a face, where the nearer groups' weights are cut to almost nothing.
        If(past.lessThan(0.075), () => {
          const w: N = past.div(-0.004).exp().toVar();
          const k: N = uint(found).toVar();
          If(inBody, () => {
            const here: N = float(found).toVar();
            for (const pair of [as.x, as.y, as.z, as.w]) k.assign(pair.div(16).floor().equal(here).select(uint(pair.max(0)).bitAnd(uint(15)), k));
          });
          const role: N = group(k).w.toVar();
          const garment: N = table.element(from.add(uint(3)).add(k.mul(uint(2)))).toVar();
          const row: N = looks.element(look.add(k)).toVar();
          // Cloth isn't painted down at the feet, nor shoes above the shins: a
          // group's colour is often in both.
          const painted: N = fixed.and(row.w.greaterThan(0).and(at.y.greaterThan(0.1)).or(row.w.lessThan(0).and(at.y.lessThan(0.5)))).toVar();
          If(role.equal(4), () => {
            w.mulAssign(float(1).sub(painted.and(head.w.lessThan(0)).select(features, face)));
          });
          // Nor is a face: a look may paint a group taken for skin (a pink veil) or hair (a shaved head).
          w.mulAssign(float(1).sub(features.mul(float(painted))));
          const to: N = c.toVar();
          If(role.equal(1), () => {
            to.assign(c.mul(vec3(skinTone, skinTone.mul(0.985), skinTone.mul(0.97))));
          })
            .ElseIf(role.equal(2), () => {
              // Black to brown; one in eight going grey.
              const grey: N = float(field(code, 12, 3).equal(uint(7)));
              to.assign(mix(c.mul(hairTone), vec3(own.mul(2.4).add(0.18)), grey.mul(0.75)));
            })
            .ElseIf(role.greaterThan(2.5), () => {
              // Each garment its own colour: the copy's pick moved along by the slot.
              const slot: N = uint(garment.y);
              const pal: N = natural(nat.add(slot.mul(uint(3)))).toVar();
              If(garment.x.greaterThan(3.5), () => {
                const i: N = dye.add(slot.mul(uint(5))).mod(uint(DYES.length)).toVar();
                If(slot.greaterThan(uint(0)).and(i.equal(uint(PURPLE))), () => {
                  i.assign(uint(8));
                });
                // Sun and washing faded every dye a little toward grey.
                const dyed: N = table.element(i.add(uint(DYES_AT))).rgb.toVar();
                pal.assign(mix(dyed, vec3(luma(dyed)), 0.25));
              });
              // The new colour at the group's brightness, each texel lighter or
              // darker as it was against its group (folds, weave, wear).
              to.assign(mix(pal.mul(own.div(garment.z)).mul(lightness).min(vec3(1)), c, asMade));
            });
          If(painted, () => {
            const fold: N = mix(float(1), own.div(garment.w), row.w.abs()).clamp(0.3, 1.5);
            to.assign(row.rgb.mul(fold).mul(lightness).min(vec3(1)));
          });
          if (MASKS) {
            to.assign(vec3(0.5));
            [[0, 1, 0], [0, 0, 1], [1, 1, 1], [1, 0, 0]].forEach((m, r) => {
              If(role.equal(r + 1), () => {
                to.assign(vec3(...m));
              });
            });
          }
          If(role.greaterThan(2.5).or(painted.and(role.notEqual(2))), () => {
            cloth.addAssign(w);
          });
          sum.addAssign(w);
          out.addAssign(to.mul(w));
        });
      });
      // (A face texel nearest a dye alone keeps its own colour.)
      const mixed: N = out.add(c.mul(1e-6)).div(sum.add(1e-6)).toVar();
      const cord: N = table.element(from.add(uint(1))).toVar();
      If(cord.w.greaterThan(0.5), () => {
        const round: N = smoothstep(cord.x.sub(0.006), cord.x.add(0.006), at.y).mul(float(1).sub(smoothstep(cord.y.sub(0.006), cord.y.add(0.006), at.y)));
        const dark: N = float(1).sub(smoothstep(0.26, 0.46, own));
        const band: N = mix(natural(nat.add(uint(cord.z).mul(uint(3)))), vec3(0.8, 0.72, 0.62), asMade);
        const twist: N = at.x.add(at.z).mul(55).add(at.y.mul(110)).sin().mul(0.2).add(0.7);
        mixed.assign(mix(mixed, band.mul(twist), round.mul(dark)));
      });
      // A look's bands across its cloth: a hem, a fringe, a striped skirt.
      If(fixed, () => {
        const share: N = cloth.div(sum.add(1e-6)).toVar();
        const shade: N = luma(mixed).toVar();
        for (let i = 0; i < BANDS; i++) {
          const span: N = looks.element(look.add(uint(GROUPS + i * 2))).toVar();
          const colour: N = looks.element(look.add(uint(GROUPS + i * 2 + 1))).rgb;
          const within: N = smoothstep(span.x.sub(0.004), span.x.add(0.004), at.y).mul(float(1).sub(smoothstep(span.y.sub(0.004), span.y.add(0.004), at.y)));
          const stripe: N = span.z.greaterThan(0).select(float(fract(at.y.div(max(span.z, 0.01))).lessThan(0.5)), float(1));
          // Lit and folded as the cloth under it.
          mixed.assign(mix(mixed, colour.mul(shade.mul(1.1).add(0.25).clamp(0.35, 1.05)), within.mul(stripe).mul(share).mul(span.w)));
        }
      });
      result.assign(mixed.pow(vec3(2.2)));
    });
    return result;
  })();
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
