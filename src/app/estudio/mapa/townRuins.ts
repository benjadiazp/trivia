// What is left of a city whose plan is known, where it stood: every house and
// room of the town of the year before (townBuild.ts lays it again), broken and
// burned in its own place. Jerusalén was left so in 607 a.E.C.: its houses and
// every great building burned, its walls pulled down (2 Reyes 25:9, 10). Seventy
// years and more later there were heaps of burned stones and gates (Nehemías
// 2:13-17; 4:2, 10), and its houses had not been built again (7:4). How high each
// wall was left, the soot and how fast weeds grew over it are ours. (Shells strewn
// at random, one to 150 m², were a few ruins on a bare hill.)
import * as THREE from "three";
import { KIND, type Instance } from "./cities";
import { METER, MODELS, type ModelInstance } from "./models";
import { POOL } from "./monuments";
import { hashOf, sampleFootprint } from "./townStanding";
import { GREENS } from "./townInsulae";
import { TOWNS, type Built, type Era } from "./townData";

const M = METER;

/** The town a ruin was, where its own plan is known. */
export const stoodBefore = (id: string, era: Era) => (era.fate ? TOWNS.find((t) => t.id === id)?.eras.find((e) => e.until === era.from && !e.fate) : undefined);

/** How far the weeds have come over them, 0 to 2: burned lately, some years, many. */
export const overgrown = (era: Era, year: number) => (year - era.from < 3 ? 0 : year - era.from < 15 ? 1 : 2);

/** The walls of a ruined room over its floor (m): most of them knee to waist high, a few nearly whole. */
const LEFT = [0.35, 1.5, 2.6];
/** How far that floor lies under the middle of the hill it stands on (m): the earth has come in on the upper side. Level with the uphill edge, each was a solid block. */
const SUNKEN = 0.15;
/** Its stones in the fire's smoke, as the shells' (buildings.ts RUIN). */
const BURNED = new THREE.Color("#594e43");
const smoked = new THREE.Color();
const blackened = (hex: string, r: number) => `#${smoked.set(hex).lerp(BURNED, 0.45 + 0.4 * r).getHexString()}`;

export function* ruinSteps(before: Built, o: { ground: (x: number, z: number) => number; /** 0 to 2 (`overgrown`). */ weeds: number; /** What stands or happens there now. */ clear: (x: number, z: number) => boolean }): Generator<string, { models: ModelInstance[]; blocks: Instance[] }, undefined> {
  const models: ModelInstance[] = [];
  const blocks: Instance[] = [];
  const heap = (x: number, z: number, y: number, size: number) =>
    models.push({ model: `rubble-burned-${Math.floor(hashOf(x, z, 700) * 3)}`, position: new THREE.Vector3(x, y, z), yaw: hashOf(x, z, 701) * 6.28, scale: size });
  for (const [n, h] of before.models.entries()) {
    if (n % 256 === 255) yield "ruins";
    const { x, y, z } = h.position;
    if (!h.model.startsWith("house-") || o.clear(x, z)) continue;
    const id = `house-shell-burned-${Math.floor(hashOf(x, z, 702) * 3)}`;
    const [was, is] = [MODELS[h.model]?.meters, MODELS[id]?.meters];
    if (!was || !is) continue;
    // (As wide as the house it was; its yard's walls stand by themselves.)
    const by = (i: 0 | 2) => (was[i] * h.scale * (h.stretch?.[i] ?? 1)) / is[i];
    models.push({ model: id, position: new THREE.Vector3(x, y, z), yaw: h.yaw, scale: 1, stretch: [by(0), 0.8 + hashOf(x, z, 703) * 0.5, by(2)] });
  }
  for (const [n, k] of before.blocks.entries()) {
    if (n % 256 === 255) yield "ruins";
    const kind = k.kind ?? KIND.plain;
    // The great buildings are the plan's own; a tent's or a stall's boxes are gone.
    if (k.monument || kind < KIND.footing - 0.05 || o.clear(k.x, k.z)) continue;
    const what = Math.floor(kind + 0.05);
    // (Nor a palace's base: bare, it was a stone table among the ruins. Its heaps lie on the hill.)
    if (what === KIND.footing && Math.min(k.w, k.d) > 18 * M) continue;
    if (what === KIND.footing || what === KIND.cellar || what === KIND.steps || what === KIND.terrace) {
      blocks.push({ ...k, color: blackened(k.color, hashOf(k.x, k.z, 716)) });
      continue;
    }
    const r = hashOf(k.x, k.z, 704);
    if (what === KIND.yard) {
      // (Nobody waters or digs its gardens: their beds are wild ground again.)
      if (k.part === "box" && GREENS.includes(k.color)) continue;
      // A yard's wall, with stones fallen from its top.
      blocks.push(k.h > 1.4 * M ? { ...k, color: blackened(k.color, r * 0.6), h: Math.max(0.6 * M, k.h - (0.4 + r * 1.4) * M) } : k);
      continue;
    }
    // (An upper room fell with the roof it stood on.)
    if ((what !== KIND.room && what !== KIND.shed) || k.y - o.ground(k.x, k.z) > 1.2 * M) continue;
    const f = sampleFootprint(o.ground, k.x, k.z, k.yaw, k.w / 2, k.d / 2, 3);
    const left = r < 0.07 ? LEFT[1] + (LEFT[2] - LEFT[1]) * (r / 0.07) : LEFT[0] + (LEFT[1] - LEFT[0]) * ((r - 0.07) / 0.93) ** 1.5;
    blocks.push({ ...k, part: "yard", color: blackened(k.color, hashOf(k.x, k.z, 711)), h: Math.max(left * M, Math.min(k.h, f.mean - k.y + left * M)), kind: KIND.ruin + o.weeds + (left + SUNKEN) / 10 });
    // (Fallen in on itself, or out over the next one.)
    if (hashOf(k.x, k.z, 705) < 0.16) heap(k.x + (hashOf(k.x, k.z, 712) - 0.5) * k.w, k.z + (hashOf(k.x, k.z, 713) - 0.5) * k.d, f.mean - 0.1 * M, 0.6 + hashOf(k.x, k.z, 706) * 0.6);
  }
  // Of the palace and the other great buildings, heaps where they stood.
  // (Not over the temple's courts: open ground, and there they built again.)
  const great = [
    ...before.blocks.filter((b) => b.monument && !/patio|templo/.test(b.monument.id) && !POOL.test(b.monument.id)),
    ...before.models.flatMap((m) => {
      const size = /^(palacio|casa-|portico)/.test(m.model) && MODELS[m.model]?.meters;
      const by = (i: 0 | 2) => (size ? size[i] : 0) * m.scale * (m.stretch?.[i] ?? 1) * M;
      return size ? [{ x: m.position.x, z: m.position.z, yaw: m.yaw, w: by(0), d: by(2) }] : [];
    }),
  ];
  for (const b of great) {
    const step = 7 * M;
    for (let i = -b.w / 2 + step / 2; i < b.w / 2; i += step)
      for (let j = -b.d / 2 + step / 2; j < b.d / 2; j += step) {
        const [u, w] = [i + (hashOf(b.x + i, b.z + j, 714) - 0.5) * step, j + (hashOf(b.x + i, b.z + j, 715) - 0.5) * step];
        const x = b.x + u * Math.cos(b.yaw) + w * Math.sin(b.yaw);
        const z = b.z - u * Math.sin(b.yaw) + w * Math.cos(b.yaw);
        if (hashOf(x, z, 707) < 0.5 || o.clear(x, z)) continue;
        heap(x, z, o.ground(x, z) - 0.1 * M, 0.7 + hashOf(x, z, 708) * 0.7);
      }
  }
  return { models, blocks };
}
