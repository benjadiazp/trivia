// The broad leaves of Jonás's plant (jonahPlant.ts), seen from a metre away:
// the veins, the quilting between them and the light that comes through the
// blade are drawn here, so a leaf needs few triangles. `uv` is where on the
// leaf a point is, its stalk at (0, 0) and its tip at (0, 1); a stem, a
// gourd, the shelter and the worm say so with a `uv` far off (over 2) and keep
// their plain colour.
import * as THREE from "three/webgpu";
import { abs, atan, context, cos, float, fract, highpModelNormalViewMatrix, highpModelViewMatrix, length, max, mix, mx_noise_float, normalWorld, positionLocal, sin, smoothstep, uv, vec3, vertexColor } from "three/tsl";
import { u, type N } from "./common";

/** Where the main veins run, in radians from the middle one (jonahPlant.ts lays the blade's folds on the same ones). */
export const VEINS = [0, 0.72, 1.45, 2.25];

export function leafMaterial() {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  // Nínive is some 750 km from the map's middle, where the graphics card's
  // numbers go in steps of 8 cm: the worm, the stem and the post each slid that
  // far as the camera moved. Placed from the camera on the CPU, they hold still.
  m.contextNode = context({ modelViewMatrix: highpModelViewMatrix, modelNormalViewMatrix: highpModelNormalViewMatrix });
  const p: N = uv();
  const r: N = length(p);
  const blade: N = float(1).sub(smoothstep(1.9, 2, r));
  const turn: N = abs(atan(p.x, p.y.add(1e-5)));
  // The nearest main vein: how far off it a point lies and how far along it.
  let off: N = float(9);
  let along: N = float(0);
  for (const a of VEINS) {
    const d: N = abs(turn.sub(a));
    const near: N = sin(d.min(1.5)).mul(r);
    along = mix(along, cos(d).mul(r), near.lessThan(off).select(1, 0));
    off = off.min(near);
  }
  const wide: N = mix(0.02, 0.006, r.min(1));
  const main: N = float(1).sub(smoothstep(wide, wide.mul(2.2), off));
  // Side veins leave it slanting toward the tip, a little unevenly.
  const wander: N = mx_noise_float(vec3(p.mul(5), 1)).mul(0.05);
  const rib: N = abs(fract(along.sub(off.mul(0.75)).add(wander).mul(6.5)).sub(0.5)).mul(2);
  const side: N = smoothstep(0.86, 0.97, rib).mul(smoothstep(0.02, 0.06, off)).mul(0.55);
  // The finest ones only as a grain, and the blade swells a little between the ribs.
  const grain: N = mx_noise_float(vec3(p.mul(34), 3));
  const swell: N = rib.oneMinus().mul(smoothstep(0, 0.12, off));
  const blotch: N = mx_noise_float(positionLocal.mul(9));
  const tone: N = float(0.86).add(swell.mul(0.2)).add(blotch.mul(0.16)).add(grain.mul(0.09)).sub(smoothstep(0.75, 1.1, r).mul(0.08));
  const base: N = vertexColor().rgb;
  const vein: N = mix(base.mul(1.7), vec3(0.42, 0.42, 0.2), 0.35);
  const lit: N = mix(base.mul(tone), vein, max(main.mul(0.85), side));
  m.colorNode = mix(base, lit, blade);
  // The sun behind a leaf shows through it, yellower, the veins dark in it.
  const behind: N = max(normalWorld.dot(u.sunDirection).negate(), 0);
  m.emissiveNode = base.mul(vec3(1.25, 1.1, 0.45)).mul(u.sunColor as N).mul(behind).mul(blade).mul(float(0.16).sub(max(main, side).mul(0.09)));
  return m;
}
