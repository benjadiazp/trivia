// Pablo's shipwreck as it happens (Hechos 27:39-44), off the beach where the
// step «Naufragio en Malta» has its fire (tableaux.json `malta`: the same
// spot, the same frame of metres).
//
// `aground`: at daybreak the ship runs for the beach under her foresail (the
// anchors cut, 27:40) and strikes a bank washed by the sea on both sides: her
// bow sticks, and the waves break up her stern (27:41). `ashore`: the officer
// has those who can swim go first and the others behind on planks and pieces
// of the ship, and all 276 come out safe (27:43, 44). `wreck`: what is left
// of her, for the step after. The soldiers' plan (27:42) is told, not shown.
//
// The hull is the map's own merchant ship, its file cut in two where the
// stern gives way: the fore part stays on the bank, the after part opens
// along the keel, one side falling away and the other settling. Its planks
// and her cargo's spars float in to the beach on the waves as drawn.
import * as THREE from "three";
import type { Act } from "./acts";
import { castOf, clamp01, frameAt, loops, manyOf, mix, painted, rnd, smooth, toward, walks } from "./actKit";
import type { Subject } from "./cinema";
import { createMaltaShore } from "./maltaShore";
import { TABLEAUX } from "./tableau";
import type { StoryContext } from "./story";
import { METER } from "./units";
import { deckAt, WAIST } from "./voyage";
import { drawnSea, layOnWaves, SHIP_DRAFT, setSeaWeather, waterCuts, type HullCut } from "./water";

/** Where she strikes, in the frame of the beach: x, z, and the way her bow points (as `malta` has her). */
const SHIP = { x: -13, z: 78, face: 205, deep: 2.6, bow: 0.075, side: 0.1 };
/** She strikes; her stern starts to go; it has gone. */
const HIT = 5.5;
const GIVES = 7.6;
const GONE = 15;
/** Seconds between the start of `aground` and that of `ashore`, for what drifts. */
const LATER = 26;
/** Where the wind drives the sea: onto the beach (radians, 0 east, π/2 south). */
const BLOWS = 2.36;
/** Where the after part breaks off (metres from her middle, toward the bow), and how ragged. */
const cutAt = (x: number, y: number) => -6 + 0.8 * Math.sin(y * 2.1 + x) + 0.55 * Math.sin(y * 5.3 + x * 1.7);
// Half her breadth there at each height over the keel (voyage.ts GIRTHS, at -4.2).
const GIRTH: [number, number][] = [[0.05, 0.3], [0.8, 1.8], [1.2, 2.6], [1.6, 3], [2, 3.25], [2.4, 3.45], [2.8, 3.6], [3.2, 3.75], [4.05, 3.75]];

// How the ship lies in its file: her keel 17.75° off the z axis and 0.2 m off
// the middle; her mainsail's yard (webgpu/sway.ts fillSails, as whose shader
// she is drawn everywhere else).
const TURN = 17.75 * (Math.PI / 180);

type Swimmer = { model: string; plank: boolean; from: [along: number, across: number]; t0: number; land: number; end: [x: number, z: number]; clip?: string; face: number };
/** Who comes ashore, in the order they jump: swimmers first, the rest behind on planks (27:43, 44). `t0`: when they go over the side, in the seconds of `ashore`. */
const SWIMMERS: Swimmer[] = (() => {
  const models = ["sailor", "greek-man", "sailor", "israelite-fisherman", "sailor", "roman-citizen", "sailor", "merchant", "porter", "sailor", "greek-man", "townsman"];
  const list: Swimmer[] = [];
  const add = (model: string, plank: boolean, t0: number, n: number, clip?: string) => {
    const land = -24 + 26 * rnd(n + 3);
    list.push({ model, plank, t0, from: [4.5 + 5 * rnd(n), n % 2 ? 3.1 : -3.1], land, end: [land * 0.8 + 3 * (rnd(n + 9) - 0.5), -4 - 7 * rnd(n + 5)], clip, face: rnd(n + 2) < 0.6 ? 20 - 50 * rnd(n + 8) : 180 + 60 * rnd(n + 8) });
  };
  const after = ["kneel", undefined, "look", "kneel", undefined, "talk", "pray", "kneel"];
  for (let i = 0; i < 16; i++) add(models[i % models.length], false, -21 + i * 1.15, i * 7 + 1, after[i % after.length]);
  add("lucas", false, -10.5, 301, "look");
  add("aristarco", true, -8.5, 302, "pray");
  add("pablo", true, -9.6, 303, "pray");
  for (let i = 0; i < 20; i++) add(i % 5 === 3 ? "soldier-rome" : models[(i * 5 + 2) % models.length], true, -9 + i * 0.95, i * 11 + 400, after[(i + 3) % after.length]);
  return list;
})();
/** Aboard as she strikes: along, across (metres), and where they look. */
const ABOARD: { model: string; at: [number, number]; face: number; clip?: string }[] = [
  { model: "pablo", at: [3.6, 1.1], face: 0 },
  { model: "lucas", at: [2.9, 2], face: 10 },
  { model: "aristarco", at: [2.5, -0.4], face: -8 },
  { model: "centurion", at: [5.6, -1.2], face: 0, clip: "point" },
  { model: "sailor", at: [8.8, 0.9], face: 0, clip: "point" },
  { model: "sailor", at: [8.2, -1.1], face: 15 },
  ...Array.from({ length: 16 }, (_, i) => ({ model: ["soldier-rome", "greek-man", "sailor", "merchant", "israelite-fisherman", "roman-citizen", "porter", "sailor"][i % 8], at: [-4.4 + (i % 8) * 1.25 + rnd(i) * 0.5, (i < 8 ? 2.5 : -2.4) + (rnd(i + 20) - 0.5) * 0.8] as [number, number], face: (rnd(i + 40) - 0.5) * 70 })),
];
/** Who is still aboard as `ashore` begins: the officer sending them over the side, a soldier with him. */
const LAST: { model: string; at: [number, number]; face: number; clip?: string }[] = [
  { model: "centurion", at: [6.2, 1.5], face: 35, clip: "point" },
  { model: "soldier-rome", at: [4.6, 0.6], face: 30 },
  { model: "soldier-rome", at: [3.4, -1.4], face: -30 },
];
const JUMP = 1;
const SWIM = 1.25;
const WADE = 1.15;

export function createWreck(ctx: StoryContext): Act {
  const group = new THREE.Group();
  const f = frameAt(ctx.project(TABLEAUX.malta.at[0], TABLEAUX.malta.at[1]), TABLEAUX.malta.facing);
  const ground = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  const sea = (x: number, z: number) => (drawnSea.heightAt?.(x, z) ?? 0) * METER;
  const wood = new THREE.MeshLambertMaterial({ vertexColors: true });
  const v = new THREE.Vector3();
  const seen = new THREE.Vector3();

  // --- The hull, in pieces -------------------------------------------------------
  const hull = new THREE.Group();
  hull.rotation.order = "YXZ";
  hull.scale.setScalar(METER);
  const sides = [new THREE.Group(), new THREE.Group()];
  hull.add(...sides);
  group.add(hull);
  const rigging = new THREE.Group();
  hull.add(rigging);
  const made: THREE.BufferGeometry[] = [];
  const skins: THREE.Material[] = [];
  let asked = false;
  let ready = false;
  /** Cuts the ship's file in pieces: the fore part, the two sides of the stern, and the ropes that ran aft from the mast. */
  const cut = (parts: { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 }[]) => {
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (const part of parts) {
      const from = part.geometry.getAttribute("position");
      const fromN = part.geometry.getAttribute("normal");
      const turn = new THREE.Matrix3().getNormalMatrix(part.local);
      const at = new Float32Array(from.count * 3);
      const facing = new Float32Array(from.count * 3);
      const [s, c] = [Math.sin(-TURN), Math.cos(-TURN)];
      for (let i = 0; i < from.count; i++) {
        p.fromBufferAttribute(from, i).applyMatrix4(part.local);
        n.fromBufferAttribute(fromN, i).applyMatrix3(turn).normalize();
        // The mainsail hauled up to its yard, as at `malta`; the foresail filled.
        const along = p.x / 7.7;
        const up = (p.y - 5.9) / 9.8;
        const off = p.z - (p.x * 0.34 + 0.55);
        const cloth = off > (Math.abs(along) > 0.3 ? -2.6 : -0.2) && off < 2.9 && Math.abs(along) < 1.06 && up > -0.06 && up < 1 && (off > 0.62 || Math.hypot(p.x, p.z - 0.2) > 0.6);
        if (cloth) {
          const fold = Math.sin(along * 23) * 0.25 + Math.sin(along * 9 + 1) * 0.25 + 0.75;
          p.set(p.x, 15.7 - (1 - up) * (fold * 0.55 + 0.55), p.z - (off - Math.max(off, 0.3)) + Math.sin((1 - up) * 9) * 0.22 * fold);
        }
        at.set([p.x * c - p.z * s - 0.2, p.y, p.x * s + p.z * c], i * 3);
        facing.set([n.x * c - n.z * s, n.y, n.x * s + n.z * c], i * 3);
      }
      const position = new THREE.BufferAttribute(at, 3);
      const normal = new THREE.BufferAttribute(facing, 3);
      const index = part.geometry.index;
      const count = index ? index.count : from.count;
      const lists: number[][] = [[], [], [], []];
      for (let i = 0; i < count; i += 3) {
        const [a, b, d] = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
        const [x, y, z] = [0, 1, 2].map((k) => (at[a * 3 + k] + at[b * 3 + k] + at[d * 3 + k]) / 3);
        const aft = z < cutAt(x, y);
        lists[!aft ? 0 : y > 7.2 ? 3 : x + 0.35 * Math.sin(z * 3) > 0 ? 1 : 2].push(a, b, d);
      }
      const skin = part.material.clone();
      skin.side = THREE.DoubleSide;
      skins.push(skin);
      lists.forEach((list, i) => {
        if (!list.length) return;
        const g = new THREE.BufferGeometry();
        for (const [name, attribute] of Object.entries(part.geometry.attributes)) if (name !== "position" && name !== "normal") g.setAttribute(name, attribute);
        g.setAttribute("position", position);
        g.setAttribute("normal", normal);
        g.setIndex(list);
        made.push(g);
        const mesh = new THREE.Mesh(g, skin);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        (i === 0 ? hull : i === 3 ? rigging : sides[i - 1]).add(mesh);
      });
    }
    ready = true;
    ctx.requestRender();
  };
  const ask = () => {
    if (asked) return;
    asked = true;
    void ctx.modelParts?.("merchant-ship", 0).then(cut, () => {});
  };
  // What shows where she broke: her ribs, the ends of her planks, and the dark of the hold behind them.
  const half = (y: number) => {
    let i = 1;
    while (i < GIRTH.length - 1 && GIRTH[i][0] < y) i++;
    const [a, b] = [GIRTH[i - 1], GIRTH[i]];
    return mix(a[1], b[1], clamp01((y - a[0]) / (b[0] - a[0])));
  };
  const broken = new THREE.Group();
  hull.add(broken);
  {
    // (Under the deck only: up to her rail it stood across the deck, a black slab.)
    const inside = GIRTH.filter(([y]) => y < WAIST - 0.1);
    const shape = new THREE.Shape([...inside.map(([y, w]) => new THREE.Vector2(w - 0.16, y)), ...[...inside].reverse().map(([y, w]) => new THREE.Vector2(0.16 - w, y))]);
    const hold = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: "#0d0906", side: THREE.DoubleSide }));
    hold.position.z = -3.4;
    broken.add(hold);
    const bits: THREE.BufferGeometry[] = [];
    // Ribs: each half a curve down to the keel.
    for (const [z, top] of [[-6.6, 3], [-5.7, 3.7], [-4.8, 4]] as const)
      for (const s of [-1, 1]) {
        const points = GIRTH.filter(([y]) => y <= top + (s > 0 ? 0 : 0.5)).map(([y, w]) => new THREE.Vector3(s * (w - 0.14), y, z));
        bits.push(painted(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 14, 0.11, 5), "#5d4228", z));
      }
    // Plank ends, each torn at its own length.
    for (let i = 0; i < 34; i++) {
      const y = 0.7 + (i >> 1) * 0.2;
      const s = i % 2 ? 1 : -1;
      const long = 0.7 + 2 * rnd(i);
      const g = new THREE.BoxGeometry(0.07, 0.17, long);
      g.rotateY(s * 0.12 * (rnd(i + 50) - 0.2)).rotateX(0.16 * (rnd(i + 70) - 0.6));
      bits.push(painted(g.translate(s * (half(y) - 0.02), y, -5.2 - long / 2), i % 3 ? "#6b4d30" : "#82613e", i));
    }
    for (let i = 0; i < 9; i++) {
      const long = 0.8 + 1.7 * rnd(i + 90);
      bits.push(painted(new THREE.BoxGeometry(0.24, 0.06, long).rotateX(-0.12 * rnd(i + 8)).translate(-2.8 + i * 0.7, 3.3, -5 - long / 2), "#8b6b47", i));
    }
    for (const g of bits) {
      const mesh = new THREE.Mesh(g, wood);
      mesh.castShadow = mesh.receiveShadow = true;
      broken.add(mesh);
      made.push(g);
    }
    made.push(hold.geometry);
    skins.push(hold.material);
  }
  // The bank she struck: sand under the waves, awash at its top (27:41).
  const bank = (() => {
    const g = new THREE.SphereGeometry(1, 120, 48, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = g.getAttribute("position");
    // Dry sand at its top, wet below, and the colour of the deep water under that:
    // in the trough of a wave, or where her hull cuts the sea, it has no edge.
    const colours = new Float32Array(p.count * 3);
    const [deep, wet, sand] = ["#1d3234", "#57503e", "#8c7a59"].map((h) => new THREE.Color(h));
    const tone = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = 1 + 0.12 * Math.sin(Math.atan2(z, x) * 3 + 1) + 0.07 * Math.sin(Math.atan2(z, x) * 7);
      const [bx, bz] = [x * 21 * k, z * 7 * k];
      // Uneven, and rippled by the sea.
      const by = y * 2.6 - 2.47 + 0.09 * Math.sin(bx * 0.9 + 1.4 * Math.sin(bz * 0.7)) + 0.06 * Math.sin(bz * 1.7 - bx * 0.6) + 0.02 * Math.sin(bz * 7 + 1.5 * Math.sin(bx * 1.3));
      p.setXYZ(i, bx, by, bz);
      const grit = 0.1 * Math.sin(bx * 2.1 + bz * 3.7) * Math.sin(bx * 0.7 - bz * 1.9);
      tone.copy(deep).lerp(wet, smooth(-1, -0.25, by + grit)).lerp(sand, 0.8 * smooth(-0.05, 0.22, by + grit)).toArray(colours, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, wood);
    mesh.scale.setScalar(METER);
    mesh.receiveShadow = true;
    group.add(mesh);
    made.push(mesh.geometry);
    return mesh;
  })();

  // --- What floats: planks, spars, a few of her jars -------------------------------
  const PLANKS = 46;
  const planks = manyOf(painted(new THREE.BoxGeometry(1, 1, 1, 1, 1, 4), "#ffffff"), wood, PLANKS + SWIMMERS.length);
  const spars = manyOf(painted(new THREE.CylinderGeometry(0.5, 0.5, 1, 9).rotateX(Math.PI / 2), "#ffffff"), wood, 6);
  group.add(planks.mesh, spars.mesh);
  const TONES = ["#7a5a39", "#8f6d47", "#694b2f", "#a07d54"].map((h) => new THREE.Color(h));

  // --- Where things are ------------------------------------------------------------
  const yaw = f.yaw(SHIP.face);
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  const [hx, hz] = f.xz(SHIP.x, SHIP.z);
  /** Seconds since the start of `aground`, in any scene. */
  const clockOf = (scene: string, t: number) => (scene === "aground" ? t : scene === "ashore" ? LATER + t : LATER + 40 + t);
  /** How far she still has to go (metres) before she strikes. */
  const short = (at: number) => 26 * Math.max(0, 1 - at / HIT) ** 1.08;
  const lie = (at: number) => {
    const back = short(at);
    const [x, z] = [hx - sin * back * METER, hz - cos * back * METER];
    const ride = layOnWaves(x, z, yaw, 13.5, 3.4);
    // Fast by the bow; each wave still works her, less as she settles.
    const fast = smooth(HIT - 0.25, HIT + 0.9, at);
    const jolt = at > HIT ? Math.exp(-(at - HIT) * 2.1) * Math.sin((at - HIT) * 9) : 0;
    const work = 0.35 + 0.65 * Math.exp(-Math.max(0, at - GONE) / 8);
    hull.position.set(x, mix(ride.y - SHIP_DRAFT, -SHIP.deep, fast) * METER, z);
    hull.rotation.set(
      mix(-Math.atan(ride.bow), -Math.atan(SHIP.bow) + 0.014 * work * Math.sin(at * 1.9), fast) + 0.05 * jolt,
      yaw,
      mix(Math.atan(ride.side), Math.atan(SHIP.side) + 0.024 * work * Math.sin(at * 1.3), fast) + 0.03 * jolt
    );
    // The after part: it works against the rest, opens along the keel, and goes.
    const loose = smooth(HIT + 0.3, GIVES + 1.5, at) * 0.03;
    const shake = Math.sin(at * 2.3) * loose;
    const fall = smooth(GIVES, GIVES + 5.2, at);
    const sink = smooth(GIVES + 1.4, GONE, at);
    const last = smooth(GONE, LATER + 34, at);
    const [port, starboard] = sides;
    // The port side falls out over the water and goes under: awash, its pale
    // strake with the jagged cut beside it looked like a ribbon of foam.
    port.position.set(0.4 * fall + 2.6 * sink, -3.4 * sink - 0.9 * last, -0.9 * fall - 1.6 * sink - 1.5 * last);
    port.rotation.set(-0.05 * fall + shake, 0.05 * fall + 0.12 * sink, -0.32 * fall - 0.42 * sink + 0.03 * Math.sin(at * 1.7) * sink);
    // The other settles by the stern, still hanging on by the keel.
    starboard.position.set(-0.3 * fall - 0.5 * sink, -0.35 * fall - 1.1 * sink - 0.8 * last, -0.25 * fall - 0.75 * sink);
    starboard.rotation.set(0.03 * fall + 0.09 * sink + shake * 0.7 + 0.016 * Math.sin(at * 1.9 + 1) * sink, -0.03 * fall, 0.05 * fall + 0.16 * sink + 0.05 * last);
    rigging.visible = at < GIVES + 0.4;
    broken.visible = at > GIVES + 0.5;
    hull.updateMatrixWorld(true);
    // In the bank's lee nothing of it shows but the breakers.
    bank.position.set(hx + sin * 12 * METER, 0, hz + cos * 12 * METER);
    bank.rotation.y = yaw;
  };
  /** A point of the ship (metres: along, across, over the keel) in the world, as she lies now. */
  const aboard = (along: number, across: number, up: number, out: THREE.Vector3) => out.set(across, up, along).applyMatrix4(hull.matrixWorld);

  // The beach itself.
  const rock = ctx.rock?.() ?? wood;
  // (`edge` is below: asked for only once the scene is laid.)
  const shore = createMaltaShore({ frame: f, ground, edge: (x) => edge(x), rock, wood });
  group.add(shore.group);

  // The water's edge, column by column of the frame: the ground comes in finer as one looks at it.
  let edgeAt = 0;
  const edges = new Map<number, number>();
  const edge = (x: number) => {
    const now = performance.now();
    if (now - edgeAt > 700) {
      edgeAt = now;
      edges.clear();
    }
    const key = Math.round(x / 3) * 3;
    let z = edges.get(key);
    if (z === undefined) {
      z = 8;
      while (z < 70 && ground(...f.xz(key, z)) > 0.1 * METER) z += 1;
      edges.set(key, z);
    }
    return z;
  };

  /** Where a plank is `at` seconds in: torn off, thrown, then in on the waves to the edge of the beach. */
  const drift = (i: number, at: number) => {
    const t0 = GIVES - 0.4 + 8.5 * rnd(i + 200) ** 1.3;
    const age = at - t0;
    if (age < 0) return null;
    const [along, across, up] = [-7 - 7 * rnd(i + 210), (rnd(i + 220) - 0.5) * 7, 1.6 + 3 * rnd(i + 230)];
    const throwT = 0.9;
    const k = Math.min(age, throwT);
    // In the frame: from the ship toward the beach, spreading.
    const a = THREE.MathUtils.degToRad(SHIP.face);
    const x0 = SHIP.x + Math.sin(a) * along - Math.cos(a) * across;
    const z0 = SHIP.z + Math.cos(a) * along + Math.sin(a) * across;
    const out = (across > 0 ? 1 : -1) * (1.5 + 2.5 * rnd(i + 240)) * k;
    const swim = Math.max(0, age - throwT) * (0.75 + 0.6 * rnd(i + 250));
    const x1 = x0 - Math.cos(a) * out + (rnd(i + 260) - 0.45) * 0.55 * swim;
    const z1 = Math.max(edge(x1) + 0.5 - 2.5 * rnd(i + 265), z0 + Math.sin(a) * out - swim);
    const falls = up - 2 + 3 * k - 4.9 * k * k;
    return { x: x1, z: z1, age, lift: age < throwT ? Math.max(0, falls) : 0, spin: age < throwT ? k * 4 * (rnd(i) - 0.5) : 0 };
  };
  const float = (at: number, live: boolean) => {
    for (let i = 0; i < PLANKS + 5; i++) {
      const d = drift(i, at);
      if (!d) continue;
      const [x, z] = f.xz(d.x, d.z);
      const y = sea(x, z);
      const stands = ground(x, z);
      const heading = rnd(i + 270) * 6.3 + 0.25 * Math.sin(at * 0.5 + i) + d.spin;
      const long = 1.3 + 2.4 * rnd(i + 280);
      const slope = (sea(x + Math.sin(heading) * METER, z + Math.cos(heading) * METER) - y) / METER;
      v.set(x, Math.max(stands + 0.05 * METER, y + 0.04 * METER) + d.lift * METER, z);
      const dry = stands > y;
      if (i < PLANKS) planks.put(v, d.spin - (dry ? 0 : Math.atan(slope)), heading, dry ? 0 : 0.12 * Math.sin(at * 1.4 + i), 0.18 + 0.2 * rnd(i + 290), 0.06, long, TONES[i % 4]);
      else spars.put(v, d.spin - Math.atan(slope), heading, 0, 0.2, 0.2, long * 1.6, TONES[1]);
      if (live && d.age > 0.75 && d.age < 0.95 && Math.random() < 0.5) ctx.emit("splash", v, 2, 1, 1);
    }
  };

  // --- The people --------------------------------------------------------------------
  const onDeck = castOf(ABOARD.map((p) => p.model));
  const landing = castOf([...SWIMMERS.map((p) => p.model), ...LAST.map((p) => p.model)]);
  const nobody = castOf([]);
  // The brush behind the beach goes with whoever is there (story.ts puts it with the tableau's own people, around the fire).
  for (const cast of [onDeck, landing, nobody]) cast.all.push(...shore.brush);
  const standAboard = (o: (typeof onDeck.all)[number], along: number, across: number, face: number, clip: string | undefined, n: number, at: number) => {
    aboard(along, across, deckAt(along), o.position);
    o.yaw = yaw - THREE.MathUtils.degToRad(face);
    o.ride = true;
    // Thrown forward as she strikes, then braced against her working.
    const thrown = at > HIT - 0.05 ? Math.exp(-Math.max(0, at - HIT - 0.15) * 1.6) * smooth(HIT - 0.05, HIT + 0.15, at) : 0;
    o.tilt = [hull.rotation.x * 0.4 + 0.42 * thrown * (0.7 + 0.5 * rnd(n)), hull.rotation.z * 0.4];
    loops(o, thrown > 0.15 ? undefined : clip, n);
    o.visible = ready;
  };
  /** One of those coming ashore at second t of the scene. */
  const come = (i: number, t: number, live: boolean) => {
    const p = SWIMMERS[i];
    const o = landing.all[i];
    const s = t - p.t0;
    o.visible = s > -40 && ready;
    o.tilt = undefined;
    o.ride = undefined;
    if (s < 0) return standAboard(o, p.from[0] - 0.6 * Math.min(4, -s * 0.8), p.from[1] * 0.72, p.from[1] > 0 ? 70 : -70, undefined, i, LATER + t);
    aboard(p.from[0], p.from[1], deckAt(p.from[0]), v);
    // Into the frame of the beach.
    const a = THREE.MathUtils.degToRad(SHIP.face);
    const out = p.from[1] > 0 ? 1 : -1;
    const x0 = SHIP.x + Math.sin(a) * p.from[0] - Math.cos(a) * p.from[1];
    const z0 = SHIP.z + Math.cos(a) * p.from[0] + Math.sin(a) * p.from[1];
    const [wx, wz] = [x0 - Math.cos(a) * out * 2.2, z0 + Math.sin(a) * out * 2.2];
    if (s < JUMP) {
      const k = s / JUMP;
      const [x, z] = f.xz(mix(x0, wx, k), mix(z0, wz, k));
      const y = sea(x, z);
      o.position.set(x, mix(v.y, y - 1.1 * METER, k * k) + 0.9 * 4 * k * (1 - k) * METER * 0.6, z);
      o.yaw = yaw + (out * Math.PI) / 2;
      o.tilt = [0.25 * k, 0];
      o.ride = true;
      o.clip = undefined;
      if (live && k > 0.86) ctx.emit("splash", v.set(x, y, z), 10, 1.1, 1.7);
      return;
    }
    // Swimming to the edge of the beach, then up it on foot.
    const shore = edge(p.land);
    const swim = Math.hypot(p.land - wx, shore - wz);
    const walk = Math.hypot(p.end[0] - p.land, p.end[1]);
    const done = s - JUMP;
    const swum = Math.min(swim, done * SWIM);
    const walked = Math.min(walk, Math.max(0, done - swim / SWIM) * WADE);
    const k = swum / swim;
    const w = walked / walk;
    const inWater = swum < swim;
    const [fx, fz] = inWater ? [mix(wx, p.land, k), mix(wz, shore, k)] : [mix(p.land, p.end[0], w), mix(shore, shore + p.end[1], w)];
    const heading = inWater ? toward(wx, wz, p.land, shore) : walked < walk ? toward(p.land, 0, p.end[0], p.end[1]) : p.face;
    const [x, z] = f.xz(fx, fz);
    const level = sea(x, z);
    const bed = ground(x, z);
    const deep = (level - bed) / METER;
    // Laid out on the water while it is deep, on their feet as it shallows.
    const laid = smooth(0.95, 1.6, deep) * (p.plank ? 1.12 : 1);
    const head = level + (0.3 + 0.05 * Math.sin(t * 3 + i)) * METER - 1.72 * Math.cos(laid) * METER;
    o.yaw = f.yaw(heading) + (inWater ? 0.12 * Math.sin(t * 1.1 + i * 2) : 0);
    if (laid > 0.02) {
      // Placed by the feet: those trail behind the head.
      o.position.set(x - Math.sin(o.yaw) * Math.sin(laid) * 0.9 * METER, Math.max(bed, head), z - Math.cos(o.yaw) * Math.sin(laid) * 0.9 * METER);
      o.tilt = [laid, 0.1 * Math.sin(t * 2.2 + i)];
      o.ride = true;
      loops(o, p.plank ? "carry" : "walk", i);
      if (p.plank) {
        const by = 0.95 * Math.sin(laid) + 0.25;
        v.set(x + Math.sin(o.yaw) * by * METER, 0, z + Math.cos(o.yaw) * by * METER);
        v.y = Math.max(sea(v.x, v.z) + 0.1 * METER, ground(v.x, v.z));
        planks.put(v, -0.08, o.yaw + (rnd(i) - 0.5) * 0.4 + (i % 3 ? 0 : 1.4), 0.06 * Math.sin(t * 2 + i), 0.42, 0.08, 1.7 + 0.8 * rnd(i + 4), TONES[(i + 1) % 4]);
      }
      if (live && Math.random() < 0.16) ctx.emit("splash", v.set(x + Math.sin(o.yaw) * 0.5 * METER, level, z + Math.cos(o.yaw) * 0.5 * METER), 1, 0.7, 0.8);
      return;
    }
    o.position.set(x, bed, z);
    if (walked < walk) {
      walks(o, swum + walked, done, t);
      // Spent: bent forward up the beach.
      o.tilt = [0.16, 0];
      if (live && deep > 0.05 && Math.random() < 0.2) ctx.emit("splash", v.set(x, level, z), 1, 0.6, 0.7);
    } else loops(o, p.clip, i);
  };

  const cutHull: HullCut = { x: 0, z: 0, yaw: 0, halfLength: 0, halfWidth: 0, top: 0, gunwale: 0, bow: 0, side: 0 };
  let lastT = 0;
  let heard = "";
  let drawn: { scene: string; t: number } | null = null;
  const lay: Act["at"] = (scene, t, live) => {
    drawn = { scene, t };
    ask();
    shore.lay();
    const at = clockOf(scene, t);
    const dt = live ? Math.min(0.1, Math.max(0, t - lastT)) : 0;
    lastT = t;
    const rate = (n: number) => Math.floor(n * dt + Math.random());
    lie(at);
    hull.visible = ready;
    // Dry inside while she holds; once she has broken, only as far aft as her planks go.
    const whole = at < GIVES + 1;
    const middle = whole ? 0 : 4.5;
    const long = whole ? 13.5 : 8.8;
    const rise = -Math.tan(hull.rotation.x);
    Object.assign(cutHull, {
      x: hull.position.x + sin * middle * METER,
      z: hull.position.z + cos * middle * METER,
      yaw,
      halfLength: long * METER,
      halfWidth: 3.4 * METER,
      top: hull.position.y + (SHIP_DRAFT - 0.3 + rise * middle) * METER,
      gunwale: hull.position.y + (SHIP_DRAFT + 1 + rise * middle) * METER,
      bow: rise,
      side: Math.tan(hull.rotation.z),
    });
    waterCuts.hulls = ready ? [cutHull] : [];
    float(at, live);
    let list = nobody;
    if (scene === "aground") {
      list = onDeck;
      ABOARD.forEach((p, i) => standAboard(onDeck.all[i], p.at[0], p.at[1], p.face, p.clip, i, at));
    } else if (scene === "ashore") {
      list = landing;
      SWIMMERS.forEach((_, i) => come(i, t, live));
      // The officer goes last but for his two men, and all three stay in sight of the beach.
      LAST.forEach((p, i) => standAboard(landing.all[SWIMMERS.length + i], p.at[0], p.at[1], p.face, p.clip, i, at));
    }
    planks.done();
    spars.done();
    if (dt > 0) {
      // The seas on her stern, over the bank at her bow, and up the beach.
      const breaks = at < HIT ? 0.25 : 1;
      for (let i = rate(150 * breaks); i > 0; i--) {
        aboard(-15 + 9 * Math.random(), (Math.random() < 0.5 ? -1 : 1) * (2.4 + 2 * Math.random()), 2, v);
        ctx.emit("splash", v.setY(sea(v.x, v.z) + 0.3 * METER), 1, 1.4, 1.6 + 1.4 * Math.random());
      }
      for (let i = rate(at < HIT ? 60 : 90); i > 0; i--) {
        aboard(9 + 6 * Math.random(), (Math.random() < 0.5 ? -1 : 1) * (1.5 + 3 * Math.random()), 2, v);
        ctx.emit("splash", v.setY(sea(v.x, v.z)), 1, 1.2, 1.5);
      }
      for (let i = rate(70); i > 0; i--) {
        const x = -40 + 60 * Math.random();
        const [wx, wz] = f.xz(x, edge(x) + 5 * Math.random());
        ctx.emit("splash", v.set(wx, sea(wx, wz), wz), 1, 1.6, 0.9);
      }
      if (Math.abs(at - HIT) < 0.25) for (let i = rate(500); i > 0; i--) ctx.emit("splash", aboard(8 + 7 * Math.random(), (Math.random() - 0.5) * 9, 2.5, v), 1, 1.4, 2.6);
      const strike = scene === "aground" && at >= HIT ? "strike" : "";
      if (strike && heard !== strike) ctx.sound("shipBreaks", 0.5);
      heard = strike;
    }
    // A bay's seas (`fetch`): the open sea's own, 5 m high, stood over the ship at every crest.
    setSeaWeather({ wind: 17, direction: BLOWS, storm: 0.7, fetch: 14, swell: 0 });
    return { list: list.shown(), night: scene === "aground" ? 0.32 * (1 - smooth(0, 12, t)) : 0, weather: { mode: "storm", rain: 0.35, storm: 0.45, wind: 17, windDir: BLOWS } };
  };
  return {
    group,
    models: (scene) => ["merchant-ship", "shrub", ...new Set(scene === "aground" ? ABOARD.map((p) => p.model) : scene === "ashore" ? landing.all.map((o) => o.model) : [])],
    at: lay,
    subject(ref, scene): Subject | null {
      return (t) => {
        const at = clockOf(scene, t);
        if (ref === "@ship") {
          const back = short(at);
          return { pos: seen.set(hx - sin * back * METER, 0, hz - cos * back * METER), yaw };
        }
        if (ref === "@people") {
          // Where most of them are: on their way in.
          const z = mix(SHIP.z - 20, edge(-10) - 3, smooth(0, 15, t));
          const [x, wz] = f.xz(-11, z);
          return { pos: seen.set(x, Math.max(0, ground(x, wz)), wz), yaw: f.yaw(180) };
        }
        if (ref === "@pablo" && scene === "ashore") {
          const o = landing.all[SWIMMERS.findIndex((p) => p.model === "pablo")];
          return { pos: seen.copy(o.position), yaw: o.yaw };
        }
        const [x, z] = f.xz(-10, edge(-10) - 4);
        return { pos: seen.set(x, Math.max(0, ground(x, z)), z), yaw: f.yaw(0) };
      };
    },
    afloat() {
      if (drawn) lay(drawn.scene, drawn.t, false);
    },
    clear() {
      drawn = null;
      waterCuts.hulls = [];
      heard = "";
    },
    dispose() {
      for (const g of made) g.dispose();
      for (const m of skins) m.dispose();
      for (const o of [planks, spars]) {
        o.mesh.geometry.dispose();
        o.mesh.dispose();
      }
      wood.dispose();
      shore.dispose();
      if (rock !== wood) rock.dispose();
    },
  };
}
