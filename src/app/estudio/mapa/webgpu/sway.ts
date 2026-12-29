// What the wind moves in the models' vertex stage (webgpu/models.ts
// placeCopy): the trees and tall plants lean and shake with the weather's
// wind (weather.ts), the merchant ship's sails fill, and the fishing boat's,
// modelled rolled on its yard, is hoisted, let down and filled (models.ts
// `sail`). Nothing else has a move here, so people and buildings keep the
// shaders they had.
import { abs, atan, cameraPosition, cos, float, length, max, min, mix, select, sin, smoothstep, vec2, vec3 } from "three/tsl";
import { MODELS } from "../models";
import { METER } from "../units";
import { type N, u } from "./common";
import { weatherNodes } from "./weather";

export type WindMove = { kind: "plant"; height: number } | { kind: "sail" } | { kind: "set" };

const PLANTS = /^(olive-tree|date-palm|acacia|cedar|sycamore-fig|tamarisk|shrub|grapevine|papyrus|(terebinth|oak|juniper|poplar|reeds)-\d+)$/;

/** How the wind moves this model, if it does. */
export const windMove = (model: string): WindMove | null => (model === "merchant-ship" ? { kind: "sail" } : model === "fishing-boat" ? { kind: "set" } : PLANTS.test(model) ? { kind: "plant", height: MODELS[model].meters[1] } : null);

/**
 * The date palm's fronds, green to their tips: its picture has the outer
 * half of most of them a flat light grey (sRGB ~117-130, no hue), so whole
 * groves looked dusty. That grey is told from the trunk's by its lightness
 * (the trunk's stays under ~114) and takes a frond's green, its light and
 * dark kept. In the shader, not the files: both sets (WebP, KTX2) and the
 * card, baked with this material, get it.
 */
export function frondGreen(rgb: N): N {
  const top: N = max(rgb.r, max(rgb.g, rgb.b));
  const low: N = min(rgb.r, min(rgb.g, rgb.b));
  const grey = smoothstep(0.15, 0.19, top).mul(smoothstep(0.3, 0.92, low.div(top.max(0.001))));
  return mix(rgb, vec3(0.4, 0.68, 0.2).mul(top), grey);
}

/**
 * A plant's vertex pushed by the wind, in world units: `at` the vertex from
 * the model's foot in metres, `foot` the copy's place, `scale` its size.
 * More the higher (the foot holds), in gusts that differ from tree to tree;
 * the leaves shake on top of it. Still far off, where it is under a pixel
 * and the cards take over.
 */
export function plantSway(height: number, at: N, foot: N, scale: N): N {
  const wind: N = weatherNodes.wind;
  const speed: N = length(wind);
  const near = smoothstep(height * 70 * METER, height * 25 * METER, length(cameraPosition.sub(foot)));
  const h: N = at.y.div(height).clamp(0, 1.2);
  // Each tree its own moment, from its place in ~10 m steps.
  const own: N = foot.x.mul(911).add(foot.z.mul(1373));
  const t: N = u.time;
  // The push grows with the square of the wind: a breeze barely moves the
  // top (a few cm), a storm bends it by about a sixth of the height, a third in the gusts.
  const push = speed.mul(speed).mul(0.0009).add(0.002).min(0.27);
  // Slower the taller; never back to upright in a steady wind.
  const rate = 2.4 / Math.sqrt(Math.max(height, 1) / 3);
  const gust = sin(t.mul(rate).add(own)).mul(0.35).add(sin(t.mul(rate * 0.37).add(own.mul(1.7))).mul(0.3)).add(0.65);
  const cross_ = sin(t.mul(rate * 1.3).add(own.mul(0.6))).mul(0.25);
  const along = wind.div(speed.max(0.01));
  const bend = push.mul(height).mul(h.mul(h));
  // The leaves: the farther from the trunk, the more.
  const loose = h.mul(length(at.xz).div(height * 0.5).clamp(0, 1).mul(0.7).add(0.3));
  const q = at.mul(2.1);
  const fast = t.mul(6.5);
  const shake = speed.mul(0.0035).add(0.004).mul(loose);
  const x: N = along.x.mul(gust).sub(along.y.mul(cross_)).mul(bend).add(sin(fast.add(q.y.mul(1.3)).add(q.z).add(own)).mul(shake));
  const z: N = along.y.mul(gust).add(along.x.mul(cross_)).mul(bend).add(sin(fast.mul(0.83).add(q.x).add(q.y).add(own)).mul(shake));
  const y: N = sin(fast.mul(1.17).add(q.x.mul(1.4)).add(q.z.mul(0.7)).add(own)).mul(shake.mul(0.6)).sub(bend.mul(h).mul(push));
  return vec3(x, y, z).mul(scale).mul(near);
}

/** How far the merchant ship's keel lies from the z axis in its file (radians), and off its middle (metres): read off the hull's two sides. */
const ASKEW = -17.75 * (Math.PI / 180);
const OFF = 0.2;

/**
 * The merchant ship's two sails, filled: the vertices of each sheet pushed
 * forward, most in its middle, none along its yard and corners. `p` (metres,
 * the model's own axes, bow at +z) and `n` are changed in place.
 *
 * The model is one mesh, so a sheet is known by where it is: the mainsail's
 * yard is braced a little round, from (-7.6, 15.8, -2) to (7.6, 15.8, 3.1);
 * the small sail hangs over the bow. `wind`: the wind in the ship's own axes
 * (x to its left, z ahead): from astern it fills them, from ahead it presses
 * them back on the mast. (They filled forward whatever it did: Jonás's ship
 * drove into the storm with its sails full.) `gathered` 0-1: the
 * mainsail hauled up to its yard, as at anchor or before a gale. (The foresail
 * stays set: in the model it runs into the stem.)
 *
 * The ship lies askew in its file, its keel 17.75° from the z axis (its yards
 * square to the keel): placed so, every ship went a little sideways, its wake
 * and the cut in the waves off its line. It is turned straight here.
 */
export function fillSails(p: N, n: N, wind: N, gathered: N) {
  const t: N = u.time;
  const [s, c] = [Math.sin(ASKEW), Math.cos(ASKEW)];
  // The wind as the file lies.
  const blows: N = vec2(wind.x.mul(c).add(wind.y.mul(s)), wind.y.mul(c).sub(wind.x.mul(s)));
  const sheet = (o: { x: number; half: number; foot: number; head: number; z: number; brace: number; back: number; front: number; deep: number; set: N }) => {
    const along: N = p.x.sub(o.x).div(o.half).toVar();
    const up: N = p.y.sub(o.foot).div(o.head - o.foot).toVar();
    const off: N = p.z.sub(p.x.mul(o.brace).add(o.z)).toVar();
    const on = smoothstep(o.back - 0.15, o.back + 0.05, off).mul(smoothstep(o.front + 0.3, o.front, off));
    const acrossW = along.mul(along).oneMinus().max(0);
    const upW = up.mul(up.oneMinus()).mul(4).max(0).mul(on);
    // It shakes: quickly and shallow when full, slack and slow when not.
    const flap = sin(t.mul(3.1).add(p.y.mul(0.9)).add(p.x.mul(0.5))).mul(0.12).add(sin(t.mul(7.3).add(p.x.mul(1.3)).sub(p.y.mul(0.7))).mul(0.05));
    const len = Math.hypot(1, o.brace);
    // The wind on the sheet; what comes from the side is caught by trimming it.
    const on_: N = blows.x.mul(-o.brace / len).add(blows.y.div(len)).add(abs(blows.x).mul(0.6));
    // From a hanging sheet in a calm to a hard belly in a storm.
    const full = smoothstep(1.5, 15, abs(on_));
    const deep = mix(float(-0.45), select(on_.greaterThan(0), float(1), float(-0.9)), full).add(flap).mul(o.deep).mul(o.set);
    const out: N = vec3(-o.brace / len, 0, 1 / len);
    // The slope it gains, for the light on it.
    const slope: N = (vec3 as N)(along.mul(-2 / o.half).mul(upW), up.mul(-2).add(1).mul(4 / (o.head - o.foot)).mul(acrossW).mul(on), 0).mul(deep);
    return { move: out.mul(acrossW.mul(upW).mul(deep)), slope: slope.mul(n.dot(out)), along, up, off };
  };
  // The mast stands in the mainsail's plane, behind it: left where it is.
  const mast = smoothstep(0.45, 0.75, length(p.xz.sub(vec2(0, 0.35))));
  const main = sheet({ x: 0, half: 7.7, foot: 5.9, head: 15.7, z: 0.55, brace: 0.34, back: -0.2, front: 2.7, deep: 2.2, set: gathered.oneMinus() });
  const fore = sheet({ x: -3.7, half: 3.9, foot: 5.4, head: 10.6, z: 14.6, brace: 0.25, back: -3.4, front: 0.6, deep: 1, set: float(1) });
  n.assign(n.sub(main.slope.mul(mast)).sub(fore.slope).normalize());
  p.addAssign(main.move.mul(mast).add(fore.move));
  // Hauled up: what hangs from the yard drawn up to it in thick, uneven folds.
  // (The mast stands behind it, known by how far; its two edges curl back
  // past the mast's plane.)
  const back: N = select(abs(main.along).greaterThan(0.3), float(-2.6), float(-0.2));
  const clearOfMast: N = main.off.greaterThan(0.62).or(length(p.xz.sub(vec2(0, 0.2))).greaterThan(0.6));
  const cloth: N = main.off.greaterThan(back).and(main.off.lessThan(2.9)).and(abs(main.along).lessThan(1.06)).and(main.up.greaterThan(-0.06)).and(main.up.lessThan(1)).and(clearOfMast);
  const fold: N = sin(main.along.mul(23)).mul(0.25).add(sin(main.along.mul(9).add(1)).mul(0.25)).add(0.75);
  const down: N = main.up.oneMinus();
  // Round, as cloth in a roll: out in the middle of its short drop. The curled edges are drawn in to the yard.
  const rolled: N = vec3(p.x, float(15.7).sub(down.mul(fold.mul(0.55).add(0.55))), p.z.sub(main.off.sub(max(main.off, 0.3))).add(sin(down.mul(9)).mul(0.22).mul(fold)));
  p.assign(mix(p, rolled, select(cloth, gathered, float(0))));
  // Straight along the z axis.
  const straight = (a: N, off: number) => vec3(a.x.mul(c).sub(a.z.mul(s)).sub(off), a.y, a.x.mul(s).add(a.z.mul(c)));
  p.assign(straight(p, OFF));
  n.assign(straight(n, 0));
}

// The fishing boat's yard as it is modelled, lowered with the sail rolled on
// it (metres): its height, how far ahead of the boat's middle, how far the
// roll reaches each side. Then where it is hoisted to, just under the mast's
// top, and how deep the sail hangs: over the heads of those aboard.
export const YARD = { y: 2.67, z: 0.17, half: 2.06 };
export const HOISTED = 4.02;
export const SAIL_DEEP = 1.85;
/**
 * Its ropes as modelled, foot and head (metres, the right one of a pair): the
 * two that hold the mast from the sides, the two that hold the yard, and the one from the
 * bow. The model's picture was cut at the top, so they lean toward the
 * masthead and end in the air beside it; setSail draws their heads in to it.
 */
const ROPES: { foot: [number, number, number]; head: [number, number, number] }[] = [
  { foot: [0.96, 2.13, -0.59], head: [0.26, 4.53, -0.14] },
  { foot: [1.9, 2.75, 0.25], head: [0.64, 4.59, 0.44] },
  { foot: [0.02, 2, 3.86], head: [0.02, 4.44, 1.63] },
];
const MASTHEAD = { y: 4.27, z: 0.17 };

/**
 * The fishing boat's square sail set (`set` 0 rolled on the lowered yard … 1
 * hoisted and let down) and filled: `p` and `n` (metres, the boat's own axes,
 * bow at +z) changed in place. `wind`: in those axes (x, z).
 *
 * The roll is a tube round the yard: opened from its underside, its front and
 * back come down as the two faces of the sheet, so nothing is added to the
 * model. The yard is braced half way round to the wind, and the sheet bellies
 * away from it.
 */
export function setSail(p: N, n: N, set: N, wind: N) {
  const t: N = u.time;
  // The ropes from the yard's ends to the masthead: their lower ends go up with it.
  const rope: N = (p.y.greaterThan(2.87).and(p.z.greaterThan(0.2)).and(p.z.lessThan(0.5)).and(abs(p.x).greaterThan(0.5)) as N).toVar();
  const drawn: N = vec3(0).toVar();
  for (const { foot, head } of ROPES) {
    const up: N = p.y.sub(foot[1]).div(head[1] - foot[1]).clamp(0, 1);
    const off: N = max(abs(abs(p.x).sub(mix(float(foot[0]), float(head[0]), up))), abs(p.z.sub(mix(float(foot[2]), float(head[2]), up))));
    const to: N = vec3(p.x.sign().mul(-head[0]), MASTHEAD.y - head[1], MASTHEAD.z - head[2]).mul(up);
    drawn.addAssign(select(p.y.greaterThan(foot[1]).and(off.lessThan(0.17)), to, vec3(0)));
  }
  p.addAssign(drawn);
  const dy: N = p.y.sub(YARD.y);
  const dz: N = p.z.sub(YARD.z);
  const r: N = max(length(vec2(dy, dz)), 1e-4);
  const side: N = abs(p.x);
  // The roll and the yard (not the mast that passes through them, nor the ropes).
  // The top of the roll has a vertex inside the mast's radius, shared
  // by triangles reaching over a metre to either side. Leaving it down
  // stretched those triangles into a dark wedge across the raised sail.
  const crown: N = dy.greaterThan(0.03).and(abs(dz).lessThan(0.055));
  const yard: N = r.lessThan(0.25).and(p.y.greaterThan(2.485)).and(p.y.lessThan(2.87)).and(r.greaterThan(0.08).or(side.greaterThan(0.12)).or(crown));
  const cloth: N = yard.and(side.lessThan(YARD.half));
  const hoist: N = smoothstep(0, 0.6, set).mul(HOISTED - YARD.y);
  const down: N = smoothstep(0.3, 1, set);
  // 0 at the head, 1 at the foot, down the front or the back.
  const v: N = abs(atan(dz, dy)).div(Math.PI);
  // Which way the sheet faces there: along the roll's top and underside, where
  // front meets back, neither (a corner taken for the other side's put a dark
  // wedge down the sail).
  const face: N = dz.div(0.06).clamp(-1, 1);
  const brace: N = atan(wind.x, wind.y).mul(0.5).clamp(-0.7, 0.7).mul(down);
  const cb: N = cos(brace);
  const sb: N = sin(brace);
  const push: N = wind.x.mul(sb).add(wind.y.mul(cb));
  const flap: N = sin(t.mul(2.7).add(v.mul(4)).add(p.x)).mul(0.05).add(sin(t.mul(6.1).add(p.x.mul(2.1))).mul(0.02));
  const deep: N = smoothstep(0.5, 6, push).mul(0.95).add(0.08).add(flap);
  const k = p.x.div(YARD.half);
  const across: N = k.mul(k).oneMinus().max(0);
  const drop: N = sin(v.mul(Math.PI * 0.8));
  const sheet: N = vec3(p.x, float(HOISTED).sub(v.mul(SAIL_DEEP)).add(across.mul(v).mul(deep).mul(0.3)), dz.div(r).mul(mix(float(0.07), float(0.012), smoothstep(0, 0.15, v))).add(across.mul(drop).mul(deep)));
  const lean: N = (vec3 as N)(k.mul(2 / YARD.half).mul(drop).mul(deep), cos(v.mul(Math.PI * 0.8)).mul((Math.PI * 0.8) / SAIL_DEEP).mul(across).mul(deep), 1).normalize().mul(face).add(vec3(0, 0.35, 0));
  const raised: N = vec3(p.x, p.y.add(hoist), dz);
  const here: N = select(cloth, mix(raised, sheet, down), raised);
  const faced: N = select(cloth, mix(n, lean, down), n);
  // (Up to the masthead, where the ropes' heads are drawn in to: a head that still took a share of the hoist stood 10 cm over the mast.)
  const f: N = p.y.sub(2.7).div(MASTHEAD.y - 2.7).clamp(0, 1);
  const pulled: N = vec3(p.x, p.y.add(hoist.mul(f.oneMinus())), dz);
  const q: N = select(yard, here, pulled);
  const turned = (a: N) => vec3(a.x.mul(cb).add(a.z.mul(sb)), a.y, a.z.mul(cb).sub(a.x.mul(sb)));
  const spun: N = mix(q, turned(q), select(yard, float(1), f.oneMinus())).add(vec3(0, 0, YARD.z));
  const moved: N = yard.or(rope).and(set.greaterThan(0.001));
  n.assign(select(moved.and(yard), turned(faced).normalize(), n));
  p.assign(select(moved, spun, p));
}
