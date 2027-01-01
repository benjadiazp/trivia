// The weather's drawing (weather.ts gives the values): rain, snow,
// hail and blowing dust falling round the camera, rain splashing on the
// ground, lightning bolts, and what the weather does to the ground and the
// buildings (wet and darker, puddles that mirror the sky, rain rings in
// them, snow by altitude, dew glinting at dawn), and the mist that lies in
// the valleys (the scene's fog node).
//
// The falling things are a pure function of time and of each one's random
// numbers: a drop's place is worked out in the vertex stage from the clock
// (falling, carried by the wind, wrapped in a box round the camera), so no
// buffer is written each frame, a paused story shows the same drops, and a
// compute pass would add nothing. How many are drawn follows the rate (the
// draw range), so a drizzle costs a tenth of a downpour; the cost is mostly
// fill, so the streaks are thin and fade right in front of the eye.
import * as THREE from "three/webgpu";
import * as TSL from "three/tsl";
import { METER } from "../units";
import { weatherUniforms } from "../weather";
import { hash, noise, shared, skyAt, u, type N } from "./common";
import { BUDGET } from "../memory";

// Typed loosely, as in the other files here: TSL's types don't follow these chains.
const { Fn, If, abs, fog, fwidth, renderGroup, attribute, cameraPosition, clamp, cross, dot, exp, float, floor, fract, length, max, mix, normalize, positionWorld, pow, rangeFogFactor, reference, reflect, select, smoothstep, sqrt, step, texture, varying, vec2, vec3, vec4 } = TSL as N;

/** The weather's uniforms as nodes, made once. */
const W = {
  rain: shared(weatherUniforms.wRain, 0),
  snow: shared(weatherUniforms.wSnow, 0),
  hail: shared(weatherUniforms.wHail, 0),
  wet: shared(weatherUniforms.wWet, 0),
  snowLine: shared(weatherUniforms.wSnowLine, 9000),
  wind: shared(weatherUniforms.wWind, new THREE.Vector2()),
  flash: shared(weatherUniforms.wFlash, 0),
  mist: shared(weatherUniforms.wMist, 0),
  mistTop: shared(weatherUniforms.wMistTop, 0),
  dust: shared(weatherUniforms.wDust, 0),
  dew: shared(weatherUniforms.wDew, 0),
  cell: shared(weatherUniforms.wCell, new THREE.Vector4()),
  cellY: shared(weatherUniforms.wCellY, 0),
  yPerMeter: shared(weatherUniforms.wYPerMeter, 1),
};
export const weatherNodes = W;

type Kind = "rain" | "snow" | "hail" | "dust";
// Per kind: how many at the most (high quality), the box round the camera
// (metres across, metres high), the fall speed (m/s), how much the wind
// carries them, the size (m: length, width).
const KINDS: Record<Kind, { count: number; box: number; height: number; fall: number; carry: number; len: number; width: number }> = {
  rain: { count: 40000, box: 42, height: 22, fall: 8.5, carry: 0.55, len: 0.55, width: 0.004 },
  snow: { count: 22000, box: 60, height: 30, fall: 1.1, carry: 0.9, len: 0.022, width: 0.022 },
  hail: { count: 9000, box: 70, height: 40, fall: 15, carry: 0.3, len: 0.18, width: 0.03 },
  dust: { count: 9000, box: 90, height: 14, fall: 0.15, carry: 1.2, len: 0.25, width: 0.25 },
};

// Every kind starts at the same seed and the meshes leave together.
// A shared sequence keeps each drop in its place without four copies
// per quad or separate copies for snow, hail, dust and splashes.
function weatherSeeds(n: number) {
  const seed = new Float32Array(n * 4);
  let s = 12345;
  for (let i = 0; i < seed.length; i++) seed[i] = ((s = (s * 16807) % 2147483647) / 2147483647);
  return new THREE.InstancedBufferAttribute(seed, 4);
}

function quads(seeds: THREE.InstancedBufferAttribute, n: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.instanceCount = n;
  g.setAttribute("aSeed", seeds);
  g.setAttribute("aCorner", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  // A position the renderer wants. The node puts each vertex in its place.
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  return g;
}

function fallMaterial(kind: Kind) {
  const K = KINDS[kind];
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, forceSinglePass: true });
  const seed: N = attribute("aSeed", "vec4");
  const corner: N = attribute("aCorner", "vec2");
  const along: N = varying(corner.x);
  const across: N = varying(corner.y);
  const fadeV: N = varying(float(0));
  const t: N = u.time;
  m.positionNode = Fn(() => {
    const ypm: N = W.yPerMeter;
    const cellOn = W.cell.w.greaterThan(0.5);
    // The box: round the camera, or a story's storm cell (bigger, its drops
    // drawn larger the further the camera is, so they read from afar).
    const camM = vec3(cameraPosition.x.div(METER), cameraPosition.y.div(ypm), cameraPosition.z.div(METER));
    const cellM = vec3(W.cell.x.div(METER), W.cellY.div(ypm), W.cell.y.div(METER));
    const B: N = select(cellOn, max(W.cell.z.div(METER).mul(2), K.box), float(K.box));
    const H: N = select(cellOn, float(K.height * 12), float(K.height));
    const center: N = select(cellOn, cellM.add(vec3(0, H.mul(0.5), 0)), camM);
    // Outside the cell, by how far the camera is from its edge (and above its ground).
    const outside = length(vec2(max(length(camM.xz.sub(cellM.xz)).sub(W.cell.z.div(METER)), 0), max(camM.y.sub(cellM.y), 0)));
    const big: N = select(cellOn, max(1, outside.div(kind === "hail" ? 28 : 70)), float(1));
    // Falling, and carried by the wind (with a flutter for snow and dust).
    const speed = seed.w.mul(0.3).add(0.85).mul(K.fall);
    const flutter = kind === "snow" || kind === "dust" ? vec2(seed.x.mul(40).add(t.mul(1.3)).sin(), seed.z.mul(40).add(t.mul(1.1)).cos()).mul(kind === "dust" ? 1.5 : 0.4) : vec2(0);
    const drift: N = W.wind.mul(K.carry).add(flutter);
    const px: N = seed.x.mul(B).add(drift.x.mul(t)).sub(center.x);
    const pz: N = seed.z.mul(B).add(drift.y.mul(t)).sub(center.z);
    const py: N = seed.y.mul(H).sub(speed.mul(t)).sub(center.y);
    const rel = vec3(fract(px.div(B)).sub(0.5).mul(B), fract(py.div(H)).sub(0.5).mul(H), fract(pz.div(B)).sub(0.5).mul(B));
    const posM: N = center.add(rel);
    // A streak along its motion (rain, hail), a flake facing the camera (snow, dust).
    const vel = normalize(vec3(drift.x, speed.negate(), drift.y));
    const toCam = normalize(camM.sub(posM));
    const dist = length(camM.sub(posM));
    // At least about a pixel wide, so far drops don't shimmer in and out.
    const width = max(float(K.width).mul(big), dist.mul(0.0011));
    const streak = kind === "rain" || kind === "hail";
    const axis: N = streak ? vel : normalize(cross(toCam, vec3(0, 1, 0)).cross(toCam));
    const side: N = normalize(cross(axis, toCam));
    const len = streak ? float(K.len).mul(big).mul(speed.div(K.fall)) : width;
    const p = posM.add(axis.mul(corner.x.sub(0.5).mul(len))).add(side.mul(corner.y.sub(0.5).mul(width)));
    // Shown by the rate (the rest of the instances hidden), faded right
    // in front of the eye and at the box's edge.
    const rate: N = kind === "rain" ? W.rain : kind === "snow" ? W.snow : kind === "hail" ? W.hail : W.dust;
    const shown = step(seed.w, rate.mul(1.05));
    const near = smoothstep(0.35, 1.6, dist.div(big));
    const edge = float(1).sub(smoothstep(0.38, 0.5, max(abs(rel.x), abs(rel.z)).div(B)));
    fadeV.assign(shown.mul(near).mul(edge));
    return vec3(p.x.mul(METER), p.y.mul(ypm), p.z.mul(METER));
  })();
  m.colorNode = Fn(() => {
    // Lit by the sky (its tint by the hour) and the flash.
    const light: N = mix(u.skyReflect, vec3(0.85), 0.45).mul(u.tint).add(W.flash.mul(0.8));
    if (kind === "rain") {
      const a = smoothstep(0, 0.35, along).mul(smoothstep(1, 0.6, along)).mul(float(1).sub(abs(across.sub(0.5)).mul(2)));
      return vec4(light.mul(1.2), a.mul(fadeV).mul(0.5));
    }
    const r = length(vec2(along, across).sub(0.5)).mul(2);
    if (kind === "hail") {
      const a = smoothstep(1, 0.5, r);
      return vec4(mix(light, vec3(0.92, 0.95, 1), 0.5), a.mul(fadeV).mul(0.85));
    }
    if (kind === "snow") {
      const a = smoothstep(1, 0.3, r);
      return vec4(mix(light, vec3(1), 0.55), a.mul(fadeV).mul(0.9));
    }
    const a = smoothstep(1, 0, r).mul(0.18);
    return vec4(vec3(0.72, 0.6, 0.42).mul(u.tint), a.mul(fadeV));
  })();
  return m;
}

/**
 * With the camera over water, the height under which nothing is ground (world
 * units); far down over land. The ground's picture gives still water over the
 * sea, and a deck in a trough lies under that: the rings lay in the air over
 * the planks and across the men. (Out on the water the waves cover them.)
 */
const overWater = { value: -1e9 };

/** Rain splashing on the ground round the view's target: rings that grow and fade. */
function splashMaterial(height: { tex: { value: THREE.Texture }; texCenter: { value: THREE.Vector2 }; span: { value: number }; fade: { value: number } }) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, forceSinglePass: true });
  const seed: N = attribute("aSeed", "vec4");
  const corner: N = attribute("aCorner", "vec2");
  const phase: N = varying(float(0));
  const cv: N = varying(corner);
  const texCenter = shared(height.texCenter, new THREE.Vector2());
  const span = shared(height.span, 0);
  const fade = shared(height.fade, 0);
  const water = shared(overWater, -1e9);
  const heightTex: N = texture(height.tex.value);
  heightTex.onRenderUpdate(() => height.tex.value);
  m.positionNode = Fn(() => {
    // Each splash comes back somewhere else after it fades.
    const cycle = u.time.mul(seed.w.mul(0.6).add(1.4)).add(seed.y.mul(7));
    const n = floor(cycle);
    phase.assign(fract(cycle));
    const r = sqrt(hash(vec2(n, seed.x.mul(91)))).mul(14);
    const a = hash(vec2(seed.z.mul(57), n)).mul(6.2831);
    const camXZ = vec2(cameraPosition.x, cameraPosition.z);
    const world = camXZ.add(vec2(a.cos(), a.sin()).mul(r).mul(METER));
    const uvG = world.sub(texCenter).div(span).add(0.5);
    const ground = (texture(height.tex.value, uvG) as N).level(0).r;
    const size = float(0.32).mul(METER).mul(step(seed.x, W.rain)).mul(step(0.01, fade)).mul(step(water, ground));
    return vec3(world.x.add(corner.x.sub(0.5).mul(size)), ground.add(W.yPerMeter.mul(0.02)), world.y.add(corner.y.sub(0.5).mul(size)));
  })();
  m.colorNode = Fn(() => {
    const d = length(cv.sub(0.5)).mul(2);
    const ring = smoothstep(0.12, 0, abs(d.sub(phase.mul(0.9).add(0.1))));
    const a = ring.mul(float(1).sub(phase)).mul(0.5);
    return vec4(mix(u.skyReflect, vec3(0.9), 0.5).mul(u.tint), a);
  })();
  void heightTex;
  return m;
}

/** A lightning bolt: a jagged ribbon of light from the cloud base to the ground, flickering. */
function boltMesh() {
  const g = new THREE.BufferGeometry();
  const SEG = 64;
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SEG * 2 * 2 * 3 * 2), 3));
  // A plain material, its opacity set each frame (the flicker).
  const m = new THREE.MeshBasicNodeMaterial({ color: "#e6edff", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  const glow = {
    set value(v: number) {
      m.opacity = Math.min(1, v);
    },
    get value() {
      return m.opacity;
    },
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh,
    glow,
    /** Drawn from (x, top, z) down to (x, ground, z), world units; `seed` its shape; `width` world units. */
    shape(x: number, top: number, ground: number, z: number, seed: number, width: number, camera: THREE.Camera) {
      let s = Math.floor(seed * 1e6) + 1;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
      const pts: THREE.Vector3[] = [];
      const h = top - ground;
      const horiz = h * 0.12;
      let px = x;
      let pz = z;
      // The main channel, zigzagging down, and one branch off it.
      for (let i = 0; i <= SEG / 2; i++) {
        const k = i / (SEG / 2);
        px += rnd() * horiz * 0.25;
        pz += rnd() * horiz * 0.25;
        pts.push(new THREE.Vector3(px, top - h * k, pz));
      }
      const branchAt = Math.floor(SEG / 6);
      const branch: THREE.Vector3[] = [pts[branchAt].clone()];
      for (let i = 1; i <= SEG / 2 - 1; i++) {
        const last = branch[branch.length - 1];
        branch.push(new THREE.Vector3(last.x + rnd() * horiz * 0.3 + horiz * 0.03, last.y - h * 0.012, last.z + rnd() * horiz * 0.3));
      }
      const pos = g.getAttribute("position") as THREE.BufferAttribute;
      const toCam = new THREE.Vector3();
      const side = new THREE.Vector3();
      let o = 0;
      const ribbon = (line: THREE.Vector3[], w: number) => {
        for (let i = 0; i < line.length - 1; i++) {
          const a = line[i];
          const b = line[i + 1];
          toCam.copy(camera.position).sub(a).normalize();
          side.copy(b).sub(a).cross(toCam).normalize().multiplyScalar(w);
          const quad = [a.clone().add(side), a.clone().sub(side), b.clone().add(side), a.clone().sub(side), b.clone().sub(side), b.clone().add(side)];
          for (const q of quad) if (o < pos.count) pos.setXYZ(o++, q.x, q.y, q.z);
        }
      };
      ribbon(pts, width);
      ribbon(branch, width * 0.5);
      g.setDrawRange(0, o);
      pos.needsUpdate = true;
    },
  };
}

export type WeatherView = ReturnType<typeof createWeatherView>;

/**
 * The falling things, the splashes and the bolts, added to `scene`.
 * `quality`: 0 none, 1 half, 2 full. `grass`: the grass's height picture
 * round the target (splashes stand on it).
 */
export function createWeatherView(opts: {
  scene: THREE.Scene;
  quality: number;
  grass: { tex: { value: THREE.Texture }; texCenter: { value: THREE.Vector2 }; span: { value: number }; fade: { value: number } } | null;
}) {
  const group = new THREE.Group();
  group.name = "weather";
  opts.scene.add(group);
  const countOf = (kind: Kind) => Math.round(KINDS[kind].count * BUDGET.precipScale);
  const names = Object.keys(KINDS) as Kind[];
  const seeds = weatherSeeds(Math.max(1600, ...names.map(countOf)));
  // Each particle is a flat card. A single two-sided pass draws both
  // orientations without submitting all the invisible backs separately.
  const kinds = names.map((kind) => {
    const n = countOf(kind);
    const mesh = new THREE.Mesh(quads(seeds, n), fallMaterial(kind));
    mesh.frustumCulled = false;
    mesh.visible = false;
    // After the cloud layers and the water (which covers the transparent things drawn before it).
    mesh.renderOrder = 20;
    group.add(mesh);
    return { kind, mesh, n };
  });
  const splashes = opts.grass ? new THREE.Mesh(quads(seeds, 1600), splashMaterial(opts.grass)) : null;
  if (splashes) {
    splashes.frustumCulled = false;
    splashes.visible = false;
    group.add(splashes);
  }
  const bolt = boltMesh();
  // After the water, which is drawn over the transparent things before it.
  bolt.mesh.renderOrder = 20;
  group.add(bolt.mesh);
  let quality = opts.quality;
  let boltAt = -Infinity;
  const rates = { rain: weatherUniforms.wRain, snow: weatherUniforms.wSnow, hail: weatherUniforms.wHail, dust: weatherUniforms.wDust };

  return {
    group,
    setQuality(q: number) {
      quality = q;
    },
    clearBolt() {
      boltAt = -Infinity;
    },
    /** A strike: its bolt where the weather put it (metres from the camera, ground y from `groundAt`). */
    strike(s: { x: number; z: number; distance: number; seed: number; at: number; hold?: number }, camera: THREE.Camera, groundAt: (x: number, z: number) => number) {
      // A bolt held for a picture stays.
      if (!s.hold && boltAt > s.at) return;
      // A strike forced by hand (held for a picture) falls in front of the camera.
      const ahead = s.hold ? new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize() : null;
      const x = camera.position.x + (ahead ? ahead.x * s.distance : s.x) * METER;
      const z = camera.position.z + (ahead ? ahead.z * s.distance : s.z) * METER;
      const g = groundAt(x, z);
      const top = g + 1300 * weatherUniforms.wYPerMeter.value;
      weatherUniforms.wStrike.value.set(x, (g + top) / 2, z);
      // Too far, it only lights the sky (and the water under it).
      if (s.distance > 9000) return;
      bolt.shape(x, top, g, z, s.seed, Math.max(2, s.distance * 0.0012) * METER, camera);
      boltAt = s.at + (s.hold ?? 0);
    },
    /** Each frame: what is shown and how many. `water`: the still water's height under the camera (world units), null over land. */
    update(seconds: number, water: number | null = null) {
      overWater.value = water === null ? -1e9 : water + weatherUniforms.wYPerMeter.value;
      const k = quality >= 2 ? 1 : quality === 1 ? 0.5 : 0;
      for (const { kind, mesh, n } of kinds) {
        const rate = rates[kind].value;
        const count = Math.ceil(n * k * Math.min(1, rate * 1.05));
        mesh.visible = count > 0 && rate > 0.002;
        // Seeds are spread evenly; the shader hides those over the rate, so
        // drawing past `count` only costs vertices.
        mesh.geometry.instanceCount = count;
      }
      if (splashes) splashes.visible = k > 0 && weatherUniforms.wRain.value > 0.05 && opts.grass!.fade.value > 0.01;
      const t = seconds - boltAt;
      bolt.mesh.visible = t > -30 && t < 0.45;
      bolt.glow.value = bolt.mesh.visible ? Math.max(0, Math.exp(-Math.max(0, t) * 10) + 0.7 * (t > 0.15 ? Math.exp(-(t - 0.15) * 14) : 0)) : 0;
      return kinds.some((x) => x.mesh.visible) || bolt.mesh.visible;
    },
    dispose() {
      for (const { mesh } of kinds) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      splashes?.geometry.dispose();
      (splashes?.material as THREE.Material | undefined)?.dispose();
      bolt.mesh.geometry.dispose();
      (bolt.mesh.material as THREE.Material).dispose();
      opts.scene.remove(group);
    },
  };
}

/**
 * The ground under the weather (webgpu/ground.ts, before the tint): snow
 * above the snow line on gentle slopes, wet and darker in the rain, puddles
 * on the flat close in that mirror the sky with rain rings in them, dew
 * glinting at dawn, the flash. `ground`: x/z measured from near the camera
 * (precise for fine noise); `world`: the point;
 * `nrm`: its normal; `px`: world units a pixel spans; `water`: rivers and
 * lakes (left alone). No derivative or implicit-level texture inside the branches
 * (some test per pixel): in fair weather a pixel below the snow line pays two tests.
 */
export function weatherGround(color: N, ground: N, world: N, nrm: N, px: N, water: N) {
  const land = float(1).sub(water);
  // Snow: by altitude (the relief is exaggerated from afar, so in metres),
  // ragged at its edge, not on steep faces; only pixels near the snow line
  // pay for it.
  const meters = world.y.div(W.yPerMeter);
  const snow: N = float(0).toVar();
  If(meters.greaterThan(W.snowLine.sub(select(px.greaterThan(20 * METER), float(960), float(400)))), () => {
    // Ragged by the absolute place (coarse enough to be precise anywhere),
    // as the roofs are (weatherOnSurface): their snow and the ground's meet.
    // It lies lower where the ground is gentle: steeper slopes shed it.
    // From far off the belt it thins out over is wider: hilltops only just
    // over the line were white specks all over the dark woods below it.
    const soft = clamp(px.div(METER).sub(20), 0, 90).add(clamp(px.div(METER).sub(110), 0, 200));
    snow.assign(smoothstep(W.snowLine.sub(110).sub(soft), W.snowLine.add(190).add(soft), meters.add(snowRagged(world.xz, px)).sub(float(1).sub(nrm.y).mul(500))).mul(smoothstep(0.5, 0.78, nrm.y)).mul(land));
    const lit = max(dot(nrm, u.sunDirection), 0).mul(0.5).add(0.62);
    color.assign(mix(color, vec3(0.86, 0.89, 0.94).mul(lit), snow.mul(mix(float(0.95), float(0.7), smoothstep(20 * METER, 200 * METER, px)))));
  });
  // The rest only in wet weather, at dawn with dew, or in a flash.
  If(W.wet.add(W.dew).add(W.flash).greaterThan(0.001), () => {
    // Wet: darker and a little richer.
    const wet = W.wet.mul(land).mul(float(1).sub(snow));
    color.mulAssign(float(1).sub(wet.mul(0.32)));
    // Puddles on the flat, close in.
    const close = float(1).sub(smoothstep(0.00004, 0.0003, px));
    const flat = smoothstep(0.985, 0.996, nrm.y);
    // The puddles' patches only where they can matter: flat and close in.
    If(close.mul(flat).mul(W.wet).greaterThan(0.01), () => {
    const patch = smoothstep(0.6, 0.68, noise(ground.div(METER * 2.6)).mul(0.7).add(noise(ground.div(METER * 0.7)).mul(0.3)));
    const puddle = patch.mul(flat).mul(close).mul(smoothstep(0.45, 0.8, wet));
    If(puddle.greaterThan(0.01), () => {
      // Rain rings: one in each cell of 30 cm, each at its own moment.
      const q = ground.div(METER * 0.3);
      const id = floor(q);
      const f = fract(q).sub(0.5);
      const ph = fract(u.time.mul(1.2).add(hash(id)));
      const d = length(f);
      const ring = smoothstep(0.05, 0, abs(d.sub(ph.mul(0.45)))).mul(float(1).sub(ph)).mul(W.rain);
      const n = normalize(vec3(f.x.mul(ring).mul(0.6), 1, f.y.mul(ring).mul(0.6)));
      const view = normalize(cameraPosition.sub(world));
      const r = reflect(view.negate(), n);
      const fres = pow(float(1).sub(clamp(dot(n, view), 0, 1)), 5).mul(0.7).add(0.25);
      const sky = skyAt(r, float(0.5));
      color.assign(mix(color, mix(color.mul(0.5), sky, fres), puddle));
    });
    });
    // Dew: tiny glints toward the sun at dawn.
    If(W.dew.greaterThan(0.01).and(close.greaterThan(0.01)), () => {
      // Round drops of 4 to 8 mm, each at its own place in its 5 cm cell, never
      // drawn under a pixel wide but fainter instead. (A whole cell lit up was
      // an orange square on the ground, 2.5 cm wide.)
      const q: N = ground.div(METER * 0.05);
      const cell: N = floor(q);
      const [h1, h2]: N[] = [hash(cell), hash(cell.add(17.3))];
      const off: N = q.sub(cell).sub(0.5).sub(vec2(h2.sub(0.5), fract(h2.mul(7.3)).sub(0.5)).mul(0.6));
      const r: N = fract(h1.mul(91)).mul(0.04).add(0.04);
      const wide: N = clamp(max(r, px.div(METER * 0.05).mul(0.7)), 0, 0.3);
      const g = step(0.985, h1).mul(smoothstep(wide, wide.mul(0.3), length(off))).mul(r.div(wide).mul(r.div(wide)));
      const toSun = max(dot(normalize(cameraPosition.sub(world)), u.sunDirection.mul(vec3(-1, 1, -1))), 0);
      // (Half the sun's colour: a drop mirrors the pale sky too.)
      color.addAssign(mix(u.sunColor, vec3(dot(u.sunColor, vec3(0.3, 0.59, 0.11))), 0.5).mul(g.mul(W.dew).mul(close).mul(land).mul(toSun.mul(0.8).add(0.4))));
    });
    color.mulAssign(W.flash.mul(1.2).add(1));
  });
}


/** The snow's ragged edge (weatherGround uses the very same): metres added to a point's height before it meets the snow line. */
// Drifts of every size, each turned from the one before and the large ones
// pulled about by a wider noise: from one square-celled noise (180 m) alone,
// a plateau near the snow line was torn foam with straight edges.
// Each size goes away before it is smaller than a couple of pixels (`px`:
// world units a pixel spans; none given: all of them).
const snowRagged = (ground: N, px?: N): N => {
  const p: N = ground.div(METER);
  const pull: N = vec2(noise(p.div(430)), noise(p.div(430).add(71))).sub(0.5).mul(1.6);
  const turned = (k: number, c: number, s: number): N => vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c))).div(k);
  const drift = (at: N, size: number, metres: number): N => {
    const n: N = noise(at).sub(0.5).mul(metres);
    return px ? n.mul(float(1).sub(smoothstep(size * 0.15 * METER, size * 0.5 * METER, px))) : n;
  };
  // From high up those are gone and the coarse heights alone drew the edge:
  // smooth white lumps, as clouds. There drifts of some kilometres tear it.
  const high: N = float(0).toVar();
  if (px)
    If(px.greaterThan(20 * METER), () => {
      high.assign(noise(turned(1400, 0.6, 0.8)).sub(0.5).mul(480).add(noise(turned(520, 0.28, -0.96)).sub(0.5).mul(200)).mul(smoothstep(20 * METER, 90 * METER, px)));
    });
  return drift(turned(260, 0.8, 0.6).add(pull), 260, 170).add(drift(turned(83, 0.43, -0.9).add(pull), 83, 95)).add(drift(turned(24, 0.95, 0.31), 24, 60)).add(high);
};


/**
 * Dew on a thing's own colour (the ground has its own above): a pale film
 * where the drops lie thick, `much` 0-1 (a roof's top, a blade's tip), and
 * close by, single drops that catch the low sun. Nothing is worked out
 * without dew.
 */
export const dewed = (rgb: N, much: N): N =>
  Fn(() => {
    const c: N = vec3(rgb).toVar();
    If(W.dew.mul(much).greaterThan(0.01), () => {
      const film = W.dew.mul(much);
      const grey = c.dot(vec3(0.3, 0.59, 0.11));
      c.assign(mix(c, vec3(0.92, 0.97, 1).mul(grey.mul(0.75).add(0.16)), film.mul(0.5)));
      const near = smoothstep(METER * 70, METER * 12, length(cameraPosition.sub(positionWorld)));
      If(near.greaterThan(0.01), () => {
        const p = positionWorld.div(METER * 0.03);
        const drop = step(0.985, hash(floor(p.xz.add(p.y.mul(vec2(0.71, 1.37))))));
        const toSun = max(dot(normalize(cameraPosition.sub(positionWorld)), u.sunDirection.mul(vec3(-1, 1, -1))), 0);
        c.addAssign(u.sunColor.mul(drop.mul(film).mul(near).mul(toSun.mul(1.6).add(0.5))));
      });
    });
    return c;
  })();

/**
 * The dew's drops on a leaf, seen from a few metres: round beads of every
 * size hanging where they gathered, more of them toward its tip, each with
 * its bright point toward the sun and its darker foot. (The single drops
 * above are one pixel each: they sparkle as one walks, and in a still picture
 * read as nothing.) `at`: metres across and along the leaf; `own`: 0-1, the
 * leaf's own; `much`: 0-1, up the leaf. Gives the colour and what it shines.
 */
export function dewBeads(rgb: N, at: N, own: N, much: N): { color: N; shine: N } {
  const both: N = Fn(() => {
    const c: N = vec4(rgb, 0).toVar();
    If(W.dew.mul(much).greaterThan(0.02), () => {
      // The mist of drops too small to see one by one: silver toward the tips.
      c.assign(vec4(mix(c.rgb, vec3(0.42, 0.47, 0.47), W.dew.mul(much).mul(much).mul(0.32)), 0));
      // How much of the leaf a pixel covers: too much for a drop, no drops.
      const px: N = length(fwidth(at));
      const bead = (size: number, share: number, own2: N) => {
        const q: N = at.div(size).add(own2.mul(vec2(37, 91)));
        const cell: N = floor(q);
        const [h1, h2]: N[] = [hash(cell), hash(cell.add(17.3))];
        const r: N = h1.mul(0.24).add(0.14);
        const off: N = q.sub(cell).sub(0.5).sub(vec2(h2.sub(0.5), fract(h2.mul(7.3)).sub(0.5)).mul(0.4));
        const d: N = length(off).div(r);
        const there: N = step(fract(h1.mul(13.7)), much.mul(share).mul(W.dew.mul(0.5).add(0.5))).mul(smoothstep(size * 0.5, size * 0.2, px));
        const inside: N = smoothstep(1, 0.8, d).mul(there);
        // Lit through from above: its foot bright, a point of sun near its top.
        const body: N = smoothstep(0.5, -0.9, off.y.div(r));
        const point: N = smoothstep(0.5, 0.12, length(off.div(r).sub(vec2(-0.28, 0.35)))).mul(there);
        c.assign(vec4(mix(c.rgb, c.rgb.mul(0.7).add(vec3(0.3, 0.34, 0.36).mul(body.mul(0.9).add(0.35))), inside.mul(0.85)), max(c.w, point)));
      };
      // (Larger than life, like the blades they hang on: true to size, a few
      // millimetres, they were lost from three metres up.)
      bead(0.085, 0.6, own);
      bead(0.042, 0.8, own.add(0.37));
    });
    return c;
  })();
  return { color: both.rgb, shine: u.sunColor.mul(both.w).mul(W.dew).mul(1.5) };
}

/** The most snowRagged adds to a height (half of its three sizes' metres, 170, 95 and 60, and a little). */
const RAGGED = 163;

/** How much snow lies on what is open to the sky at a height (world y) and a place: the ground's own line and ragged edge. */
export const snowLies = (y: N, place: N): N => smoothstep(W.snowLine.sub(60), W.snowLine.add(120), y.div(W.yPerMeter).add(snowRagged(place)));

/**
 * For a building's material: how wet a face is (tops more) and how much snow
 * lies on it, from its world point. `roofs`: a house made by Meshy, whose
 * roof is a rough skin of small faces turned every way: snow fills it, so
 * all but its walls whiten (by the flat tops alone it came out in rags).
 */
export const weatherOnSurface = (up: N, roofs = false) => {
  const top = smoothstep(0.6, 0.9, up);
  const lies = roofs ? smoothstep(0.3, 0.6, up) : top;
  const wet = W.wet.mul(mix(0.55, 1, top));
  // The same ragged edge as the ground's, so a roof whitens with the
  // hillside around it: without it, at a snow line near the town's own
  // height the ground went full white while the roofs stayed half bare.
  // Worked out only on what faces up, and only where the line can reach:
  // the ragged edge is twenty hashes a pixel, paid by every wall and house in
  // every weather, and moves the height by at most RAGGED metres.
  const snow: N = Fn(() => {
    const k: N = float(0).toVar();
    If(lies.greaterThan(0).and(positionWorld.y.div(W.yPerMeter).add(RAGGED).greaterThan(W.snowLine.sub(60))), () => {
      k.assign(lies.mul(snowLies(positionWorld.y, positionWorld.xz)));
    });
    return k;
  })();
  return { wet, snow };
};

/**
 * The scene's fog with the valleys' mist (scene.fogNode): the usual fog by
 * distance (`fog`, scene.ts sets its range each frame), and below the
 * mist's top a white fog that thickens with depth and distance.
 */
export function weatherFogNode(sceneFog: THREE.Fog) {
  const color: N = reference("color", "color", sceneFog).setGroup(renderGroup);
  const near: N = reference("near", "float", sceneFog).setGroup(renderGroup);
  const far: N = reference("far", "float", sceneFog).setGroup(renderGroup);
  const base: N = rangeFogFactor(near, far);
  const below = W.mistTop.sub(positionWorld.y).div(W.yPerMeter).max(0);
  const dist = length(cameraPosition.sub(positionWorld)).div(METER);
  // The mist lies on the ground: a camera far above its top (a town from
  // the air, the whole map) would see every lowland and the sea veiled
  // white, so it thins as the camera climbs and is gone from high up.
  const camAbove = cameraPosition.y.sub(W.mistTop).div(W.yPerMeter);
  const fade = float(1).sub(smoothstep(600, 3000, camAbove));
  const mist = float(1).sub(exp(dist.mul(smoothstep(0, 150, below)).mul(W.mist).mul(-0.0025))).mul(0.9).mul(fade);
  const mistColor = mix(color, vec3(0.86, 0.87, 0.89).mul(u.tint), 0.8);
  const k = max(base, mist);
  const c = mix(color, mistColor, mist.div(max(k, 1e-4)).min(1));
  return fog(c, k);
}
