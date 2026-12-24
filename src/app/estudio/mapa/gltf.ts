// The loader of the 3D models (scripts/import-models.mjs): geometry
// compressed with meshopt; pictures as WebP (the Mac and the iPads) or as
// KTX2 (Basis Universal, the phones' budget: models.ts picks the set),
// KTX2 transcoded in workers to what the GPU keeps compressed (BC7 on the
// Mac, ASTC or ETC2 on the iPads and iPhones). The far cards are KTX2 for
// every device. The transcoder is in public/basis (copied from three's
// examples; offlineFiles.ts saves it with the models). One loader per
// renderer: what it can hold depends on the device.
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

export const BASIS_PATH = "/basis/";
export const BASIS_FILES = [`${BASIS_PATH}basis_transcoder.js`, `${BASIS_PATH}basis_transcoder.wasm`];

const loaders = new WeakMap<object, GLTFLoader>();
const ktx2Loaders = new WeakMap<object, KTX2Loader>();

/** The models' loader for this renderer (after its init). */
export function modelLoader(renderer: object) {
  let loader = loaders.get(renderer);
  if (!loader) {
    // Two workers: the pictures arrive a few at a time, and the map's own
    // workers (masonry, terrain) need the rest.
    const ktx2 = new KTX2Loader().setTranscoderPath(BASIS_PATH).setWorkerLimit(2);
    ktx2.detectSupport(renderer as Parameters<KTX2Loader["detectSupport"]>[0]);
    loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2);
    loaders.set(renderer, loader);
    ktx2Loaders.set(renderer, ktx2);
  }
  return loader;
}

/**
 * The map (or the viewer) is left: the transcoder's two workers are ended.
 * Nothing else did it, so each opening left two behind with the transcoder's
 * memory. A picture still on its way then is dropped quietly; handed to the
 * loader as three leaves it, it would start a worker again.
 */
export function releaseLoader(renderer: object) {
  const ktx2 = ktx2Loaders.get(renderer);
  if (!ktx2) return;
  // three counts the loaders in use from the first picture on.
  const used = (ktx2 as unknown as { transcoderPending: Promise<unknown> | null }).transcoderPending !== null;
  const pool = (ktx2 as unknown as { workerPool: { postMessage: () => Promise<never> } }).workerPool;
  if (used) ktx2.dispose();
  pool.postMessage = () => new Promise(() => {});
}

/** The KTX2 loader of that renderer (the cards baked offline, src/data/cards.json). */
export function pictureLoader(renderer: object) {
  modelLoader(renderer);
  return ktx2Loaders.get(renderer)!;
}
