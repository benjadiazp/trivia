// Poses the shared motions (mixamo.ts) lack, made in code when they load
// (animation.ts), after `hold-walk`: sitting on the ground, both arms held up
// and those who hold them (Éxodo 17:12), an embrace (Génesis 46:29), an
// angry crowd (Lucas 4:28, 29), a staff or both hands held out toward the sky
// (Éxodo 9:23, 33) and people led by the hand (Génesis 19:16). For Pablo's
// journeys: someone who gets up off the ground (Hechos 14:10, 20), who has his
// wrists bound (Hechos 21:33), who embraces another on his knees (Hechos
// 20:10), who sews (Hechos 18:3), nods asleep on his seat (Hechos 20:9), speaks
// to those sitting on the ground with him (Hechos 16:13) or weeps (Hechos 20:37).
//
// Each says where a few bones point, from the T-pose: a limb along `to`, with
// its front (the kneecap; for an arm, the thumb) toward `front`. The rest of
// the body is that of a clip of the file.
import { Matrix4, Quaternion, Vector3 } from "three";
import MODELS from "@/data/models.json";
import type { AnimData } from "./animation";
import { HOLD_WALK } from "./holdWalk";
import { poserOf, type ClipSet, type Track } from "./mixamo";

type V = [number, number, number];
type Turns = Record<string, Quaternion>;
/** `body`: the clip the rest of the body is from; `goes`: that clip's own time goes on under it (else held at its start); `ease`: how much of it (0 to 1) goes in getting there from that clip, for one played once; `share`: how far the body is from that clip at each phase, for one that ends in it. */
type Made = { body: string; goes?: boolean; ease?: number; share?: (phase: number) => number; seconds: number; frames: number; stride?: number; hips?: V | ((phase: number) => V); at: (phase: number) => Turns };

const DEG = Math.PI / 180;
const basis = (to: V, front: V) => {
  const y = new Vector3(...to).normalize();
  const x = y.clone().cross(new Vector3(...front)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
};
const from = (axis: V) => basis(axis, [0, 0, 1]).invert();
const LEG = from([0, -1, 0]);
const ARM = { Left: from([1, 0, 0]), Right: from([-1, 0, 0]) };
const leg = (to: V, front: V) => basis(to, front).multiply(LEG);
const arm = (side: "Left" | "Right", to: V, thumb: V) => basis(to, thumb).multiply(ARM[side]);
/** The body bent forward, turned to its left and leant to its right (degrees). */
const bent = (pitch: number, yaw = 0, roll = 0) =>
  new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw * DEG).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch * DEG)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll * DEG));
/** The same for both sides, given for the left. */
const both = (f: (side: "Left" | "Right", m: 1 | -1) => Turns): Turns => ({ ...f("Left", 1), ...f("Right", -1) });
const smooth = (x: number) => (x < 1 ? x * x * (3 - 2 * x) : 1);
const wave = (phase: number, turns = 1, late = 0) => Math.sin((phase * turns + late) * Math.PI * 2);

export const SIT_GROUND = "sit-ground";
export const ARMS_UP = "arms-up";
export const HOLD_UP = "hold-up";
export const EMBRACE = "embrace";
export const ANGRY = "angry";
export const ANGRY_WALK = "angry-walk";
export const RAISE_STAFF = "raise-staff";
export const SPREAD_HANDS = "spread-hands";
/** Asking with the right hand held out, the other on the staff. */
export const ASK_HAND = "ask-hand";
/** Walking hand in hand: who leads one on each side, and who goes at the left or at the right of whom. */
export const LEAD_WALK = "lead-walk";
export const LED_LEFT = "led-left";
export const LED_RIGHT = "led-right";
/** Running, a long robe gathered up (Elías ahead of Acab's chariot, 1 Reyes 18:46). */
export const RUN = "run";
/** Astride a donkey, the reins in both hands: his seat is where that of `sit` is. */
export const RIDE = "ride";
/** Seated with a baby in both arms. */
export const CRADLE = "cradle";
/** A branch waved overhead in the right hand, standing and walking; once a loop. */
export const WAVE = "wave";
export const WAVE_WALK = "wave-walk";
export const WAVE_SECONDS = 2.0667;
/** Up off the ground from `sit-ground`, played once; it ends standing. */
export const RISE = "rise";
/** Standing with the wrists together before him, in chains. */
export const BOUND = "bound";
/** On the knees, the arms round someone who does the same. */
export const KNEEL_HUG = "kneel-hug";
/** Seated, a needle drawn through the cloth on the knees. */
export const SEW = "sew";
/** Seated and asleep: the head sinks and comes up a little. */
export const DOZE = "doze";
/** Sitting on the ground and speaking, the right hand moving as he does. */
export const TELL_GROUND = "tell-ground";
/** Standing, the face in both hands. */
export const WEEP = "weep";
/** Standing blind: both hands out before him, feeling for somebody (Hechos 13:11). */
export const GROPE = "grope";
/** Down on the ground, folded over the thighs, the face between the knees (Elías, 1 Reyes 18:42). */
export const FACE_TO_KNEES = "face-to-knees";
const waving = (p: number): { arm: V; fore: V } => {
  const s = wave(p);
  return { arm: [-0.5 - 0.05 * s, 0.72, 0.3], fore: [-0.12 - 0.2 * s, 0.97, 0.16] };
};
const WAVING = (p: number): Turns => {
  const w = waving(p);
  return {
    RightArm: arm("Right", w.arm, [0.3, 0.2, 0.95]),
    RightForeArm: arm("Right", w.fore, [0.3, 0.1, 0.95]),
    RightHand: arm("Right", w.fore, [0.3, 0.1, 0.95]),
  };
};
/** Where that hand is (metres to the left, up, ahead of someone 1.75 m tall) and how far the branch leans to his left (radians). */
export const waveHand = (p: number) => {
  const w = waving(p);
  const [a, b] = [new Vector3(...w.arm).setLength(0.27), new Vector3(...w.fore).setLength(0.31)];
  return { at: a.add(b).add(new Vector3(-0.17, 1.42, 0)), lean: -0.32 * wave(p) - 0.1 };
};

/** An arm out and down to the hand of whoever walks beside. The same for both, so that their hands meet halfway. */
const handOut = (side: "Left" | "Right", m: 1 | -1, p: number): Turns => {
  const swing = wave(p) * 0.03;
  return {
    [`${side}Arm`]: arm(side, [0.6 * m, -0.78, 0.06 + swing], [0, 0.1, 1]),
    [`${side}ForeArm`]: arm(side, [0.66 * m, -0.7, 0.2 + swing], [0, 0.2, 1]),
    [`${side}Hand`]: arm(side, [0.75 * m, -0.6, 0.2], [0, 0.2, 1]),
  };
};

/** Squatting, the feet flat and the body leant over them: halfway up. */
const SQUAT: Turns = {
  Hips: bent(18),
  Spine: bent(28),
  Spine1: bent(34),
  Spine2: bent(36),
  Neck: bent(16),
  Head: bent(4),
  ...both((side, m) => ({
    [`${side}UpLeg`]: leg([0.3 * m, -0.26, 0.92], [0.2 * m, 0.92, 0.26]),
    [`${side}Leg`]: leg([-0.06 * m, -0.93, -0.36], [0.2 * m, -0.36, 0.93]),
    [`${side}Foot`]: leg([0, -1, 0], [0.2 * m, 0, 1]),
    [`${side}Arm`]: arm(side, [0.3 * m, -0.82, 0.48], [-0.3 * m, 0.4, 0.8]),
    [`${side}ForeArm`]: arm(side, [0.05 * m, -0.5, 0.86], [-0.5 * m, 0.7, 0.3]),
    [`${side}Hand`]: arm(side, [0, -0.4, 0.9], [-0.7 * m, 0.5, 0.2]),
  })),
};
const MADE: Record<string, Made> = {
  // On the knees, the back rounded over them, the head low between the arms and
  // the hands on the ground. He breathes. (Folded flatter, Elías's stiff mantle
  // stood off him and from behind he looked like a beast.)
  [FACE_TO_KNEES]: {
    body: "idle",
    seconds: 4,
    frames: 60,
    hips: [0, -0.56, -0.05],
    at: (p) => {
      const breath = wave(p) * 1.2;
      return {
        Hips: bent(50),
        Spine: bent(75 + breath * 0.4),
        Spine1: bent(95 + breath),
        Spine2: bent(108 + breath),
        Neck: bent(120 + breath),
        Head: bent(135 + breath),
        ...both((side, m) => ({
          [`${side}UpLeg`]: leg([0.25 * m, -0.8, 0.55], [0.1 * m, 0.55, 0.82]),
          [`${side}Leg`]: leg([-0.12 * m, -0.04, -0.99], [0, -1, 0.05]),
          [`${side}Foot`]: leg([0, -0.25, -0.97], [0, -0.97, 0.25]),
          [`${side}Arm`]: arm(side, [0.3 * m, -0.75, 0.6], [-0.5 * m, 0.3, 0.8]),
          [`${side}ForeArm`]: arm(side, [-0.2 * m, -0.45, 0.87], [-0.9 * m, 0.3, 0]),
          [`${side}Hand`]: arm(side, [-0.1 * m, -0.1, 0.98], [-0.9 * m, 0.3, 0]),
        })),
      };
    },
  },
  // Legs crossed: the knees out and near the ground, the shins folded under
  // the robe, the hands on the knees. He breathes.
  [SIT_GROUND]: {
    body: "sit",
    seconds: 4,
    frames: 60,
    hips: [0, -0.695, 0],
    at: (p) => {
      const breath = wave(p) * 0.8;
      return {
        Hips: bent(-6),
        Spine: bent(4 + breath * 0.5),
        Spine1: bent(8 + breath),
        Spine2: bent(10 + breath),
        Neck: bent(6),
        Head: bent(2 + breath * 0.5, wave(p, 1, 0.2) * 3),
        ...both((side, m) => ({
          [`${side}UpLeg`]: leg([0.74 * m, -0.26, 0.7], [0.3 * m, 1, 0.2]),
          [`${side}Leg`]: leg([-0.95 * m, -0.05, -0.1 + 0.14 * m], [0.1 * m, 0.35, 1]),
          [`${side}Foot`]: leg([-0.5 * m, -0.6, 0.3], [-0.6 * m, 0.1, 0.8]),
          [`${side}Arm`]: arm(side, [0.24 * m, -0.95, 0.14], [-0.3 * m, 0.2, 0.9]),
          [`${side}ForeArm`]: arm(side, [0.24 * m, -0.4, 0.88], [-0.7 * m, 0.7, 0.2]),
          [`${side}Hand`]: arm(side, [-0.05 * m, -0.5, 0.86], [-0.9 * m, 0.3, 0.2]),
        })),
      };
    },
  },
  // Seated (a seat's height), both arms up and out, the elbows bent: tired.
  [ARMS_UP]: {
    body: "sit",
    seconds: 4,
    frames: 60,
    at: (p) => {
      const tired = wave(p) * 0.02;
      return {
        Neck: bent(-4),
        Head: bent(-4),
        ...both((side, m) => ({
          [`${side}Arm`]: arm(side, [0.8 * m, (side === "Right" ? 0.95 : 0.42) + tired, 0.2], [0, 0.4, 0.9]),
          [`${side}ForeArm`]: arm(side, [0.2 * m, 0.96, 0.1], [-0.9 * m, 0.1, 0.3]),
          [`${side}Hand`]: arm(side, [0.1 * m, 0.98, 0.12], [-0.9 * m, 0.1, 0.3]),
        })),
      };
    },
  },
  // Standing, both hands ahead at the height of a seated man's raised forearm.
  [HOLD_UP]: {
    body: "idle",
    seconds: 4,
    frames: 60,
    at: (p) => {
      const tired = wave(p) * 0.02;
      return both((side, m) => ({
        [`${side}Arm`]: arm(side, [0.25 * m, -0.7, 0.7], [-0.5 * m, 0.7, 0.5]),
        [`${side}ForeArm`]: arm(side, [-0.3 * m, 0.16 + tired, 0.95], [-0.4 * m, 0.8, -0.4]),
        [`${side}Hand`]: arm(side, [-0.35 * m, 0.2, 0.92], [-0.4 * m, 0.8, -0.3]),
      }));
    },
  },
  // Played once: the right arm goes over the other's shoulder and the left
  // under his arm, the heads side by side. Two who face each other fit.
  [EMBRACE]: {
    body: "idle",
    ease: 0.7,
    seconds: 2,
    frames: 60,
    at: () => ({
      Spine: bent(5, 0, 3),
      Spine1: bent(9, 0, 6),
      Spine2: bent(12, 0, 8),
      Neck: bent(14, 0, 12),
      Head: bent(16, 10, 12),
      RightArm: arm("Right", [-0.42, 0.16, 0.9], [0.3, 0.9, 0]),
      RightForeArm: arm("Right", [0.5, -0.3, 0.8], [0.2, 0.9, 0.2]),
      RightHand: arm("Right", [0.85, -0.45, 0.2], [0.3, 0.9, 0]),
      LeftArm: arm("Left", [0.5, -0.55, 0.65], [-0.2, 0.8, 0.4]),
      LeftForeArm: arm("Left", [-0.5, 0.05, 0.86], [0, 1, 0]),
      LeftHand: arm("Left", [-0.92, 0.1, 0.35], [0, 1, 0]),
    }),
  },
  // Shouting, the right arm shaken overhead, the left thrust out at him.
  [ANGRY]: {
    body: "idle",
    seconds: 1.8,
    frames: 54,
    at: (p) => {
      const shake = wave(p, 3);
      const sway = wave(p);
      return {
        Spine: bent(4 + sway * 2),
        Spine1: bent(7 + sway * 2, 6),
        Spine2: bent(9 + sway * 3, 12),
        Neck: bent(3, 4),
        Head: bent(1 + shake * 2, 0),
        RightArm: arm("Right", [-0.62, 0.52 + shake * 0.05, 0.5], [0.4, 0.5, 0.6]),
        RightForeArm: arm("Right", [0.12, 0.86 - shake * 0.12, 0.35 + shake * 0.32], [0.9, 0, 0.1]),
        LeftArm: arm("Left", [0.35, -0.25 + sway * 0.1, 0.8], [-0.3, 0.9, 0.2]),
        LeftForeArm: arm("Left", [-0.05, 0.12 + sway * 0.1, 0.98], [-0.4, 0.9, 0]),
      };
    },
  },
  // The same crowd driving him on: both arms ahead, pushing in turn.
  [ANGRY_WALK]: {
    body: "walk",
    goes: true,
    seconds: 1.0333,
    frames: 31,
    at: (p) => ({
      Spine1: bent(8),
      Spine2: bent(12),
      Neck: bent(4),
      Head: bent(0),
      ...both((side, m) => {
        const push = wave(p) * m;
        return {
          [`${side}Arm`]: arm(side, [0.32 * m, -0.35 + push * 0.22, 0.75], [-0.4 * m, 0.9, 0.2]),
          [`${side}ForeArm`]: arm(side, [-0.12 * m, 0.4 - push * 0.2, 0.9], [-0.7 * m, 0.7, -0.2]),
          [`${side}Hand`]: arm(side, [0, 0.85, 0.5], [-0.9 * m, 0.1, 0]),
        };
      }),
    }),
  },
  // Played once: the right arm goes straight up, and what it holds with it
  // (Moisés's staff goes with his forearm).
  [RAISE_STAFF]: {
    body: "idle",
    ease: 0.6,
    seconds: 2,
    frames: 30,
    at: () => ({
      Spine2: bent(-4),
      Neck: bent(-6),
      Head: bent(-12),
      RightArm: arm("Right", [-0.45, 0.86, 0.24], [0.3, 0, 0.95]),
      RightForeArm: arm("Right", [-0.1, 0.98, 0.16], [0.3, 0, 0.95]),
      RightHand: arm("Right", [-0.05, 0.98, 0.1], [0.3, 0, 0.95]),
    }),
  },
  // Played once: both hands are held out toward the sky, open. (No higher:
  // a mantle bound to the arms is torn from the back.)
  [SPREAD_HANDS]: {
    body: "idle",
    ease: 0.7,
    seconds: 2,
    frames: 30,
    at: () => ({
      Spine2: bent(-5),
      Neck: bent(-8),
      Head: bent(-14),
      ...both((side, m) => ({
        [`${side}Arm`]: arm(side, [0.55 * m, -0.5, 0.66], [0.5 * m, 0.6, 0]),
        [`${side}ForeArm`]: arm(side, [0.36 * m, 0.72, 0.58], [0.85 * m, -0.1, -0.4]),
        [`${side}Hand`]: arm(side, [0.38 * m, 0.6, 0.7], [0.85 * m, -0.1, -0.4]),
      })),
    }),
  },
  // Played once: only the right hand, before the chest, palm up; Abrahán's
  // left holds his staff and his cloak lies over that arm.
  [ASK_HAND]: {
    body: "idle",
    ease: 0.7,
    seconds: 2,
    frames: 30,
    at: () => ({
      Spine2: bent(-3),
      Neck: bent(-7),
      Head: bent(-12),
      RightArm: arm("Right", [-0.32, -0.72, 0.6], [-0.5, 0.6, 0]),
      RightForeArm: arm("Right", [-0.2, 0.3, 0.93], [-0.4, 0.85, -0.2]),
      RightHand: arm("Right", [-0.2, 0.22, 0.95], [-0.2, 0.95, -0.2]),
    }),
  },
  [LEAD_WALK]: { body: "walk", goes: true, seconds: 1.0333, frames: 31, at: (p) => both((side, m) => handOut(side, m, p)) },
  // (At his left, one gives him the right hand.)
  [LED_LEFT]: { body: "walk", goes: true, seconds: 1.0333, frames: 31, at: (p) => ({ Spine2: bent(3), ...handOut("Right", -1, p) }) },
  [LED_RIGHT]: { body: "walk", goes: true, seconds: 1.0333, frames: 31, at: (p) => ({ Spine2: bent(3), ...handOut("Left", 1, p) }) },
  // Two steps of a run: the body leant into it, the elbows bent and swinging
  // against the legs, each knee driven ahead and its shin folded back after.
  [RUN]: {
    body: "walk",
    seconds: 0.72,
    frames: 24,
    stride: 2.7,
    at: (p) => {
      const twist = wave(p, 1, 0.05) * 7;
      return {
        Hips: bent(8, -twist * 0.6),
        Spine: bent(10, 0),
        Spine1: bent(12, twist * 0.6),
        Spine2: bent(13, twist),
        Neck: bent(6),
        Head: bent(1),
        ...both((side, m) => {
          const late = m > 0 ? 0 : 0.5;
          const drive = wave(p, 1, late);
          const thigh = (12 + 30 * drive) * DEG;
          const fold = (16 + 62 * Math.max(0, wave(p, 1, late + 0.24)) ** 1.2) * DEG;
          const shin = thigh - fold;
          // (A foot's own direction is down through its sole.)
          const toes = shin * 0.85;
          const swing = -drive;
          return {
            [`${side}UpLeg`]: leg([0.06 * m, -Math.cos(thigh), Math.sin(thigh)], [0, Math.sin(thigh), Math.cos(thigh)]),
            [`${side}Leg`]: leg([0.03 * m, -Math.cos(shin), Math.sin(shin)], [0, Math.sin(shin), Math.cos(shin)]),
            [`${side}Foot`]: leg([0.08 * m, -Math.cos(toes), Math.sin(toes)], [0, Math.sin(toes), Math.cos(toes)]),
            [`${side}Arm`]: arm(side, [0.24 * m, -0.86, 0.42 * swing - 0.08], [-0.3 * m, 0.3, 0.9]),
            [`${side}ForeArm`]: arm(side, [-0.12 * m, 0.12 + 0.3 * swing, 0.9], [-0.2 * m, 0.95, 0]),
            [`${side}Hand`]: arm(side, [-0.2 * m, 0.2 + 0.3 * swing, 0.9], [-0.2 * m, 0.95, 0]),
          };
        }),
      };
    },
  },
  // The thighs out over its flanks, the shins hanging; he goes with its step.
  [RIDE]: {
    body: "sit",
    seconds: 2,
    frames: 60,
    at: (p) => {
      const sway = wave(p);
      return {
        Hips: bent(-2 + sway, 0, sway * 1.5),
        Spine: bent(2 - sway * 0.6),
        Spine1: bent(4 - sway * 0.6, 0, -sway),
        Spine2: bent(5, 0, -sway),
        Neck: bent(3),
        Head: bent(2, wave(p, 1, 0.3) * 2),
        ...both((side, m) => ({
          [`${side}UpLeg`]: leg([0.62 * m, -0.52, 0.62], [0.35 * m, 0.6, 0.7]),
          [`${side}Leg`]: leg([0.02 * m, -0.98, -0.1], [0.3 * m, 0, 1]),
          [`${side}Foot`]: leg([0.02 * m, -0.98, -0.1], [0.3 * m, 0, 1]),
          [`${side}Arm`]: arm(side, [0.2 * m, -0.9, 0.38 + sway * 0.03], [-0.3 * m, 0.4, 0.9]),
          [`${side}ForeArm`]: arm(side, [-0.28 * m, -0.22, 0.93], [-0.3 * m, 0.9, 0.2]),
          [`${side}Hand`]: arm(side, [-0.3 * m, -0.3, 0.9], [-0.3 * m, 0.9, 0.2]),
        })),
      };
    },
  },
  // The baby lies across her, its head in the crook of her left arm; she looks down at it.
  [CRADLE]: {
    body: "sit",
    seconds: 4,
    frames: 60,
    at: (p) => {
      const rock = wave(p);
      return {
        Spine1: bent(4 + rock * 0.6),
        Spine2: bent(6 + rock * 0.6, 0, rock * 1.2),
        Neck: bent(14, 6),
        Head: bent(24 + wave(p, 1, 0.2) * 1.5, 12),
        LeftArm: arm("Left", [0.3, -0.86, 0.38], [-0.4, 0.4, 0.8]),
        LeftForeArm: arm("Left", [-0.72, 0.16, 0.66], [0, 0.9, -0.2]),
        LeftHand: arm("Left", [-0.9, 0.05, 0.4], [0, 0.9, -0.2]),
        RightArm: arm("Right", [-0.28, -0.88, 0.36], [0.4, 0.4, 0.8]),
        RightForeArm: arm("Right", [0.66, -0.06, 0.74], [0, 0.9, 0.2]),
        RightHand: arm("Right", [0.9, 0, 0.4], [0, 0.9, 0.2]),
      };
    },
  },
  // From the ground to his feet: first over them, the hands on the knees, then up.
  [RISE]: {
    body: "idle",
    seconds: 1.5,
    frames: 45,
    share: (p) => 1 - smooth(Math.max(0, p - 0.45) / 0.5),
    hips: (p) => {
      const [over, up] = [smooth(p / 0.45), smooth(Math.max(0, p - 0.45) / 0.5)];
      return [0, -0.695 + 0.315 * over + 0.38 * up, -0.22 * over * (1 - up)];
    },
    at: (p) => {
      const [sat, over] = [MADE[SIT_GROUND].at(0), smooth(p / 0.45)];
      return Object.fromEntries(Object.entries(SQUAT).map(([bone, q]) => [bone, (sat[bone] ?? q).clone().slerp(q, over)]));
    },
  },
  [BOUND]: {
    body: "idle",
    seconds: 4,
    frames: 60,
    at: (p) => {
      const breath = wave(p) * 0.8;
      return {
        Spine1: bent(4 + breath),
        Spine2: bent(6 + breath),
        Neck: bent(3),
        Head: bent(1 + breath, wave(p, 1, 0.2) * 4),
        ...both((side, m) => ({
          [`${side}Arm`]: arm(side, [0.2 * m, -0.93, 0.2], [-0.4 * m, 0.2, 0.9]),
          [`${side}ForeArm`]: arm(side, [-0.42 * m, -0.2, 0.88], [-0.2 * m, 0.95, 0.1]),
          [`${side}Hand`]: arm(side, [-0.2 * m, -0.3, 0.93], [-0.2 * m, 0.95, 0.2]),
        })),
      };
    },
  },
  // (The arms of the embrace above, a little lower.)
  [KNEEL_HUG]: {
    body: "kneel",
    seconds: 4,
    frames: 60,
    at: (p) => {
      const breath = wave(p) * 0.8;
      return {
        Spine: bent(5, 0, 3),
        Spine1: bent(9 + breath, 0, 6),
        Spine2: bent(12 + breath, 0, 8),
        Neck: bent(14, 0, 12),
        Head: bent(16 + breath, 10, 12),
        RightArm: arm("Right", [-0.42, 0.12, 0.9], [0.3, 0.9, 0]),
        RightForeArm: arm("Right", [0.5, -0.3, 0.8], [0.2, 0.9, 0.2]),
        RightHand: arm("Right", [0.85, -0.45, 0.2], [0.3, 0.9, 0]),
        LeftArm: arm("Left", [0.5, -0.55, 0.65], [-0.2, 0.8, 0.4]),
        LeftForeArm: arm("Left", [-0.5, 0.05, 0.86], [0, 1, 0]),
        LeftHand: arm("Left", [-0.92, 0.1, 0.35], [0, 1, 0]),
      };
    },
  },
  // The left hand holds the cloth; the right draws the thread up and out, and comes back to it.
  [SEW]: {
    body: "sit",
    seconds: 2.8,
    frames: 84,
    at: (p) => {
      // Quick out, slower back.
      const out = smooth(Math.min(1, p / 0.4)) * (1 - smooth(Math.max(0, p - 0.45) / 0.5));
      return {
        Spine1: bent(8),
        Spine2: bent(13),
        Neck: bent(20),
        Head: bent(30 - 4 * out, -3 * out),
        LeftArm: arm("Left", [0.22, -0.88, 0.42], [-0.4, 0.4, 0.8]),
        LeftForeArm: arm("Left", [-0.42, -0.2, 0.88], [-0.3, 0.9, 0.1]),
        LeftHand: arm("Left", [-0.6, -0.3, 0.74], [-0.2, 0.9, 0.2]),
        RightArm: arm("Right", [-0.26 - 0.22 * out, -0.86 + 0.3 * out, 0.42], [0.4, 0.4, 0.8]),
        RightForeArm: arm("Right", [0.42 - 0.72 * out, -0.18 + 0.62 * out, 0.86], [0.3, 0.9, 0.1]),
        RightHand: arm("Right", [0.56 - 0.8 * out, -0.36 + 0.76 * out, 0.76], [0.3, 0.9, 0.1]),
      };
    },
  },
  [DOZE]: {
    body: "sit",
    seconds: 5,
    frames: 75,
    at: (p) => {
      const sink = smooth(Math.min(1, p / 0.7)) * (1 - smooth(Math.max(0, p - 0.76) / 0.2));
      return {
        Spine1: bent(9 + 3 * sink, 0, 4),
        Spine2: bent(14 + 5 * sink, 0, 7),
        Neck: bent(24 + 10 * sink, 0, 14),
        Head: bent(30 + 20 * sink, 4, 20),
        ...both((side, m) => ({
          [`${side}Arm`]: arm(side, [0.14 * m, -0.96, 0.2], [-0.3 * m, 0.2, 0.9]),
          [`${side}ForeArm`]: arm(side, [-0.3 * m, -0.4, 0.86], [-0.5 * m, 0.8, 0.2]),
          [`${side}Hand`]: arm(side, [-0.4 * m, -0.5, 0.76], [-0.5 * m, 0.7, 0.2]),
        })),
      };
    },
  },
  [TELL_GROUND]: {
    body: "sit",
    seconds: 4,
    frames: 60,
    hips: [0, -0.695, 0],
    at: (p) => {
      const [beat, slow] = [wave(p, 2), wave(p)];
      return {
        ...MADE[SIT_GROUND].at(p),
        Head: bent(-2 + beat * 1.5, slow * 9),
        RightArm: arm("Right", [-0.36, -0.78, 0.5], [0.2, 0.6, 0.7]),
        RightForeArm: arm("Right", [-0.16 - 0.14 * slow, 0.3 + 0.16 * beat, 0.92], [0.2, 0.9, -0.2]),
        RightHand: arm("Right", [-0.14 - 0.2 * slow, 0.36 + 0.24 * beat, 0.9], [0.5, 0.8, -0.2]),
      };
    },
  },
  [GROPE]: {
    body: "idle",
    seconds: 3.2,
    frames: 40,
    at: (p) => {
      const s = wave(p);
      const t = Math.sin(p * Math.PI * 4);
      return {
        Spine1: bent(7),
        Neck: bent(-4),
        Head: bent(-10),
        ...both((side, m) => {
          // One hand reaches as the other draws back, both sweeping to the sides.
          const reach = 0.5 + 0.5 * m * s;
          const across = (0.16 + 0.1 * t) * m + 0.12 * s;
          return {
            [`${side}Arm`]: arm(side, [0.3 * m + across * 0.5, -0.62 + 0.3 * reach, 0.5 + 0.3 * reach], [0, 0.8, 0.5]),
            [`${side}ForeArm`]: arm(side, [across, 0.12 + 0.06 * t * m, 0.96], [0, 1, 0]),
            [`${side}Hand`]: arm(side, [across * 1.2, 0.2, 0.95], [0, 1, -0.1]),
          };
        }),
      };
    },
  },
  [WEEP]: {
    body: "idle",
    seconds: 3,
    frames: 60,
    at: (p) => {
      const sob = wave(p, 3) * 1.4;
      return {
        Spine1: bent(8 + sob * 0.4),
        Spine2: bent(12 + sob),
        Neck: bent(20 + sob),
        Head: bent(30 + sob, wave(p) * 2),
        ...both((side, m) => ({
          [`${side}Arm`]: arm(side, [0.12 * m, -0.5, 0.86], [-0.6 * m, 0.6, 0.4]),
          [`${side}ForeArm`]: arm(side, [-0.4 * m, 0.88, 0.1], [-0.8 * m, -0.2, -0.5]),
          [`${side}Hand`]: arm(side, [-0.22 * m, 0.94, -0.22], [-0.9 * m, -0.2, -0.3]),
        })),
      };
    },
  },
  [WAVE]: { body: "idle", seconds: WAVE_SECONDS, frames: 62, at: (p) => ({ Head: bent(-4, -4), ...WAVING(p) }) },
  // (Two steps to each wave: as long as two walks.)
  [WAVE_WALK]: { body: "walk", goes: true, seconds: 1.0333, frames: 31, at: (p) => ({ Head: bent(-3), ...WAVING(p) }) },
};
export const CODE_CLIPS = Object.keys(MADE);

const rowsOf = (clips: Record<string, { start: number; frames: number }>) => Object.values(clips).reduce((n, c) => Math.max(n, c.start + c.frames), 0);
// (holdWalk.ts, imported above, has put its own in first.)
for (const { anim } of Object.values(MODELS as unknown as Record<string, { anim?: AnimData }>)) {
  if (anim?.family !== "mixamo" || !anim.clips[HOLD_WALK]) continue;
  let start = anim.clips[HOLD_WALK].start + anim.clips[HOLD_WALK].frames;
  for (const [name, { seconds, frames, goes, body }] of Object.entries(MADE)) {
    anim.clips[name] = { start, frames, seconds, stride: MADE[name].stride ?? (goes ? anim.clips[body].stride : 0) };
    start += frames;
  }
}

/** The clips with these after them. */
export function withCodeClips(set: ClipSet): ClipSet {
  if (!set.layout[HOLD_WALK]) return set;
  const { pose, hips, hipsBone } = poserOf(set);
  const layout = { ...set.layout };
  const tracks = { ...set.tracks };
  let start = rowsOf(set.layout);
  for (const [name, { body, goes, ease, share, seconds, frames, hips: moved, at }] of Object.entries(MADE)) {
    layout[name] = { start, frames, seconds, from: 0 };
    start += frames;
    const times = Array.from({ length: frames + 1 }, (_, k) => (k * seconds) / frames);
    const turns: Record<string, number[]> = {};
    for (const t of times) for (const [bone, q] of Object.entries(pose(body, goes ? t : 0, at(t / seconds), share ? share(t / seconds) : ease ? smooth(t / seconds / ease) : 1))) (turns[bone] ??= []).push(...q.toArray());
    const { from } = set.layout[body];
    const place = moved
      ? { bone: hipsBone, path: "translation" as const, ...(typeof moved === "function" ? { times, values: times.flatMap((t) => hips(...moved(t / seconds))) } : { times: [0], values: hips(...moved) }) }
      : set.tracks[body].filter((t) => t.path === "translation").map((t) => ({ ...t, times: Array.from(t.times, (q) => q - from) }))[0];
    tracks[name] = [...Object.entries(turns).map(([bone, values]): Track => ({ bone, path: "rotation", times, values })), ...(place ? [place] : [])];
  }
  return { ...set, layout, tracks };
}
