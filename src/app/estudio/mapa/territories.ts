// The territories of each era on the ground: the tribes' land, the kingdoms,
// the empires and the Roman provinces, as the JW maps draw them
// (src/data/territories.json, built by scripts/build-territories.mjs; research
// in plans/research/borders.md and ~/trivia-research-cache/research/territories.md).
//
// Cheap by design: the year's territories are drawn once per era change into
// an id texture (one byte per texel: which territory, 0 for none) for each of
// the map's two regions, finer over Israel. A tiny palette texture holds each
// territory's colour and its state (normal, chosen, under the pointer), so a
// hover changes one texel. The ground's shader (life.ts on WebGL,
// webgpu/ground.ts on WebGPU) reads the four ids round each point: the share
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
};

// In life.ts's fragment shader (WebGL): `vLife` is the ground's world x, z;
// `water`, `sea` and `px` (world units per pixel) are already worked out.
export const TERRITORY_GLSL = /* glsl */ `
  if (territoryOn > 0.5) {
    vec2 tD = (vLife - territoryDetailBox.xy) / (territoryDetailBox.zw - territoryDetailBox.xy);
    bool tIn = tD.x > 0.0 && tD.x < 1.0 && tD.y > 0.0 && tD.y < 1.0;
    vec2 tSize = tIn ? territorySize.zw : territorySize.xy;
    vec2 tP = (tIn ? tD : (vLife - territoryWideBox.xy) / (territoryWideBox.zw - territoryWideBox.xy)) * tSize - 0.5;
    vec2 tF = fract(tP);
    ivec2 t0 = ivec2(floor(tP));
    ivec2 tHi = ivec2(tSize) - 1;
    ivec2 c00 = clamp(t0, ivec2(0), tHi);
    ivec2 c11 = clamp(t0 + 1, ivec2(0), tHi);
    float i00, i10, i01, i11;
    if (tIn) {
      i00 = texelFetch(territoryDetail, c00, 0).r; i10 = texelFetch(territoryDetail, ivec2(c11.x, c00.y), 0).r;
      i01 = texelFetch(territoryDetail, ivec2(c00.x, c11.y), 0).r; i11 = texelFetch(territoryDetail, c11, 0).r;
    } else {
      i00 = texelFetch(territoryWide, c00, 0).r; i10 = texelFetch(territoryWide, ivec2(c11.x, c00.y), 0).r;
      i01 = texelFetch(territoryWide, ivec2(c00.x, c11.y), 0).r; i11 = texelFetch(territoryWide, c11, 0).r;
    }
    // How much of the four round the point each of them covers (bilinear):
    // the point belongs to the one that covers most, so borders follow a
    // smooth line, not the texels' steps; one half is the border.
    #define T_COV(v) mix(mix(step(abs(i00 - v), 0.002), step(abs(i10 - v), 0.002), tF.x), mix(step(abs(i01 - v), 0.002), step(abs(i11 - v), 0.002), tF.x), tF.y)
    float tId = i00;
    float tCov = T_COV(i00);
    float tC = T_COV(i10);
    if (tC > tCov) { tCov = tC; tId = i10; }
    tC = T_COV(i01);
    if (tC > tCov) { tCov = tC; tId = i01; }
    tC = T_COV(i11);
    if (tC > tCov) { tCov = tC; tId = i11; }
    #undef T_COV
    float tPx = abs(tCov - 0.5) / max(fwidth(tCov), 1e-4);
    if (tId > 0.002) {
      vec4 pal = texelFetch(territoryPalette, ivec2(int(tId * 255.0 + 0.5), 0), 0);
      // The maps' tints are pale: livelier with "Territorios" on.
      pal.rgb = clamp(mix(vec3(dot(pal.rgb, vec3(0.333))), pal.rgb, 1.0 + 1.2 * territoryMode), 0.0, 1.0);
      float emph = clamp((pal.a - 0.5) * 2.0, 0.0, 1.0);
      float land = 1.0 - max(water, sea);
      // The area: a wash of its colour, less on water, gone right down among
      // the towns (where the ground's own colours matter more).
      float wash = (mix(mix(0.08, 0.18, land), mix(0.16, 0.36, land), territoryMode) + emph * 0.25 * territoryMode) * smoothstep(0.001, 0.008, px);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.6 + pal.rgb * 0.55, wash);
      // The border: about a pixel wide (more for the one under the pointer).
      float tHalf = 0.5 + 0.35 * territoryMode + emph * territoryMode;
      float edge = (1.0 - smoothstep(tHalf, tHalf + 1.0, tPx)) * smoothstep(0.0003, 0.002, px);
      vec3 lineC = mix(pal.rgb * 0.55, vec3(1.0), 0.15 + 0.5 * emph * territoryMode);
      diffuseColor.rgb = mix(diffuseColor.rgb, lineC, edge * 0.85);
    }
  }
`;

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
  territoryUniforms.territoryWideBox.value.copy(box(wide));
  territoryUniforms.territoryDetailBox.value.copy(box(detail));

  const stats = { rasterMs: 0, shown: 0 };
  let key = "";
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
    /** "Territorios": the stronger look, with hover and click. */
    setActive(on: boolean) {
      active = on;
      territoryUniforms.territoryMode.value = on ? 1 : 0;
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
