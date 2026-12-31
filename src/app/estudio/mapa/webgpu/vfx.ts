// vfx.ts's particles, in TSL: cards facing the camera, spun and sized per
// particle, a picture of the atlas each. The CPU moves them; a compute pass
// for them is for later.
import * as THREE from "three/webgpu";
import { attribute, cameraWorldMatrix, cos, float, mix, positionGeometry, sin, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { u, type N } from "./common";

/** The pictures in the atlas, side by side (vfx.ts atlas). */
const FRAMES = 5;

/**
 * How much of what is behind it a flame covers, against its own light. Only
 * added (0), as it once was, a flame against a bright sky was a white patch:
 * the sky's blue and its own orange sum to white.
 */
const COVERS = 0.85;

/** One pool of particles (`glow`: its own light, not tinted by the hour). */
export function vfxNodeMaterial(map: THREE.Texture, glow: boolean) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true });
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
  if (!glow) {
    // Smoke and dust: the puff turns slowly as it rises, so no two look alike.
    const st: N = uv().sub(0.5);
    const turn: N = u.time.mul(0.15).add(look.w);
    const rot: N = vec2(st.x.mul(cos(turn)).sub(st.y.mul(sin(turn))), st.x.mul(sin(turn)).add(st.y.mul(cos(turn)))).add(0.5);
    const picture: N = texture(map, vec2(rot.x.clamp(0.01, 0.99).add(frame).div(FRAMES), rot.y.clamp(0.01, 0.99)));
    m.colorNode = vec4(picture.rgb.mul(tint).mul(u.tint), picture.a.mul(alpha));
    return m;
  }
  // Fire (row 46): the tongue licks and flickers, each in its own time (its
  // spin is its seed), more at the tip than at the root; white-hot at the
  // root, redder at the tip; and brighter than white, so the post-processing's
  // glow takes it (webgpu/post.ts; the canvas clamps it to white without).
  const fv: N = uv();
  const seed: N = look.w.mul(7.3);
  const lick: N = sin(fv.y.mul(9).add(u.time.mul(13)).add(seed)).mul(0.06).add(sin(fv.y.mul(17).sub(u.time.mul(21)).add(seed.mul(1.7))).mul(0.025)).mul(fv.y);
  const picture: N = texture(map, vec2(fv.x.add(lick).clamp(0.01, 0.99).add(frame).div(FRAMES), fv.y));
  const flicker: N = sin(u.time.mul(23).add(seed)).mul(0.08).add(sin(u.time.mul(37).add(seed.mul(2.3))).mul(0.06)).add(1);
  // (Yellower in its heart: flames over one another no longer add up to it.)
  const heart: N = smoothstep(0.45, 0.95, picture.a).mul(smoothstep(0.75, 0.3, fv.y));
  const heat: N = mix(mix(vec3(1.25, 1.1, 0.9), vec3(1, 0.75, 0.55), smoothstep(0.2, 0.9, fv.y)), vec3(1.6, 2, 2.6), heart);
  const seen: N = picture.a.mul(alpha);
  m.colorNode = vec4(picture.rgb.mul(tint).mul(heat).mul(flicker).mul(float(1.3 / COVERS)), seen.mul(COVERS));
  // The flame glows, not its card's empty corners. They are not drawn at all:
  // the glow's mask (webgpu/post.ts) has no blending, so whatever a card
  // writes there replaces what the flames behind it wrote. And no more than
  // the flame is seen: the mask lights whatever is in the picture there, and
  // at a flame's thin edge that is the sky.
  m.alphaTest = 0.02;
  m.userData.glowNode = smoothstep(0.05, 0.6, seen);
  return m;
}
