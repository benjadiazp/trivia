// A few people and things at a step's place, set out in data
// (src/data/tableaux.json), for a step whose text is one moment that needs no
// script of its own: Jesús at the well of Sicar, Zaqueo up his tree. The
// effect `{ type: "tableau", id }` (journeys.json). Accounts where things
// happen one after another are in stages.ts.
//
// Laid out as those: metres round `at`, x to the right and z ahead for
// someone looking along `facing`; a heading is in degrees from ahead to the
// right. Each of `cast`: a model; where it stands; which way it faces; a clip
// it holds; `to` [x, z] walked between the seconds `t`. `up` metres over the
// ground (in a tree); `show` [from, until] the seconds it is there. A name
// with a "+" is a thing made here (PROPS). `night` 0-1: how dark it is.
// `looks` [first, last, at]: those of the cast from `first` to `last` turn
// their heads to number `at` (gaze.ts), as listeners do to who speaks.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import data from "@/data/tableaux.json";
import type { Subject } from "./cinema";
import { eyesOf, freeToLook, lookAt, releaseLooks } from "./gaze";
import { MODELS, type ModelInstance } from "./models";
import { METER } from "./units";
import { floatShip } from "./water";

type Cast = { model: string; x: number; z: number; face?: number; clip?: string; to?: [number, number]; t?: [number, number]; up?: number; scale?: number; afloat?: boolean; show?: [number, number] };
type Tableau = { at: [number, number]; facing: number; bare: number; night?: number; looks?: [first: number, last: number, at: number][]; cast: Cast[] };
export const TABLEAUX = data.tableaux as unknown as Record<string, Tableau>;

type Context = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => [number, number];
  groundAt: (x: number, z: number) => number;
  standAt?: (x: number, z: number) => number;
  rock?: () => THREE.Material;
};

/** Where a tableau's metres fall on the map. */
function frameOf({ at, facing }: Tableau, project: Context["project"]) {
  const [ox, oz] = project(at[0], at[1]);
  const b = THREE.MathUtils.degToRad(facing);
  const [sx, sz] = [Math.sin(b), -Math.cos(b)];
  return { xz: (x: number, z: number): [number, number] => [ox + (sx * z - sz * x) * METER, oz + (sz * z + sx * x) * METER], yaw: (heading: number) => Math.PI - b - heading };
}
/** Whether a point is where a tableau's people stand: nothing grows there, in any year (sceneLand.ts). */
export function tableauGround(project: Context["project"]) {
  const spots = Object.values(TABLEAUX).map((t) => ({ at: project(...t.at), r: t.bare * METER }));
  return (x: number, z: number) => spots.some((c) => Math.abs(x - c.at[0]) < c.r && Math.abs(z - c.at[1]) < c.r && Math.hypot(x - c.at[0], z - c.at[1]) < c.r);
}

const tinted = (g: THREE.BufferGeometry, hex: string, seed = 0) => {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute("uv");
  const c = new THREE.Color(hex);
  const p = flat.getAttribute("position");
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 0.9 + 0.1 * Math.sin(p.getY(i) * 23 + p.getX(i) * 9 + seed);
    out.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  flat.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return flat;
};
/** Unhewn stones, laid three high. */
function altar() {
  const stones: THREE.BufferGeometry[] = [];
  const rnd = (i: number) => ((Math.sin(i * 127.1) * 43758.5453) % 1 + 1) % 1;
  let n = 0;
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++) {
        n++;
        const g = new THREE.IcosahedronGeometry(1, 1);
        const p = g.getAttribute("position");
        for (let v = 0; v < p.count; v++) {
          const [x, y, z] = [p.getX(v), p.getY(v), p.getZ(v)];
          const k = 1 + 0.16 * Math.sin(x * 4 + n) + 0.12 * Math.sin(y * 5 + z * 3 + n * 2);
          p.setXYZ(v, x * k * (0.18 + rnd(n) * 0.04), y * k * 0.155, z * k * (0.17 + rnd(n + 50) * 0.04));
        }
        g.rotateY(rnd(n + 9) * 3).translate((i - 1.5) * (0.36 - row * 0.02) + (rnd(n + 20) - 0.5) * 0.08, 0.13 + row * 0.27, (j - 1) * (0.36 - row * 0.02) + (rnd(n + 30) - 0.5) * 0.08);
        g.computeVertexNormals();
        stones.push(tinted(g, ["#c9b48c", "#a8977a", "#d6c8a6", "#b7a27c"][n % 4], n));
      }
  return mergeGeometries(stones);
}
/** A litter on two poles at the height of the hands that carry it, and whoever is wound in linen on it (Lucas 7:12, 14). */
function bier(body: boolean) {
  const parts = [-0.3, 0.3].map((x) => tinted(new THREE.CylinderGeometry(0.03, 0.03, 3, 7).rotateX(Math.PI / 2).translate(x, 0.8, 0), "#6d5038"));
  parts.push(tinted(new THREE.BoxGeometry(0.6, 0.05, 1.95).translate(0, 0.83, 0), "#8a6a48"));
  if (!body) return mergeGeometries(parts);
  const wound = new THREE.CylinderGeometry(1, 1, 1.7, 14, 26, false).rotateX(Math.PI / 2);
  const p = wound.getAttribute("position");
  for (let v = 0; v < p.count; v++) {
    const z = p.getZ(v) / 1.7 + 0.5; // 0 at the feet
    const r = z > 0.86 ? 0.105 : z > 0.8 ? 0.08 : 0.12 + 0.1 * Math.sin(Math.min(1, z / 0.75) * 1.9);
    p.setXYZ(v, p.getX(v) * r * 1.15, 0.99 + p.getY(v) * r * 0.72 + 0.012 * Math.sin(z * 90), p.getZ(v));
  }
  wound.computeVertexNormals();
  parts.push(tinted(wound, "#e2d8bf"));
  return mergeGeometries(parts);
}

const ball = (r: [number, number, number], at: [number, number, number], hex: string) => tinted(new THREE.SphereGeometry(1, 12, 8).scale(...r).translate(...at), hex);
/** Bread and wine on a mat: round flat loaves, a jar, two cups. */
function meal() {
  const parts = [tinted(new THREE.BoxGeometry(1.25, 0.03, 0.8).translate(0, 0.02, 0), "#a5482f")];
  for (const [x, y, z] of [[-0.35, 0.07, 0.1], [-0.32, 0.12, 0.08], [-0.36, 0.17, 0.11], [-0.08, 0.07, -0.15], [0, 0.07, 0.2]]) parts.push(ball([0.15, 0.03, 0.15], [x, y, z], "#c08a4a"));
  const line = [[0.07, 0], [0.13, 0.1], [0.14, 0.2], [0.07, 0.3], [0.05, 0.36], [0.075, 0.4]].map(([x, y]) => new THREE.Vector2(x, y));
  parts.push(tinted(new THREE.LatheGeometry(line, 16).translate(0.4, 0.03, 0.05), "#a4603c"));
  for (const x of [0.2, 0.32]) parts.push(tinted(new THREE.CylinderGeometry(0.045, 0.03, 0.1, 10).translate(x, 0.08, -0.22), "#8d5433"));
  return mergeGeometries(parts);
}
/** Six stone jars of 44 to 66 litres (Juan 2:6; Perspicacia, «Medida»: a bato, 22 l), in a row. */
function stoneJars() {
  const line = [[0.001, 0], [0.15, 0], [0.15, 0.06], [0.2, 0.12], [0.25, 0.35], [0.25, 0.6], [0.22, 0.68], [0.25, 0.71], [0.25, 0.76], [0.2, 0.76], [0.19, 0.62], [0.001, 0.61]].map(([x, y]) => new THREE.Vector2(x, y));
  // Filled to the brim (Juan 2:7), with wine by now.
  return mergeGeometries(Array.from({ length: 6 }, (_, i) => i).flatMap((i) => {
    const at: [number, number, number] = [(i - 2.5) * 0.66, 0, i % 2 ? 0.1 : -0.06];
    return [tinted(new THREE.LatheGeometry(line, 20).translate(...at), i % 2 ? "#e2d9c2" : "#d5cab0", i), tinted(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 18).translate(at[0], 0.72, at[2]), "#5c0f1c")];
  }));
}
/** Twelve baskets of what was left over (Marcos 6:43). */
function baskets() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const [x, z] = [i * 0.55, i % 2 ? 0.12 : 0];
    parts.push(tinted(new THREE.CylinderGeometry(0.22, 0.16, 0.26, 14, 5).translate(x, 0.13, z), i % 3 ? "#a07a45" : "#8f6a3a", i * 3));
    for (let k = 0; k < 5; k++) parts.push(ball([0.1, 0.05, 0.1], [x + Math.cos(k * 1.26 + i) * 0.1, 0.28 + (k % 2) * 0.03, z + Math.sin(k * 1.26 + i) * 0.1], "#c59250"));
  }
  return mergeGeometries(parts);
}
/** Four ravens on the ground, one with bread in its beak (1 Reyes 17:6). */
function ravens() {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z, turn, bread] of [[0, 0, 0.3, 1], [0.7, 0.35, 1.2, 0], [-0.6, 0.5, -0.9, 0], [0.35, 0.95, 2.4, 0]]) {
    const bird = [
      ball([0.1, 0.1, 0.2], [0, 0.2, 0], "#14141a"),
      ball([0.07, 0.07, 0.085], [0, 0.33, 0.17], "#17171e"),
      tinted(new THREE.ConeGeometry(0.03, 0.12, 6).rotateX(Math.PI / 2).translate(0, 0.32, 0.29), "#0c0c10"),
      tinted(new THREE.BoxGeometry(0.1, 0.02, 0.22).rotateX(0.35).translate(0, 0.17, -0.25), "#101016"),
      ...[-1, 1].map((s) => ball([0.03, 0.08, 0.2], [s * 0.095, 0.21, -0.03], "#1c1c26")),
      ...[-1, 1].map((s) => tinted(new THREE.CylinderGeometry(0.009, 0.009, 0.13, 5).translate(s * 0.04, 0.06, 0), "#0c0c10")),
    ];
    if (bread) bird.push(ball([0.09, 0.03, 0.09], [0, 0.3, 0.37], "#c08a4a"));
    parts.push(...bird.map((g) => g.rotateY(turn).translate(x, 0, z)));
  }
  return mergeGeometries(parts);
}
/** The twelve stones from the river, set up at Guilgal (Josué 4:20): each what a man carried on his shoulder. */
function twelveStones() {
  return mergeGeometries(Array.from({ length: 12 }, (_, i) => {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.getAttribute("position");
    for (let v = 0; v < p.count; v++) {
      const [x, y, z] = [p.getX(v), p.getY(v), p.getZ(v)];
      const k = 1 + 0.1 * Math.sin(x * 3 + i) + 0.07 * Math.sin(y * 4 + z * 3 + i * 2);
      // Squared a little: a rounded block from the river, not a point.
      const q = (n: number) => Math.sign(n) * Math.abs(n) ** 0.65;
      p.setXYZ(v, q(x) * k * 0.24, q(y) * k * (0.34 + (i % 3) * 0.04), q(z) * k * 0.2);
    }
    const a = (i / 12) * Math.PI * 2;
    g.rotateY(i * 1.3).translate(Math.sin(a) * 2.1, 0.24, Math.cos(a) * 2.1).computeVertexNormals();
    return tinted(g, i % 2 ? "#a79c88" : "#8f8778", i);
  }));
}
/** A flat loaf, and a fish. */
const loaf = (x: number, y: number, z: number, r = 0.13) => ball([r, r * 0.28, r], [x, y, z], "#c08a4a");
const fish = (x: number, z: number) => [ball([0.13, 0.03, 0.045], [x, 0.13, z], "#8f9ba0"), tinted(new THREE.ConeGeometry(0.05, 0.08, 4).rotateZ(Math.PI / 2).scale(1, 1, 0.4).translate(x + 0.15, 0.13, z), "#77848a")];
/** Five loaves and two fish in a wide basket (Juan 6:9). */
const fiveLoaves = () => mergeGeometries([tinted(new THREE.CylinderGeometry(0.42, 0.34, 0.1, 20).translate(0, 0.05, 0), "#9a7340"), ...[0, 1, 2, 3, 4].map((i) => loaf(-0.12 + Math.cos(i * 1.257) * 0.17, 0.13 + (i % 2) * 0.03, Math.sin(i * 1.257) * 0.2)), ...fish(0.2, -0.07), ...fish(0.2, 0.09)]);
/** Bread and meat on a flat stone (1 Reyes 17:6). */
const ravenFood = () => mergeGeometries([ball([0.42, 0.07, 0.3], [0, 0.02, 0], "#a3957e"), loaf(-0.17, 0.11, 0.03), loaf(-0.12, 0.16, -0.02), ball([0.13, 0.045, 0.07], [0.16, 0.11, 0.05], "#7a3326"), ball([0.1, 0.04, 0.06], [0.12, 0.11, -0.11], "#8a3d2c")]);
/** The widow's big jar of flour, the small one of oil and her little loaf (1 Reyes 17:12, 13). */
function flourAndOil() {
  const big = [[0.001, 0], [0.13, 0], [0.24, 0.2], [0.25, 0.38], [0.17, 0.52], [0.19, 0.56], [0.15, 0.55], [0.14, 0.5], [0.001, 0.5]].map(([x, y]) => new THREE.Vector2(x, y));
  const small = [[0.001, 0], [0.06, 0], [0.1, 0.1], [0.09, 0.18], [0.035, 0.25], [0.05, 0.29], [0.001, 0.28]].map(([x, y]) => new THREE.Vector2(x, y));
  return mergeGeometries([
    tinted(new THREE.LatheGeometry(big, 20), "#a4603c"),
    ball([0.14, 0.05, 0.14], [0, 0.5, 0], "#f3ecdc"),
    tinted(new THREE.LatheGeometry(small, 16).translate(0.42, 0, -0.08), "#8d5433"),
    tinted(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 14).translate(-0.4, 0.01, -0.12), "#8f826d"),
    loaf(-0.4, 0.05, -0.12, 0.1),
  ]);
}
/** A small child wrapped up, held in the lap: along x, his head at one end. */
const child = () => mergeGeometries([ball([0.13, 0.13, 0.29], [0, 0, 0.02], "#e9dfc8"), ball([0.09, 0.095, 0.09], [0, 0.06, 0.3], "#a9764f"), ball([0.1, 0.09, 0.08], [0, 0.085, 0.33], "#2a1a10")]);
const PROPS: Record<string, () => THREE.BufferGeometry> = {
  "+altar": altar, // unhewn stones (Éxodo 20:25)
  "+bier": () => bier(true),
  "+litter": () => bier(false),
  "+meal": meal,
  "+stoneJars": stoneJars,
  "+baskets": baskets,
  "+ravens": ravens,
  "+twelveStones": twelveStones,
  "+fiveLoaves": fiveLoaves,
  "+ravenFood": ravenFood,
  "+flourAndOil": flourAndOil,
  "+child": child,
};

export function createTableaux(ctx: Context) {
  const group = new THREE.Group();
  group.visible = false;
  ctx.scene.add(group);
  const cloth = new THREE.MeshLambertMaterial({ vertexColors: true });
  // A soft light round someone whose face shines as the sun (Mateo 17:2).
  let glow: THREE.Sprite | null = null;
  const makeGlow = () => {
    const N = 64;
    const data = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) {
      const r = Math.min(1, Math.hypot((i % N) - 31.5, Math.floor(i / N) - 31.5) / 31);
      const k = Math.round(255 * (0.75 * (1 - r) ** 3 + 0.25 * (1 - r) ** 1.3));
      data.set([255, 255, 255, k], i * 4);
    }
    const map = new THREE.DataTexture(data, N, N);
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    // Its clear corners cut away: the haze and the bloom would show them as a square.
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, alphaTest: 0.02, fog: false, color: "#a39877", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    group.add(sprite);
    return sprite;
  };
  const rock = ctx.rock?.() ?? cloth;
  // Each made the first time a step needs it.
  const props = new Map<string, THREE.Mesh>();
  const propOf = (name: string) => {
    let m = props.get(name);
    if (!m) {
      m = new THREE.Mesh(PROPS[name](), name === "+altar" ? rock : cloth);
      m.scale.setScalar(METER);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      props.set(name, m);
    }
    return m;
  };
  const lists = new Map<string, ModelInstance[]>();
  const people = (t: Tableau) => t.cast.filter((c) => !c.model.startsWith("+"));
  // Only those there at the moment: a hidden copy would keep its name tag. The
  // same people give the same list, since another one is a change to announce.
  const present = new Map<string, ModelInstance[]>();
  const shown = (id: string, list: ModelInstance[]) => {
    const key = id + list.map((o) => (o.visible ? 1 : 0)).join("");
    let l = present.get(key);
    if (!l) present.set(key, (l = list.filter((o) => o.visible)));
    return l;
  };
  const listOf = (id: string) => {
    let l = lists.get(id);
    if (!l) lists.set(id, (l = people(TABLEAUX[id]).map((c) => ({ model: c.model, position: new THREE.Vector3(), yaw: 0, scale: c.scale ?? 1, dynamic: true, visible: true }))));
    return l;
  };
  const stand = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  /** Where one of the cast is at second s, and its heading. */
  const spotOf = (c: Cast, s: number) => {
    const [t0, t1] = c.t ?? [0, 1];
    const k = c.to ? Math.min(1, Math.max(0, (s - t0) / (t1 - t0))) : 0;
    const [tx, tz] = c.to ?? [c.x, c.z];
    const moving = c.to && s > t0 && s < t1;
    return { x: c.x + (tx - c.x) * k, z: c.z + (tz - c.z) * k, heading: moving ? Math.atan2(tx - c.x, tz - c.z) : THREE.MathUtils.degToRad(c.face ?? 0), moving };
  };
  const out = new THREE.Vector3();
  const seen = new THREE.Vector3();
  /** Each looker's head to whom the data says, once all are placed: a person's eyes, or a thing's middle. */
  let looking = "";
  const turnHeads = (id: string, list: ModelInstance[]) => {
    const t = TABLEAUX[id];
    if (looking !== id) releaseLooks();
    looking = id;
    if (!t.looks) return;
    const who = new Map<Cast, ModelInstance>();
    let n = 0;
    for (const c of t.cast) if (!c.model.startsWith("+")) who.set(c, list[n++]);
    for (const [first, last, at] of t.looks) {
      const c = t.cast[at];
      const o = who.get(c);
      if (o) eyesOf(o, seen);
      else {
        const prop = props.get(c.model);
        if (!prop) continue;
        seen.copy(prop.position).y += 0.8 * METER;
      }
      for (let i = first; i <= last; i++) {
        const looker = who.get(t.cast[i]);
        if (looker) lookAt(looker, looker.visible && o?.visible !== false && freeToLook(looker.clip?.name) ? seen : null);
      }
    }
  };
  return {
    group,
    at(id: string, s: number) {
      const t = TABLEAUX[id];
      const f = frameOf(t, ctx.project);
      const list = listOf(id);
      group.visible = true;
      for (const m of props.values()) m.visible = false;
      if (glow) glow.visible = false;
      let n = 0;
      for (const c of t.cast) {
        const p = spotOf(c, s);
        const [x, z] = f.xz(p.x, p.z);
        const here = !c.show || (s >= c.show[0] && s < c.show[1]);
        if (c.model === "+glow") {
          // It grows over two seconds (`t`), then breathes.
          const k = THREE.MathUtils.smoothstep(s, c.t?.[0] ?? 0, c.t?.[1] ?? 2);
          glow ??= makeGlow();
          glow.position.set(x, stand(x, z) + (c.up ?? 1.3) * METER, z);
          glow.scale.setScalar((c.scale ?? 5) * METER * (0.4 + 0.6 * k) * (1 + 0.03 * Math.sin(s * 1.7)));
          glow.visible = k > 0;
          continue;
        }
        if (PROPS[c.model]) {
          if (!here) continue;
          const prop = propOf(c.model);
          prop.position.set(x, stand(x, z) + (c.up ?? 0) * METER, z);
          prop.rotation.y = f.yaw(p.heading);
          prop.visible = true;
          continue;
        }
        const o = list[n++];
        o.yaw = f.yaw(p.heading);
        o.visible = here;
        if (c.afloat) {
          floatShip(o, x, z, 1);
          continue;
        }
        o.position.set(x, stand(x, z) + (c.up ?? 0) * METER, z);
        o.ride = c.up ? true : undefined;
        o.clip = !p.moving && c.clip && MODELS[o.model]?.anim?.clips[c.clip] ? { name: c.clip, start: -n * 1.7 } : undefined;
      }
      turnHeads(id, list);
      return { list: shown(id, list), night: t.night ?? 0 };
    },
    /** "@stage", its middle, facing the way it is looked at; "@stageLead", the first of its cast. */
    subject(ref: string, id: string): Subject | null {
      if (ref !== "@stage" && ref !== "@stageLead") return null;
      const t = TABLEAUX[id];
      const f = frameOf(t, ctx.project);
      return (s) => {
        const p = ref === "@stage" ? { x: 0, z: 0 } : spotOf(t.cast[0], s);
        const [x, z] = f.xz(p.x, p.z);
        return { pos: out.set(x, stand(x, z), z), yaw: f.yaw(0) };
      };
    },
    clear() {
      group.visible = false;
      if (looking) releaseLooks();
      looking = "";
    },
    dispose() {
      ctx.scene.remove(group);
      for (const m of props.values()) m.geometry.dispose();
      cloth.dispose();
      glow?.material.map?.dispose();
      glow?.material.dispose();
      if (rock !== cloth) rock.dispose();
    },
  };
}
