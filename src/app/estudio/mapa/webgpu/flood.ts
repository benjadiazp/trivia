// The Flood's own materials (flood.ts): the sheet of water that covers the
// land, the ark's wood and pitch, the springs that burst up, the rainbow.
//
// The sheet is not a new sea level: raising the sea would move every shore,
// river and lake. It is one more surface with the sea's waves (water.ts's
// clipmap and wave field), its colours and its sky, and without what the sea
// does at a shore: no copy of the frame for the seabed (the sea's dearest
// part), no breakers, no wash. Flood water carries the land's earth: nothing
// shows through it, so it writes its depth and the land under it is simply
// hidden. Only where the ground is about to come through (`bed`, a small
// picture of its height round the story) does it thin out to an edge.
import * as THREE from "three/webgpu";
import { Discard, Fn, If, abs, attribute, cameraPosition, clamp, cross, dot, exp, exp2, float, fract, fwidth, length, max, min, mix, normalize, positionLocal, pow, reflect, round, select, sin, smoothstep, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4, vertexColor } from "three/tsl";
import { METER } from "../units";
import { flood } from "../floodState";
import { noise, skyAt, u, type N } from "./common";
import { withGi } from "./gi";
import { GRID, RINGS, SKIRT, clipmapGeometry } from "./water";
import type { WaveField } from "./waterWaves";

/** 1 under `a`, 0 over `b` (WGSL leaves a smoothstep with its edges the wrong way round undefined). */
const under = (a: N | number, b: N | number, x: N): N => (smoothstep(a, b, x) as N).oneMinus();

/** Samples across the picture of the ground. */
const BED = 128;

function sheetOf(waves: WaveField) {
  const originsArr = Array.from({ length: RINGS }, () => new THREE.Vector2());
  const cellU = uniform(1);
  const origins = uniformArray(originsArr, "vec2") as N;
  // The camera from the mesh's origin (y above the water).
  const cam: N = uniform(new THREE.Vector3());
  const origin: N = uniform(new THREE.Vector3());
  // x0, z0, size (world units), and whether there is one.
  const bedBox: N = uniform(new THREE.Vector4(0, 0, 1, 0));
  // The water's height over the picture's zero, metres.
  const over: N = uniform(0);
  /** How much earth it carries, 0-1; how rough the wind makes it seem, 0-1. */
  const silt: N = uniform(0);
  const storm: N = uniform(0);

  const bedData = new Uint16Array(BED * BED);
  let bedTex = new THREE.DataTexture(bedData, BED, BED, THREE.RedFormat, THREE.HalfFloatType);
  bedTex.magFilter = bedTex.minFilter = THREE.LinearFilter;
  bedTex.needsUpdate = true;
  const bedNodes: N[] = [];
  /** The water's depth at a world x, z (metres; far from the picture, deep). */
  const depthAt = (w: N): N => {
    const q: N = w.sub(bedBox.xy).div(bedBox.z);
    const node: N = (texture(bedTex, q.clamp(0.004, 0.996)) as N).level(0);
    bedNodes.push(node);
    const inside: N = select(q.x.greaterThan(0).and(q.x.lessThan(1)).and(q.y.greaterThan(0)).and(q.y.lessThan(1)), bedBox.w, 0);
    return mix(float(1000), over.sub(node.r), inside);
  };

  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: true, fog: true });
  const g: N = attribute("position");
  const ring: N = g.y;
  const cell: N = cellU.mul(exp2(ring));
  const r: N = max(abs(g.x), abs(g.z)).div(GRID / 2);
  const last: N = ring.greaterThan(RINGS - 1.5);
  const morph: N = smoothstep(0.7, 0.92, r).mul(select(last, 0, 1));
  const grid: N = g.xz.sub(fract(g.xz.mul(0.5)).mul(2).mul(morph));
  const skirt: N = select(last.and(r.greaterThan(0.999)), SKIRT, 1);
  const flat: N = origins.element(ring).add(grid.mul(cell).mul(skirt));
  const vFlat: N = varying(flat, "vFloodFlat");
  const far: N = length(vec3(flat.x.sub(cam.x), cam.y, flat.y.sub(cam.z))).div(METER);
  // Waves die down over ground they would show through.
  const still: N = smoothstep(0.2, 5, depthAt(flat.add(origin.xz)));
  const disp: N = waves.displacement(flat.div(METER), far).mul(still);
  const vHeight: N = varying(disp.y, "vFloodHeight");
  m.positionNode = vec3(flat.x, 0, flat.y).add(disp.mul(METER));

  m.colorNode = Fn(() => {
    const ringF: N = round(varying(ring, "vFloodRing"));
    const p: N = vFlat;
    If(ringF.greaterThan(0.5), () => {
      const q: N = abs(p.sub(origins.element(ringF.sub(1))));
      const half: N = cellU.mul(exp2(ringF.sub(1))).mul(GRID / 2);
      If(q.x.lessThan(half).and(q.y.lessThan(half)), () => {
        Discard();
      });
    });
    const w: N = p.add(origin.xz);
    const pm: N = p.div(METER);
    const px: N = max(length(fwidth(p)), 1e-9).div(METER);
    const depth: N = depthAt(w).add(vHeight).toVar();
    const surf = waves.surface(pm, px);
    // Seen from high up a wave is less than a pixel: the sea there is streaks
    // and patches laid along the wind, as in water.ts, but only two of them.
    const farK: N = smoothstep(2, 16, px);
    const km: N = w.div(METER * 1000);
    const drift: N = u.time.mul(0.004);
    const streaks: N = noise(vec2(km.x.mul(1.3).add(km.y.mul(0.5)).sub(drift), km.y.mul(4.2).sub(km.x.mul(1.6))))
      .mul(0.6)
      .add(noise(vec2(km.x.mul(3.7).sub(drift.mul(1.7)), km.y.mul(9))).mul(0.4));
    const slope: N = surf.slope.mul(still.mul(0.8).add(0.2));
    const nrm: N = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));
    const view: N = normalize(cam.sub(vec3(p.x, 0, p.y)));
    const cosV: N = clamp(dot(nrm, view), 0, 1);
    // A rough sea never mirrors the whole sky at a low angle (water.ts, Bruneton's mean).
    const spread: N = min(surf.variance.add(storm.mul(0.05)).add(0.004), 0.12).sqrt();
    const fres: N = float(0.02).add(float(0.98).mul(pow(float(1).sub(cosV), exp(spread.mul(-2.69)).mul(5))).div(pow(spread, 1.5).mul(22.7).add(1)));
    const rough: N = clamp(surf.variance.mul(3).add(0.04).add(storm.mul(0.1)).mul(mix(float(1), streaks.mul(-1).add(1.55), farK)), 0.04, 0.6);
    const R: N = reflect(view.negate(), nrm);
    const sky: N = skyAt(vec3(R.x, abs(R.y), R.z), rough.mul(6));
    const lightK: N = clamp(u.sunDirection.y.mul(1.5).add(0.25), 0.05, 1);
    const own: N = mix(vec3(0.017, 0.088, 0.15), vec3(0.125, 0.098, 0.064), silt);
    const scatter: N = own.mul(mix(float(1), streaks.mul(0.5).add(0.74), farK)).mul(u.sunColor).mul(lightK).mul(u.tint);
    const col: N = mix(scatter, sky, fres).toVar();
    // Light through the crests, toward the sun.
    const back: N = pow(clamp(dot(vec2(view.x.negate(), view.z.negate()), normalize(u.sunDirection.xz)), 0, 1), 3);
    const crest: N = smoothstep(0, max(waves.height.mul(0.35), 0.05), vHeight);
    col.addAssign(mix(vec3(0.03, 0.18, 0.16), vec3(0.12, 0.09, 0.05), silt).mul(u.sunColor).mul(crest).mul(back.mul(0.8).add(0.2)).mul(fres.oneMinus()).mul(lightK).mul(0.5).mul(u.tint));
    // The sun's glitter, as rough as the waves.
    const nh: N = clamp(dot(nrm, normalize(u.sunDirection.add(view))), 0.001, 1);
    const m2: N = rough.mul(rough).add(0.0015);
    const tan2: N = float(1).sub(nh.mul(nh)).div(nh.mul(nh));
    const beck: N = exp(tan2.negate().div(m2)).div(m2.mul(3.14159).mul(pow(nh, 4)));
    col.addAssign(u.sunColor.mul(beck).mul(fres).mul(mix(float(0.25), float(0.6), farK)).mul(smoothstep(-0.02, 0.05, u.sunDirection.y)).mul(storm.oneMinus()));
    // Whitecaps, and the scum that floats at the water's edge on the land.
    const fn: N = noise(pm.mul(0.35)).mul(0.55).add(noise(vec2(pm.x.mul(1.36).sub(pm.y.mul(1.02)), pm.x.mul(1.02).add(pm.y.mul(1.36))).add(u.time.mul(0.05))).mul(0.45));
    const edge: N = smoothstep(0.02, 0.08, depth).mul(under(0.12, 0.4, depth));
    const amount: N = max(surf.foam, edge.mul(mix(float(0.42), float(0.2), silt)));
    const foam: N = smoothstep(amount.oneMinus(), amount.oneMinus().add(0.35), fn.add(amount.mul(0.35)));
    const foamK: N = mix(foam, amount.mul(0.55), smoothstep(0.3, 3, px));
    const foamC: N = mix(vec3(0.9, 0.94, 0.95), vec3(0.72, 0.66, 0.54), silt).mul(u.sunColor.mul(lightK).mul(0.8).add(0.2)).mul(u.tint);
    col.assign(mix(col, foamC, clamp(foamK, 0, 1).mul(0.88)));
    return vec4(col, smoothstep(0, mix(float(0.35), float(3), smoothstep(1, 10, px)), depth));
  })();

  const mesh = new THREE.Mesh(clipmapGeometry(), m);
  mesh.name = "flood-sheet";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.visible = false;
  let bedY = 0;
  return {
    mesh,
    silt,
    storm,
    /** Lays it under the camera at the Flood's level (the same origin as the waves': water.ts update). */
    frame(camera: THREE.PerspectiveCamera) {
      mesh.visible = flood.level !== null;
      if (flood.level === null) return;
      const y = flood.level;
      const { x, z } = camera.position;
      const [ox, oz] = [Math.round(x * 2) / 2, Math.round(z * 2) / 2];
      const h = Math.max(2, Math.abs(camera.position.y - y) / METER);
      const c = Math.pow(2, Math.floor(Math.log2(h / 48))) * METER;
      mesh.position.set(ox, y, oz);
      mesh.updateMatrixWorld();
      origin.value.set(ox, y, oz);
      cellU.value = c;
      for (let i = 0; i < RINGS; i++) {
        const s = c * Math.pow(2, i) * 2;
        originsArr[i].set(Math.floor(x / s) * s - ox, Math.floor(z / s) * s - oz);
      }
      cam.value.set(x - ox, camera.position.y - y, z - oz);
      over.value = (y - bedY) / METER;
    },
    /** Takes the picture of the ground round x, z, `metres` across (null: deep water everywhere). `heightAt`: world heights. */
    *ground(at: { x: number; z: number; metres: number; heightAt: (x: number, z: number) => number } | null) {
      if (!at) {
        bedBox.value.w = 0;
        return;
      }
      const size = at.metres * METER;
      const [x0, z0] = [at.x - size / 2, at.z - size / 2];
      // Until the entire picture is ready the water is deep. Keep all
      // heights relative to the same datum even if the map's relief moves.
      bedBox.value.w = 0;
      const base = at.heightAt(at.x, at.z);
      const data = new Uint16Array(BED * BED);
      for (let j = 0; j < BED; j++) {
        if (j % 8 === 0) yield;
        for (let i = 0; i < BED; i++) {
          const wx = x0 + ((i + 0.5) / BED) * size;
          const wz = z0 + ((j + 0.5) / BED) * size;
          data[j * BED + i] = THREE.DataUtils.toHalfFloat(Math.max(-60000, Math.min(60000, (at.heightAt(wx, wz) - base) / METER)));
        }
      }
      bedY = base;
      // (A new texture each time: rewriting one in place doesn't reach the GPU here, water.ts.)
      const next = new THREE.DataTexture(data, BED, BED, THREE.RedFormat, THREE.HalfFloatType);
      next.magFilter = next.minFilter = THREE.LinearFilter;
      next.needsUpdate = true;
      for (const n of bedNodes) n.value = next;
      bedTex.dispose();
      bedTex = next;
      bedBox.value.set(x0, z0, size, 1);
    },
    moveBed(y: number) {
      bedY = y;
    },
    dispose() {
      mesh.geometry.dispose();
      m.dispose();
      bedTex.dispose();
    },
  };
}

/**
 * The ark's wood: courses of planks along it, their joints, the grain, then
 * the pitch over them. `built`: how high the planking has come (metres),
 * `roof` how far the roof has (0-1 along it), `pitch` how far the pitch (0-1
 * along it, from the far end); `all` pitched throughout (its door).
 */
function arkMaterial(state: { built: N; roof: N; pitch: N }, all = false) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, envMapIntensity: 0.55 });
  const p: N = positionLocal;
  const part: N = varying(attribute("aPart", "float"), "vArkPart");
  // Which way the face looks, from its own edges (flat boxes): x along a side, z along an end.
  const n: N = varying(attribute("normal", "vec3"), "vArkNormal");
  const flatTop: N = smoothstep(0.7, 0.9, abs(n.y));
  const along: N = mix(p.x, p.z, smoothstep(0.6, 0.8, abs(n.x)));
  // Courses up a wall; across a roof or a deck.
  const up: N = mix(p.y, p.z, flatTop);
  const COURSE = 0.46;
  const row: N = up.div(COURSE).floor();
  const inRow: N = fract(up.div(COURSE));
  const shifted: N = along.add(fract(sin(row.mul(12.9)).mul(4375.5)).mul(7.3));
  const plank: N = shifted.div(7.3).floor();
  const inPlank: N = fract(shifted.div(7.3));
  const tone: N = fract(sin(row.mul(78.2).add(plank.mul(37.7))).mul(4358.5));
  const px: N = max(length(fwidth(p)), 1e-4);
  const close: N = under(0.06, 0.35, px);
  const seam: N = smoothstep(0, 0.07, min(inRow, inRow.oneMinus())).oneMinus();
  const butt: N = smoothstep(0, 0.005, min(inPlank, inPlank.oneMinus())).oneMinus();
  const joint: N = max(seam, butt).mul(close);
  const grain: N = noise(vec2(along.mul(1.7).add(tone.mul(40)), up.mul(26))).mul(0.6).add(noise(vec2(along.mul(6), up.mul(70)).add(tone.mul(9))).mul(0.4)).sub(0.5).mul(close);
  const wood: N = vertexColor().rgb.mul(tone.mul(0.34).add(0.8)).mul(grain.mul(0.4).add(1)).mul(joint.mul(0.6).oneMinus());
  // The pitch: laid by hand, thicker in places, running down from the seams; its edge ragged.
  const blot: N = noise(vec2(p.x.mul(0.5).add(p.z), p.y.mul(0.8))).mul(0.5).add(noise(vec2(p.x.mul(1.9).add(p.z.mul(2)), p.y.mul(0.9)).add(5)).mul(0.5));
  const front: N = state.pitch.mul(149).sub(74.5);
  const reach: N = all ? smoothstep(0.02, 0.2, state.pitch) : smoothstep(-2.2, 2.2, front.sub(p.x).add(blot.sub(0.5).mul(12)));
  const coat: N = reach.mul(blot.mul(0.12).add(0.93)).clamp(0, 1);
  const black: N = mix(vec3(0.017, 0.013, 0.0105), vec3(0.05, 0.037, 0.027), tone.mul(0.55).add(grain.mul(0.7)).add(0.15).clamp(0, 1)).mul(joint.mul(0.55).oneMinus());
  m.colorNode = Fn(() => {
    // The planking comes up course by course, further along in some bays than in others.
    If(part.greaterThan(0.5).and(part.lessThan(1.5)), () => {
      const bay: N = p.x.add(p.z).div(8.8).floor();
      const top: N = state.built.add(fract(sin(bay.mul(91.7)).mul(437.5)).mul(2.4)).sub(2.4);
      If(row.mul(COURSE).greaterThan(top).and(state.built.lessThan(15)), () => {
        Discard();
      });
    });
    If(part.greaterThan(1.5).and(p.x.add(67.5).div(135).greaterThan(state.roof)), () => {
      Discard();
    });
    return vec4(mix(wood, black, coat) as N, 1);
  })();
  m.roughnessNode = mix(float(0.92), mix(float(0.38), float(0.62), blot), coat);
  return withGi(m) as THREE.Material;
}

/**
 * The summit's ground (floodRange.ts): mud on what lies level, rock where it
 * is steep, both darker while wet. `dry` 0-1: from just out of the water to
 * the day they come out, with the first green on it.
 */
function rangeMaterial(dry: N) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.5 });
  const p: N = positionLocal;
  const n: N = varying(attribute("normal", "vec3"), "vRangeNormal");
  const px: N = max(length(fwidth(p.xz)), 1e-3);
  /** Noise that goes flat before it is finer than a pixel. */
  const at = (q: N, size: number): N => mix(noise(q.div(size)), float(0.5), smoothstep(0.2, 0.9, px.div(size)));
  const wide: N = at(p.xz, 46);
  const mid: N = at(p.xz.add(p.y.mul(0.25)), 9);
  const near: N = at(p.xz.add(p.y.mul(0.3)).add(31), 2.1);
  const grit: N = at(p.xz.add(p.y.mul(1.3)), 0.32);
  const beds: N = at(vec2(p.y.add(wide.mul(6)).mul(3), p.x.add(p.z).mul(0.12)), 5);
  const face: N = normalize(n).y.oneMinus();
  const steep: N = smoothstep(0.035, 0.21, face.add(mid.sub(0.5).mul(0.21)).add(near.sub(0.5).mul(0.11)));
  const mud: N = mix(vec3(0.2, 0.148, 0.095), vec3(0.3, 0.232, 0.155), wide.mul(0.6).add(mid.mul(0.4)));
  const rock: N = mix(vec3(0.15, 0.137, 0.122), vec3(0.34, 0.316, 0.282), beds.mul(0.55).add(mid.mul(0.45)));
  const k: N = near.sub(0.5).mul(0.4).add(grit.sub(0.5).mul(0.46)).add(1);
  const green: N = smoothstep(0.5, 0.72, mid.mul(0.45).add(near.mul(0.3)).add(grit.mul(0.25)).add(wide.mul(0.18)).sub(0.03)).mul(steep.oneMinus()).mul(dry);
  // Dark seams between the beds remain visible on the long crane shot.
  const seam: N = smoothstep(0.42, 0.49, beds).mul(under(0.49, 0.56, beds)).mul(steep);
  const ground: N = mix(mix(mud, rock, steep).mul(k).mul(seam.mul(0.38).oneMinus()), vec3(0.105, 0.135, 0.045).mul(k), green.mul(0.75));
  m.colorNode = vec4(ground.mul(mix(float(0.55), float(1), dry)) as N, 1);
  m.roughnessNode = mix(float(0.62), float(0.96), dry);
  return withGi(m) as THREE.Material;
}

/** A spring bursting out of the ground: a card of white water thrown up, falling back at its edges. `force` 0-1. */
function springMaterial(force: N) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
  const q: N = uv();
  const seed: N = varying(attribute("aSeed", "float"), "vSpringSeed");
  const x: N = q.x.sub(0.5).mul(2);
  const y: N = q.y;
  const t: N = u.time;
  // Up in the middle, down at the sides.
  const rise: N = noise(vec2(x.mul(5).add(seed.mul(9)), y.mul(3.2).sub(t.mul(3.1)))).mul(0.55).add(noise(vec2(x.mul(11).add(seed.mul(3)), y.mul(7).sub(t.mul(4.6)))).mul(0.45));
  const fall: N = noise(vec2(x.mul(9).sub(seed), y.mul(3).add(t.mul(2.4)))).mul(0.6).add(noise(vec2(x.mul(19), y.mul(6).add(t.mul(3.3)))).mul(0.4));
  const wide: N = mix(float(0.2), float(0.72), pow(y, 1.5));
  // A column torn at its edges, out of a heap of foam where it breaks the ground.
  const heap: N = under(0.01, 0.12, y.add(x.mul(x).mul(0.5))).mul(under(0.2, 0.5, abs(x)));
  const core: N = under(wide.mul(0.25), wide.mul(rise.mul(0.9).add(0.55)), abs(x));
  const crown: N = under(0.42, 0.98, y.add(rise.sub(0.5).mul(0.95)).add(abs(x).mul(0.2)));
  const body: N = mix(rise, fall, smoothstep(0.35, 0.8, abs(x).div(wide.add(0.01))));
  const a: N = core.mul(crown).mul(smoothstep(0.24, 0.6, body.add(core.mul(0.22)))).add(heap.mul(fall.mul(0.6).add(0.5))).min(1).mul(smoothstep(0, 0.1, force));
  const lit: N = u.sunColor.mul(clamp(u.sunDirection.y.mul(1.5).add(0.25), 0.05, 1)).mul(0.62).add(0.16).mul(u.tint);
  m.colorNode = vec4(mix(vec3(0.36, 0.38, 0.38), vec3(0.74, 0.8, 0.83), smoothstep(0.35, 0.8, body)).mul(lit), a.mul(0.9));
  return m as THREE.Material;
}

/**
 * The rainbow: a band 42° round the point opposite the sun, red outside, the
 * sky a little brighter within it, and a second one, faint and the other way
 * round, at 51°. Light added over what is drawn, at the end of the air: the
 * hills stand before it. Laid round the eye by the shader, so it never moves.
 */
function rainbowOf() {
  const strength: N = uniform(0);
  const axis: N = uniform(new THREE.Vector3(1, 0, 0));
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const sideU: N = uniform(side);
  const upU: N = uniform(up);
  /** How far (world units). */
  const reach: N = uniform(4);
  const SEG = 160;
  const RINGS_ = 2;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= SEG; i++) for (let k = 0; k < RINGS_; k++) pos.push((i / SEG) * Math.PI * 2, k, 0);
  for (let i = 0; i < SEG; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
  const at: N = attribute("position", "vec3");
  const [FROM, TO] = [30, 54];
  const deg: N = mix(float(FROM), float(TO), at.y);
  const rad: N = deg.mul(Math.PI / 180);
  const dir: N = axis.mul(rad.cos()).add(sideU.mul(at.x.cos()).add(upU.mul(at.x.sin())).mul(rad.sin()));
  m.positionNode = cameraPosition.add(dir.mul(reach));
  const d: N = varying(deg, "vBowDeg");
  const vDir: N = varying(dir, "vBowDir");
  const bump = (mid: number, w: number): N => { const q: N = d.sub(mid).div(w); return exp(q.mul(q).negate()); };
  const first: N = vec3(1, 0.1, 0.06).mul(bump(42.1, 0.42)).add(vec3(1, 0.62, 0.06).mul(bump(41.55, 0.36))).add(vec3(0.16, 0.95, 0.2).mul(bump(40.95, 0.4))).add(vec3(0.08, 0.42, 1).mul(bump(40.35, 0.4))).add(vec3(0.5, 0.12, 0.95).mul(bump(39.75, 0.45)));
  const second: N = vec3(1, 0.12, 0.08).mul(bump(50.3, 0.6)).add(vec3(0.3, 0.8, 0.2).mul(bump(51.4, 0.6))).add(vec3(0.2, 0.3, 1).mul(bump(52.5, 0.7))).mul(0.2);
  const within: N = vec3(0.8, 0.86, 0.95).mul(under(40, 42, d)).mul(smoothstep(30, 39.5, d)).mul(0.05);
  // Fainter near the ground, and where the rain it stands in is thinner.
  const low: N = smoothstep(-0.05, 0.12, vDir.y);
  const veil: N = noise(vDir.xz.mul(9).add(vDir.y.mul(5))).mul(0.35).add(0.78);
  m.colorNode = vec4(first.add(second).add(within).mul(low).mul(veil).mul(strength), 1);
  // Light in the air, not a lamp: the bloom leaves it alone (post.ts GlowMask).
  m.userData.glow = 0;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "flood-rainbow";
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.visible = false;
  return {
    mesh,
    /** `k` 0-1 of it, with the sun where it is (its direction). */
    set(k: number, sun: THREE.Vector3, distance: number) {
      mesh.visible = k > 0.002;
      strength.value = k;
      axis.value.copy(sun).negate().normalize();
      side.set(-axis.value.z, 0, axis.value.x).normalize();
      up.crossVectors(side, axis.value).normalize();
      reach.value = distance;
    },
    dispose() {
      g.dispose();
      m.dispose();
    },
  };
}

/**
 * The downpour near the eye. The map's rain (weather.ts) is drops a pixel wide,
 * right for a shower and lost on a TV against a grey sky; the Flood's is seen
 * as rods of water, over the map's own. `amount` 0-1.
 */
function downpourOf() {
  const COUNT = 4600;
  const [BOX, HIGH] = [64, 30];
  const amount: N = uniform(0);
  const seeds = new Float32Array(COUNT * 16);
  const index: number[] = [];
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < COUNT; i++) {
    const r = [rnd(), rnd(), rnd(), rnd()];
    for (let v = 0; v < 4; v++) seeds.set(r, (i * 4 + v) * 4);
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  }
  const corners = new Float32Array(COUNT * 8).map((_, i) => (i % 2 ? (i >> 1) & 1 : (i >> 2) & 1));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(COUNT * 12), 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  g.setAttribute("aCorner", new THREE.BufferAttribute(corners, 2));
  g.setIndex(index);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const seed: N = attribute("aSeed", "vec4");
  const corner: N = attribute("aCorner", "vec2");
  // Near the ark a world coordinate can be coarser than the width
  // of a drop. Centre the mesh on the eye and wrap only the seed offset.
  const cam: N = uniform(new THREE.Vector3());
  const shown: N = varying(float(0), "vPour");
  const c: N = varying(corner, "vPourAt");
  m.positionNode = Fn(() => {
    const speed: N = seed.w.mul(4).add(15);
    const turn = (v: N, box: number): N => fract(v.div(box)).sub(0.5).mul(box);
    const rel: N = vec3(turn(seed.x.mul(BOX).add(u.time.mul(3)).sub(cam.x), BOX), turn(seed.y.mul(HIGH).sub(u.time.mul(speed)).sub(cam.y), HIGH), turn(seed.z.mul(BOX).add(u.time.mul(1.2)).sub(cam.z), BOX));
    const fallsTo: N = normalize(vec3(3, speed.negate(), 1.2));
    const far: N = length(rel);
    const wide: N = max(float(0.011), far.mul(0.0017));
    const across: N = normalize(cross(fallsTo, rel.add(vec3(0.001))));
    shown.assign(smoothstep(2.5, 6, far).mul(under(22, 32, far)).mul(smoothstep(seed.w.mul(0.8), seed.w.mul(0.8).add(0.2), amount)));
    const p: N = rel.add(fallsTo.mul(corner.x.sub(0.5).mul(1.7))).add(across.mul(corner.y.sub(0.5).mul(wide)));
    return p.mul(METER);
  })();
  const soft: N = smoothstep(0, 0.4, c.x).mul(under(0.7, 1, c.x)).mul(float(1).sub(abs(c.y.sub(0.5)).mul(2)));
  m.colorNode = vec4(vec3(0.74, 0.78, 0.82).mul(u.tint), soft.mul(shown).mul(0.55));
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "flood-downpour";
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.visible = false;
  return {
    mesh,
    frame(camera: THREE.Camera) {
      if (!mesh.visible) return;
      const p = camera.position;
      mesh.position.copy(p);
      cam.value.set((p.x / METER) % BOX, (p.y / METER) % HIGH, (p.z / METER) % BOX);
    },
    set(k: number) {
      mesh.visible = k > 0.01;
      amount.value = k;
    },
    dispose() {
      g.dispose();
      m.dispose();
    },
  };
}

/** What flood.ts draws with. */
export function floodParts(waves: WaveField) {
  const wood = { built: uniform(20), roof: uniform(1.1), pitch: uniform(1) };
  const force = uniform(0);
  const dry = uniform(1);
  return {
    sheet: sheetOf(waves),
    wood,
    ark: arkMaterial(wood),
    door: arkMaterial(wood, true),
    /** Bare wood: the ramp. */
    plain: arkMaterial({ built: uniform(20), roof: uniform(1.1), pitch: uniform(-9) }),
    range: rangeMaterial(dry),
    dry,
    spring: springMaterial(force),
    force,
    rainbow: rainbowOf(),
    downpour: downpourOf(),
  };
}
export type FloodParts = ReturnType<typeof floodParts>;
