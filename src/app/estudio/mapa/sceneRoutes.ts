// The names and the arcs read the same segment buffers. An ordinary year
// change can update the names' priorities without replacing any GPU objects.
import * as THREE from "three";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { MapRoute } from "./sceneApi";
import type { RouteName } from "./sceneLabels";
import type { routeLine } from "./webgpu";

type Hop = [THREE.Vector3, THREE.Vector3];
type Path = { route: MapRoute; hops: Hop[] };
const HOP = 32;

function visiblePaths(routes: MapRoute[], positions: ReadonlyMap<string, THREE.Vector3>) {
  const paths: Path[] = [];
  for (const route of routes) {
    const points = route.points.map((id) => positions.get(id)).filter((p): p is THREE.Vector3 => !!p);
    const hops: Hop[] = [];
    for (let i = 0; i < points.length - 1 && i < route.visibleSegments; i++) {
      if (points[i].distanceTo(points[i + 1]) >= 0.01) hops.push([points[i], points[i + 1]]);
    }
    if (hops.length) paths.push({ route, hops });
  }
  return paths;
}

function sameLine(a: Path, b: Path) {
  return a.route.id === b.route.id && a.route.color === b.route.color && a.route.emphasis === b.route.emphasis
    && a.hops.length === b.hops.length
    && a.hops.every(([from, to], i) => from === b.hops[i][0] && to === b.hops[i][1]);
}

// An arc between two places, higher for longer hops (sea voyages).
const arc = (a: THREE.Vector3, b: THREE.Vector3) => {
  const mid = a.clone().add(b).multiplyScalar(0.5);
  mid.y = Math.max(a.y, b.y) + Math.min(8, a.distanceTo(b) * 0.12) + 0.3;
  return new THREE.QuadraticBezierCurve3(a.clone().setY(a.y + 0.15), mid, b.clone().setY(b.y + 0.15));
};

/** Writes a route's hops as segment pairs, HOP segments each. */
const writeHops = (out: Float32Array, hops: Hop[]) => {
  let n = 0;
  for (const [a, b] of hops) {
    const { v0, v1, v2 } = arc(a, b);
    for (let k = 0; k < HOP; k++)
      for (const t of [k / HOP, (k + 1) / HOP]) {
        const p = (1 - t) * (1 - t);
        const q = 2 * (1 - t) * t;
        const r = t * t;
        out[n++] = p * v0.x + q * v1.x + r * v2.x;
        out[n++] = p * v0.y + q * v1.y + r * v2.y;
        out[n++] = p * v0.z + q * v1.z + r * v2.z;
      }
  }
};

export function createSceneRoutes(positions: ReadonlyMap<string, THREE.Vector3>, draw: typeof routeLine, setNames: (list: RouteName[]) => void) {
  const group = new THREE.Group();
  const lines: { path: Path; mesh: ReturnType<typeof draw>; data: THREE.InterleavedBuffer }[] = [];

  function dispose() {
    for (const { mesh } of lines) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      group.remove(mesh);
    }
    lines.length = 0;
  }

  function setRoutes(routes: MapRoute[]) {
    const paths = visiblePaths(routes, positions);
    // Keep the sequence as well as the shape. Transparent lines can overlap.
    if (paths.length !== lines.length || paths.some((path, index) => !sameLine(path, lines[index].path))) {
      dispose();
      for (const path of paths) {
        const { route, hops } = path;
        const pairs = new Float32Array(hops.length * HOP * 6);
        writeHops(pairs, hops);
        const geometry = new LineSegmentsGeometry().setPositions(pairs);
        const data = (geometry.getAttribute("instanceStart") as THREE.InterleavedBufferAttribute).data;
        const mesh = draw(geometry, {
          color: route.color,
          linewidth: route.emphasis ? 4 : 2,
          transparent: true,
          opacity: route.emphasis ? 0.9 : 0.45,
          fog: false,
        });
        group.add(mesh);
        lines.push({ path, mesh, data });
      }
    }
    const labels: RouteName[] = [];
    for (const [index, { route }] of paths.entries()) {
      const { id, name, color, recent = 0 } = route;
      const { data } = lines[index];
      if (name) labels.push({ id, name, color, recent, ends: () => data.array });
    }
    setNames(labels);
  }

  // Place positions are shared with sceneLabels. Reuse them after relief changes.
  function reground() {
    for (const { mesh, path, data } of lines) {
      writeHops(data.array as Float32Array, path.hops);
      data.needsUpdate = true;
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
    }
  }

  return { group, setRoutes, reground, dispose };
}
