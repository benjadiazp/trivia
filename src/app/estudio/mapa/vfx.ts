// Particles: dust, smoke, fire, sparks and spray, for the stories (the walls
// of Jericó falling in clouds of dust, the chariots' dust, the pillar of
// fire, spray off the walls of water) and for life on the map (smoke from
// the bread ovens of the towns nearby, campfires in the camps).
//
// One pool of particles, drawn as camera-facing cards in two instanced
// meshes: one tinted by the hour (dust, smoke, spray), one with its own
// light (fire, sparks). Their pictures are drawn here in code: a soft, lumpy
// puff and a flame tongue. Particles live a few seconds; the CPU moves them
// (a few thousand at most) and the GPU turns each card to the camera.
import * as THREE from "three";
import { METER } from "./models";
import { BUDGET } from "./memory";
import { weatherWind } from "./weather";

export type VfxKind = "dust" | "smoke" | "soot" | "fire" | "spark" | "spray" | "splash" | "ash" | "lava" | "cinder" | "hail";

// `gravity` (m/s²) pulls a particle down; `out` (m/s) throws it sideways.
type Spec = { life: [number, number]; size: [number, number]; grow: number; rise: number; drag: number; color: [string, string]; alpha: number; glow: boolean; frame: number; gravity?: number; out?: number };
// Sizes and speeds in metres (and metres a second).
const SPECS: Record<VfxKind, Spec> = {
  dust: { life: [4, 8], size: [9, 20], grow: 2.2, rise: 1.4, drag: 0.6, color: ["#a88d66", "#c4ad88"], alpha: 0.8, glow: false, frame: 0 },
  smoke: { life: [4, 8], size: [1.2, 2.5], grow: 3, rise: 1.6, drag: 0.3, color: ["#8a8580", "#bdb7ae"], alpha: 0.35, glow: false, frame: 0 },
  // The dark smoke of a city on fire, seen from hundreds of metres (siege607.ts).
  soot: { life: [6, 11], size: [6, 12], grow: 2.2, rise: 7, drag: 0.12, color: ["#25211e", "#544b44"], alpha: 0.6, glow: false, frame: 0 },
  fire: { life: [0.5, 1.1], size: [0.8, 1.6], grow: -0.4, rise: 2.2, drag: 0.2, color: ["#ffb347", "#ff6a1a"], alpha: 0.9, glow: true, frame: 1 },
  spark: { life: [0.8, 1.8], size: [0.12, 0.25], grow: -0.5, rise: 3.5, drag: 0.1, color: ["#ffd27a", "#ff9a3a"], alpha: 1, glow: true, frame: 2 },
  spray: { life: [1, 2], size: [2, 5], grow: 1.5, rise: 0.5, drag: 0.8, color: ["#e3eef2", "#ffffff"], alpha: 0.5, glow: false, frame: 0 },
  // Water thrown up where a wave strikes a hull: small, quick, and falling
  // back (the wide, slow spray read as mist lying on the lake), each card a
  // scatter of drops (as round puffs they read as smoke).
  splash: { life: [0.45, 1], size: [0.2, 0.95], grow: 0.6, rise: 3.4, drag: 0.3, color: ["#cfdde2", "#ffffff"], alpha: 0.85, glow: false, frame: 3, gravity: 9.8, out: 2.2 },
  // An eruption, seen from kilometres away (creation.ts): the ash column
  // boiling up, glowing lava thrown out of the vent, and black cinders thrown
  // out with it, hard-edged and falling back in arcs (as soft grey puffs
  // they could not be told from the ash).
  ash: { life: [12, 20], size: [250, 600], grow: 2.5, rise: 260, drag: 0.08, color: ["#3b3734", "#6d6661"], alpha: 0.75, glow: false, frame: 0, out: 15 },
  lava: { life: [2, 4], size: [50, 110], grow: -0.5, rise: 120, drag: 0.05, color: ["#ffb04a", "#ff4a12"], alpha: 1, glow: true, frame: 2, gravity: 60, out: 50 },
  cinder: { life: [5, 8], size: [45, 100], grow: -0.3, rise: 170, drag: 0.03, color: ["#0f0d0c", "#3d1a10"], alpha: 1, glow: false, frame: 2, gravity: 48, out: 130 },
  // Great hailstones (Josué 10:11), thrown down fast: hard pale dots that
  // fall through the ground before they fade (gabaon.ts puts the dust
  // where they strike).
  hail: { life: [1.8, 2.4], size: [0.5, 0.9], grow: 0, rise: -36, drag: 0, color: ["#d9e2e8", "#9fb0bc"], alpha: 1, glow: false, frame: 2, gravity: 9.8, out: 0.3 },
};

/** The pictures, side by side (webgpu/vfx.ts FRAMES of them): a lumpy puff, a flame tongue, a spark, a fine scatter of drops, heavier ones. */
function atlas() {
  const S = 256;
  const canvas = document.createElement("canvas");
  canvas.width = S * 5;
  canvas.height = S;
  const g = canvas.getContext("2d")!;
  // A puff: overlapping soft blobs.
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 14; i++) {
    const x = S / 2 + (rnd() - 0.5) * S * 0.4;
    const y = S / 2 + (rnd() - 0.5) * S * 0.4;
    const r = S * (0.15 + rnd() * 0.2);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
  }
  // A flame tongue: bright at the root, pointed at the top.
  const fx = S + S / 2;
  const grad = g.createRadialGradient(fx, S * 0.7, 2, fx, S * 0.62, S * 0.42);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.4, "rgba(255,255,255,0.7)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(fx, S * 0.05);
  g.quadraticCurveTo(fx + S * 0.38, S * 0.6, fx, S * 0.95);
  g.quadraticCurveTo(fx - S * 0.38, S * 0.6, fx, S * 0.05);
  g.fill();
  // A spark: a small hot dot.
  const sx = S * 2 + S / 2;
  const sg = g.createRadialGradient(sx, S / 2, 0, sx, S / 2, S * 0.3);
  sg.addColorStop(0, "rgba(255,255,255,1)");
  sg.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = sg;
  g.fillRect(S * 2, 0, S, S);
  // Water flung up, in two pictures: a fine scatter, thick near the middle; and
  // a few heavy drops far apart. (One picture alone: every burst had drops of
  // one size. Drawn out from the middle, as they were, a burst was a flower.)
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2;
    const far = rnd() ** 0.6 * S * 0.42;
    const r = 1 + rnd() ** 3.5 * 7;
    g.fillStyle = `rgba(255,255,255,${(0.95 - (far / S) * 0.9).toFixed(2)})`;
    g.beginPath();
    g.ellipse(S * 4.5 + Math.cos(a) * far, S / 2 + Math.sin(a) * far, r * (1 + rnd() * 0.9), r, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 420; i++) {
    const a = rnd() * Math.PI * 2;
    const far = rnd() ** 1.3 * S * 0.44;
    const r = 0.8 + rnd() ** 6 * 3.4;
    g.fillStyle = `rgba(255,255,255,${(0.9 - (far / S) * 1.2).toFixed(2)})`;
    g.beginPath();
    g.ellipse(S * 3.5 + Math.cos(a) * far, S / 2 + Math.sin(a) * far, r * (1 + rnd() * 0.8), r, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const MAX = BUDGET.particles;

type Gpu = typeof import("./webgpu/vfx").vfxNodeMaterial;

function pool(texture: THREE.Texture, glow: boolean, gpu: Gpu) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const center = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  const look = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); // size, alpha, frame, spin
  const color = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  for (const a of [center, look, color]) a.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("aCenter", center);
  geometry.setAttribute("aLook", look);
  geometry.setAttribute("aColor", color);
  geometry.instanceCount = 0;
  const material = gpu(texture, glow) as unknown as THREE.MeshBasicMaterial;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return { mesh, geometry, material, center, look, color };
}

type Particle = { kind: VfxKind; frame: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; spin: number; spinV: number; r: number; g: number; b: number };

/** `gpu`: the particles' node material (webgpu/vfx.ts). */
export function createVfx(scene: THREE.Scene, gpu: Gpu) {
  const texture = atlas();
  const soft = pool(texture, false, gpu);
  const glow = pool(texture, true, gpu);
  scene.add(soft.mesh, glow.mesh);
  const particles: Particle[] = [];
  const tmp = new THREE.Color();
  const tmp2 = new THREE.Color();
  type Emitter = { kind: VfxKind; at: THREE.Vector3; rate: number; spread: number; carry: number; scale: number };
  const emitters = new Set<Emitter>();

  const emit = (kind: VfxKind, at: THREE.Vector3, count: number, spread = 1, scale = 1, push: THREE.Vector3 | null = null) => {
    const sp = SPECS[kind];
    for (let i = 0; i < count && particles.length < MAX; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * spread * METER;
      tmp.set(sp.color[0]).lerp(tmp2.set(sp.color[1]), Math.random());
      const out = (sp.out ?? (kind === "dust" || kind === "spray" ? 2.5 : kind === "spark" ? 2 : 0.4)) * METER;
      // Water: many small bursts and a few large, the large thrown higher.
      const water = kind === "splash";
      const big = water ? Math.random() ** 2.2 : Math.random();
      const throws = water ? Math.sqrt(scale) * (0.8 + 0.4 * big) : 1;
      // A small flame rises less: thrown as high as a great one, a bush's or a
      // hearth's came apart into loose petals over it.
      const lift = kind === "fire" ? Math.min(1, Math.sqrt(scale)) : throws;
      particles.push({
        kind,
        frame: water && Math.random() < 0.45 ? 4 : sp.frame,
        x: at.x + Math.cos(a) * r,
        y: at.y + Math.random() * spread * 0.3 * METER,
        z: at.z + Math.sin(a) * r,
        vx: Math.cos(a) * out * Math.random() + (push?.x ?? 0),
        vy: sp.rise * METER * (0.5 + Math.random()) * lift,
        vz: Math.sin(a) * out * Math.random() + (push?.z ?? 0),
        age: 0,
        life: (sp.life[0] + Math.random() * (sp.life[1] - sp.life[0])) * throws,
        size: (sp.size[0] + big * (sp.size[1] - sp.size[0])) * METER * scale,
        spin: Math.random() * Math.PI * 2,
        spinV: (Math.random() - 0.5) * 0.6,
        r: tmp.r,
        g: tmp.g,
        b: tmp.b,
      });
    }
  };

  // How many of each pool were last sent to the GPU (write).
  const uploaded = new Map<object, number>();
  const write = () => {
    let ns = 0;
    let ng = 0;
    for (const p of particles) {
      const sp = SPECS[p.kind];
      const t = p.age / p.life;
      const target = sp.glow ? glow : soft;
      const n = sp.glow ? ng++ : ns++;
      target.center.setXYZ(n, p.x, p.y, p.z);
      // Fades in quickly, out slowly; grows (or, a flame, shrinks) as it ages.
      // Hailstones stay solid as they fall (a fading pale dot vanishes against the sky).
      const fade = p.kind === "hail" ? Math.min(1, t * 10) * (1 - t ** 6) : Math.min(1, t * 6) * (1 - t) * (1 - t * 0.3);
      const flicker = p.kind === "fire" ? 0.75 + 0.25 * Math.sin(p.age * 40 + p.spin * 10) : 1;
      target.look.setXYZW(n, p.size * Math.max(0.15, 1 + sp.grow * t), sp.alpha * fade * flicker, p.frame, p.spin);
      target.color.setXYZ(n, p.r, p.g, p.b);
    }
    for (const [target, n] of [
      [soft, ns],
      [glow, ng],
    ] as const) {
      // Only the live particles go to the GPU, and nothing while there are
      // none: the whole pool (6,000 a kind) was sent every frame, ~0.15 ms of
      // three's WebGPU renderer a draw even with the sky clear.
      const last = uploaded.get(target) ?? -1;
      uploaded.set(target, n);
      target.geometry.instanceCount = n;
      if (n === 0 && last === 0) continue;
      for (const a of [target.center, target.look, target.color]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, Math.max(1, n) * a.itemSize);
        a.needsUpdate = true;
      }
    }
  };

  return {
    /** A burst of `count` particles around a point, `spread` metres across. */
    emit,
    /** A lasting source (smoke from an oven, a campfire); returns a way to stop it. */
    source(kind: VfxKind, at: THREE.Vector3, rate: number, spread = 0.5, scale = 1) {
      const e: Emitter = { kind, at: at.clone(), rate, spread, carry: 0, scale };
      emitters.add(e);
      return () => emitters.delete(e);
    },
    /** Moves everything on by dt seconds. Returns true while anything shows. */
    update(dt: number) {
      for (const e of emitters) {
        e.carry += e.rate * dt;
        const n = Math.floor(e.carry);
        e.carry -= n;
        if (n) emit(e.kind, e.at, n, e.spread, e.scale);
      }
      // The weather's wind carries them away (metres a second gained each
      // second, along x and z): a breeze of 3 m/s bends an oven's smoke, a
      // gale does not tear it off the picture.
      const wind = weatherWind();
      const push = (0.1 * METER * Math.min(1, 10 / Math.max(1e-3, wind.length()))) * dt;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          particles[i] = particles[particles.length - 1];
          particles.pop();
          continue;
        }
        const sp = SPECS[p.kind];
        const drag = Math.exp(-sp.drag * dt);
        p.vx = p.vx * drag + wind.x * push;
        p.vz = p.vz * drag + wind.y * push;
        p.vy *= p.kind === "spark" ? 0.98 : drag;
        if (p.kind === "spark") p.vy -= 2.5 * METER * dt;
        if (sp.gravity) p.vy -= sp.gravity * METER * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.spin += p.spinV * dt;
      }
      write();
      return particles.length > 0;
    },
    /** What is in the air now is gone; the lasting sources go on (a step's smoke must not drift into the next). */
    sweep() {
      particles.length = 0;
    },
    clear() {
      particles.length = 0;
      emitters.clear();
      write();
    },
    dispose() {
      scene.remove(soft.mesh, glow.mesh);
      for (const p of [soft, glow]) {
        p.geometry.dispose();
        p.material.dispose();
      }
      texture.dispose();
    },
  };
}

export type Vfx = ReturnType<typeof createVfx>;
