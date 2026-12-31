// The orbit camera owns flights, framing and following a story. The walker
// and the cinema can take it over. None of these calculations needs a GPU.
import * as THREE from "three";
import type { MapControls } from "three/addons/controls/MapControls.js";
import type { MapScene } from "./sceneApi";
import { METER } from "./units";

const toRad = (d: number) => (d * Math.PI) / 180;
type Viewport = Pick<HTMLElement, "clientHeight" | "clientWidth">;
type Height = (x: number, z: number) => number;
type Card = Parameters<MapScene["keepClear"]>[1];

export function createSceneNavigation(deps: {
  camera: THREE.PerspectiveCamera;
  controls: MapControls;
  container: Viewport;
  pixelRatio: number;
  standXZ: Height;
  taken: () => boolean;
  setBound: (target: THREE.Vector3 | null, eye: THREE.Vector3) => void;
  requestRender: () => void;
}) {
  const { camera, controls, container, pixelRatio, standXZ, taken, setBound, requestRender } = deps;
  let flight: { from: THREE.Vector3; to: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3; start: number } | null = null;
  const fly = (to: THREE.Vector3, toTarget: THREE.Vector3) => {
    flight = { from: camera.position.clone(), to, fromTarget: controls.target.clone(), toTarget, start: performance.now() };
    // (Close enough for its towns to be seen near by.)
    setBound(to.distanceTo(toTarget) < 3 ? toTarget : null, to);
    requestRender();
  };

  function advance(now: number) {
    if (!flight) return;
    const t = Math.min(1, (now - flight.start) / 1100);
    const ease = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    camera.position.lerpVectors(flight.from, flight.to, ease);
    controls.target.lerpVectors(flight.fromTarget, flight.toTarget, ease);
    if (t >= 1) flight = null;
  }

  function raiseFlight(dy: number) {
    if (!flight) return;
    flight.to.y += dy;
    flight.toTarget.y += dy;
    flight.from.y += dy;
    flight.fromTarget.y += dy;
  }

  /**
   * The controls' step of a frame; true while the view moves. Their own answer
   * is by distance (under 10 m they say it stands still, however near the eye) and their glide never quite ends: for 5-7 s it moved the camera by
   * less than anyone sees, and every move drew the map anew. Here by the
   * screen: once a frame's step is under GLIDE_END pixels, the rest of the
   * glide (some seven such steps) is taken at once, and the camera is still.
   */
  const GLIDE_END = 0.03;
  const beforeStep = { eye: new THREE.Vector3(), aim: new THREE.Vector3(), turn: new THREE.Quaternion() };
  const glide = () => {
    const { eye, aim, turn } = beforeStep;
    eye.copy(camera.position);
    aim.copy(controls.target);
    turn.copy(camera.quaternion);
    const said = controls.update();
    const panned = aim.distanceTo(controls.target);
    // The eye about its target: turned or nearer.
    const turned = Math.hypot(camera.position.x - controls.target.x - eye.x + aim.x, camera.position.y - controls.target.y - eye.y + aim.y, camera.position.z - controls.target.z - eye.z + aim.z);
    const focal = (container.clientHeight * pixelRatio) / (2 * Math.tan(toRad(camera.fov / 2)));
    // And the view's own turn: a flight has moved the eye and its target
    // before this, so the controls then only aim the camera, and from straight
    // above a turn of the map hardly moves the eye. (Without it the aim was
    // put back each frame: a flight landed looking where it had looked before.)
    const q = camera.quaternion;
    const spun = 2 * Math.hypot(q.x - turn.x, q.y - turn.y, q.z - turn.z, q.w - turn.w) * focal;
    const pixels = Math.max(((panned + turned) / camera.position.distanceTo(controls.target)) * focal, spun);
    if (pixels >= GLIDE_END) return true;
    if (pixels > 1e-5) {
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = true;
    } else {
      // Only the rounding of the controls' angles: not a move.
      camera.position.copy(eye);
      controls.target.copy(aim);
      camera.quaternion.copy(turn);
    }
    return said;
  };
  const keepToGround = () => {
    if (flight || taken()) return;
    const t = controls.target;
    const gy = standXZ(t.x, t.z);
    const dy = gy - t.y;
    if (Math.abs(dy) > 1e-7) {
      const step = Math.abs(dy) < 2 * METER ? dy : dy * 0.35;
      t.y += step;
      camera.position.y += step;
      requestRender();
    }
    const d = camera.position.distanceTo(t);
    const floor = standXZ(camera.position.x, camera.position.z) + Math.max(4 * METER, d * 0.08);
    if (camera.position.y < floor) {
      // What it aims at comes up with it. (The first days' water rising over a
      // view close to the ground lifted the eye at once and its aim little by
      // little: when the water had gone it stayed 25 km over the sixth day's herds.)
      t.y += Math.min(floor - camera.position.y, Math.max(0, gy - t.y));
      camera.position.y = floor;
      requestRender();
    }
  };

  // The middle of what was last framed: zooming with the buttons keeps it in view.
  let focus: THREE.Vector3 | null = null;
  /** From what was last framed to where the camera aims: what keeps it clear of the card. */
  const aside = new THREE.Vector3();
  let userMoved = false;
  const takeCamera = () => {
    focus = null;
    userMoved = true;
  };
  controls.addEventListener("start", takeCamera);

  /** Frames these points on screen (see flyTo). */
  // `pitch`: how steeply to look down (0 level, 1 straight down); kept as it is when not given.
  const frameView = (points: THREE.Vector3[], options?: { distance?: number; shiftX?: number; shiftY?: number; pitch?: number; search?: boolean }) => {
    if (!points.length) return;
    const box = new THREE.Box3().setFromPoints(points);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    if (options?.search && points.length === 1) {
      const current = camera.position.distanceTo(controls.target);
      const gap = Math.hypot(center.x - controls.target.x, center.z - controls.target.z);
      options = { distance: searchDistance(current, gap) };
    }
    const distance = options?.distance ?? Math.min(380, Math.max(18, Math.max(size.x, size.z) * 1.35));
    focus = center.clone();
    // Look a little south of the middle, so the places sit above the
    // timeline card at the bottom of the screen.
    center.z += distance * 0.12;
    const direction = camera.position.clone().sub(controls.target).normalize();
    if (options?.pitch != null) {
      const flat = new THREE.Vector2(direction.x, direction.z);
      if (flat.lengthSq() < 1e-8) flat.set(0, 1);
      flat.normalize().multiplyScalar(Math.cos(Math.asin(options.pitch)));
      direction.set(flat.x, options.pitch, flat.y);
    } else if (direction.y < 0.55) direction.set(direction.x, 0.8, direction.z).normalize();
    if (options?.shiftX) {
      // Aim left of the places, so they appear right of the card.
      const right = new THREE.Vector3().crossVectors(direction.clone().negate(), new THREE.Vector3(0, 1, 0)).normalize();
      const visibleWidth = 2 * distance * Math.tan(toRad(camera.fov / 2)) * camera.aspect;
      center.addScaledVector(right, -options.shiftX * visibleWidth);
    }
    if (options?.shiftY) {
      // Aim nearer than the places, so they appear over the card (a phone's).
      const slope = 2 * options.shiftY * Math.tan(toRad(camera.fov / 2));
      const flat = Math.hypot(direction.x, direction.z);
      const near = (distance * slope) / Math.max(0.2, direction.y - slope * flat);
      if (flat > 1e-6) center.add(new THREE.Vector3((direction.x / flat) * near, 0, (direction.z / flat) * near));
    }
    aside.copy(center).sub(focus).setY(0);
    // Landing on a platform or court there (keepToGround would lift it after the flight).
    center.y = Math.max(center.y, standXZ(center.x, center.z));
    fly(center.clone().add(direction.multiplyScalar(distance)), center);
  };

  let followedAt = 0;
  const follow = (to: THREE.Vector3) => {
    // By the time gone, not by the frame: at a few frames a second the camera
    // fell behind the travellers and the step ended with them under the card.
    const now = performance.now();
    const frames = Math.min(500, now - followedAt) / (1000 / 60);
    followedAt = now;
    if (userMoved || flight) return;
    const delta = to.clone().add(aside).sub(controls.target).multiplyScalar(1 - (1 - 0.035) ** frames);
    delta.y = 0;
    controls.target.add(delta);
    camera.position.add(delta);
  };
  // A slow opening can freeze through the whole way (shaders compiling), with
  // no frame to follow in. A view that kept up is left as it is.
  const arrived = (to: THREE.Vector3) => {
    if (userMoved || taken()) return;
    const aim = (flight?.toTarget ?? controls.target).clone();
    const eye = (flight?.to ?? camera.position).clone();
    const by = to.clone().add(aside).sub(aim).setY(0);
    if (by.length() > aim.distanceTo(eye) * 0.2) fly(eye.add(by), aim.add(by));
  };

  return {
    advance, raiseFlight, glide, keepToGround, frameView, follow, arrived, fly,
    get flying() { return flight !== null; },
    get userMoved() { return userMoved; },
    beginStory() { userMoved = false; },
    cancelFlight() { flight = null; },
    dispose() { controls.removeEventListener("start", takeCamera); },
    keepClear(point: THREE.Vector3, card: Card) {
      if (taken()) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      const eye = (flight?.to ?? camera.position).clone();
      const aim = (flight?.toTarget ?? controls.target).clone();
      const view = camera.clone();
      view.position.copy(eye);
      view.lookAt(aim);
      view.updateMatrixWorld();
      const at = point.clone().project(view);
      if (at.z > 1) return;
      const x = ((at.x + 1) / 2) * w;
      const y = ((1 - at.y) / 2) * h;
      // Room for its name over it, and for what stands round it.
      const room = 40;
      if (x < card.left - room || x > card.right + room || y < card.top - room || y > card.bottom + room) return;
      // To the middle of the widest strip the card leaves free: beside it, or over it on a phone.
      const [left, right] = [card.left, w - card.right];
      const beside = Math.max(left, right) >= w * 0.4;
      const toX = beside ? (left >= right ? left / 2 : card.right + right / 2) : x;
      const toY = beside ? y : Math.max(90, card.top * 0.6);
      const hit = new THREE.Vector3((toX / w) * 2 - 1, 1 - (toY / h) * 2, 0.5).unproject(view).sub(eye);
      if (hit.y > -1e-5) return;
      hit.multiplyScalar((point.y - eye.y) / hit.y).add(eye);
      const by = point.clone().sub(hit).setY(0);
      fly(eye.add(by), aim.add(by));
    },
    zoomBy(factor: number) {
      const offset = camera.position.clone().sub(controls.target);
      const distance = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length() * factor));
      // Toward what was framed, so a place being shown stays on screen.
      const target = focus ? focus.clone().add(controls.target.clone().sub(focus).multiplyScalar(distance / offset.length())) : controls.target.clone();
      fly(target.clone().add(offset.setLength(distance)), target);
    },
  };
}

// A nearby search moves in without losing the valley. Leave enough
// surrounding land to recognize a distant destination.
export function searchDistance(current: number, gap: number) {
  return Math.min(45, Math.max(Math.min(current, 0.2), current * 0.65, gap * 0.35));
}

/** The context menu needs a point on the height field, even on a hillside. */
export function pointOnGround(camera: THREE.PerspectiveCamera, target: THREE.Vector3, ndc: THREE.Vector2, groundXZ: Height) {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const { origin, direction } = ray.ray;
  const far = camera.position.distanceTo(target) * 6 + 1;
  const step = far / 400;
  const at = new THREE.Vector3();
  const under = (t: number) => {
    at.copy(origin).addScaledVector(direction, t);
    return at.y <= groundXZ(at.x, at.z);
  };
  let t = 0;
  while (t < far && !under(t + step)) t += step;
  if (t >= far) return null;
  let lo = t;
  let hi = t + step;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (under(mid)) hi = mid;
    else lo = mid;
  }
  return at.copy(origin).addScaledVector(direction, hi);
}
