// The WebGPU path's materials (?webgpu): TSL node materials standing for the
// GLSL that the WebGL path patches in with onBeforeCompile, which WebGPU
// doesn't run. Each says which GLSL it follows; what it leaves out is listed
// with it.
import * as THREE from "three/webgpu";
import { Fn, abs, instanceColor, dFdx, dFdy, dot, float, fract, max, min, mix, normalGeometry, normalize, positionGeometry, select, smoothstep, texture, varying, vec2, vec3, vec4, vertexColor } from "three/tsl";
import { atlasTexture } from "../masonry";
import type { N } from "./common";

/** A glTF model's material as a node material (same look, no onBeforeCompile). */
export function standardNodeMaterial(src: THREE.MeshStandardMaterial) {
  const m = new THREE.MeshStandardNodeMaterial();
  const keys = [
    "color", "map", "roughness", "metalness", "roughnessMap", "metalnessMap", "normalMap", "normalScale", "emissive", "emissiveMap",
    "emissiveIntensity", "aoMap", "aoMapIntensity", "alphaMap", "vertexColors", "side", "transparent", "opacity", "alphaTest",
    "envMapIntensity", "flatShading", "depthWrite",
  ] as const;
  const values: Record<string, unknown> = {};
  for (const k of keys) if (k in src) values[k] = (src as unknown as Record<string, unknown>)[k];
  m.setValues(values as THREE.MeshStandardNodeMaterialParameters);
  return m;
}

/**
 * masonry.ts in TSL: stone, plaster, brick and earth laid on each face by
 * position. `instanced`: copies with their own colour (InstancedMesh.setColorAt), read with the vertex colour to tell stone from plaster.
 */
export function masonryNodeMaterial(unitsPerMeter: number, opts: { instanced?: boolean } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true, envMapIntensity: 0.45 });
  const atlas = atlasTexture();
  m.colorNode = Fn(() => {
    const base: N = opts.instanced ? vertexColor().rgb.mul(instanceColor) : vertexColor().rgb;
    const lum = dot(base, vec3(0.299, 0.587, 0.114));
    const hi = max(base.r, max(base.g, base.b));
    const sat = hi.sub(min(base.r, min(base.g, base.b))).div(max(1e-3, hi));
    const opening = float(1).sub(smoothstep(0.035, 0.05, lum));
    const n = normalize(normalGeometry);
    const top = smoothstep(0.6, 0.9, n.y);
    const wood = smoothstep(0.3, 0.4, sat).mul(float(1).sub(smoothstep(0.1, 0.14, lum)));
    const wPlaster0 = max(smoothstep(0.62, 0.72, lum), wood);
    const wBrick0 = wPlaster0.oneMinus().mul(smoothstep(0.28, 0.4, sat));
    const wStone0 = wPlaster0.oneMinus().mul(wBrick0.oneMinus());
    const wEarth = top.mul(float(1).sub(wPlaster0.mul(0.6)));
    const wPlaster = wPlaster0.mul(wEarth.oneMinus());
    const wBrick = wBrick0.mul(wEarth.oneMinus());
    const wStone = wStone0.mul(wEarth.oneMinus());
    const P: N = varying(positionGeometry.div(unitsPerMeter));
    const p = P.mul(0.5);
    const an = abs(n);
    const uvF = select(an.x.greaterThan(an.z), select(an.y.greaterThan(an.x), p.xz, p.zy), select(an.y.greaterThan(an.z), p.xz, p.xy));
    const f = fract(uvF).mul(0.49).add(0.005);
    const gx = dFdx(uvF).mul(0.49);
    const gy = dFdy(uvF).mul(0.49);
    const t = (o: N) => (texture(atlas, f.add(o)) as N).grad(gx, gy).r;
    const detail = t(vec2(0, 0)).mul(wStone).add(t(vec2(0.5, 0)).mul(wPlaster)).add(t(vec2(0, 0.5)).mul(wBrick)).add(t(vec2(0.5, 0.5)).mul(wEarth)).mul(2);
    const wide = (texture(atlas, fract(P.xz.mul(0.037)).mul(0.49).add(0.505)) as N).grad(dFdx(P.xz).mul(0.018), dFdy(P.xz).mul(0.018)).r.mul(2);
    const grime = mix(0.72, 1, smoothstep(0, 1.4, P.y));
    const k = mix(detail.mul(mix(1, wide, 0.35)).mul(mix(grime, 1, top)), 1, opening);
    return vec4(vec3(k), 1);
  })();
  return m;
}

