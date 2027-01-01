// Green ground for the sixth day (creation.ts): the grass where its animals
// graze, and the garden of Edén with its river. The land's own picture is
// today's, dry and brown; this lies over it, thinning out at its edge.
//
// Edén's river is told (Génesis 2:10): it flowed out of Edén to water the
// garden and there it divided into four. Where the garden was, how large and
// how the river ran through it are not known (Perspicacia, «Edén»): ours.
import * as THREE from "three";
import { METER } from "./units";

type Point = [east: number, north: number];
export type Stream = { width: number; points: Point[] };
type Ground = { project: (lat: number, lon: number) => [number, number]; groundAt: (x: number, z: number) => number };

/** One river from the north, its four arms going south (metres from the garden's middle). */
export const EDEN_RIVER: Stream[] = [
  { width: 15, points: [[60, 760], [20, 560], [70, 390], [20, 250], [-12, 150]] },
  { width: 9, points: [[-12, 150], [-90, 90], [-150, -20], [-270, -130], [-330, -330], [-470, -560]] },
  { width: 8, points: [[-12, 150], [-40, 50], [-28, -60], [-78, -170], [-60, -330], [-130, -620]] },
  { width: 8, points: [[-12, 150], [32, 60], [52, -40], [118, -140], [130, -320], [210, -620]] },
  { width: 9, points: [[-12, 150], [90, 105], [190, 40], [270, -90], [400, -200], [520, -480]] },
];
const curves = (streams: Stream[]) => streams.map((s) => ({ width: s.width, curve: new THREE.CatmullRomCurve3(s.points.map(([e, n]) => new THREE.Vector3(e, 0, -n)), false, "centripetal") }));

/** Metres from the water's edge to a point (below 0: in it). */
export function shoreOf(streams: Stream[]) {
  const spots = curves(streams).flatMap(({ width, curve }) => curve.getSpacedPoints(60).map((p) => [p.x, -p.z, width / 2]));
  return (east: number, north: number) => spots.reduce((least, [e, n, half]) => Math.min(least, Math.hypot(e - east, n - north) - half), Infinity);
}

const hash = (i: number, k: number) => (((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1) + 1) % 1;
/** Slow, uneven light and dark over the land, 0 to 1. */
const patches = (x: number, y: number) => 0.5 + 0.22 * Math.sin(x * 0.019 + 1.7 * Math.sin(y * 0.013)) + 0.17 * Math.sin(y * 0.041 + 1.3 * Math.sin(x * 0.027)) + 0.11 * Math.sin(x * 0.11 + y * 0.083);

/** Grass from over it: tufts light and dark, tiling. */
function turf() {
  const S = 128;
  const sum = new Float32Array(S * S);
  for (let i = 0; i < 2600; i++) {
    const [cx, cy, r, a] = [hash(i, 1) * S, hash(i, 2) * S, 1.2 + 3.2 * hash(i, 3), hash(i, 4) - 0.5];
    for (let y = -Math.ceil(r); y <= r; y++)
      for (let x = -Math.ceil(r); x <= r; x++) {
        const d = Math.hypot(x, y) / r;
        if (d < 1) sum[((Math.floor(cy + y) + S) % S) * S + ((Math.floor(cx + x) + S) % S)] += a * (1 - d);
      }
  }
  const data = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    const k = 200 + 90 * Math.tanh(sum[i] * 0.9);
    data.set([Math.min(255, k * 0.98), Math.min(255, k), Math.min(255, k * 0.86), 255], i * 4);
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** A meadow `radius` metres round a place, with its streams, tufts of grass round a spot `near` metres north of the middle; `ripples`: a tiling normal map for the water. */
export function createMeadow(ctx: Ground, spot: { lat: number; lon: number; radius: number; near: number }, streams: Stream[], ripples: THREE.Texture) {
  const group = new THREE.Group();
  const [ox, oz] = ctx.project(spot.lat, spot.lon);
  const made: { dispose: () => void }[] = [];
  const cloth = turf();
  const green = new THREE.MeshLambertMaterial({ map: cloth, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const shore = streams.length ? shoreOf(streams) : null;
  const [RINGS, ROUND] = [54, 96];
  const p = new Float32Array((RINGS + 1) * ROUND * 3);
  const uv: number[] = [];
  const c: number[] = [];
  const index: number[] = [];
  const [lush, dry, bank] = ["#7d9650", "#b3ae6c", "#647f42"].map((h) => new THREE.Color(h));
  // Greener where a river waters it.
  const thirst = streams.length ? 0.45 : 1;
  const at: Point[] = [];
  for (let i = 0; i <= RINGS; i++)
    for (let j = 0; j < ROUND; j++) {
      const a = (j / ROUND) * Math.PI * 2;
      const r = spot.radius * (i / RINGS) ** 1.25;
      const [e, n] = [Math.cos(a) * r, Math.sin(a) * r];
      at.push([e, n]);
      uv.push(e / 11, n / 11);
      const paint = lush.clone().lerp(dry, 0.75 * thirst * patches(e, n));
      if (shore) paint.lerp(bank, 0.7 * (1 - THREE.MathUtils.smoothstep(shore(e, n), 0, 26)));
      // (Its edge wanders in and out.)
      const edge = 1 - THREE.MathUtils.smoothstep(r / spot.radius + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 7), 0.55, 0.88);
      c.push(paint.r, paint.g, paint.b, 0.94 * edge);
      if (i < RINGS) {
        const [k, m] = [i * ROUND + j, i * ROUND + ((j + 1) % ROUND)];
        index.push(k, k + ROUND, m, m, k + ROUND, m + ROUND);
      }
    }
  const land = new THREE.BufferGeometry();
  land.setAttribute("position", new THREE.BufferAttribute(p, 3));
  land.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  land.setAttribute("color", new THREE.Float32BufferAttribute(c, 4));
  land.setIndex(index);
  const sward = new THREE.Mesh(land, green);
  sward.receiveShadow = true;
  sward.renderOrder = 1;
  group.add(sward);
  made.push(cloth, green, land);

  // Its water: one sheet of ribbons, a little over the grass.
  const ripple = ripples.clone();
  ripple.repeat.set(1, 1);
  ripple.needsUpdate = true;
  const water = new THREE.MeshStandardMaterial({ color: "#1d4c55", roughness: 0.22, metalness: 0.05, normalMap: ripple, normalScale: new THREE.Vector2(0.16, 0.16), transparent: true, opacity: 0.93, depthWrite: false, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const flow = new THREE.BufferGeometry();
  const bed: Point[] = [];
  if (streams.length) {
    const [fuv, fc, fi]: number[][] = [[], [], []];
    for (const { width, curve } of curves(streams)) {
      const N = 90;
      const across = [-1, -0.86, -0.4, 0.4, 0.86, 1];
      const long = curve.getLength();
      for (let i = 0; i <= N; i++) {
        const q = curve.getPointAt(i / N);
        const d = curve.getTangentAt(i / N);
        const w = (width / 2) * (1 + 0.16 * Math.sin(i * 0.7 + width) + 0.1 * Math.sin(i * 0.31));
        across.forEach((s, j) => {
          bed.push([q.x - d.z * s * w, -(q.z + d.x * s * w)]);
          fuv.push((s * w) / 38, ((i / N) * long) / 38 + 0.02 * i * (width % 3));
          const shallow = Math.abs(s) > 0.9 ? 1.5 : Math.abs(s) > 0.8 ? 1.2 : 0.9;
          fc.push(shallow * 0.95, shallow, shallow, Math.abs(s) === 1 ? 0 : 1);
          if (i < N && j < across.length - 1) {
            const k = fuv.length / 2 - 1;
            fi.push(k, k + 1, k + across.length, k + 1, k + across.length + 1, k + across.length);
          }
        });
      }
    }
    flow.setAttribute("position", new THREE.BufferAttribute(new Float32Array(bed.length * 3), 3));
    flow.setAttribute("uv", new THREE.Float32BufferAttribute(fuv, 2));
    flow.setAttribute("color", new THREE.Float32BufferAttribute(fc, 4));
    flow.setIndex(fi);
    const river = new THREE.Mesh(flow, water);
    river.renderOrder = 2;
    group.add(river);
  }
  made.push(ripple, water, flow);

  // Tufts of taller grass and flowers standing in it, where the view is near.
  const TUFTS = 5200;
  const tuft = new THREE.BufferGeometry();
  const blades: number[] = [];
  const sides: number[] = [];
  for (let b = 0; b < 6; b++) {
    const a = b * 1.05 + 0.4 * hash(b, 7);
    const [r, lean, high, w] = [0.05 + 0.1 * hash(b, 8), 0.1 + 0.18 * hash(b, 9), 0.24 + 0.2 * hash(b, 10), 0.03];
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    const [one, two, tip] = [
      [ca * r - sa * w, -0.05, sa * r + ca * w],
      [ca * r + sa * w, -0.05, sa * r - ca * w],
      [ca * (r + lean), high, sa * (r + lean)],
    ];
    // Both faces, each with the light of the ground: as one face seen from
    // both sides, its back took the light from below and was black up close.
    blades.push(...one, ...two, ...tip, ...two, ...one, ...tip);
    for (let k = 0; k < 6; k++) sides.push(0, 1, 0);
  }
  tuft.setAttribute("position", new THREE.Float32BufferAttribute(blades, 3));
  tuft.setAttribute("normal", new THREE.Float32BufferAttribute(sides, 3));
  const blade = new THREE.MeshLambertMaterial();
  const tufts = new THREE.InstancedMesh(tuft, blade, TUFTS);
  tufts.frustumCulled = false;
  tufts.receiveShadow = true;
  const roots: Point[] = [];
  const tint = new THREE.Color();
  const FLOWERS = ["#e9e2cf", "#d9b23c", "#b8463c", "#8a6bb0"];
  for (let i = 0; roots.length < TUFTS; i++) {
    const [a, r] = [i * 2.39996, 115 * Math.sqrt(hash(i, 31))];
    const [e, n] = [Math.cos(a) * r, Math.sin(a) * r + spot.near];
    // (In drifts, and off the water.)
    if (i < TUFTS * 4 && (patches(e * 2.3, n * 2.3) < 0.42 || (shore && shore(e, n) < 0.4))) continue;
    const k = roots.push([e, n]) - 1;
    tufts.setColorAt(k, hash(i, 33) < 0.07 ? tint.set(FLOWERS[Math.floor(hash(Math.round(e / 25), Math.round(n / 25)) * 4)]) : tint.copy(lush).lerp(dry, 0.8 * thirst * hash(i, 34)));
  }
  group.add(tufts);
  made.push(tuft, blade, tufts);
  const put = new THREE.Object3D();
  const standing = Float32Array.from(blades);
  let grown = 1;
  const api = {
    group,
    /** The grass comes up out of the ground (the third day), 0 to 1. */
    grow(k: number) {
      if (k === grown) return;
      grown = k;
      green.opacity = Math.min(1, k * 1.6);
      const b = tuft.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 1; i < b.array.length; i += 3) b.array[i] = -0.3 + (standing[i] + 0.3) * k;
      b.needsUpdate = true;
    },
    /** On the ground as drawn: the finer tiles arrive after it. */
    lay() {
      const lie = (g: THREE.BufferGeometry, points: Point[], over: number) => {
        const q = g.getAttribute("position") as THREE.BufferAttribute;
        points.forEach(([e, n], i) => {
          const [x, z] = [ox + e * METER, oz - n * METER];
          q.setXYZ(i, x, ctx.groundAt(x, z) + over * METER, z);
        });
        q.needsUpdate = true;
        g.computeVertexNormals();
        g.computeBoundingSphere();
      };
      lie(land, at, 0.15);
      if (bed.length) lie(flow, bed, 0.3);
      roots.forEach(([e, n], i) => {
        const [x, z] = [ox + e * METER, oz - n * METER];
        put.position.set(x, ctx.groundAt(x, z) + 0.12 * METER, z);
        put.rotation.y = i;
        put.scale.setScalar(METER * (1 + 1.1 * hash(i, 35)));
        put.updateMatrix();
        tufts.setMatrixAt(i, put.matrix);
      });
      tufts.instanceMatrix.needsUpdate = true;
    },
    /** The water runs. */
    run(seconds: number) {
      ripple.offset.set(0.02 * Math.sin(seconds * 0.3), (-seconds * 0.03) % 1);
    },
    dispose() {
      for (const o of made) o.dispose();
    },
  };
  api.lay();
  return api;
}
