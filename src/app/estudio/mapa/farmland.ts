// The countryside at work round each town: parcels of grain, flax, garden
// crops, fallow, olive groves, vineyards and palm orchards, shaped by the
// land (ecology.ts) and by the year (only round the towns standing then).
//
// - On slopes the hill country was terraced with stone walls to keep the
//   soil (Perspicacia, «Agricultura», sixty and more terraces on one hill):
//   a parcel there runs along the contour, and its terraces follow the
//   height itself, one every TERRACE_STEP metres up the hill, so they bend
//   with it. Its olives and vines stand on the terraces, in rows along them.
// - On valley floors and plains the plots are larger, their rows aligned to
//   the parcel; in Egypt and Mesopotamia all of it is flat.
// - Parcels are irregular, of different sizes, with paths and field walls
//   between them; none on steep rock, water, sand, roads, a town's streets,
//   its threshing floor, presses and folds, or Israel's camp.
// - What grows follows the season (`fieldUniforms.fieldSeason`): by default
//   Nisán, the barley harvest at the Passover (Perspicacia, «Cebada»), with
//   the barley ripe and some of it reaped, the wheat still green-gold, the
//   flax in bloom (Éxodo 9:31).
//
// The ground of every parcel is painted by the ground's own shader (life.ts
// and webgpu/ground.ts) from a mask round the camera that this module fills:
// kind, row direction, terraces, and a soft, ragged edge. The crops up close
// are 3D stalks (grass.ts's crop layer, from `cropAt`). Trees and vines are
// models (vegetation.ts adds `instances()` to its own).
//
// Hooks for the countryside's workers (roadmap row 29): `parcels()` lists
// every parcel with its kind, outline and rows, and WORK says what is done
// in it in each season (ploughing, sowing, reaping, gleaning as Rut did,
// the vintage, beating the olives).
import * as THREE from "three";
import { METER } from "./units";
import { hash2, smooth, type Ecology } from "./ecology";
import type { ModelInstance } from "./models";
import { BUDGET } from "./memory";

/** What a parcel grows. Kept below 16: the shader reads it as R / 16. */
export const CROP = { none: 0, barley: 1, wheat: 2, flax: 3, garden: 4, fallow: 5, ploughed: 6, stubble: 7, olive: 8, vine: 9, orchard: 10 } as const;
export type Crop = (typeof CROP)[keyof typeof CROP];

/** What people do in each kind of parcel, by season (for the workers to come). */
export const WORK: Record<number, { season: [number, number]; work: string; ref?: string }[]> = {
  [CROP.barley]: [
    { season: [0.0, 0.15], work: "plough-sow", ref: "Isaías 28:24, 25" },
    { season: [0.4, 0.55], work: "reap", ref: "Rut 1:22" },
    { season: [0.42, 0.6], work: "glean", ref: "Rut 2:2, 3" },
  ],
  [CROP.wheat]: [
    { season: [0.0, 0.15], work: "plough-sow" },
    { season: [0.6, 0.72], work: "reap", ref: "Rut 2:23" },
  ],
  [CROP.stubble]: [{ season: [0.4, 0.8], work: "glean", ref: "Rut 2:7" }],
  [CROP.flax]: [{ season: [0.4, 0.5], work: "pull-flax", ref: "Josué 2:6" }],
  [CROP.olive]: [{ season: [0.9, 1.0], work: "beat-olives", ref: "Deuteronomio 24:20" }],
  [CROP.vine]: [
    { season: [0.25, 0.35], work: "prune", ref: "Isaías 18:5" },
    { season: [0.8, 0.9], work: "vintage", ref: "Jueces 9:27" },
  ],
  [CROP.ploughed]: [{ season: [0.0, 1.0], work: "plough", ref: "Lucas 9:62" }],
};

/**
 * The season, 0-1 through the farming year from the early rains: 0.1
 * Bul (sowing), 0.45 Nisán (barley harvest, Passover), 0.65 Siván (wheat
 * harvest, Pentecost), 0.85 summer (stubble), 0.95 the olive harvest.
 */
export const SEASON = { sowing: 0.1, nisan: 0.45, sivan: 0.65, summer: 0.85 } as const;

/**
 * How a crop looks up close in a season (the 3D stalks of grass.ts): how
 * thickly it stands (0-1), how tall (metres) and its colour (linear).
 * Barley stands about a metre at harvest (Perspicacia, «Cebada»), flax from
 * 30 cm to over a metre («Lino»). Null where nothing stands (olives, vines,
 * fallow and ploughed land show the ground and its grass).
 */
export function cropLook(kind: number, season: number, seed: number) {
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
  // Young in winter, full grown by spring.
  const grown = 0.2 + 0.8 * smooth(0.1, 0.35, season);
  let look: { density: number; height: number; c: number[] } | null = null;
  if (kind === CROP.barley && season < 0.56) look = { density: 0.92, height: 0.9 * grown, c: mix([0.12, 0.24, 0.05], [0.55, 0.44, 0.17], smooth(0.28, 0.45, season)) };
  else if (kind === CROP.wheat && season < 0.73)
    look = { density: 0.92, height: 1.0 * grown, c: mix(mix([0.11, 0.23, 0.05], [0.3, 0.34, 0.11], smooth(0.3, 0.45, season)), [0.56, 0.45, 0.2], smooth(0.5, 0.65, season)) };
  else if (kind === CROP.flax) look = { density: 0.85, height: 0.8 * grown, c: mix([0.16, 0.28, 0.1], [0.25, 0.32, 0.55], 0.3 * smooth(0.3, 0.42, season) * (1 - smooth(0.52, 0.6, season))) };
  else if (kind === CROP.garden) look = { density: 0.55, height: 0.32 * grown, c: [0.11, 0.22, 0.06] };
  else if (kind === CROP.stubble || kind === CROP.barley || kind === CROP.wheat) look = { density: 0.7, height: 0.14, c: [0.5, 0.42, 0.25] };
  if (!look) return null;
  const k = 0.9 + seed * 0.2;
  return { density: look.density, height: look.height * k, r: look.c[0] * k, g: look.c[1] * k, b: look.c[2] * k };
}

/** Metres of height between two terrace walls (the shader uses the same). */
export const TERRACE_STEP = 1.5;
/** World y per metre of height at relief 1 (terrain.ts: 7× over 10 km units). */
const Y_PER_METER = 7 / 10000;

export type Parcel = {
  id: number;
  town: string;
  kind: Crop;
  /** The outline, world x, z. */
  poly: [number, number][];
  cx: number;
  cz: number;
  /** Bounding radius (world units). */
  r: number;
  /** The rows' direction (radians, world x toward z): along the contour on terraces. */
  angle: number;
  terraced: boolean;
  /** 0-1 per parcel: its colour, its trees' age, its plants. */
  seed: number;
  /** Half sizes of its box (world units), along and across the rows. */
  hw: number;
  hd: number;
  /** Its own plants (built when first needed). */
  plants?: ModelInstance[];
};

/** A town standing in the year, as towns.ts built it. */
export type CountryTown = {
  id: string;
  key: string;
  x: number;
  z: number;
  /** Its radius (world units). */
  r: number;
  poly: [number, number][] | null;
  open?: "village" | "camp";
  razed?: boolean;
  /** Its own streets leaving the gates: no fields on them. */
  exits: { points: [number, number][]; width: number }[];
  /** What it set down outside (threshing floor, presses, folds, well): x, z, radius. */
  spots: [number, number, number][];
};

export type FarmlandContext = {
  ecology: Ecology;
  /** Ground height (world y) at full relief, the mesh's own. */
  groundFull: (x: number, z: number) => number;
  /** At the current relief. */
  groundAt: (x: number, z: number) => number;
  inCamp: (x: number, z: number) => boolean;
  project: (lat: number, lon: number) => [number, number];
};

// --- The mask the ground's shader reads ------------------------------------------
// The same span everywhere; a coarser mask on phones (memory.ts).
const MASK = BUDGET.fieldMask;
const TEXEL = (2048 * 4 * METER) / MASK;
const SPAN = MASK * TEXEL;

// Until the farmland is made, the shaders read one empty texel.
const empty = new THREE.DataTexture(new Uint8Array(4), 1, 1);
empty.needsUpdate = true;

export const fieldUniforms = {
  fieldMap: { value: empty as THREE.DataTexture },
  /** x0, z0, x1, z1 of the mask. */
  fieldBox: { value: new THREE.Vector4() },
  fieldOn: { value: 0 },
  /** Metres per world y unit at the current relief. */
  fieldMeters: { value: 1 / Y_PER_METER },
  fieldSeason: { value: SEASON.nisan as number },
  fieldTexel: { value: TEXEL },
};

/**
 * The fields part of the ground's shader (life.ts), after the painted
 * ground and before the borders and roads. Needs vLife, vLifeP, px, water,
 * sea, close, sunDirection, lifeNoise; colours in linear light. The TSL
 * twin is in webgpu/ground.ts.
 */
export const FIELD_GLSL = /* glsl */ `
  {
    vec3 fieldN = normalize(cross(dFdx(vLifeP), dFdy(vLifeP)));
    if (fieldN.y < 0.0) fieldN = -fieldN;
    float fieldDl = fwidth(vLifeP.y) * fieldMeters / ${TERRACE_STEP.toFixed(2)};
    vec2 fieldSize = fieldBox.zw - fieldBox.xy;
    vec2 fU = (vLife - fieldBox.xy) / fieldSize;
    float fieldLod = max(0.0, log2(px / fieldTexel));
    if (fieldOn > 0.5 && max(water, sea) < 0.5 && fU.x > 0.0 && fU.x < 1.0 && fU.y > 0.0 && fU.y < 1.0) {
      // Ragged edges: the outline wavers, at two sizes.
      vec2 wob = ((vec2(lifeNoise(vLife * 300.0), lifeNoise(vLife * 300.0 + 4.3)) - 0.5) * 2.0 + (vec2(lifeNoise(vLife * 1400.0), lifeNoise(vLife * 1400.0 + 9.1)) - 0.5) * 0.8) * fieldTexel / fieldSize;
      float cov = textureLod(fieldMap, fU + wob, fieldLod).a;
      vec4 info = texelFetch(fieldMap, ivec2(clamp(fU, 0.0, 0.9999) * vec2(${MASK}.0)), 0);
      float kind = floor(info.r * 255.0 / 16.0 + 0.01);
      if (cov > 0.004 && kind > 0.5) {
        float rnd = info.g;
        float b = info.b * 255.0;
        float terr = step(127.5, b);
        float ang = mod(b, 128.0) / 128.0 * 3.14159265;
        vec2 dirV = vec2(-sin(ang), cos(ang));
        float vM = dot(vLife - fieldBox.xy, dirV) / ${METER.toFixed(6)};
        float uM = dot(vLife - fieldBox.xy, vec2(dirV.y, -dirV.x)) / ${METER.toFixed(6)};
        float pxM = px / ${METER.toFixed(6)};
        float n1 = lifeNoise(vLife * 600.0 + rnd * 31.0);
        float n2 = lifeNoise(vLife * 4000.0 + 2.7);
        float season = fieldSeason + (rnd - 0.5) * 0.06;
        vec3 soil = mix(vec3(0.19, 0.12, 0.07), vec3(0.29, 0.20, 0.12), n1);
        vec3 col = soil;
        float rowSp = 0.5;
        float rowK = 0.1;
        if (kind < 1.5) {
          // Barley: green in winter, ripe and golden at the Passover.
          col = mix(vec3(0.12, 0.22, 0.05), vec3(0.46, 0.37, 0.16), smoothstep(0.28, 0.45, season));
          rowK = 0.06;
        } else if (kind < 2.5) {
          // Wheat: ripens some seven weeks later, for Pentecost.
          col = mix(vec3(0.11, 0.21, 0.05), vec3(0.52, 0.42, 0.19), smoothstep(0.45, 0.65, season));
          col = mix(col, vec3(0.26, 0.30, 0.10), smoothstep(0.3, 0.45, season) * (1.0 - smoothstep(0.5, 0.62, season)));
          rowK = 0.06;
        } else if (kind < 3.5) {
          // Flax: grey-green, blue with its flowers in spring.
          col = vec3(0.14, 0.25, 0.09);
          float bloom = smoothstep(0.3, 0.42, season) * (1.0 - smoothstep(0.52, 0.6, season));
          col = mix(col, vec3(0.22, 0.30, 0.55), bloom * (0.35 + 0.4 * n2));
        } else if (kind < 4.5) {
          // Gardens: rows of lentils, beans, cucumbers, leeks on dark soil.
          float r1 = 0.5 + 0.5 * sin(vM * 6.2832);
          col = mix(soil * 0.9, vec3(0.10, 0.20, 0.05), smoothstep(0.35, 0.7, r1) * 0.85);
          rowSp = 1.0;
          rowK = 0.0;
        } else if (kind < 5.5) {
          // Fallow (the land's sabbath, Levítico 25:4): weeds and flowers.
          col = mix(soil, vec3(0.27, 0.27, 0.11), 0.45 + 0.4 * n1);
          col = mix(col, vec3(0.55, 0.12, 0.08), smoothstep(0.82, 0.92, n2) * 0.5);
          rowK = 0.0;
        } else if (kind < 6.5) {
          // Ploughed: furrows of dark soil.
          col = soil * 0.85;
          rowSp = 0.6;
          rowK = 0.35;
        } else if (kind < 7.5) {
          // Stubble after the reapers: pale straw on the soil.
          col = mix(soil, vec3(0.48, 0.40, 0.23), 0.7);
          rowSp = 0.35;
          rowK = 0.15;
        } else if (kind < 8.5) {
          // Under the olives: ploughed soil, dry grass.
          col = mix(soil, vec3(0.33, 0.30, 0.16), 0.4 + 0.35 * n1);
          rowK = 0.0;
        } else if (kind < 9.5) {
          // A vineyard: the vines' rows over bare soil.
          float r3 = 0.5 + 0.5 * sin(vM * 6.2832 / 3.0);
          col = mix(soil, vec3(0.13, 0.18, 0.06), smoothstep(0.55, 0.85, r3) * 0.7);
          rowSp = 3.0;
          rowK = 0.0;
        } else {
          // Orchards of palms: grass under them, watered.
          col = mix(soil, vec3(0.16, 0.24, 0.07), 0.55);
          rowK = 0.0;
        }
        // Each parcel its own shade; thinner and barer patches in it.
        float nP = lifeNoise(vLife * 170.0 + rnd * 13.0);
        col = mix(col, soil * 1.05, smoothstep(0.55, 0.85, nP) * 0.35);
        col *= (0.86 + 0.28 * rnd) * (0.85 + 0.3 * n1);
        // Olive and palm crowns painted in their rows (the trees themselves
        // stand over them near; from afar, these are the grove).
        if (kind > 7.5 && kind < 8.5 || kind > 9.5) {
          float sp = kind > 9.5 ? 8.0 : 13.0;
          vec2 cell = fract(vec2(uM, vM) / sp) - 0.5;
          float crown = 1.0 - smoothstep(0.2, 0.32, length(cell));
          float sharp = 1.0 - smoothstep(sp * 0.15, sp * 0.4, pxM);
          // Only from afar, where the models thin out to cards.
          float far = smoothstep(0.8, 2.0, pxM);
          vec3 leaf = kind > 9.5 ? vec3(0.08, 0.13, 0.04) : vec3(0.11, 0.13, 0.07);
          col = mix(col, leaf, mix(0.25, crown * 0.75, sharp) * far);
        }
        // Rows and furrows along the parcel, faded before they would shimmer.
        float rowFade = 1.0 - smoothstep(rowSp * 0.2, rowSp * 0.5, pxM);
        col *= 1.0 + sin(vM * 6.2832 / rowSp) * rowK * rowFade;
        // Terraces: a stone wall at each step of the hill, the soil in
        // front of it a little lighter; from afar only a faint banding.
        if (terr > 0.5) {
          float lv = vLifeP.y * fieldMeters / ${TERRACE_STEP.toFixed(2)};
          float fl = fract(lv);
          float show = 1.0 - smoothstep(0.2, 0.5, fieldDl);
          float wall = 1.0 - smoothstep(0.0, max(0.12, fieldDl * 1.5), fl);
          vec3 stoneC = mix(vec3(0.36, 0.33, 0.28), vec3(0.50, 0.46, 0.39), n2);
          col *= mix(0.92, 0.9 + 0.16 * fl, show);
          col = mix(col, stoneC, wall * show * 0.85);
        }
        // Field walls and hedges along some parcels' edges.
        float edge = smoothstep(0.1, 0.4, cov) * (1.0 - smoothstep(0.4, 0.75, cov)) * step(0.45, rnd);
        col = mix(col, vec3(0.30, 0.28, 0.22) * (0.8 + 0.4 * n2), edge * 0.6);
        // Lit like the ground: from afar as the photo's own shading, close
        // in by the sun of the hour.
        float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        vec3 farLit = col * clamp(lum / 0.2, 0.45, 1.7);
        vec3 nearLit = col * (0.45 + 0.9 * clamp(dot(fieldN, sunDirection), 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(farLit, nearLit, close), smoothstep(0.0, 0.6, cov) * 0.9);
      }
    }
  }
`;

// --- Making the parcels ----------------------------------------------------------
/** Is (x, z) inside the polygon? */
function inside(x: number, z: number, poly: [number, number][]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** Distance from a point to a polygon's outline. */
function edgeDistance(x: number, z: number, poly: [number, number][]) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j];
    const dx = poly[i][0] - ax;
    const dz = poly[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-12)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** Do two boxes (centre, angle, half sizes) overlap, with a gap between them? */
function boxesOverlap(a: Parcel, b: Parcel, gap: number) {
  const axes = [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2];
  const dx = b.cx - a.cx;
  const dz = b.cz - a.cz;
  for (const t of axes) {
    const ax = Math.cos(t);
    const az = Math.sin(t);
    const reach = (p: Parcel) => Math.abs(Math.cos(p.angle - t)) * p.hw + Math.abs(Math.sin(p.angle - t)) * p.hd;
    if (Math.abs(dx * ax + dz * az) > reach(a) + reach(b) + gap) return false;
  }
  return true;
}

const near = (lat: number, lon: number, la: number, lo: number, km: number) => Math.hypot((lat - la) * 111, (lon - lo) * 94) < km;

export function createFarmland(ctx: FarmlandContext) {
  const eco = ctx.ecology;
  let towns: CountryTown[] = [];
  let year = NaN;
  // Parcels per town, kept while the town's key is the same.
  const byTown = new Map<string, { key: string; parcels: Parcel[] }>();
  let nextId = 1;
  // All parcels of the year, in cells of 250 m for quick lookups.
  const CELL = 250 * METER;
  let grid = new Map<string, Parcel[]>();
  let all: Parcel[] = [];
  let version = 0;

  const index = () => {
    grid = new Map();
    all = [];
    for (const t of towns) {
      const e = byTown.get(t.id);
      if (!e) continue;
      for (const p of e.parcels) {
        all.push(p);
        const x0 = Math.floor((p.cx - p.r) / CELL);
        const x1 = Math.floor((p.cx + p.r) / CELL);
        const z0 = Math.floor((p.cz - p.r) / CELL);
        const z1 = Math.floor((p.cz + p.r) / CELL);
        for (let i = x0; i <= x1; i++)
          for (let j = z0; j <= z1; j++) {
            const k = `${i},${j}`;
            const l = grid.get(k);
            if (l) l.push(p);
            else grid.set(k, [p]);
          }
      }
    }
    version++;
  };

  /** The parcel at a point, if any. */
  const parcelAt = (x: number, z: number): Parcel | null => {
    const l = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
    if (!l) return null;
    for (const p of l) if (Math.abs(x - p.cx) < p.r && Math.abs(z - p.cz) < p.r && inside(x, z, p.poly)) return p;
    return null;
  };

  /** How far a town's farmland reaches beyond its walls (world units). */
  const reachOf = (t: CountryTown) => (t.open === "village" ? 650 : Math.min(1700, 850 + (t.r / METER) * 1.2)) * METER;

  /**
   * Lays out one town's parcels (always the same for the same town and
   * year), a few seeds at a time: it yields now and then so the frame can go
   * on (a city has a few thousand seeds to try).
   */
  function* layOut(t: CountryTown): Generator<void, Parcel[]> {
    if (t.razed || t.open === "camp") return [];
    const out: Parcel[] = [];
    const reach = reachOf(t);
    const seedOf = (s: string) => {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
      return h >>> 0;
    };
    const tseed = seedOf(t.id);
    const { lat: tlat, lon: tlon } = eco.sample(t.x, t.z);
    const egypt = tlon < 32.6 && tlat < 31.7;
    const mesopotamia = tlon > 40;
    const flatland = egypt || mesopotamia;
    // How many: a village's hundred or so, a city's many hundreds.
    const cap = t.open === "village" ? 250 : Math.min(1500, 600 + Math.round((t.r / METER) * 2));
    // The land round the town is cut into cells round seeds on a jittered
    // lattice (a Voronoi patchwork: every cell touches its neighbours, with
    // a path between); some cells are tilled, the rest left to pasture and
    // the wild. Larger cells on the plains.
    const LAT = (flatland ? 85 : 62) * METER;
    const far = t.r + reach;
    const gap = 3 * METER;
    const i0 = Math.floor((t.x - far) / LAT) - 1;
    const i1 = Math.floor((t.x + far) / LAT) + 1;
    const j0 = Math.floor((t.z - far) / LAT) - 1;
    const j1 = Math.floor((t.z + far) / LAT) + 1;
    const W = i1 - i0 + 1;
    const lattice = new Float64Array(W * (j1 - j0 + 1) * 2);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const o = ((j - j0) * W + (i - i0)) * 2;
        lattice[o] = (i + 0.1 + 0.8 * hash2(i, j, 11)) * LAT;
        lattice[o + 1] = (j + 0.1 + 0.8 * hash2(i, j, 12)) * LAT;
      }
    const seeds: { i: number; j: number; x: number; z: number; d: number; p: number }[] = [];
    for (let i = i0 + 1; i < i1; i++)
      for (let j = j0 + 1; j < j1; j++) {
        const o = ((j - j0) * W + (i - i0)) * 2;
        const x = lattice[o];
        const z = lattice[o + 1];
        const d = Math.hypot(x - t.x, z - t.z);
        if (d > far || d < t.r * 1.02) continue;
        seeds.push({ i, j, x, z, d, p: hash2(i, j, tseed & 0xffff) });
      }
    seeds.sort((a, b) => a.d - b.d);
    /** The seed's cell: a square clipped by the half-plane toward each neighbour, short of the path. */
    const cellOf = (s: { i: number; j: number; x: number; z: number }) => {
      let poly: [number, number][] = [
        [s.x - LAT * 1.5, s.z - LAT * 1.5],
        [s.x + LAT * 1.5, s.z - LAT * 1.5],
        [s.x + LAT * 1.5, s.z + LAT * 1.5],
        [s.x - LAT * 1.5, s.z + LAT * 1.5],
      ];
      for (let di = -2; di <= 2; di++)
        for (let dj = -2; dj <= 2; dj++) {
          if (!di && !dj) continue;
          const ni = s.i + di;
          const nj = s.j + dj;
          if (ni < i0 || nj < j0 || ni > i1 || nj > j1) continue;
          const o = ((nj - j0) * W + (ni - i0)) * 2;
          const nx = lattice[o] - s.x;
          const nz = lattice[o + 1] - s.z;
          const len = Math.hypot(nx, nz);
          const ux = nx / len;
          const uz = nz / len;
          const limit = len / 2 - gap / 2;
          const keep = (q: [number, number]) => (q[0] - s.x) * ux + (q[1] - s.z) * uz <= limit;
          const next: [number, number][] = [];
          for (let k = 0; k < poly.length; k++) {
            const a = poly[k];
            const b = poly[(k + 1) % poly.length];
            const ka = keep(a);
            const kb = keep(b);
            if (ka) next.push(a);
            if (ka !== kb) {
              const da = (a[0] - s.x) * ux + (a[1] - s.z) * uz - limit;
              const db = (b[0] - s.x) * ux + (b[1] - s.z) * uz - limit;
              const tt = da / (da - db);
              next.push([a[0] + (b[0] - a[0]) * tt, a[1] + (b[1] - a[1]) * tt]);
            }
          }
          poly = next;
          if (poly.length < 3) return null;
        }
      return poly;
    };
    // The towns round about (their outlines, with a box to skip them fast).
    const others = towns
      .filter((o) => o.poly && Math.hypot(o.x - t.x, o.z - t.z) < o.r + far + 0.02)
      .map((o) => {
        const xs = o.poly!.map((q) => q[0]);
        const zs = o.poly!.map((q) => q[1]);
        return { poly: o.poly!, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
      });
    // The spots the town keeps: never under a parcel.
    const blocked = (x: number, z: number) => {
      for (const o of others) if (x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1 && inside(x, z, o.poly)) return true;
      if (ctx.inCamp(x, z)) return true;
      for (const [sx, sz, sr] of t.spots) if (Math.hypot(x - sx, z - sz) < sr) return true;
      for (const e of t.exits)
        for (const [px, pz] of e.points) if (Math.abs(px - x) < 15 * METER && Math.abs(pz - z) < 15 * METER && Math.hypot(px - x, pz - z) < e.width / 2 + 5 * METER) return true;
      return eco.roadDistance(x, z) < 6 * METER;
    };
    let tried = 0;
    for (const s of seeds) {
      if (out.length >= cap) break;
      if (++tried % 4 === 0) yield;
      // Fewer the further out (beyond the near fields, pasture and the wild).
      const rel = (s.d - t.r) / reach;
      const f = eco.sample(s.x, s.z);
      if (f.water > 0.25 || f.slope > 0.5 || f.h > 1700) continue;
      const arable = (1 - smooth(0.25, 0.7, f.sand) * (1 - f.wet)) * (1 - smooth(0.3, 0.5, f.slope));
      if (s.p > (1 - smooth(0.25, 1, rel)) * arable * 1.25) continue;
      const lat = f.lat;
      const lon = f.lon;
      const rnd = (k: number) => hash2(s.i, s.j, k + tseed);
      const terraced = !flatland && f.slope > 0.07;
      // Along the contour on a slope; on flat land, roughly toward the town
      // (the strips each family had), turned a little.
      let angle: number;
      if (terraced) angle = Math.atan2(f.gx, -f.gz);
      else angle = Math.atan2(s.z - t.z, s.x - t.x) + (rnd(1) - 0.5) * 0.6 + (rnd(2) < 0.5 ? Math.PI / 2 : 0);
      // What grows.
      const olivet = near(lat, lon, 31.7785, 35.2445, 1.3); // the Mount of Olives (Lucas 22:39)
      const oasis = near(lat, lon, 31.871, 35.444, 5) || near(lat, lon, 31.46, 35.39, 2); // Jericó, En-guedí
      const k = rnd(3);
      const close = s.d - t.r < 300 * METER;
      let kind: Crop;
      if (olivet) kind = k < 0.7 ? CROP.olive : k < 0.85 ? CROP.vine : CROP.barley;
      else if (oasis) kind = k < 0.5 ? CROP.orchard : k < 0.75 ? CROP.barley : k < 0.85 ? CROP.garden : CROP.wheat;
      else if (flatland) kind = close && k < 0.3 ? CROP.garden : k < 0.35 ? CROP.barley : k < 0.62 ? CROP.wheat : k < 0.76 ? CROP.flax : k < 0.84 ? CROP.orchard : k < 0.93 ? CROP.fallow : CROP.ploughed;
      else if (terraced) kind = k < 0.3 ? CROP.olive : k < 0.46 ? CROP.vine : k < 0.7 ? CROP.barley : k < 0.84 ? CROP.wheat : k < 0.94 ? CROP.fallow : CROP.ploughed;
      else if (close && k < 0.35) kind = CROP.garden;
      else kind = k < 0.3 ? CROP.barley : k < 0.56 ? CROP.wheat : k < 0.62 && f.wet > 0.3 ? CROP.flax : k < 0.72 ? CROP.fallow : k < 0.78 ? CROP.ploughed : k < 0.89 ? CROP.olive : CROP.vine;
      // At the barley harvest some barley is already reaped (Rut 2:23).
      if (kind === CROP.barley && rnd(4) < 0.25) kind = CROP.stubble;
      const cell = cellOf(s);
      if (!cell) continue;
      // Its middle, reach and box along and across the rows.
      let cx = 0;
      let cz = 0;
      for (const [x, z] of cell) {
        cx += x / cell.length;
        cz += z / cell.length;
      }
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      let hw = 0;
      let hd = 0;
      let r = 0;
      for (const [x, z] of cell) {
        hw = Math.max(hw, Math.abs((x - cx) * ca + (z - cz) * sa));
        hd = Math.max(hd, Math.abs(-(x - cx) * sa + (z - cz) * ca));
        r = Math.max(r, Math.hypot(x - cx, z - cz));
      }
      const p: Parcel = { id: nextId++, town: t.id, kind, poly: cell, cx, cz, r, angle, terraced, seed: rnd(7), hw, hd };
      // Clear of water, steep rock, roads, streets and the town's own spots:
      // its corners, the middles of its sides and its middle.
      const probes: [number, number][] = [[cx, cz]];
      for (let n = 0; n < cell.length; n++) {
        const [ax, az] = cell[n];
        const [bx, bz] = cell[(n + 1) % cell.length];
        probes.push([ax, az], [(ax + bx) / 2, (az + bz) / 2]);
      }
      // And inside, every 12 m (a road or a well can cross a cell's middle).
      const step = 12 * METER;
      for (let gx = cx - r; gx <= cx + r; gx += step) for (let gz = cz - r; gz <= cz + r; gz += step) if (inside(gx, gz, cell)) probes.push([gx, gz]);
      let ok = true;
      for (const [x, z] of probes) {
        if (blocked(x, z)) {
          ok = false;
          break;
        }
        const g = eco.sample(x, z);
        if (g.water > 0.25 || g.slope > 0.55) {
          ok = false;
          break;
        }
      }
      if (ok) out.push(p);
    }
    // Gethsemane, the garden with its oil press (Perspicacia, «Olivo»), on
    // the Mount of Olives across the Kidrón, whenever Jerusalén stands.
    if (t.id === "jerusalen") {
      const [gx, gz] = ctx.project(31.7794, 35.2398);
      if (!out.some((q) => Math.hypot(q.cx - gx, q.cz - gz) < q.r)) {
        const f = eco.sample(gx, gz);
        const angle = Math.atan2(f.gx, -f.gz);
        const g: Parcel = { id: nextId++, town: t.id, kind: CROP.olive, poly: [], cx: gx, cz: gz, r: 0, angle, terraced: f.slope > 0.07, seed: 0.37, hw: 40 * METER, hd: 28 * METER };
        g.r = Math.hypot(g.hw, g.hd);
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        g.poly = [
          [-1, -0.9],
          [0.1, -1],
          [1, -0.8],
          [0.9, 0.2],
          [1, 1],
          [-0.2, 0.9],
          [-1, 1],
          [-0.9, 0],
        ].map(([u, v]) => [gx + u * g.hw * ca - v * g.hd * sa, gz + u * g.hw * sa + v * g.hd * ca] as [number, number]);
        for (let i = out.length - 1; i >= 0; i--) if (boxesOverlap(out[i], g, 3 * METER)) out.splice(i, 1);
        out.push(g);
      }
    }
    return out;
  }

  // --- Plants of a parcel -------------------------------------------------------
  /** The height (metres, as the mesh has it) at a point. */
  const metres = (x: number, z: number) => ctx.groundFull(x, z) / Y_PER_METER;
  /**
   * Moves a point along the slope onto the middle of its terrace (between
   * two walls), so trees and vines stand in rows along the contour.
   */
  const ontoTerrace = (x: number, z: number): [number, number, number] => {
    for (let it = 0; it < 2; it++) {
      const f = eco.sample(x, z);
      if (f.slope < 0.02) break;
      const h = metres(x, z);
      const target = (Math.floor(h / TERRACE_STEP) + 0.5) * TERRACE_STEP;
      // Uphill is (gx, gz) in world x, z (gz is per metre south, +z).
      const run = Math.max(-6, Math.min(6, (target - h) / f.slope)) * METER;
      x += (f.gx / f.slope) * run;
      z += (f.gz / f.slope) * run;
    }
    return [x, z, Math.floor(metres(x, z) / TERRACE_STEP)];
  };

  const plantsOf = (p: Parcel): ModelInstance[] => {
    if (p.plants) return p.plants;
    const list: ModelInstance[] = [];
    const ca = Math.cos(p.angle);
    const sa = Math.sin(p.angle);
    const rnd = (a: number, b: number, k: number) => hash2(p.id * 977 + a, b, k);
    const put = (model: string, x: number, z: number, yaw: number, scale: number) => {
      if (!inside(x, z, p.poly) || edgeDistance(x, z, p.poly) < 2 * METER) return;
      // Never on a road or in water.
      if (eco.roadDistance(x, z) < 4 * METER || eco.sample(x, z).water > 0.3) return;
      list.push({ model, position: new THREE.Vector3(x, ctx.groundAt(x, z), z), yaw, scale });
    };
    const grid = (su: number, sv: number, each: (x: number, z: number, i: number, j: number) => void) => {
      const nu = Math.floor((p.hw * 2) / (su * METER));
      const nv = Math.floor((p.hd * 2) / (sv * METER));
      for (let i = 0; i <= nu; i++)
        for (let j = 0; j <= nv; j++) {
          const lu = (i - nu / 2) * su * METER;
          const lv = (j - nv / 2) * sv * METER;
          each(p.cx + lu * ca - lv * sa, p.cz + lu * sa + lv * ca, i, j);
        }
    };
    // Old groves and young ones: the age of the parcel sets the size.
    const age = 0.6 + p.seed * 0.5;
    if (p.kind === CROP.olive) {
      const taken = new Set<string>();
      // Olives stood far apart, 10 to 15 m (they need the room).
      grid(13, p.terraced ? 6 : 13, (x, z, i, j) => {
        if (rnd(i, j, 1) < 0.16) return; // a tree gone, or never planted
        let X = x + (rnd(i, j, 2) - 0.5) * 3.5 * METER;
        let Z = z + (rnd(i, j, 3) - 0.5) * 3.5 * METER;
        if (p.terraced) {
          const [tx, tz, level] = ontoTerrace(X, Z);
          const key = `${level}|${i}`;
          if (taken.has(key)) return;
          taken.add(key);
          X = tx;
          Z = tz;
        }
        put("olive-tree", X, Z, rnd(i, j, 4) * Math.PI * 2, age * (0.75 + rnd(i, j, 5) * 0.4));
      });
    } else if (p.kind === CROP.vine) {
      // Rows of vines (each model a stretch of about 4 m), 3 m apart.
      const taken = new Set<string>();
      grid(4.3, 4.2, (x, z, i, j) => {
        // Every other stretch of a row (the vines sprawl between).
        if ((i + j) % 2 || rnd(i, j, 1) < 0.08) return;
        let X = x;
        let Z = z;
        if (p.terraced) {
          const [tx, tz, level] = ontoTerrace(X, Z);
          const key = `${level}|${i}|${j % 2}`;
          if (taken.has(key)) return;
          taken.add(key);
          X = tx;
          Z = tz;
        }
        put("grapevine", X, Z, -p.angle + (rnd(i, j, 2) - 0.5) * 0.15, 0.85 + rnd(i, j, 3) * 0.3);
      });
      // A watchtower or booth for the keeper (Isaías 5:2).
      if (p.seed < 0.5) put("booth", p.cx, p.cz, p.angle, 1);
    } else if (p.kind === CROP.orchard) {
      grid(8, 8, (x, z, i, j) => {
        if (rnd(i, j, 1) < 0.12) return;
        put("date-palm", x + (rnd(i, j, 2) - 0.5) * 2 * METER, z + (rnd(i, j, 3) - 0.5) * 2 * METER, rnd(i, j, 4) * 6.28, 0.7 + rnd(i, j, 5) * 0.45);
      });
    } else if (p.kind === CROP.barley || p.kind === CROP.wheat || p.kind === CROP.fallow || p.kind === CROP.stubble) {
      // A lone tree left standing in the field (shade for the reapers), and
      // a booth for the watchman in some (Isaías 1:8).
      if (p.seed < 0.3) {
        const f = eco.sample(p.cx, p.cz);
        const x = p.cx + (p.seed - 0.15) * p.hw * 2;
        put(f.h < 300 ? "sycamore-fig" : "olive-tree", x, p.cz, p.seed * 40, f.h < 300 ? 0.6 + p.seed : 0.9 + p.seed);
      } else if (p.seed > 0.82) put("booth", p.cx, p.cz, p.angle, 1);
    }
    p.plants = list;
    return list;
  };

  // --- The mask ---------------------------------------------------------------------
  // Two buffers: the shader reads the front one while the back one is drawn.
  let front = new Uint8Array(MASK * MASK * 4);
  let back = new Uint8Array(MASK * MASK * 4);
  const texture = new THREE.DataTexture(front, MASK, MASK, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.flipY = false;
  fieldUniforms.fieldMap.value = texture;
  let frontBox: { x0: number; z0: number } | null = null;
  let frontVersion = -1;
  // The mask being drawn: where, and the parcels still to draw.
  let drawing: { x0: number; z0: number; queue: Parcel[]; version: number } | null = null;

  const raster = (buf: Uint8Array, x0: number, z0: number, p: Parcel) => {
    const i0 = Math.max(0, Math.floor((p.cx - p.r - x0) / TEXEL));
    const i1 = Math.min(MASK - 1, Math.ceil((p.cx + p.r - x0) / TEXEL));
    const j0 = Math.max(0, Math.floor((p.cz - p.r - z0) / TEXEL));
    const j1 = Math.min(MASK - 1, Math.ceil((p.cz + p.r - z0) / TEXEL));
    const r = p.kind * 16 + 8;
    const g = Math.round(p.seed * 255);
    let ang = p.angle % Math.PI;
    if (ang < 0) ang += Math.PI;
    const b = Math.min(127, Math.round((ang / Math.PI) * 128)) + (p.terraced ? 128 : 0);
    // The edge fades over ~6 m inside the outline.
    const fade = 9 * METER;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * TEXEL;
        const z = z0 + (j + 0.5) * TEXEL;
        if (!inside(x, z, p.poly)) continue;
        const a = Math.round(Math.min(1, edgeDistance(x, z, p.poly) / fade) * 255);
        const o = (j * MASK + i) * 4;
        if (a <= buf[o + 3]) continue;
        buf[o] = r;
        buf[o + 1] = g;
        buf[o + 2] = b;
        buf[o + 3] = a;
      }
  };

  let lastUpload = 0;
  let pendingUpload = false;
  const upload = () => {
    texture.image.data = front;
    texture.needsUpdate = true;
    pendingUpload = false;
    lastUpload = performance.now();
  };

  // --- Towns to lay out: nearest first, a little each frame -----------------------
  let focus = { x: 0, z: 0 };
  const queue: CountryTown[] = [];
  let active: { town: CountryTown; steps: Generator<void, Parcel[]> } | null = null;
  let lastSignature = "";

  return {
    /** The towns standing (towns.ts), for the year shown. */
    setTowns(list: CountryTown[], y: number) {
      const t0 = performance.now();
      // Handed over again unchanged (the towns rebuild often): nothing to do.
      const signature = list.map((t) => `${t.id}|${t.key}`).join(";");
      if (signature === lastSignature) return false;
      lastSignature = signature;
      towns = list;
      year = y;
      const ids = new Set(list.map((t) => t.id));
      for (const id of [...byTown.keys()]) if (!ids.has(id)) byTown.delete(id);
      queue.length = 0;
      // A town being laid out goes on (the towns are handed over again often).
      if (active && !list.some((t) => t.id === active!.town.id && t.key === active!.town.key)) active = null;
      for (const t of list) {
        const e = byTown.get(t.id);
        if (active?.town.id === t.id) continue;
        if (!e || e.key !== t.key) {
          byTown.delete(t.id);
          queue.push(t);
        }
      }
      eco.setSettlements(list.filter((t) => !t.razed).map((t) => ({ x: t.x, z: t.z, r: t.r, reach: t.open === "camp" ? 400 * METER : reachOf(t) })));
      index();
      // For the bench (towns.mjs --mode year), as ecology.setRoads.
      performance.measure?.("swap:farmland.setTowns", { start: t0 });
      return true;
    },
    /**
     * Each frame: lays out towns near the camera and draws the mask, within
     * a few milliseconds. True when the parcels changed (plants to show).
     */
    update(target: THREE.Vector3, on: boolean, budget = 3) {
      fieldUniforms.fieldOn.value = on ? 1 : 0;
      if (!on) return false;
      focus = { x: target.x, z: target.z };
      const start = performance.now();
      let changed = false;
      if (queue.length || active) {
        queue.sort((a, b) => Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z));
        while (performance.now() - start < budget) {
          if (!active) {
            // Far towns wait until the camera comes (their fields wouldn't show).
            if (!queue.length || Math.hypot(queue[0].x - focus.x, queue[0].z - focus.z) > 0.6) break;
            const town = queue.shift()!;
            active = { town, steps: layOut(town) };
          }
          const step = active.steps.next();
          if (step.done) {
            byTown.set(active.town.id, { key: active.town.key, parcels: step.value });
            active = null;
            changed = true;
          }
        }
        if (changed) index();
      }
      // The mask: drawn again round the camera when it has gone a fair way,
      // or when parcels came or went.
      const want = !frontBox || Math.abs(target.x - (frontBox.x0 + SPAN / 2)) > SPAN * 0.2 || Math.abs(target.z - (frontBox.z0 + SPAN / 2)) > SPAN * 0.2;
      // Parcels came or went (a town laid out, or gone in another year).
      if (!drawing && (want || (frontBox && frontVersion !== version))) {
        const x0 = want || !frontBox ? Math.round((target.x - SPAN / 2) / TEXEL) * TEXEL : frontBox.x0;
        const z0 = want || !frontBox ? Math.round((target.z - SPAN / 2) / TEXEL) * TEXEL : frontBox.z0;
        back.fill(0);
        drawing = { x0, z0, queue: all.filter((p) => p.cx + p.r > x0 && p.cx - p.r < x0 + SPAN && p.cz + p.r > z0 && p.cz - p.r < z0 + SPAN), version };
      }
      if (drawing) {
        if (drawing.version !== version) {
          back.fill(0);
          drawing = { ...drawing, queue: all.filter((p) => p.cx + p.r > drawing!.x0 && p.cx - p.r < drawing!.x0 + SPAN && p.cz + p.r > drawing!.z0 && p.cz - p.r < drawing!.z0 + SPAN), version };
        }
        while (drawing.queue.length && performance.now() - start < budget + 2) raster(back, drawing.x0, drawing.z0, drawing.queue.pop()!);
        if (!drawing.queue.length) {
          [front, back] = [back, front];
          frontBox = { x0: drawing.x0, z0: drawing.z0 };
          frontVersion = drawing.version;
          fieldUniforms.fieldBox.value.set(frontBox.x0, frontBox.z0, frontBox.x0 + SPAN, frontBox.z0 + SPAN);
          drawing = null;
          pendingUpload = true;
        }
      }
      if (pendingUpload && performance.now() - lastUpload > 400) upload();
      return changed;
    },
    /**
     * The terraces' stone walls within `range` of a point, as one geometry in
     * world units (fieldstone, for masonry.ts): each wall follows its
     * contour, found by walking along the slope to its height, a dry-stone
     * face of ~1 m on the downhill side and a narrow top.
     */
    terraceWalls(x: number, z: number, range: number): THREE.BufferGeometry | null {
      const pos: number[] = [];
      const col: number[] = [];
      const c = new THREE.Color();
      for (const p of all) {
        if (!p.terraced || Math.hypot(p.cx - x, p.cz - z) - p.r > range) continue;
        const hs = [...p.poly, [p.cx, p.cz] as [number, number]].map(([px, pz]) => metres(px, pz));
        const lo = Math.ceil(Math.min(...hs) / TERRACE_STEP);
        const hi = Math.floor(Math.max(...hs) / TERRACE_STEP);
        const ca = Math.cos(p.angle);
        const sa = Math.sin(p.angle);
        const stations = Math.floor((p.hw * 2) / (3 * METER));
        for (let L = lo; L <= hi; L++) {
          const target = L * TERRACE_STEP;
          let prev: [number, number, number, number, number] | null = null;
          for (let k = 0; k <= stations; k++) {
            const lu = -p.hw + k * 3 * METER;
            let px = p.cx + lu * ca;
            let pz = p.cz + lu * sa;
            let f = eco.sample(px, pz);
            for (let it = 0; it < 4 && f.slope > 0.02; it++) {
              const run = Math.max(-40, Math.min(40, (target - metres(px, pz)) / f.slope)) * METER;
              px += (f.gx / f.slope) * run;
              pz += (f.gz / f.slope) * run;
              f = eco.sample(px, pz);
            }
            const ok = f.slope > 0.02 && Math.abs(metres(px, pz) - target) < 0.35 && inside(px, pz, p.poly) && edgeDistance(px, pz, p.poly) > 2 * METER;
            if (!ok) {
              prev = null;
              continue;
            }
            // Uphill, to lay the wall's top.
            const ux = (f.gx / f.slope) * 0.5 * METER;
            const uz = (f.gz / f.slope) * 0.5 * METER;
            const cur: [number, number, number, number, number] = [px, pz, ctx.groundAt(px, pz), ux, uz];
            if (prev && Math.hypot(px - prev[0], pz - prev[1]) < 6 * METER) {
              const [ax, az, ay, aux, auz] = prev;
              const [bx, bz, by] = cur;
              const k0 = 0.4 * METER;
              const k1 = 0.75 * METER;
              // The face, then the top.
              pos.push(ax, ay - k0, az, bx, by - k0, bz, bx, by + k1, bz, ax, ay - k0, az, bx, by + k1, bz, ax, ay + k1, az);
              pos.push(ax, ay + k1, az, bx, by + k1, bz, bx + aux, by + k1, bz + auz, ax, ay + k1, az, bx + aux, by + k1, bz + auz, ax + aux, ay + k1, az + auz);
              c.set("#ab9c80").multiplyScalar(0.85 + hash2(p.id, L * 97 + k, 5) * 0.3);
              for (let v = 0; v < 12; v++) col.push(c.r, c.g, c.b);
            }
            prev = cur;
          }
        }
      }
      if (!pos.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      // Colours as buildings.ts's Builder writes them (masonry.ts picks fieldstone).
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    },
    /** Still laying out towns near the camera or drawing the mask: keep the frames coming. */
    busy: () => !!drawing || pendingUpload || !!active || queue.some((t) => Math.hypot(t.x - focus.x, t.z - focus.z) <= 0.6),
    /** The relief changed: the terraces' heights in the shader follow it. */
    setRelief(relief: number) {
      fieldUniforms.fieldMeters.value = 1 / (Y_PER_METER * relief);
    },
    parcelAt,
    /**
     * What the mask says at a point: the crop and how fully it covers (0-1,
     * read bilinearly, so edges are soft), for the crops up close and the grass.
     */
    cropAt(x: number, z: number): { kind: number; cover: number; seed: number } {
      if (!frontBox || !fieldUniforms.fieldOn.value) return { kind: 0, cover: 0, seed: 0 };
      const fx = (x - frontBox.x0) / TEXEL - 0.5;
      const fz = (z - frontBox.z0) / TEXEL - 0.5;
      const i = Math.floor(fx);
      const j = Math.floor(fz);
      if (i < 0 || j < 0 || i >= MASK - 1 || j >= MASK - 1) return { kind: 0, cover: 0, seed: 0 };
      const u = fx - i;
      const v = fz - j;
      const o = (j * MASK + i) * 4;
      const a = (k: number) => front[k + 3] / 255;
      const cover = (a(o) * (1 - u) + a(o + 4) * u) * (1 - v) + (a(o + MASK * 4) * (1 - u) + a(o + MASK * 4 + 4) * u) * v;
      // The kind of the nearest texel that has one.
      let best = -1;
      let bestA = 0;
      for (const k of [o, o + 4, o + MASK * 4, o + MASK * 4 + 4])
        if (front[k + 3] > bestA) {
          bestA = front[k + 3];
          best = k;
        }
      if (best < 0) return { kind: 0, cover: 0, seed: 0 };
      return { kind: front[best] >> 4, cover, seed: front[best + 1] / 255 };
    },
    /**
     * The parcels' trees, vines and booths within `range` of a point; beyond
     * half of it only some of the trees (cards there, over the ground's own
     * painted crowns).
     */
    plantsNear(x: number, z: number, range: number, vineRange: number) {
      const out: ModelInstance[] = [];
      // Nearest parcels first; past a budget of copies, only some of each
      // parcel's trees (models.ts draws every copy it is given).
      const near = all.map((p) => ({ p, d: Math.hypot(p.cx - x, p.cz - z) - p.r })).filter((e) => e.d <= range && (e.p.kind !== CROP.vine || e.d <= vineRange));
      near.sort((a, b) => a.d - b.d);
      for (const { p, d } of near) {
        const keep = out.length < 2500 && d < range * 0.5 ? 1 : out.length < 5000 ? 0.3 : 0.12;
        const list = plantsOf(p);
        for (let i = 0; i < list.length; i++) if (keep === 1 || hash2(p.id, i, 99) < keep) out.push(list[i]);
      }
      return out;
    },

    /** The ground changed: stand the plants on it again. */
    reground() {
      const steps = this.regroundSteps();
      while (!steps.next().done);
    },
    /** As reground, a few hundred plants a step (frameWork.ts). */
    *regroundSteps(): Generator<unknown, void, undefined> {
      let n = 0;
      for (const p of all)
        if (p.plants)
          for (const m of p.plants) {
            m.position.y = ctx.groundAt(m.position.x, m.position.z);
            if (++n % 400 === 0) yield;
          }
    },
    /** Every parcel of the year (for the workers and animals: countryside.ts). */
    parcels: () => all,
    /** The towns of the year as handed over (their outline and the spots they keep: countryside.ts). */
    towns: () => towns,
    version: () => version,
    year: () => year,
    dispose() {
      texture.dispose();
      fieldUniforms.fieldMap.value = empty;
    },
  };
}

export type Farmland = ReturnType<typeof createFarmland>;
