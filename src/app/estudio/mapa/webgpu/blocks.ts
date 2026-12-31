// cities.ts's facade shader, in TSL: boxes
// drawn as houses, walls, towers, gates, stairs, ashlar, brick and footings,
// by what kind each is. Used by the block layers (cities.ts
// createBlockLayer: the symbolic towns) and by the houses' stand-ins past
// the models' last level (webgpu/models.ts).
import * as THREE from "three/webgpu";
import { Fn, If, abs, attribute, cameraPosition, color, dFdx, dFdy, dot, float, floor, fract, fwidth, instanceColor, instanceIndex, length, max, min, mix, normalGeometry, positionGeometry, positionLocal, positionWorld, property, select, sin, smoothstep, sqrt, step, texture, uniform, varying, vec2, vec3, vec4 } from "three/tsl";
import { MASONRY_ATLAS, MASONRY_INDEX, masonryMaps, onMasonryMaps, startMasonryMaps } from "../masonry";
import { METER } from "../units";
import { FLOOR, KIND, PITCH, SUNK } from "../cities";
import { withGi } from "./gi";
import { burns, lampByDoor, lampRoom, LIT } from "./lamps";
import { nightWalls, streetSky } from "./streetShade";
import { u, type N } from "./common";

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
/** How high the parapet stands round the roof of a room built on to a house (cities.ts KIND.room). */
const PARAPET = METER * 0.45;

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
  // A ruined room (KIND.ruin, townRuins.ts): how much of its walls is left over its floor, and each corner of them lower by its own amount.
  const ruin: N = kind.greaterThan(KIND.ruin - 0.05);
  const standing: N = kind.add(0.01).fract().sub(0.01).mul(METER * 10);
  const own0: N = fract(sin(positionGeometry.x.sign().mul(12.9898).add(positionGeometry.z.sign().mul(78.233)).add(size.x.mul(91733)).add(size.z.mul(57721))).mul(43758.5453));
  const fallen: N = select(ruin.and(positionGeometry.y.greaterThan(0.95)), own0.mul(-0.85).mul(standing), float(0));
  // The floor inside a "yard" shape's rim: behind a room's parapet, or level with the rim (cities.ts).
  const sunk: N = select(abs(positionGeometry.y.sub(SUNK)).lessThan(0.001), size.y.mul(1 - SUNK).sub(select(ruin, standing, select(kind.greaterThan(14.95), min(size.x, size.z).mul(PITCH), select(kind.greaterThan(12.5), float(PARAPET), float(0))))), fallen);
  const p: N = varying(stone ? positionGeometry.mul(size).add(vec3(0, sunk, 0)) : positionGeometry.mul(size));
  const n: N = varying(normalGeometry);
  // (Flat, the same number all over a copy: blended between a face's corners, the
  // last digits of its size differed from pixel to pixel, and what is drawn from
  // them, as whether a window is shut, came out both ways at once: a speckle.)
  const ofCopy = (v: N): N => (varying(v) as N).setInterpolation(THREE.InterpolationSamplingType.FLAT);
  const s: N = ofCopy(size);
  const k: N = ofCopy(kind);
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
  m.positionNode = positionLocal.add(vec3(0, sunk, 0));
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
  const cell = select(flat, cellOf(MASONRY_INDEX.earth), select(abs(k.sub(13)).lessThan(0.5).or(k.greaterThan(14.95).and(k.lessThan(16.5))), cellOf(MASONRY_INDEX.plaster), select(dressed.and(k.lessThan(12.5)), cellOf(MASONRY_INDEX.ashlar), select(brick.and(k.lessThan(16.5)), cellOf(MASONRY_INDEX.mudbrick), cellOf(MASONRY_INDEX.fieldstone)))));
  // The lamps of its windows and doors (lamps.ts), worked out with them and read by the emission below.
  const lamp: N = property("vec3", "townLamp");
  /** A footing, a yard's wall or a terrace (KIND from footing on), a part of the colour at a time. */
  const built = (dx: N, dy: N, px: N) => {
    // (The gradients of the unwrapped position: no seam where the tile repeats.)
    const tex: N = (map.sample(fract(at).mul(0.98).add(0.01).add(cell).mul(scale)) as N).grad(dx.mul(0.98).mul(scale), dy.mul(0.98).mul(scale)).toVar();
    // Rough stone, darker than the houses' dressed walls; darkest at its foot,
    // against the earth.
    // (Not a yard's floor, all of it at its slab's top.)
    // (Its joints and hollows by the picture's occlusion: without it the
    // courses washed out some metres away.)
    // (Near by its joints are mud of the stones' own colour, a little darker: at
    // the picture's full depth each stone had a black outline, as if drawn.)
    const joint = mix(tex.b.mul(tex.b), tex.b.mul(0.5).add(0.5), smoothstep(METER * 0.015, METER * 0.1, px).oneMinus());
    const hollow = select(flat, float(1), joint);
    // (Plaster: its picture's cracks fainter, and blotches of damp larger than its
    // tiles: every wall showed the same few cracks at every two metres.)
    const damp = sin(face.x.mul(1.7).add(s.x.mul(9173))).mul(sin(face.y.mul(2.3).add(face.x.mul(0.8)).add(s.z.mul(5167)))).mul(0.09).add(0.9);
    tex.r.assign(select(abs(k.sub(13)).lessThan(0.5).and(flat.not()), mix(tex.r, float(0.78), 0.8).mul(damp), tex.r));
    const shade = tex.r.mul(1.35).mul(hollow).mul(select(flat, float(1), mix(0.62, 1, smoothstep(METER * 0.2, METER * 1.9, p.y))));
    // Earth washed against its lowest courses, higher here and lower there: a
    // clean pale base ended in a line on the hill, as if set down on it.
    const soiled = select(flat, float(0), smoothstep(METER * 0.3, METER * 1.25, p.y.add(tex.r.sub(0.6).mul(METER * 0.9))).oneMinus().mul(0.62));
    // A terrace (KIND.terrace): trodden earth behind the top of its wall.
    // (And the rim of a house's footing, which read as a grey slab laid on it.)
    const soil = abs(k.sub(8)).lessThan(0.5).and(flat).or(abs(k.sub(12)).lessThan(0.5).and(flat).and(p.z.lessThan(s.z.mul(0.5).sub(METER * 0.35))));
    const c: N = vec3(shade)
      .mul(select(k.greaterThan(9.5), float(1.18), float(1)))
      .mul(select(soil, color(EARTH).div(own), vec3(1)))
      .mul(mix(vec3(1), color(EARTH).mul(0.85).div(own), soiled))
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
    // A room built on to a house (KIND.room, KIND.shed; townRooms.ts): its door
    // of planks under a lintel, small high windows, and the ends of the roof's
    // beams under the parapet. All measured from its top: its foot follows the
    // hill. (A plain dark hole for a door read as an unfinished shed.)
    If(k.greaterThan(12.5).and(k.lessThan(14.95)), () => {
      const roof = s.y.sub(PARAPET);
      const up = p.y.sub(roof).add(METER * 2.45);
      const nearBy = smoothstep(METER * 0.05, METER * 0.3, px).oneMinus();
      const own1 = fract(s.x.mul(91733)); // (its own numbers, from its size)
      const own2 = fract(s.z.mul(57721));
      // The door on its front, to one side; none in a room whose floor is over the hill's foot.
      const dx1 = p.x.sub(own1.sub(0.5).mul(max(s.x.sub(METER * 1.9), 0)));
      // (The rooms of a block built wall to wall say where their door is by their kind's
      // fraction, townInsulae.ts: below the upper of two storeys, or nowhere.)
      const says = k.sub(floor(k.add(0.05)));
      const lower = says.greaterThan(0.15).and(says.lessThan(0.3));
      // (Inside the court of a "court" shape, cities.ts: a door into each wing, of
      // each storey, and its walls darker toward the ground, where little sky is seen.)
      const inner = flat.not().and(max(abs(p.x).div(s.x), abs(p.z).div(s.z)).lessThan(0.4));
      const front = inner.not().and(n.z.greaterThan(0.5)).and(says.lessThan(0.3)).and(says.greaterThan(0.05).or(s.y.lessThan(METER * 4.1)));
      const at1 = select(lower, up.add(METER * 2.75), up);
      const doorway = front.and(abs(dx1).lessThan(METER * 0.46)).and(at1.lessThan(METER * 1.95));
      const upper = up.greaterThan(0);
      const at2 = select(upper, up, up.add(METER * 2.75));
      const within = inner.and(abs(across).lessThan(METER * 0.5)).and(at2.greaterThan(0)).and(at2.lessThan(METER * 1.9));
      const plank = fract(dx1.div(METER * 0.24));
      const wood: N = vec3(0.17, 0.1, 0.055).mul(mix(float(1), smoothstep(0.0, 0.12, min(plank, plank.oneMinus())).mul(0.55).add(0.45), nearBy)).mul(smoothstep(METER * 0.02, METER * 0.07, abs(at1.sub(METER * 1.1))).mul(0.3).add(0.7)).div(own).toVar();
      const lintel = front.and(abs(dx1).lessThan(METER * 0.72)).and(at1.greaterThan(METER * 1.95)).and(at1.lessThan(METER * 2.14));
      // A window on the other faces, and on the front beside the door where there is room.
      const wide = select(an.x.greaterThan(an.z), s.z, s.x);
      const wx = across.sub(select(n.z.greaterThan(0.5), select(own1.lessThan(0.5), wide.mul(0.28), wide.mul(-0.28)), own2.sub(0.5).mul(wide.mul(0.4))));
      // (Few and small, as such houses had them, and no two walls alike: about one in
      // three has none. One of a size in the middle of every wall read as a die's.)
      const own3 = fract(own1.mul(7.31).add(own2.mul(3.17)).add(n.x.mul(0.37)).add(n.z.mul(0.21)).add(1));
      const has = flat.not().and(inner.not()).and(wide.greaterThan(METER * 2.2)).and(n.z.lessThan(0.5).or(wide.greaterThan(METER * 3.4))).and(own3.greaterThan(0.3));
      const slit = fract(own3.mul(5.7));
      // (In a frame of dressed stone, as the houses' windows: bare holes, it read as a box.)
      // (On a steep plot, of a lower storey too, to one side of the upper ones.)
      const low = s.y.greaterThan(METER * 4.6).and(p.y.lessThan(roof.sub(METER * 2.5)));
      const [ox, oy] = [select(low, wx.add(wide.mul(0.12)), wx), select(low, up.add(METER * 2.75), up).sub(METER * 1.62)];
      const [hw, hh] = [slit.mul(0.18).add(0.15).mul(METER), fract(slit.mul(3.3)).mul(0.17).add(0.24).mul(METER)];
      const hole = max(abs(ox).sub(hw), abs(oy).sub(hh));
      const pane = has.and(hole.lessThan(0));
      const frame = has.and(hole.lessThan(METER * 0.13)).and(doorway.not()).and(slit.greaterThan(0.45));
      // (Half of them closed with a shutter of planks.)
      const shut = pane.and(fract(own3.mul(11.3)).lessThan(0.45));
      const beam = length(vec2(fract(across.div(METER * 0.75)).sub(0.5).mul(METER * 0.75), up.sub(METER * 2.3)));
      const beams = select(flat.not(), smoothstep(METER * 0.06, METER * 0.09, beam).oneMinus(), float(0));
      // Its roof in trodden earth, the parapet as its walls. Darker along the
      // parapet's foot, where the rain gathers and the roller does not reach, and
      // on some a mat spread to one side.
      const rim = min(s.x.mul(0.5).sub(abs(p.x)), s.z.mul(0.5).sub(abs(p.z)));
      const worn = smoothstep(METER * 0.2, METER * 1.1, rim).mul(0.3).add(0.72).add(sin(p.x.div(METER * 0.9).add(own1.mul(50))).mul(sin(p.z.div(METER * 0.7).add(own2.mul(50)))).mul(0.07));
      const mx = p.x.sub(own1.sub(0.5).mul(max(s.x.sub(METER * 3), 0)));
      const mz = p.z.sub(own2.sub(0.5).mul(max(s.z.sub(METER * 2.6), 0)));
      const mat = fract(own1.mul(13.7).add(own2.mul(5.3))).lessThan(0.14).and(abs(mx).lessThan(own2.mul(0.5).add(0.55).mul(METER))).and(abs(mz).lessThan(METER * 0.55));
      const top = flat.and(p.y.lessThan(s.y.sub(METER * 0.1)));
      // Rain runs down from the parapet's foot, further here and there; a course of coping over it.
      const run = sin(across.div(METER * 0.31).add(own2.mul(40))).mul(sin(across.div(METER * 0.83).add(own1.mul(40)))).mul(0.5).add(0.5);
      const stain = smoothstep(run.mul(METER * -1.5).sub(METER * 0.2), 0, p.y.sub(roof)).mul(smoothstep(0, METER * 0.08, p.y.sub(roof)).oneMinus()).mul(0.26);
      const coping = smoothstep(METER * 0.05, METER * 0.07, abs(p.y.sub(s.y).add(METER * 0.08))).oneMinus();
      c.mulAssign(select(flat, float(1), stain.oneMinus().mul(coping.mul(0.2).add(1))));
      // (Each roof its own: rolled lately, or dry and pale.)
      c.mulAssign(select(top, worn, float(1)));
      c.mulAssign(select(top, select(mat, vec3(0.4, 0.29, 0.14).mul(sin(mz.div(METER * 0.035)).mul(nearBy).mul(0.12).add(1)), color(EARTH)).mul(own2.mul(0.32).add(0.84)).div(own), vec3(1)).mul(select(lintel.or(frame), float(1.22), float(1))));
      c.assign(mix(mix(c, wood.mul(1.6), beams), wood, select(doorway, float(1), float(0))));
      // (A hole in the dark: its wall's stones showed through it.)
      c.mulAssign(select(inner, mix(0.5, 1, smoothstep(0, roof, p.y)), float(1)));
      c.assign(select(within, vec3(0.06, 0.045, 0.035).div(own), c));
      c.assign(select(pane.and(doorway.not()), select(shut, wood.mul(1.15), vec3(0.045, 0.036, 0.03).div(own)), c));
      If(u.lamps.greaterThan(0.001).and(flat.not()), () => {
        const [byWindow, byDoor] = [fract(own3.mul(29.7).add(select(low, float(0.37), float(0)))), fract(own1.mul(17.9).add(own2.mul(8.3)))];
        // (Its edge as wide as a pixel: from afar a window is less than one, and twinkled.)
        const seen = has.and(shut.not()).and(doorway.not());
        lamp.assign(select(seen, lampRoom(ox.div(hw), oy.div(hh), byWindow).mul(smoothstep(px.negate().mul(0.5), px.mul(0.5), hole).oneMinus()).mul(smoothstep(METER * 0.5, METER * 1.6, px).oneMinus()).mul(burns(byWindow, LIT.window)), vec3(0)));
        const niche = select(front, lampByDoor(dx1.sub(METER * 0.78), at1.sub(METER * 1.5), c.mul(own)).mul(burns(byDoor, LIT.door)), vec3(0));
        lamp.addAssign(niche.mul(smoothstep(METER * 0.15, METER * 0.6, px).oneMinus()));
      });
    });
    // A block under tiles (KIND.tiled): rows of windows with red over them, shops
    // and doors along the street, and its roof. Measured down from the eaves.
    If(k.greaterThan(14.95).and(k.lessThan(16.5)), () => {
      const eaves = s.y.sub(min(s.x, s.z).mul(PITCH));
      const floors = floor(k.sub(15).mul(10).add(0.5));
      // (In whole steps: the last digits differ from pixel to pixel, and `luck`
      // below made a speckle of them.)
      const own1 = floor(fract(s.x.mul(91733)).mul(64)).div(64);
      const own2 = floor(fract(s.z.mul(57721)).mul(64)).div(64);
      const wide = select(an.x.greaterThan(an.z), s.z, s.x);
      const inner = max(abs(p.x).div(s.x), abs(p.z).div(s.z)).lessThan(0.4);
      const down = eaves.sub(p.y);
      const storey: N = floor(down.div(METER * FLOOR));
      const up = storey.add(1).mul(METER * FLOOR).sub(down);
      const street = storey.greaterThan(floors.sub(1.5));
      const below = down.greaterThan(floors.mul(METER * FLOOR));
      const span = select(inner, wide.mul(0.38), wide);
      const bays = max(floor(span.div(select(street, float(METER * 3.3), float(METER * 2.5)))), 1);
      const bay = span.div(bays);
      const along = across.add(span.mul(0.5)).div(bay);
      const luck = fract(sin(floor(along).mul(12.99).add(storey.mul(78.23)).add(own1.mul(311)).add(floor(n.x.add(0.5)).mul(17)).add(floor(n.z.add(0.5)).mul(29))).mul(43758.5453));
      const off = abs(fract(along).sub(0.5)).mul(bay);
      const soft = smoothstep(METER * 0.35, METER * 1.3, px).oneMinus();
      // Two in three of the street's openings are shops; the rest, doors. (A rich man's
      // house, told by its kind's hundredths, townInsulae.ts: blank but for a door or two.)
      const rich = fract(k.sub(15).mul(10).add(0.05)).greaterThan(0.25);
      const shop = street.and(inner.not()).and(rich.not()).and(luck.lessThan(0.66));
      const half = select(street, select(shop, float(METER * 1.05), float(METER * 0.5)), float(METER * 0.42));
      const [foot, head] = [select(street, float(0), float(METER * 0.95)), select(street, float(METER * 2.25), float(METER * 2.3))];
      const has = below.not().and(select(street, luck.lessThan(select(rich, float(0.3), float(0.9))), luck.lessThan(0.84)));
      const hole = has.and(off.lessThan(half)).and(up.greaterThan(foot)).and(up.lessThan(head));
      const trim = has.and(off.lessThan(half.add(METER * 0.16))).and(up.greaterThan(head.sub(METER * 0.01))).and(up.lessThan(head.add(METER * 0.24)));
      const shut = fract(luck.mul(17.3)).lessThan(select(street, float(0.25), float(0.4)));
      const plank = fract(across.div(METER * 0.22));
      const wood = vec3(0.15, 0.085, 0.045).mul(smoothstep(0, 0.14, min(plank, plank.oneMinus())).mul(0.4).add(0.6)).div(own);
      const red = vec3(0.24, 0.06, 0.035).div(own);
      // The red band over the street's floor.
      const band = inner.not().and(abs(down.sub(floors.sub(1).mul(METER * FLOOR))).lessThan(METER * 0.11)).and(floors.greaterThan(1.5));
      const wall: N = c.mul(select(inner, mix(0.5, 1, smoothstep(0, eaves, p.y)), float(1))).mul(smoothstep(0, METER * 0.5, down).mul(0.3).add(0.7)).toVar();
      wall.assign(mix(wall, red, select(trim.or(band), soft.mul(0.85), float(0))));
      wall.assign(mix(wall, select(shut, wood, vec3(0.04, 0.032, 0.026).div(own)), select(hole, soft, float(0))));
      // The roof: rounded tiles down the slope, in courses, each roof fired its own red.
      If(u.lamps.greaterThan(0.001).and(flat.not()), () => {
        const one = fract(luck.mul(41.7));
        const lit = lampRoom(fract(along).sub(0.5).mul(bay).div(half), up.sub(foot.add(head).mul(0.5)).div(head.sub(foot).mul(0.5)), one).mul(burns(one, LIT.storey).mul(street.not()).add(burns(one, LIT.shop).mul(shop)));
        lamp.assign(select(hole.and(shut.not()), lit.mul(soft), vec3(0)));
      });
      const slope = select(an.x.greaterThan(an.z), p.x, p.z);
      const near = smoothstep(METER * 0.05, METER * 0.2, px).oneMinus();
      const rib = abs(fract(across.div(METER * 0.32)).sub(0.5)).mul(2);
      const course = fract(slope.div(METER * 0.42));
      const tiles = mix(vec3(0.33, 0.1, 0.05), vec3(0.42, 0.17, 0.09), own2)
        .mul(own1.mul(0.35).add(0.75))
        .mul(tex.r.mul(0.5).add(0.72))
        .mul(mix(float(0.86), rib.mul(0.45).add(0.6).mul(smoothstep(0, 0.16, course).mul(0.25).add(0.75)), near))
        .div(own);
      c.assign(select(flat, select(n.y.greaterThan(0), tiles, wood), wall));
    });
    // A ruined room (KIND.ruin): its stones blackened by the fire, more here and less
    // there; ash and earth on its floor, and as the years pass weeds over both.
    If(k.greaterThan(16.5), () => {
      const age = floor(k.add(0.01)).sub(KIND.ruin);
      const left = k.add(0.01).fract().mul(METER * 10);
      const [a, b] = [s.x.mul(91733), s.z.mul(57721)];
      const patch = (size: number, shift: number) => sin(p.x.div(METER * size).add(a).add(shift)).mul(sin(p.z.div(METER * size * 0.8).add(b).add(shift))).mul(0.5).add(0.5).add(sin(p.x.add(p.z).div(METER * size * 0.37).add(b)).mul(0.18));
      const soot = smoothstep(0.25, 0.75, patch(1.9, 0)).mul(0.6).add(0.4).mul(select(age.lessThan(0.5), float(0.8), select(age.lessThan(1.5), float(0.6), float(0.42))));
      const inside = flat.and(p.y.lessThan(s.y.sub(left.mul(0.93))));
      const burnt = mix(color(EARTH).mul(0.75), vec3(0.05, 0.045, 0.04), smoothstep(0.2, 0.7, patch(1.3, 2)).mul(select(age.lessThan(0.5), float(0.95), select(age.lessThan(1.5), float(0.6), float(0.3))))).div(own);
      const weeds = smoothstep(0.42, 0.62, patch(0.9, 5).mul(0.7).add(tex.r.mul(0.35))).mul(select(age.lessThan(0.5), float(0), select(age.lessThan(1.5), float(0.5), float(0.85))));
      const green = mix(vec3(0.13, 0.15, 0.055), vec3(0.3, 0.27, 0.12), fract(a.add(b))).mul(tex.r.mul(0.8).add(0.5)).div(own);
      c.assign(select(inside, mix(burnt.mul(tex.r.mul(0.6).add(0.6)), green, weeds), mix(c, vec3(0.05, 0.045, 0.04).mul(tex.r.add(0.5)).div(own), soot)));
      c.assign(select(flat.and(inside.not()), mix(c, green, weeds.mul(0.6)), c));
    });
    return c;
  };
  m.colorNode = Fn(() => {
    lamp.assign(vec3(0));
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
  // (Read after the colour, which works it out.)
  m.emissiveNode = lamp;
  m.userData.inStreet = "house";
  return withGi(m, undefined, streetSky("house"), nightWalls());
}
