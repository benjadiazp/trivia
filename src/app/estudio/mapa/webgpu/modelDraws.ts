// Draws go through three stages: a model's level loads, its pipelines
// warm and its draws stay visible as long as readback shows demand.
// Only this registry changes the loaded mask shared with the cull.

import * as THREE from "three/webgpu";
import { WARM_CAST, WARM_FADE, WARM_FIRST, WARM_KNOWN, WARM_LATER, WARM_NOW, WARM_STORY } from "../sceneWarm";
import { LEAFY, MODELS, LEVELS, STAND_IN, TRIANGLE_BUDGET } from "../models";
import type { FrameWork } from "../frameWork";
import { CAST_LAYER } from "./shadows";
import type { AnimData } from "../animation";
import { windMove } from "./sway";
import {
  type Draw,
  type Level,
  MAX_MODELS,
  MAX_DRAWS,
  type WarmModel,
  L,
  CARD,
  STAND,
  FADE,
  VIEW_LISTS,
  CAST_CASCADES,
  CAST_FROM,
  CAST_LISTS,
  FADES,
  WANTS,
  CARD_SHOWN,
  LEAVES,
  PALM,
  LEVEL_SHOWN,
  CAST_SHOWN,
  REFLECTS,
  ASK_LOAD,
  ASK_SHOW,
  ASK_STAND,
} from "./modelLayout";
import type { ModelBuffers } from "./modelBuffers";
import type { createModelMaterials } from "./modelMaterials";
import { createModelAssets } from "./modelAssets";
import { createModelCards } from "./modelCards";

type DrawOptions = {
  scene: THREE.Scene;
  renderer: THREE.WebGPURenderer;
  group: THREE.Group;
  buffers: ModelBuffers;
  materials: ReturnType<typeof createModelMaterials>;
  addLegs: (index: number, data: AnimData, texture: THREE.DataTexture) => void;
  requestRender: (quiet?: boolean) => void;
  work?: FrameWork;
  warm?: WarmModel;
};

export function createModelDraws({ scene, renderer, group, buffers, materials, addLegs, requestRender, work, warm }: DrawOptions) {
  const { S, W, casts, counts, wanted, loadedMask, offsets, drawCounter, args, kindRow, writeDraw, capU } = buffers;
  const { materialFor } = materials;
  const isFade = (slot: number) => slot >= FADE && slot < VIEW_LISTS;
  const modelIndex = new Map<string, number>();
  const modelNames: string[] = [];
  const indexOf = (model: string) => {
    let i = modelIndex.get(model);
    if (i === undefined) {
      i = modelNames.length;
      if (i >= MAX_MODELS) throw new Error("too many models");
      modelIndex.set(model, i);
      if (model === "date-palm") {
        loadedMask.array[i] |= PALM;
        loadedDirty = true;
      }
      if (LEAFY.has(model)) {
        loadedMask.array[i] |= LEAVES;
        loadedDirty = true;
      }
      if (reflects(model)) {
        loadedMask.array[i] |= REFLECTS;
        loadedDirty = true;
      }
      modelNames.push(model);
    }
    return i;
  };

  /** The copies that may carry a tint (models.ts `tint`): the houses. */
  const tintable = (model: string) => model.startsWith("house-");

  /** [reflections hook, row 48] Which models the mirror draws: the houses, the great buildings, walls and gates, the boats and ships (not people, animals or trees). */
  const reflects = (model: string) => MODELS[model]?.kind === "hero" || /^(house|rahab-house|wall-|city-gate|fishing-boat|merchant-ship|tent)/.test(model);
  const draws: Draw[] = [];
  // --- Loading levels (as models.ts) -----------------------------------------------
  let loadedDirty = false;
  let disposed = false;
  // Asked for by name (bring): their pipelines go before the rest's.
  const sooner = new Set<string>();
  const markLoaded = (model: string, level: number) => {
    loadedMask.array[indexOf(model)] |= 1 << level;
    loadedDirty = true;
  };
  /** What a story's step needs first (`prefer`): each model's turn among the warms. */
  let asked = new Map<string, number>();
  const turnOf = (model: string) => Math.min(asked.get(model) ?? WARM_NOW, model.startsWith("house-") || sooner.has(model) ? WARM_FIRST : Infinity);
  /**
   * The lightest level of each, and of those a shot comes close to the finest
   * too, at once: read meanwhile if there is no list to draw them from yet.
   * A thing's (a tree's) finest first: its lightest is a cloud of flat shards from near.
   */
  // (And what a town asked for before there was a list, `bring`.)
  const early: [string, number][] = [];
  const loadEarly = (model: string, level: number) => {
    if (capU.value) return load(model, level);
    early.push([model, level]);
    assets.prefetch(model, level);
  };
  const loadAsked = () => {
    if (capU.value) for (const [model, level] of early.splice(0)) load(model, level);
    const get = (model: string, level: number) => {
      if (capU.value) load(model, level);
      else assets.prefetch(model, level);
    };
    // Whom the step names, in one level each before anybody's second, then its crowd, then the next step's.
    const of = (turn: number) => [...asked.keys()].filter((model) => asked.get(model) === turn);
    const both = (named: string[]) => {
      for (const model of named) get(model, MODELS[model]?.anim ? L - 1 : 0);
      for (const model of named) get(model, MODELS[model]?.anim ? 0 : L - 1);
    };
    both(of(WARM_STORY));
    for (const model of of(WARM_CAST)) get(model, L - 1);
    both(of(WARM_LATER));
  };

  // Builds the draws' shaders off the frame, then lets them be drawn. The
  // warm compiles stand-ins (the same geometry, material and per-draw data,
  // always visible, under a parent of their own that compileAsync walks):
  // the draws themselves are hidden until then, and compileAsync skips
  // what is hidden. They share the draws' cache key (shareShaders,
  // webgpu/index.ts), so the frame finds the shaders made.
  /**
   * What the pipelines of these draws are told apart by: materials of the same
   * nodes (bodyMaterial), and the same kinds of numbers for each vertex.
   */
  const sameAs = (meshes: THREE.Mesh[]) =>
    meshes.map(
      ({ geometry, material }) =>
        `${(material as THREE.NodeMaterial).positionNode?.id}|${Object.entries(geometry.attributes)
          .map(([name, a]) => `${name}:${a.array.constructor.name}${a.itemSize}${a.normalized}`)
          .sort()}`
    );
  /** Those whose warm has begun: another like them need not wait its turn. */
  const begun = new Set<string>();
  // A page kept by the Back button keeps its timers and everything they capture.
  const lates = new Set<number>();
  const warmDraws = (meshes: THREE.Mesh[], turn: () => number, capMs = 10000): Promise<unknown> => {
    const same = sameAs(meshes);
    const holder = new THREE.Group();
    holder.matrixWorldAutoUpdate = false;
    holder.children = meshes.map((mesh) => {
      const c = new THREE.Mesh(mesh.geometry, mesh.material);
      c.count = mesh.count;
      c.userData = mesh.userData;
      c.castShadow = mesh.castShadow;
      c.receiveShadow = mesh.receiveShadow;
      c.frustumCulled = false;
      c.matrixWorldAutoUpdate = false;
      return c;
    });
    holder.userData.begun = () => same.forEach((k) => begun.add(k));
    const ready = () => {
      for (const mesh of meshes) {
        const d = draws[mesh.userData.draw as number];
        if (d?.mesh !== mesh) continue;
        d.ready = true;
        // Shown from now: the cull puts the copies in this level's list with
        // the next frame, and a draw made more than 2 s ago was taken for an
        // empty one till a read-back found them: gone meanwhile.
        d.seen = performance.now() / 1000;
      }
    };
    // A warm that never settles must not keep them hidden for good: past
    // 10 s they are drawn anyway (built in the frame, as before). The fades,
    // last in line and missed by nobody, may wait for all the others.
    let timer = 0;
    const late = new Promise<void>((resolve) => {
      timer = window.setTimeout(resolve, capMs);
      lates.add(timer);
    });
    const compiled = warm!(holder, undefined, () => same.every((k) => begun.has(k)) ? WARM_KNOWN : turn());
    return Promise.race([compiled, late]).catch(() => {}).finally(() => {
      clearTimeout(timer);
      lates.delete(timer);
      if (!disposed) ready();
    });
  };

  // The indirect offset belongs to the geometry, so each draw needs its
  // own geometry object even when the underlying attributes are shared.
  const sharedGeometry = (source: THREE.BufferGeometry) => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(source.attributes)) geometry.setAttribute(name, a);
    if (source.index) geometry.setIndex(source.index);
    return geometry;
  };
  const indirect = (geometry: THREE.BufferGeometry, count: number, model: number, slot: number) => {
    const d = draws.length;
    args.array.set([count, 0, 0, 0, 0], d * 5);
    geometry.setIndirect(args, d * 20);
    drawCounter.array[d] = model * S + slot;
  };
  /**
   * The draws that cast a part's shadow: one per cascade this level casts
   * in, of that cascade's list alone. Before, every draw of the view went
   * into all three maps, with every copy in the view placed again for each
   * (kilometres of houses for a map 80 m wide), only to be thrown away.
   */
  const addCasters = (lvl: Level, level: number, main: THREE.Mesh) => {
    const from = draws[main.userData.draw as number];
    const m = main.userData.model as number;
    for (let c = 0; c <= Math.min(level, CAST_CASCADES - 1); c++) {
      const d = draws.length;
      if (d >= MAX_DRAWS) return;
      const slot = CAST_FROM[c] + level - c;
      const g = sharedGeometry(main.geometry);
      indirect(g, from.tris * 3, m, slot);
      const mesh = new THREE.Mesh(g, main.material);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.count = capU.value;
      // Seen by that cascade's camera alone (shadows.ts).
      mesh.layers.set(CAST_LAYER + c);
      mesh.userData = { ...main.userData, listBase: slot * capU.value + offsets.array[m], level: slot, draw: d, reflect: false };
      writeDraw(d, mesh);
      group.add(mesh);
      // Not drawn until the GPU says a copy is near its map.
      draws.push({ mesh, counter: m * S + slot, tris: from.tris, seen: -Infinity, ready: true });
      lvl.draws.push(draws[d]);
    }
  };
  const addDraws = (model: string, level: number, lvl: Level) => {
    const m = indexOf(model);
    const fades: THREE.Mesh[] = [];
    const mains: THREE.Mesh[] = [];
    for (const fade of FADES ? [false, true] : [false])
    lvl.parts.forEach((p) => {
      const d = draws.length;
      if (d >= MAX_DRAWS) return;
      const slot = fade ? FADE + level : level;
      const g = sharedGeometry(p.geometry);
      const count = p.geometry.index ? p.geometry.index.count : p.geometry.getAttribute("position").count;
      indirect(g, count, m, slot);
      const anim = lvl.anim && lvl.texture && p.geometry.getAttribute("skinIndex") ? { texture: lvl.texture, kind: kindRow(lvl.anim, lvl.texture, model), smooth: level === 0 } : null;
      const wind = windMove(model);
      const mesh = new THREE.Mesh(g, materialFor(p.material, !!anim, tintable(model), fade, wind));
      mesh.frustumCulled = false;
      // Its shadow is cast by the draws of the cascades' own lists (below).
      mesh.castShadow = false;
      // Without the shadow maps, what stands in the temple's courts and
      // porticoes asks for their shade (sunShade.ts), and houses and people
      // for that of the houses round them (streetShade.ts).
      mesh.receiveShadow = casts || !!anim || tintable(model) || model.startsWith("temple-");
      // The instance count comes from the arguments; this marks it
      // instanced, as in the test it was proven with.
      mesh.count = capU.value;
      mesh.userData = {
        // One shader for every draw of this material (webgpu/index.ts shareShaders).
        sharedShader: true,
        anim,
        listBase: slot * capU.value + offsets.array[m],
        // The list it draws (FADE + level for a fade draw).
        level: slot,
        model: m,
        local: p.local.clone(),
        localInverse: p.local.clone().invert(),
        localNormal: new THREE.Matrix3().getNormalMatrix(p.local),
        draw: d,
        // [reflections hook, row 48] In the water's mirror or not (whatever its material says).
        reflect: reflects(model),
        // A step's own: hidden till its warm below, not a second time for the scene's (sceneWarm.ts).
        // (What the water mirrors still needs the scene's, which makes the mirror's too.)
        warmed: !!warm && asked.has(model) && !reflects(model),
      };
      writeDraw(d, mesh);
      group.add(mesh);
      draws.push({ mesh, counter: m * S + slot, tris: count / 3, seen: performance.now() / 1000, ready: !warm });
      lvl.draws.push(draws[d]);
      (fade ? fades : mains).push(mesh);
    });
    if (casts) for (const mesh of mains) addCasters(lvl, level, mesh);
    args.needsUpdate = true;
    drawCounter.needsUpdate = true;
    // The level is drawn only once its shaders are built, off the frame: the
    // cull keeps the copies on the level, card or stand-in already in until
    // then. Built in the frame that first drew them, the people's and
    // houses' shaders (30-80 ms each on the phone proxy, TSL to WGSL on the
    // CPU) stopped the picture for seconds after the map loaded (owner,
    // 2026-12-18, the iPhone).
    // Its draws stay hidden until then too: three builds the shader of any
    // mesh it is asked to draw, even with no copies in its list.
    if (warm && mains.length) {
      void warmDraws(mains, () => turnOf(model)).finally(() => {
        if (disposed) return;
        markLoaded(model, level);
        requestRender();
      });
    } else markLoaded(model, level);
    // Its copies fade only once the fade draws' pipelines are made, off the
    // frame: made in it, they stopped the frame; skipped until made (the
    // scene's draws, scene.ts drawAsync), a copy in the band blinked out.
    const fadeReady = () => {
      if (disposed) return;
      fadesReady.add(m * L + level);
      requestRender();
    };
    if (!FADES) {
      // No fade draws: the cull never finds this level's fade bit.
    } else if (warm && fades.length) void warmDraws(fades, () => WARM_FADE, 40000).finally(fadeReady);
    else fadeReady();
    if (level === L - 1) cards.loaded(model, lvl.parts);
    requestRender();
  };

  // --- Cards and stand-ins, past the last level ---------------------------------------
  // One draw each per model, from its CARD or STAND list.
  const addOne = (model: string, slot: number, geometry: THREE.BufferGeometry, material: THREE.Material, data: Record<string, unknown>) => {
    const m = indexOf(model);
    const d = draws.length;
    if (d >= MAX_DRAWS) return;
    const count = geometry.index ? geometry.index.count : geometry.getAttribute("position").count;
    indirect(geometry, count, m, slot);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = casts && slot === STAND;
    mesh.count = capU.value;
    mesh.userData = { ...data, sharedShader: true, listBase: slot * capU.value + offsets.array[m], level: slot, model: m, draw: d, reflect: reflects(model) /* [reflections hook, row 48] */ };
    writeDraw(d, mesh);
    group.add(mesh);
    draws.push({ mesh, counter: m * S + slot, tris: count / 3, seen: performance.now() / 1000, ready: true });
    args.needsUpdate = true;
    drawCounter.needsUpdate = true;
    markLoaded(model, slot);
    requestRender();
  };

  const assets = createModelAssets({ renderer, work, addDraws, addLegs: (model, anim, texture) => addLegs(indexOf(model), anim, texture) });
  const { levels, load } = assets;
  const cards = createModelCards({
    scene, renderer, work, warm, inputs: materials.cardInputs, addOne,
    lightest(model) {
      indexOf(model);
      load(model, L - 1);
      return levels.get(model)?.[L - 1];
    },
  });
  const addStandIn = (model: string) => {
    if (!(loadedMask.array[indexOf(model)] & (1 << STAND))) cards.addStandIn(model);
  };

  // Eased down while the frame draws more than TRIANGLE_BUDGET (read back),
  // back up when well under it.
  let budgetBias = 1;
  let trailing = 0;
  // The last jump of the camera (s), and the read-backs begun since.
  let jumpAt = -1;
  let jumpReads = 0;
  const fadesReady = new Set<number>();
  const shownBits = new Uint32Array(MAX_MODELS);
  const hiddenBits = new Uint32Array(MAX_MODELS);
  // --- Reading back what the GPU wanted, and what it drew ----------------------------
  let reading = false;
  let lastRead = 0;
  const stats = { draws: 0, tris: 0, copies: 0 };
  // Read back into two buffers kept for good, and only the models known: a
  // new buffer per read (and the whole 160 kB of draw arguments, 5 times a
  // second) was most of this file's garbage. The lists' lengths (`counts`)
  // say the same as the arguments: each draw's count is its list's.
  const wantedBack = new THREE.ReadbackBuffer(wanted.array.byteLength);
  const countsBack = new THREE.ReadbackBuffer(counts.array.byteLength);
  wantedBack.name = "models-wanted";
  countsBack.name = "models-counts";
  const counted = new Uint8Array(MAX_MODELS * S);
  // ?depurar: the copies each draw had at the last read-back, the models
  // hidden by hand and a level-of-detail scale set by hand (to look at a
  // card and its model side by side).
  let lastDrawn: number[] = [];
  let hidden: Set<string> | null = null;
  /** The models drawn at least once (`seen`). */
  const seenOnce = new Set<string>();
  let lodByHand: number | null = null;
  const readBack = async () => {
    reading = true;
    const since = jumpAt;
    const models = modelNames.length;
    try {
      const [w, c] = await Promise.all([
        renderer.getArrayBufferAsync(wanted, wantedBack as never, 0, Math.max(1, models * W) * 4),
        renderer.getArrayBufferAsync(counts, countsBack as never, 0, Math.max(1, models * S) * 4),
      ]);
      if (disposed) return;
      const want = new Uint32Array((w as unknown as THREE.ReadbackBuffer).buffer as ArrayBuffer);
      let any = false;
      for (let m = 0; m < models; m++) {
        for (let l = 0; l < L; l++)
          if (want[m * W + l]) {
            any = true;
            if (want[m * W + l] & (ASK_LOAD | ASK_SHOW)) load(modelNames[m], l);
          }
        if (want[m * W + L]) {
          any = true;
          cards.wantCard(modelNames[m]);
        }
        for (let l = L + 1; l < W; l++) if (want[m * W + l]) any = true;
      }
      if (any) {
        wanted.array.fill(0);
        wanted.needsUpdate = true;
      }
      const drawn = new Uint32Array((c as unknown as THREE.ReadbackBuffer).buffer as ArrayBuffer);
      lastDrawn = draws.map((d) => (d.counter < drawn.length ? drawn[d.counter] : 0));
      let dc = 0;
      let tris = 0;
      let copies = 0;
      counted.fill(0);
      const at = performance.now() / 1000;
      // Asleep (update) until now: the map may be still, so draw again to show it.
      const wake = (d: Draw) => {
        if (d.ready && at - d.seen >= 2) requestRender();
        d.seen = at;
      };
      // Fade draws and cards asked to be shown (the cull's FADE bits).
      for (const d of draws) {
        const ud = d.mesh.userData;
        const slot = ud.level as number;
        if (slot >= VIEW_LISTS ? want[ud.model * W + WANTS + slot - VIEW_LISTS] : slot >= FADE ? want[ud.model * W + L + 1 + slot - FADE] : slot === CARD && want[ud.model * W + L]) wake(d);
        else if (slot === STAND && want[ud.model * W] & ASK_STAND) wake(d);
        // And a level some copy asked to go to, or is fading into or out of: it is the one drawn as the fade ends.
        else if (slot < L && (want[ud.model * W + slot] & ASK_SHOW || want[ud.model * W + L + 1 + slot] || drawn[ud.model * S + FADE + slot])) wake(d);
      }
      for (const d of draws) {
        const n = d.counter < drawn.length ? drawn[d.counter] : 0;
        if (!n) continue;
        wake(d);
        // The shadow maps' draws are not the view's (the triangle budget is for those).
        if ((d.mesh.userData.level as number) >= VIEW_LISTS) continue;
        dc++;
        tris += n * d.tris;
        if (!counted[d.counter]) {
          counted[d.counter] = 1;
          copies += n;
        }
      }
      // The draws a jump woke (update) that two read-backs begun since found
      // empty: hidden again. Not those of a step's own models, few and moving
      // in and out of the picture.
      if (since === jumpAt && ++jumpReads === 2)
        for (const d of draws) if (d.seen === jumpAt && (asked.get(modelNames[d.mesh.userData.model]) ?? WARM_LATER) === WARM_LATER) d.seen = -Infinity;
      stats.draws = dc;
      stats.tris = tris;
      stats.copies = copies;
      const was = budgetBias;
      if (tris > TRIANGLE_BUDGET) budgetBias = Math.max(0.35, budgetBias * 0.85);
      else if (tris < TRIANGLE_BUDGET * 0.75 && budgetBias < 1) budgetBias = Math.min(1, budgetBias * 1.08);
      if (budgetBias !== was) requestRender();
    } catch {
      // The renderer went away meanwhile (the page closed).
    } finally {
      // Mapped until released, and a mapped one can't be read into again.
      wantedBack.release();
      countsBack.release();
      reading = false;
    }
  };

  const prepare = (now: number, dt: number, jumped: boolean) => {
    // Each draw costs the renderer some 50 µs of CPU even when the GPU's
    // list for it is empty; most are (the levels and cards of models out
    // of view or range). A draw whose list was empty in the read-backs of
    // the last two seconds is left out; it comes back with the first
    // read-back that finds copies in it or asking for it (a fifth of a second
    // later at most). Before the cull, which must know what this frame shows.
    // (Seconds with frames: after a rest of the map, with life off, all would
    // be two seconds old at once and gone from its first frame. Half a second
    // of a long frame still counts, or a slow machine would never let a draw
    // sleep; and the jump's mark moves with its draws, which readBack tells
    // by it.)
    if (dt > 0.5) {
      const rest = dt - 0.5;
      for (const d of draws) d.seen = Math.min(now, d.seen + rest);
      jumpAt = Math.min(now, jumpAt + rest);
    }
    // A jump of the camera (a cut in a story's shots, a seek, the end of a
    // flight) needs draws the last views didn't: all are shown again until
    // two read-backs have told which (readBack).
    if (jumped) {
      for (const d of draws) d.seen = now;
      jumpAt = now;
      jumpReads = 0;
    }
    // The levels, fade draws and cards shown now, for the cull. (`waits`: hidden by the scene, sceneWarm.ts.)
    shownBits.fill(0);
    hiddenBits.fill(0);
    for (const d of draws) {
      const ud = d.mesh.userData;
      d.mesh.visible = d.ready && now - d.seen < 2 && !hidden?.has(modelNames[ud.model]);
      const slot = ud.level as number;
      const on = d.mesh.visible && !ud.waits;
      if (slot < L) (on ? shownBits : hiddenBits)[ud.model] |= 1 << (LEVEL_SHOWN + slot);
      else if (slot >= VIEW_LISTS) (on ? shownBits : hiddenBits)[ud.model] |= 1 << (CAST_SHOWN + slot - VIEW_LISTS);
      else if (!on) continue;
      else if (isFade(slot) && fadesReady.has(ud.model * L + slot - FADE)) shownBits[ud.model] |= 1 << slot;
      else if (slot === CARD) shownBits[ud.model] |= 1 << CARD_SHOWN;
    }
    const keep = ~(((1 << L) - 1) << FADE) & ~(1 << CARD_SHOWN) & ~(((1 << L) - 1) << LEVEL_SHOWN) & ~(((1 << CAST_LISTS) - 1) << CAST_SHOWN);
    const lm = loadedMask.array as Uint32Array;
    for (let m = 0; m < modelNames.length; m++) {
      // (A level of several parts: all of them.)
      const next = ((lm[m] & keep) | (shownBits[m] & ~hiddenBits[m])) >>> 0;
      if (next !== lm[m]) {
        lm[m] = next;
        loadedDirty = true;
      }
    }
    if (loadedDirty) {
      loadedDirty = false;
      loadedMask.needsUpdate = true;
    }
  };

  const read = (now: number) => {
    if (!reading && now - lastRead > 0.2) {
      lastRead = now;
      readBack();
    } else if (!trailing) {
      // A frame that read nothing back: one more a little later does, so
      // the map comes to rest with the draws its last view needs.
      trailing = window.setTimeout(() => {
        trailing = 0;
        requestRender(true);
      }, 250);
    }
  };

  return {
    indexOf, modelIndex, modelNames, draws, levels, prepare, read, stats,
    get budgetBias() { return budgetBias; },
    get lodByHand() { return lodByHand; },
    bakeCard: cards.bakeCard,
    cardsPending: cards.pending,
    /** Prepare one model per scheduler step before publishing a large placement. */
    stage(m: number) {
      const model = modelNames[m];
      if (levels.get(model)?.[L - 1] && (!STAND_IN[model] || loadedMask.array[m] & (1 << STAND))) return false;
      load(model, L - 1);
      addStandIn(model);
      return true;
    },
    setOffsets(counts: Map<number, number>) {
      let offset = 0;
      for (const [m, count] of counts) {
        offsets.array[m] = offset;
        offset += count;
      }
      offsets.needsUpdate = true;
      draws.forEach((d, i) => {
        d.mesh.userData.listBase = d.mesh.userData.level * capU.value + offsets.array[d.mesh.userData.model];
        writeDraw(i, d.mesh);
      });
      // The lightest level of every model at once (the GPU asks for nearer ones).
      for (const model of counts.keys()) {
        load(modelNames[model], L - 1);
        addStandIn(modelNames[model]);
      }
      loadAsked();
    },
    bring(nearest: Map<string, number>, lod: number) {
      for (const [model, d] of nearest) {
        sooner.add(model);
        loadEarly(model, L - 1);
        const level = LEVELS.findIndex((l) => d < l.until * lod);
        if (level >= 0) loadEarly(model, level);
      }
      return () =>
        [...nearest.keys()].every((model) => {
          const list = levels.get(model) ?? [];
          if (list[L - 1] === "failed") return true;
          // One of its levels in, and its draws not kept hidden while their pipelines are made (sceneWarm.ts).
          return list.some((lvl, l) => typeof lvl === "object" && loadedMask.array[indexOf(model)] & (1 << l) && lvl.draws.every((d) => !d.mesh.userData.waits));
        });
    },
    /**
     * A story's step begins: the people it names (`named`) have their files
     * read and their pipelines made before anything else, then the rest of
     * its scene (`cast`). `ahead`: the next step's people, after all the rest.
     */
    prefer(named: string[], cast: string[]) {
      asked = new Map([...cast.map((m) => [m, WARM_CAST] as const), ...named.map((m) => [m, WARM_STORY] as const)]);
      loadAsked();
    },
    ahead(named: string[]) {
      // (One asked for already, by this step or the town, keeps its turn.)
      for (const m of named) if (!asked.has(m) && !levels.has(m)) asked.set(m, WARM_LATER);
      loadAsked();
    },
    seen(model: string) {
      if (seenOnce.has(model)) return true;
      const m = indexOf(model);
      if (!((loadedMask.array as Uint32Array)[m] & ~(REFLECTS | LEAVES))) return false;
      const drawn = draws.some(({ mesh }, i) => lastDrawn[i] > 0 && mesh.visible && mesh.userData.model === m && (mesh.userData.level as number) <= CARD);
      if (drawn) seenOnce.add(model);
      return drawn;
    },
    /** ?depurar: what each draw holds (model, slot: 0-2 levels, 3 card, 4 stand-in; copies at the last read-back). */
    drawn: () => draws.map((d, i) => ({ model: modelNames[d.mesh.userData.model], slot: d.mesh.userData.level as number, copies: lastDrawn[i] ?? 0, tris: (lastDrawn[i] ?? 0) * d.tris })).filter((d) => d.copies > 0),
    /** Whether half of these models are in, one of their levels or their card (the rest may never be asked for by this view). */
    ready(models: Set<string>) {
      const mask = loadedMask.array as Uint32Array;
      const bits = ((1 << L) - 1) | (1 << CARD);
      let n = 0;
      modelNames.forEach((name, m) => {
        if (models.has(name) && mask[m] & bits) n++;
      });
      return n * 2 >= models.size;
    },
    /** ?depurar: these models not drawn (null: all drawn again). */
    hide(models: string[] | null) {
      hidden = models ? new Set(models) : null;
      requestRender();
    },
    /** ?depurar: the level-of-detail scale by hand (tiny: every copy a card; null: as measured). */
    setLodScale(scale: number | null) {
      lodByHand = scale;
      requestRender();
    },
    inspect: async () => {
      const a = new Uint32Array((await renderer.getArrayBufferAsync(args)) as ArrayBuffer);
      return draws.map((d, i) => ({ model: modelNames[d.mesh.userData.model], level: d.mesh.userData.level, copies: a[i * 5 + 1], tris: d.tris }));
    },
    partsOf: assets.partsOf,
    dispose() {
      disposed = true;
      clearTimeout(trailing);
      for (const id of lates) clearTimeout(id);
      for (const draw of draws) draw.mesh.geometry.dispose();
      materials.dispose();
      cards.dispose();
      assets.dispose();
      wantedBack.dispose();
      countsBack.dispose();
    },
  };
}
