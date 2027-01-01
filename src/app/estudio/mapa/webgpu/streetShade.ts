// What a town's houses take from each other's walls and from the people among
// them, out of the picture from above of what stands there (houseShade.ts):
//
// - The sky (`streetSky`): in a narrow street a wall sees little of it near
//   the ground and all of it under the eaves. The baked occlusion knows only
//   a building's own parts, so a wall in a lane was as light at its foot as at
//   its top. With the shadow maps or without.
// - The sun (`streetSun`), only where there are no shadow maps
//   (webgpu/sunShade.ts): the ground had the houses' shade, and their walls
//   and the people standing in it were lit as in the open.
//
// One read each of a texture made on the processor, where a town is near.
import * as THREE from "three/webgpu";
import * as TSL from "three/tsl";
import { houseShade, noHouses } from "../houseShade";
import { METER } from "../units";
import { shadeStrength, shared, u, type N } from "./common";

const { Fn, If, float, max, min, normalWorld, positionWorld, smoothstep, texture, vec3 } = TSL as unknown as Record<string, N>;

/** `house`: its walls ask in front of themselves, not in the house. `person`: where they stand. */
export type InStreet = "house" | "person";

const box = shared(houseShade.box, new THREE.Vector4());
const base = shared(houseShade.base, 0);
const blur = shared(houseShade.blur, 2);
const read = (at: N, level: N): N => ((texture(noHouses, at) as N).level(level) as N).onRenderUpdate(() => houseShade.map.value ?? noHouses);

/**
 * What a house's walls get from the night all round them (withGi's `more`).
 * The ground and the cards of far houses take the night by a tint of the
 * day's light (sky.ts NIGHT); the models, from a moon and a night sky far
 * weaker than that: in a street the ground lay like snow between black
 * walls. The two meet half way: this on the walls, and NEAR_NIGHT on the ground.
 * Stronger on the side of the moon's glow, so a house keeps its corners.
 */
export const nightWalls = (): N => {
  const glow: N = normalWorld.xz.dot(u.sunDirection.xz).mul(0.28).add(normalWorld.y.mul(-0.18)).add(0.42);
  return vec3(0.16, 0.2, 0.33).mul(glow.mul(u.night).mul(Math.PI)) as N;
};
/**
 * What the ground seen from low keeps of the map's night: less of its blue, for
 * pale trodden earth between brown walls took all of it and Babilonia looked snowed over.
 */
export const NEAR_NIGHT: N = vec3(0.32, 0.285, 0.225);

/** How much of the sky's light a wall keeps at the foot of a lane as wide as its houses are high, or narrower (0.3 to 0.4 by its geometry). */
const LEAST = 0.4;
/** How far in front of a wall the lane is asked for (metres): nearer, the picture there is full of the wall's own house, and one alone in a field darkened. */
const ACROSS = 3.5;

/** Where to ask for a point (`metres` in front of a wall), and how much of the picture counts there. */
const place = (of: InStreet, metres: number) => {
  const p: N = of === "house" ? positionWorld.xz.add(normalWorld.xz.mul(metres * METER)) : positionWorld.xz;
  const at: N = p.sub(box.xy).div(box.z).toVar();
  const rim: N = min(min(at.x, at.x.oneMinus()), min(at.y, at.y.oneMinus()));
  return { at, k: box.w.mul(smoothstep(0, 0.12, rim)).toVar() as N };
};
const high = (): N => positionWorld.y.sub(base).div(METER);

/** The share of the sky's light left here by the houses round about (1: all of it). */
export const streetSky = (of: InStreet): N =>
  Fn(() => {
    const left: N = float(1).toVar();
    const { at, k } = place(of, ACROSS);
    If(k.greaterThan(0.01), () => {
      const round: N = read(at, blur).toVar();
      // How closed in it is, and how far under the roofs round it.
      const closed: N = smoothstep(0.03, 0.4, round.b);
      const deep: N = smoothstep(0, 3.5, round.a.div(max(round.b, 0.05)).sub(high()));
      left.assign(closed.mul(deep).mul(k).mul(1 - LEAST).oneMinus());
    });
    return left;
  })();

/** The share of the key light the houses let through to here (called inside sunShade.ts's own function). */
export const streetSun = (of: InStreet): N => {
  const left: N = float(1).toVar();
  const { at, k } = place(of, 1);
  If(k.greaterThan(0.01), () => {
    const over: N = read(at, float(0)).toVar();
    // (As the ground reads it: webgpu/ground.ts housesShade.)
    const hidden: N = smoothstep(-0.1, 0.5, over.r.div(max(over.g, 0.02)).sub(high())).mul(smoothstep(0.25, 0.75, over.g));
    left.assign(hidden.mul(k).mul(shadeStrength).oneMinus());
  });
  return left;
};
