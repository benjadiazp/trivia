// The water of the wadis after rain (wadis.ts works out where the beds are):
// brown with the soil it carries, moving down its bed, wider while more
// runs, with damp banks as it goes. The ground's material (ground.ts) lays it on.
import * as THREE from "three/webgpu";
import { If, cameraPosition, clamp, dot, float, fract, log2, max, mix, normalize, pow, reflect, smoothstep, texture, vec2, vec3 } from "three/tsl";
import { type N, noise, shared, skyAt, u } from "./common";
import { wadiUniforms } from "../wadis";
import { LIGHT_BALANCE } from "../sky";
import { METER } from "../units";

const box = shared(wadiUniforms.wadiBox, new THREE.Vector4(0, 0, 1, 0));
// Read until there is a picture. Filtered as the picture is: the shader is
// written for the kind of the first texture it sees, and three reads one
// with no filter texel by texel (the banks came out as steps).
const none = new THREE.DataTexture(new Uint8Array(4), 1, 1);
none.magFilter = THREE.LinearFilter;
none.minFilter = THREE.LinearMipmapLinearFilter;
none.needsUpdate = true;

/**
 * Lays the running water on the ground's colour. `ground`: the point for the
 * noise (near the camera, precise); `world`: its true place; `land`: 1 where
 * a stream may show (not the sea, a river or a town).
 */
export function wadiWater(color: N, ground: N, world: N, nrm: N, px: N, sun: N, land: () => N) {
  // Fair weather, or far off: nothing is read.
  If(box.w.greaterThan(0.01), () => {
    const at: N = world.xz.sub(box.xy).div(box.z);
    const edge = max(at.x.sub(0.5).abs(), at.y.sub(0.5).abs());
    If(edge.lessThan(0.5), () => {
      const m: N = (texture(none, at) as N).level(max(0, log2(px.div(box.z).mul(1024)))).onRenderUpdate(() => wadiUniforms.wadiMap.value ?? none);
      If(m.r.greaterThan(0.02), () => {
        // A small bed runs only while much water comes down, a big one longest.
        const run = clamp(box.w.mul(1.5).sub(float(1).sub(m.a).mul(0.45)), 0, 1).mul(smoothstep(0.5, 0.42, edge)).mul(land());
        const bank = noise(ground.div(METER * 3)).sub(0.5).mul(0.22).add(noise(ground.div(METER * 0.8)).sub(0.5).mul(0.1));
        const line = m.r.add(bank);
        const shore = mix(1.05, 0.56, run);
        const water = smoothstep(shore, shore.add(0.07), line).mul(smoothstep(0, 0.08, run));
        const damp = smoothstep(shore.sub(0.4), shore, line).mul(smoothstep(0, 0.2, run));
        color.mulAssign(float(1).sub(damp.mul(0.35)));
        If(water.greaterThan(0.01), () => {
          // Ripples carried down the bed: two copies of the noise, each
          // carried a while and begun again while the other shows.
          const dir: N = normalize(m.gb.mul(2).sub(1).add(1e-4));
          const p = ground.div(METER * 0.45);
          const speed = float(2.6);
          const t = u.time.mul(0.6);
          const a = fract(t);
          const b = fract(t.add(0.5));
          const w = a.sub(0.5).abs().mul(2);
          const near = smoothstep(0.00012, 0.00002, px);
          const wave = (q: N): N => mix(noise(p.sub(dir.mul(a.mul(speed))).add(q)), noise(p.sub(dir.mul(b.mul(speed))).add(q).add(17.3)), w);
          const r1: N = wave(vec2(0));
          const r2: N = wave(vec2(5.2, 1.3));
          const n = normalize(vec3(r1.sub(0.5).mul(0.35).mul(near), 1, r2.sub(0.5).mul(0.35).mul(near)));
          const view = normalize(cameraPosition.sub(world));
          // Little sky in it: water this thick with soil stays brown, and
          // paler than its banks it read as a dirt road.
          const fres = pow(float(1).sub(clamp(dot(n, view), 0, 1)), 4).mul(0.3).add(0.03);
          const light = vec3(max(dot(n, u.sunDirection), 0).mul(0.877 * LIGHT_BALANCE.sun).mul(sun)).add(u.skyK.mul(0.5));
          const mud = mix(vec3(0.21, 0.125, 0.055), vec3(0.13, 0.078, 0.036), smoothstep(shore, 1, line));
          const c: N = mix(mud.mul(light), skyAt(reflect(view.negate(), n), float(1)), fres).toVar();
          // White water where the bed is steep, and a little everywhere.
          const steep = smoothstep(0.995, 0.93, nrm.y);
          const foam = smoothstep(mix(0.72, 0.56, steep), 0.9, r1.mul(0.6).add(r2.mul(0.4)).add(noise(p.mul(3)).sub(0.5).mul(0.25))).mul(mix(0.3, 0.75, steep))
            // Pools left behind are still: no white on them, nor on what
            // is too far to show it as more than a pale line.
            .mul(smoothstep(0.35, 0.8, run)).mul(near);
          c.assign(mix(c, vec3(0.78, 0.74, 0.67).mul(light), foam));
          color.assign(mix(color, c, water.mul(0.94)));
        });
      });
    });
  });
}
