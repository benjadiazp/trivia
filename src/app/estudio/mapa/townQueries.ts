// What the rest of the map asks of the towns standing (towns.ts): the
// farmland's countryside, the painted roads' towns and the walk's obstacles.
import { KIND } from "./cities";
import { METER, MODELS, type ModelInstance } from "./models";
import { wallBlocks } from "./cityWalls";
import { BUILT } from "./townStanding";
import { isCourtWall } from "./townYards";
import type { Instance } from "./cities";
import type { Built } from "./townBuild";

/**
 * The towns built now, for their farmland (farmland.ts): middle, radius,
 * outline, the streets out of their gates and what they set down outside
 * (threshing floors, presses, folds, the well), which no field covers.
 * In steps: looking through every town's houses at once took 20-50 ms of a
 * frame on a phone after a change of year.
 */
export function* countrysideOf(built: Built[]) {
  const SPOTS: Record<string, number> = { "threshing-floor": 14, "olive-press": 9, "wine-press": 9, sheepfold: 12, well: 8, cart: 5 };
  const out = [];
  let looked = 0;
  for (const b of [...built]) {
    const spots: [number, number, number][] = [];
    for (const m of b.models) {
      if (++looked % 2500 === 0) yield;
      const r = SPOTS[m.model];
      if (r !== undefined) spots.push([m.position.x, m.position.z, r * METER]);
    }
    out.push({
      id: b.id,
      key: b.key,
      x: b.center[0],
      z: b.center[1],
      r: b.poly ? Math.max(...b.poly.map(([x, z]) => Math.hypot(x - b.center[0], z - b.center[1]))) : 60 * METER,
      poly: b.poly,
      open: b.open,
      razed: b.razed,
      exits: b.exits.map((e) => ({ points: e.points, width: e.width })),
      spots,
    });
  }
  return out;
}

/** Every standing town, for the painted roads (roads.ts): its outline, gates and ways out, streets. */
export const paintableOf = (built: Built[]) =>
  built
    .filter((b) => !b.razed && b.poly)
    .map((b) => {
      const poly = b.poly!;
      const xs = poly.map((p) => p[0]);
      const zs = poly.map((p) => p[1]);
      return {
        id: b.id,
        poly,
        box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] as [number, number, number, number],
        // Also one whose walls are left out for now (phones, from afar).
        walled: !!b.wall || b.noWall,
        // Each way out starts at its gate, then straight out of it (streets.ts exitRoad).
        gates: b.exits.filter((e) => e.points.length > 1).map((e) => e.points[0]),
        houses: b.houses,
        streets: b.streets,
        exits: b.exits,
        paths: b.paths,
        paved: b.paved,
        plazas: b.plazas,
      };
    });

/** How high a step a walker takes: from a terrace's edge or a flight's first step (world units). */
const STEP_UP = 0.55 * METER;
/** The crack between a flight of steps and the wall it goes up along: stepped over, not fallen into. */
const GAP = 0.15 * METER;
/** Half the crack between two terraces side by side, too narrow for a body: whoever fell in could not get out. */
const CRACK = 0.09 * METER;
/** What people walk on top of: a hill house's terrace, a yard's beaten floor, the steps up to them. */
const walkedOn = (k: Instance) => k.kind === KIND.terrace || k.kind === KIND.steps;
/** The top of one of those at a point within `r` of it, or -Infinity: steps are taken as the slope they climb (high at their -x). */
const topOf = (k: Instance, x: number, z: number, r: number) => {
  const dx = x - k.x;
  const dz = z - k.z;
  if (Math.abs(dx) > k.w + k.d || Math.abs(dz) > k.w + k.d) return -Infinity;
  const c = Math.cos(k.yaw);
  const s = Math.sin(k.yaw);
  const lx = dx * c - dz * s;
  if (Math.abs(lx) > k.w / 2 + r || Math.abs(dx * s + dz * c) > k.d / 2 + r) return -Infinity;
  return k.y + k.h * (k.kind === KIND.steps ? Math.max(0, Math.min(1, 0.5 - lx / k.w)) : 1);
};

/** Something that stops a walker, or that he walks on (`block`): a turned box, x and z its middle. `great`: a great building that is a model; `court`: a shared courtyard's wall. */
type Thing = { x: number; z: number; c: number; s: number; hw: number; hd: number; is: "house" | "great" | "stands" | "court" | "walkedOn"; block: Instance | null };
type Things = { cells: Map<number, Thing[]>; great: Thing[] };
/** The squares the things of a town are listed by, and the most of them one is listed in: past it, it is looked at every time. */
const CELL = 12 * METER;
const MOST_CELLS = 600;
const cellKey = (i: number, j: number) => i * 4194304 + j;
/** From a house's middle, the circle the story's camera keeps out of (cinema.ts), as it always did. */
const ROUND_HOUSE = 3.4 * METER;
/** A gate with its way through: each side takes this share of its half width, the middle stays open. */
const GATE = /^(city-gate|ishtar-gate)$/;
/** What a model that is not one of the town's houses is to a walker, worked out once a kind: a town has tens of thousands of copies. */
const buildings = new Map<string, "stands" | "great" | null>();
const buildingOf = (id: string) => {
  let is = buildings.get(id);
  if (is === undefined) buildings.set(id, (is = /^(city-gate|rahab-house)$/.test(id) ? "stands" : BUILT.test(id) || id.startsWith("temple-") ? "great" : null));
  return is;
};

/**
 * What stands in a town by the squares of ground it covers, made the first
 * time a walker or a story's camera comes near it: every step looked through
 * all of the town's houses and blocks before. What it holds of a block is the
 * block itself, whose height changes with the ground's relief; nothing here
 * moves to the side.
 */
const thingsOf = new WeakMap<Built, Things>();
function thingsIn(b: Built): Things {
  const known = thingsOf.get(b);
  if (known) return known;
  const cells = new Map<number, Thing[]>();
  const great: Thing[] = [];
  const add = (is: Thing["is"], x: number, z: number, yaw: number, hw: number, hd: number, block: Instance | null = null) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const t: Thing = { x, z, c, s, hw, hd, is, block };
    // The box as turned (a house: its circle too), and a crack's width more.
    const least = is === "house" ? ROUND_HOUSE : 0;
    const rx = Math.max(least, Math.abs(c) * hw + Math.abs(s) * hd) + GAP;
    const rz = Math.max(least, Math.abs(s) * hw + Math.abs(c) * hd) + GAP;
    const [i0, i1] = [Math.floor((x - rx) / CELL), Math.floor((x + rx) / CELL)];
    const [j0, j1] = [Math.floor((z - rz) / CELL), Math.floor((z + rz) / CELL)];
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > MOST_CELLS) return void great.push(t);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const list = cells.get(cellKey(i, j));
        if (list) list.push(t);
        else cells.set(cellKey(i, j), [t]);
      }
  };
  /** A model's box, as it is drawn; a gate's two sides. */
  const addModel = (is: Thing["is"], m: ModelInstance) => {
    const size = MODELS[m.model]?.meters ?? [10, 10, 8];
    const { x, z } = m.position;
    const hw = (size[0] * m.scale * (m.stretch?.[0] ?? 1) * METER) / 2;
    const hd = (size[2] * m.scale * (m.stretch?.[2] ?? 1) * METER) / 2;
    if (!GATE.test(m.model)) return add(is, x, z, m.yaw, hw, hd);
    // The Ishtar gate's arch is 3.2 m of its 22: its sides are wider than a
    // town gate's. At Babilonia the wall's own gate and the main street pass
    // 9 m beside its middle, through where one side stands: that side is left
    // out, as the whole model was before it stopped anybody.
    if (m.model === "ishtar-gate") {
      const reach = (MODELS["city-gate"].meters[0] * METER) / 2;
      for (const side of [-1, 1]) {
        const sx = x + Math.cos(m.yaw) * side * 0.58 * hw;
        const sz = z - Math.sin(m.yaw) * side * 0.58 * hw;
        const closes = b.wallModels.some(({ inst }) => inst.model === "city-gate" && Math.hypot(inst.position.x - sx, inst.position.z - sz) < 0.42 * hw + reach);
        if (!closes) add(is, sx, sz, m.yaw, hw * 0.42, hd);
      }
      return;
    }
    for (const side of [-0.7, 0.7]) add(is, x + Math.cos(m.yaw) * side * hw, z - Math.sin(m.yaw) * side * hw, m.yaw, hw * 0.3, hd);
  };
  // A house is told by its middle: what the town lists of it is only that (and a camp's tents are among them).
  const spot = (x: number, z: number) => x * 4194304 + z;
  const homes = new Set(b.houses.map(([x, z]) => spot(x, z)));
  for (const m of b.models) {
    const is = homes.size && homes.delete(spot(m.position.x, m.position.z)) ? "house" : buildingOf(m.model);
    if (is) addModel(is, m);
  }
  // Not the footings: low, under what stands on them (and a gate's passage). But a shared courtyard's walls are made as footings too.
  for (const k of b.blocks) {
    if (walkedOn(k)) add("walkedOn", k.x, k.z, k.yaw, k.w / 2, k.d / 2, k);
    else if (isCourtWall(k)) add("court", k.x, k.z, k.yaw, k.w / 2, k.d / 2);
    else if (k.kind !== KIND.footing && (!k.monument || k.monument.height > 1.5)) add("stands", k.x, k.z, k.yaw, k.w / 2, k.d / 2);
  }
  const made = { cells, great };
  thingsOf.set(b, made);
  return made;
}
/** Whether `hit` is true of anything of a town's that stands within `r` of a point. */
function anyNear(b: Built, x: number, z: number, r: number, hit: (t: Thing) => boolean) {
  const { cells, great } = thingsIn(b);
  for (const t of great) if (hit(t)) return true;
  const i1 = Math.floor((x + r) / CELL);
  const j0 = Math.floor((z - r) / CELL);
  const j1 = Math.floor((z + r) / CELL);
  for (let i = Math.floor((x - r) / CELL); i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const list = cells.get(cellKey(i, j));
      if (list) for (const t of list) if (hit(t)) return true;
    }
  return false;
}
/** How far a body of radius `r` at a point reaches into a box, over the ground: over `r` with its middle inside, under 0 when clear. */
const reachIn = (t: Thing, x: number, z: number, r: number) => {
  const dx = x - t.x;
  const dz = z - t.z;
  return r + Math.min(t.hw - Math.abs(dx * t.c - dz * t.s), t.hd - Math.abs(dx * t.s + dz * t.c));
};

/**
 * For the walk alone: the terrace, yard floor or steps under a point, or
 * -Infinity. (Not among `raised`, which the crowds go through for each person
 * in every frame: a hill town has thousands of these, and no street crosses one.)
 */
export function terraceAt(built: Built[], x: number, z: number) {
  let y = -Infinity;
  for (const b of built)
    if (Math.hypot(b.center[0] - x, b.center[1] - z) < 0.3)
      anyNear(b, x, z, 0, ({ block: k }) => {
        if (k) y = Math.max(y, topOf(k, x, z, k.kind === KIND.steps ? GAP : CRACK));
        return false;
      });
  return y;
}

/** A shared courtyard's wall stops nobody at a house's door it runs before nearer than this to the front, over a body's width to each side of the door. */
const BEFORE_DOOR = 0.85 * METER;
const DOOR_HALF = 0.6 * METER;
/** Whether a body at a point is passing a wall (`w`) at such a door. */
const atDoor = (b: Built, w: Thing, x: number, z: number, r: number) =>
  anyNear(b, x, z, r + BEFORE_DOOR + w.hd, (h) => {
    if (h.is !== "house") return false;
    const dx = x - h.x;
    const dz = z - h.z;
    const off = dx * h.s + dz * h.c - h.hd;
    if (Math.abs(dx * h.c - dz * h.s) > DOOR_HALF || off < -r || off > BEFORE_DOOR + w.hd + r) return false;
    // Where the wall meets the line straight out from the door.
    for (let d = -0.3 * METER; d < BEFORE_DOOR; d += 0.1 * METER) {
      const wx = h.x + (h.hd + d) * h.s - w.x;
      const wz = h.z + (h.hd + d) * h.c - w.z;
      if (Math.abs(wx * w.c - wz * w.s) < w.hw && Math.abs(wx * w.s + wz * w.c) < w.hd) return true;
    }
    return false;
  });

/**
 * For the walk: whether a body of radius r (world units) at x, z would be
 * inside a house, a great building, a wall or a tower (a gate lets
 * people through, its sides don't). With `feet`, the height a walker stands
 * at, a terrace or its steps stop only one who would have to climb onto them;
 * and `from`, where the walker is now: one who stands with a part of his body
 * in something (in a terrace's wall, stepped off its edge; beside a house, set
 * down there) may go along it or away, never deeper.
 *
 * Without `feet` it is a story's camera that asks, how high it must fly
 * (cinema.ts): the houses stop it by the circle its shots were set with, and
 * the modelled great buildings and the shared courtyards' walls not at all.
 */
export function blockedIn(built: Built[], x: number, z: number, r: number, feet?: number, from?: { x: number; z: number }) {
  for (const b of built) {
    if (Math.hypot(b.center[0] - x, b.center[1] - z) > 0.3) continue;
    const stops = (t: Thing) => {
      if (feet === undefined) {
        if (t.is === "house") return Math.hypot(t.x - x, t.z - z) < ROUND_HOUSE + r;
        return t.is !== "great" && t.is !== "court" && t.block?.part !== "yard" && reachIn(t, x, z, r) > 0;
      }
      // (Half a body's width: the steps lie along the wall they lead up.)
      if (t.block) {
        if (topOf(t.block, x, z, r / 2) <= feet + STEP_UP) return false;
        const now = from ? reachIn(t, from.x, from.z, r / 2) : 0;
        return !(now > 0 && now <= r / 2 && reachIn(t, x, z, r / 2) <= now + 1e-9);
      }
      const deep = reachIn(t, x, z, r);
      return deep > 0 && !(from && deep <= reachIn(t, from.x, from.z, r) + 1e-9) && !(t.is === "court" && atDoor(b, t, x, z, r));
    };
    if (anyNear(b, x, z, r, stops)) return true;
    if (b.wall && wallBlocks(b.wall.collider, x, z, r)) return true;
  }
  return false;
}

/** A walker's body (walk.ts), as he is set down in a street. */
const BODY = 0.3 * METER;
/**
 * For the walk: the street point nearest x, z in a town close by, or null.
 * Not one where a walker could not move: a few lie in the town's wall or a
 * gate's side, mostly where a street ends at a gate.
 */
export function streetNear(built: Built[], x: number, z: number) {
  let best: [number, number] | null = null;
  let bd = 0.02;
  for (const b of built)
    for (const st of b.streets)
      for (const [px, pz] of st.points) {
        const d = Math.hypot(px - x, pz - z);
        if (d >= bd || blockedIn(built, px, pz, BODY, Math.max(b.surfaceAt(px, pz), terraceAt(built, px, pz)))) continue;
        bd = d;
        best = [px, pz];
      }
  return best;
}
