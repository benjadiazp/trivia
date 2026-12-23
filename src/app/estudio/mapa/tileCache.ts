// The streamed ground tiles' painted pictures (terrain.ts paint: colour,
// what the ground is, and on WebGPU its normals), kept in IndexedDB between
// visits and while flying back and forth, so a tile seen before is not
// painted again (plans/performance-assessment.md, package 2, #23).
//
// A tile's pictures are ~0.7 MB raw (258² × 10 bytes); they are stored
// gzipped (CompressionStream, native and off the page's own work) and at
// most MAX_TILES of them, the least recently used let go first. The key
// names the tile's file (its name carries a hash of its heights), the
// painting's version and what was painted, so a new terrain or a change to
// paint never reads an old picture. Anything that fails (no IndexedDB, a
// private window, the quota on iOS) only means painting as before.
import { BUDGET } from "./memory";

/** Bump when paint() draws differently: every stored tile is then painted again. */
export const PAINT_VERSION = 4;
const DB = "mapa-tiles";
const STORE = "tiles";
const MAX_TILES = BUDGET.tier === "low" ? 120 : 400;

export type PaintedTile = { width: number; height: number; color: Uint8Array; kind: Uint8Array; normals?: Uint8Array };
type Stored = { key: string; used: number; width: number; height: number; color: Blob; kind: Blob; normals?: Blob };

/** What the cache did this visit (for checking: window.__tileCache). */
export const tileCacheStats = { hits: 0, misses: 0, writes: 0, stamps: 0, failed: 0 };
if (typeof window !== "undefined") (window as unknown as { __tileCache: typeof tileCacheStats }).__tileCache = tileCacheStats;

let opening: Promise<IDBDatabase | null> | null = null;
const open = () =>
  (opening ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (typeof indexedDB === "undefined" || typeof CompressionStream === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(STORE, { keyPath: "key" });
        store.createIndex("used", "used");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));

const zip = (bytes: Uint8Array) => new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
const unzip = async (blob: Blob) => new Uint8Array(await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error);
});

/** The key of a tile's pictures: its height file, the paint version, and whether normals and a photo went into it. */
// The "n" (painted with normals) stays in the key, so the tiles saved before
// the renderer was always WebGPU (2026-12-11) are still found.
export const tileKey = (file: string, photo: boolean) => `${file}|v${PAINT_VERSION}|n${photo ? "p" : "-"}`;

/** A tile's stored pictures, or null (never stored, or anything failed). */
export async function readTile(key: string): Promise<PaintedTile | null> {
  try {
    const db = await open();
    if (!db) return null;
    const store = db.transaction(STORE, "readonly").objectStore(STORE);
    const got = await new Promise<Stored | undefined>((resolve, reject) => {
      const r = store.get(key);
      r.onsuccess = () => resolve(r.result as Stored | undefined);
      r.onerror = () => reject(r.error);
    });
    if (!got) {
      tileCacheStats.misses++;
      return null;
    }
    tileCacheStats.hits++;
    void stampUsed(db, got);
    const [color, kind, normals] = await Promise.all([unzip(got.color), unzip(got.kind), got.normals ? unzip(got.normals) : undefined]);
    if (color.length !== got.width * got.height * 4 || kind.length !== color.length) return null;
    return { width: got.width, height: got.height, color, kind, normals };
  } catch {
    return null;
  }
}

// Used now: the last to be let go. On its own, after the read: nothing waits
// for it, and a failure (the quota) is let go. An hour's precision is enough
// to tell the oldest, so flying back and forth doesn't write at all.
const STAMP_EVERY = 3600e3;
async function stampUsed(db: IDBDatabase, got: Stored) {
  if (Date.now() - got.used < STAMP_EVERY) return;
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ ...got, used: Date.now() });
    await done(tx);
    tileCacheStats.stamps++;
  } catch {}
}

let writes = 0;
/** Keeps a tile's pictures (in the background; a failure is let go). */
export async function writeTile(key: string, tile: PaintedTile) {
  try {
    const db = await open();
    if (!db) return;
    const [color, kind, normals] = await Promise.all([zip(tile.color), zip(tile.kind), tile.normals ? zip(tile.normals) : undefined]);
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ key, used: Date.now(), width: tile.width, height: tile.height, color, kind, normals } satisfies Stored);
    await done(tx);
    tileCacheStats.writes++;
    // Now and then, the oldest beyond the limit let go.
    if (++writes % 16 === 1) await trim(db);
  } catch {
    // The quota, a private window: painting it again next time is fine.
    tileCacheStats.failed++;
  }
}

async function trim(db: IDBDatabase) {
  const tx = db.transaction(STORE, "readwrite");
  const store = tx.objectStore(STORE);
  const count = await new Promise<number>((resolve, reject) => {
    const r = store.count();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  let extra = count - MAX_TILES;
  if (extra > 0) {
    const cursor = store.index("used").openCursor();
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c || extra <= 0) return;
      c.delete();
      extra--;
      c.continue();
    };
  }
  await done(tx);
}
