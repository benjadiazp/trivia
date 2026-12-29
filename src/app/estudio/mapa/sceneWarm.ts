// Pipelines made before they are drawn (scene.ts): the warms of the scene's
// layers (post.warm: compileAsync), one at a time, and the new draws that
// wait hidden until theirs are made instead of stopping a frame to compile.
import * as THREE from "three";
import type { createFrameWork } from "./frameWork";
import { BUDGET } from "./memory";

type Gpu = typeof import("./webgpu");
type Post = ReturnType<Gpu["createPost"]>;
type Reflections = ReturnType<Gpu["createReflections"]>;

export type SceneWarmDeps = {
  post: Post;
  scene: THREE.Scene;
  work: ReturnType<typeof createFrameWork>;
  isDisposed: () => boolean;
  requestRender: () => void;
  /** The water's mirror (made after this). */
  reflections: () => Reflections;
  /** The ground's pieces and batches (made after this). */
  terrainGroup: () => THREE.Object3D;
  /** What a story and the plants round the camera show that is hidden now (made after this). */
  hiddenLayers: () => THREE.Object3D[];
};

// The turns of the warms that wait (createSceneWarm), the lowest number first.
/** What waits for no new shader: its pipeline is made, or being made for another (webgpu/models.ts sameAs). It takes a millisecond or two, and none of the driver. */
export const WARM_KNOWN = -2;
/** The people a story's step names: at Jerusalén they waited ~8 s behind the town's fifty kinds of models. */
export const WARM_STORY = -1;
/** A town's houses. */
export const WARM_FIRST = 0;
/** The others of a step's scene, and what stands among them. */
export const WARM_CAST = 0.5;
export const WARM_NOW = 1;
export const WARM_FADE = 2;
export const WARM_LATER = 3;
/** How many warms of models wait for the GPU driver at once (enqueue `together`). On phones one: Safari is slow to compile, and its frames would pay. */
const TOGETHER = BUDGET.tier === "low" ? 1 : 4;

export function createSceneWarm(deps: SceneWarmDeps) {
  const { post, scene, work, requestRender } = deps;
  // Pipelines made before they are drawn (post.warm: compileAsync). One
  // compile at a time, so a phone's Safari, slow to compile, gets them one
  // after another between frames rather than all in one.
  // What the view needs now goes before what is made ready for later
  // (warmLater): the houses of a town flown to on a fresh page waited for the
  // weather, the water's mirror and the stories' hidden layers.
  // By turn: WARM_KNOWN, WARM_STORY, WARM_FIRST a town's houses, WARM_CAST, WARM_NOW,
  // WARM_FADE what copies fade through (they switch at once without it),
  // WARM_LATER. A turn given as a function is asked each time one is picked:
  // a model already waiting goes ahead when a story's step needs it.
  type Turn = number | (() => number);
  const waiting: { turn: Turn; together: boolean; start: (counted: boolean) => void }[] = [];
  let alone = false;
  // A warm whose shaders are being written (`building`) has the renderer to
  // itself: three keeps one state for the compile under way. Those `beside`
  // wait for the GPU driver only.
  let building = false;
  let beside = 0;
  // Those of WARM_KNOWN one after another, a few milliseconds at a go: a town
  // brings dozens, and together they were one long frame.
  let goSince = 0;
  const KNOWN_MS = 4;
  const next = () => {
    if (alone || building) return;
    let first = -1;
    let best = Infinity;
    waiting.forEach((w, i) => {
      const turn = typeof w.turn === "function" ? w.turn() : w.turn;
      if (turn < best) [first, best] = [i, turn];
    });
    if (first < 0) return;
    // (Nobody goes round the first in line: it starts as soon as those before it let it.)
    const { together } = waiting[first];
    const known = together && best === WARM_KNOWN;
    if (known) {
      // Beside however many: only those that would have the driver at work are counted.
      const now = performance.now();
      if (!goSince) {
        goSince = now;
        setTimeout(() => {
          goSince = 0;
          next();
        }, 0);
      } else if (now - goSince > KNOWN_MS) return;
    } else if (together && best < WARM_NOW ? beside >= TOGETHER : beside > 0) return;
    const entry = waiting.splice(first, 1)[0];
    if (together) {
      building = true;
      if (!known) beside++;
    } else alone = true;
    entry.start(!known);
  };
  /**
   * Runs `run` in its turn among the warms, one at a time. `together`: while
   * what it makes is wanted now (a turn before WARM_NOW), the next one starts
   * once this one says it only waits for the driver (`built`), a few at once.
   * Each kind of person is a pipeline of its own that takes the driver
   * 0.15-0.4 s on one of its threads: one after another, the teachers round
   * the boy Jesús came 2.5 s after him.
   */
  const enqueue = (run: (built: () => void) => unknown, turn: Turn = WARM_NOW, together = false) =>
    new Promise<unknown>((resolve, reject) => {
      const start = (counted: boolean) => {
        let wrote = false;
        const built = () => {
          if (wrote || !together) return;
          wrote = true;
          building = false;
          next();
        };
        void Promise.resolve()
          .then(() => run(built))
          .then(resolve, reject)
          .finally(() => {
            if (!together) alone = false;
            else if (counted) beside--;
            built();
            next();
          });
      };
      waiting.push({ turn, together, start });
      next();
    });
  // Shows a hidden subtree (and where it is) for the moment the scene is walked.
  const reveal = (root: THREE.Object3D) => () => {
    const kept: [THREE.Object3D, boolean, boolean][] = [];
    root.traverse((o) => {
      kept.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    for (let p = root.parent; p; p = p.parent) {
      kept.push([p, p.visible, p.frustumCulled]);
      p.visible = true;
    }
    return () => {
      for (const [o, v, f] of kept) {
        o.visible = v;
        o.frustumCulled = f;
      }
    };
  };
  /** Compiles what `target` (default: the scene as it is drawn now; `hidden`: also what is hidden in it) needs; resolves when done. */
  /** `hidden`: also what is hidden in `target`; or a function showing just what is to be compiled (and giving back how to hide it). */
  // `hold` false: the frames go on meanwhile (what is compiled must stay hidden till then).
  // `mirror`: for the water's mirror's pass instead (webgpu/reflections.ts; [reflections hook, row 48]).
  // `later`: after all that the view needs now.
  const warm = (target?: THREE.Object3D, hidden: boolean | (() => () => void) = false, hold = true, mirror = false, later = false): Promise<unknown> => {
    if (!post) return Promise.resolve();
    const run = () => {
      if (deps.isDisposed()) return undefined;
      if (mirror) {
        // Asked when the warm's turn comes (the mirror may have been turned off meanwhile).
        const into = deps.reflections()?.warmInto();
        if (!into) return undefined;
        const show = typeof hidden === "function" ? hidden : undefined;
        return post.warm(
          target,
          () => {
            const a = into.reveal();
            const b = show?.();
            return () => {
              b?.();
              a();
            };
          },
          hold,
          into
        );
      }
      return post.warm(target, typeof hidden === "function" ? hidden : target && hidden ? reveal(target) : undefined, hold);
    };
    return enqueue(run, later ? WARM_LATER : WARM_NOW);
  };
  // The first frame waits behind «Cargando» while the view's pipelines are
  // made (at most a few seconds); then, in idle time, what is hidden now
  // and will be needed at once later (the weather, the effects' passes).
  const warmLater = () =>
    work.add(
      "warm",
      (function* () {
        // The weather's layers, hidden until it rains, snows or storms.
        const weather = scene.getObjectByName("weather");
        // Its turn can come after a user has already started a story.
        // Keep drawing while the driver prepares the hidden layers.
        if (weather) void warm(weather, true, false, false, true);
        yield;
        // [reflections hook, row 48] The water's mirror's pipelines (its own
        // target and outputs), for what it would draw now: the first flight to
        // a lake no longer makes them inside its frames. Not held: held, it
        // froze the map for its 3 s cap after loading (the mirror's ground
        // pipelines are slow to make); unheld it ran with no page errors and
        // the roads drawn (the road mask warmNewDraws warns of: not seen).
        void warm(undefined, false, false, true, true);
        yield;
        // The ground's pieces and batches that draw nothing now (the wide and
        // detailed maps' batches under the finer tiles at a town): their
        // pipelines were made in the frame the camera first rose over them,
        // the start of a flight (hitch «lago»: one frame in eight of ~300 ms
        // with the light of the land's larger ground shader, the GPU process
        // compiling, almost no script). Unheld, shown only for the walk.
        void warm(deps.terrainGroup(), true, false, false, true);
        yield;
        // What a story shows that is hidden now: its own objects (the sea's
        // walls, Gabaón, Babilonia's hall, the tales: story.kit()) and the
        // plants and stones round the camera, shown only down low. «Contar la
        // historia» made their pipelines in its first frames (hitch «story»:
        // 13 of its 18, on production too). Unheld, shown only for the walk.
        for (const layer of deps.hiddenLayers()) void warm(layer, true, false, false, true);
        yield;
        // Then one frame with every effect's pass run at its present
        // strength (nothing shows): their pipelines made now, not in the
        // first lightning flash or a story's first shot.
        void enqueue(() => {
          if (deps.isDisposed()) return;
          post?.warmPasses();
          requestRender();
        }, WARM_LATER);
      })(),
      { idle: true, priority: 9 }
    );
  return { warm, warmLater, enqueue };
}

export type DrawWarmDeps = {
  controls: { addEventListener: (type: "start" | "end", fn: () => void) => void };
  /** The parents whose new children are watched (the models', the towns', the journeys' lines, Babilonia's river). */
  parents: () => THREE.Object3D[];
  reflections: Reflections;
  warm: ReturnType<typeof createSceneWarm>["warm"];
  requestRender: () => void;
  /** The first warm (behind «Preparando») is over. */
  firstWarmDone: () => boolean;
  walking: () => boolean;
  storyRunning: () => boolean;
  flying: () => boolean;
  /** Shots direct the camera (cinema.ts). */
  directing: () => boolean;
};

export function createDrawWarm(deps: DrawWarmDeps) {
  const { controls, reflections, warm, requestRender } = deps;
  // New draws (a model kind's when its file arrives; a year's town walls,
  // great buildings and blocks; the journeys' lines) have their pipelines made (compileAsync, all that came
  // together) before they are first drawn, instead of one by one inside the
  // frame that draws them: a year change made ~30 there, a 1.1-1.8 s frame
  // on the phone proxy. They wait hidden meanwhile; the frames go on (an
  // unheld warm: post.warm's `hold` false). Only while nobody steers the
  // view (the controls, a flight, a shot; a story's own flights and shots
  // excepted): then they show at once, compiled as drawn. The camera nudged up or down by the ground under it
  // (keepToGround) doesn't count: at a year change the courts and pads
  // change under it for seconds. A draw waits at most WARM_DRAWS_FOR.
  const WARM_DRAWS_FOR = 1500;
  const seenDraws = new WeakSet<THREE.Object3D>();
  // Each watched parent's child count and last child (a mesh swapped for a new one keeps the count).
  const drawCounts = new Map<THREE.Object3D, [number, THREE.Object3D | undefined]>();
  const waitingDraws = new Map<THREE.Object3D, { since: number; visible: boolean }>();
  // (`waits`: read by the models' layer, to tell whether a town's houses would show: webgpu/models.ts bring.)
  const wait = (d: THREE.Object3D, w: { since: number; visible: boolean }) => {
    waitingDraws.set(d, w);
    d.userData.waits = true;
  };
  const endWait = (d: THREE.Object3D) => {
    waitingDraws.delete(d);
    d.userData.waits = false;
  };
  let drawsWarming = false;
  // Steered by someone: the controls held (and their glide after), a flight, a shot.
  let steering = false;
  let steeredAt = 0;
  controls.addEventListener("start", () => (steering = true));
  controls.addEventListener("end", () => {
    steering = false;
    steeredAt = performance.now();
  });
  // For checking (scene.debug().drawWarm): new draws warmed before shown,
  // and those that came while the view was steered (compiled as drawn).
  const drawWarm = { warmed: 0, batches: 0, moving: 0, timedOut: 0 };
  const drawable = (o: THREE.Object3D) => (o as THREE.Mesh).isMesh === true;
  const warmNewDraws = (now: number) => {
    // The models' draws, the towns' meshes and the journeys' lines. Not the
    // scene's other children: a ground piece's material draws the road mask
    // when compiled (its updateBefore), which inside a compile step went to
    // the pass's outputs and broke the mask's pipeline.
    // [story hitch] And Babilonia's river, built when the view first comes near it.
    for (const parent of deps.parents()) {
      const kids = parent.children;
      const seen = drawCounts.get(parent);
      if (seen && kids.length === seen[0] && kids[kids.length - 1] === seen[1]) continue;
      drawCounts.set(parent, [kids.length, kids[kids.length - 1]]);
      // Those there by the end of the first warm are its (or are drawn as before).
      const quiet = deps.firstWarmDone() && now - steeredAt > 1000 && !steering && !deps.walking() && (deps.storyRunning() || (!deps.flying() && !deps.directing()));
      for (const k of kids)
        if (!seenDraws.has(k)) {
          seenDraws.add(k);
          // (`warmed`: it takes the place of one just like it, whose pipelines it
          // uses. Hidden for its warm, the Temple's platform went for a second
          // each time Jerusalén was built anew. So has a story's own model:
          // webgpu/models.ts makes its pipelines and hides it till then.)
          if (!drawable(k) || k.userData.warmed) continue;
          if (quiet) wait(k, { since: now, visible: k.visible });
          else drawWarm.moving++;
        }
    }
    if (!waitingDraws.size) return;
    // Steered, a removed draw or a wait too long: shown now, compiled as drawn.
    // A story's own flights and shots don't count: what it brings (its
    // people's models, the year's towns, Babilonia's river) comes far off
    // or in its first seconds, and waits hidden for its warm (at most
    // WARM_DRAWS_FOR) rather than stopping the frame while it compiles
    // (hitch «story»: 18 pipelines made in its frames, 5 its people's).
    const moving = steering || now - steeredAt < 300 || deps.walking() || (!deps.storyRunning() && (deps.flying() || deps.directing()));
    for (const [d, w] of waitingDraws)
      if (moving || !d.parent || now - w.since > WARM_DRAWS_FOR) {
        if (!drawsWarming || moving) drawWarm.timedOut++;
        d.visible = w.visible;
        endWait(d);
      }
    // Hidden each frame after their own parts have set them (the models set theirs every frame).
    for (const [d, w] of waitingDraws) {
      if (d.visible) w.visible = true;
      d.visible = false;
    }
    if (drawsWarming || !waitingDraws.size) return;
    drawsWarming = true;
    // One compile for all that came, in the layer they are drawn in (the
    // draws on screen find their pipelines made at once), the new ones shown
    // for the moment of the walk; started after this frame, not inside its
    // render.
    const batch = [...waitingDraws.keys()];
    const waits = [...waitingDraws.values()];
    drawWarm.batches++;
    drawWarm.warmed += batch.length;
    const showBatch = () => {
      const culled = batch.map((d) => d.frustumCulled);
      const shown = batch.map((d) => d.visible);
      for (const d of batch) {
        d.visible = true;
        d.frustumCulled = false;
      }
      return () =>
        batch.forEach((d, i) => {
          // One that waited too long is shown already (above): hidden again
          // here, nothing would ever show it (the journeys' lines, gone).
          d.visible = waitingDraws.has(d) ? false : shown[i] || waits[i].visible;
          d.frustumCulled = culled[i];
        });
    };
    // Walked by layer: the models', the towns' or the lines' group whole.
    const layers = [...new Set(batch.map((d) => d.parent!))];
    // [reflections hook, row 48] Those the water's mirror draws (houses, great
    // buildings, boats, masonry), for its pass too.
    const mirrored = !!reflections && batch.some((d) => (d.userData.reflect ?? ((d as THREE.Mesh).material as THREE.Material)?.userData?.reflect) === true);
    requestAnimationFrame(() => {
      void Promise.all([...layers.map((layer) => warm(layer, showBatch, false)), ...(mirrored ? layers.map((layer) => warm(layer, showBatch, false, true)) : [])]).finally(() => {
        for (const d of batch) {
          const w = waitingDraws.get(d);
          if (w) d.visible = w.visible;
          endWait(d);
        }
        drawsWarming = false;
        requestRender();
      });
    });
  };
  return { drawWarm, warmNewDraws };
}
