// A brook a few metres long in a story's scene (tableau.ts "+brook"): the
// water, shallow over its stones, running along the strip it is given
// (`uv`: −1 to 1 across it, metres along it), and the wet gravel it runs on.
import * as THREE from "three/webgpu";
import { abs, cameraPosition, float, max, mix, normalize, positionWorld, pow, reflect, smoothstep, uv, vec2, vec3 } from "three/tsl";
import { noise, skyAt, u, type N } from "./common";

export function brookMaterials() {
  const across: N = uv().x;
  const along: N = uv().y;
  const t: N = u.time;
  // Quick in the middle, dragging at the edges.
  const water = new THREE.MeshLambertNodeMaterial({ transparent: true, depthWrite: false });
  const q: N = vec2(across.mul(1.1), along);
  const lift = (p: N): N => noise(vec2(p.x.mul(3.2), p.y.mul(1.6).sub(t.mul(1.5)))).mul(0.6).add(noise(vec2(p.x.mul(7).add(9), p.y.mul(4.2).sub(t.mul(2.6)))).mul(0.3));
  const h: N = lift(q);
  const e = 0.06;
  const slope: N = vec2(lift(q.add(vec2(e, 0))).sub(h), lift(q.add(vec2(0, e))).sub(h)).div(e).mul(0.1);
  const n: N = normalize((vec3 as N)(slope.x.negate(), 1, slope.y.negate()));
  const view: N = normalize(cameraPosition.sub(positionWorld));
  const fresnel: N = float(0.02).add(pow(float(1).sub(max(view.dot(n), 0)), 5).mul(0.98));
  const r: N = reflect(view.negate(), n);
  const sky: N = skyAt((vec3 as N)(r.x, abs(r.y), r.z), float(1));
  const glint: N = pow(max(r.dot(u.sunDirection), 0), 220).mul(2.2);
  // Its edge wanders a little; deeper in the middle.
  const edge: N = noise(vec2(along.mul(1.3), across.sign().mul(5))).mul(0.3);
  const deep: N = smoothstep(float(1).sub(edge), 0.25, abs(across));
  // White where it breaks over the stones: streaks along the current that stand where they are.
  const breaks: N = smoothstep(0.62, 0.85, noise(vec2(across.mul(3), along.mul(0.8)))).mul(smoothstep(0.5, 0.8, noise(vec2(across.mul(9), along.mul(2.4).sub(t.mul(3))))));
  const foam: N = breaks.mul(deep).mul(0.75);
  water.colorNode = mix(mix(vec3(0.16, 0.15, 0.09), vec3(0.05, 0.1, 0.09), deep), vec3(0.85, 0.88, 0.88), foam);
  water.emissiveNode = sky.mul(fresnel).add((u.sunColor as N).mul(glint));
  water.opacityNode = max(deep.mul(0.72), foam).add(fresnel.mul(deep.min(0.3)).mul(2)).clamp(0, 0.95);

  // Gravel and silt, dark where it is wet, fading into the ground around.
  const bed = new THREE.MeshLambertNodeMaterial({ transparent: true, depthWrite: false });
  const g: N = vec2(across.mul(2.2), along);
  const pebbles: N = noise(g.mul(9)).mul(0.5).add(noise(g.mul(21).add(4)).mul(0.5));
  const wet: N = smoothstep(0.85, 0.5, abs(across).add(noise(g.mul(1.7)).mul(0.2)).sub(0.1));
  bed.colorNode = mix(vec3(0.3, 0.23, 0.15), vec3(0.11, 0.09, 0.06), wet).mul(pebbles.mul(1.1).add(0.45));
  bed.opacityNode = smoothstep(1, 0.6, abs(across).add(noise(g.mul(2.3).add(7)).mul(0.3)).sub(0.1)).mul(0.95);
  return { water, bed };
}
