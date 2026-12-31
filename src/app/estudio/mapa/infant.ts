// A baby wrapped in strips of cloth (Lucas 2:7), for the birth in Belén
// (birth.ts) and the flight to Egipto (flight.ts): half a metre long, along
// z with his head toward +z and his face up. Built in code: the map's models
// have no one so small.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const paint = (g: THREE.BufferGeometry, colour: (x: number, y: number, z: number) => THREE.Color) => {
  g.deleteAttribute("uv");
  const p = g.getAttribute("position");
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) colour(p.getX(i), p.getY(i), p.getZ(i)).toArray(out, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return g;
};

export function infant() {
  const [linen, fold, skin, warm, hair, dark] = ["#e4d8bf", "#b7a583", "#b98362", "#c98a6c", "#3a2618", "#5a3526"].map((h) => new THREE.Color(h));
  const c = new THREE.Color();
  // The strips go round and round: a soft step at the edge of each turn.
  const body = new THREE.SphereGeometry(1, 28, 34).rotateX(Math.PI / 2);
  const p = body.getAttribute("position");
  const turnOf = (x: number, y: number, z: number) => (((z * 9 + Math.atan2(y, x) / (Math.PI * 2)) % 1) + 1) % 1;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const wide = 0.082 + 0.026 * THREE.MathUtils.smoothstep(z, -0.9, 0.5);
    const lift = 1 + 0.06 * turnOf(x, y, z);
    p.setXYZ(i, x * wide * lift, y * wide * 0.86 * lift, z * 0.2 - 0.05);
  }
  body.computeVertexNormals();
  paint(body, (x, y, z) => c.copy(linen).lerp(fold, 0.75 * (1 - THREE.MathUtils.smoothstep(turnOf(x, y, (z + 0.05) / 0.2), 0, 0.22))));
  const head = paint(new THREE.SphereGeometry(1, 20, 16).scale(0.057, 0.06, 0.062).translate(0, 0.012, 0.185), (x, y, z) => {
    const cheek = Math.exp(-(((Math.abs(x) - 0.026) / 0.014) ** 2) - ((z - 0.175) / 0.016) ** 2) * (y > 0.04 ? 1 : 0);
    return c.copy(skin).lerp(warm, cheek);
  });
  // A cloth round his head, open at the face; a lock of hair under it.
  const hood = paint(new THREE.SphereGeometry(1, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62).rotateX(Math.PI * 0.78).scale(0.066, 0.068, 0.07).translate(0, 0.008, 0.19), (x, y) => c.copy(linen).lerp(fold, 0.4 + 0.4 * Math.sin(x * 90 + y * 60)));
  const lock = paint(new THREE.SphereGeometry(1, 10, 6).scale(0.03, 0.014, 0.016).translate(0, 0.052, 0.226), () => hair);
  const bit = (w: number, h: number, l: number, x: number, y: number, z: number, colour: THREE.Color, turn = 0) => paint(new THREE.SphereGeometry(1, 8, 6).scale(w, h, l).rotateY(turn).translate(x, y, z), () => colour);
  return mergeGeometries([
    body, head, hood, lock,
    bit(0.008, 0.009, 0.009, 0, 0.073, 0.178, warm), // nose
    ...[-1, 1].map((s) => bit(0.0105, 0.004, 0.0025, s * 0.021, 0.064, 0.191, dark, s * 0.16)), // his eyes shut
    bit(0.011, 0.003, 0.0032, 0, 0.0655, 0.16, new THREE.Color("#a35c4c")), // mouth
  ].map((g) => (g.index ? g.toNonIndexed() : g)));
}
