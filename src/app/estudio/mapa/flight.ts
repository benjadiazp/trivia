// José takes María and the young child to Egipto (Mateo 2:13-15): she rides
// with him in her arms and José leads the donkey, on the plain by the river
// (tableaux.json `huida` has the palms, the houses and the man at work).
//
// Mateo says neither that they had an animal nor who rode: the publications
// draw them so («Lecciones que aprendo de la Biblia», lección 71). The child
// is under two (Mateo 2:16) and is drawn as a baby.
import * as THREE from "three";
import type { Act } from "./acts";
import { castOf, frameAt, loops, painted, walks } from "./actKit";
import type { Subject } from "./cinema";
import { CRADLE, LEAD_WALK } from "./codeClips";
import { createDonkey } from "./donkey";
import { infant } from "./infant";
import type { StoryContext } from "./story";
import { TABLEAUX } from "./tableau";
import { METER } from "./units";

/** From here to there, in the frame of `huida`, in this many seconds. */
const WAY = { from: [11, 0], to: [-3.6, -0.3], seconds: 16 };
const LONG = Math.hypot(WAY.to[0] - WAY.from[0], WAY.to[1] - WAY.from[1]);
const HEAD = THREE.MathUtils.radToDeg(Math.atan2(WAY.to[0] - WAY.from[0], WAY.to[1] - WAY.from[1]));
const SIZE = 0.97;

export function createFlight(ctx: StoryContext): Act {
  const group = new THREE.Group();
  const f = frameAt(ctx.project(TABLEAUX.huida.at[0], TABLEAUX.huida.at[1]), TABLEAUX.huida.facing);
  const ground = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  const seen = new THREE.Vector3();
  const v = new THREE.Vector3();
  const donkey = createDonkey(ctx, { size: SIZE, cloaks: ["#6f4a35"] });
  group.add(donkey.group);
  const stuff = new THREE.MeshLambertMaterial({ vertexColors: true });
  const made: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, to: THREE.Object3D) => {
    const mesh = new THREE.Mesh(g, stuff);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    made.push(g);
    to.add(mesh);
    return mesh;
  };
  // What they could take with them, rolled up behind her.
  add(painted(new THREE.CapsuleGeometry(0.12, 0.46, 6, 14).rotateZ(Math.PI / 2).translate(0.02, 1.27, -0.68), "#a08a64"), donkey.group);
  const child = add(infant(), group);
  child.scale.setScalar(METER * 1.12);
  const rope = add(new THREE.CylinderGeometry(0.011, 0.011, 1, 6, 10).translate(0, 0.5, 0), group);
  const ropeRest = rope.geometry.getAttribute("position").clone();
  rope.geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(ropeRest.count * 3).map((_, i) => [0.27, 0.18, 0.08][i % 3]), 3));
  const cast = castOf(["jose-carpintero", "maria"]);
  const [jose, maria] = cast.all;

  const spot = (metres: number, side = 0): [number, number] => {
    const k = metres / LONG;
    const a = THREE.MathUtils.degToRad(HEAD);
    return f.xz(WAY.from[0] + (WAY.to[0] - WAY.from[0]) * k + Math.cos(a) * side, WAY.from[1] + (WAY.to[1] - WAY.from[1]) * k - Math.sin(a) * side);
  };
  return {
    group,
    models: () => ["jose-carpintero", "maria"],
    at(_scene, t) {
      const gone = (LONG * t) / WAY.seconds;
      const yaw = f.yaw(HEAD);
      const [x, z] = spot(gone);
      const seat = donkey.put(x, z, yaw, gone);
      // Sideways, her feet to the donkey's left, where the camera is.
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
      maria.yaw = yaw + Math.PI / 2;
      maria.position.set(seat.x - 0.06 * c * METER, seat.y - 0.44 * METER, seat.z + 0.06 * s * METER);
      maria.ride = true;
      loops(maria, CRADLE, 0);
      // In her arms: in front of her, his head toward her left.
      const [ms, mc] = [Math.sin(maria.yaw), Math.cos(maria.yaw)];
      child.position.set(maria.position.x + 0.23 * ms * METER, maria.position.y + 0.75 * METER, maria.position.z + 0.23 * mc * METER);
      child.rotation.set(-0.28, maria.yaw + Math.PI / 2, -0.35, "YXZ");
      const [jx, jz] = spot(gone + 1.75, 0.62);
      jose.position.set(jx, ground(jx, jz), jz);
      jose.yaw = yaw;
      walks(jose, gone + 0.3, t + 5, t, LEAD_WALK);
      // The halter's rope, from under its chin to his left hand, hanging a little.
      const from = v.set(0.02, 1.02, 0.86).applyEuler(donkey.group.rotation).multiplyScalar(METER * SIZE).add(donkey.group.position).clone();
      const to = new THREE.Vector3(jose.position.x + (0.52 * c + 0.12 * s) * METER, jose.position.y + 1.0 * METER, jose.position.z + (0.12 * c - 0.52 * s) * METER);
      const p = rope.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const k = ropeRest.getY(i);
        p.setXYZ(i, ropeRest.getX(i) + (to.x - from.x) * k / METER, ((to.y - from.y) * k) / METER - 0.16 * Math.sin(Math.PI * k) + ropeRest.getZ(i) * 0.3, ropeRest.getZ(i) + ((to.z - from.z) * k) / METER);
      }
      p.needsUpdate = true;
      rope.position.copy(from);
      rope.scale.setScalar(METER);
      return { list: cast.shown(), night: 0 };
    },
    subject(ref): Subject | null {
      if (ref !== "@riders") return null;
      return (t) => {
        const [x, z] = spot((LONG * t) / WAY.seconds + 0.4);
        return { pos: seen.set(x, ground(x, z), z), yaw: f.yaw(HEAD) };
      };
    },
    clear() {},
    dispose() {
      donkey.dispose();
      for (const g of made) g.dispose();
      stuff.dispose();
    },
  };
}
