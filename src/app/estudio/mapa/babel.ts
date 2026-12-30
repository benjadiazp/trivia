// Babel (Génesis 11:1-9), one scene a step:
// - `arrival`: families with their flocks come east to a plain in Sinar (11:2).
// - `tower`: bricks moulded, dried and fired for want of stone, pitch for
//   mortar, a city and a tower going up (11:3, 4).
// - `tongues`: they no longer understand one another and the work stops (11:7).
// - `scattered`: they leave in groups, every way, the tower unfinished (11:8, 9).
//
// The tower's shape is not in the Bible: stepped, of fired brick, with
// scaffolds, as the publications draw it («Lecciones que aprendo de la
// Biblia», lección 3). No shrine, no writing, no image on it. It is not the
// Etemenanki of Nabucodonosor's city, some 1,600 years later (towns.json).
// The town the map draws at Babilonia stands back while this is told
// (journeys.json `scene.standing`): these houses are its beginning.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Act } from "./acts";
import { castOf, clamp01, frameAt, loops, manyOf, mix, painted, rnd, smooth, toward, walks } from "./actKit";
import { Builder } from "./buildings";
import type { Subject } from "./cinema";
import { HOLD_WALK } from "./holdWalk";
import type { StoryContext } from "./story";
import { METER } from "./units";

/** The tower's foot, where the map has Babilonia. In metres from it: x east, z north. */
const SPOT: [number, number] = [32.536, 44.421];
/** Trodden bare (sceneLand.ts): the works and the first houses. */
export const BABEL_GROUND: [lat: number, lon: number, metres: number][] = [[...SPOT, 142]];
/** Its steps: half its side, and from what height to what height (metres). */
const TIERS = [{ half: 33, from: 0, to: 9 }, { half: 25, from: 9, to: 17 }, { half: 17.5, from: 17, to: 24 }] as const;
const BRICK = "#99694d";
const PEOPLE = ["townsman", "israelite-man", "babylonian", "porter", "townsman", "israelite-farmer", "babylonian", "israelite-shepherd"];
const WOMEN = ["townswoman", "israelite-woman", "townswoman"];

type Place = [x: number, z: number, y: number];
/** The way up with the bricks: from the yard, up the great ramp, then along the south face of each step. */
const WAY: Place[] = [[-52, -104, 0], [-22, -90, 0], [0, -78, 0], [0, -34, 9], [-3, -29.5, 9], [-23, -28, 9], [4, -28, 17], [13, -21.5, 17], [15, -20, 17], [-9, -20, 24], [-10, -15, 24]];
const lengths = WAY.reduce<number[]>((l, p, i) => (i ? [...l, l[i - 1] + Math.hypot(p[0] - WAY[i - 1][0], p[1] - WAY[i - 1][1])] : [0]), []);
const WHOLE = lengths[lengths.length - 1];
const along = (d: number): Place => {
  let i = 1;
  while (i < WAY.length - 1 && lengths[i] < d) i++;
  const k = clamp01((d - lengths[i - 1]) / (lengths[i] - lengths[i - 1]));
  return [0, 1, 2].map((a) => mix(WAY[i - 1][a], WAY[i][a], k)) as Place;
};

export function createBabel(ctx: StoryContext): Act {
  const group = new THREE.Group();
  const f = frameAt(ctx.project(...SPOT), 0);
  const [ox, oz] = f.xz(0, 0);
  const ground = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  const v = new THREE.Vector3();
  const seen = new THREE.Vector3();
  const brick = ctx.masonry?.() ?? new THREE.MeshLambertMaterial({ vertexColors: true });
  const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
  const ember = new THREE.MeshBasicMaterial({ color: "#ff7a2a" });
  const works = new THREE.Group();
  works.scale.setScalar(METER);
  group.add(works);
  const add = (g: THREE.BufferGeometry, material: THREE.Material) => {
    const m = new THREE.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    works.add(m);
    return m;
  };
  // The builder's metres are x and z south: the frame's north is turned here.
  const solid = (b: Builder) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(b.col, 3));
    g.computeVertexNormals();
    return g;
  };
  /** A box between two points of the frame (x east, z north). */
  const block = (b: Builder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: string) => b.box(Math.min(x0, x1), y0, Math.min(-z0, -z1), Math.max(x0, x1), y1, Math.max(-z0, -z1), hex);

  // --- The tower --------------------------------------------------------------------
  const base = new Builder(11);
  for (const { half, from, to } of TIERS.slice(0, 2)) {
    block(base, -half, from ? from - 0.2 : -4, -half, half, to, half, BRICK);
    // Buttresses, as brick walls of that land have, and a low parapet of courses not yet level.
    for (let i = -4; i <= 4; i++)
      for (const s of [-1, 1]) {
        const c = (i / 4.4) * half;
        block(base, c - 1.3, from ? from : -4, s * half, c + 1.3, to - 0.5, s * (half + 0.7), "#8e6046");
        block(base, s * half, from ? from : -4, c - 1.3, s * (half + 0.7), to - 0.5, c + 1.3, "#8e6046");
      }
  }
  // The great ramp and those along each face: earth and sun-dried brick, steps too low to see.
  const slope = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, wide: number, across: "x" | "z") => {
    const n = 24;
    for (let i = 0; i < n; i++) {
      const [a, c] = [i / n, (i + 1) / n];
      const y = mix(y0, y1, c);
      if (across === "x") block(base, x0 - wide / 2, y0 - 3, mix(z0, z1, a), x0 + wide / 2, y, mix(z0, z1, c), "#b48a58");
      else block(base, mix(x0, x1, a), y0 - 0.2, z0 - wide / 2, mix(x0, x1, c), y, z0 + wide / 2, "#b48a58");
    }
  };
  slope(0, 0, -78, 0, 9, -33, 9, "x");
  slope(-23, 9, -27.6, 4, 17, -27.6, 4.6, "z");
  slope(15, 17, -19.8, -9, 24, -19.8, 4.2, "z");
  add(solid(base), brick);
  // The third step rises as they work: it comes up out of the one under it, its top uneven.
  const top = new Builder(23);
  const last = TIERS[2];
  block(top, -last.half, -3, -last.half, last.half, 5.4, last.half, BRICK);
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 9; j++) {
      const side = (last.half * 2) / 9;
      const [x, z] = [-last.half + i * side, -last.half + j * side];
      const high = 5.4 + 0.5 * Math.floor(3.6 * rnd(i * 9 + j)) * (z < -9 ? 1.05 : 1);
      if (high > 5.5) block(top, x, 5.3, z, x + side, high, z + side, rnd(i + j * 11) < 0.3 ? "#a47354" : BRICK);
    }
  // The next one, only begun: a few courses round its edge, gaps in them.
  for (let i = 0; i < 26; i++) {
    const a = Math.floor(i / 7);
    const k = -10.5 + (i % 7) * 3;
    const h = 7 + 3.4 * rnd(i + 60) * (rnd(i) < 0.25 ? 0.2 : 1);
    const at: [number, number] = a === 0 ? [k, -10.5] : a === 1 ? [k, 9] : a === 2 ? [-10.5, k] : [9, k];
    block(top, at[0], 6.4, at[1], at[0] + (a < 2 ? 3 : 1.6), h, at[1] + (a < 2 ? 1.6 : 3), "#9d6d50");
  }
  const rising = add(solid(top), brick);
  // Scaffolds against the upper steps: poles, ledgers, walks of planks.
  const timber: THREE.BufferGeometry[] = [];
  const pole = (x: number, y0: number, z: number, high: number, n: number) => timber.push(painted(new THREE.CylinderGeometry(0.07, 0.1, high, 5).rotateZ(0.03 * (rnd(n) - 0.5)).translate(x, y0 + high / 2, -z), "#7b5e3f", n));
  const beamX = (x0: number, x1: number, y: number, z: number, deep: number, hex: string) => timber.push(painted(new THREE.BoxGeometry(x1 - x0, 0.09, deep).translate((x0 + x1) / 2, y, -z), hex, x0));
  const beamZ = (z0: number, z1: number, y: number, x: number, deep: number, hex: string) => timber.push(painted(new THREE.BoxGeometry(deep, 0.09, z1 - z0).translate(x, y, -(z0 + z1) / 2), hex, z0));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const c = -16 + i * 4;
      for (const out of [1.1, 2.7]) {
        pole(s * (17.5 + out), 17, c, 10.5 + 1.5 * rnd(i + out), i);
        if (s > 0) pole(c, 17, 17.5 + out, 10.5 + 1.5 * rnd(i + out + 5), i + 9);
      }
    }
    for (const y of [19.2, 21.6, 24]) {
      beamZ(-17, 17, y, s * 19.4, 1.5, "#9b7b52");
      if (s > 0) beamX(-17, 17, y, 19.4, 1.5, "#9b7b52");
    }
  }
  for (let i = 0; i < 6; i++) pole(-11 + i * 4.4, 23, -12.6, 6.5, i + 40);
  beamX(-11.6, 11.6, 27, -12.4, 1.1, "#9b7b52");
  // Poles and ladders left leaning on the first step.
  for (const [x, y] of [[-12, 0], [15, 0], [27, 9]] as const)
    for (const d of [0, 0.7]) timber.push(painted(new THREE.CylinderGeometry(0.06, 0.07, 10.4, 5).rotateX(-0.28).translate(x + d, y + 4.9, (y ? 25 : 33) + 1.6), "#6f5437", x));
  add(mergeGeometries(timber), plain);

  // --- The yard: clay, rows of bricks drying, kilns, pitch ----------------------------
  const YARD = { x: -66, z: -100 };
  const yard = new THREE.Group();
  works.add(yard);
  const KILNS: [number, number][] = [[-92, -86], [-99, -98], [-91, -110]];
  const ground2: { m: THREE.Object3D; x: number; z: number }[] = [];
  /** A thing of the yard, laid on the ground where it stands. */
  const lay = (g: THREE.BufferGeometry, x: number, z: number, material: THREE.Material) => {
    const m = new THREE.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    m.position.set(x, 0, -z);
    yard.add(m);
    ground2.push({ m, x, z });
    return m;
  };
  KILNS.forEach(([x, z], i) => {
    const line = [[0.01, 4.2], [0.9, 4.1], [1.5, 3.2], [2.3, 1.6], [2.7, 0], [2.7, -0.6]].map(([r, y]) => new THREE.Vector2(r, y)).reverse();
    lay(painted(new THREE.LatheGeometry(line, 18), "#a87a52", i), x, z, plain);
    lay(painted(new THREE.TorusGeometry(0.95, 0.28, 6, 14, Math.PI).rotateY(Math.PI / 2).translate(2.45, 0, 0), "#8d6040", i), x, z, plain);
    lay(new THREE.CircleGeometry(0.85, 14, 0, Math.PI).rotateY(Math.PI / 2).translate(2.62, 0, 0), x, z, ember);
  });
  // A pool of pitch and the pots it is carried in.
  lay(painted(new THREE.CylinderGeometry(3.2, 3.2, 0.1, 22).scale(1, 1, 0.7).translate(0, 0.03, 0), "#17120f"), -44, -118, plain);
  lay(painted(new THREE.TorusGeometry(3.2, 0.35, 5, 22).rotateX(Math.PI / 2).scale(1, 0.7, 0.7), "#8f7350"), -44, -118, plain);
  for (let i = 0; i < 9; i++) {
    const pot = [[0.01, 0], [0.18, 0], [0.32, 0.25], [0.3, 0.45], [0.2, 0.56], [0.24, 0.62], [0.17, 0.6], [0.01, 0.52]].map(([r, y]) => new THREE.Vector2(r, y));
    lay(painted(new THREE.LatheGeometry(pot, 12), i % 2 ? "#6d4a33" : "#7e563a", i), -39 + 2.4 * rnd(i), -121 + 7 * rnd(i + 5), plain);
  }
  // Bundles of reeds for the kilns and the courses.
  for (let i = 0; i < 8; i++) lay(painted(new THREE.CylinderGeometry(0.34, 0.4, 2.6, 7).rotateZ(Math.PI / 2).rotateY(0.3 * rnd(i)).translate(0, 0.35 + (i > 4 ? 0.6 : 0), 0), "#b79a58", i), -84 + (i % 5) * 0.2, -92 + (i % 5) * 0.8, plain);
  const BRICKS = 1100;
  const bricks = manyOf(painted(new THREE.BoxGeometry(1, 1, 1), "#ffffff"), plain, BRICKS);
  group.add(bricks.mesh);
  const CLAY = ["#a48660", "#b0926a", "#9b7a55"].map((h) => new THREE.Color(h));
  const FIRED = ["#a65a37", "#b46a43", "#954d2f"].map((h) => new THREE.Color(h));
  const layBricks = () => {
    let n = 0;
    const one = (x: number, y: number, z: number, turn: number, tones: THREE.Color[]) => {
      if (n >= BRICKS) return;
      const [wx, wz] = f.xz(x, z);
      bricks.put(v.set(wx, ground(wx, wz) + (y + 0.07) * METER, wz), 0, turn, 0, 0.36, 0.13, 0.36, tones[n++ % 3]);
    };
    // Drying in rows, and fired ones stacked by the way up.
    for (let i = 0; i < 22; i++) for (let j = 0; j < 26; j++) if (rnd(i * 31 + j) > 0.06) one(-78 + i * 0.62 + (i > 10 ? 1.6 : 0), 0, -112 + j * 0.62 + (j > 12 ? 1.6 : 0), 0.1 * (rnd(i + j) - 0.5), CLAY);
    for (let s = 0; s < 7; s++) for (let i = 0; i < 64; i++) one(-54 + s * 4.2 + (i % 4) * 0.38, Math.floor(i / 16) * 0.135, -97 + (s % 2) * 2.4 + Math.floor((i % 16) / 4) * 0.38, 0, FIRED);
    bricks.done();
  };

  // --- Its first houses ---------------------------------------------------------------
  const HOUSES = Array.from({ length: 34 }, (_, i) => {
    const a = -0.9 + (i / 34) * (Math.PI + 1.8);
    const r = 72 + 62 * rnd(i + 3);
    return { model: `house-mes-m${i % 4}`, x: Math.cos(a) * r, z: Math.sin(a) * r, turn: (i % 4) * 90 + 12 * (rnd(i + 9) - 0.5) };
  });
  // Some still at half their height.
  const half = new Builder(5);
  for (let i = 0; i < 9; i++) {
    const a = -0.6 + (i / 9) * (Math.PI + 1.2);
    const [x, z] = [Math.cos(a) * 62, Math.sin(a) * 60];
    const [w, d, h] = [3.4 + rnd(i), 2.8 + rnd(i + 2), 0.7 + 1.3 * rnd(i + 4)];
    for (const [x0, z0, x1, z1] of [[-w, -d, w, -d + 0.45], [-w, d - 0.45, w, d], [-w, -d, -w + 0.45, d], [w - 0.45, -d, w, -0.6], [w - 0.45, 0.7, w, d]]) block(half, x + x0, -2, z + z0, x + x1, h * (0.7 + 0.5 * rnd(x1 + i)), z + z1, "#b08a5e");
  }
  add(solid(half), brick);

  // --- The people ----------------------------------------------------------------------
  type Man = ReturnType<typeof castOf>["all"][number];
  const put = (o: Man, x: number, z: number, heading: number, high = 0) => {
    const [wx, wz] = f.xz(x, z);
    // On the tower, over its foot; on the ground, on the ground as drawn.
    o.position.set(wx, high > 0.4 ? floor + high * METER : ground(wx, wz) + high * METER, wz);
    o.yaw = f.yaw(heading);
    o.visible = true;
  };
  let floor = 0;
  const CLIMB = 46;
  const TOP = 20;
  const HANDS = 26;
  type Post = { model: string; x: number; z: number; y: number; face: number; clip: string };
  const POSTS: Post[] = [
    // On the third step and the scaffolds, laying bricks.
    ...Array.from({ length: TOP }, (_, i): Post => {
      const side = i % 4;
      const k = -13 + 26 * rnd(i + 70);
      if (side === 3) return { model: PEOPLE[i % 8], x: k * 0.6, z: -7 + 13 * rnd(i + 80), y: 24.2, face: 360 * rnd(i), clip: ["work", "dig", "carry"][i % 3] };
      const y = [19.3, 21.7][i % 2];
      return side === 2 ? { model: PEOPLE[i % 8], x: k, z: 19.2, y, face: 180, clip: "work" } : { model: PEOPLE[i % 8], x: side ? 19.2 : -19.2, z: k, y, face: side ? 270 : 90, clip: "work" };
    }),
    // In the yard: digging clay, moulding, turning the bricks, at the kilns and the pitch.
    ...Array.from({ length: HANDS }, (_, i): Post => {
      const at: [number, number, number, string][] = [[-81, -101 - rnd(i) * 9, 90, "work"], [-61.5, -109 + rnd(i) * 11, 270, "plant"], [-88.5, [-86, -98, -110][i % 3], 270, "work"], [-70.6, -110 + rnd(i + 4) * 12, 90, "work"], [-47 + 5 * rnd(i), -114.5, 180, "dig"], [-50 + 20 * rnd(i + 8), -93.6, 180, "carry"]];
      const [x, z, face, clip] = at[i % 6];
      return { model: i % 5 === 2 ? WOMEN[i % 3] : PEOPLE[(i * 3) % 8], x: x + 0.8 * (rnd(i + 30) - 0.5), z, y: 0, face: face + 30 * (rnd(i + 20) - 0.5), clip };
    }),
  ];
  const site = castOf([...HOUSES.map((h) => h.model), ...Array.from({ length: CLIMB }, (_, i) => PEOPLE[(i * 5) % 8]), ...POSTS.map((p) => p.model)]);
  const baskets = manyOf(
    mergeGeometries([painted(new THREE.CylinderGeometry(0.25, 0.18, 0.24, 12, 2), "#9a7340"), ...[0, 1, 2, 3, 4].map((i) => painted(new THREE.BoxGeometry(0.2, 0.12, 0.2).rotateY(i).translate(0.1 * Math.cos(i * 1.3), 0.13, 0.1 * Math.sin(i * 1.3)), "#a65a37", i))]),
    plain,
    CLIMB
  );
  group.add(baskets.mesh);
  const homes = () => HOUSES.forEach((h, i) => put(site.all[i], h.x, h.z, h.turn));
  /** The builders at second t; `stop`: when each leaves off, none while they work. */
  const build = (t: number, stop: ((i: number) => number) | null) => {
    homes();
    for (let i = 0; i < CLIMB; i++) {
      const o = site.all[HOUSES.length + i];
      const laden = i % 3 !== 2;
      const until = stop ? stop(i) : Infinity;
      const s = Math.min(t, until);
      const d0 = (i / CLIMB) * WHOLE + 3 * rnd(i);
      const d = (((laden ? d0 + 0.95 * s : d0 - 1.15 * s) % WHOLE) + WHOLE) % WHOLE;
      const [x, z, y] = along(d);
      const [x1, z1] = along(Math.min(WHOLE, d + 0.6));
      const [xb, zb] = along(Math.max(0, d - 0.6));
      const heading = toward(xb, zb, x1, z1);
      // Up on one side of the way, down on the other.
      const a = THREE.MathUtils.degToRad(heading);
      const off = laden ? -0.75 : 0.85;
      const stopped = t >= until;
      // Stopped, each turns to the one beside him: neither understands.
      const turn = stopped ? smooth(until, until + 0.8, t) * (i % 2 ? 95 : -95) + (i % 3) * 25 * smooth(until + 2, until + 3, t) : 0;
      put(o, x + Math.cos(a) * off, z - Math.sin(a) * off, (laden ? heading : heading + 180) + turn, y);
      if (stopped) loops(o, ["talk", "point", "look", "talk", "talk"][i % 5], i);
      else walks(o, (laden ? 0.95 : 1.15) * s, s + 1, t, laden ? HOLD_WALK : "walk");
      if (laden) {
        // In his hands, or set down at his feet.
        const down = stopped ? smooth(until + 0.2, until + 0.7, t) : 0;
        const by = mix(0.34, 0.55, down) * METER;
        
        const yaw = stopped ? f.yaw(heading) : o.yaw;
        baskets.put(v.set(o.position.x + Math.sin(yaw) * by, o.position.y + mix(0.94, 0.12, down) * METER, o.position.z + Math.cos(yaw) * by), 0, yaw, 0, 1, 1, 1);
      }
    }
    POSTS.forEach((p, i) => {
      const o = site.all[HOUSES.length + CLIMB + i];
      const until = stop ? stop(i + 50) : Infinity;
      const mate = i % 2 ? POSTS[i - 1] : (POSTS[i + 1] ?? POSTS[i - 1]);
      const near = Math.hypot(mate.x - p.x, mate.z - p.z) < 14;
      const face = t < until ? p.face : p.face + (near ? toward(p.x, p.z, mate.x, mate.z) - p.face : 150) * smooth(until, until + 0.8, t);
      put(o, p.x, p.z, face, p.y);
      loops(o, t < until ? p.clip : ["talk", "look", "point", "talk"][i % 4], i);
    });
  };

  // Families on the road: people, their animals, each a little apart. `d`: how far each is behind the first.
  type Walker = { model: string; d: number; side: number; pace: number };
  const family = (n: number, seed: number): Walker[] =>
    Array.from({ length: n }, (_, i) => {
      const r = rnd(seed * 13 + i);
      const model = i === 0 ? PEOPLE[seed % 8] : i === 1 ? WOMEN[seed % 3] : i === 2 && seed % 2 ? "donkey" : r < 0.2 ? "israelite-child" : r < 0.3 ? "muchacho" : r < 0.46 ? "sheep" : r < 0.56 ? "goat" : r < 0.78 ? PEOPLE[(seed + i * 3) % 8] : WOMEN[(seed + i) % 3];
      return { model, d: i * 1.25 + 0.9 * rnd(seed + i * 7), side: 2.6 * (rnd(seed * 5 + i * 3) - 0.5) * (i ? 1 : 0.2), pace: 0.05 * rnd(i) };
    });
  const ARRIVE = Array.from({ length: 11 }, (_, i) => ({ start: -6 - 13 * Math.floor(i / 3) - 8 * rnd(i), side: ((i % 3) - 1) * 15 + 6 * (rnd(i + 4) - 0.5), who: family(9, i + 2) }));
  const comers = castOf(ARRIVE.flatMap((g) => g.who.map((w) => w.model)));
  const WAYS = 13;
  const LEAVE = Array.from({ length: WAYS * 2 }, (_, i) => {
    // Not through the tower or the yard: from among the houses outward, two groups a way.
    const heading = ((i % WAYS) / WAYS) * 360 + 10 * (rnd(i) - 0.5);
    return { heading, start: 62 + (i >= WAYS ? -26 : 0) + 12 * rnd(i + 5), who: family(8, i + 40), wait: 0 };
  });
  const goers = castOf([...HOUSES.map((h) => h.model), ...LEAVE.flatMap((g) => g.who.map((w) => w.model))]);

  let lastT = 0;
  let drawn: { scene: string; live: boolean } | null = null;
  let clock = 0;
  let foot = NaN;
  let heard = false;
  /** The works laid on the ground as drawn there. */
  const settle = () => {
    const now = [[-33, -33], [33, -33], [33, 33], [-33, 33], [0, 0]].reduce((s, [x, z]) => s + ground(...f.xz(x, z)), 0) / 5;
    works.position.set(ox, now, oz);
    floor = now;
    const sum = now + ground(...f.xz(YARD.x, YARD.z)) + ground(...f.xz(-92, -98));
    if (Math.abs(sum - foot) < 0.02 * METER) return;
    foot = sum;
    for (const { m, x, z } of ground2) m.position.y = (ground(...f.xz(x, z)) - now) / METER;
    layBricks();
  };
  const fume = (rate: (n: number) => number, k: number) => {
    for (const [x, z] of KILNS) {
      const [wx, wz] = f.xz(x, z);
      for (let i = rate(5 * k); i > 0; i--) ctx.emit("smoke", v.set(wx, ground(wx, wz) + 4.4 * METER, wz), 1, 0.5, 1.5);
    }
  };
  return {
    group,
    models: (scene) => [...new Set((scene === "arrival" ? comers : scene === "scattered" ? goers : site).all.map((o) => o.model))],
    at(scene, t, live) {
      const dt = live ? clamp01((t - lastT) / 0.1) * 0.1 : 0;
      lastT = t;
      drawn = { scene, live };
      const rate = (n: number) => Math.floor(n * dt + Math.random());
      const begun = scene !== "arrival";
      works.visible = bricks.mesh.visible = begun;
      if (begun) settle();
      ember.color.set(scene === "tower" ? "#ff7a2a" : scene === "tongues" ? "#8f3a16" : "#1c100a");
      rising.position.y = 17 + (scene === "tower" ? mix(-4.6, 0, smooth(0, 16, t)) : 0);
      if (scene === "arrival") {
        // East across the plain; at the end the first ones have stopped.
        baskets.done();
        let n = 0;
        for (const g of ARRIVE)
          for (const w of g.who) {
            const o = comers.all[n];
            const gone = Math.min(1.15 * t, 34 + 6 * rnd(n) - Math.max(0, g.start + 30) * 0.4);
            put(o, g.start - w.d + gone, g.side + w.side + 2 * Math.sin((g.start - w.d + gone) / 23), gone < 1.15 * t ? 90 + 120 * (rnd(n + 3) - 0.5) : 90 + 8 * Math.cos((g.start + gone) / 23));
            if (gone < 1.15 * t) loops(o, w.model === "sheep" || w.model === "goat" || w.model === "donkey" ? undefined : ["look", undefined, "point", "talk"][n % 4], n);
            else walks(o, gone + n * 0.2, t + 5, t);
            n++;
          }
        if (dt > 0) for (let i = rate(8); i > 0; i--) ctx.emit("dust", comers.all[Math.floor(Math.random() * comers.all.length)].position, 1, 2, 0.1);
        return { list: comers.shown(), night: 0, weather: { mode: "clear", haze: 0.3, wind: 3, windDir: 0 } };
      }
      if (scene === "scattered") {
        baskets.done();
        HOUSES.forEach((h, i) => put(goers.all[i], h.x, h.z, h.turn));
        let n = HOUSES.length;
        for (const g of LEAVE) {
          const a = THREE.MathUtils.degToRad(g.heading);
          for (const w of g.who) {
            const o = goers.all[n];
            const d = g.start - w.d + 1.25 * t;
            const side = w.side + 1.5 * Math.sin(d / 19 + g.heading);
            put(o, Math.sin(a) * d + Math.cos(a) * side, Math.cos(a) * d - Math.sin(a) * side, g.heading);
            walks(o, 1.25 * t + n * 0.2, t + 5, t);
            // (Not through the foot of the tower.)
            o.visible = d > 50;
            n++;
          }
        }
        if (dt > 0) {
          fume(rate, 0.12);
          for (let i = rate(14); i > 0; i--) ctx.emit("dust", goers.all[HOUSES.length + Math.floor(Math.random() * (goers.all.length - HOUSES.length))].position, 1, 2.5, 0.12);
        }
        return { list: goers.shown(), night: 0, weather: { mode: "clear", haze: 0.45, wind: 5, windDir: 0.5 } };
      }
      build(t, scene === "tongues" ? (i) => 1.5 + 5 * rnd(i + 500) : null);
      baskets.done();
      if (dt > 0) {
        fume(rate, scene === "tower" ? 1 : 1 - 0.8 * smooth(0, 10, t));
        if (scene === "tongues" && t > 2.4 && !heard) {
          heard = true;
          ctx.sound("crowd", 0.5);
        }
      }
      return { list: site.shown(), night: 0, weather: { mode: "clear", haze: 0.35, wind: 3, windDir: 0.5 } };
    },
    afloat() {
      const now = performance.now() / 1000;
      const dt = Math.min(0.1, now - clock);
      clock = now;
      if (!drawn?.live || drawn.scene !== "tower") return;
      fume((n) => Math.floor(n * dt + Math.random()), 1);
      ctx.requestRender();
    },
    subject(ref, scene): Subject | null {
      const spot = (x: number, z: number, high: number, heading: number): Subject => () => {
        const [wx, wz] = f.xz(x, z);
        return { pos: seen.set(wx, ground(wx, wz) + high * METER, wz), yaw: f.yaw(heading) };
      };
      if (ref === "@tower") return spot(0, 0, 0, 180);
      if (ref === "@stageLead") return spot(YARD.x, YARD.z, 0, 0);
      if (ref === "@stage") return spot(0, -48, 0, 0);
      if (ref === "@people")
        return scene === "arrival"
          ? (t) => {
              const [wx, wz] = f.xz(-14 + 1.05 * t, 0);
              return { pos: seen.set(wx, ground(wx, wz), wz), yaw: f.yaw(90) };
            }
          : scene === "scattered"
            ? (t) => {
                const g = LEAVE[Math.round(WAYS * 0.56)];
                const a = THREE.MathUtils.degToRad(g.heading);
                const d = g.start + 1.25 * t - 4;
                const [wx, wz] = f.xz(Math.sin(a) * d, Math.cos(a) * d);
                return { pos: seen.set(wx, ground(wx, wz), wz), yaw: f.yaw(g.heading) };
              }
            : spot(0, -48, 6, 0);
      return null;
    },
    clear() {
      drawn = null;
      heard = false;
    },
    dispose() {
      group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      bricks.mesh.dispose();
      baskets.mesh.dispose();
      for (const m of [brick, plain, ember]) m.dispose();
    },
  };
}
