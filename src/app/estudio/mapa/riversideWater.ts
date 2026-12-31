// Draws the rivers and canals beside the great cities (riversides.ts), as
// Nínive's Tigris is drawn (nineveh.ts): the banks and the water laid over
// ground too coarse to hold a channel, with edges that wander.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { resampleLine, ribbon, type Profile } from "./babylon";
import { RIVERSIDES, riversideOf, wander } from "./riversides";
import { METER } from "./units";

type XZ = [number, number];
export type RiversideContext = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => XZ;
  /** Ground height (world y, current relief) at a world position. */
  groundAt: (x: number, z: number) => number;
  waterMaterial?: (stock: THREE.MeshStandardMaterial) => THREE.Material;
};
const EARTH = "#94805c";
const GREEN = "#7c7746";
const MUD = "#5b4a35";

/** Draws them, each once the camera comes near. */
export function createRiversides(ctx: RiversideContext) {
  const group = new THREE.Group();
  group.visible = false;
  ctx.scene.add(group);
  const sides = Object.keys(RIVERSIDES).map((id) => riversideOf(id, ctx.project)!);
  const earthMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const stockWater = new THREE.MeshStandardMaterial({ color: "#3a6263", roughness: 0.1, metalness: 0, transparent: true, opacity: 0.9 });
  const waterMat = ctx.waterMaterial?.(stockWater) ?? stockWater;
  let shown: (typeof sides)[number] | null = null;
  let stale = false;
  const clear = () => {
    for (const m of [...group.children] as THREE.Mesh[]) {
      group.remove(m);
      m.geometry.dispose();
    }
  };
  const build = (side: (typeof sides)[number]) => {
    clear();
    const earth: THREE.BufferGeometry[] = [];
    const water: THREE.BufferGeometry[] = [];
    for (const { line, width } of side.courses) {
      const half = width / 2;
      // How high it runs between its banks, and how wide these are.
      const deep = width > 60 ? 1 : 0.55;
      const course = resampleLine(line, 14 * METER);
      const bank = (s: number): Profile => [
        { o: s * (half + 26 * deep), y: -0.4, c: EARTH },
        { o: s * (half + 12 * deep), y: 1.7 * deep, c: GREEN },
        { o: s * (half + 4 * deep), y: 1.9 * deep, c: EARTH },
        { o: s * (half - 5 * deep), y: 0.7 * deep, c: MUD },
        { o: s * (half - 14 * deep), y: 0.12, c: MUD },
      ];
      const ends = [course[0], course[course.length - 1]];
      const sinking = (x: number, z: number) => Math.min(1, ...ends.map((e) => Math.hypot(e[0] - x, e[1] - z) / (400 * METER)));
      const shape = ribbon(course, [...bank(1), ...bank(-1).reverse()], ctx.groundAt, sinking);
      // Its banks run in and out, and are of no one colour.
      const [at, tint] = [shape.getAttribute("position"), shape.getAttribute("color")];
      const reach = 7 * deep * METER;
      for (let i = 0; i < at.count; i++) {
        const [x, z] = [at.getX(i), at.getZ(i)];
        at.setX(i, x + wander(x, z, 1.7) * reach);
        at.setZ(i, z + wander(x, z, 5.2) * reach);
        const k = 0.9 + wander(x, z, 8.8) * 0.13;
        tint.setXYZ(i, tint.getX(i) * k, tint.getY(i) * k, tint.getZ(i) * k);
      }
      shape.computeVertexNormals();
      earth.push(shape);
      water.push(ribbon(course, [{ o: half + 1, y: 1.15 * deep, c: "#fff" }, { o: -half - 1, y: 1.15 * deep, c: "#fff" }], ctx.groundAt, sinking));
    }
    for (const [parts, mat] of [[earth, earthMat], [water, waterMat]] as const) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
      mesh.receiveShadow = true;
      group.add(mesh);
      for (const p of parts) p.dispose();
    }
    shown = side;
    stale = false;
  };
  return {
    group,
    /** `alone`: before Adán and in the Flood no city stands, nor what was drawn for it. */
    update(target: THREE.Vector3, distance: number, alone: boolean) {
      const side = !alone && distance < 2 ? sides.find((s) => Math.hypot(target.x - s.middle[0], target.z - s.middle[1]) < 3) : undefined;
      group.visible = !!side;
      if (side && (side !== shown || stale)) build(side);
    },
    /** The ground changed (relief): built again when next shown. */
    reground() {
      stale = true;
    },
    /** Nothing is sown and nothing grows in it or on its banks. */
    keepOut: (x: number, z: number) => sides.some((s) => Math.abs(x - s.middle[0]) < 1 && Math.abs(z - s.middle[1]) < 1 && s.within(x, z, 16)),
    dispose() {
      clear();
      for (const m of [earthMat, waterMat, stockWater]) m.dispose();
      ctx.scene.remove(group);
    },
  };
}
