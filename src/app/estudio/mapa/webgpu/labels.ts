// The place names on WebGPU (labels.ts): the atlas's quads, each placed in
// CSS pixels round the point it names, as the WebGL shader in labels.ts.
import * as THREE from "three/webgpu";
import { Fn, attribute, cameraProjectionMatrix, cameraViewMatrix, mix, positionGeometry, texture, uniform, renderGroup, varying, vec2, vec4 } from "three/tsl";
import type { N } from "./common";

export function labelNodeMaterial(atlas: THREE.Texture, size: { value: THREE.Vector2 }) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  m.fog = false;
  const aPos: N = attribute("aPos", "vec3");
  const aRect: N = attribute("aRect", "vec4");
  const aUV: N = attribute("aUV", "vec4");
  const aAlpha: N = attribute("aAlpha", "float");
  const screen: N = uniform(size.value).setGroup(renderGroup).onRenderUpdate(() => size.value);
  m.vertexNode = Fn(() => {
    const clip: N = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(aPos, 1)).toVar();
    const p: N = positionGeometry;
    // The corner in CSS pixels from the projected point (y down on screen).
    const px: N = vec2(aRect.x.add(p.x.mul(aRect.z)), aRect.y.sub(p.y.mul(aRect.w)));
    clip.xy.addAssign(vec2(px.x, px.y.negate()).mul(2).div(screen).mul(clip.w));
    return clip;
  })();
  const uv: N = varying(mix(aUV.xy, aUV.zw, positionGeometry.xy.add(0.5)));
  const alpha: N = varying(aAlpha);
  const c: N = texture(atlas, uv);
  m.colorNode = vec4(c.rgb, c.a.mul(alpha));
  return m;
}
