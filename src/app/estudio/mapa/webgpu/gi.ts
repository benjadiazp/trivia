// The light of the land (row 48): how much of the sky each
// point sees, and the light that reaches it from the sky and bounced off the
// land round it, instead of the same hemisphere light everywhere.
//
// Two fields round the camera, worked out in giWorker.ts from the ground as
// drawn (giWorker.ts says how):
// - «Luz del cielo» (sky visibility, `?cielo=0|1`): RGBA8, the share of the
//   sky a point sees (cos²-weighted over 16 horizons) and the bent normal.
//   Near (25 m, 6.4 km) and far (200 m, 51 km). Valleys, gorges and the foot
//   of a cliff get less of the sky's light; ridges and plains keep it all.
// - «Luz rebotada» (irradiance probes, `?sondas=0|1`): every 100 m near and
//   800 m far, the light from every direction (sky above the horizon, the
//   sunlit or shaded land below it) as two bands of spherical harmonics,
//   recomputed in the worker when the hour, the weather or the windows
//   change (tens of ms off the main thread; stored bakes per hour would be
//   ~1 MB per window per hour for nothing the worker can't redo at once).
//   It replaces the hemisphere light in the materials that read it, so open
//   flat ground looks as before at every hour (the probes are calibrated to
//   the hemisphere), and the shape of the land moves the light round.
//
// One TSL function per use, read by every material that takes part (the
// ground, the models and great buildings, the masonry and the streets):
// compiled in from the start and switched by uniforms, so a switch in
// Gráficos builds nothing. Where both switches start off (the phones'
// default), nothing is compiled in and no worker runs: turning them on then
// reloads the page (GraphicsPanel).
//
// How the occlusions stack: the models' own baked AO (and the code-built
// buildings' vertex AO) times the sky visibility, on the indirect light
// only; GTAO, when shadows are on, on top in screen space. Direct sunlight
// is never touched (the shadow maps do that).
import * as THREE from "three/webgpu";
import { Fn, If, float, materialReference, max, min, mix, normalWorld, positionWorld, renderGroup, smoothstep, texture, uniform, varying, vec3, vec4 } from "three/tsl";
import { blobWorker } from "../bundledWorker";
import { giWorkerProgram, type GiAnswer, type GiAsk, type GiLight } from "./giWorker";
import { currentGraphics } from "../graphics";
import { skyColor, skyHemi, skyMood, skyUniforms } from "../sky";
import type { FrameWork } from "../frameWork";
import { METER } from "../units";
import { u, type N } from "./common";

// Mirrors of giWorker.ts's constants (inside its program).
const GI_PROBE_EVERY = 4;
const GI_SKY_AZ = 16;
const GI_SKY_EL = 6;

/** Samples across each window. */
const N_ = 256;
const M_ = N_ / GI_PROBE_EVERY;
const LEVELS = [
  { step: 25 * METER, recenter: 0.16, snap: 32 },
  { step: 200 * METER, recenter: 1.28, snap: 32 },
] as const;

const g0 = typeof window === "undefined" ? null : currentGraphics();
/** Compiled into the materials: either switch on as the page loaded. */
export const GI_BUILT = !!g0 && (g0.skyLight || g0.bounce);
/**
 * The probes compiled in: «Luz rebotada» on as the page loaded. They are
 * the costly part (eight reads per pixel in the ground and every lit
 * material); off at load, the materials read only the sky field.
 */
export const PROBES_BUILT = !!g0 && g0.bounce;

// --- Uniforms and textures every material reads ---------------------------------------
const shared = <T>(v: T): N => uniform(v as N).setGroup(renderGroup);
export const giUniforms = {
  sky: shared(0),
  probes: shared(0),
  /** The near and far windows of the sky field: x0, z0, 1/size, on. */
  visNear: shared(new THREE.Vector4(0, 0, 1, 0)),
  visFar: shared(new THREE.Vector4(0, 0, 1, 0)),
  /** The probes' windows: centre of the first probe (x, z), 1/(m·spacing), on. */
  probeNear: shared(new THREE.Vector4(0, 0, 1, 0)),
  probeFar: shared(new THREE.Vector4(0, 0, 1, 0)),
  /** The hemisphere light now (sky.ts, with a lightning flash), colour × intensity. */
  hemiSky: shared(new THREE.Color()).onRenderUpdate(() => skyHemi.sky),
  hemiGround: shared(new THREE.Color()).onRenderUpdate(() => skyHemi.ground),
  /** The flash's (or a story's fill's) share of the hemisphere light, per channel (the probes were worked out without it). */
  flash: shared(new THREE.Color(1, 1, 1)).onRenderUpdate(() => skyHemi.flash),
};

const emptyArray = (type: THREE.TextureDataType, layers: number) => {
  const data = type === THREE.HalfFloatType ? new Uint16Array(4 * layers) : new Uint8Array(4 * layers);
  const t = new THREE.DataArrayTexture(data, 1, 1, layers);
  t.type = type;
  t.format = THREE.RGBAFormat;
  // Linear, as the real ones: a nearest texture gets no sampler, and a shader
  // built off the frame while the first answer took its place had one more
  // binding than its layout. Its pipeline failed for good, and what it draws
  // was missing until a reload (2026-12-23).
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};
const textures = {
  vis: emptyArray(THREE.UnsignedByteType, 2),
  probes: emptyArray(THREE.HalfFloatType, 8),
};

const visTexture = (uv: N, layer: number): N => (texture(textures.vis, uv) as N).depth(layer).level(0).onRenderUpdate(() => textures.vis);
const probeTexture = (uv: N, layer: number): N => (texture(textures.probes, uv) as N).depth(layer).level(0).onRenderUpdate(() => textures.probes);

/** 1 inside a window, fading out over its last 8 %. */
const inside = (uv: N, box: N): N => smoothstep(0, 0.08, min(min(uv.x, uv.x.oneMinus()), min(uv.y, uv.y.oneMinus()))).mul(box.w);

/** The hemisphere light's irradiance for a world normal (three's HemisphereLightNode). */
export const hemiAt = (n: N): N => mix(giUniforms.hemiGround, giUniforms.hemiSky, n.y.mul(0.5).add(0.5));

/** The sky field at a world x/z: visibility (1 open) and the bent normal. */
export function giField(p: N) {
  const uN = p.sub(giUniforms.visNear.xy).mul(giUniforms.visNear.z);
  const uF = p.sub(giUniforms.visFar.xy).mul(giUniforms.visFar.z);
  const near: N = visTexture(uN, 0);
  const far: N = visTexture(uF, 1);
  const open = vec4(1, 0.5, 0.5, 1);
  const f: N = mix(mix(open, far, inside(uF, giUniforms.visFar)), near, inside(uN, giUniforms.visNear));
  const bx = f.y.mul(2).sub(1);
  const bz = f.z.mul(2).sub(1);
  const bent = vec3(bx, max(0.05, float(1).sub(bx.mul(bx)).sub(bz.mul(bz))).sqrt(), bz);
  return { v: f.x, bent };
}

/** The probes' irradiance for a world normal at a world x/z, and their own sky visibility. */
export function giProbe(n: N, p: N) {
  const read = (box: N, base: number) => {
    const uv = p.sub(box.xy).mul(box.z);
    const a: N = probeTexture(uv, base);
    const e = a.rgb.add(probeTexture(uv, base + 1).rgb.mul(n.x)).add(probeTexture(uv, base + 2).rgb.mul(n.y)).add(probeTexture(uv, base + 3).rgb.mul(n.z));
    // Two bands ring a little: on a valley floor the light from below came
    // out near 0 where the ground under it lights it about as on open
    // ground. Held at most of the hemisphere's light from below.
    return { e: max(e, giUniforms.hemiGround.mul(0.7)), vc: a.a, k: inside(uv, box) };
  };
  const near = read(giUniforms.probeNear, 0);
  const far = read(giUniforms.probeFar, 4);
  // Past both windows: the hemisphere itself.
  // The probes as baked, by the sky light's share now (sky.ts LIGHT_BALANCE);
  // the hemisphere's part is scaled already, through its intensity.
  const e = mix(mix(hemiAt(n), far.e.mul(giUniforms.flash).mul(u.skyK), far.k), near.e.mul(giUniforms.flash).mul(u.skyK), near.k);
  const vc = mix(mix(float(1), far.vc, far.k), near.vc, near.k);
  return { e, vc };
}

/**
 * Everything a lit material needs at a world point: `vs`, the sky visibility
 * as the switch wants it (1 when off), and `e`, the ambient irradiance that
 * takes the hemisphere's place when the probes are on (the probes' own,
 * finer where the sky field is finer than their 100 m).
 */
export function giAt(n: N, p: N) {
  const f = giField(p);
  const vs = mix(float(1), f.v, giUniforms.sky);
  // Without the probes: the hemisphere's light, occluded (as the AO will).
  if (!PROBES_BUILT) return { vs, e: hemiAt(n).mul(vs), bent: f.bent, v: f.v };
  const pr = giProbe(n, p);
  const fine = mix(float(1), min(f.v.div(max(pr.vc, 0.05)), 1.5), giUniforms.sky);
  return { vs, e: pr.e.mul(fine), bent: f.bent, v: f.v };
}

/**
 * The ground's ambient light (webgpu/ground.ts), as a factor on what it
 * was: the sky visibility, or the probes' light against the hemisphere's
 * for the same normal (1 on open flat ground).
 */
export function giGroundFactor(n: N, p: N): N {
  return giGround(n, p).factor;
}

/**
 * The ground's factor and the direction to look the sky up toward for its
 * ambient colour (bent toward the open sky), from one read of the fields
 * (the two asked apart read the sky field twice per pixel).
 */
export function giGround(n: N, p: N): { factor: N; skyNormal: N } {
  if (!GI_BUILT) return { factor: vec3(1), skyNormal: n };
  const g = giAt(n, p);
  if (!PROBES_BUILT) return { factor: vec3(g.vs), skyNormal: mix(n, g.bent, giUniforms.sky.mul(0.6)).normalize() };
  const ratio = g.e.div(max(hemiAt(n), vec3(1e-4)));
  return { factor: mix(vec3(g.vs), min(ratio, vec3(2.5)), giUniforms.probes), skyNormal: mix(n, g.bent, giUniforms.sky.mul(0.6)).normalize() };
}

/**
 * The fields at a pixel, for the fragment stage and inside an Fn: the far
 * window is read only where the near one doesn't cover the point (its middle
 * is most of a view near the ground), and nothing where neither does. `f` is
 * the sky field (visibility, bent normal), `light` the probes' light (x, y, z)
 * and their own sky visibility (w), as giField and giProbe work them out.
 */
function giPixel(n: N, p: N): { f: N; light: () => N } {
  /** `far`, then `near` over it, each where it counts. */
  const over = (value: N, farBox: N, nearBox: N, far: (at: N) => N, near: (at: N) => N) => {
    const window = (box: N) => {
      const at: N = p.sub(box.xy).mul(box.z).toVar();
      return { at, k: inside(at, box).toVar() as N };
    };
    const a = window(nearBox);
    const b = window(farBox);
    If(a.k.lessThan(1).and(b.k.greaterThan(0)), () => {
      value.assign(mix(value, far(b.at), b.k));
    });
    If(a.k.greaterThan(0), () => {
      value.assign(mix(value, near(a.at), a.k));
    });
  };
  const f: N = vec4(1, 0.5, 0.5, 1).toVar();
  over(f, giUniforms.visFar, giUniforms.visNear, (at) => visTexture(at, 1), (at) => visTexture(at, 0));
  const light = () => {
    const e: N = vec4(hemiAt(n), 1).toVar();
    const probe = (base: number) => (at: N) => {
      const a: N = probeTexture(at, base).toVar();
      const sum = a.rgb.add(probeTexture(at, base + 1).rgb.mul(n.x)).add(probeTexture(at, base + 2).rgb.mul(n.y)).add(probeTexture(at, base + 3).rgb.mul(n.z));
      return vec4(max(sum, giUniforms.hemiGround.mul(0.7)).mul(giUniforms.flash).mul(u.skyK), a.a);
    };
    over(e, giUniforms.probeFar, giUniforms.probeNear, probe(4), probe(0));
    return e;
  };
  return { f, light };
}

/** The same as `giGround`, for the fragment stage (giPixel). */
export function giGroundPixel(n: N, p: N): { factor: N; skyNormal: N } {
  if (!GI_BUILT) return { factor: vec3(1), skyNormal: n };
  const { f, light } = giPixel(n, p);
  const bx = f.y.mul(2).sub(1);
  const bz = f.z.mul(2).sub(1);
  const bent = vec3(bx, max(0.05, float(1).sub(bx.mul(bx)).sub(bz.mul(bz))).sqrt(), bz);
  const vs = mix(float(1), f.x, giUniforms.sky);
  const skyNormal = mix(n, bent, giUniforms.sky.mul(0.6)).normalize();
  if (!PROBES_BUILT) return { factor: vec3(vs), skyNormal };
  const e = light();
  const fine = mix(float(1), min(f.x.div(max(e.w, 0.05)), 1.5), giUniforms.sky);
  const ratio = e.xyz.mul(fine).div(max(hemiAt(n), vec3(1e-4)));
  return { factor: mix(vec3(vs), min(ratio, vec3(2.5)), giUniforms.probes).toVar(), skyNormal };
}

/**
 * A lit node material (standard or Lambert) takes the light of the land:
 * its indirect light occluded by the sky visibility (with its own AO), and
 * the probes' light in the hemisphere's place. `ao`: the material's own
 * occlusion node, if it has one (else its aoMap, if it has one). `street`:
 * what the houses round about leave of the sky (streetShade.ts), with the
 * light of the land or without it. `more`: light of its own from all round
 * (an irradiance, darkened by the occlusion as the sky's is).
 */
export function withGi(m: THREE.NodeMaterial, ao?: N, street?: N, more?: N) {
  if (!GI_BUILT && !street) return m;
  const light = (irradiance: N) => ((m as unknown as { setupLightMap: () => unknown }).setupLightMap = () => new THREE.IrradianceNode(irradiance));
  if (more) light(more);
  const aoMap = (m as unknown as { aoMap?: THREE.Texture | null }).aoMap;
  const intensity = (m as unknown as { aoMapIntensity?: number }).aoMapIntensity ?? 1;
  // (three's materialAO, which TSL doesn't export: the map's red, by its intensity.)
  // The map of the material drawn, not this one's: people share these nodes (webgpu/models.ts bodyMaterial).
  const baked: N = ao ?? (aoMap ? (materialReference("aoMap", "texture") as N).r.sub(1).mul(intensity).add(1) : null);
  const own: N = street ? (baked ? baked.mul(street) : street) : baked;
  if (!GI_BUILT) {
    m.aoNode = own;
    return m;
  }
  const p = positionWorld.xz;
  // One read of the fields for both uses: the probes' light over the open
  // hemisphere's (x, y, z), and the sky visibility (w).
  const g: N = Fn(() => {
    const { f, light } = giPixel(normalWorld, p);
    const vs: N = mix(float(1), f.x, giUniforms.sky);
    if (!PROBES_BUILT) return vec4(0, 0, 0, vs);
    const e = light();
    return vec4(e.xyz.mul(mix(float(1), min(f.x.div(max(e.w, 0.05)), 1.5), giUniforms.sky)), vs);
  })();
  const vs: N = g.w;
  m.aoNode = own ? own.mul(vs) : vs;
  m.userData.gi = true;
  if (!PROBES_BUILT) return m;
  // The probes in the hemisphere's place: their light, less the hemisphere's
  // (still in the scene for everything else), divided by the occlusion
  // that the AO above will apply to it (the probes carry their own).
  const swap: N = g.xyz.div(max(vs, 0.05)).sub(hemiAt(normalWorld)).mul(giUniforms.probes);
  light(more ? swap.add(more) : swap);
  m.userData.gi = true;
  return m;
}

/**
 * The many small things on the ground (grass, crops, stones, shrubs,
 * flowers: webgpu/cover.ts): only the sky visibility, as their indirect
 * light's occlusion, read once per vertex (two reads, not the probes' ten:
 * there are hundreds of thousands of blades). In a gorge they darken with
 * the ground they stand on instead of keeping the open sky's light.
 */
export function withSkyVisibility(m: THREE.NodeMaterial) {
  if (!GI_BUILT) return m;
  m.aoNode = varying(mix(float(1), giField(positionWorld.xz).v, giUniforms.sky));
  m.userData.gi = true;
  return m;
}

/**
 * The share of an impostor card's baked light that is the sky's (the rest is
 * the sun's): a card is unlit, its picture baked under open sky
 * (impostors.ts bakeLight), so only this share darkens where the models
 * round it see less sky or get the probes' light. About what a model's wall
 * gets from the sky by day (sky.ts: the hemisphere at 1.4, the sun at 1.6
 * on a face turned ~45° to it, and the sky's environment light), so a house
 * keeps its brightness at the hand-off between its last level and its card.
 */
const CARD_SKY_SHARE = 0.45;

/**
 * An unlit card's colour factor at a world x/z (its copy's foot), in the
 * vertex stage: the ground's ambient factor (sky visibility, or the probes
 * against the hemisphere when they are on) on the sky's share of it. Null
 * when not compiled in (the phones' cards stay exactly as they were).
 */
export function giCardFactor(p: N): N | null {
  if (!GI_BUILT) return null;
  return varying(mix(vec3(1), giGroundFactor(vec3(0, 1, 0), p), CARD_SKY_SHARE));
}

// --- The work: heights sampled here, the rest in the worker ----------------------------

type Window = { x0: number; z0: number; cx: number; cz: number; relief: number; heights: Float32Array };

export type GiContext = {
  /** The ground as drawn at a world x/z (relief included). */
  groundAt: (x: number, z: number) => number;
  /** The water's surface there, if water covers it (the sea, the lakes). */
  surfaceAt?: (x: number, z: number) => number | null;
  work: FrameWork;
  requestRender: () => void;
  /** The key light (sun, or moon at night). */
  keyLight: THREE.DirectionalLight;
};

export function createGi(ctx: GiContext) {
  const settings = { sky: g0?.skyLight ?? false, probes: g0?.bounce ?? false };
  giUniforms.sky.value = settings.sky ? 1 : 0;
  giUniforms.probes.value = settings.probes ? 1 : 0;
  if (!GI_BUILT) {
    return {
      setSettings(_g: { skyLight: boolean; bounce: boolean }) {},
      update(_target: THREE.Vector3, _relief: number) {},
      debug: () => ({ built: false }),
      dispose() {},
    };
  }
  // From its own source text in a Blob (giWorker.ts says why).
  const worker = blobWorker(`(${giWorkerProgram.toString()})();`);
  const windows: (Window | null)[] = [null, null];
  const visData: (Uint8Array | null)[] = [null, null];
  const probeData: (Uint16Array | null)[] = [null, null];
  let seq = 0;
  let sampling: { level: 0 | 1; handle: { cancel(): void; readonly done: boolean } } | null = null;
  let waiting = 0;
  const stats = { fields: 0, lights: 0, fieldMs: [0, 0], lightMs: 0, sampleMs: 0, errors: [] as string[] };
  let lightAsked = { hour: NaN, dark: NaN, cover: NaN, haze: NaN, sun: new THREE.Vector3(), key: 0, at: 0, fields: -1 };
  let checkedAt = 0;

  // The two array textures are made at full size once and then written in
  // place, only the layers that changed (addLayerUpdate). A new texture per
  // answer (as first written) made three build a new bind group for every
  // draw that reads it, in the main view and the mirror: frames of 100-150 ms
  // while the windows followed a flight (hitch «lago»).
  const fullSize = (t: THREE.DataArrayTexture, n: number, layers: number) => t.image.width === n && t.image.depth === layers;
  const makeVis = (level: 0 | 1) => {
    const layer = N_ * N_ * 4;
    let t = textures.vis;
    if (!fullSize(t, N_, 2)) {
      const data = new Uint8Array(layer * 2).fill(255);
      t = new THREE.DataArrayTexture(data, N_, N_, 2);
      t.format = THREE.RGBAFormat;
      t.type = THREE.UnsignedByteType;
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      textures.vis.dispose();
      textures.vis = t;
    }
    const d = visData[level];
    if (d) (t.image.data as Uint8Array).set(d, level * layer);
    t.addLayerUpdate(level);
    t.needsUpdate = true;
  };
  const makeProbes = (levels: number[]) => {
    const layer = M_ * M_ * 4;
    let t = textures.probes;
    if (!fullSize(t, M_, 8)) {
      t = new THREE.DataArrayTexture(new Uint16Array(layer * 8), M_, M_, 8);
      t.format = THREE.RGBAFormat;
      t.type = THREE.HalfFloatType;
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      textures.probes.dispose();
      textures.probes = t;
    }
    for (const l of levels) {
      const d = probeData[l];
      if (!d) continue;
      (t.image.data as Uint16Array).set(d, l * layer * 4);
      for (let k = 0; k < 4; k++) t.addLayerUpdate(l * 4 + k);
    }
    t.needsUpdate = true;
  };

  worker.onerror = (e) => {
    stats.errors.push(String(e.message ?? e));
    console.error("gi worker:", e.message ?? e);
  };
  worker.onmessage = (e: MessageEvent<GiAnswer>) => {
    const a = e.data;
    if (a?.type !== "vis" && a?.type !== "probes") {
      stats.errors.push(`unknown message: ${JSON.stringify(a).slice(0, 200)}`);
      return;
    }
    if (a.type === "vis") {
      waiting--;
      const w = windows[a.level];
      if (!w) return;
      visData[a.level] = a.vis;
      stats.fields++;
      stats.fieldMs[a.level] = a.ms;
      const box = a.level === 0 ? giUniforms.visNear : giUniforms.visFar;
      (box.value as THREE.Vector4).set(a.x0, a.z0, 1 / (a.n * a.step), 1);
      makeVis(a.level);
      // The near window's probes point at the far window's samples: a new far window means a new near one.
      if (a.level === 1 && windows[0]) windows[0] = null;
      ctx.requestRender();
      return;
    }
    stats.lights++;
    stats.lightMs = a.ms;
    for (const l of a.levels) {
      probeData[l.level] = l.data;
      const box = l.level === 0 ? giUniforms.probeNear : giUniforms.probeFar;
      (box.value as THREE.Vector4).set(l.x0, l.z0, 1 / (l.m * l.step), 1);
    }
    makeProbes(a.levels.map((l) => l.level));
    ctx.requestRender();
  };

  // Heights of a window, a few rows per step of the frame's building budget.
  function* sample(level: 0 | 1, w: Window) {
    const { step } = LEVELS[level];
    const h = w.heights;
    const rows = 8;
    for (let j0 = 0; j0 < N_; j0 += rows) {
      const t0 = performance.now();
      for (let j = j0; j < Math.min(N_, j0 + rows); j++) {
        const z = w.z0 + (j + 0.5) * step;
        for (let i = 0; i < N_; i++) {
          const x = w.x0 + (i + 0.5) * step;
          let y = ctx.groundAt(x, z);
          const s = ctx.surfaceAt?.(x, z);
          if (s != null && s > y) y = s;
          h[j * N_ + i] = y;
        }
      }
      stats.sampleMs += performance.now() - t0;
      yield;
    }
    waiting++;
    const heights = h.slice();
    worker.postMessage({ type: "field", level, seq: ++seq, x0: w.x0, z0: w.z0, step, n: N_, heights } satisfies GiAsk, [heights.buffer]);
  }

  const startWindow = (level: 0 | 1, cx: number, cz: number, relief: number) => {
    const { step } = LEVELS[level];
    const size = N_ * step;
    const w: Window = { x0: cx - size / 2, z0: cz - size / 2, cx, cz, relief, heights: new Float32Array(N_ * N_) };
    windows[level] = w;
    sampling = { level, handle: ctx.work.add(`gi-${level ? "far" : "near"}`, sample(level, w), { priority: 3, onDone: () => (sampling = null) }) };
  };

  // The ground arrives finer as tiles stream in: a few samples checked now and then.
  const groundMoved = (w: Window, level: 0 | 1) => {
    const { step } = LEVELS[level];
    for (let k = 0; k < 24; k++) {
      const i = (k * 97 + 13) % N_;
      const j = (k * 61 + 29) % N_;
      const y = ctx.groundAt(w.x0 + (i + 0.5) * step, w.z0 + (j + 0.5) * step);
      const s = ctx.surfaceAt?.(w.x0 + (i + 0.5) * step, w.z0 + (j + 0.5) * step);
      const yy = s != null && s > y ? s : y;
      if (Math.abs(yy - w.heights[j * N_ + i]) > 3 * METER) return true;
    }
    return false;
  };

  const skyShape = (sun: THREE.Vector3) => {
    const shape = new Float32Array(GI_SKY_AZ * GI_SKY_EL * 3);
    const d = new THREE.Vector3();
    const c = new THREE.Color();
    // Flat under a grey sky and at night (the sky's colours say little then).
    const flat = Math.max(skyMood.dark, skyMood.cover, skyMood.haze * 0.6);
    let sum = 0;
    for (let e = 0; e < GI_SKY_EL; e++) {
      const sinE = (e + 0.5) / GI_SKY_EL;
      const cosE = Math.sqrt(1 - sinE * sinE);
      for (let a = 0; a < GI_SKY_AZ; a++) {
        const az = ((a + 0.5) / GI_SKY_AZ) * Math.PI * 2;
        skyColor(d.set(cosE * Math.cos(az), sinE, cosE * Math.sin(az)), sun, c);
        const o = (e * GI_SKY_AZ + a) * 3;
        shape[o] = c.r;
        shape[o + 1] = c.g;
        shape[o + 2] = c.b;
        sum += (c.r + c.g + c.b) / 3;
      }
    }
    const mean = sum / (GI_SKY_AZ * GI_SKY_EL) || 1;
    for (let k = 0; k < shape.length; k++) shape[k] = (shape[k] / mean) * (1 - flat) + flat;
    return shape;
  };

  const askLight = (now: number) => {
    const key = ctx.keyLight;
    const sun = key.position.clone().normalize();
    const light: GiLight = {
      hemiSky: [skyHemi.sky.r / skyHemi.flash.r, skyHemi.sky.g / skyHemi.flash.g, skyHemi.sky.b / skyHemi.flash.b],
      hemiGround: [skyHemi.ground.r / skyHemi.flash.r, skyHemi.ground.g / skyHemi.flash.g, skyHemi.ground.b / skyHemi.flash.b],
      sunDir: [sun.x, sun.y, sun.z],
      sunE: [key.color.r * key.intensity, key.color.g * key.intensity, key.color.b * key.intensity],
      shape: skyShape(skyUniforms.sun.value),
    };
    lightAsked = { hour: skyMood.hour, dark: skyMood.dark, cover: skyMood.cover, haze: skyMood.haze, sun, key: key.intensity, at: now, fields: stats.fields };
    worker.postMessage({ type: "light", seq: ++seq, light } satisfies GiAsk, [light.shape.buffer]);
  };

  return {
    setSettings(g: { skyLight: boolean; bounce: boolean }) {
      settings.sky = g.skyLight;
      settings.probes = g.bounce;
      giUniforms.sky.value = g.skyLight ? 1 : 0;
      giUniforms.probes.value = g.bounce ? 1 : 0;
    },
    /** Each frame: the windows follow `target` (where the camera looks); the probes follow the light. */
    update(target: THREE.Vector3, relief: number) {
      if (!settings.sky && !settings.probes) return;
      const now = performance.now();
      if (!sampling && waiting === 0) {
        // Far first: the near window marches on over it.
        for (const level of [1, 0] as const) {
          const L = LEVELS[level];
          const w = windows[level];
          const moved = !w || Math.max(Math.abs(target.x - w.cx), Math.abs(target.z - w.cz)) > L.recenter || Math.abs(w.relief - relief) > 0.02;
          let stale = moved;
          if (!stale && w && level === 0 && now - checkedAt > 3000) {
            checkedAt = now;
            stale = groundMoved(w, level);
          }
          if (stale) {
            const snap = L.step * L.snap;
            startWindow(level, Math.round(target.x / snap) * snap, Math.round(target.z / snap) * snap, relief);
            break;
          }
        }
      }
      if (!settings.probes) return;
      // The light changed enough to show (or a new field came): the probes again, at most every 0.3 s (every 1 s while only the hour moves: with time flowing, a day in three minutes, 0.1 h passes every 0.75 s).
      const key = ctx.keyLight;
      const changed =
        lightAsked.fields !== stats.fields ||
        !(Math.abs(skyMood.hour - lightAsked.hour) < 0.1) ||
        Math.abs(skyMood.dark - lightAsked.dark) > 0.02 ||
        Math.abs(skyMood.cover - lightAsked.cover) > 0.03 ||
        Math.abs(skyMood.haze - lightAsked.haze) > 0.03 ||
        Math.abs(key.intensity - lightAsked.key) > 0.02 ||
        key.position.clone().normalize().dot(lightAsked.sun) < 0.9995;
      if (changed && now - lightAsked.at > (lightAsked.fields !== stats.fields ? 300 : 1000) && stats.fields > 0) askLight(now);
    },
    /** For ?depurar: what has been worked out and what it cost. */
    debug: () => ({ built: true, settings: { ...settings }, windows: windows.map((w) => (w ? { cx: w.cx, cz: w.cz } : null)), ...stats, sampling: sampling?.level ?? null, waiting }),
    dispose() {
      sampling?.handle.cancel();
      worker.terminate();
    },
  };
}

export type Gi = ReturnType<typeof createGi>;
