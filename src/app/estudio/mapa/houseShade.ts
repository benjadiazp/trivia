// The shade the houses, the towns' walls and their gates lay on the streets
// and on each other. A picture from above, round the camera, of what stands
// there and how high: how closed in a lane is (webgpu/streetShade.ts). With the
// shadow maps off (phones), also of how high over each spot the shade reaches:
// it is carried away from the sun texel by texel (`castAway`). Made here in a
// few milliseconds when the camera has moved on, a town has changed or the sun
// has moved, so that the shaders read it once, however tall what casts it.
import * as THREE from "three";
import { KIND } from "./cities";
import { METER } from "./units";
import { MODELS, type ModelInstance } from "./models";
import type { Built } from "./townData";

/** Metres a side in the nearest view, and texels: fewer where the shadow maps draw the shade and only the blurred copy is read. */
const SIDE = 384;
const TEXELS = 512;
const TEXELS_SKY = 256;
/** How wide the blurred copy looks round a place (metres). */
const ROUND = 3.5;
/** No shade from farther than this (world units: 600 m from what is looked at): a house's is a few pixels. */
const FAR = 0.06;
/** A roof's rail, stairs' head and awnings are in its size, and are not all of it. */
const ROOF = 0.82;
const WALLS = 0.94;
/** Milliseconds a frame for a new picture. */
const BUDGET = 3;

const texture = (size: number) => {
  const t = new THREE.DataTexture(new Uint16Array(size * size * 4), size, size, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
};

/**
 * Green: how much of the texel the shade covers; red: the height it reaches
 * (metres over `base`) times that, so that between texels red over green is
 * still the height. Blue: how much of it something stands on; alpha: how high
 * it is, times that. `box`: x0, z0, the side (world units), how much of it
 * shows (0-1). `blur`: the level of the copy that is `ROUND` metres a texel.
 */
export const houseShade = {
  map: { value: null as THREE.Texture | null },
  box: { value: new THREE.Vector4(0, 0, 1, 0) },
  /** Height (world) of the picture's nought. */
  base: { value: 0 },
  blur: { value: 2 },
};
/** What is read until there is a picture: nothing stands there. */
export const noHouses = texture(1);

type Box = { x: number; z: number; yaw: number; hw: number; hd: number; top: number };
const ROOMS = new Set<number>([KIND.room, KIND.shed]);
const CASTS = /^(house|rahab-house|wall-|city-gate)/;

const ofModel = (m: ModelInstance): Box => {
  const [w, h, d] = MODELS[m.model].meters;
  const [sx, sy, sz] = m.stretch ?? [1, 1, 1];
  const k = m.scale * METER;
  return { x: m.position.x, z: m.position.z, yaw: m.yaw, hw: (w * sx * k * WALLS) / 2, hd: (d * sz * k * WALLS) / 2, top: m.position.y + h * sy * k * ROOF };
};

/**
 * Carries the shade of what stands on a grid away from the sun: `high` and
 * `share` get how high it reaches over each texel and how much of it it covers.
 * One pass from the sunny side: each texel's shade is its neighbour's toward
 * the sun (between two of them), or what stands there, a step lower.
 * `sun`: toward it. The ground a thing stands on is not in its own shade.
 */
export function castAway(o: { tops: Float32Array; covers: Float32Array; size: number; metres: number; sun: { x: number; y: number; z: number }; high: Float32Array; share: Float32Array }) {
  for (const _ of castSteps(o));
}

/** The same, handing back after every few rows. */
function* castSteps(o: Parameters<typeof castAway>[0]) {
  const { tops, covers, size, high, share } = o;
  high.fill(0);
  share.fill(0);
  const flat = Math.hypot(o.sun.x, o.sun.z);
  if (o.sun.y < 0.03 || flat < 1e-3) return;
  // Along the axis the sun is nearer to, a texel at a time; `slip` on the other.
  const alongX = Math.abs(o.sun.x) >= Math.abs(o.sun.z);
  const [major, minor] = alongX ? [o.sun.x, o.sun.z] : [o.sun.z, o.sun.x];
  const toSun = Math.sign(major);
  const slip = minor / Math.abs(major);
  const drop = (o.sun.y / flat) * o.metres * Math.hypot(1, slip);
  const [stride, across] = alongX ? [1, size] : [size, 1];
  for (let n = 1; n < size; n++) {
    if (n % 32 === 0) yield;
    const a = toSun > 0 ? size - 1 - n : n;
    const from = (a + toSun) * stride;
    for (let b = 0; b < size; b++) {
      const at = b + slip;
      const low = Math.floor(at);
      const f = at - low;
      let h0 = 0;
      let c0 = 0;
      let h1 = 0;
      let c1 = 0;
      if (low >= 0 && low < size) {
        const p = from + low * across;
        h0 = Math.max(high[p], tops[p]);
        c0 = Math.max(share[p], covers[p]) * (1 - f);
      }
      if (low + 1 >= 0 && low + 1 < size) {
        const p = from + (low + 1) * across;
        h1 = Math.max(high[p], tops[p]);
        c1 = Math.max(share[p], covers[p]) * f;
      }
      const c = c0 + c1;
      if (c < 0.02) continue;
      // Two of one shade: between them. Of a tall and a low one, the tall one's part alone.
      const apart = Math.abs(h0 - h1) > 3 && c0 > 0 && c1 > 0;
      const h = (apart ? Math.max(h0, h1) : (h0 * c0 + h1 * c1) / c) - drop;
      if (h <= 0) continue;
      const p = a * stride + b * across;
      high[p] = h;
      share[p] = apart ? (h0 > h1 ? c0 : c1) : c;
    }
  }
}

/** `towns`: those standing now, and which of their walls have come down. `casts`: with the sun's shade (no shadow maps). */
export function createHouseShade(towns: () => { built: readonly Built[]; down: ReadonlyMap<string, number> }, casts = true) {
  const SIZE = casts ? TEXELS : TEXELS_SKY;
  const map = texture(SIZE);
  const data = map.image.data as unknown as Uint16Array;
  const tops = new Float32Array(SIZE * SIZE);
  const covers = new Float32Array(SIZE * SIZE);
  const high = new Float32Array(SIZE * SIZE);
  const share = new Float32Array(SIZE * SIZE);
  /** Where the sun was for the shade shown. */
  const sunThen = new THREE.Vector3();
  let key = "";
  let at = -Infinity;
  /** What `tops` holds: where, and the height of its nought. Shown once its shade is cast. */
  const drawn = { x0: 0, z0: 0, side: 1, base: 0 };
  const stats = { ms: 0, frames: 0, boxes: 0, metres: 0 };
  /** Draws what stands round here on `tops`. False: nothing does. */
  function* draw(cx: number, cz: number, side: number) {
    const x0 = cx - side / 2;
    const z0 = cz - side / 2;
    const texel = side / SIZE;
    const boxes: Box[] = [];
    let base = Infinity;
    const add = (b: Box, foot: number) => {
      const r = Math.hypot(b.hw, b.hd);
      if (Math.abs(b.x - cx) > side / 2 + r || Math.abs(b.z - cz) > side / 2 + r) return;
      boxes.push(b);
      base = Math.min(base, foot);
    };
    const { built, down } = towns();
    // (A copy: the towns may change between two frames, and it is drawn again then.)
    for (const b of [...built]) {
      if (Math.hypot(b.center[0] - cx, b.center[1] - cz) > side + 0.3) continue;
      for (const m of b.models) if (m.visible !== false && CASTS.test(m.model)) add(ofModel(m), m.position.y);
      // The rooms built on to them and between them (townRooms.ts, townInsulae.ts: a kind's fraction is its door).
      for (const k of b.blocks) if (ROOMS.has(Math.floor(k.kind ?? 0))) add({ x: k.x, z: k.z, yaw: k.yaw, hw: k.w / 2, hd: k.d / 2, top: k.y + k.h }, k.y);
      if (!down.has(b.id)) for (const p of b.wall?.pieces ?? []) add({ x: p.x, z: p.z, yaw: p.yaw, hw: (p.w * METER) / 2, hd: (p.d * METER) / 2, top: p.y + p.h * METER * WALLS }, p.y);
      yield;
    }
    tops.fill(0);
    covers.fill(0);
    let n = 0;
    for (const b of boxes) {
      if (++n % 500 === 0) yield;
      const c = Math.cos(b.yaw);
      const s = Math.sin(b.yaw);
      const ex = Math.abs(c) * b.hw + Math.abs(s) * b.hd + texel;
      const ez = Math.abs(s) * b.hw + Math.abs(c) * b.hd + texel;
      const top = (b.top - base) / METER;
      const i1 = Math.min(SIZE - 1, Math.floor((b.x + ex - x0) / texel));
      const j1 = Math.min(SIZE - 1, Math.floor((b.z + ez - z0) / texel));
      for (let j = Math.max(0, Math.floor((b.z - ez - z0) / texel)); j <= j1; j++) {
        const dz = z0 + (j + 0.5) * texel - b.z;
        for (let i = Math.max(0, Math.floor((b.x - ex - x0) / texel)); i <= i1; i++) {
          const dx = x0 + (i + 0.5) * texel - b.x;
          // Its edge takes its share of a texel: whole texels made the shade's outline a stair.
          const cover = Math.min(1, Math.min(b.hw - Math.abs(c * dx - s * dz), b.hd - Math.abs(s * dx + c * dz)) / texel + 0.5);
          if (cover <= 0) continue;
          const o = j * SIZE + i;
          if (top > tops[o]) tops[o] = top;
          if (cover > covers[o]) covers[o] = cover;
        }
      }
    }
    Object.assign(drawn, { x0, z0, side, base: boxes.length ? base : 0 });
    Object.assign(stats, { boxes: boxes.length, metres: side / METER });
    return boxes.length > 0;
  }
  function* cast() {
    if (casts) yield* castSteps({ tops, covers, size: SIZE, metres: drawn.side / SIZE / METER, sun: sunThen, high, share });
    const half = THREE.DataUtils.toHalfFloat;
    data.fill(0);
    for (let o = 0; o < tops.length; o++) {
      if (o % (SIZE * 32) === 0) yield;
      if (share[o]) {
        data[o * 4] = half(high[o] * share[o]);
        data[o * 4 + 1] = half(share[o]);
      }
      if (covers[o]) {
        data[o * 4 + 2] = half(covers[o]);
        data[o * 4 + 3] = half(tops[o] * covers[o]);
      }
    }
    map.needsUpdate = true;
    houseShade.map.value = map;
    houseShade.box.value.set(drawn.x0, drawn.z0, drawn.side, 1);
    houseShade.base.value = drawn.base;
    houseShade.blur.value = Math.max(0, Math.log2(ROUND / (drawn.side / SIZE / METER)));
  }
  let any = false;
  /** Whether the picture on the card is one to show. */
  let shows = false;
  /** The picture being made, a few milliseconds a frame: whole, it took 20 ms over Jerusalén, a frame missed each time the view moved on. The last one shows meanwhile. */
  let work: Generator<void, void> | null = null;
  function* make(where: [number, number, number] | null) {
    if (where) any = yield* draw(...where);
    if (any) yield* cast();
    shows = any;
  }
  return {
    /** Each frame. `version`: grows as the towns or the ground under them change. `sun`: toward it. True when another frame is wanted: the picture was drawn again, or is about to be. */
    update(target: THREE.Vector3, distance: number, version: string, sun: THREE.Vector3, now: number) {
      const shown = 1 - THREE.MathUtils.smoothstep(distance, FAR * 0.6, FAR);
      if (!shown) {
        houseShade.box.value.w = 0;
        return false;
      }
      // Wider in doublings as the view does; its middle in steps of an eighth of it.
      const side = SIDE * METER * 2 ** THREE.MathUtils.clamp(Math.ceil(Math.log2(distance / 0.012)), 0, 2);
      const step = side / 8;
      const cx = Math.round(target.x / step) * step;
      const cz = Math.round(target.z / step) * step;
      const next = `${cx},${cz},${side},${version},${towns().down.size}`;
      const moved = next !== key;
      // (A degree: a house's shade ends some 15 cm off.)
      const stale = moved || (casts && any && sunThen.dot(sun) < 0.99985);
      if (!work && stale && now - at > 250) {
        key = next;
        at = now;
        sunThen.copy(sun);
        Object.assign(stats, { ms: 0, frames: 0 });
        work = make(moved ? [cx, cz, side] : null);
      }
      if (work) {
        const t0 = performance.now();
        let done = false;
        while (!done && performance.now() - t0 < BUDGET) done = !!work.next().done;
        stats.ms += performance.now() - t0;
        stats.frames++;
        if (done) work = null;
      }
      houseShade.box.value.w = shows ? shown : 0;
      return stale || !!work;
    },
    /** ?depurar: how long the last picture took, what is in it, its side. */
    stats,
    dispose() {
      map.dispose();
      houseShade.map.value = null;
      houseShade.box.value.w = 0;
    },
  };
}
