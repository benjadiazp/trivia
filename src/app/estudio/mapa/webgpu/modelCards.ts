// Distant models draw as textured cards or simple house blocks. Pages,
// pending downloads and fallback bakes share the lifetime of this renderer.

import * as THREE from "three/webgpu";
import CARDS from "@/data/cards.json";
import {
  Fn,
  If,
  asin,
  atan,
  cameraPosition,
  cross,
  float,
  floor,
  select,
  smoothstep,
  mix,
  normalGeometry,
  normalLocal,
  positionGeometry,
  positionLocal,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { pictureLoader } from "../gltf";
import { BUDGET } from "../memory";
import { MODELS, STAND_IN } from "../models";
import { COLS, ELEVATIONS, ROWS, bakeDepth, bakeImpostorSteps, bakeLight, cardShade, cardTile, type Impostor } from "../impostors";
import { runAll, type FrameWork } from "../frameWork";
import { onMasonryMaps } from "../masonry";
import { facade } from "./blocks";
import { cardCode, cardDress, dressAlbedo, dressable, zoneOf } from "./dress";
import { u, type N } from "./common";
import { PROCEDURAL } from "../buildings";
import { masonryNodeMaterial, standardNodeMaterial } from "./materials";
import { snowLies } from "./weather";
import { HOISTED, SAIL_DEEP, YARD, frondGreen, windMove } from "./sway";
import { giCardFactor, withGi } from "./gi";
import { type Part, type Level, type WarmModel, CARD, STAND } from "./modelLayout";
import type { CardInputs } from "./modelMaterials";

/** A card baked offline (scripts/bake-cards.mjs): its KTX2, tile (normal budget), size and middle (metres). */
type OfflineCard = { file: string; tile: number; size: number; middle: number; from: string };

type CardOptions = {
  scene: THREE.Scene;
  renderer: THREE.WebGPURenderer;
  work?: FrameWork;
  warm?: WarmModel;
  inputs: CardInputs;
  lightest: (model: string) => Level | "loading" | "failed" | undefined;
  addOne: (model: string, slot: number, geometry: THREE.BufferGeometry, material: THREE.Material, data: Record<string, unknown>) => void;
};

export function createModelCards({ scene, renderer, work, warm, inputs, lightest, addOne }: CardOptions) {
  let disposed = false;
  const { vertex, copyAt, standing, originNode, frameNode, copyTint, tintAlbedo, fadeKeep } = inputs;

  // The copy's turn about the vertical (its yaw), as placeCopy.
  const turnBy = (yaw: N) => {
    const c = yaw.cos();
    const s = yaw.sin();
    return (v: N) => vec3(c.mul(v.x).add(s.mul(v.z)), v.y, s.negate().mul(v.x).add(c.mul(v.z)));
  };
  // --- Card pages: the cards share array textures ---------------------------------------
  // A page is one array texture of a tile size, a model's card one layer of
  // it: one material (one pipeline, one binding) per page instead of one per
  // model kind, and the memory only of the kinds near enough to be cards.
  // Baked here (`target`, RGBA8), or baked offline (scripts/bake-cards.mjs:
  // KTX2, kept compressed; `key` their format and size, layers written in
  // place).
  type Page = { tile: number; layers: number; used: number; texture: THREE.Texture; target?: THREE.RenderTarget; key?: string };
  const pages: Page[] = [];
  /** A compressed page with room for a card of this format and size. */
  const compressedPage = (tex: THREE.CompressedTexture, mips: { data: ArrayBufferView; width: number; height: number }[]) => {
    const key = `${tex.format}:${tex.type}:${mips[0].width}x${mips[0].height}:${mips.length}`;
    let page = pages.find((p) => p.key === key && p.used < p.layers);
    if (!page) {
      const tile = mips[0].height / ROWS;
      const layers = tile >= 128 ? 8 : 16;
      const levels = mips.map((m) => ({ data: new Uint8Array(m.data.byteLength * layers), width: m.width, height: m.height }));
      const arr = new THREE.CompressedArrayTexture(levels as never, mips[0].width, mips[0].height, layers, tex.format as THREE.CompressedPixelFormat, tex.type);
      arr.colorSpace = tex.colorSpace;
      arr.minFilter = THREE.LinearMipmapLinearFilter;
      arr.magFilter = THREE.LinearFilter;
      arr.generateMipmaps = false;
      arr.name = `cards-${tile}-ktx2`;
      arr.needsUpdate = true;
      page = { tile, layers, used: 0, texture: arr, key };
      pages.push(page);
    }
    return page;
  };
  /** Copies an offline card's pictures into a layer of its page. */
  const placeCompressed = (page: Page, layer: number, mips: { data: ArrayBufferView; width: number; height: number }[]) => {
    const arr = page.texture as THREE.CompressedArrayTexture;
    mips.forEach((m, i) => {
      const bytes = new Uint8Array(m.data.buffer, m.data.byteOffset, m.data.byteLength);
      ((arr.mipmaps as unknown as { data: Uint8Array }[])[i].data).set(bytes, layer * bytes.byteLength);
    });
    arr.addLayerUpdate(layer);
    arr.needsUpdate = true;
  };
  const pageFor = (tile: number) => {
    let page = pages.find((p) => p.target && p.tile === tile && p.used < p.layers);
    if (!page) {
      // Fewer layers of the larger tile: a page of houses is 17 MB, of people 8 MB.
      const layers = tile >= 128 ? 8 : 16;
      const target = new THREE.RenderTarget(COLS * tile, ROWS * tile, {
        depth: layers,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        depthTexture: bakeDepth(renderer as unknown as Parameters<typeof bakeDepth>[0], tile),
      });
      target.texture.name = `cards-${tile}`;
      page = { tile, layers, used: 0, texture: target.texture, target };
      pages.push(page);
    }
    return page;
  };
  const pageMaterials = new Map<Page, THREE.Material>();
  /** impostors.ts's card in TSL: faces the camera, shows the baked view nearest to it, from its layer of the page. */
  const pageMaterial = (page: Page) => {
    let m = pageMaterials.get(page) as THREE.MeshBasicNodeMaterial | undefined;
    if (m) return m;
    m = new THREE.MeshBasicNodeMaterial({ alphaTest: 0.45, side: THREE.DoubleSide });
    const listBase: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.listBase);
    const size: N = uniform(1).onObjectUpdate(({ object }: N) => object.userData.cardSize);
    const lift: N = uniform(0).onObjectUpdate(({ object }: N) => object.userData.cardMiddle);
    const layer: N = uniform(0, "int").onObjectUpdate(({ object }: N) => object.userData.cardLayer);
    // A kind drawn darker than baked (impostors.ts cardShade: the houses in their towns).
    const shade: N = uniform(new THREE.Vector3(1, 1, 1)).onObjectUpdate(({ object }: N) => object.userData.cardShade);
    const idx = copyAt(listBase);
    const { py, ss } = standing(idx);
    const ground: N = py.xz.add(frameNode.xz);
    const scale: N = ss.x;
    const middle: N = py.xyz.add(vec3(0, scale.mul(lift).mul(ss.z), 0));
    const dir: N = cameraPosition.sub(frameNode).sub(middle).normalize();
    // A house with its own proportions (townStanding.ts houseShape): the card
    // as tall as it is, and as wide as the sides the camera sees of it.
    const lx: N = dir.x.mul(py.w.cos()).sub(dir.z.mul(py.w.sin())).abs();
    const lz: N = dir.x.mul(py.w.sin()).add(dir.z.mul(py.w.cos())).abs();
    const across: N = lz.mul(ss.y).add(lx.mul(ss.w)).div(lx.add(lz).add(1e-4));
    const near: N = middle.sub(originNode);
    // The view nearest to where the camera stands, around and above.
    const around: N = atan(dir.x, dir.z).sub(py.w).div((Math.PI * 2) / COLS).add(0.5).floor();
    const col = around.sub(floor(around.div(COLS)).mul(COLS));
    const elev: N = asin(dir.y.clamp(-1, 1));
    const deg = Math.PI / 180;
    const row = select(elev.lessThan(((ELEVATIONS[0] + ELEVATIONS[1]) / 2) * deg), float(0), select(elev.lessThan(((ELEVATIONS[1] + ELEVATIONS[2]) / 2) * deg), float(1), float(2)));
    const right: N = cross(vec3(0, 1, 0), dir).normalize();
    const up: N = cross(dir, right);
    m.positionNode = near.add(right.mul(positionLocal.x.mul(across)).add(up.mul(positionLocal.y.mul(ss.z))).mul(scale.mul(size)));
    // A page baked here holds its rows top first (impostors.ts), a loaded one
    // bottom first: read unflipped, the cards baked here stood on their heads.
    const cell: N = vec2(col, row).add(uv()).div(vec2(COLS, ROWS));
    const atlas: N = (texture(page.texture, varying(page.target ? vec2(cell.x, cell.y.oneMinus()) : cell)) as N).depth(layer);
    // A house's tint, as its model has it: the card shows the roof more the
    // higher the view it was baked from (the roof's share of the picture).
    const tint = copyTint(listBase, true);
    // A person of the crowd in the colours they wear near by (webgpu/dress.ts).
    const rgb: N = cardDress(atlas.rgb, tint.plaster, tint.roof, tintAlbedo(atlas.rgb, tint.plaster, tint.roof, varying(row.mul(0.25).add(0.2))));
    // Baked in daylight: the light of the hour tints them (dusk, night).
    // [gi hook, row 48] And the light of the land at the copy's foot, as the
    // models round it get it: no step at the hand-off in a valley.
    const land: N = giCardFactor(ground);
    // Snow on it (weather.ts), lit as the ground's is. The picture has no
    // depth to say what faces up, so a house's roof is worked out as a box's,
    // seen from the same side and height: all that shows above the top of its near walls.
    // A plant has a little on its crown, as its model does in clumps (a dark
    // tree on the white ground, not a pale speck). The rest keep their picture.
    const body: N = uniform(new THREE.Vector4()).onObjectUpdate(({ object }: N) => object.userData.cardBody);
    const at: N = varying(positionGeometry.xy.mul(size));
    const side: N = varying(col.mul((Math.PI * 2) / COLS));
    const eye: N = varying(select(row.lessThan(0.5), float(ELEVATIONS[0]), select(row.lessThan(1.5), float(ELEVATIONS[1]), float(ELEVATIONS[2]))).mul(deg));
    // (For the fishing boat, how far its sail is set: a card has no room for one more varying.)
    const lies: N = varying(select(body.w.greaterThan(2.5), vertex.tilt.element(idx).z.negate(), snowLies(py.y, ground)));
    const snow: N = Fn(() => {
      const k: N = float(0).toVar();
      If(lies.greaterThan(0.01).and(body.w.greaterThan(0.5)).and(body.w.lessThan(2.5)), () => {
        const fx: N = side.sin();
        const fz: N = side.cos();
        // How far the box reaches toward the camera along this column of the picture.
        const front: N = body.x.sub(fx.sign().mul(at.x).mul(fz)).div(fx.abs().max(1e-3)).min(body.z.add(fz.sign().mul(at.x).mul(fx)).div(fz.abs().max(1e-3)));
        const eave: N = body.y.mul(eye.cos()).sub(front.mul(eye.sin()));
        const roof: N = smoothstep(eave.sub(0.25), eave.add(0.25), at.y);
        const crown: N = smoothstep(-0.2, 0.7, at.y.div(body.y).add(eye.sin().mul(0.3))).mul(0.3);
        k.assign(select(body.w.lessThan(1.5), roof, crown).mul(lies));
      });
      return k;
    })();
    const white: N = vec3(0.86, 0.89, 0.94).mul(u.sunDirection.y.max(0).mul(0.5).add(0.62));
    // The fishing boat's sail, set (sway.ts setSail): its picture was baked
    // with the sail rolled on the lowered yard, just where the sheet's foot
    // hangs. Drawn over it: a sheet across the boat, as wide as this side shows it.
    const sail: N = body.w.greaterThan(2.5).and(lies.greaterThan(0.3))
      .and(at.x.abs().lessThan(side.cos().abs().max(0.35).mul(YARD.half)))
      .and(at.y.lessThan(float(HOISTED).sub(lift).mul(eye.cos())))
      .and(at.y.greaterThan(float(HOISTED).sub(lift).sub(lies.mul(SAIL_DEEP)).mul(eye.cos())));
    const pale: N = vec3(0.47, 0.41, 0.31).mul(at.x.mul(11).sin().mul(0.18).add(0.9)); // (its folds)
    const lit: N = mix(select(sail, pale, rgb).mul(shade), white, snow.mul(0.92)).mul(u.tint);
    m.colorNode = vec4(land ? lit.mul(land) : lit, select(sail, float(1), atlas.a));
    // A card coming in as its model's last level goes (FADE): it already
    // discards (alphaTest), so it takes its fade in its own draw.
    m.maskNode = fadeKeep(listBase);
    pageMaterials.set(page, m);
    return m;
  };
  /** For the snow on a card: half its model's width, height and depth in metres (a house's height to its roof, under the parapet), and what it is (1 a house, 2 a plant, 3 a boat whose sail is set or rolled, 0 none of them). */
  const cardBody = (model: string) => {
    const [x, y, z] = MODELS[model].meters;
    const house = /^(house-(?!shell)|rahab-house)/.test(model);
    return new THREE.Vector4(x / 2, (y / 2) * (house ? 0.8 : 1), z / 2, house ? 1 : windMove(model)?.kind === "plant" ? 2 : windMove(model)?.kind === "set" ? 3 : 0);
  };
  /** A house's plain block (models.ts STAND_IN) with the facade (blocks.ts). */
  const standMaterial = () => {
    const m = new THREE.MeshLambertNodeMaterial();
    const listBase: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.listBase);
    const meters: N = uniform(new THREE.Vector3()).onObjectUpdate(({ object }: N) => object.userData.meters);
    const colour: N = uniform(new THREE.Color()).onObjectUpdate(({ object }: N) => object.userData.colour);
    const kind: N = uniform(0).onObjectUpdate(({ object }: N) => object.userData.kind);
    const idx = copyAt(listBase);
    const { py, ss } = standing(idx);
    const ground: N = py.xz.add(frameNode.xz);
    const size: N = meters.mul(ss.x).mul(ss.yzw).mul(vec3(0.92, 0.85, 0.92));
    m.positionNode = Fn(() => {
      const turn = turnBy(py.w);
      normalLocal.assign(turn(normalLocal));
      return turn(positionLocal.mul(size)).add(py.xyz.sub(originNode));
    })();
    // Its plaster's tint on the block (a stand-in shows no roof).
    const tint = copyTint(listBase);
    m.colorNode = vec4(facade(colour, varying(positionGeometry.mul(size)), varying(normalGeometry), varying(size), kind).mul(tint.plaster), 1);
    // Snow on its flat top (weather.ts).
    const onTop: N = varying(normalGeometry.y.max(0).mul(snowLies(py.y, ground)));
    const block: N = m.colorNode;
    m.colorNode = vec4(mix(block.rgb, vec3(0.9, 0.92, 0.96), onTop.mul(0.95)), 1);
    return withGi(m); // [gi hook, row 48]
  };
  const addStandIn = (model: string) => {
    const look = STAND_IN[model];
    if (!look) return;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    addOne(model, STAND, box, standMaterial(), { meters: new THREE.Vector3(...MODELS[model].meters), colour: new THREE.Color(look.color), kind: look.kind });
  };
  // The parts' materials for baking: masonry by its node material, the rest as they are.
  const bakeMaterials = new Map<THREE.Material, THREE.Material>();
  // A palm's fronds in the green its model has (sway.ts frondGreen): baked from
  // the plain material the card kept the picture's grey tips, and a grove
  // turned blue-grey where its cards began. Not standardNodeMaterial: its
  // weather reads the place, and a bake stands nowhere on the map (it snowed).
  const frondBake = (src: THREE.MeshStandardMaterial) => {
    const m = new THREE.MeshStandardNodeMaterial();
    m.copy(src as never);
    if (src.map) m.colorNode = vec4(frondGreen((texture(src.map) as N).rgb), 1);
    return m;
  };

  const bakeMaterial = (material: THREE.Material) => {
    const masonry = material.userData.masonry as number | undefined;
    if (masonry !== undefined) return masonryNodeMaterial(masonry, { dressed: material.userData.masonryDressed === true });
    return material.userData.fronds ? frondBake(material as THREE.MeshStandardMaterial) : material;
  };
  const showCard = (model: string, imp: Impostor, page: Page, layer: number) => {
    cards.set(model, imp);
    // Its own geometry: the indirect arguments hang on it.
    addOne(model, CARD, new THREE.PlaneGeometry(1, 1), pageMaterial(page), { cardSize: imp.size, cardMiddle: imp.middle, cardLayer: layer, cardShade: new THREE.Vector3(...cardShade(model)), cardBody: cardBody(model) });
  };

  // A row of views a step on the frame budget (frameWork.ts), one atlas
  // finished before the next starts (they share one depth texture).
  function* bakeCardSteps(model: string, parts: Part[]): Generator<unknown, void, undefined> {
    const object = new THREE.Group();
    // An alias's card in its own clothes (its first look), not its base's.
    const code = dressable(model) ? cardCode(model) : 0;
    const own: THREE.Material[] = [];
    for (const p of parts) {
      let mat = bakeMaterials.get(p.material);
      if (code && !p.material.userData.kit) {
        const at: N = varying((uniform(p.local.clone()) as N).mul(vec4(positionGeometry, 1)).xyz);
        own.push((mat = standardNodeMaterial(p.material as THREE.MeshStandardMaterial, (rgb: N) => dressAlbedo(float(zoneOf(model)), rgb, float(code), at))));
      } else if (!mat) {
        mat = bakeMaterial(p.material);
        bakeMaterials.set(p.material, mat);
      }
      const mesh = new THREE.Mesh(p.geometry, mat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(p.local);
      object.add(mesh);
    }
    const tile = cardTile(MODELS[model].meters);
    const page = pageFor(tile);
    const layer = page.used++;
    const imp = yield* bakeImpostorSteps(renderer as unknown as Parameters<typeof bakeImpostorSteps>[0], object as never, {
      tile,
      into: { target: page.target!, layer },
      light: bakeLight(scene),
      warm: warm ? (into) => warm(object, into as never) : undefined,
    });
    for (const m of own) m.dispose();
    showCard(model, imp, page, layer);
  }
  const cards = new Map<string, Impostor>();
  // Models whose card the GPU asked for (before their lightest level was in, for those baked here).
  const cardWanted = new Set<string>();
  const offlineMissing = new Set<string>();
  // ?depurar and scripts/bake-cards.mjs: every card baked here, not loaded.
  let offlineOff = false;
  const wantCard = (model: string) => {
    if (disposed || cards.has(model) || cardWanted.has(model)) return;
    cardWanted.add(model);
    if (MODELS[model].kind === "hero") return;
    // Baked offline: its KTX2, else baked here as before.
    const baked = (CARDS as Record<string, OfflineCard>)[model];
    if (baked && !offlineOff && !offlineMissing.has(model)) {
      cardsPending++;
      pictureLoader(renderer)
        .loadAsync(baked.file)
        .then((tex) => {
          // A navigation can finish between the request and its texture.
          if (disposed) return tex.dispose();
          let mips = tex.mipmaps as unknown as { data: ArrayBufferView; width: number; height: number }[];
          // The phones' budget: the next level down (half the tile).
          if (BUDGET.cardTile < baked.tile && mips.length > 1) mips = mips.slice(1);
          const page = compressedPage(tex as THREE.CompressedTexture, mips);
          const layer = page.used++;
          placeCompressed(page, layer, mips);
          tex.dispose();
          const imp: Impostor = { texture: page.texture, layer, size: baked.size, middle: baked.middle, dispose: () => {} };
          showCard(model, imp, page, layer);
        })
        .catch(() => {
          // Not there (an older file): baked here instead.
          cardWanted.delete(model);
          offlineMissing.add(model);
          wantCard(model);
        })
        .finally(() => cardsPending--);
      return;
    }
    const lvl = lightest(model);
    if (typeof lvl === "object") cardFor(model, lvl.parts);
  };
  /** The lightest level is in: its card is baked (after masonry's pictures, for those made in code). */
  // Cards waiting to be baked (the benchmarks wait for none before measuring).
  let cardsPending = 0;
  const queuedCards = new Set<string>();
  const cardFor = (model: string, parts: Part[]) => {
    if (disposed || MODELS[model].kind === "hero" || cards.has(model)) return;
    // Queued once: a second call for the same model before it is baked finds it here.
    if (queuedCards.has(model)) return;
    cardsPending++;
    queuedCards.add(model);
    const steps = function* () {
      if (!disposed && !cards.has(model)) yield* bakeCardSteps(model, parts);
    };
    const done = () => {
      cardsPending--;
      queuedCards.delete(model);
    };
    const go = () => {
      if (disposed) return;
      if (work) work.add(`card ${model}`, steps(), { priority: 2, onDone: done });
      else
        setTimeout(() => {
          runAll(steps());
          done();
        }, 0);
    };
    if (PROCEDURAL[model]) onMasonryMaps(go);
    else go();
  };

  return {
    wantCard, addStandIn,
    pending: () => cardsPending,
    loaded(model: string, parts: Part[]) {
      if (cardWanted.has(model)) cardFor(model, parts);
    },
    /**
     * scripts/bake-cards.mjs: bakes one model's card here (its lightest level
     * loaded first), at the normal budget's tile, and returns its pixels
     * (RGBA, rows as in the target) with its size and middle. Null for a
     * model that has no card (a great building).
     */
    async bakeCard(model: string) {
      offlineOff = true;
      if (!MODELS[model] || MODELS[model].kind === "hero") return null;
      let lvl = lightest(model);
      for (let i = 0; i < 600 && typeof lvl !== "object"; i++) {
        if (disposed || lvl === "failed") return null;
        await new Promise((r) => setTimeout(r, 100));
        lvl = lightest(model);
      }
      if (typeof lvl !== "object") return null;
      if (PROCEDURAL[model]) await new Promise<void>((r) => onMasonryMaps(r));
      const object = new THREE.Group();
      for (const p of lvl.parts) {
        const mat = bakeMaterial(p.material);
        const mesh = new THREE.Mesh(p.geometry, mat);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(p.local);
        object.add(mesh);
      }
      const tile = cardTile(MODELS[model].meters, "normal");
      // In the map's daylight (bakeLight): scripts/bake-cards.mjs checks the page is in it.
      const light = bakeLight(scene);
      if (!light) throw new Error("bakeCard: the map is not in daylight (or its sky's reflection isn't made yet)");
      const imp = runAll(bakeImpostorSteps(renderer as unknown as Parameters<typeof bakeImpostorSteps>[0], object as never, { tile, light }));
      const target = imp.target as THREE.RenderTarget;
      const pixels = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, target.width, target.height)) as Uint8Array;
      imp.dispose();
      let text = "";
      for (let i = 0; i < pixels.length; i += 0x8000) text += String.fromCharCode(...pixels.subarray(i, i + 0x8000));
      return { width: target.width, height: target.height, tile, size: imp.size, middle: imp.middle, rgba: btoa(text) };
    },
    dispose() {
      disposed = true;
      for (const imp of cards.values()) imp.dispose();
      for (const page of pages) (page.target ?? page.texture).dispose();
      for (const m of pageMaterials.values()) m.dispose();
    },
  };
}
