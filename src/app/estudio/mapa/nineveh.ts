// The water outside Nínive from Senaquerib on: the Tigris along its western
// wall and the moat round the rest, and what is left of that wall in the end, a
// long bank under the grass (Perspicacia «Senaquerib»: water brought
// from 48 km away filled a moat round the city; «Nínive»: it stood on the
// Tigris's eastern bank). The town itself is in towns.json, its walls in
// cityWalls.ts; what is sourced and what is ours: plans/research/ninive.md.
//
// Drawn as Babilonia's river is (babylon.ts), and for the same reason: the
// ground there is too coarse to hold a channel.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { resampleLine, ribbon, type Profile } from "./babylon";
import { cityWaterside } from "./cityRiver";
import { TOWNS } from "./townData";
import { hashOf } from "./townStanding";
import { METER } from "./units";

const ERAS = TOWNS.find((t) => t.id === "ninive")!.eras;
const GREAT = ERAS[0];
/** Water over the bed (m): the river's, the moat's. */
const RIVER_LEVEL = 2.6;
const MOAT_LEVEL = 0.9;

const EARTH = "#8f7a59";
const MUD = "#4a3b2b";
const GRASSED = ["#a08458", "#978051", "#8b7c4b"];

export type NinevehWaterContext = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => [number, number];
  /** Ground height (world y, current relief) at a world position. */
  groundAt: (x: number, z: number) => number;
  waterMaterial?: (stock: THREE.MeshStandardMaterial) => THREE.Material;
};

export function createNinevehWater(ctx: NinevehWaterContext) {
  const group = new THREE.Group();
  group.visible = false;
  ctx.scene.add(group);
  const plan = cityWaterside(GREAT.waterside!, GREAT.walls, GREAT.gates, ctx.project);
  const gates = GREAT.gates.map((g) => ctx.project(g.lat, g.lon));
  const center = ctx.project(GREAT.walls.reduce((a, p) => a + p[0], 0) / GREAT.walls.length, GREAT.walls.reduce((a, p) => a + p[1], 0) / GREAT.walls.length);
  const earthMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const stockWater = new THREE.MeshStandardMaterial({ color: "#2f5c66", roughness: 0.1, metalness: 0, transparent: true, opacity: 0.9 });
  const waterMat = ctx.waterMaterial?.(stockWater) ?? stockWater;
  // One mesh of earth and one of water, for the state the city is in.
  type State = "standing" | "burned" | "buried";
  let meshes: { state: State; earth: THREE.Mesh; water: THREE.Mesh } | null = null;
  let year = NaN;

  const clear = () => {
    if (!meshes) return;
    for (const m of [meshes.earth, meshes.water]) {
      group.remove(m);
      m.geometry.dispose();
    }
    meshes = null;
  };

  const build = (state: State) => {
    clear();
    const g = ctx.groundAt;
    const half = GREAT.waterside!.width / 2;
    const earth: THREE.BufferGeometry[] = [];
    const water: THREE.BufferGeometry[] = [];
    const course = resampleLine(plan.path, 40 * METER);
    const bank: Profile = [
      { o: half + 30, y: 0, c: EARTH },
      { o: half + 8, y: 3, c: EARTH },
      { o: half, y: 3, c: EARTH },
      { o: half - 5, y: 0.2, c: MUD },
      { o: -half + 5, y: 0.2, c: MUD },
      { o: -half, y: 3, c: EARTH },
      { o: -half - 8, y: 3, c: EARTH },
      { o: -half - 30, y: 0, c: EARTH },
    ];
    earth.push(ribbon(course, bank, g));
    water.push(ribbon(course, [{ o: half - 1, y: RIVER_LEVEL, c: "#fff" }, { o: -half + 1, y: RIVER_LEVEL, c: "#fff" }], g));
    // The moat, dry once nobody brings water to it and filled in when only the
    // mounds are left: a stretch between two gates at a time, closed
    // at each end by the earth its causeway stands on (the bed comes up to the rim there).
    const mw = GREAT.waterside!.moat.width / 2;
    if (state !== "buried") for (const m of plan.moats) {
      const line = resampleLine(m, 30 * METER);
      const ends = [line[0], line[line.length - 1]];
      const closed = (x: number, z: number, o: number) => (Math.abs(o) < mw - 0.5 && ends.some((e) => Math.hypot(e[0] - x, e[1] - z) < (mw + 0.5) * METER) ? 12 : 1);
      const rim = (s: number) => [
        { o: s * (mw + 8), y: 0, c: EARTH },
        { o: s * (mw + 2), y: 1.2, c: EARTH },
        { o: s * mw, y: 1.2, c: EARTH },
        { o: s * (mw - 2), y: 0.1, c: MUD },
      ];
      earth.push(ribbon(line, [...rim(1), ...rim(-1).reverse()], g, closed));
      if (state === "standing") water.push(ribbon(line, [{ o: mw - 1, y: MOAT_LEVEL, c: "#fff" }, { o: -mw + 1, y: MOAT_LEVEL, c: "#fff" }], g));
    }
    if (state === "buried") {
      // The wall fallen in on itself and grown over: up to 6 m high, worn down unevenly, and level with the ground where a gate was.
      const worn = (x: number, z: number) => {
        const [u, w] = [x / METER, z / METER];
        const k = 0.5 + 0.28 * Math.sin(u / 47 + w / 71) + 0.22 * Math.sin(u / 17 - w / 23);
        return Math.max(0.04, k) * Math.min(1, ...gates.map(([a, b]) => Math.max(0, Math.hypot(a - x, b - z) / METER - 14) / 50));
      };
      const side = (s: number): Profile => [
        { o: s * 27, y: -0.6, c: GRASSED[0] },
        { o: s * 17, y: 1.8, c: GRASSED[0] },
        { o: s * 7, y: 5.2, c: GRASSED[1] },
      ];
      const wall = GREAT.walls.map(([a, b]) => ctx.project(a, b));
      const mound = ribbon(resampleLine([...wall, wall[0]], 9 * METER), [...side(1), { o: 0, y: 6, c: GRASSED[2] }, ...side(-1).reverse()], g, worn);
      // Its foot runs in and out, and no two metres of it are of one colour.
      const [at, tint] = [mound.getAttribute("position"), mound.getAttribute("color")];
      for (let i = 0; i < at.count; i++) {
        const [x, z] = [at.getX(i), at.getZ(i)];
        at.setXYZ(i, x + (hashOf(x, z, 730) - 0.5) * 7 * METER, at.getY(i), z + (hashOf(x, z, 731) - 0.5) * 7 * METER);
        const k = 0.86 + hashOf(x, z, 732) * 0.28;
        tint.setXYZ(i, tint.getX(i) * k, tint.getY(i) * k, tint.getZ(i) * k);
      }
      mound.computeVertexNormals();
      earth.push(mound);
    }
    meshes = { state, earth: new THREE.Mesh(mergeGeometries(earth), earthMat), water: new THREE.Mesh(mergeGeometries(water), waterMat) };
    for (const p of [...earth, ...water]) p.dispose();
    group.add(meshes.earth, meshes.water);
  };

  const eraAt = (y: number) => ERAS.find((e) => y >= e.from && y < e.until);
  return {
    group,
    setYear(y: number) {
      year = y;
    },
    /** `shown`: the era of the Nínive standing on screen (babylon.ts). */
    update(target: THREE.Vector3, distance: number, shown: () => string | null) {
      const near = distance < 2 && Math.hypot(target.x - center[0], target.z - center[1]) < 4;
      const id = near ? shown() : null;
      const era = near ? (id ? ERAS.find((e) => e.id === id) : eraAt(year)) : undefined;
      // The city is on the way: there already, drawing nothing, so that its
      // buffers and pipelines are made by the time the city is shown.
      const next = era ?? (near ? eraAt(year) : undefined);
      group.visible = !!next;
      if (!next) return;
      const state = next.buried ? "buried" : next.razed ? "burned" : "standing";
      if (meshes?.state !== state) build(state);
      meshes!.earth.count = meshes!.water.count = era ? 1 : 0;
    },
    /** The ground changed (relief): built again when next shown. */
    reground() {
      if (meshes) build(meshes.state);
    },
    /** Nothing grows here: the river with its banks and, while the city stands, its moat and its wall. */
    keepOut(x: number, z: number) {
      const era = eraAt(year);
      if (!era || Math.abs(x - center[0]) > 0.8 || Math.abs(z - center[1]) > 0.8) return false;
      if (plan.inRiver(x, z, 30)) return true;
      if (era.buried) return false;
      return plan.inMoat(x, z, 9) || (!era.razed && plan.nearWall(x, z));
    },
    dispose() {
      clear();
      for (const m of [earthMat, waterMat, stockWater]) m.dispose();
      ctx.scene.remove(group);
    },
  };
}
export type NinevehWater = ReturnType<typeof createNinevehWater>;
