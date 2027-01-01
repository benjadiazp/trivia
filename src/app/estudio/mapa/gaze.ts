// Who looks at what: a person of a story can be given a point to look at,
// and turns the head, then the neck, then a little of the spine toward it.
//
// `lookAt(who, point)` is called again by whoever places the people, each
// frame they are placed; `releaseLooks()` when they are gone. Here, once a
// frame, each looker's turn is worked out (against the way its clip already
// turns the head) and eased by the clock, so nothing pops when the point
// changes, passes behind the back or goes away. webgpu/models.ts (makeIk)
// puts the turn on the body: the same corrections per part of the body as the
// feet on hills, in the same rows, for the lookers alone. Everybody else
// costs nothing.
//
// Not on the phones: nobody there gets those corrections (models.ts addLegs).
import * as THREE from "three";
import { animTime, clipClock, type AnimData } from "./animation";
import type { Upper } from "./mixamo";
import { MODELS, METER, type ModelInstance } from "./models";

/** The lookers drawn turned at once: the nearest to the camera. */
export const LOOKERS = 48;
/** Out to this far from the camera (metres), eased out over the last 10 (as the feet on hills). */
const FAR = 45;
/** Four numbers of four a looker: [copy, turn, up, whether its feet are set too], then the joints of its spine, neck and head now (model metres). */
export const LOOK_ROWS = 4;

const wanted = new Map<ModelInstance, THREE.Vector3>();
type Turn = { yaw: number; pitch: number; vy: number; vp: number };
const turns = new Map<ModelInstance, Turn>();

// ?miradas=0: nobody looks at anything, to compare a scene and what it costs.
const OFF = typeof location !== "undefined" && new URLSearchParams(location.search).get("miradas") === "0";

/** `who` looks at this point of the map (copied), until told otherwise; null: at nothing. */
export function lookAt(who: ModelInstance, at: THREE.Vector3 | null) {
  if (!at || OFF) wanted.delete(who);
  else (wanted.get(who) ?? wanted.set(who, new THREE.Vector3()).get(who)!).copy(at);
}
/** Nobody looks at anything (each head eases back, or goes with its copy). */
export const releaseLooks = () => wanted.clear();

// Clips in which the head has its own business (bowed, on the ground, at work).
const BUSY = new Set(["pray", "bow", "kneel", "dig", "plant", "milk", "work", "pull", "water", "embrace", "kneel-hug", "sew", "doze", "weep", "grope", "face-to-knees"]);
/** Whether someone in this clip can look up from it. */
export const freeToLook = (clip?: string) => !clip || !BUSY.has(clip);

/** About where a person's eyes are (world), standing or sitting. */
export function eyesOf(o: ModelInstance, out: THREE.Vector3) {
  const c = o.clip?.name;
  const k = c === "sit" || c === "arms-up" || c === "sew" || c === "doze" ? 0.52 : c === "ride" || c === "cradle" ? 0.68 : c === "sit-ground" || c === "tell-ground" ? 0.5 : c === "face-to-knees" ? 0.2 : c === "kneel" || c === "pray" || c === "kneel-hug" ? 0.7 : 0.92;
  return out.set(o.position.x, o.position.y + MODELS[o.model].meters[1] * k * o.scale * METER, o.position.z);
}

/**
 * What a person's body fills now, for the name over it: the middle of the
 * body and its top. Lying, the body is not over the feet (`position`); sitting
 * and kneeling, it is lower than the model stands.
 */
export function bodyOf(o: ModelInstance) {
  const tall = MODELS[o.model].meters[1] * (o.stretch?.[1] ?? 1) * o.scale * METER;
  const c = o.clip?.name;
  // Sitting: enough for a child, whose head is a bigger part of it; a man's name stands a hand higher than it need.
  // (A rider is put as far below the seat as his hips are over his feet: entry.ts.
  // Rowing they sit too. Digging or planting, bent to the ground, the head is
  // 0.45-1 m up, mostly the lower; `bow` is a nod: he stands as tall as ever.)
  const k = c === "sit" || c === "row" || c === "arms-up" || c === "sew" || c === "doze" ? 0.72 : c === "ride" || c === "cradle" ? 0.8 : c === "sit-ground" || c === "tell-ground" ? 0.6 : c === "kneel" || c === "pray" || c === "kneel-hug" ? 0.78 : c === "plant" || c === "dig" ? 0.55 : c === "face-to-knees" ? 0.35 : 1;
  const lean = o.tilt?.[0] ?? 0;
  if (Math.abs(lean) < 0.3) return { x: o.position.x, z: o.position.z, h: tall * k };
  const along = (Math.sin(lean) * tall) / 2;
  return { x: o.position.x + Math.sin(o.yaw) * along, z: o.position.z + Math.cos(o.yaw) * along, h: tall * Math.max(0.25, Math.cos(lean)) };
}

const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const DEG = Math.PI / 180;
// As far as head, neck and spine go together, comfortably.
const MAX_YAW = 72 * DEG;
const UP = 32 * DEG;
const DOWN = 30 * DEG;

/** The row of the bones' texture a copy is drawn at (its own clip; standing, the idle's first: a man standing hardly moves). */
function rowOf(anim: AnimData, o: ModelInstance) {
  const c = o.clip && anim.clips[o.clip.name];
  if (!c) return (anim.clips.idle ?? anim.clips.walk).start;
  if (c.once || o.clip!.once) return clipClock.value < o.clip!.start ? (anim.clips.idle ?? anim.clips.walk).start : c.start + Math.round(Math.min(1, (clipClock.value - o.clip!.start) / c.seconds) * (c.frames - 1));
  const f = (animTime.value - o.clip!.start) / c.seconds;
  return c.start + Math.floor((f - Math.floor(f)) * c.frames);
}

/** A person's bones, as its texture holds them (animation.ts), and the joints it looks round with. */
export type Rig = { data: Uint16Array; bones: number; upper: Upper };

/** Keep just the spine, neck and head from each row of the bone texture. */
export function gazeRig(data: Uint16Array, bones: number, upper: Upper): Rig {
  const rows = data.length / (bones * 12);
  const kept = new Uint16Array(rows * 3 * 12);
  let to = 0;
  for (let row = 0; row < rows; row++) {
    for (const bone of upper.bones) {
      const start = (row * bones + bone) * 12;
      for (let i = 0; i < 12; i++) kept[to++] = data[start + i];
    }
  }
  return { data: kept, bones: 3, upper: { bones: [0, 1, 2], rest: upper.rest } };
}

export function createGaze(slotOf: (o: ModelInstance) => number | undefined, rigOf: (model: string) => Rig | null) {
  const half = THREE.DataUtils.fromHalfFloat;
  const near: { o: ModelInstance; d: number }[] = [];
  const eyes = new THREE.Vector3();
  let last = 0;
  return {
    /** The turns now, into `rows` (LOOK_ROWS a looker); how many lookers, and whether any is still turning. */
    update(now: number, eye: THREE.Vector3, rows: THREE.Vector4[]): { count: number; moving: boolean } {
      const dt = Math.min(0.1, Math.max(0, now - last));
      last = now;
      if (!wanted.size && !turns.size) return { count: 0, moving: false };
      near.length = 0;
      for (const [o] of wanted) {
        const d = o.position.distanceTo(eye) / METER;
        // Lying, or carried leaning: its head is not over its feet.
        if (o.visible !== false && !(o.tilt && Math.abs(o.tilt[0]) > 0.3) && d < FAR) near.push({ o, d });
      }
      near.sort((a, b) => a.d - b.d);
      if (near.length > LOOKERS) near.length = LOOKERS;
      for (const { o } of near) if (!turns.has(o)) turns.set(o, { yaw: 0, pitch: 0, vy: 0, vp: 0 });
      let count = 0;
      let moving = false;
      for (const [o, turn] of turns) {
        const n = slotOf(o);
        const rig = rigOf(o.model);
        const to = wanted.get(o);
        const mine = to && near.some((k) => k.o === o);
        if (n === undefined || !rig || o.visible === false) {
          // Not drawn: nothing to ease.
          if (!mine) turns.delete(o);
          continue;
        }
        const m = rowOf(MODELS[o.model].anim!, o) * rig.bones * 12;
        const at = (b: number, i: number) => half(rig.data[m + b * 12 + i]);
        const head = rig.upper.bones[2];
        // The way the clip itself turns the head: most of it is taken off, or
        // someone looking round (the clip) would look round the speaker.
        const fx = at(head, 2);
        const fy = at(head, 6);
        const fz = at(head, 10);
        const own = Math.atan2(fx, fz);
        const ownUp = Math.asin(Math.max(-1, Math.min(1, fy)));
        let yaw = 0;
        let pitch = 0;
        if (mine) {
          eyesOf(o, eyes);
          const [dx, dy, dz] = [to.x - eyes.x, to.y - eyes.y, to.z - eyes.z];
          const flat = Math.hypot(dx, dz);
          const round = wrap(Math.atan2(dx, dz) - o.yaw);
          // What is behind is let go, not followed over the shoulder; nor what stands on one's feet.
          const k = smooth(140 * DEG, 105 * DEG, Math.abs(round)) * smooth(0.25, 0.6, flat / METER) * smooth(FAR, FAR - 10, o.position.distanceTo(eye) / METER);
          yaw = Math.max(-MAX_YAW, Math.min(MAX_YAW, 0.95 * round - 0.85 * own)) * k;
          pitch = Math.max(-DOWN, Math.min(UP, Math.atan2(dy, flat) - 0.85 * ownUp)) * k;
        }
        // A spring that never overshoots (about half a second), in small steps on a slow frame.
        const W = 6;
        for (let left = dt; left > 1e-6; left -= 0.02) {
          const h = Math.min(0.02, left);
          turn.vy += (W * W * (yaw - turn.yaw) - 2 * W * turn.vy) * h;
          turn.vp += (W * W * (pitch - turn.pitch) - 2 * W * turn.vp) * h;
          turn.yaw += turn.vy * h;
          turn.pitch += turn.vp * h;
        }
        if (Math.abs(yaw - turn.yaw) + Math.abs(pitch - turn.pitch) > 0.004) moving = true;
        else if (!mine) {
          turns.delete(o);
          continue;
        }
        if (count >= LOOKERS) continue;
        const r = count++ * LOOK_ROWS;
        // The feet's part reads the walk and the idle only (models.ts makeIk).
        rows[r].set(n, turn.yaw, turn.pitch, o.clip || o.ride ? 0 : 1);
        rig.upper.rest.forEach(([x, y, z], j) => {
          const b = rig.upper.bones[j];
          rows[r + 1 + j].set(at(b, 0) * x + at(b, 1) * y + at(b, 2) * z + at(b, 3), at(b, 4) * x + at(b, 5) * y + at(b, 6) * z + at(b, 7), at(b, 8) * x + at(b, 9) * y + at(b, 10) * z + at(b, 11), 0);
        });
      }
      return { count, moving };
    },
    /** ?depurar: how many are asked to look, and how many are turned now. */
    state: () => ({ wanted: wanted.size, turned: turns.size, turns: [...turns].map(([o, t]) => ({ model: o.model, yaw: Math.round(t.yaw / DEG), pitch: Math.round(t.pitch / DEG) })) }),
  };
}
