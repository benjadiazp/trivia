// The clips played on the model workbench's people (viewer.ts,
// /estudio/mapa/modelos): the same bone texture as the map
// (animation.ts, webgpu/models.ts), read for one copy whose frame the
// workbench works out itself, so any clip can be played, stopped and sought.
import * as THREE from "three/webgpu";
import { Fn, If, attribute, int, ivec2, mat3, mat4, normalLocal, positionLocal, tangentLocal, textureLoad, uniform } from "three/tsl";
import type { AnimData } from "./animation";

// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;

/** The two rows of the bone texture a pose is between, and how far (0-1); `on` 0: at rest. */
export type Pose = { rows: { value: THREE.Vector3 }; on: { value: number } };

/**
 * Makes a part's material pose it from the bone texture. `local` is the
 * part's own transform in the file (its quantization): the bone matrices
 * work in the model's metres.
 */
export function animateMaterial(material: THREE.NodeMaterial, bones: THREE.DataTexture, local: THREE.Matrix4): Pose {
  const rows: N = uniform(new THREE.Vector3());
  const on: N = uniform(0);
  const own: N = uniform(local.clone());
  const back: N = uniform(local.clone().invert());
  material.positionNode = Fn((builder: N) => {
    const skinIndex: N = attribute("skinIndex", "uvec4");
    const skinWeight: N = attribute("skinWeight", "vec4");
    const bone = (b: N, row: N) => {
      const x = int(b).mul(3);
      const [a, bb, c] = [0, 1, 2].map((k) => textureLoad(bones, ivec2(x.add(k), row)) as N);
      return mat4(a.x, bb.x, c.x, 0, a.y, bb.y, c.y, 0, a.z, bb.z, c.z, 0, a.w, bb.w, c.w, 1) as N;
    };
    const pose = (row: N): N =>
      bone(skinIndex.x, row)
        .mul(skinWeight.x)
        .add(bone(skinIndex.y, row).mul(skinWeight.y))
        .add(bone(skinIndex.z, row).mul(skinWeight.z))
        .add(bone(skinIndex.w, row).mul(skinWeight.w));
    const p: N = positionLocal.toVar();
    If(on.greaterThan(0.5), () => {
      const m: N = back.mul(pose(int(rows.x)).mul(rows.z.oneMinus()).add(pose(int(rows.y)).mul(rows.z))).mul(own).toVar();
      p.assign(m.mul(p).xyz);
      normalLocal.assign((mat3(m) as N).mul(normalLocal).normalize());
      if (builder.hasGeometryAttribute("tangent")) (tangentLocal as N).assign((mat3(m) as N).mul(tangentLocal).normalize());
    });
    return p;
  })();
  return { rows, on };
}

/** Where a clip is `t` seconds after it began: a loop goes round, a clip played once (a fall) holds its last frame. */
export function poseAt(pose: Pose, clip: AnimData["clips"][string] | undefined, t: number) {
  pose.on.value = clip ? 1 : 0;
  if (!clip) return;
  const last = clip.frames - 1;
  const f = clip.once ? Math.min(1, t / clip.seconds) * last : (((t / clip.seconds) % 1) + 1) % 1 * clip.frames;
  const f0 = Math.min(last, Math.floor(f));
  const f1 = clip.once ? Math.min(last, f0 + 1) : (f0 + 1) % clip.frames;
  pose.rows.value.set(clip.start + f0, clip.start + f1, f - f0);
}
