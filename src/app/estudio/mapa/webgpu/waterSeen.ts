// Whether a water can be seen at all from where the camera stands
// (webgpu/water.ts): its box is "in view" from any street of Jerusalén, and
// drawing it there, all of it behind the hills, still made the full-frame
// copy its shader bends the seabed from, and its waves.
//
// Lines of sight all round over the ground's heights, a few each frame while
// the camera stays about the same spot. It must never hide water that shows:
// the eye is taken higher than it is, a hill has to rise clear of the water
// behind it, and any doubt (the camera moved on, high up, not all looked at
// yet) says it is seen.
import { METER } from "../units";

/** A water: its surface and its box (world units). */
export type Seen = { y: number; x0: number; z0: number; x1: number; z1: number };

const WAYS = 240;
const A_FRAME = 40;
/** The eye lifted by this, and how far it may go before looking again (world units). */
const LIFT = 14 * METER;
const RISE = 8 * METER;
const ROAM = 40 * METER;
/** How much steeper than the water a hill must stand to hide it. */
const CLEAR = 0.003;

/** `dry`: ground under a water's level that isn't that water (the Jordan's valley, for the sea). */
export function watersSeen(groundAt: (x: number, z: number) => number, dry: (x: number, z: number, water: number) => boolean) {
  let at: { x: number; y: number; z: number; relief: number; since: number } | null = null;
  let way = 0;
  let seen: boolean[] = [];
  /** The last whole look round, while it holds. */
  let known: boolean[] | null = null;
  return {
    /** Which of the waters may be seen from the eye now. */
    look(eye: { x: number; y: number; z: number }, waters: Seen[], relief: number, now: number): boolean[] | null {
      if (!at || relief !== at.relief || eye.y > at.y + RISE || Math.abs(eye.x - at.x) > ROAM || Math.abs(eye.z - at.z) > ROAM || eye.y < at.y - 60 * METER) {
        known = null;
        // Not while it flies about, nor from high up, where the sea soon shows.
        if (at && now - at.since < 300) return null;
        at = { x: eye.x, y: eye.y, z: eye.z, relief, since: now };
        way = eye.y - groundAt(eye.x, eye.z) * relief > 300 * METER ? -1 : 0;
        seen = waters.map(() => false);
      } else if (way >= WAYS && now - at.since > 3000) {
        // Finer ground may have come in meanwhile.
        at.since = now;
        way = 0;
        seen = waters.map(() => false);
      }
      if (way < 0) return null;
      const ye = at.y + LIFT;
      for (let end = Math.min(WAYS, way + A_FRAME); way < end; way++) {
        const a = (way / WAYS) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        let hill = -Infinity;
        for (let d = 60 * METER; d < 45; d *= 1.09) {
          const x = at.x + c * d;
          const z = at.z + s * d;
          const h = groundAt(x, z) * relief;
          for (let i = 0; i < waters.length; i++) {
            const w = waters[i];
            if (!seen[i] && x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1 && h < w.y + METER && (w.y - ye) / d > hill - CLEAR && !dry(x, z, i)) seen[i] = true;
          }
          hill = Math.max(hill, (h - ye) / d);
          // Over the horizon: nothing below the eye shows past it.
          if (hill > CLEAR) break;
        }
      }
      if (way >= WAYS) known = seen.slice();
      return known;
    },
  };
}
