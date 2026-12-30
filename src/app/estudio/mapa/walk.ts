// Walking through a city at eye height. On the Mac: W A S D or the arrows
// to walk, the mouse dragged to look about, Shift to hurry. On the iPad: a
// thumb on the left half of the screen walks (a stick that appears where it
// touches), one on the right half looks. Houses, great buildings, walls and
// towers stop the walker; gates let them through.
import * as THREE from "three";
import { METER } from "./models";

export type WalkContext = {
  dom: HTMLElement;
  groundAt: (x: number, z: number) => number;
  /** Whether a body there would be inside something; `feet`: the height it stands at now, `from`: where. */
  blocked: (x: number, z: number, r: number, feet: number, from?: { x: number; z: number }) => boolean;
};

const EYE = 1.62 * METER;
const PACE = 1.4 * METER; // a walk, in world units a second
const HURRY = 3.6 * METER;
const BODY = 0.3 * METER;
/** A step down one can't climb back (over what townQueries.ts lets a walker step up), and how far on there must be room from its foot. */
const DROP = 0.5 * METER;
const WAY_OUT = 3 * METER;
const FEEL = 0.1 * METER;
/** More ground than this (paces of FEEL he can stand at) is no slot, however it is closed. */
const ROOMY = 500;
/** A step of one frame, about. */
const LEAST_STEP = 0.02 * METER;
/** How far a walker shut in by a new building is moved at most before he is taken to a street, and by what paces the free place is looked for. */
const NUDGE = 1.5 * METER;
const NUDGE_PACE = 0.05 * METER;

export function createWalk(ctx: WalkContext) {
  let on = false;
  let yaw = 0; // 0 looks toward -z (north)
  let pitch = 0;
  const at = new THREE.Vector2();
  const keys = new Set<string>();
  let hurry = false;
  let bob = 0;
  // The height the eyes go by: eased, for up a step or off a terrace they jumped.
  let level: number | null = null;
  // Touch: the walking stick and the looking finger.
  let stick: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  let look: { id: number; x: number; y: number } | null = null;
  let mouse: { x: number; y: number } | null = null;
  const stickEl = document.createElement("div");
  Object.assign(stickEl.style, {
    position: "absolute",
    width: "96px",
    height: "96px",
    marginLeft: "-48px",
    marginTop: "-48px",
    borderRadius: "50%",
    border: "2px solid rgba(255,255,255,0.7)",
    background: "rgba(255,255,255,0.15)",
    pointerEvents: "none",
    display: "none",
    zIndex: "40",
  });
  ctx.dom.parentElement?.appendChild(stickEl);

  const keyDown = (e: KeyboardEvent) => {
    if (!on) return;
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
      keys.add(k);
      e.preventDefault();
      e.stopPropagation();
    }
    if (e.key === "Shift") hurry = true;
  };
  const keyUp = (e: KeyboardEvent) => {
    keys.delete(e.key.toLowerCase());
    if (e.key === "Shift") hurry = false;
  };
  const down = (e: PointerEvent) => {
    if (!on) return;
    const r = ctx.dom.getBoundingClientRect();
    if (e.pointerType === "touch") {
      if (e.clientX - r.left < r.width / 2 && !stick) {
        stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
        Object.assign(stickEl.style, { display: "block", left: `${e.clientX - r.left}px`, top: `${e.clientY - r.top}px` });
      } else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    } else mouse = { x: e.clientX, y: e.clientY };
    ctx.dom.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const turn = (dx: number, dy: number) => {
    yaw -= dx * 0.004;
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.004, -1.2, 1.2);
  };
  const move = (e: PointerEvent) => {
    if (!on) return;
    if (stick && e.pointerId === stick.id) {
      stick.x = e.clientX;
      stick.y = e.clientY;
    } else if (look && e.pointerId === look.id) {
      turn(e.clientX - look.x, e.clientY - look.y);
      look.x = e.clientX;
      look.y = e.clientY;
    } else if (mouse) {
      turn(e.clientX - mouse.x, e.clientY - mouse.y);
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    }
  };
  const up = (e: PointerEvent) => {
    if (stick && e.pointerId === stick.id) {
      stick = null;
      stickEl.style.display = "none";
    }
    if (look && e.pointerId === look.id) look = null;
    if (e.pointerType !== "touch") mouse = null;
  };
  window.addEventListener("keydown", keyDown, true);
  window.addEventListener("keyup", keyUp, true);
  ctx.dom.addEventListener("pointerdown", down);
  ctx.dom.addEventListener("pointermove", move);
  ctx.dom.addEventListener("pointerup", up);
  ctx.dom.addEventListener("pointercancel", up);

  /**
   * Whether one who stands at a point, on ground of that height, can walk on
   * from there: `WAY_OUT` away, or over more ground than a slot has. The way is
   * felt for as a walker goes, in paces of 10 cm: half a metre looked at in one
   * leap had him over a wall he could not pass.
   */
  const leadsOn = (x: number, z: number, floor: number) => {
    const seen = new Set([0]);
    const way = [{ i: 0, j: 0, floor }];
    for (let next = way.pop(); next; next = way.pop()) {
      const { i, j } = next;
      if (Math.hypot(i, j) * FEEL >= WAY_OUT || seen.size > ROOMY) return true;
      const from = { x: x + i * FEEL, z: z + j * FEEL };
      const on: { i: number; j: number }[] = [];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!seen.has((i + a) * 1000 + j + b)) on.push({ i: i + a, j: j + b });
      // (Outward first: the last one put is the next one tried.)
      on.sort((p, q) => Math.hypot(p.i, p.j) - Math.hypot(q.i, q.j));
      for (const p of on) {
        const [px, pz] = [x + p.i * FEEL, z + p.j * FEEL];
        if (ctx.blocked(px, pz, BODY, next.floor, from)) continue;
        seen.add(p.i * 1000 + p.j);
        way.push({ ...p, floor: ctx.groundAt(px, pz) });
      }
    }
    return false;
  };
  /** The slots found lately; forgotten when the towns are shown anew. */
  const pits = new Map<number, boolean>();
  /** Whether a step there drops from `feet` into a slot with no way on (between a terrace, its neighbour and a house). */
  const pit = (x: number, z: number, feet: number) => {
    const floor = ctx.groundAt(x, z);
    if (feet - floor < DROP) return false;
    // (Asked over and over at an edge, up to 58 ways a frame: remembered by the hand's breadth.)
    const key = Math.round(x / FEEL) * 4194304 + Math.round(z / FEEL);
    let closed = pits.get(key);
    if (closed === undefined) {
      if (pits.size > 300) pits.clear();
      pits.set(key, (closed = !leadsOn(x, z, floor)));
    }
    return closed;
  };

  /** The nearest place within NUDGE where a walker stands free and can walk on, or null. */
  const beside = (x: number, z: number): [number, number] | null => {
    for (let i = 1; i * NUDGE_PACE <= NUDGE + 1e-9; i++)
      for (let k = 0; k < 32; k++) {
        const a = (k * Math.PI) / 16;
        const px = x + Math.cos(a) * i * NUDGE_PACE;
        const pz = z + Math.sin(a) * i * NUDGE_PACE;
        const floor = ctx.groundAt(px, pz);
        if (ctx.blocked(px, pz, BODY, floor)) continue;
        if (leadsOn(px, pz, floor)) return [px, pz];
        // (A closed pocket: what lies next to it is the same one. On a hand's breadth further out.)
        i += 3;
        break;
      }
    return null;
  };

  const dir = new THREE.Vector3();
  return {
    get on() {
      return on;
    },
    /** Starts walking at x, z, looking along yaw. */
    start(x: number, z: number, heading: number) {
      on = true;
      at.set(x, z);
      yaw = heading;
      level = null;
      pitch = -0.05;
      keys.clear();
    },
    /**
     * The towns were shown anew (another year, or ground mended under them):
     * where he now stands in a wall or a building with no step free, he is
     * moved to the nearest free place within a pace, or else to the one
     * `near` gives. True if he was moved.
     */
    setDown(near: (x: number, z: number) => [number, number] | null) {
      pits.clear();
      if (!on) return false;
      const feet = ctx.groundAt(at.x, at.y);
      if (!ctx.blocked(at.x, at.y, BODY, feet)) return false;
      // Every three degrees, as he feels his way in `update`: a way out along
      // two walls is often narrower than the 22 degrees tried before. Only a
      // frame's step: one of 25 cm "frees" a walker shut in a city wall, whom
      // his own small steps never get out.
      for (let k = 0; k < 120; k++) {
        const a = (k * Math.PI) / 60;
        if (!ctx.blocked(at.x + Math.cos(a) * LEAST_STEP, at.y + Math.sin(a) * LEAST_STEP, BODY, feet, { x: at.x, z: at.y })) return false;
      }
      const to = beside(at.x, at.y) ?? near(at.x, at.y);
      if (!to) return false;
      at.set(...to);
      level = null;
      return true;
    },
    stop() {
      on = false;
      stick = look = mouse = null;
      stickEl.style.display = "none";
      keys.clear();
    },
    /** Moves on by dt seconds; places the camera and the point it looks at. True while moving. */
    update(dt: number, camera: THREE.PerspectiveCamera, target: THREE.Vector3) {
      if (!on) return false;
      let fwd = 0;
      let side = 0;
      if (keys.has("w") || keys.has("arrowup")) fwd += 1;
      if (keys.has("s") || keys.has("arrowdown")) fwd -= 1;
      if (keys.has("a")) side -= 1;
      if (keys.has("d")) side += 1;
      if (keys.has("arrowleft")) yaw += dt * 1.6;
      if (keys.has("arrowright")) yaw -= dt * 1.6;
      let fast = hurry;
      if (stick) {
        const dx = (stick.x - stick.x0) / 48;
        const dy = (stick.y - stick.y0) / 48;
        const len = Math.hypot(dx, dy);
        if (len > 0.15) {
          fwd -= THREE.MathUtils.clamp(dy, -1.5, 1.5);
          side += THREE.MathUtils.clamp(dx, -1.5, 1.5);
          fast = len > 1.2;
        }
      }
      const len = Math.hypot(fwd, side);
      const moving = len > 0.01;
      if (moving) {
        const speed = (fast ? HURRY : PACE) * Math.min(1, len) * dt;
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        const vx = ((fx * fwd + -fz * side) / len) * speed;
        const vz = ((fz * fwd + fx * side) / len) * speed;
        // The whole step if it is free; else slide along what stops us, one
        // axis at a time. (The axes alone left a walker stuck for good in a
        // gap aslant between a terrace's foot and a house: each one went
        // deeper into one of the two.)
        const feet = ctx.groundAt(at.x, at.y);
        const free = (x: number, z: number) => !ctx.blocked(x, z, BODY, feet, { x: at.x, z: at.y }) && !pit(x, z, feet);
        if (free(at.x + vx, at.y + vz)) {
          at.x += vx;
          at.y += vz;
        } else {
          const { x, y } = at;
          if (free(at.x + vx, at.y)) at.x += vx;
          if (free(at.x, at.y + vz)) at.y += vz;
          // Neither: the way nearest to the one he wants, three degrees
          // at a time. (Between two houses not quite square to each other he
          // walked in until he touched both, and only the way along them, a
          // few degrees wide, led out again.)
          if (at.x === x && at.y === y)
            for (let k = 1; k < 58; k++) {
              const a = Math.ceil(k / 2) * 0.052 * (k % 2 ? 1 : -1);
              const nx = (vx * Math.cos(a) - vz * Math.sin(a)) * Math.cos(a);
              const nz = (vx * Math.sin(a) + vz * Math.cos(a)) * Math.cos(a);
              if (!free(x + nx, y + nz)) continue;
              at.set(x + nx, y + nz);
              break;
            }
        }
        bob += speed / METER * (fast ? 2.4 : 3.2);
      }
      const ground = ctx.groundAt(at.x, at.y);
      level = level === null || Math.abs(level - ground) > 6 * METER ? ground : level + (ground - level) * (1 - Math.exp(-dt * 12));
      camera.position.set(at.x, level + EYE + Math.sin(bob) * 0.03 * METER, at.y);
      dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      target.copy(camera.position).addScaledVector(dir, 5 * METER);
      camera.lookAt(target);
      return moving || !!look || !!mouse || keys.size > 0 || Math.abs(level - ground) > 0.01 * METER;
    },
    dispose() {
      window.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("keyup", keyUp, true);
      ctx.dom.removeEventListener("pointerdown", down);
      ctx.dom.removeEventListener("pointermove", move);
      ctx.dom.removeEventListener("pointerup", up);
      ctx.dom.removeEventListener("pointercancel", up);
      stickEl.remove();
    },
  };
}
