// Stories told on the map: each step of a journey plays as a short scene,
// with the people travelling from the last place to this one (on foot, with
// their animals, or by ship over the sea) and, for some steps, what happened
// there (the Red Sea opening, the Egyptian army following...).
//
// A scene is a pure function of its time (`at(t)`), so it can be paused,
// scrubbed and checked frame by frame. The actors are simple shapes for now,
// all behind `Actors`, so finer 3D models can take their place later.
import * as THREE from "three";
import { storyUniforms } from "./life";

type LatLon = [number, number];

/** Who travels on a step. */
export type Travel = "none" | "single" | "pair" | "family" | "caravan" | "crowd" | "group" | "ship";

/** What happens on a step, besides the travelling. */
export type Effect =
  // The sea opens from a to b (the shores), lets the people through, and
  // closes over those who follow.
  | { type: "partSea"; a: LatLon; b: LatLon }
  // An army comes after the travellers (the Egyptians' chariots).
  | { type: "pursuit" }
  // The pillar of cloud and fire, between the people and the army.
  | { type: "pillar" }
  // Night over the land while the step plays.
  | { type: "night" };

export type StoryStep = { from?: LatLon; to: LatLon; travel: Travel; effects: Effect[] };

export type StoryContext = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  target: () => THREE.Vector3;
  project: (lat: number, lon: number) => [number, number];
  groundY: (lat: number, lon: number) => number;
  isWater: (lat: number, lon: number) => boolean;
  /** Frames these points (world positions) on screen. */
  frame: (points: THREE.Vector3[], distance?: number) => void;
  /** Moves the view a little toward this point (the head of the company). */
  follow: (point: THREE.Vector3) => void;
  requestRender: () => void;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// --- Actors: simple low-poly shapes, one instanced mesh per part -------------

type Part = { mesh: THREE.InstancedMesh; count: number };
const ROBES = ["#8a3b2e", "#6b4f3a", "#3f5f7a", "#7a6a3a", "#5a3d5c", "#8c7a5b", "#4d6b4a", "#a0522d", "#c9b99a", "#3b4a6b"];

/** People, animals, chariots and ships, drawn many at once. */
class Actors {
  private parts = new Map<string, Part>();
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  constructor(private group: THREE.Group) {}

  private part(name: string, geometry: THREE.BufferGeometry, color: string, max = 400, opts: THREE.MeshLambertMaterialParameters = {}) {
    let p = this.parts.get(name);
    if (!p) {
      const material = new THREE.MeshLambertMaterial({ color, ...opts });
      const mesh = new THREE.InstancedMesh(geometry, material, max);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
      p = { mesh, count: 0 };
      this.parts.set(name, p);
    }
    return p;
  }

  begin() {
    for (const p of this.parts.values()) p.count = 0;
  }
  end() {
    for (const p of this.parts.values()) {
      p.mesh.count = p.count;
      p.mesh.instanceMatrix.needsUpdate = true;
      if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true;
    }
  }

  private put(p: Part, pos: THREE.Vector3, yaw: number, scale: number, offset: [number, number, number] = [0, 0, 0], color?: THREE.Color, tilt = 0) {
    if (p.count >= p.mesh.instanceMatrix.count) return;
    this.dummy.position.set(pos.x, pos.y, pos.z);
    this.dummy.rotation.set(tilt, yaw, 0);
    this.dummy.scale.setScalar(scale);
    this.dummy.updateMatrix();
    this.dummy.matrix.multiply(new THREE.Matrix4().makeTranslation(...offset));
    p.mesh.setMatrixAt(p.count, this.dummy.matrix);
    if (color) p.mesh.setColorAt(p.count, color);
    p.count++;
  }

  /** A person 1 unit tall (scaled): robe, head, head cloth. */
  person(pos: THREE.Vector3, yaw: number, s: number, robe: string, bob: number) {
    const body = this.part("robe", new THREE.ConeGeometry(0.28, 0.82, 7).translate(0, 0.41, 0), "#ffffff");
    const head = this.part("head", new THREE.SphereGeometry(0.13, 8, 6).translate(0, 0.92, 0), "#c08a5e");
    const cloth = this.part("cloth", new THREE.ConeGeometry(0.16, 0.16, 7).translate(0, 1.02, 0), "#ffffff");
    const p = pos.clone();
    p.y += Math.abs(Math.sin(bob)) * 0.05 * s;
    this.put(body, p, yaw, s, [0, 0, 0], this.color.set(robe));
    this.put(head, p, yaw, s);
    this.put(cloth, p, yaw, s, [0, 0, 0], this.color.set(ROBES[(robe.length * 7 + Math.round(bob)) % ROBES.length]).lerp(new THREE.Color("#ffffff"), 0.5));
  }

  /** A soldier: as a person, with a helmet and a spear. */
  soldier(pos: THREE.Vector3, yaw: number, s: number, tunic: string, bob: number) {
    this.person(pos, yaw, s, tunic, bob);
    const spear = this.part("spear", new THREE.CylinderGeometry(0.015, 0.015, 1.4, 4).translate(0.22, 0.7, 0), "#6b5236");
    this.put(spear, pos, yaw, s);
  }

  /** Four-legged animals, 1 unit long: camel, donkey, sheep. */
  animal(kind: "camel" | "donkey" | "sheep", pos: THREE.Vector3, yaw: number, s: number, bob: number) {
    const spec = {
      camel: { color: "#c8a36a", body: [0.9, 0.32, 0.3], legs: 0.55, neck: true, hump: true },
      donkey: { color: "#7d7268", body: [0.62, 0.26, 0.24], legs: 0.34, neck: true, hump: false },
      sheep: { color: "#ece6d8", body: [0.45, 0.26, 0.28], legs: 0.16, neck: false, hump: false },
    }[kind];
    const body = this.part(`${kind}-body`, new THREE.BoxGeometry(...(spec.body as [number, number, number])).translate(0, spec.legs + spec.body[1] / 2, 0), spec.color);
    const legs = this.part(
      `${kind}-legs`,
      new THREE.BoxGeometry(spec.body[0] * 0.8, spec.legs, spec.body[2] * 0.6).translate(0, spec.legs / 2, 0),
      new THREE.Color(spec.color).multiplyScalar(0.7).getStyle()
    );
    const p = pos.clone();
    p.y += Math.abs(Math.sin(bob)) * 0.03 * s;
    // Bodies are drawn along x: turn them to face along the way.
    const yawX = yaw - Math.PI / 2;
    this.put(body, p, yawX, s);
    this.put(legs, p, yawX, s);
    if (spec.neck) {
      const neck = this.part(
        `${kind}-neck`,
        new THREE.BoxGeometry(0.14, kind === "camel" ? 0.55 : 0.32, 0.14).translate(spec.body[0] / 2, spec.legs + spec.body[1] + (kind === "camel" ? 0.2 : 0.1), 0),
        spec.color
      );
      this.put(neck, p, yawX, s);
    }
    if (spec.hump) {
      const hump = this.part("camel-hump", new THREE.SphereGeometry(0.2, 7, 5).scale(1, 0.7, 0.9).translate(0, spec.legs + spec.body[1], 0), spec.color);
      this.put(hump, p, yawX, s);
    }
  }

  /** An Egyptian war chariot with its horse and two men. */
  chariot(pos: THREE.Vector3, yaw: number, s: number, bob: number, sink = 0) {
    const p = pos.clone();
    p.y -= sink * s;
    const yawX = yaw - Math.PI / 2;
    const horse = this.part("horse", new THREE.BoxGeometry(0.75, 0.3, 0.24).translate(0.75, 0.62, 0), "#3a2a20");
    const horseLegs = this.part("horse-legs", new THREE.BoxGeometry(0.6, 0.47, 0.18).translate(0.75, 0.24, 0), "#2a1d16");
    const horseHead = this.part("horse-head", new THREE.BoxGeometry(0.16, 0.4, 0.14).translate(1.12, 0.88, 0), "#3a2a20");
    const car = this.part("chariot-car", new THREE.BoxGeometry(0.42, 0.34, 0.5).translate(0, 0.42, 0), "#b8893a");
    const wheel = this.part("chariot-wheel", new THREE.CylinderGeometry(0.24, 0.24, 0.05, 10).rotateX(Math.PI / 2).translate(0, 0.24, 0.28), "#5a3d20");
    const wheel2 = this.part("chariot-wheel2", new THREE.CylinderGeometry(0.24, 0.24, 0.05, 10).rotateX(Math.PI / 2).translate(0, 0.24, -0.28), "#5a3d20");
    const gallop = Math.sin(bob * 2) * 0.04;
    p.y += Math.abs(gallop) * s;
    for (const part of [horse, horseLegs, horseHead, car, wheel, wheel2]) this.put(part, p, yawX, s);
    // The driver and the warrior, in white linen (lfb lesson 22).
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(0.12 * s);
    this.person(p.clone().add(right).setY(p.y + 0.25 * s), yaw, s * 0.85, "#efe9dc", 0);
    this.person(p.clone().sub(right).setY(p.y + 0.25 * s), yaw, s * 0.85, "#e8e0cc", 0);
  }

  /** A merchant ship, as the study edition draws them: deep hull, one big square sail. */
  ship(pos: THREE.Vector3, yaw: number, s: number, roll: number) {
    const yawX = yaw - Math.PI / 2;
    const tilt = Math.sin(roll) * 0.06;
    const hull = this.part("hull", new THREE.CylinderGeometry(0.22, 0.12, 1.6, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI).translate(0, 0.12, 0), "#6b4a2e");
    const mast = this.part("mast", new THREE.CylinderGeometry(0.025, 0.025, 1.2, 5).translate(0, 0.72, 0), "#4a3420");
    const sail = this.part("sail", new THREE.BoxGeometry(0.04, 0.62, 0.9).translate(0.02, 0.78, 0), "#efe3c8");
    const stern = this.part("stern", new THREE.BoxGeometry(0.3, 0.2, 0.34).translate(-0.62, 0.3, 0), "#5a3d24");
    for (const part of [hull, mast, sail, stern]) this.put(part, pos, yawX, s, [0, 0, 0], undefined, tilt);
  }

  dispose() {
    for (const p of this.parts.values()) {
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
      this.group.remove(p.mesh);
    }
    this.parts.clear();
  }
}

// --- Paths -------------------------------------------------------------------

/** A path over the ground, measured in world units. */
class Path {
  points: { ll: LatLon; xz: THREE.Vector2 }[];
  lengths: number[] = [0];
  constructor(lls: LatLon[], private ctx: StoryContext) {
    this.points = lls.map((ll) => ({ ll, xz: new THREE.Vector2(...ctx.project(ll[0], ll[1])) }));
    for (let i = 1; i < this.points.length; i++) this.lengths.push(this.lengths[i - 1] + this.points[i].xz.distanceTo(this.points[i - 1].xz));
  }
  get length() {
    return this.lengths[this.lengths.length - 1];
  }
  /** Position (on the ground, or the sea's surface) and heading at distance d. */
  at(d: number, out = new THREE.Vector3()) {
    const L = this.lengths;
    const dd = Math.min(Math.max(d, 0), this.length);
    let i = 1;
    while (i < L.length - 1 && L[i] < dd) i++;
    const a = this.points[i - 1];
    const b = this.points[i] ?? a;
    const t = L[i] > L[i - 1] ? (dd - L[i - 1]) / (L[i] - L[i - 1]) : 0;
    const lat = lerp(a.ll[0], b.ll[0], t);
    const lon = lerp(a.ll[1], b.ll[1], t);
    out.set(lerp(a.xz.x, b.xz.x, t), Math.max(0, this.ctx.groundY(lat, lon)), lerp(a.xz.y, b.xz.y, t));
    const yaw = Math.atan2(b.xz.x - a.xz.x, b.xz.y - a.xz.y);
    return { pos: out, yaw };
  }
}

// --- Scenes ------------------------------------------------------------------

type Member = { kind: "person" | "camel" | "donkey" | "sheep"; behind: number; across: number; robe: string; phase: number };

/** Who walks in each kind of travel, in formation units (1 ≈ one person's width). */
function company(travel: Travel): Member[] {
  const robe = (i: number) => ROBES[(i * 7 + 3) % ROBES.length];
  const m: Member[] = [];
  const add = (kind: Member["kind"], behind: number, across: number, i: number) => m.push({ kind, behind, across, robe: robe(i), phase: i * 1.7 });
  switch (travel) {
    case "single":
      add("person", 0, 0, 0);
      break;
    case "pair":
      add("person", 0, -0.5, 0);
      add("person", 0.2, 0.5, 1);
      break;
    case "family":
      add("person", 0, 0.6, 0);
      add("donkey", 0.1, -0.4, 1);
      add("person", 1.6, 0, 2);
      break;
    case "group":
      for (let i = 0; i < 5; i++) add("person", Math.floor(i / 2) * 1.2, (i % 2) - 0.5, i);
      break;
    case "caravan": {
      // People, camels and donkeys in a line, the flocks behind (lfb lesson 8).
      const order: Member["kind"][] = ["person", "camel", "person", "camel", "donkey", "person", "camel", "donkey"];
      order.forEach((k, i) => add(k, i * 1.6, (i % 2) * 0.4 - 0.2, i));
      for (let i = 0; i < 14; i++) add("sheep", order.length * 1.6 + Math.floor(i / 3) * 0.8, (i % 3) - 1, i + 20);
      break;
    }
    case "crowd": {
      // A multitude: families walking eight abreast, donkeys and flocks among them.
      for (let row = 0; row < 34; row++) {
        for (let col = 0; col < 8; col++) {
          const i = row * 8 + col;
          const kind: Member["kind"] = i % 23 === 5 ? "donkey" : i % 9 === 4 ? "sheep" : "person";
          add(kind, row * 1.15 + ((col * 37) % 5) * 0.08, col - 3.5 + (((i * 13) % 7) - 3) * 0.05, i);
        }
      }
      break;
    }
  }
  return m;
}

/** How long a step's scene lasts, in seconds. */
function durationOf(step: StoryStep, length: number) {
  if (step.effects.some((e) => e.type === "partSea")) return 16;
  if (step.travel === "none" || !step.from) return 3;
  return Math.min(9, Math.max(3.5, 2.5 + length * 0.06));
}

export type StoryPlayer = {
  /** Plays a step; resolves when its scene has finished (or was stopped). */
  play: (step: StoryStep) => Promise<void>;
  /** Shows a step at a given time, without playing it (for checking). */
  seek: (step: StoryStep, t: number) => void;
  stop: () => void;
  dispose: () => void;
};

export function createStory(ctx: StoryContext): StoryPlayer {
  const group = new THREE.Group();
  ctx.scene.add(group);
  // The actors are shaded by a soft sky light and the sun (the terrain isn't:
  // its relief is painted into its colors).
  const hemi = new THREE.HemisphereLight("#fff6e6", "#6b5a44", 1.6);
  const sun = new THREE.DirectionalLight("#fff1d6", 1.6);
  sun.position.set(-1, 2, -0.6);
  group.add(hemi, sun);
  const actors = new Actors(group);

  // The walls of water on both sides of the opened sea, and the pillar.
  // Each wall: deep blue at the foot, light where it curls at the top, its
  // crest uneven along the way.
  const wallGeometry = () => {
    const g = new THREE.BoxGeometry(1, 1, 1, 1, 6, 28).translate(0, 0.5, 0);
    const pos = g.getAttribute("position");
    const colors: number[] = [];
    const deep = new THREE.Color("#0e4f80");
    const light = new THREE.Color("#7cc6e6");
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y > 0.99) pos.setY(i, 1 + Math.sin(pos.getZ(i) * 37) * 0.06 + Math.sin(pos.getZ(i) * 91) * 0.03);
      const c = deep.clone().lerp(light, y * y);
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  };
  const wallMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.88, emissive: "#06263d" });
  const walls = [new THREE.Mesh(wallGeometry(), wallMaterial), new THREE.Mesh(wallGeometry(), wallMaterial)];
  const foamMaterial = new THREE.MeshBasicMaterial({ color: "#e9f4f8", transparent: true, opacity: 0.85 });
  const crests = walls.map(() => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), foamMaterial));
  const pillarMaterial = new THREE.MeshBasicMaterial({ color: "#ffb347", transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 1, 16, 1, true).translate(0, 0.5, 0), pillarMaterial);
  const glowMaterial = new THREE.MeshBasicMaterial({ color: "#ff9d3a", transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.4, 1, 16, 1, true).translate(0, 0.5, 0), glowMaterial);
  for (const m of [...walls, ...crests, pillar, glow]) {
    m.visible = false;
    group.add(m);
  }

  let running: { step: StoryStep; start: number; resolve: () => void; duration: number; build: Built } | null = null;
  let frame = 0;

  type Built = { path: Path; members: Member[]; part?: { a: THREE.Vector2; b: THREE.Vector2; ll: [LatLon, LatLon] }; duration: number; ship: boolean };
  const build = (step: StoryStep): Built => {
    const part = step.effects.find((e): e is Extract<Effect, { type: "partSea" }> => e.type === "partSea");
    const lls: LatLon[] = [];
    if (step.from) lls.push(step.from);
    if (part) {
      // Across, and on a little onto the far shore, where the people gather.
      const k = 0.6;
      lls.push(part.a, part.b, [part.b[0] + (part.b[0] - part.a[0]) * k, part.b[1] + (part.b[1] - part.a[1]) * k]);
    } else lls.push(step.to);
    const path = new Path(lls.length > 1 ? lls : [step.to, step.to], ctx);
    // A sea voyage: most of the way over water.
    let travel = step.travel;
    if (step.from && travel !== "none" && !part) {
      let wet = 0;
      for (let i = 1; i < 20; i++) {
        const t = i / 20;
        if (ctx.isWater(lerp(step.from[0], step.to[0], t), lerp(step.from[1], step.to[1], t))) wet++;
      }
      if (wet > 10) travel = "ship";
    }
    const members = travel === "ship" ? [] : company(travel);
    return {
      path,
      members,
      part: part ? { a: new THREE.Vector2(...ctx.project(...part.a)), b: new THREE.Vector2(...ctx.project(...part.b)), ll: [part.a, part.b] } : undefined,
      duration: durationOf({ ...step, travel }, path.length),
      ship: travel === "ship",
    };
  };

  const tmp = new THREE.Vector3();
  /** Draws a step's scene at time t (seconds). */
  const at = (step: StoryStep, b: Built, t: number) => {
    const T = b.duration;
    const dist = ctx.camera.position.distanceTo(ctx.target());
    // Symbolic sizes, like a strategy game: people stay readable at any zoom.
    // Never smaller than real people (1.8 m) when the camera is down among them.
    const s = Math.min(0.6, Math.max(0.00018, dist * 0.022));
    const spacing = s * 0.75;
    const crossing = !!b.part;
    const hasPursuit = step.effects.some((e) => e.type === "pursuit");
    const night = step.effects.some((e) => e.type === "night");

    // How far along the way the head of the company is.
    let lead: number;
    const L = b.path.length;
    const column = b.members.reduce((m, x) => Math.max(m, x.behind), 0) * spacing;
    // Where the sea opens: the near shore, and the far one.
    const shoreA = crossing ? b.path.lengths[1] : 0;
    const shoreB = crossing ? b.path.lengths[2] : 0;
    if (crossing) {
      // To the shore (0-3 s), wait while the sea opens (3-5 s), and all of
      // them across before it closes (5-11 s): the last one reaches the far
      // shore as the first walks on.
      lead = t < 3 ? smooth(0, 3, t) * shoreA : t < 5 ? shoreA : shoreA + smooth(5, 11, t) * (shoreB - shoreA + column);
    } else {
      lead = smooth(0.3, T - 0.6, t) * (L + b.members.reduce((m, x) => Math.max(m, x.behind), 0) * spacing);
    }

    actors.begin();
    const walking = t > 0.3 && t < T - 0.6;
    if (b.ship) {
      // By ship.
      const { pos, yaw } = b.path.at(smooth(0.3, T - 0.6, t) * L, tmp);
      actors.ship(pos, yaw, s * 2.2, t * 2);
    }
    // On the crossing the view stays on the sea; elsewhere it follows them.
    if ((b.members.length || b.ship) && !crossing) {
      const head = b.path.at(Math.min(lead, L), new THREE.Vector3()).pos;
      if (t > 0.4 && t < T - 0.4) ctx.follow(head);
    }
    for (const m of b.members) {
      const d = lead - m.behind * spacing;
      const { pos, yaw } = b.path.at(Math.min(d, L), tmp);
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      pos.addScaledVector(right, m.across * spacing);
      // Those who haven't left yet wait at the start; those who arrived gather.
      if (d > L) pos.addScaledVector(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), -Math.min(d - L, 6 * spacing) * 0.3);
      const bob = walking ? t * 9 + m.phase : 0;
      if (m.kind === "person") actors.person(pos, yaw, s, m.robe, bob);
      else actors.animal(m.kind, pos, yaw, m.kind === "camel" ? s * 1.3 : m.kind === "donkey" ? s * 1.1 : s * 0.8, bob);
    }

    // The sea opens at night with a strong east wind (Éxodo 14:21) and closes
    // over the army at dawn (14:27).
    const open = crossing ? smooth(3, 5, t) * (1 - smooth(12.5, 14.5, t)) : 0;
    storyUniforms.partAmount.value = open;
    if (b.part) {
      storyUniforms.partA.value.copy(b.part.a);
      storyUniforms.partB.value.copy(b.part.b);
      storyUniforms.partWidth.value = Math.max(0.12, s * 5);
      const ab = b.part.b.clone().sub(b.part.a);
      const len = ab.length();
      const yaw = Math.atan2(ab.x, ab.y);
      const normal = new THREE.Vector2(ab.y, -ab.x).normalize();
      const height = open * Math.max(0.2, s * 3.6);
      walls.forEach((w, i) => {
        const side = i ? 1 : -1;
        const off = storyUniforms.partWidth.value * open * side;
        const mid = b.part!.a.clone().add(b.part!.b).multiplyScalar(0.5).addScaledVector(normal, off);
        w.position.set(mid.x, 0, mid.y);
        w.rotation.set(0, yaw, 0);
        w.scale.set(Math.max(0.02, s * 0.6), Math.max(0.001, height), len);
        w.visible = open > 0.01;
        const c = crests[i];
        c.position.set(mid.x, height, mid.y);
        c.rotation.set(0, yaw, 0);
        c.scale.set(Math.max(0.03, s * 0.75), Math.max(0.005, s * 0.1), len * 0.98);
        // The shaded crest of the wall is enough; a foam bar looked like tiles.
        c.visible = false;
      });
    } else for (const m of [...walls, ...crests]) m.visible = false;

    // The army: chariots coming from the start of the way, gaining on the
    // people, and swallowed by the sea when it closes.
    if (hasPursuit) {
      const appear = smooth(1.5, 3, t);
      // To the shore by 8 s, then into the sea after them, two thirds across
      // when it closes.
      const chase = crossing ? smooth(1.5, 8, t) * shoreA + smooth(8, 12.5, t) * (shoreB - shoreA) * 0.7 : smooth(1, T, t) * L * 0.8;
      const sink = crossing ? smooth(12.8, 14.8, t) : 0;
      if (appear > 0 && sink < 1)
        for (let i = 0; i < 12; i++) {
          const d = chase - Math.floor(i / 3) * spacing * 2.6;
          if (d < 0) continue;
          const { pos, yaw } = b.path.at(d, tmp);
          const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
          pos.addScaledVector(right, ((i % 3) - 1) * spacing * 1.6);
          actors.chariot(pos, yaw, s * 1.2, t * 6 + i, sink * 1.5);
        }
    }

    // The pillar of fire, between Israel and the Egyptians (Éxodo 14:19, 20).
    const pillarOn = step.effects.some((e) => e.type === "pillar") && (!crossing || t < 9);
    pillar.visible = glow.visible = pillarOn;
    if (pillarOn) {
      const tail = lead - column - spacing * 4;
      const { pos } = b.path.at(Math.max(0, tail), tmp);
      const h = Math.max(0.6, s * 14);
      pillar.position.copy(pos);
      pillar.scale.set(s * 0.7, h, s * 0.7);
      glow.position.copy(pos);
      glow.scale.set(s * 1.2, h * 1.02, s * 1.2);
      pillarMaterial.opacity = 0.55 + Math.sin(t * 7) * 0.08;
    }

    // Night falls (and lifts at dawn as the sea closes).
    const dark = night ? Math.min(smooth(0, 2.5, t), 1 - smooth(12, 15, t)) : 0;
    storyUniforms.tint.value.setRGB(lerp(1, 0.16, dark), lerp(1, 0.2, dark), lerp(1, 0.36, dark));
    hemi.intensity = lerp(1.6, 0.35, dark);
    sun.intensity = lerp(1.6, 0.1, dark);
    actors.end();
  };

  const clear = () => {
    actors.begin();
    actors.end();
    for (const m of [...walls, ...crests, pillar, glow]) m.visible = false;
    storyUniforms.partAmount.value = 0;
    storyUniforms.tint.value.setRGB(1, 1, 1);
    hemi.intensity = 1.6;
    sun.intensity = 1.6;
  };

  const stop = () => {
    cancelAnimationFrame(frame);
    const r = running;
    running = null;
    clear();
    ctx.requestRender();
    r?.resolve();
  };

  const tick = () => {
    if (!running) return;
    const t = (performance.now() - running.start) / 1000;
    at(running.step, running.build, Math.min(t, running.duration));
    ctx.requestRender();
    if (t >= running.duration) {
      const r = running;
      running = null;
      // The company stays where it arrived until the next step.
      r.resolve();
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  const framing = (step: StoryStep, b: Built) => {
    const pts: THREE.Vector3[] = [];
    if (b.part) {
      // The shore and the way across, with a little of the way there.
      const shore = b.path.lengths[1];
      pts.push(new THREE.Vector3(b.part.a.x, 0, b.part.a.y), new THREE.Vector3(b.part.b.x, 0, b.part.b.y), b.path.at(Math.max(0, shore - b.part.a.distanceTo(b.part.b) * 0.6)).pos.clone());
    } else for (const ll of [step.from, step.to]) if (ll) pts.push(new THREE.Vector3(...((p) => [p[0], 0, p[1]] as const)(ctx.project(...ll))));
    const box = new THREE.Box3().setFromPoints(pts);
    const size = box.getSize(new THREE.Vector3());
    ctx.frame(pts, b.part ? Math.max(7, Math.max(size.x, size.z) * 1.6) : Math.min(380, Math.max(16, Math.max(size.x, size.z) * 1.5)));
  };

  return {
    play(step) {
      stop();
      const b = build(step);
      // A step with nobody travelling keeps the view it was given.
      if (step.from || b.part) framing(step, b);
      return new Promise<void>((resolve) => {
        running = { step, start: performance.now(), resolve, duration: b.duration, build: b };
        frame = requestAnimationFrame(tick);
      });
    },
    seek(step, t) {
      stop();
      const b = build(step);
      at(step, b, t);
      ctx.requestRender();
    },
    stop,
    dispose() {
      stop();
      actors.dispose();
      for (const m of [...walls, ...crests, pillar, glow]) m.geometry.dispose();
      for (const m of [wallMaterial, foamMaterial, pillarMaterial, glowMaterial]) m.dispose();
      ctx.scene.remove(group);
    },
  };
}
