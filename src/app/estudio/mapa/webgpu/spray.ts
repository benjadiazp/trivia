// Spray in a storm: the wind tearing the tops off the waves near the camera
// (webgpu/water.ts makes it and feeds it its weather).
//
// Quads, each a tuft of spray that lives about a second, worked out in the
// vertex stage like the rain (webgpu/weather.ts): no buffer is written, and
// a paused story shows the same tufts. A tuft starts at a random spot of a
// box round the view and travels with the waves (at the speed of the
// largest), so if it starts on a crest it stays on that crest; it shows only
// on the high, breaking ones, read from the waves' own textures, and is blown
// on ahead of them, up and over.
import * as THREE from "three/webgpu";
import * as TSL from "three/tsl";
import { METER } from "../units";
import { BUDGET } from "../memory";
import { weatherUniforms } from "../weather";
import { hash, noise, shared, u, type N } from "./common";
import type { WaveField } from "./waterWaves";

// Typed loosely, as in the other files here.
const { Fn, attribute, cameraPosition, cross, float, floor, fract, length, max, mix, normalize, smoothstep, uniform, varying, vec2, vec3, vec4 } = TSL as N;

const COUNT = 12000;
/** The narrowest box round the view, metres (it doubles as the camera goes up). */
const BOX = 110;
/** No spray from this high over the water (metres): too small to see. */
const HIGH = 260;

function tufts(n: number) {
  const seed = new Float32Array(n * 16);
  const corner = new Float32Array(n * 8);
  const index = new Uint32Array(n * 6);
  let s = 4711;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const r = [rnd(), rnd(), rnd(), rnd()];
    for (let v = 0; v < 4; v++) {
      seed.set(r, (i * 4 + v) * 4);
      corner.set([v & 1, v >> 1], (i * 4 + v) * 2);
    }
    index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
  g.setAttribute("aCorner", new THREE.BufferAttribute(corner, 2));
  // A position the renderer wants; the node puts each vertex in its place.
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 12), 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/**
 * `depthAt`: the water's depth (metres, 0 or less on land) at a world x/z,
 * for the vertex stage.
 */
export function createSpray(waves: WaveField, depthAt: (w: N) => N) {
  const n = Math.round(COUNT * BUDGET.precipScale);
  const origin: N = uniform(new THREE.Vector3());
  // The box's middle (metres from the origin) and width.
  const box: N = uniform(new THREE.Vector3(0, 0, BOX));
  // The wind (m/s, along x and z), and how fast the largest waves travel (m/s).
  const wind: N = uniform(new THREE.Vector2(1, 0));
  const speed: N = uniform(5);
  const amount: N = uniform(0);
  const flash = shared(weatherUniforms.wFlash, 0);

  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide });
  const seed: N = attribute("aSeed", "vec4");
  const corner: N = attribute("aCorner", "vec2");
  const cv: N = varying(corner);
  const seedV: N = varying(seed);
  const shown: N = varying(float(0));
  m.positionNode = Fn(() => {
    const B: N = box.z;
    // Bigger tufts in a bigger box: as thick on screen from higher up.
    const big: N = B.div(BOX).sqrt();
    const life: N = seed.w.mul(0.5).add(0.9);
    const cycle: N = u.time.div(life).add(seed.z.mul(17));
    const k: N = floor(cycle);
    const age: N = fract(cycle);
    const seconds: N = age.mul(life);
    // Somewhere else each time; kept in place as the box moves (wrapped).
    const at: N = vec2(hash(vec2(k, seed.x.mul(91))), hash(vec2(seed.y.mul(57), k))).mul(B);
    const rel: N = fract(at.sub(box.xy).div(B)).sub(0.5).mul(B);
    const dir: N = normalize(wind);
    const gust: N = length(wind);
    const crestAt: N = box.xy.add(rel).add(dir.mul(speed).mul(seconds.sub(life.mul(0.5))));
    const d: N = waves.crest(crestAt);
    // Off the high, breaking crests, a little downwind of them.
    const rise: N = d.y.div(max(waves.height, 0.1));
    // A lake's short, steep squall waves are torn before they whiten; the
    // sea's long swells only where they break (else a haze lay over them).
    const steep: N = smoothstep(0.3, 0.5, rise).mul(smoothstep(1, 2.5, waves.height).oneMinus()).mul(0.85);
    const high: N = max(smoothstep(0.05, 0.25, rise).mul(smoothstep(0.08, 0.35, d.w)), steep);
    const wet: N = smoothstep(0.1, 0.5, depthAt(crestAt.mul(METER).add(origin.xz)));
    const edge: N = float(1).sub(smoothstep(0.38, 0.5, max(rel.x.abs(), rel.y.abs()).div(B)));
    const lift: N = waves.height.mul(1.2).add(0.7).min(4).mul(seed.y.mul(0.8).add(0.5));
    const up: N = lift.mul(seconds).sub(seconds.mul(seconds).mul(1.6));
    const p: N = vec3(crestAt.x.add(d.x), d.y.add(up).add(0.1), crestAt.y.add(d.z)).add(vec3(dir.x, 0, dir.y).mul(gust.mul(0.35).mul(seconds)));
    // A streak along the way it flies, opening as it goes.
    const cam: N = cameraPosition.sub(origin).div(METER);
    const toCam: N = normalize(cam.sub(p));
    const axis: N = normalize(vec3(dir.x, lift.sub(seconds.mul(3.2)).div(gust.mul(0.5).add(1)), dir.y));
    const side: N = normalize(cross(axis, toCam));
    const size: N = seed.x.mul(seed.x).mul(1.1).add(0.55).mul(age.mul(1.6).add(0.6)).mul(big).mul(waves.height.mul(0.35).add(0.45).min(1.3));
    const near: N = smoothstep(1, 4, length(cam.sub(p)));
    const on: N = high.mul(wet).mul(edge).mul(near).mul(amount);
    shown.assign(on.mul(smoothstep(0, 0.15, age)).mul(float(1).sub(age)));
    // Nothing to draw for the many off a crest: no pixels.
    const s: N = size.mul(on.greaterThan(0.02).select(1, 0));
    return p.add(axis.mul(corner.x.sub(0.5).mul(s).mul(2.1))).add(side.mul(corner.y.sub(0.5).mul(s))).mul(METER);
  })();
  m.colorNode = Fn(() => {
    // A ragged tuft: soft at its rim, torn into drops and wisps along the wind.
    const r: N = length(cv.sub(0.5)).mul(2);
    const q: N = cv.mul(vec2(5, 9)).add(seedV.xy.mul(40));
    const wisps: N = noise(q).mul(0.6).add(noise(q.mul(2.7)).mul(0.4));
    const a: N = smoothstep(1, 0.2, r).mul(smoothstep(0.25, 0.7, wisps));
    const light: N = mix(u.skyReflect, vec3(0.9), 0.55).mul(u.tint).add(flash.mul(0.7));
    return vec4(light, a.mul(shown));
  })();
  const mesh = new THREE.Mesh(tufts(n), m);
  mesh.frustumCulled = false;
  mesh.visible = false;
  // After the water, before the rain.
  mesh.renderOrder = 4;
  mesh.name = "spray";
  const fwd = new THREE.Vector3();
  return {
    mesh,
    /**
     * Each frame. `water`: the origin of the waves and the water's level
     * (world); `storm` 0-1; `wind` m/s toward `direction`; `peak`: the
     * waves' peak (rad/s); `look`: where the camera looks.
     */
    update(camera: THREE.Camera, look: THREE.Vector3, water: { x: number; y: number; z: number }, w: { storm: number; wind: number; direction: number; peak: number }) {
      const high = (camera.position.y - water.y) / METER;
      const k = Math.min(1, Math.max(0, (w.storm - 0.08) / 0.4)) * (1 - THREE.MathUtils.smoothstep(high, HIGH * 0.6, HIGH));
      mesh.visible = k > 0.01 && high > -1;
      if (!mesh.visible) return;
      amount.value = k;
      mesh.position.set(water.x, water.y, water.z);
      (origin.value as THREE.Vector3).set(water.x, water.y, water.z);
      (wind.value as THREE.Vector2).set(Math.cos(w.direction), Math.sin(w.direction)).multiplyScalar(Math.max(1, w.wind));
      speed.value = 9.81 / Math.max(0.3, w.peak);
      // Mostly in front of the camera, out to about where it looks.
      const reach = Math.max(high * 1.6, Math.min(400, camera.position.distanceTo(look) / METER));
      const B = BOX * 2 ** Math.max(0, Math.min(2, Math.round(Math.log2(reach / 60))));
      fwd.set(0, 0, -1).transformDirection(camera.matrixWorld).setY(0).normalize();
      (box.value as THREE.Vector3).set((camera.position.x - water.x) / METER + fwd.x * B * 0.4, (camera.position.z - water.z) / METER + fwd.z * B * 0.4, B);
    },
    dispose() {
      mesh.geometry.dispose();
      m.dispose();
    },
  };
}
