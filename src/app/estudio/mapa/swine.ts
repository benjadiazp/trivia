// The herd of pigs in the region of the gerasenos (Marcos 5:11-14; Mateo
// 8:30-33; Lucas 8:32-34), beside the tableau `gerasenos` (tableaux.json), which
// has Jesús, the man and the disciples, and in its frame of metres.
//
// Told: a great herd, about 2,000 (Marcos 5:13), feeding on the mountain, some
// way off from them (Mateo 8:30); they rush down the steep place into the sea;
// those who tended them flee. The study edition has a picture of the crags of
// this shore (Marcos 5:1, multimedia), so they come down a break in a bluff by
// the water. The shore is the map's own; the bluff, its tombs (Marcos 5:2, 3:
// caves or chambers cut in the rock, study note on Mateo 8:28), the looks of
// the pigs and how they ran are ours. They go under far from the camera,
// behind the foam: nothing of it is shown close.
//
// Everything is a function of the step's second, but for the splashes' drops.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Act } from "./acts";
import { castOf, clamp01, frameAt, loops, manyOf, mix, painted, rnd, smooth, toward, walks } from "./actKit";
import { RUN } from "./codeClips";
import { Pictures, softDot } from "./signs";
import type { StoryContext } from "./story";
import { outcrop, TABLEAUX } from "./tableau";
import { METER } from "./units";
import { drawnSea, LAKE_RAISE } from "./water";

const HERD = 2000;
/** When they rush: the cut to the shot of them (journeys.json), the first already on their way down. */
const RUSH = 8.8;
const FAST = 6.2;
/** How far the first have come by then (metres), and how fast they go on once in the water. */
const AHEAD = 32;
const SWIMS = 2.9;
/** The bluff, in metres of the frame: from x0 to x1 along the shore, its break at `gap`, its top. */
const BLUFF = { x0: -78, x1: -16, z0: -29, z1: 80, gap: -45, half: 12, high: 13 };
/** How far out it stands past the shore (metres): the lake is a hand deep for 20 m there, and looks like wet sand. */
const OUT = 24;
const CELL = 1.25;

/** Smooth noise in about -1…1. */
const bumps = (x: number, z: number) => 0.5 * Math.sin(x * 0.31 + 1.7 * Math.sin(z * 0.23)) + 0.3 * Math.sin(z * 0.53 + 1.3 * Math.sin(x * 0.47 + 2)) + 0.2 * Math.sin(x * 1.13 + z * 0.9 + Math.sin(z * 1.7));
/** How high the bluff stands over the lake at a point (metres). */
function bluffAt(x: number, along: number) {
  const z = along + OUT;
  const n = bumps(x, z);
  // Steep at the water, but in the break, where the ground runs down to it.
  const open = 1 - smooth(BLUFF.half - 3, BLUFF.half + 4, Math.abs(x - BLUFF.gap + 2.5 * Math.sin(z * 0.11)));
  const steep = smooth(1.5 + 1.8 * n, 15 + 3 * n, z) ** 0.8;
  const run = smooth(-3, 44, z);
  const ends = smooth(BLUFF.x0, BLUFF.x0 + 16, x) * (1 - smooth(BLUFF.x1 - 8 + 2 * n, BLUFF.x1 + 1.5 * n, x));
  const beds = 0.35 * Math.sin((mix(steep, run, open) * 13 + 0.6 * n) * 2.6) * (1 - open);
  return (mix(steep, run, open) * (BLUFF.high + 1.3 * n * (1 - 0.7 * open)) + beds) * ends * (1 - smooth(BLUFF.z1 - 34, BLUFF.z1, along));
}

/** Nothing grows on the bluff nor where they go in (acts.ts). */
export const SWINE_GROUND: [lat: number, lon: number, metres: number][] = [-66, -52, -38, -24].flatMap((x) =>
  [-18, 4, 26, 48, 70].map((z): [number, number, number] => {
    const { at, facing } = TABLEAUX.gerasenos;
    const b = THREE.MathUtils.degToRad(facing);
    return [at[0] + (Math.cos(b) * z - Math.sin(b) * x) / 110_900, at[1] + (Math.sin(b) * z + Math.cos(b) * x) / 93_250, 15];
  }),
);

/** A pig of the country's old kind: lean, dark and bristly, long in the snout, 1.2 m long. Its nose toward +z; without its legs. */
function pigBody() {
  const rings: [z: number, r: number, y: number][] = [[-0.52, 0.05, 0.5], [-0.47, 0.15, 0.48], [-0.3, 0.215, 0.47], [-0.05, 0.225, 0.455], [0.18, 0.225, 0.48], [0.32, 0.18, 0.5], [0.44, 0.14, 0.47], [0.55, 0.095, 0.42], [0.67, 0.062, 0.375], [0.675, 0.001, 0.375]];
  const SIDES = 8;
  const at: number[] = [];
  const index: number[] = [];
  rings.forEach(([z, r, y], i) => {
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * Math.PI * 2;
      // A ridge of bristles along the back.
      const ridge = k === SIDES / 4 && z < 0.4 ? 0.035 : 0;
      at.push(Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 1.08 + ridge, z);
      if (i < rings.length - 1) {
        const [p, q] = [i * SIDES + k, i * SIDES + ((k + 1) % SIDES)];
        index.push(p, q, p + SIDES, q, q + SIDES, p + SIDES);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const ear = (s: number) => new THREE.ConeGeometry(0.055, 0.15, 3).rotateX(0.7).rotateZ(-s * 0.5).translate(s * 0.09, 0.63, 0.4);
  return mergeGeometries([painted(g, "#ffffff"), painted(ear(-1), "#c9beb6"), painted(ear(1), "#c9beb6"), painted(new THREE.ConeGeometry(0.014, 0.24, 3).rotateX(2.6).translate(0, 0.44, -0.55), "#bdb2a8")]);
}
/** A pair of its legs, hanging from the hip. */
const pigLegs = () => mergeGeometries([-1, 1].map((s) => painted(new THREE.CylinderGeometry(0.055, 0.03, 0.4, 5, 1, true).translate(s * 0.105, -0.2, 0), "#b3a79d", s)));
const HIP = 0.38;

/** Where each feeds on the bluff's top, and what is its own. */
const PIGS = Array.from({ length: HERD }, (_, i) => {
  const [cols, k] = [40, i];
  const x = -66 + ((k % cols) + 0.5 + 0.9 * (rnd(i) - 0.5)) * 1.02;
  const z = 41 - OUT + (Math.floor(k / cols) + 0.5 + 0.9 * (rnd(i + 5000) - 0.5)) * 0.98;
  return { x, z, turn: rnd(i + 9000) * Math.PI * 2, size: 0.82 + 0.34 * rnd(i + 13000), quick: 0.93 + 0.14 * rnd(i + 17000), beat: rnd(i + 21000), side: rnd(i + 25000) - 0.5 };
});
const TONES = ["#4b3d33", "#5e4b3c", "#39302b", "#6f594a", "#847062", "#54433a"].map((h) => new THREE.Color(h));
/** Those who tended them: where they stand, and where they run to. */
const KEEPERS: { model: string; from: [number, number]; to: [number, number] }[] = [
  { model: "israelite-shepherd", from: [-59.5, -8], to: [-73, 12] },
  { model: "israelite-farmer", from: [-61.5, -5], to: [-74, 17] },
  { model: "greek-man", from: [-58.5, -3], to: [-71, 21] },
];

export function createSwine(ctx: StoryContext): Act {
  const group = new THREE.Group();
  const f = frameAt(ctx.project(...TABLEAUX.gerasenos.at), TABLEAUX.gerasenos.facing);
  const ground = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  const rock = ctx.rock?.() ?? new THREE.MeshLambertMaterial({ vertexColors: true });
  const hide = new THREE.MeshLambertMaterial({ vertexColors: true });
  const v = new THREE.Vector3();
  const seen = new THREE.Vector3();
  const [ox, oz] = f.xz(0, 0);
  /** The lake's surface (world). */
  const level = () => (Number.isFinite(drawnSea.galilea) ? drawnSea.galilea : ctx.groundAt(ox, oz) + LAKE_RAISE);

  // --- The bluff --------------------------------------------------------------------
  // In metres, its x to the left: the frame's runs to the right.
  const land = new THREE.Group();
  land.rotation.y = f.yaw(0);
  land.scale.setScalar(METER);
  group.add(land);
  const [W, D] = [Math.round((BLUFF.x1 + 3 - BLUFF.x0) / CELL), Math.round((BLUFF.z1 - BLUFF.z0) / CELL)];
  const hill = new THREE.PlaneGeometry(1, 1, W, D);
  hill.deleteAttribute("uv");
  hill.setAttribute("color", new THREE.BufferAttribute(new Float32Array((W + 1) * (D + 1) * 3), 3));
  const bluff = new THREE.Mesh(hill, rock);
  bluff.castShadow = bluff.receiveShadow = true;
  bluff.frustumCulled = false;
  land.add(bluff);
  // The tombs: two doorways cut in the rock at the bluff's near end, and blocks fallen from it.
  const TOMBS = [[-15.5, 24, 112], [-16.5, 32.5, 124]];
  const doors = TOMBS.map(([, , turn]) => {
    const g = mergeGeometries([
      outcrop([[-1.75, 1.3, 0, 2.2, 4.2, 3.4], [1.75, 1.2, -0.1, 2.3, 3.9, 3.4], [0, 3, -0.1, 4.6, 1.9, 3.6], [0, 1.5, -2.2, 4.4, 4.4, 2.6]], () => 9, ["#b6a382", "#5f503d"]),
      painted(new THREE.BoxGeometry(1.9, 2.5, 0.1).translate(0, 0.9, 0.2), "#120d09"),
    ]);
    const mesh = new THREE.Mesh(g, rock);
    mesh.rotation.y = -THREE.MathUtils.degToRad(turn);
    mesh.castShadow = mesh.receiveShadow = true;
    land.add(mesh);
    return mesh;
  });
  const FALLEN = Array.from({ length: 46 }, (_, i) => {
    const near = i < 30;
    // Along the foot of the bluff at the water, clear of the break; the rest about its near end.
    const x = near ? mix(BLUFF.x0 + 8, BLUFF.x1 - 2, rnd(i + 31)) : mix(-22, -9, rnd(i + 32));
    return { x: near && Math.abs(x - BLUFF.gap) < BLUFF.half + 2 ? x + Math.sign(x - BLUFF.gap || 1) * 14 : x, z: near ? -OUT - 4 + 7 * rnd(i + 33) : 6 + 40 * rnd(i + 34), size: 0.5 + 1.9 * rnd(i + 35) ** 2.4 };
  });
  const stones = FALLEN.map(({ size }, i) => outcrop([[0, 0, 0, size * (1.3 + rnd(i)), size * (0.9 + 0.4 * rnd(i + 1)), size * 1.25]], () => (size > 1 ? 7 : 4), ["#ab997a", "#665744"]).rotateY(rnd(i + 3) * 6));
  const starts: number[] = [];
  stones.reduce((n, g) => (starts.push(n), n + g.getAttribute("position").count), 0);
  const blocks = new THREE.Mesh(mergeGeometries(stones), rock);
  const flat = Float32Array.from(blocks.geometry.getAttribute("position").array);
  for (const g of stones) g.dispose();
  blocks.castShadow = blocks.receiveShadow = true;
  blocks.frustumCulled = false;
  land.add(blocks);

  // --- The ground as drawn with the bluff on it: read once, and again as finer ground comes in ---
  const GRID = { x0: -80, z0: -62, cell: 2, w: 42, d: 84 };
  const heights = new Float32Array(GRID.w * GRID.d);
  let sum = NaN;
  let looked = -Infinity;
  const bare = (x: number, z: number) => (ground(...f.xz(x, z)) - land.position.y) / METER;
  /** Height over the lake there (metres). */
  const high = (x: number, z: number) => {
    const u = Math.min(GRID.w - 1.001, Math.max(0, (x - GRID.x0) / GRID.cell));
    const w = Math.min(GRID.d - 1.001, Math.max(0, (z - GRID.z0) / GRID.cell));
    const [i, j] = [Math.floor(u), Math.floor(w)];
    const at = (a: number, b: number) => heights[b * GRID.w + a];
    const low = mix(mix(at(i, j), at(i + 1, j), u - i), mix(at(i, j + 1), at(i + 1, j + 1), u - i), w - j);
    const rise = bluffAt(x, z);
    return rise > 0.05 ? Math.max(low, rise) : low;
  };
  let changed = true;
  const lay = () => {
    const now = performance.now();
    if (now - looked < 600) return;
    looked = now;
    land.position.set(ox, level(), oz);
    let s = land.position.y / METER;
    for (let x = -80; x <= 10; x += 15) for (let z = -20; z <= 100; z += 20) s += bare(x, z) * (1 + x * 0.003 + z * 0.001);
    if (Math.abs(s - sum) < 0.05) return;
    sum = s;
    changed = true;
    for (let j = 0; j < GRID.d; j++) for (let i = 0; i < GRID.w; i++) heights[j * GRID.w + i] = bare(GRID.x0 + i * GRID.cell, GRID.z0 + j * GRID.cell);
    const [p, c] = [hill.getAttribute("position"), hill.getAttribute("color")];
    const [stone, dark, earth, wet] = ["#a8977a", "#5c4e3d", "#8a7a55", "#4a4234"].map((h) => new THREE.Color(h));
    const tone = new THREE.Color();
    for (let j = 0, n = 0; j <= D; j++)
      for (let i = 0; i <= W; i++, n++) {
        const [x, z] = [BLUFF.x0 + i * CELL, BLUFF.z0 + j * CELL];
        // (Where it is lower than the land it goes well under it.)
        const h = bluffAt(x, z);
        const under = high(x, z) - h;
        p.setXYZ(n, -x, h - (under > 0.02 || h < 0.3 ? 1.2 : 0), z);
        const slope = Math.hypot(bluffAt(x + 0.7, z) - bluffAt(x - 0.7, z), bluffAt(x, z + 0.7) - bluffAt(x, z - 0.7)) / 1.4;
        const g = bumps(x * 2.3 + 5, z * 2.1);
        tone.copy(earth).lerp(stone, smooth(0.42, 0.85, slope + 0.16 * g)).lerp(dark, 0.3 * clamp01(0.5 - g)).lerp(wet, 0.75 * (1 - smooth(0.2, 1.1, h)));
        c.setXYZ(n, tone.r, tone.g, tone.b);
      }
    p.needsUpdate = c.needsUpdate = true;
    hill.computeVertexNormals();
    doors.forEach((d, i) => {
      const [x, z] = TOMBS[i];
      d.position.set(-x, high(x + 1.5, z) - 0.25, z);
    });
    const q = blocks.geometry.getAttribute("position");
    FALLEN.forEach((b, i) => {
      const y = high(b.x, b.z) + b.size * 0.15;
      for (let n = starts[i]; n < (starts[i + 1] ?? q.count); n++) q.setXYZ(n, flat[n * 3] - b.x, flat[n * 3 + 1] + y, flat[n * 3 + 2] + b.z);
    });
    q.needsUpdate = true;
    edges.clear();
  };
  const edges = new Map<number, number>();
  /** The water's edge, column by column. */
  const edge = (x: number) => {
    const key = Math.round(x / 2) * 2;
    let z = edges.get(key);
    if (z === undefined) {
      z = 14;
      while (z > -56 && high(key, z) > -0.12) z -= 0.5;
      edges.set(key, z);
    }
    return z;
  };

  // --- The herd ---------------------------------------------------------------------
  const bodies = manyOf(pigBody(), hide, HERD);
  const [fore, hind] = [manyOf(pigLegs(), hide, HERD), manyOf(pigLegs(), hide, HERD)];
  group.add(bodies.mesh, fore.mesh, hind.mesh);
  const foam = new Pictures(900, softDot(), false, 6, ctx.camera);
  group.add(foam.mesh);
  /** One of them at x, z of the frame, its back `up` metres over the lake, heading (radians from ahead to the right), nose up by `pitch`, its legs swung. */
  const put = (i: number, x: number, z: number, up: number, heading: number, pitch: number, swing: number) => {
    const { size } = PIGS[i];
    const yaw = f.yaw(THREE.MathUtils.radToDeg(heading));
    const [wx, wz] = f.xz(x, z);
    const y = land.position.y + up * METER;
    const tone = TONES[i % TONES.length];
    bodies.put(v.set(wx, y, wz), -pitch, yaw, 0, size, size, size, tone);
    const [s, c, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
    for (const [legs, along, turn] of [[fore, 0.25, swing], [hind, -0.3, -swing]] as const) {
      const out = (along * cp - HIP * sp) * size * METER;
      legs.put(v.set(wx + s * out, y + (HIP * cp + along * sp) * size * METER, wz + c * out), turn - pitch, yaw, 0, size, size, size, tone);
    }
  };
  let feeding = false;
  const graze = () => {
    if (feeding && !changed) return;
    feeding = true;
    PIGS.forEach((p, i) => put(i, p.x, p.z, high(p.x, p.z), p.turn, -0.16, 0.12 * (p.beat - 0.5)));
    for (const m of [bodies, fore, hind]) m.done();
  };
  const inTheWay = (x: number, z: number) => BLUFF.gap + (x - BLUFF.gap) * mix(0.62, 1, smooth(14, 46, z + OUT));
  const rush = (t: number, live: boolean, dt: number) => {
    feeding = false;
    const went = AHEAD + FAST * (t - RUSH);
    v.set(ox, land.position.y, oz);
    foam.begin(v);
    const [rx, rz] = f.xz(1, 0).map((q, i) => (q - (i ? oz : ox)) / METER);
    const [ax, az] = f.xz(0, 1).map((q, i) => (q - (i ? oz : ox)) / METER);
    PIGS.forEach((p, i) => {
      const run = went * p.quick;
      let z = p.z - run;
      const x = inTheWay(p.x + p.side, z) + 0.4 * Math.sin(run * 0.25 + p.beat * 9);
      const shore = edge(x);
      const heading = Math.PI + Math.atan2(inTheWay(p.x, z + 2) - inTheWay(p.x, z), 2);
      const turn = run / 1.35 + p.beat;
      const gallop = Math.sin(turn * Math.PI * 2);
      if (z > shore) {
        const slope = (high(x, z + 0.5) - high(x, z - 0.5)) / 1;
        put(i, x, z, high(x, z) + 0.09 * Math.max(0, gallop), heading, -Math.atan(slope) + 0.13 * Math.cos(turn * Math.PI * 2), 0.75 * gallop);
        return;
      }
      // In the water: slower, only the back and the head out of it, then under.
      const wet = (shore - z) / (FAST * p.quick);
      z = shore - SWIMS * (0.8 + 0.5 * p.beat) * wet - 0.9 * Math.min(1, wet * 2);
      const gone = smooth(1.7 + p.beat, 2.9 + p.beat, wet);
      if (gone < 1) put(i, x, z, -0.36 * p.size * smooth(0, 0.35, wet) - 0.45 * gone + 0.05 * Math.sin(t * 7 + i), heading, 0.1 + 0.08 * Math.sin(t * 6 + i), 0.6 * Math.sin(t * 9 + i));
      // What it throws up going in, and the white water after.
      if (wet < 0.7) {
        const k = wet / 0.7;
        for (let n = 0; n < (i % 2 ? 1 : 2); n++) {
          const [px, pz] = [x + 1.1 * (rnd(i + n * 77) - 0.5) * (1 + k), shore - 0.5 - 2.4 * k + 3.2 * (rnd(i + n * 91) - 0.6)];
          const wide = 0.35 + 0.9 * k * (0.6 + 0.8 * rnd(i + n));
          foam.put(px * rx + pz * ax, 0.2 + 2.4 * k * (1 - k) * (0.5 + rnd(i + n + 7)), px * rz + pz * az, wide, wide * 0.9, [0.86, 0.9, 0.92], 0.5 * (1 - k));
        }
        if (live && Math.random() < dt * 9) {
          const [wx, wz] = f.xz(x, shore - 0.6);
          ctx.emit("splash", v.set(wx, land.position.y, wz), 2, 0.7, 0.8);
        }
      } else if (wet < 4.2 && i % 2) {
        const k = (wet - 0.7) / 3.5;
        foam.put(x * rx + z * ax, 0.06, x * rz + z * az, 1.5 + k, 0.32, [0.8, 0.86, 0.88], 0.34 * (1 - k) * smooth(0, 0.15, k));
      }
    });
    foam.end();
    for (const m of [bodies, fore, hind]) m.done();
  };

  const cast = castOf(["fishing-boat", ...KEEPERS.map((k) => k.model)]);
  const [boat, ...keepers] = cast.all;
  let last = 0;
  return {
    group,
    models: () => cast.all.map((o) => o.model),
    at(_scene, t, live) {
      const dt = live ? Math.min(0.1, Math.max(0, t - last)) : 0;
      last = t;
      lay();
      // Her bow up on the beach, where they have just landed.
      {
        const [x, z] = f.xz(-8, edge(-8) - 3.4);
        boat.position.set(x, land.position.y - 0.42 * METER, z);
        boat.yaw = f.yaw(14);
        boat.tilt = [-0.06, 0.03];
      }
      const over = t > 14.6;
      for (const m of [bodies, fore, hind]) m.mesh.visible = !over;
      if (t < RUSH) {
        foam.mesh.visible = false;
        graze();
        for (const m of [bodies, fore, hind]) m.mesh.visible = true;
      } else if (!over) rush(t, live, dt);
      else foam.mesh.visible = false;
      changed = false;
      KEEPERS.forEach((k, i) => {
        const o = keepers[i];
        // By the herd as it feeds; then off over the bluff and away.
        const gone = Math.max(0, t - RUSH - 0.25 * i) * 4.2;
        const far = Math.hypot(k.to[0] - k.from[0], k.to[1] - k.from[1]);
        const q = Math.min(1, gone / far);
        const [x, z] = [mix(k.from[0], k.to[0], q), mix(k.from[1], k.to[1], q)];
        const [wx, wz] = f.xz(x, z);
        o.position.set(wx, land.position.y + high(x, z) * METER, wz);
        o.ride = true;
        o.visible = !over;
        o.yaw = f.yaw(t < RUSH ? -40 + 50 * i : toward(...k.from, ...k.to));
        if (t < RUSH) loops(o, i ? "look" : "idle", i);
        else walks(o, gone, t - RUSH, t, RUN);
      });
      return { list: cast.shown(), night: 0, weather: { mode: "clear", haze: 0.18, wind: 3, windDir: 0 } };
    },
    subject(ref) {
      if (ref !== "@herd") return null;
      // The break in the bluff, at the water.
      return () => {
        const z = edge(BLUFF.gap);
        const [x, wz] = f.xz(BLUFF.gap, z);
        return { pos: seen.set(x, land.position.y, wz), yaw: f.yaw(0) };
      };
    },
    clear() {
      sum = NaN;
      looked = -Infinity;
      feeding = false;
    },
    dispose() {
      hill.dispose();
      blocks.geometry.dispose();
      for (const d of doors) d.geometry.dispose();
      for (const m of [bodies, fore, hind]) {
        m.mesh.geometry.dispose();
        m.mesh.dispose();
      }
      foam.dispose();
      hide.dispose();
      rock.dispose();
    },
  };
}
