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
  /** Those of which only a breach comes down: round a point (world units), within so many metres. */
  breaches: Map<string, { x: number; z: number; r: number }>;
};

export function createTownWalls(deps: TownWallsDeps) {
  const { group, fallen, breaches } = deps;
  // The walls (cityWalls.ts): one mesh for each town, built in metres around
  // its middle and placed there.
  const makeWall = (): { material: THREE.Material; since: { value: number } } => deps.wall();
  const wallMaterial = makeWall();
  // A town whose walls are falling gets a material of its own (the same
  // shader), with its own time since they gave way.
  const fallMaterials = new Map<string, ReturnType<typeof makeWall>>();
  const wallMeshes = new Map<Built, THREE.Mesh>();
  // A wall of nothing (a triangle with no size, with a real one's attributes),
  // there from the start: the walls' pipelines are made with the first
  // picture's. The first town's walls came up to 1.5 s after it, hidden while
  // theirs were made (sceneWarm.ts).
  const standIn = new THREE.Mesh(new THREE.BufferGeometry(), wallMaterial.material);
  for (const [name, size] of [["position", 3], ["normal", 3], ["color", 3], ["aDelay", 1], ["aStub", 1], ["aAO", 1]] as const) standIn.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * size), size));
  standIn.scale.setScalar(METER);
  standIn.frustumCulled = false;
  standIn.receiveShadow = !!deps.shadows;
  standIn.userData.warmed = true;
  if (deps.shadows) {
    castInPieces(standIn);
    for (const twin of standIn.children) twin.frustumCulled = false;
  }
  group.add(standIn);
  /** Longer than any piece of a wall (metres): how far past a breach one that falls may reach. */
  const PIECE = 25;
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
      const cast = m.userData.cast as ReturnType<typeof castInPieces> | undefined;
      if (focus && cast) {
        const near = Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) < m.userData.reach;
        yield "walls ahead";
        if (near) yield* cast.ahead();
        cast(near);
      }
      m.userData.warmed = true; // sceneWarm.ts
      m.userData.ahead = true;
      m.count = 0;
      for (const twin of m.children) twin.visible = false;
      group.add(m);
      yield "walls ahead";
    }
  }
  /** Merlons and small detail only near the camera's focus (by draw range: nothing to do per frame). */
  const wallDetail = () => {
    const focus = deps.focus();
    if (!focus) return;
    for (const [b, m] of wallMeshes) {
      // (Not on screen: still being cut, or of another year. drawWalls asks again.)
      if (!m.parent || m.userData.ahead) continue;
      const dx = b.center[0] - focus.x;
      const dz = b.center[1] - focus.z;
      const near = Math.sqrt(dx * dx + dz * dz) < m.userData.reach;
      (m.userData.cast as ((near: boolean) => void) | undefined)?.(near);
      if (near === m.userData.detail) continue;
      m.userData.detail = near;
      m.geometry.setDrawRange(0, near ? Infinity : b.wall!.detailStart);
    }
  };
  const drawWalls = (cache: Map<string, Built>) => {
    const built = deps.built();
    const now = new Set(built);
    // A town that no longer stands keeps its walls only here, in case its year
    // comes back (towns.ts cache): off the GPU, which held every walled town
    // seen so far. Standing again, the same geometry is uploaded again.
    for (const [b, m] of wallMeshes)
      if (!now.has(b) && m.parent) {
        // A year change can interrupt bringWalls before these meshes
        // reach the cache. Their map keys would retain entire towns.
        if (cache.get(b.id) !== b) dropWall(b);
        else {
          group.remove(m);
          m.geometry.dispose();
        }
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
      m.userData.warmed = true; // sceneWarm.ts
      group.add(m);
    }
    wallDetail();
  };
  /** The breach each wall's geometry holds now. */
  const opened = new WeakMap<THREE.BufferGeometry, { x: number; z: number; r: number }>();
  /**
   * Only the pieces whose middle is in the breach give way, whole, as their
   * stones fall (towns.ts `breakables`): the rest never do. Asked of each
   * corner alone, a stretch with one end in it was drawn out into a blade.
   * A piece is known by when it falls; two far apart may share that moment.
   */
  const openBreach = (b: Built, breach?: { x: number; z: number; r: number }) => {
    const g = b.wall?.geometry;
    const was = g && opened.get(g);
    if (!g || (was?.x === breach?.x && was?.z === breach?.z && was?.r === breach?.r)) return;
    const at = g.getAttribute("aDelay") as THREE.BufferAttribute;
    const now = at.array as Float32Array;
    const whole = (g.userData.delays ??= now.slice()) as Float32Array;
    now.set(whole);
    if (breach) {
      const falls = new Set(b.wall!.pieces.filter((p) => Math.hypot(p.x - breach.x, p.z - breach.z) < breach.r * METER).map((p) => Math.fround(p.delay)));
      const [x, , z] = b.wall!.origin;
      const [bx, bz] = [(breach.x - x) / METER, (breach.z - z) / METER];
      const p = g.getAttribute("position").array;
      for (let v = 0; v < now.length; v++) if (!falls.has(whole[v]) || Math.hypot(p[v * 3] - bx, p[v * 3 + 2] - bz) > breach.r + PIECE) now[v] = 1e6;
      opened.set(g, breach);
    } else opened.delete(g);
    at.needsUpdate = true;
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
        openBreach(b, since == null ? undefined : breaches.get(b.id));
      }
      // The gate models, gone once their blocks take over (debris.ts draws
      // them falling). Rahab's house stood (Josué 6:22, 23).
      for (const w of b.wallModels) {
        const breach = breaches.get(b.id);
        const holds = breach && Math.hypot(w.inst.position.x - breach.x, w.inst.position.z - breach.z) > breach.r * METER;
        const shown = since == null || since < w.delay + 0.05 || !!holds;
        if ((w.inst.visible !== false) !== shown) changed = true;
        w.inst.visible = shown;
      }
    }
    return changed;
  };
  const dispose = () => {
    // Also release any walls still being prepared when the map closes.
    for (const b of wallMeshes.keys()) dropWall(b);
    group.remove(standIn);
    standIn.geometry.dispose();
  };
  return { dispose, wallMaterial, fallMaterials, wallMeshes, dropWall, wallDetail, drawWalls, bringWalls, applyFall };
}
