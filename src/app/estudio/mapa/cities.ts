// The cities as small 3D towns, like the map of a strategy game: from afar a
// cluster of roofs inside its wall, up close its houses, towers and main
// building. Each is built from simple shapes in the style of its land and
// age, following the JW illustrations studied for the map (see
// plans/estudio.md): flat-roofed stone houses in Canaan and Israel (study
// edition, "Una casa del siglo primero"), mud brick and domed granaries in
// Egypt (lfb lessons 15 and 17), brick and a stepped tower in Mesopotamia
// (Babel in lfb lesson 7 and "Seamos valientes"), white walls and tiled roofs
// in the Greek and Roman cities of Pablo's journeys. No idols or pagan
// statues: places are told by their architecture.
//
// Sizes are symbolic (a house is drawn some 200 m wide), so a town can be
// seen from the height a journey's step is shown at.
import * as THREE from "three";
import { existsAt, type Place } from "./atlas.mjs";
import { runAll } from "./frameWork";
import { styleOf } from "./townSpec.mjs";

export type Style = "levant" | "egypt" | "mesopotamia" | "classical";

// The great cities, drawn larger.
const LARGE = new Set(["ninive", "babilonia", "jerusalen", "roma", "ur", "efeso", "antioquia", "corinto", "atenas", "damasco", "tiro", "sidon", "rameses"]);
const MEDIUM = new Set(["hebron", "siquem", "jerico", "haran", "tarso", "tesalonica", "filipos", "cesarea", "beer-seba", "betel", "capernaum", "nazaret", "mileto", "pafos", "salamina", "siracusa", "puteoli"]);

const PALETTE: Record<Style, { walls: string[]; roof?: string[]; wall: string; tower: string }> = {
  levant: { walls: ["#d9c9a6", "#cdb994", "#c2ab82", "#e3d6b8"], wall: "#b9a47c", tower: "#a8926a" },
  egypt: { walls: ["#c9ab78", "#e6dcc4", "#bf9e6c", "#d8c49b"], wall: "#b7955f", tower: "#a8865a" },
  mesopotamia: { walls: ["#c59c6a", "#b88d5c", "#d2ad7d", "#a97f52"], wall: "#a77b4e", tower: "#96703f" },
  classical: { walls: ["#efeadf", "#e6dfcf", "#f3efe6", "#ddd4c2"], roof: ["#b5532e", "#a6482a", "#c0613a"], wall: "#cfc6b2", tower: "#bfb6a0" },
};

/** A small random generator, so each city is always built the same way. */
const seeded = (text: string) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
};

/**
 * What the facade shader draws on a box (webgpu/blocks.ts): plain, a house (stone
 * courses, a door on its front, small high windows, a parapet), city wall,
 * tower, gate, fine temple ashlar, outside stair, or mud brick.
 */
// footing: the stone base under a building on a slope (towns.ts), in
// courses of real size whatever its height; steps: the flight up to its door.
// cellar: a base tall enough to be a storey dug into the hill, with small
// windows; yard: the walls of a yard between two houses (townYards.ts); room and
// shed: a room built on to a house, plastered or of bare field stone, with a
// parapet round its flat roof (townRooms.ts).
export const KIND = { plain: 0, house: 1, wall: 2, tower: 3, gate: 4, ashlar: 5, stair: 6, brick: 7, footing: 8, steps: 9, cellar: 10, yard: 11, terrace: 12, room: 13, shed: 14, /** Walls of plaster under a tiled roof ("tiled" shape); a tenth more for each storey (webgpu/blocks.ts). */ tiled: 15, /** A room without its roof, burned ("yard" shape, townRuins.ts): one more for each age of its weeds, a tenth for each metre of wall over its floor. */ ruin: 17 } as const;
export type Instance = { part: string; x: number; z: number; y: number; w: number; h: number; d: number; yaw: number; color: string; kind?: number; /** The ground's height under it, at full relief. */ g?: number; /** A great building drawn by monuments.ts: its id, its own height and the slope under it (m). */ monument?: { id: string; height: number; slope: number; /** How far it leans to follow the ground along its width: metres up a metre, its walls upright (a great street's porticoes). */ tilt?: number; /** Its outline in its own frame (metres, x z pairs), when it is no box: the temple mount. */ shape?: number[] } };
/** A city's buildings, and its wall drawn as segments (so a story can bring them down). */
export type CityModel = {
  place: Place;
  center: THREE.Vector3;
  radius: number;
  instances: Instance[];
  wall: Instance[];
  /** Jericó: Rahab's house, built into the wall (Josué 2:15): which wall
   * pieces carry it, where its window is and which way it looks (out of the city). */
  rahab?: { pieces: number[]; window: THREE.Vector3; outward: THREE.Vector3 };
};

export type CityContext = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => [number, number];
  /** Height of the ground at a world position. */
  groundAt: (x: number, z: number) => number;
  /** Whether there is water at a world position. */
  waterAt?: (x: number, z: number) => boolean;
};

/** A town on a shore is drawn larger than life: move it inland, away from
 * the water, so its houses don't stand in the sea. */
export function onLand(cx: number, cz: number, radius: number, waterAt?: (x: number, z: number) => boolean): [number, number] {
  if (!waterAt) return [cx, cz];
  for (let step = 0; step < 8; step++) {
    let wx = 0;
    let wz = 0;
    let wet = 0;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      for (const f of [0.4, 0.8, 1.1]) {
        const x = cx + Math.cos(a) * radius * f;
        const z = cz + Math.sin(a) * radius * f;
        if (waterAt(x, z)) {
          wx += Math.cos(a);
          wz += Math.sin(a);
          wet++;
        }
      }
    }
    if (!wet && !waterAt(cx, cz)) break;
    const len = Math.hypot(wx, wz) || 1;
    cx -= (wx / len) * radius * 0.25;
    cz -= (wz / len) * radius * 0.25;
  }
  return [cx, cz];
}

// One shape per part, 1 unit in size, standing on the ground.
/** The shapes the real-size towns are made of (townBuild.ts, townYards.ts). */
/** How wide the rim of a "yard" shape's top is (of its side), and the height that marks the floor inside it: no other shape has a corner there. */
const RIM = 0.05;
export const SUNK = 0.9;
/** How wide the wings of a "court" shape are (of its side), round its open court. */
export const WING = 0.31;
/** Of a "tiled" shape: a storey's height (m), and how high its roof rises over its eaves, of its shorter side. */
export const FLOOR = 3.1;
export const PITCH = 0.08;
const TOWN_SHAPES = ["box", "steps", "yard", "bank", "court", "tiled"];
const SHAPES: Record<string, () => THREE.BufferGeometry> = {
  box: () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  // The same without the underside, which nobody sees (townYards.ts; thousands),
  // its top a rim round a floor at `SUNK`: the material sets that floor down
  // behind a parapet for a room, and level with the rim for all else
  // (webgpu/blocks.ts). One shape for both: another would be draws of its own.
  yard: () => {
    const at: number[] = [];
    const index: number[] = [];
    const quad = (...corners: number[][]) => {
      const n = at.length / 3;
      for (const p of corners) at.push(...p);
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    const i = 0.5 - RIM;
    // Each side's two ends, going round so that every face looks out.
    for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) {
      const [oa, ob] = [[ax * 0.5, az * 0.5], [bx * 0.5, bz * 0.5]];
      const [ia, ib] = [[ax * i, az * i], [bx * i, bz * i]];
      quad([oa[0], 0, oa[1]], [ob[0], 0, ob[1]], [ob[0], 1, ob[1]], [oa[0], 1, oa[1]]);
      quad([oa[0], 1, oa[1]], [ob[0], 1, ob[1]], [ib[0], 1, ib[1]], [ia[0], 1, ia[1]]);
      quad([ia[0], 1, ia[1]], [ib[0], 1, ib[1]], [ib[0], SUNK, ib[1]], [ia[0], SUNK, ia[1]]);
    }
    quad([-i, SUNK, i], [i, SUNK, i], [i, SUNK, -i], [-i, SUNK, -i]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  },
  // A whole house of the river lands (townInsulae.ts): four wings round a court
  // open to the sky, whose floor is the ground itself. One copy for what took
  // three or four rooms: Babilonia has 470 hectares of them. Its roof behind the
  // parapet at `SUNK`, as the shape above.
  court: () => {
    const at: number[] = [];
    const index: number[] = [];
    const quad = (...corners: number[][]) => {
      const n = at.length / 3;
      for (const p of corners) at.push(...p);
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    const [i, c] = [0.5 - RIM / 2, 0.5 - WING];
    for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) {
      const ring = (r: number, y: number) => [[ax * r, y, az * r], [bx * r, y, bz * r]];
      // From the foot up, over the parapet, across the roof and down into the court.
      const lines = [ring(0.5, 0), ring(0.5, 1), ring(i, 1), ring(i, SUNK), ring(c, SUNK), ring(c, 0)];
      for (let k = 1; k < lines.length; k++) quad(lines[k - 1][0], lines[k - 1][1], lines[k][1], lines[k][0]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  },
  // The same under tiles, for the Greek and Roman cities (townInsulae.ts): the
  // roof of each wing pitched to the street and to the court, its eaves a little
  // out. They are at `SUNK`, which the material sets to the roof's own height.
  tiled: () => {
    const at: number[] = [];
    const index: number[] = [];
    const [ridge, c] = [0.5 - WING / 2, 0.5 - WING];
    for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) {
      const ring = (r: number, y: number) => [[ax * r, y, az * r], [bx * r, y, bz * r]];
      const lines = [ring(0.5, 0), ring(0.5, SUNK), ring(0.522, SUNK), ring(ridge, 1), ring(c, SUNK), ring(c, 0)];
      for (let k = 1; k < lines.length; k++) {
        const n = at.length / 3;
        for (const p of [lines[k - 1][0], lines[k - 1][1], lines[k][1], lines[k][0]]) at.push(...p);
        index.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  },
  // A terrace's wall (townYards.ts bankSteps): leaning a little into the hill,
  // its top uneven. No underside; a back, for from uphill one
  // looked into those standing over the ground behind them. (Earth piled along its foot was
  // tried: a brown band with a straight lower edge, which a fresh viewer took
  // for the underside of a floating plinth.)
  bank: () => {
    const at: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[]) => at.push(...a, ...b, ...c, ...a, ...c, ...d);
    const xs = [-0.5, -0.27, -0.04, 0.21, 0.5];
    const top = [1, 0.965, 0.99, 0.955, 1];
    const face = [0.47, 0.455, 0.475, 0.46, 0.47];
    for (let i = 0; i < 4; i++) {
      const [x0, x1] = [xs[i], xs[i + 1]];
      quad([x0, 0, 0.5], [x1, 0, 0.5], [x1, top[i + 1], face[i + 1]], [x0, top[i], face[i]]);
      quad([x0, top[i], face[i]], [x1, top[i + 1], face[i + 1]], [x1, 1, -0.5], [x0, 1, -0.5]);
    }
    quad([-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0.47], [-0.5, 1, -0.5]);
    quad([0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5]);
    quad([0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [0.5, 1, 0.47]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.computeVertexNormals();
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
    g.setIndex(Array.from({ length: at.length / 3 }, (_, i) => i));
    return g;
  },
  // A pitched tiled roof (classical houses): a prism along x.
  roof: () => new THREE.CylinderGeometry(0.62, 0.62, 1, 3, 1).rotateZ(Math.PI / 2).scale(1, 0.55, 1).translate(0, 0.27, 0),
  dome: () => new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
  column: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 8).translate(0, 0.5, 0),
  // An outside stair up to a flat roof: a wedge, high at -x.
  wedge: () =>
    new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1, 0), new THREE.Vector2(0, 1)]), { depth: 1, bevelEnabled: false }).translate(-0.5, 0, -0.5),
  // A flight of five real steps (thousands are drawn: few triangles), high at -x (up to a house on its terrace).
  steps: () => {
    const n = 5;
    const line = [new THREE.Vector2(0, 0), new THREE.Vector2(1, 0)];
    for (let i = 0; i < n; i++) line.push(new THREE.Vector2(1 - i / n, (i + 1) / n), new THREE.Vector2(1 - (i + 1) / n, (i + 1) / n));
    return new THREE.ExtrudeGeometry(new THREE.Shape(line), { depth: 1, bevelEnabled: false }).translate(-0.5, 0, -0.5);
  },
  // A pyramid: four sides.
  pyramid: () => new THREE.ConeGeometry(0.71, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0),
};

export function buildCity(place: Place, ctx: CityContext, year: number): CityModel {
  const style = styleOf(place.id, year);
  const random = seeded(place.id);
  const size = sizeOf(place.id, year);
  const radius = 0.24 * size + 0.06;
  const [cx, cz] = onLand(...ctx.project(place.lat, place.lon), radius * 0.6, ctx.waterAt);
  const pal = PALETTE[style];
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  const instances: Instance[] = [];
  const wall: Instance[] = [];
  const at = (x: number, z: number) => ctx.groundAt(cx + x, cz + z);
  const add = (i: Omit<Instance, "y"> & { y?: number }, list = instances) => {
    const g = at(i.x, i.z);
    list.push({ ...i, x: cx + i.x, z: cz + i.z, y: i.y ?? g, g });
  };

  // The main building in the middle, by land and age.
  let core = 0;
  if (place.id === "jerusalen") core = jerusalemTemple(year, (i) => add({ kind: KIND.ashlar, ...i }));
  else if (place.id === "babilonia" || place.id === "ur") {
    // A stepped brick tower (Babel in lfb lesson 7; Babylon's in "Seamos
    // valientes"): plain, with no shrine on top.
    const tiers = place.id === "babilonia" ? 6 : 3;
    let w = place.id === "babilonia" ? 0.16 : 0.13;
    let y = at(0, 0);
    for (let t = 0; t < tiers; t++) {
      const h = 0.03;
      add({ part: "box", x: 0, z: 0, y, w, h, d: w, yaw: 0, color: t % 2 ? "#e3d3b0" : "#d6c19a" });
      y += h;
      w *= 0.78;
    }
    // The stairway up the front.
    add({ part: "box", x: 0, z: 0.1, y: at(0, 0), w: 0.03, h: 0.05, d: 0.08, yaw: 0, color: "#cdb68f" });
    core = 0.1;
  } else if (style === "classical") {
    // A square with colonnades (a forum or agora), as in Pablo's cities.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      add({ part: "column", x: Math.cos(a) * 0.06, z: Math.sin(a) * 0.06, w: 0.008, h: 0.035, d: 0.008, yaw: 0, color: "#f4f0e6" });
    }
    add({ part: "box", x: 0, z: -0.085, w: 0.12, h: 0.045, d: 0.035, yaw: 0, color: "#ece6d8" });
    add({ part: "roof", x: 0, z: -0.085, y: at(0, -0.085) + 0.045, w: 0.12, h: 0.025, d: 0.04, yaw: 0, color: "#b5532e" });
    core = 0.08;
    if (place.id === "efeso") {
      // The theater (Hechos 19:29): a half-ring of seats in the hillside.
      for (let r = 0; r < 4; r++)
        for (let i = 0; i <= 8; i++) {
          const a = Math.PI * (i / 8);
          const rr = 0.05 + r * 0.012;
          add({ part: "box", x: 0.16 + Math.cos(a) * rr, z: 0.1 + Math.sin(a) * rr, y: at(0.16, 0.1) + r * 0.006, w: 0.018, h: 0.006, d: 0.01, yaw: -a, color: "#e9e3d4" });
        }
    }
  } else if (style === "egypt") {
    // Domed granaries (lfb lesson 15).
    for (let i = 0; i < 6; i++) add({ part: "dome", x: -0.06 + (i % 3) * 0.04, z: -0.05 + Math.floor(i / 3) * 0.04, w: 0.035, h: 0.04, d: 0.035, yaw: 0, color: "#c8ab7c" });
    core = 0.07;
  }

  // Houses: a crowd of flat-roofed boxes (or tiled roofs in the classical
  // cities), denser toward the middle.
  const houses = Math.round(70 * size * size + 14);
  for (let i = 0, tries = 0; i < houses && tries < houses * 8; tries++) {
    const r = core + Math.sqrt(random()) * (radius * 0.9 - core);
    const a = random() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const w = 0.018 + random() * 0.016;
    const d = 0.016 + random() * 0.014;
    const h = (style === "classical" ? 0.016 : 0.012) + random() * 0.01 + (r < radius * 0.4 ? 0.006 : 0);
    const yaw = Math.round(random() * 4) * (Math.PI / 2) + (random() - 0.5) * 0.3;
    const kind = style === "egypt" || style === "mesopotamia" ? KIND.brick : KIND.house;
    add({ part: "box", x, z, w, h, d, yaw, color: pick(pal.walls), kind });
    // Flat-roofed houses had an outside stair up to the roof (study
    // edition, "Una casa del siglo primero"; Jericó's in lfb lesson 30).
    if (!pal.roof && random() < 0.55) {
      const side = d / 2 + 0.0022;
      add({ part: "wedge", x: x - Math.sin(yaw) * side, z: z - Math.cos(yaw) * side, w: w * 0.62, h: h * 0.98, d: 0.0042, yaw, color: pick(pal.walls), kind: KIND.stair });
    }
    if (pal.roof) add({ part: "roof", x, z, y: at(x, z) + h, w: w * 1.05, h: 0.012, d: d * 1.1, yaw, color: pick(pal.roof) });
    i++;
  }

  // The city wall with towers (not in Egypt's open towns, nor in a city whose
  // walls were down at the time).
  const walled = style !== "egypt" && wallsStand(place.id, year);
  // Merlons along the top of a wall or tower, so it has real battlements.
  const battlements = (x: number, z: number, top: number, len: number, depth: number, yaw: number, color: string) => {
    const n = Math.max(2, Math.round(len / 0.0075));
    const step = len / n;
    for (let k = 0; k < n; k++) {
      const t = -len / 2 + step * (k + 0.5);
      for (const face of [-1, 1]) {
        const ox = Math.cos(-yaw) * t - Math.sin(-yaw) * face * (depth / 2 - 0.0015);
        const oz = Math.sin(-yaw) * t + Math.cos(-yaw) * face * (depth / 2 - 0.0015);
        add({ part: "box", x: x + ox, z: z + oz, y: at(x, z) + top, w: step * 0.5, h: 0.0045, d: 0.003, yaw, color }, wall);
      }
    }
  };
  let rahab: CityModel["rahab"];
  if (walled) {
    const segments = Math.round(20 + size * 16);
    // Rahab's house stood on Jericó's wall, its window looking out of the
    // city (Josué 2:15; lfb lesson 30). Which side isn't known: the west,
    // toward the hills where the spies hid (2:16).
    const rahabAt = place.id === "jerico" ? Math.round(segments * 0.5) : -1;
    // Gates: one to the east, and a second to the west in the large cities.
    const gates = new Set([0, size >= 1 ? Math.round(segments / 2) : -1].filter((g) => g >= 0 && g !== rahabAt));
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      // A little irregular, following the hill.
      const r0 = radius * (1 + Math.sin(a0 * 3 + size) * 0.06);
      const r1 = radius * (1 + Math.sin(a1 * 3 + size) * 0.06);
      const x0 = Math.cos(a0) * r0;
      const z0 = Math.sin(a0) * r0;
      const x1 = Math.cos(a1) * r1;
      const z1 = Math.sin(a1) * r1;
      const len = Math.hypot(x1 - x0, z1 - z0);
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      const yawW = -Math.atan2(z1 - z0, x1 - x0);
      if (i === rahabAt) {
        // A taller stretch of mud-brick wall with the house on it, a small
        // window high on the outside face.
        const first = wall.length;
        add({ part: "box", x: mx, z: mz, w: len * 1.02, h: 0.034, d: 0.016, yaw: yawW, color: "#b0805c" }, wall);
        add({ part: "box", x: mx * 0.97, z: mz * 0.97, y: at(mx, mz) + 0.034, w: len * 0.7, h: 0.02, d: 0.022, yaw: yawW, color: "#c9a27a" }, wall);
        const out = new THREE.Vector3(mx, 0, mz).normalize();
        add({ part: "box", x: mx + out.x * 0.0085, z: mz + out.z * 0.0085, y: at(mx, mz) + 0.038, w: 0.006, h: 0.007, d: 0.002, yaw: yawW, color: "#2a1d14" }, wall);
        rahab = {
          pieces: [first, first + 1, first + 2],
          window: new THREE.Vector3(cx + mx + out.x * 0.0095, at(mx, mz) + 0.038, cz + mz + out.z * 0.0095),
          outward: out,
        };
        continue;
      }
      if (gates.has(i)) {
        // A gatehouse: a deep, tall block with its passage, between two towers.
        add({ part: "box", x: mx, z: mz, w: len * 1.02, h: 0.036, d: 0.024, yaw: yawW, color: pal.tower, kind: KIND.gate }, wall);
        for (const t of [-0.5, 0.5]) {
          const tx = mx + Math.cos(-yawW) * len * t;
          const tz = mz + Math.sin(-yawW) * len * t;
          add({ part: "box", x: tx, z: tz, w: 0.024, h: 0.046, d: 0.028, yaw: yawW, color: pal.tower, kind: KIND.tower }, wall);
          battlements(tx, tz, 0.046, 0.024, 0.028, yawW, pal.tower);
        }
        continue;
      }
      const brick = style === "mesopotamia" || place.id === "jerico";
      add({ part: "box", x: mx, z: mz, w: len * 1.02, h: 0.028, d: 0.012, yaw: yawW, color: pal.wall, kind: brick ? KIND.brick : KIND.wall }, wall);
      battlements(mx, mz, 0.028, len, 0.012, yawW, pal.wall);
      if (i % 3 === 0 && !gates.has(i - 1) && !gates.has((i + segments - 1) % segments)) {
        add({ part: "box", x: x0, z: z0, w: 0.026, h: 0.042, d: 0.026, yaw: -a0, color: pal.tower, kind: KIND.tower }, wall);
        battlements(x0, z0, 0.042, 0.026, 0.026, -a0, pal.tower);
      }
    }
  }
  return { place, center: new THREE.Vector3(cx, at(0, 0), cz), radius, instances, wall, rahab };
}

/** How large a city is drawn in a year. */
export function sizeOf(id: string, year: number) {
  // Jerusalén grew: a small walled town in Melquisedec's and the Jebusites'
  // days, David's city on its ridge, then from Salomón on the temple hill too.
  if (id === "jerusalen") return year < -1070 ? 0.45 : year < -1027 ? 0.6 : 1;
  return LARGE.has(id) ? 1 : MEDIUM.has(id) ? 0.7 : 0.5;
}

/** Whether a city's walls stood in a year. */
function wallsStand(id: string, year: number) {
  // Jericó's walls fell in 1473 a.E.C. (Josué 6:20); Hiel rebuilt the city in
  // Acab's days (1 Reyes 16:34), some 940 a.E.C.
  // (They stand through 1473 itself: the story brings them down.)
  if (id === "jerico") return year <= -1473 || year >= -940;
  // Jerusalén's walls were torn down in 607 a.E.C. (2 Reyes 25:10) and
  // rebuilt under Nehemías in 455 a.E.C. (Nehemías 6:15), down again in 70 E.C.
  if (id === "jerusalen") return year < -607 || (year >= -455 && year < 70);
  return true;
}

function templeOf(year: number) {
  if (year >= -1027 && year < -607) return "solomon";
  if (year >= -515 && year < -18) return "rebuilt";
  if (year >= -18 && year < 70) return "herod";
  return null;
}

// Only these parts of a city's symbol depend on the year. Its random
// choices use the place id, so the rest stays the same on the same land.
function sameCity(id: string, before: number, after: number) {
  return styleOf(id, before) === styleOf(id, after) &&
    sizeOf(id, before) === sizeOf(id, after) &&
    wallsStand(id, before) === wallsStand(id, after) &&
    (id !== "jerusalen" || templeOf(before) === templeOf(after));
}

/**
 * Jerusalén's temple, by age: Salomón's (finished 1027 a.E.C., burned 607 a.E.C.)
 * as the TNM's appendix B8 shows it; the one rebuilt in 515 a.E.C.; and, in
 * Jesús's day, Herodes' great platform with its colonnades (study edition,
 * "Pórtico de Salomón"). Returns how much of the middle it takes.
 */
function jerusalemTemple(year: number, add: (i: Omit<Instance, "y"> & { y?: number }) => void) {
  // The temple faces east (+x on the map).
  const temple = templeOf(year);
  if (temple === "solomon") {
    const L = 0.09;
    const W = L / 3;
    // Courtyard and its wall.
    add({ part: "box", x: 0.01, z: 0, w: 0.17, h: 0.004, d: 0.11, yaw: 0, color: "#e9e2d2" });
    for (const [x, z, w, d] of [[0.01, 0.055, 0.17, 0.006], [0.01, -0.055, 0.17, 0.006], [-0.075, 0, 0.006, 0.11], [0.095, 0, 0.006, 0.11]] as const)
      add({ part: "box", x, z, w, h: 0.012, d, yaw: 0, color: "#d8cfbb" });
    // The house: the tall middle, the side chambers, the porch to the east.
    add({ part: "box", x: -0.015, z: 0, w: L * 0.85, h: 0.06, d: W * 0.7, yaw: 0, color: "#ede6d8" });
    add({ part: "box", x: -0.017, z: 0, w: L * 0.92, h: 0.042, d: W * 1.25, yaw: 0, color: "#e4dccb" });
    add({ part: "box", x: 0.032, z: 0, w: L / 6, h: 0.045, d: W, yaw: 0, color: "#efe9dc" });
    // Jaquín and Boaz, copper pillars by the steps.
    for (const z of [-0.011, 0.011]) add({ part: "column", x: 0.044, z, w: 0.006, h: 0.04, d: 0.006, yaw: 0, color: "#c46a36" });
    // The copper altar, east of the porch.
    add({ part: "box", x: 0.07, z: 0, w: 0.018, h: 0.012, d: 0.018, yaw: 0, color: "#b8643a" });
    return 0.12;
  }
  if (temple === "rebuilt") {
    add({ part: "box", x: 0, z: 0, w: 0.16, h: 0.004, d: 0.1, yaw: 0, color: "#e6dfcf" });
    add({ part: "box", x: -0.01, z: 0, w: 0.08, h: 0.05, d: 0.03, yaw: 0, color: "#ebe4d4" });
    add({ part: "box", x: 0.03, z: 0, w: 0.014, h: 0.055, d: 0.04, yaw: 0, color: "#efe9dc" });
    return 0.11;
  }
  if (temple === "herod") {
    // Herodes' platform: high plain walls, colonnades on top, the Royal
    // Stoa along the south, the inner courts and the white temple with its
    // gold front.
    const W = 0.2;
    const D = 0.3;
    add({ part: "box", x: 0, z: 0, w: W, h: 0.03, d: D, yaw: 0, color: "#ddd6c6" });
    add({ part: "box", x: 0, z: D / 2 - 0.012, y: undefined, w: W, h: 0.05, d: 0.022, yaw: 0, color: "#e8e1d2" });
    for (const [x, z, w, d] of [[0, -D / 2 + 0.006, W, 0.012], [-W / 2 + 0.006, 0, 0.012, D], [W / 2 - 0.006, 0, 0.012, D]] as const)
      add({ part: "box", x, z, w, h: 0.042, d, yaw: 0, color: "#e3dccc" });
    add({ part: "box", x: 0, z: -0.02, w: 0.1, h: 0.04, d: 0.08, yaw: 0, color: "#ece6d9" });
    add({ part: "box", x: -0.01, z: -0.02, w: 0.05, h: 0.08, d: 0.03, yaw: 0, color: "#f4f1ea" });
    add({ part: "box", x: 0.016, z: -0.02, w: 0.004, h: 0.08, d: 0.032, yaw: 0, color: "#d9b44a" });
    return 0.19;
  }
  return 0;
}

/** All the cities, drawn many at once; updated when the year changes. */

/**
 * Boxes, roofs, domes and the like drawn many at once with the facade
 * shader: the symbolic towns, and the buildings of the real-size towns that
 * have no model.
 */
// The facade's node material (webgpu/blocks.ts), set once by scene.ts before
// any layer is made (without it, a plain material: nothing draws blocks then).
let gpuBlocks: ((stone?: boolean) => THREE.Material) | null = null;
export const setGpuBlocks = (make: ((stone?: boolean) => THREE.Material) | null) => {
  gpuBlocks = make;
};

/**
 * `shadows`: the blocks cast and receive (WebGPU's shadow maps). `stone`:
 * the real-size towns' layer, whose footings are textured and lit as the
 * houses on them (webgpu/blocks.ts).
 */
export function createBlockLayer(group: THREE.Object3D, opts: { shadows?: boolean; stone?: boolean } = {}) {
  const meshes = new Map<string, THREE.InstancedMesh>();
  const material = gpuBlocks ? (gpuBlocks(opts.stone) as THREE.MeshLambertMaterial) : new THREE.MeshLambertMaterial({ color: "#ffffff" });
  // The node material reads each copy's size from its own attribute.
  const sized = !!gpuBlocks;
  // The symbolic towns' material adds the ground's height itself (webgpu/blocks.ts).
  const relief = material.userData.relief as { value: number } | undefined;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  // Each colour as written, parsed once (a town has a few dozen; its blocks thousands).
  const colors = new Map<string, [number, number, number]>();
  const rgbOf = (text: string) => {
    let c = colors.get(text);
    if (!c) {
      color.set(text);
      colors.set(text, (c = [color.r, color.g, color.b]));
    }
    return c;
  };
  const meshFor = (part: string, n: number) => {
    let mesh = meshes.get(part);
    if (!mesh || mesh.instanceMatrix.count < n) {
      const before = !!mesh;
      if (mesh) {
        group.remove(mesh);
        mesh.geometry.dispose();
        mesh.dispose();
      }
      // (The real towns come a few at a time, so theirs has room to grow: a
      // larger mesh has its shader built again in the frame that shows it.)
      mesh = new THREE.InstancedMesh(SHAPES[part](), material, Math.ceil(n * (opts.stone ? 2 : 1.3)) + 16);
      mesh.userData.warmed = before; // sceneWarm.ts
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3);
      mesh.castShadow = !!opts.shadows;
      // (The real towns' without the shadow maps too: webgpu/streetShade.ts.)
      mesh.receiveShadow = !!opts.shadows || !!opts.stone;
      mesh.geometry.setAttribute("aKind", new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count), 1));
      if (sized) mesh.geometry.setAttribute("aSize", new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3));
      if (relief) mesh.geometry.setAttribute("aGround", new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count), 1));
      group.add(mesh);
      meshes.set(part, mesh);
    }
    return mesh;
  };
  // Each shape's own bounding sphere (the copies' spheres are worked out from it).
  const shapeSpheres = new Map<string, THREE.Sphere>();
  const shapeSphere = (part: string) => {
    let sphere = shapeSpheres.get(part);
    if (!sphere) {
      const g = SHAPES[part]();
      g.computeBoundingSphere();
      shapeSpheres.set(part, (sphere = g.boundingSphere!.clone()));
      g.dispose();
    }
    return sphere;
  };
  /**
   * The copies of these blocks worked out a batch at a time, nothing shown
   * changing (plans/performance-assessment.md, package 3: the towns' swap
   * drew 16,000 blocks in one go), measured from `origin` (32-bit numbers far
   * from the map's middle move in steps of 15 cm); the function returned puts them on
   * screen at once, as draw would have.
   */
  function* prepareSteps(all: Instance[], origin = { x: 0, z: 0 }): Generator<unknown, () => void, undefined> {
    // The real towns' shapes there from the start, empty: a new mesh waits
    // hidden for its pipelines (sceneWarm.ts), so Babilonia stood for half a
    // second without its yards and steps when the year before had none in view.
    if (opts.stone && !meshes.size) for (const part of TOWN_SHAPES) meshFor(part, 0).count = 0;
    const counts = new Map<string, number>();
    for (const i of all) counts.set(i.part, (counts.get(i.part) ?? 0) + 1);
    type Part = { n: number; matrix: Float32Array; color: Float32Array; kind: Float32Array; size: Float32Array | null; ground: Float32Array | null; sphere: THREE.Sphere };
    const parts = new Map<string, Part>();
    for (const [part, n] of counts) parts.set(part, { n: 0, matrix: new Float32Array(n * 16), color: new Float32Array(n * 3), kind: new Float32Array(n), size: sized ? new Float32Array(n * 3) : null, ground: relief ? new Float32Array(n) : null, sphere: new THREE.Sphere().makeEmpty() });
    const m = new THREE.Matrix4();
    const sphere = new THREE.Sphere();
    for (let j = 0; j < all.length; j++) {
      if (j % 2048 === 2047) yield "blocks";
      const i = all[j];
      const p = parts.get(i.part)!;
      const k = p.n++;
      const g = p.ground ? (i.g ?? 0) : 0;
      dummy.position.set(i.x - origin.x, i.y - g, i.z - origin.z);
      dummy.rotation.set(0, i.yaw, 0);
      dummy.scale.set(i.w, i.h, i.d);
      dummy.updateMatrix();
      dummy.matrix.toArray(p.matrix, k * 16);
      p.color.set(rgbOf(i.color), k * 3);
      p.kind[k] = i.kind ?? 0;
      if (p.size) {
        p.size[k * 3] = i.w;
        p.size[k * 3 + 1] = i.h;
        p.size[k * 3 + 2] = i.d;
      }
      // InstancedMesh.computeBoundingSphere, from the copy's matrix as stored.
      m.fromArray(p.matrix, k * 16);
      sphere.copy(shapeSphere(i.part)).applyMatrix4(m);
      p.sphere.union(sphere);
      if (p.ground && g) {
        p.ground[k] = g;
        // And at full relief: the sphere holds whatever the relief is now.
        sphere.center.y += g;
        p.sphere.union(sphere);
      }
    }
    yield "blocks";
    return () => {
      for (const [part, p] of parts) {
        const mesh = meshFor(part, p.n);
        (mesh.instanceMatrix.array as Float32Array).set(p.matrix);
        (mesh.instanceColor!.array as Float32Array).set(p.color);
        ((mesh.geometry.getAttribute("aKind") as THREE.InstancedBufferAttribute).array as Float32Array).set(p.kind);
        if (p.size) ((mesh.geometry.getAttribute("aSize") as THREE.InstancedBufferAttribute).array as Float32Array).set(p.size);
        if (p.ground) ((mesh.geometry.getAttribute("aGround") as THREE.InstancedBufferAttribute).array as Float32Array).set(p.ground);
      }
      for (const [part, mesh] of meshes) {
        const p = parts.get(part);
        mesh.count = p?.n ?? 0;
        mesh.position.set(origin.x, 0, origin.z);
        mesh.visible = !off.has(part);
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.geometry.getAttribute("aKind").needsUpdate = true;
        if (sized) mesh.geometry.getAttribute("aSize").needsUpdate = true;
        if (relief) mesh.geometry.getAttribute("aGround").needsUpdate = true;
        if (p) (mesh.boundingSphere ??= new THREE.Sphere()).copy(p.sphere);
        else mesh.computeBoundingSphere();
      }
    };
  }
  /** Draws these blocks (and nothing else). */
  const draw = (all: Instance[]) => {
    const g = prepareSteps(all);
    for (;;) {
      const r = g.next();
      if (r.done) return r.value();
    }
  };

  // Shapes left out for now (`show`), kept for a mesh made again larger.
  const off = new Set<string>();
  return {
    draw,
    prepareSteps,
    /** The relief now (see Instance.g): one number, no block is written again. */
    setRelief(k: number) {
      if (relief) relief.value = k;
    },
    /** Draws the copies of one shape or leaves them out (what doesn't show from afar). */
    show(part: string, on: boolean) {
      if (on) off.delete(part);
      else off.add(part);
      const mesh = meshes.get(part);
      if (mesh) mesh.visible = on;
    },
    dispose() {
      for (const mesh of meshes.values()) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      material.dispose();
    },
  };
}

export function createCities(ctx: CityContext, places: Place[]) {
  const group = new THREE.Group();
  ctx.scene.add(group);
  const blocks = createBlockLayer(group);
  const cities = new Map<string, CityModel>();
  // Towns drawn at their real size instead (towns.ts), while the camera is close.
  let hidden = new Set<string>();
  // Parts of a wall hidden by a story (Jericó's walls falling).
  let hiddenWall: { id: string; keep: (i: number) => boolean; drop: number } | null = null;

  const visibleBlocks = (list: Map<string, CityModel>) => {
    const all: Instance[] = [];
    for (const c of list.values()) {
      if (hidden.has(c.place.id)) continue;
      all.push(...c.instances);
      c.wall.forEach((w, i) => {
        if (hiddenWall?.id === c.place.id && !hiddenWall.keep(i)) {
          // Falling: sinking into rubble.
          if (hiddenWall.drop < 1) all.push({ ...w, h: w.h * (1 - hiddenWall.drop), w: w.w * (1 + hiddenWall.drop * 0.3), color: "#9c8a68" });
        } else all.push(w);
      });
    }
    return all;
  };
  let revision = 0;
  const draw = () => {
    revision++;
    blocks.draw(visibleBlocks(cities));
  };

  // Stands a town's blocks on the ground as it is now; true if any moved.
  type Area = { min: { x: number; z: number }; max: { x: number; z: number } };
  const stand = (c: CityModel, areas?: Area[]) => {
    let changed = false;
    for (const list of [c.instances, c.wall])
      for (const i of list) {
        if (areas && !areas.some((a) => i.x >= a.min.x && i.x <= a.max.x && i.z >= a.min.z && i.z <= a.max.z)) continue;
        const g = ctx.groundAt(i.x, i.z);
        if (g === i.g) continue;
        i.y += g - (i.g ?? 0);
        i.g = g;
        changed = true;
      }
    return changed;
  };
  // Towns not drawn here whose ground changed meanwhile: stood on it when shown again.
  const late = new Set<CityModel>();
  let lastYear = NaN;
  let preparing: Map<string, CityModel> | null = null;
  // Only a city touched by new terrain needs rebuilding on the next
  // year change. A tile under Jerusalén cannot affect a roof in Roma.
  const touched = new WeakSet<CityModel>();
  return {
    group,
    get: (id: string) => cities.get(id),
    /** Builds the towns that stood in this year, as they were then. */
    setYear(year: number) {
      runAll(this.setYearSteps(year));
    },
    /**
     * The same in steps (frameWork.ts), a town a step: the year's towns are
     * built aside and take the old ones' place together at the last step.
     */
    *setYearSteps(year: number): Generator<unknown, void, undefined> {
      // A second year request abandons any unfinished one.
      preparing = null;
      if (year === lastYear) return;
      const next = new Map<string, CityModel>();
      preparing = next;
      let changed = false;
      for (const p of places)
        if (p.kind === "city" && existsAt(p, year)) {
          const old = cities.get(p.id);
          if (old && !touched.has(old) && sameCity(p.id, lastYear, year)) next.set(p.id, old);
          else {
            next.set(p.id, buildCity(p, ctx, year));
            changed = true;
            yield "cities";
          }
        }
      if (!changed && next.size === cities.size) {
        preparing = null;
        lastYear = year;
        return;
      }
      // Keep the old symbols on screen while writing thousands of matrices.
      // A flight or a falling wall can change the visible set between steps.
      // Retry in slices too. Drawing everything in the last step when
      // a tile arrived during preparation took 142 ms on a slow CPU.
      for (;;) {
        const before = revision;
        const show = yield* blocks.prepareSteps(visibleBlocks(next));
        if (preparing !== next) return;
        if (before !== revision) continue;
        preparing = null;
        lastYear = year;
        cities.clear();
        late.clear();
        for (const [id, c] of next) cities.set(id, c);
        show();
        return;
      }
    },
    /** After tiles or pads changed, only inside their world-space boxes. */
    refreshGround(areas?: Area[]) {
      const refresh = (c: CityModel, shown: boolean) => {
        // Include the towers, gates and stairs beyond the circle.
        const reach = c.radius * 1.5;
        const { x, z } = c.center;
        if (areas && !areas.some((a) => x + reach >= a.min.x && x - reach <= a.max.x && z + reach >= a.min.z && z - reach <= a.max.z)) return false;
        touched.add(c);
        if (shown && hidden.has(c.place.id) && preparing?.get(c.place.id) !== c) {
          late.add(c);
          return false;
        }
        return stand(c, areas);
      };
      let changed = false;
      for (const c of cities.values()) if (refresh(c, true)) changed = true;
      // A tile can arrive between two steps. Update any new symbols
      // already built off screen. Shared symbols were handled above.
      if (preparing) {
        for (const [id, c] of preparing) if (cities.get(id) !== c && refresh(c, false)) revision++;
      }
      if (changed) draw();
    },
    /** The relief's height factor (see scene.ts): buildings keep their own height and stand on the lowered ground. */
    setRelief: blocks.setRelief,
    /** For stories: which of a city's wall segments still stand, and how far the rest has fallen (0-1). */
    setWall(id: string, keep: ((i: number) => boolean) | null, drop = 1) {
      hiddenWall = keep ? { id, keep, drop } : null;
      draw();
    },
    /** Towns not to draw here (shown at their real size). */
    setHidden(ids: Set<string>) {
      if (ids.size === hidden.size && [...ids].every((id) => hidden.has(id))) return;
      hidden = ids;
      for (const c of late)
        if (!hidden.has(c.place.id)) {
          late.delete(c);
          stand(c);
        }
      draw();
    },
    dispose() {
      blocks.dispose();
      ctx.scene.remove(group);
    },
  };
}
