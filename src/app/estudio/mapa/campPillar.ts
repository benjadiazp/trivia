// The pillar of cloud by day and of fire by night over the tabernacle
// (Éxodo 13:21-22; 40:38), for Israel's camp (camp.ts).
import * as THREE from "three";
import { METER } from "./units";
import { rng } from "./campLayout";
import { puffTexture } from "./campShapes";

export function createPillar(group: THREE.Group, camera: THREE.Camera) {
  // The pillar: camera-facing puffs written each frame, cloud by day, fire by night.
  const PUFFS = 56;
  const pillarGeometry = new THREE.BufferGeometry();
  pillarGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PUFFS * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
  pillarGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(Array.from({ length: PUFFS }, () => [0, 0, 1, 0, 1, 1, 0, 1]).flat(), 2));
  pillarGeometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(PUFFS * 4 * 3), 3));
  pillarGeometry.setIndex(Array.from({ length: PUFFS }, (_, k) => [0, 1, 2, 0, 2, 3].map((v) => v + k * 4)).flat());
  const puff = puffTexture();
  const cloudMaterial = new THREE.MeshBasicMaterial({ map: puff, vertexColors: true, transparent: true, depthWrite: false, fog: true });
  const fireMaterial = new THREE.MeshBasicMaterial({ map: puff, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const cloudMesh = new THREE.Mesh(pillarGeometry, cloudMaterial);
  const fireMesh = new THREE.Mesh(pillarGeometry, fireMaterial);
  for (const m of [cloudMesh, fireMesh]) {
    m.frustumCulled = false;
    m.renderOrder = 3;
    group.add(m);
  }
  const random = rng(97);
  const puffs = Array.from({ length: PUFFS }, (_, k) => ({ h: k / PUFFS, a: random() * 6.28, r: random(), size: 0.7 + random() * 0.6, spin: (random() - 0.5) * 0.3, rise: 0.004 + random() * 0.004 }));

  let lastPillar = performance.now() / 1000;
  const cloudTint = new THREE.Color();
  /** Writes the puffs for this frame, standing on the ground at (px, pz) of height `base`. */
  const write = (now: number, night: number, px: number, pz: number, base: number) => {
    const dt = Math.min(0.1, now - lastPillar);
    lastPillar = now;
    const H = 240 * METER;
    const R = 16 * METER;
    const cam = camera as THREE.PerspectiveCamera;
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const pos = pillarGeometry.getAttribute("position") as THREE.BufferAttribute;
    const col = pillarGeometry.getAttribute("color") as THREE.BufferAttribute;
    puffs.forEach((p, k) => {
      p.h = (p.h + p.rise * dt) % 1;
      p.a += p.spin * dt;
      const y = base + p.h * H;
      // A column, a little wider at the top where it spreads over the tent.
      const spread = R * (0.7 + p.h * 0.8) * p.r;
      const cx = px + Math.cos(p.a) * spread;
      const cz = pz + Math.sin(p.a) * spread;
      const size = (32 + p.h * 26) * p.size * METER;
      const fade = Math.min(1, p.h * 12) * Math.min(1, (1 - p.h) * 5);
      for (let v = 0; v < 4; v++) {
        const sx = (v === 1 || v === 2 ? 0.5 : -0.5) * size;
        const sy = (v >= 2 ? 0.5 : -0.5) * size;
        pos.setXYZ(k * 4 + v, cx + right.x * sx + up.x * sy, y + right.y * sx + up.y * sy, cz + right.z * sx + up.z * sy);
        // Light grey below, white above by day; a core of fire by night.
        if (night > 0.5) cloudTint.setRGB(1, 0.55 + 0.25 * (1 - p.r), 0.18 + 0.15 * (1 - p.r)).multiplyScalar(fade * (0.75 + 0.25 * Math.sin(now * 6 + k)));
        else cloudTint.setRGB(0.86 + p.h * 0.14, 0.86 + p.h * 0.14, 0.88 + p.h * 0.12).multiplyScalar(0.4 + 0.6 * fade);
        col.setXYZ(k * 4 + v, cloudTint.r, cloudTint.g, cloudTint.b);
      }
    });
    pos.needsUpdate = true;
    col.needsUpdate = true;
    cloudMaterial.opacity = 1 - night;
    fireMaterial.opacity = night;
    cloudMesh.visible = night < 0.98;
    fireMesh.visible = night > 0.02;
  };
  const hide = () => {
    cloudMesh.visible = fireMesh.visible = false;
  };
  return { write, hide, geometry: pillarGeometry, puff, cloudMaterial, fireMaterial };
}
