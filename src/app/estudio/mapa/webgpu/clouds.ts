// The sky's moving things on the WebGPU path (?webgpu), in TSL: life.ts
// createClouds (clouds with volume, marched through their slab),
// createCloudLayer (thin cirrus and scud), and createBirds.
import * as THREE from "three/webgpu";
import { Break, Discard, Fn, If, Loop, abs, attribute, cameraPosition, clamp, cos, dot, exp, float, length, mat2, max, min, mix, normalize, positionGeometry, positionWorld, pow, screenCoordinate, sin, smoothstep, step, uniform, renderGroup, varyingProperty, vec2, vec3, vec4 } from "three/tsl";
import { cloudAt, cloudDensity, hash, shared, u, type N } from "./common";

/** createClouds: a slab of sky (`slab`: base, top, fade) marched in a dozen steps. */
export function cloudsNodeMaterial(slab: { value: THREE.Vector3 }) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide });
  const s = shared(slab, new THREE.Vector3());
  m.colorNode = Fn(() => {
    const ro: N = cameraPosition;
    const rd: N = normalize(positionWorld.sub(ro));
    const base = s.x;
    const top = s.y;
    const depth = top.sub(base);
    // Where the view ray is inside the slab; long grazing rays cut short.
    const ta = base.sub(ro.y).div(rd.y);
    const tb = top.sub(ro.y).div(rd.y);
    const t0 = max(0, min(ta, tb));
    const t1 = min(max(ta, tb), t0.add(depth.mul(6)));
    // Clear sky along this ray: stop before the march (most of the map).
    const pa = ro.add(rd.mul(t0));
    const pb = ro.add(rd.mul(t1));
    Discard(max(cloudDensity(pa.xz), max(cloudDensity(pb.xz), cloudDensity(mix(pa.xz, pb.xz, 0.5)))).lessThan(0.48));
    const STEPS = 12;
    const dt = t1.sub(t0).div(STEPS);
    // Jitter the start, so the steps never show as bands.
    const t: N = t0.add(dt.mul(hash(screenCoordinate.xy))).toVar();
    const trans: N = float(1).toVar();
    const light: N = vec3(0).toVar();
    const glow = pow(clamp(dot(rd, u.sunDirection), 0, 1), 6);
    Loop(STEPS, () => {
      const p = ro.add(rd.mul(t));
      const n = cloudDensity(p.xz, { level: float(0) });
      // The cloud's own top over its flat base: a lens, higher where denser.
      const h = smoothstep(0.5, 0.92, n);
      const rel = p.y.sub(base).div(depth);
      const bottom = h.oneMinus().mul(0.45);
      const topH = h.mul(0.65).add(0.35);
      const inside = h.mul(smoothstep(bottom, bottom.add(0.12), rel)).mul(float(1).sub(smoothstep(topH.sub(0.2), topH, rel))).mul(step(0.001, h));
      If(inside.greaterThan(0.001), () => {
        const a = float(1).sub(exp(inside.mul(dt).div(depth).mul(-6)));
        // Light reaching this point: less the deeper below the cloud's top.
        const lit = exp(max(0, h.sub(rel)).mul(-2.6));
        const col = mix(vec3(0.58, 0.63, 0.72), vec3(1, 0.98, 0.94), lit).add(glow.mul(0.25).mul(h.oneMinus()));
        light.addAssign(col.mul(trans.mul(a)));
        trans.mulAssign(a.oneMinus());
        If(trans.lessThan(0.03), () => {
          Break();
        });
      });
      t.addAssign(dt);
    });
    const alpha = trans.oneMinus().mul(s.z).mul(0.72);
    // The light of the hour (golden at dusk, dark blue at night).
    return vec4(light.div(max(trans.oneMinus(), 0.001)).mul(u.tint), alpha);
  })();
  return m;
}

/** createCloudLayer: cirrus streaks or ragged scud, flat (`offset`: its own wind, `opacity`: its fade). */
export function cloudLayerNodeMaterial(kind: "cirrus" | "scud", offset: { value: THREE.Vector2 }, opacity: { value: number }) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide });
  const o = shared(offset, new THREE.Vector2());
  const fade = shared(opacity, 1);
  m.colorNode = Fn(() => {
    const W: N = positionWorld;
    const w0 = W.xz.sub(o);
    // Faded toward the layer's edge, so its end never shows.
    const reach = (k: number) => max(1, abs(cameraPosition.y.sub(W.y)).mul(8).add(k));
    if (kind === "cirrus") {
      // Streaks drawn out along the high wind, combed by a finer noise, bent
      // by a slow noise so they never line up in rows.
      const bend = vec2(cloudAt(w0.div(210).add(0.31)), cloudAt(w0.yx.div(170).add(0.62))).sub(0.5);
      const w = w0.add(bend.mul(60));
      const q: N = (mat2(0.94, -0.34, 0.34, 0.94) as N).mul(w);
      const broad = cloudAt(vec2(q.x.div(160), q.y.div(22)).add(0.41));
      const comb = cloudAt(vec2(q.x.div(45), q.y.div(4)).add(0.77));
      const patch = cloudAt(w.div(300).add(0.2));
      const d = smoothstep(0.5, 0.75, broad.mul(0.6).add(comb.mul(0.4))).mul(smoothstep(0.35, 0.6, patch));
      const edge = float(1).sub(smoothstep(0.3, 0.5, length(W.xz.sub(cameraPosition.xz).div(reach(60)))));
      const glow = pow(clamp(dot(normalize(W.sub(cameraPosition)), u.sunDirection), 0, 1), 8);
      return vec4((vec3(0.97, 0.98, 1) as N).add(u.sunColor.mul(glow.mul(0.4))).mul(u.tint), d.mul(0.42).mul(edge).mul(fade));
    }
    // Small ragged clouds low down, torn by the wind.
    const bend = vec2(cloudAt(w0.div(47).add(0.11)), cloudAt(w0.yx.div(39).add(0.83))).sub(0.5);
    const w = w0.add(bend.mul(14));
    const big = cloudAt(w.div(9).add(0.53));
    const rag = cloudAt(w.div(2.3).add(0.19));
    const patch = cloudAt(w.div(120).add(0.6));
    const d = smoothstep(0.62, 0.82, big.mul(0.7).add(rag.mul(0.3))).mul(smoothstep(0.45, 0.7, patch));
    const edge = float(1).sub(smoothstep(0.3, 0.5, length(W.xz.sub(cameraPosition.xz).div(reach(40)))));
    return vec4((mix(vec3(0.7, 0.72, 0.76), vec3(0.98), rag.mul(0.4).add(0.6)).mul(u.tint) as N), d.mul(0.6).mul(edge).mul(fade));
  })();
  return m;
}

/** createBirds: each bird on its circle, wings flapping, all in the vertex stage (`scale`: their size on the map). */
export function birdsNodeMaterial(scale: { value: number }) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const birdScale = uniform(0.07).setGroup(renderGroup).onRenderUpdate(() => scale.value);
  const circle: N = attribute("aCircle", "vec4");
  const height: N = attribute("aHeight", "vec2");
  const color0: N = attribute("aColor0", "vec3");
  const color1: N = attribute("aColor1", "vec3");
  const tint: N = varyingProperty("vec3", "vBirdTint");
  m.positionNode = Fn(() => {
    const t: N = u.time;
    const p: N = positionGeometry;
    // Around its circle, wings flapping.
    const a = circle.w.add(t.mul(height.y).div(circle.z));
    const flap = sin(t.mul(9).add(circle.w.mul(5)));
    const span = abs(p.x);
    tint.assign(mix(color0, color1, smoothstep(0.6, 1, span)));
    // Face along the circle (counter-clockwise), tilted into the turn.
    const y: N = p.y.add(flap.mul(0.55).mul(span).mul(span)).add(p.x.mul(0.25));
    const dir: N = vec2(sin(a).negate(), cos(a));
    // GLSL's mat2(dir.y, -dir.x, dir.x, dir.y) * xz, written out.
    const x: N = dir.y.mul(p.x).add(dir.x.mul(p.z));
    const z: N = dir.x.negate().mul(p.x).add(dir.y.mul(p.z));
    return vec3(x, y, z)
      .mul(birdScale)
      .add(vec3(circle.x.add(cos(a).mul(circle.z)), height.x.add(sin(t.mul(0.7).add(circle.w)).mul(0.05)), circle.y.add(sin(a).mul(circle.z))));
  })();
  m.colorNode = vec4(tint, 1);
  return m;
}
