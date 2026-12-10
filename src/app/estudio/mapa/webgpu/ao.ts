// Screen-space ambient occlusion on the WebGPU path (?webgpu), with the
// shadows' quality switch (?sombras=1|2): three's GTAO over the scene's own
// depth, its normals rebuilt from the depth (the ground has none), at half
// resolution. It darkens where walls meet the ground, doorways, the gaps
// between houses and the people's feet: what the bakes (models) and the
// vertex AO (buildings built in code) can't see, because it lies between
// two things.
//
// Only near the ground: fully within 150 m of what the camera looks at,
// gone by 500 m, where it would only grey the view and cost about 2 ms (at
// 1 km, M-series, 1470×745). Its reach follows the distance (2.5 m at a
// street, up to 12 m), in the map's units (1 = 10 km). When it is off, the
// frame is drawn as before, straight to the screen (scene.ts), and none of
// this costs anything.
import * as THREE from "three/webgpu";
import { mix, pass, screenUV, uniform, vec2, vec4 } from "three/tsl";
import { ao as gtao } from "three/examples/jsm/tsl/display/GTAONode.js";
import { METER } from "../units";
import type { N } from "./common";

const FULL_BELOW = 0.015;
const OFF_ABOVE = 0.05;

export function createAO(o: { renderer: THREE.WebGPURenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; quality: number }) {
  const { renderer, scene, camera, quality } = o;
  if (quality === 0) return null;
  const scenePass: N = pass(scene, camera);
  const color: N = scenePass.getTextureNode("output");
  const depth: N = scenePass.getTextureNode("depth");
  const node: N = gtao(depth, null as N, camera);
  node.resolutionScale = quality === 2 ? 0.75 : 0.5;
  node.samples.value = quality === 2 ? 12 : 8;
  node.distanceExponent.value = 1;
  node.scale.value = 1.6;
  const strength: N = uniform(0);
  // A small blur over the AO's own noise: four bilinear taps a texel and a
  // half of the AO map apart (some 4×4 of its texels, at the cost of four).
  const aoMap: N = node.getTextureNode();
  const texel: N = vec2(1.5).div(node._resolution);
  const occlusion: N = aoMap
    .sample(screenUV.add(texel.mul(vec2(-1, -1))))
    .r.add(aoMap.sample(screenUV.add(texel.mul(vec2(1, -1)))).r)
    .add(aoMap.sample(screenUV.add(texel.mul(vec2(-1, 1)))).r)
    .add(aoMap.sample(screenUV.add(texel.mul(vec2(1, 1)))).r)
    .mul(0.25);
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = vec4(color.rgb.mul(mix(1, occlusion, strength)), color.a);

  let on = false;
  return {
    /** For ?depurar: off without a reload. */
    enabled: true,
    /** Before each frame: `distance` from the camera to the ground it looks at. Whether AO draws this frame. */
    update(distance: number) {
      const k = 1 - THREE.MathUtils.smoothstep(distance, FULL_BELOW, OFF_ABOVE);
      on = this.enabled && k > 0.01;
      strength.value = k;
      const reach = THREE.MathUtils.clamp(distance * 0.02, 2.5 * METER, 12 * METER);
      node.radius.value = reach;
      node.thickness.value = reach;
      return on;
    },
    get active() {
      return on;
    },
    /** Draws the frame through the AO (instead of renderer.render). */
    render() {
      pipeline.render();
    },
    dispose() {
      pipeline.dispose();
      node.dispose();
      scenePass.dispose();
    },
  };
}

export type AO = NonNullable<ReturnType<typeof createAO>>;
