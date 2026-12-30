// The beach where Pablo's ship breaks up (Hechos 27:39-44; 28:2, 3: there was
// brushwood to gather on it): the sand dark where the waves reach, the line
// of weed and wood the storm has left, shelves of rock where the beach ends,
// and low brush behind it. The Bible says only that it was a bay with a
// beach: the rest is illustration, of Malta's own pale limestone.
//
// Set out in the frame of metres of the tableau `malta`. Its heights are laid
// on the ground as drawn, and again when finer ground comes in.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clamp01, manyOf, mix, painted, rnd, smooth, type Frame } from "./actKit";
import type { ModelInstance } from "./models";
import { outcrop } from "./tableau";
import { METER } from "./units";

/** Where the beach ends, to the left and to the right (metres of the frame). */
const ENDS = [-44, 27] as const;
/** The wet sand: metres in from the water's edge, and how dark it is there. */
const WET: [out: number, dark: number][] = [[-12, 0], [-9, 0.16], [-6.5, 0.5], [-4, 0.72], [-1.5, 0.85], [1, 0.9], [4, 0.85], [9, 0.5], [15, 0]];
const COLUMNS = 84;
const STEP = 1.4;

/** A weathered trunk with the stubs of its branches, 1 m long along z, bleached by the sea. */
function driftwood() {
  const along = (points: number[][], r: number, n: number) => {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z))), 9, r, 7);
    const p = g.getAttribute("position");
    // Thinner to one end, and grooved.
    const c = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const t = Math.floor(i / 8) / 9;
      (g.parameters.path as THREE.Curve<THREE.Vector3>).getPointAt(t, c);
      const k = mix(1.1, 0.35, t) * (1 + 0.16 * Math.sin((i % 8) * 2.4 + n));
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k);
    }
    g.computeVertexNormals();
    return painted(g, n % 2 ? "#a99a84" : "#978873", n);
  };
  return mergeGeometries([
    along([[0, 0.03, -0.5], [0.03, 0.05, -0.2], [-0.02, 0.05, 0.15], [0.05, 0.09, 0.5]], 0.045, 1),
    along([[0.02, 0.05, -0.12], [0.1, 0.1, 0], [0.2, 0.12, 0.05]], 0.022, 2),
    along([[-0.01, 0.05, 0.14], [-0.08, 0.1, 0.24], [-0.11, 0.17, 0.36]], 0.018, 3),
    along([[0, 0.04, -0.44], [-0.09, 0.05, -0.5], [-0.14, 0.02, -0.56]], 0.02, 4),
  ]);
}
/** A tuft of the sea-grass the waves throw up: thin blades lying every way, 1 m across. */
function weed() {
  const at: number[] = [];
  for (let i = 0; i < 34; i++) {
    const [a, bend] = [rnd(i + 71) * Math.PI * 2, (rnd(i + 72) - 0.5) * 2.4];
    const long = 0.35 + 0.5 * rnd(i + 73);
    const w = 0.02 + 0.022 * rnd(i + 74);
    let [x, z, turn] = [0.5 * (rnd(i + 75) - 0.5) - (Math.sin(a) * long) / 2, 0.5 * (rnd(i + 76) - 0.5) - (Math.cos(a) * long) / 2, a];
    const lift = 0.25 + 0.75 * rnd(i + 77);
    const edgeOf = (k: number) => {
      const [dx, dz, y] = [Math.cos(turn) * w * (1.1 - k), -Math.sin(turn) * w * (1.1 - k), lift * Math.sin(Math.PI * (0.12 + 0.8 * k)) * 0.5];
      return [[x - dx, y, z - dz], [x + dx, y + 0.02, z + dz]];
    };
    let last = edgeOf(0);
    for (let k = 1; k <= 3; k++) {
      x += (Math.sin(turn) * long) / 3;
      z += (Math.cos(turn) * long) / 3;
      turn += bend / 3;
      const next = edgeOf(k / 3);
      for (const q of [last[0], next[0], last[1], last[1], next[0], next[1]]) at.push(...q);
      last = next;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  // Lit as the ground it lies on, whichever way a blade turns.
  g.setAttribute("normal", new THREE.Float32BufferAttribute(at.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return painted(g, "#ffffff", 2);
}

export function createMaltaShore(at: { frame: Frame; ground: (x: number, z: number) => number; edge: (x: number) => number; rock: THREE.Material; wood: THREE.Material }) {
  const { frame: f, ground, edge } = at;
  const group = new THREE.Group();
  // In metres, its x to the left: the frame's runs to the right.
  const land = new THREE.Group();
  const [ox, oz] = f.xz(0, 0);
  land.position.set(ox, 0, oz);
  land.rotation.y = f.yaw(0);
  land.scale.setScalar(METER);
  group.add(land);
  const high = (x: number, z: number) => ground(...f.xz(x, z)) / METER;

  // --- The wet sand ---------------------------------------------------------------
  const sheet = new THREE.PlaneGeometry(1, 1, COLUMNS, WET.length - 1);
  sheet.deleteAttribute("uv");
  sheet.setAttribute("color", new THREE.BufferAttribute(new Float32Array(sheet.getAttribute("position").count * 4), 4));
  // (Shining a little: water stands in it.)
  const wetMaterial = new THREE.MeshPhongMaterial({ vertexColors: true, transparent: true, depthWrite: false, specular: "#7c8a90", shininess: 55, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const wet = new THREE.Mesh(sheet, wetMaterial);
  wet.frustumCulled = false;
  wet.receiveShadow = true;
  land.add(wet);

  // --- Rock: a shelf at each end running out into the water, and loose blocks ---------
  type Block = [x: number, y: number, z: number, w: number, h: number, d: number];
  const shelves = ENDS.map((end, side) => {
    const s = side ? 1 : -1;
    const list: Block[] = [];
    for (let i = 0; i < 9; i++) {
      const out = i * 3.1 - 11;
      list.push([-(s * (4 + 2.2 * Math.sin(i * 1.7) + Math.max(0, 4 - i) * 0.8)), -0.7 + 0.35 * Math.sin(i * 2.3), out, 9 + 2 * Math.sin(i * 3.1), 3 + 0.9 * Math.sin(i * 1.3 + side), 4.6]);
      if (i % 2) list.push([-(s * (9 + 1.5 * Math.sin(i))), 0.2, out + 1, 7, 4 + Math.sin(i * 2 + side), 5]);
    }
    const mesh = new THREE.Mesh(outcrop(list, () => 14, ["#cdbd9a", "#7d6d55"]), at.rock);
    mesh.position.x = -end;
    mesh.castShadow = mesh.receiveShadow = true;
    land.add(mesh);
    return { mesh, end };
  });
  /** Out of the way of the camera and of those who walk up to the fire (it comes in from inland, on either side of the middle, and stands behind those who land). */
  const clear = (x: number, z: number) => (z > 0 ? x < -19 || x > 9 : z > -7 ? Math.hypot(x, z) > 8 : Math.abs(Math.abs(x) - 0.36 * -z) > 2.5 + 0.02 * -z);
  /** Clumps of brush with stones among them, over the open ground behind the beach: [x, z] of the frame. */
  const CLUMPS = Array.from({ length: 84 }, (_, i) => [-36 + 66 * rnd(i + 101), -50 + 84 * rnd(i + 102)] as const).filter(([x, z]) => clear(x, z));
  /** Loose blocks: thick by the shelves, a few along the water, none where the people come ashore, and small ones inland. */
  const LOOSE: { x: number; out?: number; z?: number; size: number }[] = Array.from({ length: 54 }, (_, i) => {
    const s = i % 2;
    const near = rnd(i + 11) ** 1.8 * 17;
    const x = i < 44 ? (s ? ENDS[1] - 1 - near : ENDS[0] + 1 + near) : -30 + 44 * rnd(i + 12);
    return { x, out: i < 44 ? -13 + 19 * rnd(i + 13) : 1 + 5 * rnd(i + 13), size: (i < 44 ? 0.3 + 1.25 * rnd(i + 14) ** 3 : 0.25 + 0.4 * rnd(i + 14)) * (1 - near / 40) };
  });
  // Rock showing through the sand on either side of where they land.
  for (const [x, out, n] of [[9.5, -9, 6], [-29, -11, 6], [6, -19, 4], [-23, -20, 4]])
    for (let k = 0; k < n; k++) LOOSE.push({ x: x + 4.4 * (rnd(k + x) - 0.5), out: out + 2.6 * (rnd(k + x + 40) - 0.5), size: k ? 0.35 + 0.6 * rnd(k + x + 80) : 1.5 });
  CLUMPS.forEach(([x, z], i) => {
    for (let k = 0; k < 2; k++) LOOSE.push({ x: x + 3.4 * (rnd(i * 2 + k + 111) - 0.5), z: z + 3.4 * (rnd(i * 2 + k + 112) - 0.5), size: 0.12 + 0.42 * rnd(i * 2 + k + 113) ** 2 });
  });
  const loose = LOOSE.map(({ size }, i) => {
    const g = outcrop([[0, 0, 0, size * (1.5 + rnd(i)), size * (0.9 + 0.5 * rnd(i + 1)), size * (1.2 + 0.6 * rnd(i + 2))]], () => (size > 0.8 ? 7 : size > 0.3 ? 4 : 2), i % 3 ? ["#c9b996", "#85755b"] : ["#b7a684", "#6f614b"]);
    return g.rotateY(rnd(i + 3) * 6);
  });
  const starts: number[] = [];
  loose.reduce((n, g) => (starts.push(n), n + g.getAttribute("position").count), 0);
  const blocks = new THREE.Mesh(mergeGeometries(loose), at.rock);
  const flat = Float32Array.from(blocks.geometry.getAttribute("position").array);
  for (const g of loose) g.dispose();
  blocks.castShadow = blocks.receiveShadow = true;
  blocks.frustumCulled = false;
  land.add(blocks);

  // --- What the storm has left along its highest reach ------------------------------------
  const HEAPS = 230;
  const heaps = manyOf(weed(), at.wood, HEAPS);
  const WEED = ["#776243", "#857050", "#635138", "#927e5a"].map((h) => new THREE.Color(h));
  const LOGS = 11;
  const logs = manyOf(driftwood(), at.wood, LOGS);
  group.add(heaps.mesh, logs.mesh);

  // --- Brush, behind the beach ---------------------------------------------------------------
  const BRUSH: { x: number; out?: number; z?: number; scale: number; turn: number }[] = CLUMPS.flatMap(([x, z], i) =>
    Array.from({ length: 1 + Math.floor(2.4 * rnd(i + 121)) }, (_, k) => ({ x: x + 3 * (rnd(i * 3 + k + 122) - 0.5), z: z + 3 * (rnd(i * 3 + k + 123) - 0.5), scale: 0.35 + 0.6 * rnd(i * 3 + k + 124) ** 1.5, turn: rnd(i * 3 + k + 125) * 360 })),
  );
  /** To go with the scene's people. */
  const brush: ModelInstance[] = BRUSH.map((b) => ({ model: "shrub", position: new THREE.Vector3(), yaw: f.yaw(b.turn), scale: b.scale, dynamic: true, visible: true }));

  const v = new THREE.Vector3();
  let laid = NaN;
  let looked = -Infinity;
  return {
    group,
    brush,
    lay() {
      const now = performance.now();
      if (now - looked < 700) return;
      looked = now;
      let sum = 0;
      for (let x = -56; x <= 40; x += 6) sum += (edge(x) + high(x, edge(x) - 8) * 3 + high(x, edge(x) - 28)) * (1 + x * 0.003);
      if (Math.abs(sum - laid) < 0.05) return;
      laid = sum;
      const p = sheet.getAttribute("position");
      const c = sheet.getAttribute("color");
      const [dark, foam] = [new THREE.Color("#6f5d42"), new THREE.Color("#5c4f3b")];
      for (let i = 0; i <= COLUMNS; i++) {
        const x = (i - COLUMNS / 2) * STEP - 9;
        // Each wave reached a little farther or less far.
        const reach = 1.5 * Math.sin(x * 0.21) + 0.9 * Math.sin(x * 0.53 + 2) + 0.4 * Math.sin(x * 1.3);
        const water = (edge(x - 3) + edge(x) * 2 + edge(x + 3)) / 4;
        const side = Math.min(1, i / 10, (COLUMNS - i) / 10);
        WET.forEach(([out, k], j) => {
          const n = j * (COLUMNS + 1) + i;
          const z = water + out + (out < 0 ? reach * clamp01(-out / 4) : 0);
          p.setXYZ(n, -x, high(x, z) + 0.05, z);
          const tone = out < 0 ? dark : foam;
          c.setXYZW(n, tone.r, tone.g, tone.b, k * side);
        });
      }
      p.needsUpdate = c.needsUpdate = true;
      sheet.computeVertexNormals();
      for (const { mesh, end } of shelves) {
        const z = edge(end);
        mesh.position.set(-end, Math.max(0.1, high(end, z - 6)), z);
      }
      const q = blocks.geometry.getAttribute("position");
      LOOSE.forEach((b, i) => {
        const z = b.z ?? edge(b.x) + b.out!;
        const y = high(b.x, z) + b.size * 0.12;
        for (let n = starts[i]; n < (starts[i + 1] ?? q.count); n++) q.setXYZ(n, flat[n * 3] - b.x, flat[n * 3 + 1] + y, flat[n * 3 + 2] + z);
      });
      q.needsUpdate = true;
      const put = (x: number, z: number, sunk: number) => {
        const [wx, wz] = f.xz(x, z);
        return v.set(wx, ground(wx, wz) + sunk * METER, wz);
      };
      for (let i = 0; i < HEAPS; i++) {
        const x = mix(ENDS[0] - 4, ENDS[1] + 4, (i + rnd(i + 51)) / HEAPS);
        // In long broken drifts.
        const thick = smooth(-0.35, 0.7, Math.sin(x * 0.33) + 0.6 * Math.sin(x * 0.9 + 1));
        if (thick < 0.1) continue;
        const z = edge(x) - 9.6 + 1.1 * Math.sin(x * 0.21) + 1.5 * (rnd(i + 52) - 0.5);
        heaps.put(put(x, z, 0), 0, f.yaw(90 + 50 * (rnd(i + 53) - 0.5)), 0, 0.5 + 0.5 * thick * rnd(i + 54), 0.1 + 0.16 * thick * rnd(i + 55), 0.6 + 0.8 * thick * rnd(i + 56), WEED[i % 4]);
      }
      heaps.done();
      for (let i = 0; i < LOGS; i++) {
        const x = mix(ENDS[0] + 5, ENDS[1] - 4, (i + 0.8 * rnd(i + 61)) / LOGS);
        if (Math.abs(x) < 4) continue;
        const long = 1.1 + 2.6 * rnd(i + 62) ** 2;
        logs.put(put(x, edge(x) - 10 - 3.5 * rnd(i + 63), 0.02), 0, f.yaw(90 + 110 * (rnd(i + 64) - 0.5)), 0, long * 0.9, long * 0.9, long);
      }
      logs.done();
      BRUSH.forEach((b, i) => {
        const [wx, wz] = f.xz(b.x, b.z ?? edge(b.x) + b.out!);
        brush[i].position.set(wx, ground(wx, wz) - 0.05 * METER, wz);
      });
    },
    dispose() {
      sheet.dispose();
      wetMaterial.dispose();
      blocks.geometry.dispose();
      for (const { mesh } of shelves) mesh.geometry.dispose();
      for (const o of [heaps, logs]) {
        o.mesh.geometry.dispose();
        o.mesh.dispose();
      }
    },
  };
}
