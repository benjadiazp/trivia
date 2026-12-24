// The towns' walls (towns.ts): one mesh for each town, built in metres
// around its middle by cityWalls.ts, with its merlons and doors only near the
// camera's focus, and a material of its own while a story brings it down.
import * as THREE from "three";
import { castInPieces } from "./castPieces";
import { METER } from "./models";
import type { Built } from "./townBuild";

export type TownWallsDeps = {
  group: THREE.Group;
  /** The walls' node material (webgpu/materials.ts), a new one each call. */
  wall: () => { material: THREE.Material; since: { value: number } };
  shadows?: boolean;
  /** The towns standing now. */
  built: () => Built[];
  /** Where the camera looks. */
  focus: () => { x: number; z: number } | null;
  /** Walls brought down by a story: seconds since they gave way, by town. */
  fallen: Map<string, number>;
};

export function createTownWalls(deps: TownWallsDeps) {
  const { group, fallen } = deps;
  // The walls (cityWalls.ts): one mesh for each town, built in metres around
  // its middle and placed there.
  const makeWall = (): { material: THREE.Material; since: { value: number } } => deps.wall();
  const wallMaterial = makeWall();
  // A town whose walls are falling gets a material of its own (the same
  // shader), with its own time since they gave way.
  const fallMaterials = new Map<string, ReturnType<typeof makeWall>>();
  const wallMeshes = new Map<Built, THREE.Mesh>();
  // Merlons and doors are drawn only this close to the town's edge (world units).
  const WALL_DETAIL = 1500 * METER;
  const wallMesh = (b: Built) => {
    let m = wallMeshes.get(b);
    if (!m && b.wall) {
      m = new THREE.Mesh(b.wall.geometry, wallMaterial.material);
      m.position.set(...b.wall.origin);
      m.scale.setScalar(METER);
      m.receiveShadow = !!deps.shadows;
      if (deps.shadows) m.userData.cast = castInPieces(m);
      const c = b.wall.collider;
      m.userData.reach = Math.hypot(c.maxX - c.minX, c.maxZ - c.minZ) / 2 + WALL_DETAIL;
      m.userData.detail = true;
      wallMeshes.set(b, m);
    }
    return m;
  };
  const dropWall = (b: Built) => {
    const m = wallMeshes.get(b);
    if (m) group.remove(m);
    wallMeshes.delete(b);
    b.wall?.geometry.dispose();
  };
  /**
   * The walls of the towns about to be shown, one a step: in the scene but
   * drawing nothing, so that their buffers reach the GPU in the frames before
   * the swap and not all in its own (drawWalls shows them, or lets them go).
   */
  function* bringWalls(next: Built[]): Generator<unknown, void, undefined> {
    const focus = deps.focus();
    for (const b of next) {
      if (wallMeshes.get(b)?.parent) continue;
      const m = wallMesh(b);
      if (!m) continue;
      if (focus) (m.userData.cast as ((near: boolean) => void) | undefined)?.(Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) < m.userData.reach);
      if (drawn) {
        m.userData.warmed = true; // sceneWarm.ts
        m.userData.ahead = true;
        m.count = 0;
        for (const twin of m.children) twin.visible = false;
        group.add(m);
      }
      yield "walls ahead";
    }
  }
  /** Merlons and small detail only near the camera's focus (by draw range: nothing to do per frame). */
  const wallDetail = () => {
    const focus = deps.focus();
    if (!focus) return;
    for (const [b, m] of wallMeshes) {
      const near = Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) < m.userData.reach;
      (m.userData.cast as ((near: boolean) => void) | undefined)?.(near);
      if (near === m.userData.detail) continue;
      m.userData.detail = near;
      m.geometry.setDrawRange(0, near ? Infinity : b.wall!.detailStart);
    }
  };
  let drawn = false;
  const drawWalls = () => {
    const built = deps.built();
    const now = new Set(built);
    // A town that no longer stands keeps its walls only here, in case its year
    // comes back (towns.ts cache): off the GPU, which held every walled town
    // seen so far. Standing again, the same geometry is uploaded again.
    for (const [b, m] of wallMeshes)
      if (!now.has(b) && m.parent) {
        group.remove(m);
        m.geometry.dispose();
      }
    for (const m of wallMeshes.values())
      if (m.userData.ahead) {
        m.userData.ahead = false;
        for (const twin of m.children) twin.visible = true;
        m.count = 1;
      }
    for (const b of built) {
      const m = wallMesh(b);
      if (!m || m.parent) continue;
      m.userData.warmed = drawn; // sceneWarm.ts
      group.add(m);
    }
    drawn ||= [...wallMeshes.values()].some((m) => m.parent);
    wallDetail();
  };
  /** True when a gate's model came or went. */
  const applyFall = (built = deps.built()) => {
    let changed = false;
    for (const b of built) {
      const since = fallen.get(b.id);
      const m = wallMeshes.get(b);
      if (m) {
        if (since == null) m.material = wallMaterial.material;
        else {
          let f = fallMaterials.get(b.id);
          if (!f) fallMaterials.set(b.id, (f = makeWall()));
          f.since.value = since;
          m.material = f.material;
        }
      }
      // The gate models, gone once their blocks take over (debris.ts draws
      // them falling). Rahab's house stood (Josué 6:22, 23).
      for (const w of b.wallModels) {
        const shown = since == null || since < w.delay + 0.05;
        if ((w.inst.visible !== false) !== shown) changed = true;
        w.inst.visible = shown;
      }
    }
    return changed;
  };
  return { wallMaterial, fallMaterials, wallMeshes, dropWall, wallDetail, drawWalls, bringWalls, applyFall };
}
