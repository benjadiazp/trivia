// What the wind moves in the models' vertex stage (webgpu/models.ts
// placeCopy): the trees and tall plants lean and shake with the weather's
// wind (weather.ts), and the merchant ship's sails fill. Nothing else has a
// move here, so people and buildings keep the shaders they had. (The fishing
// boat's sail is modelled rolled on its yard: there is nothing to fill.)
import { cameraPosition, length, max, min, mix, sin, smoothstep, vec2, vec3 } from "three/tsl";
import { MODELS } from "../models";
import { METER } from "../units";
import { type N, u } from "./common";
import { weatherNodes } from "./weather";

export type WindMove = { kind: "plant"; height: number } | { kind: "sail" };

const PLANTS = /^(olive-tree|date-palm|acacia|cedar|sycamore-fig|tamarisk|shrub|grapevine|papyrus|(terebinth|oak|juniper|poplar|reeds)-\d+)$/;

/** How the wind moves this model, if it does. */
export const windMove = (model: string): WindMove | null => (model === "merchant-ship" ? { kind: "sail" } : PLANTS.test(model) ? { kind: "plant", height: MODELS[model].meters[1] } : null);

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

/**
 * The merchant ship's two sails, filled: the vertices of each sheet pushed
 * forward, most in its middle, none along its yard and corners. `p` (metres,
 * the model's own axes, bow at +z) and `n` are changed in place.
 *
 * The model is one mesh, so a sheet is known by where it is: the mainsail's
 * yard is braced a little round, from (-7.6, 15.8, -2) to (7.6, 15.8, 3.1);
 * the small sail hangs over the bow.
 */
export function fillSails(p: N, n: N) {
  const speed: N = length(weatherNodes.wind);
  const t: N = u.time;
  // From a hanging sheet in a calm to a hard belly in a storm.
  const full = smoothstep(1.5, 15, speed);
  const sheet = (o: { x: number; half: number; foot: number; head: number; z: number; brace: number; back: number; front: number; deep: number }) => {
    const along: N = p.x.sub(o.x).div(o.half);
    const up: N = p.y.sub(o.foot).div(o.head - o.foot);
    const off = p.z.sub(p.x.mul(o.brace).add(o.z));
    const on = smoothstep(o.back - 0.15, o.back + 0.05, off).mul(smoothstep(o.front + 0.3, o.front, off));
    const acrossW = along.mul(along).oneMinus().max(0);
    const upW = up.mul(up.oneMinus()).mul(4).max(0).mul(on);
    // It shakes: quickly and shallow when full, slack and slow when not.
    const flap = sin(t.mul(3.1).add(p.y.mul(0.9)).add(p.x.mul(0.5))).mul(0.12).add(sin(t.mul(7.3).add(p.x.mul(1.3)).sub(p.y.mul(0.7))).mul(0.05));
    const deep = full.mul(1.45).sub(0.45).add(flap).mul(o.deep);
    const len = Math.hypot(1, o.brace);
    const out: N = vec3(-o.brace / len, 0, 1 / len);
    // The slope it gains, for the light on it.
    const slope: N = (vec3 as N)(along.mul(-2 / o.half).mul(upW), up.mul(-2).add(1).mul(4 / (o.head - o.foot)).mul(acrossW).mul(on), 0).mul(deep);
    return { move: out.mul(acrossW.mul(upW).mul(deep)), slope: slope.mul(n.dot(out)) };
  };
  // The mast stands in the mainsail's plane, behind it: left where it is.
  const mast = smoothstep(0.45, 0.75, length(p.xz.sub(vec2(0, 0.35))));
  const main = sheet({ x: 0, half: 7.7, foot: 5.9, head: 15.7, z: 0.55, brace: 0.34, back: -0.2, front: 2.7, deep: 2.2 });
  const fore = sheet({ x: -3.7, half: 3.9, foot: 5.4, head: 10.6, z: 14.6, brace: 0.25, back: -3.4, front: 0.6, deep: 1 });
  n.assign(n.sub(main.slope.mul(mast)).sub(fore.slope).normalize());
  p.addAssign(main.move.mul(mast).add(fore.move));
}
