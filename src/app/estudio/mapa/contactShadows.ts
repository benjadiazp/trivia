// Contact shadows on the WebGL path (the default): a soft dark patch on the
// ground under each person, animal and small thing near the camera, so they
// stand on the ground instead of floating over it. WebGL draws no shadow
// maps (cascaded shadows are a WebGPU matter, webgpu/shadows.ts); the
// buildings carry their contact with the ground in their bake
// (scripts/models/blender-pbr.py) and in the masonry's grime.
//
// One instanced mesh of flat cards with a radial falloff drawn in code, stock
// material only (no shader patch). The cards follow the copies that move.
import * as THREE from "three";
import { MODELS, type ModelInstance } from "./models";
import { METER } from "./units";

// Out to this distance from the camera (world units: 250 m), at most this many.
const RANGE = 250 * METER;
const CAP = 4000;

function falloff() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  // Dark under the feet, fading out to the edge (alphaMap reads green).
  grad.addColorStop(0, "rgb(255,255,255)");
  grad.addColorStop(0.35, "rgb(170,170,170)");
  grad.addColorStop(0.7, "rgb(50,50,50)");
  grad.addColorStop(1, "rgb(0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** People, animals and things smaller than a house; not houses, not the great buildings. */
const casts = (model: string) => {
  const m = MODELS[model];
  return !!m && !model.startsWith("house-") && m.kind !== "hero" && Math.max(m.meters[0], m.meters[2]) <= 8 && m.meters[1] <= 12;
};

export function createContactShadows(scene: THREE.Scene) {
  const texture = falloff();
  const material = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: texture, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geometry, material, CAP);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.renderOrder = 1;
  scene.add(mesh);
  let list: ModelInstance[] = [];
  const dummy = new THREE.Object3D();
  return {
    mesh,
    /** The copies on the map (those that cast are kept). */
    set(all: ModelInstance[]) {
      list = all.filter((i) => casts(i.model));
    },
    /** Each frame: the cards near `eye`, under the copies where they are now. */
    update(eye: THREE.Vector3) {
      let n = 0;
      for (const inst of list) {
        if (n >= CAP) break;
        if (inst.visible === false) continue;
        const p = inst.position;
        const dx = p.x - eye.x;
        const dz = p.z - eye.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > RANGE * RANGE) continue;
        const m = MODELS[inst.model].meters;
        const s = inst.scale * METER * (inst.stretch ? Math.max(inst.stretch[0], inst.stretch[2]) : 1);
        // A little wider than the footprint; shrinking away at the edge of the range.
        const fade = 1 - Math.max(0, Math.sqrt(d2) / RANGE - 0.8) / 0.2;
        dummy.position.set(p.x, p.y + 0.02 * METER, p.z);
        dummy.rotation.set(0, inst.yaw, 0);
        dummy.scale.set(Math.max(m[0] * 1.7, 0.9) * s * fade, 1, Math.max(m[2] * 1.7, 0.9) * s * fade);
        dummy.updateMatrix();
        mesh.setMatrixAt(n++, dummy.matrix);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
