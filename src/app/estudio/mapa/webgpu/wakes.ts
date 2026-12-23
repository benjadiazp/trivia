// What a boat under way does to the water, drawn from straight above into
// the picture of wakes.ts: how much foam lies there (red) and how far the
// water is raised or sunk (green, metres). The water's own shader
// (webgpu/water.ts) leans its surface by the slopes of that (a hand's
// breadth or two high: too little to move its vertices for) and breaks the
// foam into bubbles.
//
// The waves are Kelvin's: behind a boat at a steady speed the water stands
// in crests across its way and in slanting ones that fan out, all inside
// 19.5° each side, and as long as its speed makes them. Worked out here at
// each point rather than drawn on a ribbon: a ribbon of foam with nothing
// raised under it read as flat pale patches lying astern.
import * as THREE from "three/webgpu";
import * as TSL from "three/tsl";
import { noise, type N } from "./common";

const { Fn, attribute, clamp, cos, exp, float, max, min, mix, smoothstep, sqrt, uniform, varying, vec2, vec4 } = TSL as N;

/** The material, and the metres a texel of the picture covers (waves under a few texels long are left out). */
export function wakeMaterial() {
  const texel: N = uniform(0.2);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false });
  // Several boats' waves add up.
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = m.blendDst = THREE.OneFactor;
  // Metres behind the bow, metres to the side, metres along the way since the boat set out (it stays with the water), age (0 new, 1 gone).
  const at: N = varying(attribute("wakeAt", "vec4"));
  // Speed (m/s), beam and length of the hull (metres), whether it was under way there (0-1).
  const of: N = varying(attribute("wakeOf", "vec4"));
  m.colorNode = Fn(() => {
    const X: N = max(at.x, 0.4);
    const side: N = at.y.abs();
    const v: N = max(of.x, 0.5);
    const beam: N = of.y;
    const hull: N = of.z;
    const left: N = at.w.oneMinus().clamp(0, 1).mul(of.w);
    // No waves longer than the hull can raise: the map's ships go faster than life.
    const pace: N = min(v, sqrt(hull.mul(9.81)).mul(0.42));
    const k0: N = float(9.81).div(pace.mul(pace));
    // The arms leave from the hull's sides, not from its middle.
    const Y: N = max(side.sub(beam.mul(0.42)), 0);
    const q: N = max(Y.div(X), 1e-3);
    const s: N = sqrt(max(q.mul(q).mul(-8).add(1), 0));
    // The two waves that stand at this point: across the way, and slanting.
    const crest = (u: N) => ({ k: k0.mul(u.mul(u).add(1)), phase: k0.mul(sqrt(u.mul(u).add(1))).mul(X.sub(Y.mul(u))) });
    const u1: N = s.oneMinus().div(q.mul(4));
    const u2: N = s.add(1).div(q.mul(4));
    const across = crest(u1);
    const slant = crest(u2);
    const seen = (k: N) => smoothstep(3, 7, float(6.2832).div(k).div(texel));
    const inside: N = smoothstep(0.42, 0.34, q);
    // They pile up along the edge of the fan.
    const edge: N = exp(q.sub(0.33).div(0.06).pow(2).negate());
    const fan: N = cos(slant.phase.add(0.6)).mul(smoothstep(3.4, 1.4, u2)).mul(edge.mul(0.9).add(0.45)).mul(seen(slant.k));
    const cross: N = cos(across.phase).mul(q.mul(-1.6).add(1).max(0.2)).mul(0.55).mul(seen(across.k));
    const thin: N = float(1).div(sqrt(k0.mul(X).mul(0.1).add(1)));
    // (Twice what a rowed boat raises: at life size it was lost among the lake's own waves.)
    const size: N = min(pace.mul(pace).mul(0.026), 0.7);
    const height: N = fan.add(cross).mul(inside).mul(thin).mul(size).mul(sqrt(left)).mul(smoothstep(0, 1.5, at.x));

    // Foam. Its grain stays with the water as the boat goes on.
    const along: N = at.z;
    const grain: N = noise(vec2(along.mul(0.55), at.y.mul(1.5))).mul(0.5).add(noise(vec2(along.mul(1.5).add(31), at.y.mul(3.1))).mul(0.5));
    // The churned water astern: thick at the stern, opening into streaks.
    const astern: N = X.sub(hull.mul(0.94));
    const half: N = beam.mul(0.36).add(max(astern, 0).mul(0.045)).mul(grain.mul(0.5).add(0.75));
    const strip: N = smoothstep(half.mul(1.15), half.mul(0.45), side).mul(smoothstep(-0.2, 0.7, astern));
    const fresh: N = exp(max(astern, 0).div(v.mul(1.5)).negate());
    const churned: N = strip.mul(fresh.mul(0.65).add(left.mul(0.42)));
    // The two lines of eddies along its edges last longest.
    const line: N = exp(side.sub(half).div(half.mul(0.16).add(0.12)).pow(2).negate()).mul(smoothstep(0, 1, astern)).mul(exp(max(astern, 0).div(v.mul(9)).negate())).mul(0.75);
    // The fan's first crests break where they are steepest, near the hull.
    const breaks: N = smoothstep(0.25, 0.9, fan).mul(inside).mul(exp(X.div(v.mul(3.5).add(hull)).negate())).mul(smoothstep(1.4, 3.2, v)).mul(1.1);
    const thick: N = clamp(max(max(churned, line), breaks), 0, 1).mul(left);
    // Thick and thin, its edges soft: the water's shader tears it into bubbles.
    const foam: N = thick.mul(smoothstep(mix(0.5, 0, thick), mix(1, 0.7, thick), grain));
    return vec4(foam, height, 0, 1);
  })();
  return { material: m, texel };
}
