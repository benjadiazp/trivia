// The towns' oil lamps by night: what shows of them from the street, drawn by
// the walls themselves (no light of their own: a town would need hundreds).
// A lamp was a wick in a saucer of oil (Mateo 5:15; Proverbios 31:18), so a
// window with one behind it is a dim warm square, and few have one; by some doors
// one stands in a niche and lights an arm's length of wall.
import * as TSL from "three/tsl";
import { METER } from "../units";
import { u, type N } from "./common";

const { fract, float, max, sin, smoothstep, vec3 } = TSL as unknown as Record<string, N>;

/** Lamplight (linear), as bright as the night's own light lets it seem. */
const FLAME: N = vec3(1, 0.42, 0.11);
/** The shares of windows with a lamp behind them, and of doors with one beside, in the evening. */
export const LIT = { window: 0.22, storey: 0.09, shop: 0.12, door: 0.07 };

/** Whether this window's or door's lamp burns now (0-1), `luck` its own number: they go out one by one. */
export const burns = (luck: N, share: number): N => {
  const left: N = u.lamps.mul(share);
  // (It wavers a little, each in its own time.)
  const waver: N = sin(u.time.mul(2.1).add(luck.mul(961))).mul(sin(u.time.mul(5.3).add(luck.mul(377)))).mul(0.12).add(0.94);
  return smoothstep(left.sub(0.004), left, luck).oneMinus().mul(smoothstep(0, 0.002, left)).mul(waver);
};

/** The room seen through a window: brightest low down on one side, where its lamp stands. `x` and `y` from the window's middle, over half its width and height. */
export const lampRoom = (x: N, y: N, luck: N): N => {
  const side: N = fract(luck.mul(713)).sub(0.5);
  const away: N = x.sub(side).mul(x.sub(side)).mul(0.5).add(y.add(0.35).mul(y.add(0.35)).mul(0.8));
  return FLAME.mul(away.mul(1.6).add(1).reciprocal().mul(0.34));
};

/** A lamp in its niche by a door, the point `dx`, `dy` (world units) from it: the flame, and what it lights of a wall of this colour. */
export const lampByDoor = (dx: N, dy: N, wall: N): N => {
  const away: N = max(dx.mul(dx).add(dy.mul(dy)).sqrt().div(METER), 1e-3);
  const flame: N = smoothstep(0.035, 0.06, away).oneMinus();
  const lit: N = float(0.05).div(away.mul(away).add(0.09)).mul(smoothstep(1.7, 0.4, away));
  return FLAME.mul(flame.mul(2.2)).add(FLAME.mul(lit).mul(wall));
};
