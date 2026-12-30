// What a boat under way does to the water, drawn from straight above into
// the picture of wakes.ts: how much its foam lies there (red: a little is only
// water it smoothed, the ripples gone from it) and how far the water is raised
// or sunk (green, metres). The water's own shader (webgpu/water.ts) leans its
// surface by the slopes of that (a hand's breadth or two high: too little to
// move its vertices for), smooths it and breaks the foam into bubbles.
//
// What is seen of a small boat's wake: the bow wave, a crest that leaves the
// stem along the hull and runs out on each side as one long line, widening
// and sinking (the narrow V); the strip of churned, smoothed water straight
// astern; and, fainter, Kelvin's waves between the arms: crests across the
// way and slanting ones, all inside 19.5° each side, as long as the boat's
// speed makes them. Kelvin's waves alone, with foam only where they stood
// highest, broke the arms into dashes and from astern showed no V.
// Under oars, a ring opens where each blade went in.
import * as THREE from "three/webgpu";
import * as TSL from "three/tsl";
import { noise, type N } from "./common";
import { OARS } from "../wakes";

const { Fn, If, attribute, clamp, cos, exp, float, max, min, mix, select, smoothstep, sqrt, uniform, varying, vec2, vec4 } = TSL as N;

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
  // Metres the boat goes on in a stroke of the oars (0: not rowed).
  const stroke: N = varying(attribute("wakeRow", "float"));
  m.colorNode = Fn(() => {
    const X: N = max(at.x, 0.3);
    const v: N = max(of.x, 0.5);
    const beam: N = of.y;
    const hull: N = of.z;
    const left: N = at.w.oneMinus().clamp(0, 1).mul(of.w);
    // Its grain stays with the water as the boat goes on.
    const along: N = at.z;
    // The water carries it about: not at the hull, more the farther back.
    const drift: N = noise(vec2(along.mul(0.11), at.y.mul(0.05).add(7))).sub(0.5).mul(min(X.sub(hull.mul(0.4)).max(0).mul(0.04), 1.2));
    const across: N = at.y.add(drift);
    const side: N = across.abs();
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
    const cross0 = crest(u1);
    const slant = crest(u2);
    const seen = (k: N) => smoothstep(3, 7, float(6.2832).div(k).div(texel));
    const inside: N = smoothstep(0.42, 0.34, q);
    // They pile up along the edge of the fan.
    const edge: N = exp(q.sub(0.33).div(0.06).pow(2).negate());
    const fan: N = cos(slant.phase.add(0.6)).mul(smoothstep(3.4, 1.4, u2)).mul(edge.mul(0.45).add(0.35)).mul(seen(slant.k));
    const cross: N = cos(cross0.phase).mul(q.mul(-1.6).add(1).max(0.2)).mul(0.4).mul(seen(cross0.k));
    const thin: N = float(1).div(sqrt(k0.mul(X).mul(0.1).add(1)));
    // (Twice what a rowed boat raises: at life size it was lost among the lake's own waves.)
    const size: N = min(pace.mul(pace).mul(0.026), 0.7);
    // The arms: one long crest each, from the stem out along the hull, a
    // trough inside it and a lower crest inside that.
    const armAt: N = beam.mul(0.5).mul(smoothstep(-0.1, 0.42, X.div(hull))).add(X.mul(0.3)).add(0.1);
    // (Thick where the stem throws it up.)
    const stem: N = exp(X.div(-1.8));
    const thinLine: N = X.mul(0.032).add(0.24).add(stem.mul(0.2)).toVar();
    // Never thinner than the picture's texels: seen from afar (texels of 1-3 m)
    // the arms fell between them and broke into even dashes.
    const wide: N = max(thinLine, texel.mul(0.8)).toVar();
    const d: N = side.sub(armAt).div(wide);
    const bell = (c: number, w: number) => exp(d.sub(c).div(w).pow(2).negate());
    // (Both only once the stern is past: beside the hull they made the hollow it seemed to sit in.)
    const passed: N = smoothstep(0.9, 1.7, X.div(hull));
    const arm: N = bell(0, 1).sub(bell(-1.7, 1).mul(0.6).mul(passed)).add(bell(-3.5, 1.1).mul(0.35).mul(passed));
    const armHigh: N = min(size.mul(0.9), wide.mul(mix(0.3, 0.36, passed))).div(sqrt(X.mul(0.035).add(1))).mul(cos(slant.phase).mul(seen(slant.k).mul(0.16)).add(0.84));
    // (Not beside the hull: the hollow between the first two crests across the way
    // is as long as the boat, which then sat in a bowl.)
    const waves: N = fan.add(cross).mul(inside).mul(thin).mul(size).mul(smoothstep(0.8, 1.5, X.div(hull)));
    const height: N = waves.add(arm.mul(armHigh).mul(smoothstep(-0.3, 0.6, at.x))).mul(sqrt(left)).toVar();

    // Foam, in streaks along the way.
    const grain: N = noise(vec2(along.mul(0.3), across.mul(1.7))).mul(0.55).add(noise(vec2(along.mul(0.9).add(31), across.mul(3.3))).mul(0.45));
    const streaks: N = mix(smoothstep(0.2, 0.75, grain), 0.5, smoothstep(0.3, 1.2, texel)).toVar();
    // The bow wave breaks along its crest, near the hull; then the crest is only a pale line.
    // (Sharp on its outer side, ragged inside, where the crest leaves its foam behind.)
    const curl: N = exp(d.add(0.1).div(select(d.greaterThan(-0.1), float(0.6), grain.mul(2.6).add(0.5))).pow(2).negate()).mul(smoothstep(1, 2.4, v)).mul(smoothstep(-0.3, 0.4, at.x));
    const bow: N = curl.mul(exp(X.div(hull).negate()).mul(0.95).add(exp(X.div(v.mul(10)).negate()).mul(0.5))).mul(streaks.mul(0.5).add(0.5)).mul(sqrt(thinLine.div(wide)));
    // The churned water astern: thick at the stern, opening into streaks.
    const astern: N = X.sub(hull.mul(0.94));
    // (Narrow at the pointed stern, a hull wide some metres on.)
    const half: N = beam.mul(exp(max(astern, 0).div(-2.5)).mul(-0.26).add(0.4)).add(max(astern, 0).mul(0.035));
    const strip: N = smoothstep(half.mul(1.25), half.mul(0.55), side.add(grain.sub(0.5).mul(half))).mul(smoothstep(-0.5, 1.2, astern));
    const fresh: N = exp(max(astern, 0).div(v.mul(1.8)).negate());
    // A hull that hardly moves churns nothing white: as strong as its speed.
    const churn: N = smoothstep(0.5, 1.9, v).mul(0.75).add(0.25);
    const churned: N = strip.mul(churn).mul(fresh.mul(0.65).add(left.mul(0.5))).mul(mix(streaks, 1, fresh.mul(0.45)).mul(0.8).add(0.2));
    // Between the arms, what the bow wave left: thin streaks, soon gone.
    const between: N = smoothstep(armAt, armAt.sub(wide.mul(2)), side).mul(smoothstep(0, 2, astern)).mul(exp(max(astern, 0).div(v.mul(2.8)).negate())).mul(streaks.mul(0.65).add(0.35)).mul(0.58).mul(smoothstep(1, 2.4, v));
    // The ripples are gone from all of it a good while longer.
    const smooth_: N = smoothstep(half.mul(1.7), half.mul(0.9), side).mul(smoothstep(-0.2, 1.5, astern)).mul(0.14);
    const foam: N = max(max(max(churned, bow), between), smooth_).mul(left).toVar();

    // The oars: two a side. Each blade goes in ahead, is drawn back past the
    // same water, and leaves a whirl there with a ring opening round it.
    If(stroke.greaterThan(0.1), () => {
      for (const seat of OARS.seats) {
        // Metres behind the bow where the blade goes in.
        const back: N = hull.mul(0.5).sub(seat + OARS.reach);
        const u: N = along.add(back).div(stroke);
        const du: N = u.sub(u.round()).mul(stroke);
        const secs: N = du.add(at.x).sub(back).div(v);
        const r: N = vec2(du, at.y.abs().sub(OARS.out)).length();
        const open: N = max(secs, 0).mul(0.55).add(0.22);
        const live: N = exp(max(secs, 0).div(-1.6)).mul(smoothstep(0, 0.12, secs)).mul(of.w);
        const w: N = open.mul(0.12).add(0.1);
        const ring: N = exp(r.sub(open).div(w).pow(2).negate());
        const inner: N = exp(r.sub(open.mul(0.5)).div(w).pow(2).negate());
        height.addAssign(ring.add(inner.mul(0.5)).mul(live).mul(0.05));
        foam.assign(max(foam, max(exp(r.div(open.mul(0.5).add(0.16)).pow(2).negate()).mul(live).mul(0.95), ring.mul(live).mul(0.5))));
      }
    });
    return vec4(clamp(foam, 0, 1), height, 0, 1);
  })();
  return { material: m, texel };
}
