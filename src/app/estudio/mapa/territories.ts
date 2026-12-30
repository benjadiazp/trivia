// The territories of each era on the ground: the tribes' land, the kingdoms,
// the empires and the Roman provinces, as the JW maps draw them
// (src/data/territories.json, built by scripts/build-territories.mjs; research
// in plans/research/borders.md and ~/trivia-research-cache/research/territories.md).
//
// Cheap by design: the year's territories are drawn once per era change into
// an id texture (one byte per texel: which territory, 0 for none) for each of
// the map's two regions, finer over Israel. A tiny palette texture holds each
// territory's colour and its state (normal, chosen, under the pointer), so a
// hover changes one texel. The ground's shader (webgpu/ground.ts) reads the
// four ids round each point: the share
// of them that match gives a soft edge, and where that share crosses one half
// it draws a line about a pixel wide at any zoom. Picking reads the same ids
// on the CPU at the ground point under the pointer: no rays against polygons.
//
// Two looks: by default a faint wash with thin lines (the borders the map has
// always shown); with "Territorios" on, a stronger wash, and hover and click.
import * as THREE from "three";
import data from "@/data/territories.json";
import { runAll } from "./frameWork";

export type Territory = (typeof data.territories)[number];
export type TerritoryLabel = (typeof data.labels)[number];
export const TERRITORIES = data.territories as Territory[];
export const TERRITORY_LABELS = data.labels as TerritoryLabel[];
export const territoryById = new Map(TERRITORIES.map((t) => [t.id, t]));

/** Years are half-open: from `from` up to, not including, `until`. */
export const shownAt = (t: { from: number; until: number }, year: number) => year >= t.from && year < t.until;

// Each territory's number in the id textures (0 = none); 255 at most.
const INDEX = new Map(TERRITORIES.map((t, i) => [t.id, i + 1]));
const BY_INDEX = [null, ...TERRITORIES];

// Texture sizes, fixed so the textures exist before any material reads them.
// Wide (lon 10-50, lat 22-43): about 1.8 km a texel; detail (Israel and
// Sinaí): about 0.37 km. The tribes' maps are good to 1-2 km.
const WIDE = { w: 2048, h: 1280 };
const DETAIL = { w: 1536, h: 1752 };

const idTexture = (w: number, h: number) => {
  const t = new THREE.DataTexture(new Uint8Array(w * h), w, h, THREE.RedFormat, THREE.UnsignedByteType);
  // Read texel by texel (texelFetch / textureLoad): never filtered.
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
};
const wideIds = idTexture(WIDE.w, WIDE.h);
const detailIds = idTexture(DETAIL.w, DETAIL.h);
// Palette: rgb = the territory's colour hint (as written, like the old
// border masks); a = its state: 0.5 normal, 0.75 chosen, 1 under the pointer.
const palette = new THREE.DataTexture(new Uint8Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
palette.minFilter = palette.magFilter = THREE.NearestFilter;
palette.generateMipmaps = false;
palette.colorSpace = THREE.NoColorSpace;
for (const t of TERRITORIES) {
  const i = INDEX.get(t.id)! * 4;
  const c = parseInt(t.color.slice(1), 16);
  palette.image.data!.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 128], i);
}
palette.needsUpdate = true;

export const territoryTextures = { wide: wideIds, detail: detailIds, palette };

export const territoryUniforms = {
  territoryWide: { value: wideIds as THREE.Texture },
  territoryDetail: { value: detailIds as THREE.Texture },
  territoryPalette: { value: palette as THREE.Texture },
  territoryWideBox: { value: new THREE.Vector4() },
  territoryDetailBox: { value: new THREE.Vector4() },
  /** The id textures' sizes: wide w, h, detail w, h. */
  territorySize: { value: new THREE.Vector4(WIDE.w, WIDE.h, DETAIL.w, DETAIL.h) },
  /** Drawn at all (not in Hoy). */
  territoryOn: { value: 0 },
  /** 0: the faint everyday look; 1: "Territorios" on. */
  territoryMode: { value: 0 },
  /** The colours' strength: 1 from above, 0 with the camera near the ground (setEyeHeight). */
  territoryAbove: { value: 1 },
};

/**
 * Where a traced shape cuts across a coast by a straight line, a strip of
 * land between them left without the empire's colour: the Black Sea's south
 * coast, from Sinope to Trebisonda, in Roma's shape and in Persia's. The
 * sources draw no border there, and the map doesn't know one: the colour and
 * its line fade out toward it instead of ending at a ruled edge.
 */
const SEAM: [number, number][] = [[42.0, 33.9], [41.1, 36.7], [40.95, 40.1]];
const SEAM_OF = ["roma", "medopersia"];
export const territorySeam = {
  first: { value: new THREE.Vector4() },
  second: { value: new THREE.Vector4() },
  /** The two shapes' numbers in the id textures (0-1). */
  of: { value: new THREE.Vector2(...SEAM_OF.map((id) => (INDEX.get(id) ?? 999) / 255)) },
};

type Region = { lon: [number, number]; lat: [number, number] };

/**
 * Fills each territory's rings into `out` (row 0 = north), lower layers first
 * so a kingdom inside an empire wins. Even-odd per ring, at texel centres.
 * A step (yield) every 48 rows or so, for the frame budget (frameWork.ts).
 */
function* rasterize(out: Uint8Array, w: number, h: number, r: Region, list: Territory[]) {
  out.fill(0);
  const sx = w / (r.lon[1] - r.lon[0]);
  const sy = h / (r.lat[1] - r.lat[0]);
  const xs: number[] = [];
  let rows = 0;
  for (const t of list) {
    const id = INDEX.get(t.id)!;
    for (const ring of t.polygons) {
      const n = ring.length;
      const px = new Float64Array(n);
      const py = new Float64Array(n);
      let y0 = Infinity;
      let y1 = -Infinity;
      for (let i = 0; i < n; i++) {
        px[i] = (ring[i][1] - r.lon[0]) * sx;
        py[i] = (r.lat[1] - ring[i][0]) * sy;
        y0 = Math.min(y0, py[i]);
        y1 = Math.max(y1, py[i]);
      }
      const rowA = Math.max(0, Math.ceil(y0 - 0.5));
      const rowB = Math.min(h - 1, Math.floor(y1 - 0.5));
      for (let row = rowA; row <= rowB; row++) {
        const yc = row + 0.5;
        xs.length = 0;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const a = py[i];
          const b = py[j];
          if (a > yc !== b > yc) xs.push(px[i] + ((yc - a) / (b - a)) * (px[j] - px[i]));
        }
        xs.sort((a, b) => a - b);
        const base = row * w;
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const c0 = Math.max(0, Math.ceil(xs[k] - 0.5));
          const c1 = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
          if (c1 >= c0) out.fill(id, base + c0, base + c1 + 1);
        }
        if (++rows % 48 === 0) yield "borders";
      }
    }
  }
}

export function createTerritories(project: (lat: number, lon: number) => [number, number], wide: Region, detail: Region) {
  const box = (r: Region) => {
    const [x0, z0] = project(r.lat[1], r.lon[0]);
    const [x1, z1] = project(r.lat[0], r.lon[1]);
    return new THREE.Vector4(x0, z0, x1, z1);
  };
  const seam = SEAM.map(([lat, lon]) => project(lat, lon));
  territorySeam.first.value.set(...seam[0], ...seam[1]);
  territorySeam.second.value.set(...seam[1], ...seam[2]);
  territoryUniforms.territoryWideBox.value.copy(box(wide));
  territoryUniforms.territoryDetailBox.value.copy(box(detail));

  const stats = { rasterMs: 0, shown: 0 };
  // Unknown until the first year is drawn: the maps outlive the page, and
  // on coming back to it they still held the last year's borders.
  let key: string | null = null;
  // The maps the next year is drawn into (setYearSteps).
  let spareWide: Uint8Array | null = null;
  let spareDetail: Uint8Array | null = null;
  let shown: Territory[] = [];
  let hovered = 0;
  let chosen = 0;
  let active = false;
  const setState = (index: number) => {
    if (!index) return;
    const a = active && index === hovered ? 255 : active && index === chosen ? 192 : 128;
    palette.image.data![index * 4 + 3] = a;
    palette.needsUpdate = true;
  };
  const read = (lat: number, lon: number) => {
    for (const [r, s, tex] of [
      [detail, DETAIL, detailIds],
      [wide, WIDE, wideIds],
    ] as const) {
      if (lon <= r.lon[0] || lon >= r.lon[1] || lat <= r.lat[0] || lat >= r.lat[1]) continue;
      const x = Math.floor(((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * s.w);
      const y = Math.floor(((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * s.h);
      return (tex.image.data as Uint8Array)[y * s.w + x];
    }
    return 0;
  };

  return {
    /** The territories drawn in this year (those with a shape or not). */
    at(year: number) {
      return TERRITORIES.filter((t) => shownAt(t, year));
    },
    setYear(year: number) {
      runAll(this.setYearSteps(year));
    },
    /**
     * The year's territories drawn in steps (frameWork.ts) into spare maps,
     * which take the place of the shown ones at the last step: the borders,
     * their colours and `pick` change together, never half drawn.
     */
    *setYearSteps(year: number): Generator<unknown, void, undefined> {
      const list = TERRITORIES.filter((t) => shownAt(t, year) && t.polygons.length).sort((a, b) => a.layer - b.layer);
      const k = list.map((t) => t.id).join(",");
      if (k === key) return;
      let ms = 0;
      let t0 = performance.now();
      spareWide ??= new Uint8Array(WIDE.w * WIDE.h);
      spareDetail ??= new Uint8Array(DETAIL.w * DETAIL.h);
      const nextWide = spareWide;
      const nextDetail = spareDetail;
      for (const step of [rasterize(nextWide, WIDE.w, WIDE.h, wide, list), rasterize(nextDetail, DETAIL.w, DETAIL.h, detail, list)])
        for (const s of step) {
          ms += performance.now() - t0;
          yield s;
          t0 = performance.now();
        }
      // The swap: the shown maps become the spares for the next year.
      spareWide = wideIds.image.data as Uint8Array;
      spareDetail = detailIds.image.data as Uint8Array;
      wideIds.image.data = nextWide;
      detailIds.image.data = nextDetail;
      key = k;
      shown = list;
      wideIds.needsUpdate = true;
      detailIds.needsUpdate = true;
      stats.rasterMs = ms + performance.now() - t0;
      stats.shown = list.length;
    },
    setVisible(on: boolean) {
      territoryUniforms.territoryOn.value = on ? 1 : 0;
    },
    /** "Territorios": the stronger look. */
    setActive(on: boolean) {
      territoryUniforms.territoryMode.value = on ? 1 : 0;
    },
    /**
     * The camera's height over the ground under it, world units (1 = 10 km).
     * The wash is a map's colour, for a view from above: from a boat or a
     * street the hills on the horizon stood in flat tints, one purple beside
     * a yellow one (worst in the journeys that turn "Territorios" on by
     * themselves, stories.ts). Gone under 500 m, whole from 2.5 km up.
     */
    setEyeHeight(height: number) {
      territoryUniforms.territoryAbove.value = THREE.MathUtils.smoothstep(height, 0.05, 0.25);
    },
    /** Hover and click light a territory (with "Territorios", and with «¿Qué es esto?» over the faint look). */
    setPicking(on: boolean) {
      active = on;
      setState(hovered);
      setState(chosen);
    },
    /** The territory drawn at a ground point, if any. */
    pick(lat: number, lon: number): Territory | null {
      return BY_INDEX[read(lat, lon)] ?? null;
    },
    /** Lights one territory (or none) under the pointer; true if it changed. */
    hover(id: string | null) {
      const index = id ? INDEX.get(id) ?? 0 : 0;
      if (index === hovered) return false;
      const was = hovered;
      hovered = index;
      setState(was);
      setState(index);
      return true;
    },
    /** Marks the territory whose card is open. */
    choose(id: string | null) {
      const index = id ? INDEX.get(id) ?? 0 : 0;
      if (index === chosen) return;
      const was = chosen;
      chosen = index;
      setState(was);
      setState(index);
    },
    shown: () => shown,
    stats,
    dispose() {
      // The textures live with the module (the ground's materials read them).
      key = "";
    },
  };
}

export type Territories = ReturnType<typeof createTerritories>;
