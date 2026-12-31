// Whether the sun (or the moon) is hidden by a great building, with no shadow
// map: a pixel asks a short list of boxes and rows of columns
// (sunCasters.ts) whether its way to the sun goes through one. So a portico's
// floor lies in the shade of its roof, its columns stripe the paving at a low
// sun, and the people and models on it are shaded with it.
//
// three takes it as the key light's shadow (`light.shadow.shadowNode`), so
// every lit material that receives shadows darkens by its own sunlight alone
// and keeps the sky's. Used only where the real shadow maps are off
// (webgpu/shadows.ts).
//
// What it costs: 0.9 ms of a 4K picture that the temple's paving fills
// (plans/estudio/rendering-light.md). Where the way to the sun meets none of
// them, one box's test; else a test a building (its bounds), and only where
// the ray meets those, its parts. The towns' houses don't ask for these, only
// for the shade of the houses round them (streetShade.ts).
import * as THREE from "three/webgpu";
import * as TSL from "three/tsl";
import { METER } from "../units";
import { skyUniforms } from "../sky";
import type { SunGroup } from "../sunCasters";
import { shadeStrength, u, type N } from "./common";
import { streetSun, type InStreet } from "./streetShade";

const { Break, Fn, If, Loop, abs, clamp, dot, float, fwidth, int, length, max, min, normalWorldGeometry, positionWorld, renderGroup, round, select, smoothstep, step, uniform, uniformArray, vec2, vec3 } = TSL as unknown as Record<string, N>;

const GROUPS = 8;
const BOXES = 40;
const ROWS = 10;
const vec4s = (n: number): N => uniformArray(Array.from({ length: n }, () => new THREE.Vector4()), "vec4").setGroup(renderGroup);
// A building: its middle from `origin` (metres) and its turn; its bounds in
// its own frame; which boxes and rows are its.
const groupAt = vec4s(GROUPS);
const groupLo = vec4s(GROUPS);
const groupHi = vec4s(GROUPS);
const groupParts = vec4s(GROUPS);
/** One over the way to the sun in its frame: worked out once a picture (`turnSun`), not in each pixel. */
const groupSun = vec4s(GROUPS);
const boxLo = vec4s(BOXES);
const boxHi = vec4s(BOXES);
// A row of columns: its first one (x, z), the step, how many; radius, height.
const rowAt = vec4s(ROWS);
const rowOf = vec4s(ROWS);
/** What everything is measured from (world), and how far round it any of it can matter (metres; 0: nothing). */
const origin: N = uniform(new THREE.Vector4(0, 0, 0, 0)).setGroup(renderGroup);
/** One box round them all, along the world's axes (metres from `origin`); `allLo.w`: just under the lowest of their floors. */
const allLo: N = uniform(new THREE.Vector4()).setGroup(renderGroup);
const allHi: N = uniform(new THREE.Vector4()).setGroup(renderGroup);
const groupsNow: N = uniform(0).setGroup(renderGroup);
/** How much the towns are stretched up while the land's relief changes (towns.ts `setRelief`). */
const stretched: N = uniform(1).setGroup(renderGroup);

/** How far a shadow is followed past the buildings (metres). */
const REACH = 500;

/** The great buildings shown now (towns.ts), nearest first where there are too many. */
export function setSunCasters(groups: SunGroup[]) {
  const list = groups.slice(0, GROUPS);
  let b = 0;
  let r = 0;
  let n = 0;
  let far = 0;
  const o = origin.value as THREE.Vector4;
  const [from, to] = [allLo.value as THREE.Vector4, allHi.value as THREE.Vector4];
  from.setScalar(Infinity);
  to.setScalar(-Infinity);
  let floor = Infinity;
  if (list.length) o.set(list[0].x, list[0].y, list[0].z, 0);
  for (const g of list) {
    if (b + g.boxes.length > BOXES || r + g.rows.length > ROWS) break;
    const [x, y, z] = [(g.x - o.x) / METER, (g.y - o.y) / METER, (g.z - o.z) / METER];
    const at = new THREE.Vector4(x, z, Math.cos(g.yaw), Math.sin(g.yaw));
    const lo = new THREE.Vector4(Infinity, Infinity, Infinity, 0);
    const hi = new THREE.Vector4(-Infinity, -Infinity, -Infinity, 0);
    (groupParts.array as THREE.Vector4[])[n].set(b, b + g.boxes.length, r, r + g.rows.length);
    for (const q of g.boxes) {
      (boxLo.array as THREE.Vector4[])[b].set(q.x0, q.y0 + y, q.z0, 0);
      (boxHi.array as THREE.Vector4[])[b++].set(q.x1, q.y1 + y, q.z1, 0);
      lo.set(Math.min(lo.x, q.x0), Math.min(lo.y, q.y0 + y), Math.min(lo.z, q.z0), 0);
      hi.set(Math.max(hi.x, q.x1), Math.max(hi.y, q.y1 + y), Math.max(hi.z, q.z1), 0);
    }
    for (const q of g.rows) {
      (rowAt.array as THREE.Vector4[])[r].set(q.x0, q.z, q.step, q.count);
      (rowOf.array as THREE.Vector4[])[r++].set(q.radius, q.top + y, 0, 0);
    }
    (groupAt.array as THREE.Vector4[])[n].copy(at);
    (groupLo.array as THREE.Vector4[])[n].copy(lo);
    (groupHi.array as THREE.Vector4[])[n].copy(hi);
    floor = Math.min(floor, y);
    far = Math.max(far, Math.hypot(x, z) + Math.hypot(Math.max(-lo.x, hi.x), Math.max(-lo.z, hi.z)) + REACH);
    for (const lx of [lo.x, hi.x])
      for (const lz of [lo.z, hi.z]) {
        const wx = x + at.z * lx + at.w * lz;
        const wz = z - at.w * lx + at.z * lz;
        from.set(Math.min(from.x, wx), Math.min(from.y, lo.y), Math.min(from.z, wz), floor - 0.5);
        to.set(Math.max(to.x, wx), Math.max(to.y, hi.y), Math.max(to.z, wz), 0);
      }
    n++;
  }
  groupsNow.value = n;
  o.w = n ? far : 0;
  turnSun();
}

function turnSun() {
  const s = skyUniforms.sunDirection.value;
  // (Never nought: it is divided by.)
  const over = (v: number) => 1 / (Math.abs(v) < 1e-4 ? 1e-4 : v);
  for (let n = 0; n < (groupsNow.value as number); n++) {
    const { z: c, w: q } = (groupAt.array as THREE.Vector4[])[n];
    (groupSun.array as THREE.Vector4[])[n].set(over(c * s.x - q * s.z), over(s.y), over(q * s.x + c * s.z), 0);
  }
}

/** The towns drawn `k` times as high. */
export const stretchSunCasters = (k: number) => void (stretched.value = k);

/** The share of the key light that reaches here (1: all of it). */
export const sunReaches = Fn((builder: N) => {
  const lit: N = float(1).toVar();
  // A town's houses ask only for each other's shade, its people for both.
  const inStreet = builder.material?.userData?.inStreet as InStreet | undefined;
  if (inStreet === "house") return streetSun("house");
  const p: N = vec3(positionWorld.x, positionWorld.y.div(stretched), positionWorld.z).sub(origin.xyz).div(METER).toVar();
  // Before the branches: derivatives are only taken here.
  const px: N = float(0).toVar();
  px.assign(length(fwidth(p)));
  const s: N = u.sunDirection;
  // Whether the way to the sun meets any of them at all: from most streets it leads away from the temple.
  const slab = (v: N, k: N): N => v.sub(p).div(select(abs(k).lessThan(1e-4), vec3(1e-4), k));
  const [a0, b0] = [slab(allLo.xyz, s).toVar(), slab(allHi.xyz, s).toVar()];
  const [near, away] = [min(a0, b0).toVar(), max(a0, b0).toVar()];
  // (Nor is it asked under their floors: the mount's outer walls.)
  let meets: N = p.y.greaterThan(allLo.w).and(min(away.x, min(away.y, away.z)).greaterThan(max(max(near.x, max(near.y, near.z)), 0)));
  // A wall that looks away from the sun is dark already. (Not asked of the models: a cloth has two sides.)
  if (builder.material?.userData?.built) meets = meets.and(dot(normalWorldGeometry, s).greaterThan(-0.05));
  If(origin.w.greaterThan(0).and(length(p.xz).lessThan(origin.w)).and(s.y.greaterThan(0.02)).and(meets), () => {
    const shade: N = float(0).toVar();
    Loop({ start: int(0), end: int(groupsNow), type: "int", condition: "<", name: "g" }, ({ g }: N) => {
      const at: N = groupAt.element(g).toVar();
      const q: N = p.xz.sub(at.xy).toVar();
      const o: N = vec3(at.z.mul(q.x).sub(at.w.mul(q.y)), p.y, at.w.mul(q.x).add(at.z.mul(q.y))).toVar();
      const inv: N = groupSun.element(g).xyz.toVar();
      /** Where the way to the sun goes into a box and out of it (metres). */
      const through = (lo: N, hi: N): N => {
        const a: N = lo.sub(o).mul(inv).toVar();
        const c: N = hi.sub(o).mul(inv).toVar();
        const n: N = min(a, c).toVar();
        const f: N = max(a, c).toVar();
        return vec2(max(n.x, max(n.y, n.z)), min(f.x, min(f.y, f.z)));
      };
      const all: N = through(groupLo.element(g).xyz, groupHi.element(g).xyz).toVar();
      // (On its outer face the way leaves it at once.)
      If(all.y.greaterThan(max(all.x, 0).add(0.15)), () => {
        const parts: N = groupParts.element(g).toVar();
        Loop({ start: int(parts.x), end: int(parts.y), type: "int", condition: "<", name: "k" }, ({ k }: N) => {
          const t: N = through(boxLo.element(k).xyz, boxHi.element(k).xyz).toVar();
          // Not a box the point is itself in or on. Its edge softens with the way there, as the sun is no point.
          const soft = max(t.x.mul(0.012).add(0.06), min(px, 0.5));
          shade.assign(max(shade, smoothstep(0, soft, t.y.sub(t.x)).mul(step(0.01, t.x))));
        });
        If(shade.lessThan(0.98), () => {
          const d: N = vec3(1).div(inv).toVar();
          Loop({ start: int(parts.z), end: int(parts.w), type: "int", condition: "<", name: "c" }, ({ c }: N) => {
            const row: N = rowAt.element(c).toVar();
            const of: N = rowOf.element(c).toVar();
            const t: N = row.y.sub(o.z).mul(inv.z).toVar();
            const level: N = length(d.xz).toVar();
            // (Past the column the point is on.)
            If(t.mul(level).greaterThan(of.x.mul(1.25)).and(o.y.add(d.y.mul(t)).lessThan(of.y)), () => {
              const x: N = o.x.add(d.x.mul(t)).sub(row.x).toVar();
              const nearest = clamp(round(x.div(row.z)), 0, row.w.sub(1)).mul(row.z);
              const half: N = of.x.mul(level).mul(abs(inv.z)).toVar();
              const soft: N = t.mul(0.006).add(0.04).max(px).toVar();
              // Thinner than a pixel, a column takes its share of it.
              shade.assign(max(shade, smoothstep(half.sub(soft), half.add(soft), abs(x.sub(nearest))).oneMinus().mul(min(half.div(px.max(1e-3)), 1))));
            });
          });
        });
        If(shade.greaterThan(0.98), () => {
          Break();
        });
      });
    });
    lit.assign(shade.mul(shadeStrength).oneMinus());
  });
  if (inStreet) lit.assign(min(lit, streetSun(inStreet)));
  return lit;
}) as unknown as () => N;

/** The key light with these shadows (scene.ts, where the shadow maps are off). Gives how to take them off. */
export function castSunShade(renderer: THREE.WebGPURenderer, light: THREE.DirectionalLight) {
  renderer.shadowMap.enabled = true;
  light.castShadow = true;
  light.shadow.shadowNode = sunReaches();
  (shadeStrength as N).onRenderUpdate(() => {
    turnSun();
    return Math.min(1, light.shadow.intensity * 1.1);
  });
  return () => {
    light.castShadow = false;
    setSunCasters([]);
  };
}
