// cities.ts's facade shader, in TSL: boxes
// drawn as houses, walls, towers, gates, stairs, ashlar, brick and footings,
// by what kind each is. Used by the block layers (cities.ts
// createBlockLayer: the symbolic towns) and by the houses' stand-ins past
// the models' last level (webgpu/models.ts).
import * as THREE from "three/webgpu";
import { Fn, If, abs, attribute, cameraPosition, color, dFdx, dFdy, dot, float, floor, fract, fwidth, instanceColor, instanceIndex, length, max, min, mix, normalGeometry, positionGeometry, positionLocal, positionWorld, select, sin, smoothstep, sqrt, step, texture, uniform, varying, vec2, vec3, vec4 } from "three/tsl";
import { MASONRY_ATLAS, MASONRY_INDEX, masonryMaps, onMasonryMaps, startMasonryMaps } from "../masonry";
import { METER } from "../units";
import { withGi } from "./gi";
import type { N } from "./common";

/**
 * The facade's colour: `c` the block's own colour, `p` the point on the
 * block in world units from its foot (unscaled box × size), `n` the box's
 * normal, `size` the block's size, `kind` cities.ts KIND. `pixel`: how much
 * of `p` a pixel spans, worked out before any branch by who calls this inside one.
 */
export const facade = Fn(([c0, p, n, size, kind, pixel]: [N, N, N, N, N, N?]) => {
  const c: N = vec3(c0).toVar();
  // Derivatives before any branch (WGSL takes them only there): assigned here,
  // or three writes them out where they are first used, inside one.
  const px: N = float(0).toVar();
  px.assign(pixel ?? max(length(fwidth(p)), 1e-6));
  If(kind.greaterThan(0.5), () => {
    const h = size.y;
    const top = n.y.greaterThan(0.5);
    const alongZ = abs(n.x).greaterThan(0.5);
    const u = select(alongZ, p.z, p.x);
    const faceW = select(alongZ, size.z, size.x);
    const k = floor(kind.add(0.5));
    If(k.equal(6), () => {
      // Stair steps.
      const st = fract(p.y.div(h.div(9)));
      c.mulAssign(float(1).sub(smoothstep(0.75, 0.95, st).mul(0.25).mul(float(1).sub(smoothstep(h.div(40), h.div(12), px)))));
    })
      .ElseIf(top, () => {
        // The flat roof: a lighter parapet round the edge, beaten earth
        // inside, and the hatch down into the house.
        const edge = min(size.x.mul(0.5).sub(abs(p.x)), size.z.mul(0.5).sub(abs(p.z)));
        const rim = min(size.x, size.z).mul(0.09);
        const fine = float(1).sub(smoothstep(rim.mul(0.3), rim.mul(1.2), px));
        c.mulAssign(mix(1, select(edge.lessThan(rim), float(1.08), float(0.86)), fine));
        If(k.equal(1).or(k.equal(7)), () => {
          const hatch: N = abs(p.xz.sub(vec2(size.x.mul(0.22), size.z.mul(-0.18))));
          const hs = min(size.x, size.z).mul(0.09);
          c.assign(mix(c, vec3(0.12, 0.09, 0.07), step(max(hatch.x, hatch.y), hs).mul(fine)));
        });
      })
      .ElseIf(abs(n.y).lessThan(0.5), () => {
        // Masonry: stone courses with staggered joints, or small mud bricks.
        const course = select(k.equal(8), float(0.000055), select(k.equal(7), h.div(14), select(k.equal(5), h.div(12), select(k.equal(1), h.div(7), h.div(10)))));
        const blockW = course.mul(select(k.equal(7), float(2.2), select(k.equal(5), float(3), select(k.equal(8), float(2), float(1.8)))));
        const row = floor(p.y.div(course));
        const fy = fract(p.y.div(course));
        const bx = u.div(blockW).add(row.mul(0.5));
        const fx = fract(bx);
        const fine = float(1).sub(smoothstep(course.mul(0.12), course.mul(0.45), px));
        const joint = max(float(1).sub(smoothstep(0, 0.1, min(fy, fy.oneMinus()))), float(1).sub(smoothstep(0, 0.06, min(fx, fx.oneMinus()))));
        const r = fract(sin(dot(vec2(row, floor(bx)), vec2(12.9898, 78.233))).mul(43758.5453));
        c.mulAssign(r.sub(0.5).mul(0.14).sub(joint.mul(0.2)).mul(fine).add(1));
        // Walls: a sloping base of larger stones; the top course lighter.
        If(k.equal(2).or(k.equal(3)).or(k.equal(7)).and(p.y.lessThan(h.mul(0.28))), () => {
          c.mulAssign(mix(1, 0.9, fine));
        });
        const big = float(1).sub(smoothstep(h.mul(0.03), h.mul(0.12), px));
        If(p.y.greaterThan(h.mul(0.9)), () => {
          c.mulAssign(mix(1, 1.07, big));
        });
        If(k.equal(1).or(k.equal(7)), () => {
          // The door on the front, with a lintel; small high windows.
          const front = n.z.greaterThan(0.5);
          const dw = faceW.mul(0.1);
          const du = abs(u.add(faceW.mul(0.18)));
          If(front.and(du.lessThan(dw)).and(p.y.lessThan(h.mul(0.52))), () => {
            c.assign(mix(c, vec3(0.33, 0.21, 0.12).mul(step(0.5, fract(u.div(dw.mul(0.5)))).mul(0.15).add(0.85)), big));
          });
          If(front.and(du.lessThan(dw.mul(1.5))).and(abs(p.y.sub(h.mul(0.56))).lessThan(h.mul(0.04))), () => {
            c.assign(mix(c, c.mul(1.15), big));
          });
          const wu = min(abs(u.sub(faceW.mul(0.25))), abs(u.add(faceW.mul(select(front, float(0.6), float(0.2))))));
          If(wu.lessThan(faceW.mul(0.045)).and(abs(p.y.sub(h.mul(0.72))).lessThan(h.mul(0.07))), () => {
            c.assign(mix(c, vec3(0.1, 0.08, 0.06), big));
          });
        });
        If(k.equal(3), () => {
          // Narrow arrow slits in the towers.
          If(abs(u).lessThan(faceW.mul(0.035)).and(abs(p.y.sub(h.mul(0.7))).lessThan(h.mul(0.08))), () => {
            c.assign(mix(c, vec3(0.1, 0.08, 0.06), big));
          });
        });
        If(k.equal(4).and(alongZ.not()), () => {
          // The gate's passage, with its wooden doors.
          const gw = faceW.mul(0.16);
          const arch = h.mul(0.5).add(sqrt(max(0, gw.mul(gw).sub(u.mul(u)))).mul(0.6));
          If(abs(u).lessThan(gw).and(p.y.lessThan(arch)), () => {
            c.assign(mix(c, vec3(0.28, 0.18, 0.1).mul(step(0.5, fract(u.div(gw.mul(0.25)))).mul(0.2).add(0.8)), big));
          });
        });
      });
  });
  return c;
});

/** Trodden earth on a terrace, as on a yard's floor (townYards.ts). */
const EARTH = "#a5845f";

/** The symbolic towns: nothing of them nearer the camera than the first, all of them past the second (world units: 20 and 40 km). */
const SYMBOLS_FROM = 2;
const SYMBOLS_WHOLE = 4;

/**
 * The block layers' material (cities.ts createBlockLayer): copies of a
 * shape, each with its own colour (instance colour), kind (`aKind`) and
 * size (`aSize`, as its instance matrix scales it). The symbolic towns' also
 * have the ground's height under them (`aGround`); `userData.relief` is the
 * relief's uniform.
 */
export function blockNodeMaterial(stone = false) {
  // `stone`: the real-size towns. Lit by the same light as the houses (the
  // sky's reflections, the land's bounced light): with the plain material the
  // footings in the shade were almost black under pale houses.
  const m = stone ? new THREE.MeshStandardNodeMaterial({ color: "#ffffff", roughness: 0.92, metalness: 0, envMapIntensity: 0.45 }) : new THREE.MeshLambertNodeMaterial({ color: "#ffffff" });
  const size: N = attribute("aSize", "vec3");
  const kind: N = attribute("aKind", "float");
  const p: N = varying(positionGeometry.mul(size));
  const n: N = varying(normalGeometry);
  const s: N = varying(size);
  const k: N = varying(kind);
  // The node material multiplies by the instance colour after: divided out
  // here, so the facade's own colours (doors, hatches) stay as they are.
  const own: N = max(instanceColor, vec3(1e-3));
  if (!stone) {
    // Each block stands on the ground as the relief draws it now: its matrix
    // leaves the ground's height out (`aGround`, at full relief) and it is
    // added here, so a new relief while zooming is one number and no copy is
    // written again. (three has placed the copy by now: positionLocal.)
    const relief = uniform(1);
    m.userData.relief = relief;
    m.positionNode = positionLocal.add(vec3(0, (attribute("aGround", "float") as N).mul(relief), 0));
    m.colorNode = vec4(facade(own, p, n, s, k).div(own), 1);
    // A symbol, not a town: its houses are ~200 m wide, to be seen from tens
    // of kilometres. Near the camera they were giant boxes standing in a real
    // town's place until it was built. Each block goes at its own distance,
    // so a town thins out rather than going at once.
    const goes = varying(mix(SYMBOLS_FROM, SYMBOLS_WHOLE, fract(sin(float(instanceIndex).mul(12.9898)).mul(43758.5453))));
    m.maskNode = positionWorld.sub(cameraPosition).length().greaterThan(goes);
    return m;
  }
  // Footings and their steps in the masonry's fieldstone (masonry.ts), 2 m a
  // tile as on the houses made in code; their tops in its beaten earth.
  startMasonryMaps();
  const map: N = texture(masonryMaps.a.value);
  onMasonryMaps(() => (map.value = masonryMaps.a.value));
  const { cols, rows, metersPerTile } = MASONRY_ATLAS;
  const scale = vec2(1 / cols, 1 / rows);
  const q = p.div(METER * metersPerTile);
  const an: N = abs(n);
  const flat = an.y.greaterThan(0.5);
  const face: N = select(flat, q.xz, select(an.x.greaterThan(an.z), q.zy, q.xy));
  // Each height of tiles slid along by its own amount (the pictures tile
  // sideways, and end in a joint above and below): the same dark stones stood
  // one over the other every 2 m, and a tall base read as a printed pattern.
  const at: N = select(flat, face, vec2(face.x.add(fract(sin(floor(face.y).mul(78.233).add(s.x.mul(9173))).mul(43758.5453))), face.y));
  const cellOf = (i: number) => vec2(i % cols, Math.floor(i / cols));
  // The Greek and Roman towns' pale stone is dressed (told by its colour, as
  // masonry.ts does: light, and hardly yellow), a yard's wall in the river lands
  // sun-dried brick (tan); the rest fieldstone.
  const dressed = own.r.greaterThan(0.3).and(own.r.sub(own.b).div(own.r).lessThan(0.36));
  const brick = own.r.sub(own.b).div(own.r).greaterThan(0.62);
  const cell = select(flat, cellOf(MASONRY_INDEX.earth), select(dressed, cellOf(MASONRY_INDEX.ashlar), select(brick, cellOf(MASONRY_INDEX.mudbrick), cellOf(MASONRY_INDEX.fieldstone))));
  /** A footing, a yard's wall or a terrace (KIND from footing on), a part of the colour at a time. */
  const built = (dx: N, dy: N, px: N) => {
    // (The gradients of the unwrapped position: no seam where the tile repeats.)
    const tex: N = (map.sample(fract(at).mul(0.98).add(0.01).add(cell).mul(scale)) as N).grad(dx.mul(0.98).mul(scale), dy.mul(0.98).mul(scale)).toVar();
    // Rough stone, darker than the houses' dressed walls; darkest at its foot,
    // against the earth.
    // (Not a yard's floor, all of it at its slab's top.)
    // (Its joints and hollows by the picture's occlusion: without it the
    // courses washed out some metres away.)
    const hollow = select(flat, float(1), tex.b.mul(tex.b));
    const shade = tex.r.mul(1.35).mul(hollow).mul(select(flat, float(1), mix(0.7, 1, smoothstep(0, METER * 1.8, p.y))));
    // A terrace (KIND.terrace): trodden earth behind the top of its wall.
    // (And the rim of a house's footing, which read as a grey slab laid on it.)
    const soil = abs(k.sub(8)).lessThan(0.5).and(flat).or(k.greaterThan(11.5).and(flat).and(p.z.lessThan(s.z.mul(0.5).sub(METER * 0.35))));
    const c: N = vec3(shade)
      .mul(select(k.greaterThan(9.5), float(1.18), float(1)))
      .mul(select(soil, color(EARTH).div(own), vec3(1)))
      .toVar();
    const across = select(an.x.greaterThan(an.z), p.z, p.x);
    // A house's lower storey, dug into the hill (townYards.ts, cities.ts
    // KIND.cellar): small windows under its ceiling, a few metres apart.
    // Under the steepest houses it is two or three storeys, each with its row
    // (fewer on the lower ones): blank, it read as a pillar.
    If(abs(k.sub(10)).lessThan(0.5).and(flat.not()).and(px.lessThan(METER * 0.8)), () => {
      const bay = METER * 2.7;
      const under: N = s.y.sub(METER * 1.05).sub(p.y).div(METER * 2.9);
      const storey: N = max(floor(under.add(0.5)), 0);
      const has = storey.lessThan(0.5).or(p.y.greaterThan(METER * 1.7).and(fract(floor(across.div(bay)).add(storey).mul(0.5)).lessThan(0.25)));
      const off = vec2(abs(fract(across.div(bay)).sub(0.5)).mul(bay), abs(under.sub(storey)).mul(METER * 2.9));
      const edge = max(off.x.sub(METER * 0.3), off.y.sub(METER * 0.36));
      const pane = select(has, float(1).sub(smoothstep(px.negate().mul(0.5), px.mul(0.5), edge)).mul(smoothstep(METER * 0.2, METER * 0.8, px).oneMinus()), float(0));
      c.mulAssign(mix(1, 0.12, pane));
    });
    // A yard's store (KIND.yard, thicker than a wall): its door to the yard and
    // a roof of trodden earth.
    If(abs(k.sub(11)).lessThan(0.5).and(s.z.greaterThan(METER)), () => {
      const doorway = n.z.greaterThan(0.5).and(abs(p.x).lessThan(METER * 0.5)).and(p.y.lessThan(s.y.sub(METER * 0.65)));
      // Its door of planks under a stone lintel, and the ends of the roof's beams
      // over it. (A plain dark hole read as an unfinished shed.)
      const nearBy = smoothstep(METER * 0.05, METER * 0.3, px).oneMinus();
      const plank = fract(p.x.div(METER * 0.24));
      const wood: N = vec3(0.17, 0.1, 0.055).mul(mix(float(1), smoothstep(0.0, 0.12, min(plank, plank.oneMinus())).mul(0.55).add(0.45), nearBy)).mul(smoothstep(METER * 0.02, METER * 0.07, abs(p.y.sub(s.y.mul(0.45)))).mul(0.3).add(0.7)).div(own).toVar();
      const lintel = n.z.greaterThan(0.5).and(abs(p.x).lessThan(METER * 0.75)).and(p.y.greaterThan(s.y.sub(METER * 0.65))).and(p.y.lessThan(s.y.sub(METER * 0.42)));
      const beam = length(vec2(fract(across.div(METER * 0.75)).sub(0.5).mul(METER * 0.75), p.y.sub(s.y.sub(METER * 0.24))));
      const beams = select(flat.not(), smoothstep(METER * 0.06, METER * 0.09, beam).oneMinus(), float(0));
      c.mulAssign(select(flat, vec3(0.86, 0.72, 0.58), vec3(1)).mul(select(lintel, float(1.3), float(1))));
      c.assign(mix(mix(c, wood.mul(1.6), beams), wood, select(doorway, float(1), float(0))));
    });
    return c;
  };
  m.colorNode = Fn(() => {
    // The derivatives before the branches (WGSL takes them only there).
    const dx: N = vec2(0).toVar();
    const dy: N = vec2(0).toVar();
    const px: N = float(0).toVar();
    dx.assign(dFdx(face));
    dy.assign(dFdy(face));
    px.assign(max(length(fwidth(p)), 1e-6));
    const c: N = vec3(1).toVar();
    // One of the two, not both and then a choice: nearly every block of a
    // real town is of the second kind.
    If(k.lessThan(7.5), () => {
      c.assign(facade(own, p, n, s, k, px).div(own));
    }).Else(() => {
      c.assign(built(dx, dy, px));
    });
    return vec4(c, 1);
  })();
  return withGi(m);
}
