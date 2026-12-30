// Writing in the world: words an account gives, on the surface it says they
// were on. The wall at Belsasar's feast (Daniel 5:5, 25; babylon.ts) and the
// altar Pablo saw in Atenas (Hechos 17:23) use it. Only words a text gives:
// nothing is written on the map that no account mentions.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { METER } from "./units";

/** A flat piece of writing, `width` × `height` metres (its mesh is in metres), painted on a canvas. */
export function createWriting(width: number, height: number, pixels: number, make: (map: THREE.Texture) => THREE.Material) {
  const canvas = document.createElement("canvas");
  canvas.width = pixels;
  canvas.height = Math.round((pixels * height) / width);
  // Taken now, not at the first `paint`: the scenes are warmed long before
  // that, and Chrome refuses to copy a canvas that has no context yet (two
  // warnings at every opening, for the altar at Atenas and the stake's sign).
  const c = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = make(texture);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  let painted = "";
  return {
    mesh,
    /** Paints it again, only when `key` (what it shows) changed. */
    paint(key: string, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
      if (key === painted) return;
      painted = key;
      c.clearRect(0, 0, canvas.width, canvas.height);
      draw(c, canvas.width, canvas.height);
      texture.needsUpdate = true;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

/** Letters cut into stone: dark in the cut, the light catching its lower edge. */
export function carve(c: CanvasRenderingContext2D, w: number, h: number, lines: string[]) {
  const size = Math.min((h / lines.length) * 0.72, (w / Math.max(...lines.map((l) => l.length))) * 1.25);
  c.font = `${size}px Georgia, 'Times New Roman', serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  lines.forEach((line, i) => {
    const y = (h * (i + 0.5)) / lines.length;
    c.fillStyle = "rgba(255, 252, 240, 0.75)";
    c.fillText(line, w / 2 + size * 0.025, y + size * 0.03);
    c.fillStyle = "rgba(58, 46, 34, 0.92)";
    c.fillText(line, w / 2, y);
  });
}

export type InscriptionEffect = {
  type: "inscription";
  at: [number, number];
  /** The compass bearing its written side faces. */
  facing: number;
  /** As it was written, line by line. */
  carved: string[];
  /** What it says, for the caption. */
  note: string;
  /** From when till when the caption is up (seconds). */
  when?: [from: number, until: number];
};

const STONE = "#cfc6b2";

/** An altar of plain dressed stone, as tall as a man's chest, with its inscription. */
export function createInscribedAltar(ctx: { scene: THREE.Scene; project: (lat: number, lon: number) => [number, number]; groundAt: (x: number, z: number) => number }) {
  const group = new THREE.Group();
  group.visible = false;
  group.scale.setScalar(METER);
  ctx.scene.add(group);
  const box = (w: number, h: number, d: number, y: number) => new THREE.BoxGeometry(w, h, d).translate(0, y + h / 2, 0);
  // The block has no front of its own: the written face is its front. Letters
  // laid over a face flickered or vanished from a few metres away, where the
  // depth buffer can't tell the two apart.
  const block = box(1.2, 0.95, 0.9, 0.38);
  const faces = Array.from(block.index!.array);
  faces.splice(4 * 6, 6); // the +z side
  block.setIndex(faces);
  // Two steps sunk a little in the ground, the block, and its moulded top.
  const stone = new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.9 });
  const body = new THREE.Mesh(
    mergeGeometries([box(1.9, 0.55, 1.6, -0.35), box(1.55, 0.18, 1.25, 0.2), block, box(1.32, 0.08, 1.02, 1.33), box(1.42, 0.12, 1.12, 1.41), box(0.18, 0.1, 1.12, 1.53).translate(-0.62, 0, 0), box(0.18, 0.1, 1.12, 1.53).translate(0.62, 0, 0)]),
    stone
  );
  body.castShadow = body.receiveShadow = true;
  const words = createWriting(1.2, 0.95, 768, (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.9 }));
  words.mesh.position.set(0, 0.855, 0.45);
  words.mesh.receiveShadow = true;
  group.add(body, words.mesh);
  return {
    group,
    show(e: InscriptionEffect) {
      const [x, z] = ctx.project(...e.at);
      group.position.set(x, ctx.groundAt(x, z), z);
      // Its front looks along +z (south) unturned.
      group.rotation.y = Math.PI - THREE.MathUtils.degToRad(e.facing);
      words.paint(e.carved.join("\n"), (c, w, h) => {
        c.fillStyle = STONE;
        c.fillRect(0, 0, w, h);
        // The lines keep clear of the block's edges.
        c.translate(w * 0.04, h * 0.13);
        carve(c, w * 0.92, h * 0.74, e.carved);
        c.resetTransform();
      });
      group.visible = true;
    },
    clear() {
      group.visible = false;
    },
    dispose() {
      ctx.scene.remove(group);
      body.geometry.dispose();
      stone.dispose();
      words.dispose();
    },
  };
}
