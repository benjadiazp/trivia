// For the benchmarks and ?depurar (towns.ts): the towns shown, hashed, and a
// town's crowd watched for a while.
import * as THREE from "three";
import { METER } from "./models";
import type { Built } from "./townBuild";

/**
 * Each town shown now, hashed (without finishing anything): `layout` its
 * models' kinds and places on the map, streets, exits, houses, blocks, pads
 * and crowd; `heights` how high each stands; `wall` its wall's mesh. Equal
 * hashes, the same towns.
 */
export function fingerprintTowns(built: Built[], monumentMesh: THREE.Mesh | null, building: boolean) {
  const hash = (text: string) => {
    let x = 2166136261;
    for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 16777619);
    return (x >>> 0).toString(36);
  };
  const f = (n: number | undefined) => (n == null ? "-" : String(n));
  const towns: Record<string, { models: number; layout: string; heights: string; wall: string; crowd: number }> = {};
  const all: string[] = [];
  for (const b of built) {
    const layout: string[] = [];
    const heights: string[] = [];
    for (const m of b.models) {
      if (m.dynamic) {
        layout.push(m.model);
        continue;
      }
      layout.push(`${m.model} ${f(m.position.x)} ${f(m.position.z)} ${f(m.yaw)} ${f(m.scale)} ${m.stretch?.map(f).join(",") ?? ""} ${m.tilt?.map(f).join(",") ?? ""}`);
      heights.push(f(Math.round(m.position.y * 1e7)));
    }
    for (const st of [...b.streets, ...b.exits]) layout.push(`st ${f(st.width)} ${st.points.map(([x, z]) => `${f(x)},${f(z)}`).join(" ")}`);
    layout.push(`houses ${b.houses.map(([x, z]) => `${f(x)},${f(z)}`).join(" ")}`);
    for (const k of b.blocks) {
      layout.push(`bl ${k.part} ${f(k.x)} ${f(k.z)} ${f(k.w)} ${f(k.d)} ${f(k.yaw)} ${k.color} ${f(k.kind)} ${k.monument ? `${k.monument.id} ${k.monument.height} ${k.monument.slope}` : ""}`);
      heights.push(`${f(Math.round(k.y * 1e7))} ${f(Math.round(k.h * 1e7))}`);
    }
    for (const p of b.pads) layout.push(`pad ${f(p.x)} ${f(p.z)} ${f(p.hw)} ${f(p.hd)} ${f(p.yaw)} ${f(p.y)} ${f(p.limit)}`);
    for (const a of b.crowd?.agents ?? []) layout.push(`ag ${a.role} ${a.home} ${f(a.speed)} ${f(a.lane)} ${a.members.map((m) => `${m.inst.model}/${m.behind}/${m.side}`).join(" ")}`);
    const wall: string[] = [];
    if (b.wall) {
      const pos = b.wall.geometry.getAttribute("position").array as Float32Array;
      let sum = 0;
      for (let i = 0; i < pos.length; i++) sum += pos[i] * ((i % 7) + 1);
      wall.push(`${pos.length} ${b.wall.detailStart} ${b.wall.pieces.length} ${b.wall.gates.map((g) => `${f(g.x)},${f(g.z)}`).join(" ")} ${Math.round(sum)}`);
    }
    const t = { models: b.models.length, layout: hash(layout.join("\n")), heights: hash(heights.join("\n")), wall: hash(wall.join("\n")), crowd: b.crowd?.agents.length ?? 0 };
    towns[b.id] = t;
    all.push(`${b.id} ${t.layout}`);
  }
  const meshSum = (m: THREE.Mesh | null) => {
    if (!m) return "none";
    const pos = m.geometry.getAttribute("position").array as Float32Array;
    let sum = 0;
    for (let i = 0; i < pos.length; i++) sum += Math.round(pos[i] * 1e5) * ((i % 7) + 1);
    return `${pos.length}:${sum}`;
  };
  return { all: hash(all.join("\n")), towns, monuments: meshSum(monumentMesh), building };
}

/**
 * What of these towns stands off the ground as it is drawn now, by more than
 * `metres`: still models, blocks (footings, yards, courts) and parts of the
 * walls, each against the height over the ground it was built with. `groundAt`:
 * the ground now at the relief the towns stand on. People and animals that
 * walk are left out (`crowdFeet`). The walls get 2 m more: a tower stands on
 * the mean of the ground under it, not on the ground at its middle (1.5 m
 * apart at most in Jerusalén, 1000 a.E.C.).
 */
export function offGroundOf(built: Built[], groundAt: (x: number, z: number) => number, metres: number) {
  const rows: { id: string; models: number; blocks: number; walls: number; worst: number; at: [number, number] }[] = [];
  let looked = 0;
  for (const b of built) {
    const row = { id: b.id, models: 0, blocks: 0, walls: 0, worst: 0, at: [0, 0] as [number, number] };
    const look = (what: "models" | "blocks" | "walls", x: number, z: number, off: number) => {
      looked++;
      if (Math.abs(off) <= (what === "walls" ? metres + 2 : metres)) return;
      row[what]++;
      if (Math.abs(off) <= Math.abs(row.worst)) return;
      row.worst = Math.round(off * 10) / 10;
      row.at = [x, z];
    };
    b.models.forEach(({ dynamic, position: p }, i) => dynamic || look("models", p.x, p.z, (p.y - b.modelOff[i] - groundAt(p.x, p.z)) / METER));
    b.blocks.forEach((k, i) => look("blocks", k.x, k.z, (k.y - b.blockOff[i] - groundAt(k.x, k.z)) / METER));
    if (b.wall) {
      const { anchors, applied } = b.wall.relief;
      const [cx, y0, cz] = b.wall.origin;
      for (let i = 0; i < applied.length; i++) {
        const x = cx + anchors[i * 3] * METER;
        const z = cz + anchors[i * 3 + 1] * METER;
        look("walls", x, z, applied[i] - ((groundAt(x, z) - y0) / METER - anchors[i * 3 + 2]));
      }
    }
    if (row.models || row.blocks || row.walls) rows.push(row);
  }
  const sum = (what: "models" | "blocks" | "walls") => rows.reduce((n, r) => n + r[what], 0);
  return { looked, models: sum("models"), blocks: sum("blocks"), walls: sum("walls"), towns: rows.sort((a, b) => Math.abs(b.worst) - Math.abs(a.worst)) };
}

/**
 * A town's crowd watched for `seconds` (every half second): how many walk
 * and how fast, how close they come to each other, how far their feet are
 * from the CPU's surface, how far a group keeps from its leader and how many
 * trips begin, to compare the GPU's stepping with the CPU's (`?gente=cpu`)
 * by their statistics.
 */
export async function watchCrowd(b: Built & { crowd: NonNullable<Built["crowd"]> }, mode: "gpu" | "cpu", seconds: number) {
  const brain = b.crowd.brain;
  const p = brain.people;
  const leaders = p.inst;
  const N = leaders.length;
  const trips0 = brain.trips();
  let last = leaders.map((i) => [i.position.x, i.position.z]);
  const speeds: number[] = [];
  const nearest: number[] = [];
  const feet: number[] = [];
  const groups: number[] = [];
  let walking = 0;
  let samples = 0;
  let close = 0;
  const t0 = performance.now();
  while (performance.now() - t0 < seconds * 1000) {
    await new Promise((r) => setTimeout(r, 500));
    samples++;
    const now = leaders.map((i) => [i.position.x, i.position.z]);
    for (let k = 0; k < N; k++) {
      const d = Math.hypot(now[k][0] - last[k][0], now[k][1] - last[k][1]) / METER;
      if (d > 0.05) {
        walking++;
        speeds.push(d / 0.5);
      }
      let best = Infinity;
      for (let j = 0; j < N; j++) if (j !== k) best = Math.min(best, Math.hypot(now[k][0] - now[j][0], now[k][1] - now[j][1]));
      nearest.push(best / METER);
      if (best < 0.4 * METER) close++;
      for (let m = p.memberStart[k]; m < p.memberStart[k + 1]; m++) groups.push(Math.hypot(p.memberInst[m].position.x - now[k][0], p.memberInst[m].position.z - now[k][1]) / METER);
    }
    for (const inst of b.crowd.all) feet.push(Math.abs(inst.position.y - b.surfaceAt(inst.position.x, inst.position.z)) / METER);
    last = now;
  }
  const q = (a: number[], f: number) => {
    if (!a.length) return null;
    const s = a.slice().sort((x, y) => x - y);
    return Math.round(s[Math.min(s.length - 1, Math.floor(f * s.length))] * 1000) / 1000;
  };
  const mean = (a: number[]) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 1000) / 1000 : null);
  return {
    mode,
    people: N,
    members: p.memberStart[N],
    seconds,
    tripsPerMinute: Math.round(((brain.trips() - trips0) / seconds) * 60 * 10) / 10,
    walkingShare: Math.round((walking / Math.max(1, samples * N)) * 1000) / 1000,
    speed: { mean: mean(speeds), p10: q(speeds, 0.1), p50: q(speeds, 0.5), p90: q(speeds, 0.9) },
    nearest: { p10: q(nearest, 0.1), p50: q(nearest, 0.5) },
    closerThan40cm: Math.round((close / Math.max(1, samples)) * 10) / 10,
    feet: { mean: mean(feet), p99: q(feet, 0.99), max: q(feet, 1) },
    groupFromLeader: { mean: mean(groups), p90: q(groups, 0.9) },
  };
}
