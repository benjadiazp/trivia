// The water outside Nínive from Senaquerib on: the Tigris along its western
// wall and the moat round the rest (Perspicacia «Senaquerib»: water brought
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
import { METER } from "./units";

const ERAS = TOWNS.find((t) => t.id === "ninive")!.eras;
const GREAT = ERAS[0];
/** Water over the bed (m): the river's, the moat's. */
const RIVER_LEVEL = 2.6;
const MOAT_LEVEL = 0.9;

const EARTH = "#8f7a59";
const MUD = "#4a3b2b";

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
  const center = ctx.project(GREAT.walls.reduce((a, p) => a + p[0], 0) / GREAT.walls.length, GREAT.walls.reduce((a, p) => a + p[1], 0) / GREAT.walls.length);
  const earthMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const stockWater = new THREE.MeshStandardMaterial({ color: "#2f5c66", roughness: 0.1, metalness: 0, transparent: true, opacity: 0.9 });
  const waterMat = ctx.waterMaterial?.(stockWater) ?? stockWater;
  let meshes: { banks: THREE.Mesh; river: THREE.Mesh; ditch: THREE.Mesh; moat: THREE.Mesh } | null = null;
  let year = NaN;

  const build = () => {
    if (meshes)
      for (const m of Object.values(meshes)) {
        group.remove(m);
        m.geometry.dispose();
      }
    const g = ctx.groundAt;
    const half = GREAT.waterside!.width / 2;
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
    // The moat, a stretch between two gates at a time, closed at each end by
    // the earth its causeway stands on (the bed comes up to the rim there).
    const mw = GREAT.waterside!.moat.width / 2;
    const ditches: THREE.BufferGeometry[] = [];
    const waters: THREE.BufferGeometry[] = [];
    for (const m of plan.moats) {
      const line = resampleLine(m, 30 * METER);
      const ends = [line[0], line[line.length - 1]];
      const closed = (x: number, z: number, o: number) => (Math.abs(o) < mw - 0.5 && ends.some((e) => Math.hypot(e[0] - x, e[1] - z) < (mw + 0.5) * METER) ? 12 : 1);
      const side = (s: number) => [
        { o: s * (mw + 8), y: 0, c: EARTH },
        { o: s * (mw + 2), y: 1.2, c: EARTH },
        { o: s * mw, y: 1.2, c: EARTH },
        { o: s * (mw - 2), y: 0.1, c: MUD },
      ];
      ditches.push(ribbon(line, [...side(1), ...side(-1).reverse()], g, closed));
      waters.push(ribbon(line, [{ o: mw - 1, y: 0.1, c: "#fff" }, { o: -mw + 1, y: 0.1, c: "#fff" }], g));
    }
    meshes = {
      banks: new THREE.Mesh(ribbon(course, bank, g), earthMat),
      river: new THREE.Mesh(ribbon(course, [{ o: half - 1, y: 0.15, c: "#fff" }, { o: -half + 1, y: 0.15, c: "#fff" }], g), waterMat),
      ditch: new THREE.Mesh(mergeGeometries(ditches), earthMat),
      moat: new THREE.Mesh(mergeGeometries(waters), waterMat),
    };
    meshes.river.position.y = RIVER_LEVEL * METER;
    meshes.moat.position.y = MOAT_LEVEL * METER;
    for (const m of [...ditches, ...waters]) m.dispose();
    for (const m of Object.values(meshes)) group.add(m);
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
      const ahead = near && !era && !!eraAt(year);
      group.visible = !!era || ahead;
      if (!group.visible) return;
      if (!meshes) build();
      const m = meshes!;
      m.banks.count = m.river.count = era ? 1 : 0;
      // Dry once nobody brings water to it; filled in when only the mounds are left.
      m.ditch.count = era && !era.buried ? 1 : 0;
      m.moat.count = era && !era.razed ? 1 : 0;
    },
    /** The ground changed (relief): built again when next shown. */
    reground() {
      if (meshes) build();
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
      if (meshes) for (const m of Object.values(meshes)) m.geometry.dispose();
      for (const m of [earthMat, waterMat, stockWater]) m.dispose();
      ctx.scene.remove(group);
    },
  };
}
export type NinevehWater = ReturnType<typeof createNinevehWater>;
