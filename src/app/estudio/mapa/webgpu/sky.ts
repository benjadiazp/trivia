// sky.ts's dome on the WebGPU path (?webgpu), in TSL.
import * as THREE from "three/webgpu";
import { Fn, If, clamp, dot, floor, fract, max, mix, normalize, positionLocal, pow, smoothstep, step, varying, vec3, vec4 } from "three/tsl";
import type { SkyDomeUniforms } from "../sky";
import { shared, type N } from "./common";

const hash3 = (p0: N): N => {
  const p: N = fract(p0.mul(0.3183099).add(0.1)).mul(17);
  return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
};

/** The dome: haze at the horizon, deeper overhead, the sun and its glow; stars and the moon at night. */
export function skyDomeMaterial(u: SkyDomeUniforms) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false });
  const zenith = shared(u.zenith, new THREE.Color());
  const horizon = shared(u.horizon, new THREE.Color());
  const sunDir = shared(u.sunDir, new THREE.Vector3());
  const moonDir = shared(u.moonDir, new THREE.Vector3());
  const sunTint = shared(u.sunTint, new THREE.Color());
  const night = shared(u.night, 0);
  const dir: N = varying(normalize(positionLocal));
  m.colorNode = Fn(() => {
    const d = normalize(dir);
    const up = clamp(d.y, -0.2, 1);
    const col: N = mix(horizon, zenith, pow(smoothstep(-0.02, 0.9, up), 0.6)).toVar();
    const s = max(dot(d, sunDir), 0);
    col.addAssign(sunTint.mul(pow(s, 12).mul(0.35).add(pow(s, 900).mul(6))).mul(night.oneMinus()));
    If(night.greaterThan(0.01), () => {
      const cell = floor(d.mul(420));
      const star = step(0.9975, hash3(cell)).mul(hash3(cell.add(7)));
      col.addAssign(vec3(0.85, 0.9, 1).mul(star.mul(night).mul(smoothstep(0.02, 0.25, d.y)).mul(1.4)));
      const mo = max(dot(d, moonDir), 0);
      col.addAssign(vec3(0.85, 0.88, 0.95).mul(smoothstep(0.9996, 0.99975, mo).mul(1.2).add(pow(mo, 40).mul(0.06))).mul(night));
    });
    return vec4(col, 1);
  })();
  return m;
}
