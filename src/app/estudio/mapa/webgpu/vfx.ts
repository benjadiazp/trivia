// vfx.ts's particles on the WebGPU path (?webgpu), in TSL: cards facing the
// camera, spun and sized per particle, a picture of the atlas each. The CPU
// still moves them (as on WebGL); a compute pass for them is for later.
import * as THREE from "three/webgpu";
import { attribute, cameraWorldMatrix, cos, positionGeometry, sin, texture, uv, varying, vec2, vec4 } from "three/tsl";
import { u, type N } from "./common";

/** One pool of particles (`glow`: added light, not tinted by the hour). */
export function vfxNodeMaterial(map: THREE.Texture, glow: boolean) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, fog: true });
  const center: N = attribute("aCenter", "vec3");
  const look: N = attribute("aLook", "vec4"); // size, alpha, picture, spin
  const color: N = attribute("aColor", "vec3");
  const alpha: N = varying(look.y);
  const frame: N = varying(look.z);
  const tint: N = varying(color);
  // Turned to face the camera (along its right and up), spun a little, sized.
  const p: N = positionGeometry;
  const c = cos(look.w);
  const s = sin(look.w);
  const corner = vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c))).mul(look.x);
  const right = (cameraWorldMatrix as N).element(0).xyz;
  const up = (cameraWorldMatrix as N).element(1).xyz;
  m.positionNode = center.add(right.mul(corner.x)).add(up.mul(corner.y));
  // The atlas has three pictures side by side.
  const picture: N = texture(map, vec2(uv().x.add(frame).div(3), uv().y));
  const rgb = glow ? picture.rgb.mul(tint) : picture.rgb.mul(tint).mul(u.tint);
  m.colorNode = vec4(rgb, picture.a.mul(alpha));
  return m;
}

