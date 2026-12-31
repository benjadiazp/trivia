// Cinematic cameras for the stories: a list of shots (shots.mjs) played on
// the story's clock. Where the camera is at second t is worked out from t
// alone (the subjects where they are at t, a lag as the subject at t - lag,
// handheld shake as sines of t), so a scene can be paused, scrubbed and
// played again and always shows the same shot.
//
// The cinema moves the real camera and the orbit point (`controls.target`)
// as a user would, so the terrain tiles, the towns, the grass and every
// level of detail follow it. While it directs, the map's own controls are
// off; any touch, click, wheel or Esc gives the camera back.
import * as THREE from "three";
import { METER } from "./units";

/** A number held through the shot, or [from, to] eased over it. */
export type Num = number | [number, number];
/** A place id, a story subject ("@company", see shots.mjs) or [lat, lon]. */
export type SubjectRef = string | [number, number];
export type ShotKind = "establish" | "dolly" | "orbit" | "crane" | "track" | "ground" | "path" | "locked" | "lookUp";
export type Ease = "linear" | "in" | "out" | "inOut";
/** A keyframe of a path: metres from the shot's subject, seconds from the shot's start. */
export type PathKey = { t: number; pos: [number, number, number]; look: [number, number, number]; fov?: number; roll?: number };

export type Shot = {
  kind: ShotKind;
  /** When it starts, in seconds into the step. It lasts until the next shot. */
  at: number;
  /** What it is about (default: the step's place). */
  subject?: SubjectRef;
  /** What it aims at, when not the subject. */
  look?: SubjectRef;
  /** Metres from the subject, along the ground. */
  distance?: Num;
  /** Metres above the subject. */
  height?: Num;
  /** Degrees: the compass bearing from the subject to the camera (0 north,
   *  90 east); with `relative`, from the subject's heading (0 ahead of it,
   *  180 behind). */
  angle?: Num;
  /** Measure `angle` from the way the subject faces or moves. */
  relative?: boolean;
  /** No blur, near or far: for someone who looks out over a land that matters as much. */
  sharp?: boolean;
  /** Metres to the right (over the shoulder). */
  side?: number;
  /** Metres above the look point to aim at (a person's chest, a wall's top). */
  aim?: number;
  /** Degrees to aim above (+) or below the look point. */
  tilt?: Num;
  /** Where the subject sits on screen, as a share of the width and height from the middle. */
  shift?: [number, number];
  /** Vertical field of view in degrees (a zoom when it changes). */
  fov?: Num;
  /** Degrees of roll (keep it subtle). */
  roll?: Num;
  ease?: Ease;
  /** Seconds to blend in from the shot before (0: a cut). */
  blend?: number;
  /** Seconds the camera trails a moving subject by. */
  lag?: number;
  /** Seconds ahead of the subject it aims at. */
  lead?: number;
  /** Gentle shake of a camera held by hand, 0–1. */
  handheld?: number;
  /** A path's keyframes. */
  keys?: PathKey[];
};

/** Where a subject is at time t (a fresh or reused vector: it is copied at once). */
export type SubjectSample = { pos: THREE.Vector3; yaw?: number } | null;
export type Subject = (t: number) => SubjectSample;

export type ShotEnv = {
  /** A subject by reference; undefined for the step's own place. */
  subject: (ref: SubjectRef | undefined) => Subject;
  /** World units per metre of the shots: METER on the map, more where the
   *  story draws its people larger than life (they and the shots grow alike). */
  unit: number;
  /** When the last shot ends (the step's length). */
  end: number;
  /** Width over height of the view, for `shift`. */
  aspect?: number;
  /** Width of a subject that needs extra room on a portrait screen. */
  wideSubject?: { ref: string; metres: number };
  /** The ground's height (world units) at x, z. */
  groundAt?: (x: number, z: number) => number;
  /** The water's surface at x, z, or null on land. */
  waterLevel?: (x: number, z: number) => number | null;
  /** Whether a building or a wall stands at x, z (within r). */
  blocked?: (x: number, z: number, r: number) => boolean;
  /** Moves every subject right by this share of the width (to clear a card). */
  shiftX?: number;
  /**
   * The shares of the height covered over and under the free part (a phone's
   * story card takes the lower half and more), asked each frame; null: none.
   * The subject is put in the middle of what is left, and the view opened
   * so that what a shot frames still fits there.
   */
  covered?: () => { top: number; bottom: number } | null;
};

/** The share of the height a shot needs, and how much wider it may be made for it. */
const NEEDS = 0.6;
const WIDEST = 1.45;

/**
 * `focus` is the orbit point: on the land, for the controls and the streaming.
 * `optic` is what the lens is focused on: what the shot is about, before the
 * picture is moved to clear the story card. In the temple's court, 59 m over
 * the land, a lens focused on the orbit point blurred everybody 6 m away.
 */
export type Pose = { position: THREE.Vector3; look: THREE.Vector3; focus: THREE.Vector3; optic: THREE.Vector3; fov: number; roll: number };

const DEFAULT_FOV = 45;
// Each kind is a preset of the same rig: what a shot doesn't say comes from here.
const DEFAULTS: Record<ShotKind, Partial<Shot>> = {
  establish: { distance: 2500, height: 1100, angle: [200, 190], fov: [42, 38], ease: "linear" },
  dolly: { distance: [320, 140], height: [110, 50], angle: 200 },
  orbit: { distance: 160, height: 60, angle: [160, 250], ease: "linear" },
  crane: { distance: 90, height: [4, 140], angle: 200 },
  track: { distance: 26, height: 7, angle: 160, relative: true, lag: 0.6, lead: 1, aim: 1.5, ease: "linear" },
  ground: { distance: 3.2, height: 1.65, angle: 180, relative: true, side: 0.55, lag: 0.3, lead: 1.5, aim: 1.4, handheld: 0.35, fov: 50, ease: "linear" },
  path: { ease: "inOut" },
  locked: { distance: 60, height: 2, angle: 180, aim: 1.5 },
  lookUp: { distance: 0, height: 1.65, angle: 0, tilt: 50, fov: 60, aim: 0 },
};

type Prepared = Shot & { start: number; end: number };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const EASES: Record<Ease, (u: number) => number> = {
  linear: (u) => u,
  in: (u) => u * u * u,
  out: (u) => 1 - (1 - u) ** 3,
  inOut: (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2),
};
const val = (n: Num | undefined, e: number, fallback: number) => (n == null ? fallback : typeof n === "number" ? n : n[0] + (n[1] - n[0]) * e);
const rad = THREE.MathUtils.degToRad;

/** Smooth noise in about −1…1, the same for the same t. */
const wobble = (t: number, seed: number) => Math.sin(t * 1.31 + seed) * 0.55 + Math.sin(t * 2.97 + seed * 2.3) * 0.3 + Math.sin(t * 6.1 + seed * 4.7) * 0.15;

/** The shots in order, with their defaults, start and end. */
export function prepareShots(shots: Shot[], end: number): Prepared[] {
  const sorted = [...shots].sort((a, b) => a.at - b.at);
  return sorted.map((s, i) => {
    const merged = { ...DEFAULTS[s.kind], ...s };
    const next = sorted[i + 1]?.at ?? Math.max(end, s.at + (s.kind === "path" && s.keys?.length ? s.keys[s.keys.length - 1].t : 0.001));
    return { ...merged, start: s.at, end: Math.max(next, s.at + 0.001) };
  });
}

/** A uniform Catmull-Rom curve through p0..p3, between p1 and p2. */
const catmull = (p0: number, p1: number, p2: number, p3: number, f: number) => {
  const f2 = f * f;
  const f3 = f2 * f;
  return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (3 * p1 - p0 - 3 * p2 + p3) * f3);
};

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();

/** Copies a subject's place at t into out; false if it has none now. */
function sampleInto(subject: Subject, t: number, out: THREE.Vector3) {
  const s = subject(t);
  if (!s) return false;
  out.copy(s.pos);
  return true;
}

/** Which way a subject faces at t: its own yaw, or else the way it moves (over two seconds, so corners are rounded). */
function headingOf(subject: Subject, t: number) {
  const s = subject(t);
  if (s?.yaw != null) return s.yaw;
  if (!sampleInto(subject, t + 0.5, _a) || !sampleInto(subject, t - 1.5, _b)) return 0;
  const dx = _a.x - _b.x;
  const dz = _a.z - _b.z;
  return dx * dx + dz * dz > 1e-14 ? Math.atan2(dx, dz) : 0;
}

/** One shot's camera at time t, before blending and clearance. */
function shotPose(s: Prepared, t: number, env: ShotEnv, out: Pose) {
  const unit = env.unit;
  const e = EASES[s.ease ?? "inOut"](clamp01((t - s.start) / (s.end - s.start)));
  // A locked-off camera is framed once, on the subject as it was when the shot began.
  const st = s.kind === "locked" ? s.start : t;
  const subject = env.subject(s.subject);
  const lag = s.lag ?? 0;
  const anchor = out.focus;
  if (!sampleInto(subject, st - lag, anchor) && !sampleInto(env.subject(undefined), st, anchor)) anchor.set(0, 0, 0);
  out.fov = val(s.fov, e, DEFAULT_FOV);
  out.roll = val(s.roll, e, 0);

  if (s.kind === "path" && s.keys && s.keys.length >= 2) {
    const k = s.keys;
    const span = k[k.length - 1].t - k[0].t || 1;
    const tau = k[0].t + EASES[s.ease ?? "inOut"](clamp01((t - s.start - k[0].t) / span)) * span;
    let i = 0;
    while (i < k.length - 2 && k[i + 1].t < tau) i++;
    const f = clamp01((tau - k[i].t) / (k[i + 1].t - k[i].t || 1));
    const q = (j: number) => k[Math.max(0, Math.min(k.length - 1, j))];
    const curve = (field: "pos" | "look", axis: number) => catmull(q(i - 1)[field][axis], q(i)[field][axis], q(i + 1)[field][axis], q(i + 2)[field][axis], f);
    out.position.set(curve("pos", 0), curve("pos", 1), curve("pos", 2)).multiplyScalar(unit).add(anchor);
    out.look.set(curve("look", 0), curve("look", 1), curve("look", 2)).multiplyScalar(unit).add(anchor);
    out.optic.copy(out.look);
    out.fov = (q(i).fov ?? DEFAULT_FOV) + ((q(i + 1).fov ?? DEFAULT_FOV) - (q(i).fov ?? DEFAULT_FOV)) * f;
    out.roll = (q(i).roll ?? 0) + ((q(i + 1).roll ?? 0) - (q(i).roll ?? 0)) * f;
  } else {
    const bearing = rad(val(s.angle, e, 0));
    // The direction from the subject to the camera, along the ground (x east, z south).
    let dx: number;
    let dz: number;
    if (s.relative) {
      const yaw = headingOf(subject, st - lag) + bearing;
      dx = Math.sin(yaw);
      dz = Math.cos(yaw);
    } else {
      dx = Math.sin(bearing);
      dz = -Math.cos(bearing);
    }
    const d = val(s.distance, e, 0) * unit;
    out.position.set(anchor.x + dx * d, anchor.y + val(s.height, e, 0) * unit, anchor.z + dz * d);
    const aim = (s.aim ?? 0) * unit;
    if (s.look != null || s.kind !== "lookUp") {
      const lookAt = s.look != null ? env.subject(s.look) : subject;
      if (!sampleInto(lookAt, st + (s.lead ?? 0), out.look)) out.look.copy(anchor);
      out.look.y += aim;
    } else {
      // Looking up from where the subject stands, away from the bearing.
      out.look.set(out.position.x - dx * 10 * unit, out.position.y, out.position.z - dz * 10 * unit);
    }
    // Never aim at the camera itself.
    if (out.look.distanceToSquared(out.position) < 1e-16) out.look.set(out.position.x - dx * unit, out.position.y, out.position.z - dz * unit);
    out.optic.copy(out.look);
    // Everything sharp: as if it were focused on the land far behind.
    if (s.sharp) out.optic.sub(out.position).setLength(LANDSCAPE[1] * 1.1 * unit).add(out.position);
    // The sky: nothing near is what the shot is about.
    if (s.look == null && s.kind === "lookUp") out.optic.sub(out.position).setLength(SKY * unit).add(out.position);
    if (s.side) {
      _fwd.subVectors(out.look, out.position).setY(0).normalize();
      out.position.addScaledVector(_right.set(-_fwd.z, 0, _fwd.x), s.side * unit);
    }
    const tilt = val(s.tilt, e, 0);
    if (tilt) {
      _fwd.subVectors(out.look, out.position);
      const len = _fwd.length();
      const flat = Math.hypot(_fwd.x, _fwd.z) || 1e-9;
      const pitch = Math.min(rad(85), Math.max(-rad(85), Math.atan2(_fwd.y, flat) + rad(tilt)));
      out.look.set(out.position.x + (_fwd.x / flat) * Math.cos(pitch) * len, out.position.y + Math.sin(pitch) * len, out.position.z + (_fwd.z / flat) * Math.cos(pitch) * len);
    }
  }
  // The orbit point stays on the ground under what is filmed (looking up, under the camera).
  if (s.kind !== "lookUp") anchor.copy(out.look);

  // Where the subject sits on screen: the aim moves the other way.
  const sx = (s.shift?.[0] ?? 0) + (env.shiftX ?? 0);
  let sy = s.shift?.[1] ?? 0;
  const covered = env.covered?.();
  if (covered) {
    sy += (covered.bottom - covered.top) / 2;
    const open = Math.min(WIDEST, Math.max(1, NEEDS / Math.max(0.1, 1 - covered.bottom - covered.top)));
    out.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(rad(out.fov) / 2) * open));
  }
  const aspect = env.aspect ?? 16 / 9;
  const wide = env.wideSubject;
  if (wide && s.subject === wide.ref && aspect < 1) {
    // On a phone the landing shots cut off both ends of the ark.
    // Ease the camera back along its line of sight. Adding the squared
    // distance preserves the dolly motion and leaves distant shots alone.
    const half = wide.metres * unit * 0.6;
    const fit = half / Math.tan(rad(out.fov) / 2);
    const dist = out.position.distanceTo(out.look);
    const extra = fit * fit * (1 / (aspect * aspect) - 1);
    if (dist > 0) out.position.sub(out.look).setLength(Math.sqrt(dist * dist + extra)).add(out.look);
  }
  const shake = s.handheld ?? 0;
  if (sx || sy || shake) {
    _fwd.subVectors(out.look, out.position);
    const dist = _fwd.length();
    _fwd.divideScalar(dist || 1);
    _right.crossVectors(_fwd, UP).normalize();
    _up.crossVectors(_right, _fwd);
    const halfH = dist * Math.tan(rad(out.fov) / 2);
    const halfW = halfH * aspect;
    out.look.addScaledVector(_right, -sx * 2 * halfW).addScaledVector(_up, -sy * 2 * halfH);
    if (shake) {
      // A body breathing and shifting its weight: a few centimetres close
      // in, a fraction of a degree of aim.
      const p = shake * Math.min(dist * 0.004, 0.12 * unit);
      out.position.x += wobble(t, 1) * p;
      out.position.y += wobble(t, 2) * p;
      out.position.z += wobble(t, 3) * p;
      out.look.addScaledVector(_right, wobble(t, 4) * shake * dist * 0.006).addScaledVector(_up, wobble(t, 5) * shake * dist * 0.005);
      out.roll += wobble(t, 6) * shake * 0.6;
    }
  }
}

const mixPose = (a: Pose, b: Pose, k: number) => {
  a.position.lerp(b.position, k);
  a.look.lerp(b.look, k);
  a.focus.lerp(b.focus, k);
  a.optic.lerp(b.optic, k);
  a.fov += (b.fov - a.fov) * k;
  a.roll += (b.roll - a.roll) * k;
};

export const makePose = (): Pose => ({ position: new THREE.Vector3(), look: new THREE.Vector3(), focus: new THREE.Vector3(), optic: new THREE.Vector3(), fov: DEFAULT_FOV, roll: 0 });
const blendPose = makePose();

/**
 * The camera at second t of a shot list: the shot playing then, blended
 * from the one before if it asks to, kept above the ground, the water and
 * the buildings. A pure function of t (and of where the subjects are at t).
 */
export function evaluateShots(shots: Prepared[], t: number, env: ShotEnv, out: Pose) {
  if (!shots.length) return out;
  let i = 0;
  while (i < shots.length - 1 && shots[i + 1].start <= t) i++;
  const s = shots[i];
  shotPose(s, t, env, out);
  const blend = s.blend ?? 0;
  if (i > 0 && blend > 0 && t < s.start + blend) {
    shotPose(shots[i - 1], t, env, blendPose);
    const k = EASES.inOut(clamp01((t - s.start) / blend));
    // From the old shot toward the new.
    blendPose.position.lerp(out.position, k);
    blendPose.look.lerp(out.look, k);
    blendPose.focus.lerp(out.focus, k);
    blendPose.optic.lerp(out.optic, k);
    blendPose.fov += (out.fov - blendPose.fov) * k;
    blendPose.roll += (out.roll - blendPose.roll) * k;
    out.position.copy(blendPose.position);
    out.look.copy(blendPose.look);
    out.focus.copy(blendPose.focus);
    out.optic.copy(blendPose.optic);
    out.fov = blendPose.fov;
    out.roll = blendPose.roll;
  }
  clearance(out, env);
  return out;
}

/** Keeps the camera out of the hills, the sea and the buildings, and the orbit point on the ground. */
function clearance(p: Pose, env: ShotEnv) {
  const g = env.groundAt;
  if (!g) return;
  const { x, z } = p.position;
  // The ground under the camera and a little around it (the near plane
  // must not cut into a slope beside it).
  const dist = p.position.distanceTo(p.look);
  const r = Math.max(2 * METER, dist * 0.02);
  const ground = Math.max(g(x, z), g(x + r, z), g(x - r, z), g(x, z + r), g(x, z - r));
  const clear = Math.max(1.2 * METER, 0.6 * env.unit);
  let floor = ground + clear;
  const water = env.waterLevel?.(x, z);
  if (water != null) floor = Math.max(floor, water + clear);
  // And high enough for no crest to stand before what it films: at sea close by.
  if (water != null && dist < 90 * METER)
    for (const s of [0.15, 0.3, 0.45, 0.6]) {
      const wave = env.waterLevel?.(x + (p.look.x - x) * s, z + (p.look.z - z) * s);
      if (wave) floor = Math.max(floor, Math.min((wave + 0.4 * METER - p.look.y * s) / (1 - s), p.look.y + 14 * METER));
    }
  // Inside a house or a wall: over its roof.
  if (env.blocked?.(x, z, 1.5 * METER)) floor = Math.max(floor, ground + 14 * METER);
  if (p.position.y < floor) p.position.y = floor;
  p.focus.y = g(p.focus.x, p.focus.z);
}

// Metres (of the shots' own): in focus this much nearer and farther than the
// subject at least; a subject this far is filmed without blur (a lens for
// people holds a whole landscape: blurred, a city looks like a miniature);
// how far off the sky counts as.
const IN_FOCUS = 15;
const LANDSCAPE = [40, 160];
const SKY = 1000;

export type Lens = { /** Along the camera's axis, as the depth it is compared with (world units). */ depth: number; /** How far from it everything is out of focus (world units). */ range: number; /** 0: no blur; 1: all of it. */ amount: number };
const _lens = new THREE.Vector3();
/** The lens focused on a point, for the camera as it stands now. `unit`: world units per metre of the shot. */
export function lensFor(camera: THREE.Camera, optic: THREE.Vector3, unit: number): Lens {
  const forward = camera.getWorldDirection(_lens);
  const e = camera.matrixWorld.elements;
  const depth = (optic.x - e[12]) * forward.x + (optic.y - e[13]) * forward.y + (optic.z - e[14]) * forward.z;
  if (!(depth > 0)) return { depth: 0, range: IN_FOCUS * unit, amount: 0 };
  return { depth, range: Math.max(IN_FOCUS * unit, depth * 0.6), amount: 1 - THREE.MathUtils.smoothstep(depth / unit, LANDSCAPE[0], LANDSCAPE[1]) };
}

/** Puts the camera at a pose: position, aim, roll, field of view. */
export function applyPose(camera: THREE.PerspectiveCamera, p: Pose) {
  camera.position.copy(p.position);
  camera.up.copy(UP);
  camera.lookAt(p.look);
  if (p.roll) camera.rotateZ(rad(p.roll));
  if (camera.fov !== p.fov) {
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
  }
}

export type CinemaOptions = {
  camera: THREE.PerspectiveCamera;
  /** The map controls' orbit point: the cinema moves it with the camera. */
  target: THREE.Vector3;
  /** Where the user's touches, clicks and wheel come in. */
  dom: HTMLElement;
  /** The map controls' limits, so the view handed back is one they accept. */
  limits: { minDistance: number; maxDistance: number; maxPolar: number };
  groundAt?: (x: number, z: number) => number;
  requestRender: () => void;
  /** While true the camera given back stays where the shot left it: the view from before the story would show a world that isn't there (the Flood). */
  stay?: () => boolean;
  /** Hears when shots start and stop directing the camera. */
  onChange?: (directing: boolean) => void;
};

export type Cinema = ReturnType<typeof createCinema>;

/**
 * Directs the camera with a shot list. `direct` starts (keeping the view
 * the user had), `at(t)` shows second t, `release` gives the camera back:
 * restoring the user's view, handing over where the shot left it, or
 * leaving the camera to whoever moves it next.
 */
export function createCinema(o: CinemaOptions) {
  let shots: Prepared[] | null = null;
  let nextShot = 1;
  let cut = 0;
  let env: ShotEnv | null = null;
  let saved: { position: THREE.Vector3; target: THREE.Vector3; fov: number } | null = null;
  let back: { from: Pose; to: Pose; start: number; fovOnly: boolean } | null = null;
  let moved = false;
  /** The second last shown. */
  let shown = 0;
  const pose = makePose();
  let unit = METER;
  /** Milliseconds spent working out shots (for ?depurar). */
  let cost = 0;

  const current = (): Pose => {
    const p = makePose();
    p.position.copy(o.camera.position);
    p.focus.copy(o.target);
    p.optic.copy(pose.optic);
    p.look.copy(o.camera.getWorldDirection(new THREE.Vector3())).multiplyScalar(o.camera.position.distanceTo(o.target) || 1).add(o.camera.position);
    p.fov = o.camera.fov;
    // The roll the camera has now, about its own aim.
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(o.camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(o.camera.quaternion);
    p.roll = THREE.MathUtils.radToDeg(Math.atan2(-right.y, up.y));
    return p;
  };

  /** A view the map controls accept: not too steep, not too near, the orbit point on the ground. */
  const legal = (p: Pose) => {
    const { minDistance, maxDistance, maxPolar } = o.limits;
    if (o.groundAt) p.focus.y = o.groundAt(p.focus.x, p.focus.z);
    const sph = new THREE.Spherical().setFromVector3(p.position.clone().sub(p.focus));
    sph.phi = Math.min(maxPolar, Math.max(0.05, sph.phi));
    sph.radius = Math.min(maxDistance, Math.max(minDistance, sph.radius));
    p.position.setFromSpherical(sph).add(p.focus);
    p.look.copy(p.focus);
    p.optic.copy(p.focus);
    p.roll = 0;
    return p;
  };

  const release = (mode: "restore" | "inPlace" | "none") => {
    if (!shots && !back) return;
    const was = !!shots;
    shots = null;
    env = null;
    const from = current();
    let to: Pose;
    if (mode === "restore" && saved && !o.stay?.()) {
      to = makePose();
      to.position.copy(saved.position);
      to.focus.copy(saved.target);
      to.look.copy(saved.target);
      to.fov = saved.fov;
      to = legal(to);
    } else {
      to = legal(current());
      to.fov = saved?.fov ?? DEFAULT_FOV;
    }
    saved = null;
    back = { from, to, start: performance.now(), fovOnly: mode === "none" };
    o.requestRender();
    if (was) o.onChange?.(false);
  };

  const onInput = () => {
    if (shots) release("restore");
  };
  o.dom.addEventListener("pointerdown", onInput, true);
  o.dom.addEventListener("wheel", onInput, { capture: true, passive: true });
  o.dom.addEventListener("touchstart", onInput, { capture: true, passive: true });

  return {
    /** Shots are directing the camera now. */
    get directing() {
      return !!shots;
    },
    /** The cinema moves the camera this frame (directing, or giving it back). */
    get owns() {
      return !!shots || (!!back && !back.fovOnly);
    },
    /** The picture can recover sharpness at a hard cut without a visible change mid-shot. */
    get cut() {
      return cut;
    },
    /** The lens on what is being filmed, or on the orbit point when the user steers (Cine). */
    lens(): Lens {
      return shots || (back && !back.fovOnly) ? lensFor(o.camera, pose.optic, unit) : lensFor(o.camera, o.target, METER);
    },
    get cost() {
      return cost;
    },
    /** Starts directing with these shots (the user's view is kept to go back to). */
    direct(list: Shot[], with_: ShotEnv) {
      if (!saved) saved = { position: o.camera.position.clone(), target: o.target.clone(), fov: back ? back.to.fov : o.camera.fov };
      const was = !!shots;
      shots = prepareShots(list, with_.end);
      nextShot = 1;
      env = with_;
      unit = with_.unit;
      back = null;
      if (!was) o.onChange?.(true);
    },
    /** Shows second t of the shots. */
    at(t: number) {
      if (!shots || !env) return;
      const t0 = performance.now();
      shown = t;
      while (nextShot < shots.length && t >= shots[nextShot].start) {
        if (!shots[nextShot].blend) cut++;
        nextShot++;
      }
      // A tablet can rotate in the middle of a shot.
      env.aspect = o.camera.aspect;
      evaluateShots(shots, t, env, pose);
      applyPose(o.camera, pose);
      o.target.copy(pose.focus);
      cost = performance.now() - t0;
      moved = true;
      o.requestRender();
    },
    /** The pose at t without moving the camera (for tests and the workbench). */
    poseAt(t: number, out = makePose()) {
      if (shots && env) evaluateShots(shots, t, env, out);
      return out;
    },
    release,
    /** Called once a frame by the map: eases the camera back. Whether it moved. */
    update(now: number) {
      if (shots) {
        // A step held still is filmed from where its shot stood, but the sea and
        // the ships on it go on: a storm's crest closed over the camera (Cauda:
        // nothing but the brown bottom of the sea) or stood before the ship. Over
        // water its shot is worked out again as they move.
        if (!moved && env?.waterLevel?.(pose.position.x, pose.position.z) != null) {
          evaluateShots(shots, shown, env, pose);
          if (o.camera.position.distanceTo(pose.position) > 1e-7) {
            applyPose(o.camera, pose);
            o.target.copy(pose.focus);
            return true;
          }
        }
        const m = moved;
        moved = false;
        return m;
      }
      if (!back) return false;
      const k = clamp01((now - back.start) / 1100);
      const e = EASES.inOut(k);
      if (back.fovOnly) {
        const fov = back.from.fov + (back.to.fov - back.from.fov) * e;
        if (o.camera.fov !== fov) {
          o.camera.fov = fov;
          o.camera.updateProjectionMatrix();
        }
      } else {
        pose.position.copy(back.from.position);
        pose.look.copy(back.from.look);
        pose.focus.copy(back.from.focus);
        pose.optic.copy(back.from.optic);
        pose.fov = back.from.fov;
        pose.roll = back.from.roll;
        mixPose(pose, back.to, e);
        applyPose(o.camera, pose);
        o.target.copy(pose.focus);
      }
      if (k >= 1) back = null;
      o.requestRender();
      return true;
    },
    dispose() {
      o.dom.removeEventListener("pointerdown", onInput, true);
      o.dom.removeEventListener("wheel", onInput, true);
      o.dom.removeEventListener("touchstart", onInput, true);
    },
  };
}
