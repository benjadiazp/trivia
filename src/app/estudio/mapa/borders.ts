// The borders of each era, painted into the ground like the roads (roads.ts):
// tribes, kingdoms, empires and Roman provinces as the JW maps draw them
// (src/data/borders.json; research in plans/research/borders.md). Two
// textures for each of the map's two regions:
// - the areas, each tinted faintly with its own colour;
// - the border lines, as soft ridges the ground's shader cuts to a thin line
//   (about two pixels at any height).
// Their names are labels (scene.ts). Redrawn only when the era changes.
import * as THREE from "three";
import eras from "@/data/borders.json";

type Region = { lon: [number, number]; lat: [number, number] };
export type BorderEra = (typeof eras)[number];

export const borderUniforms = {
  borderFillWide: { value: null as THREE.Texture | null },
  borderFillDetail: { value: null as THREE.Texture | null },
  borderLineWide: { value: null as THREE.Texture | null },
  borderLineDetail: { value: null as THREE.Texture | null },
  borderWideBox: { value: new THREE.Vector4() },
  borderDetailBox: { value: new THREE.Vector4() },
  borderTexel: { value: new THREE.Vector2(1, 1) },
  borderOn: { value: 0 },
};

export const BORDER_GLSL = /* glsl */ `
  if (borderOn > 0.5) {
    vec2 bU = (vLife - borderDetailBox.xy) / (borderDetailBox.zw - borderDetailBox.xy);
    bool bIn = bU.x > 0.0 && bU.x < 1.0 && bU.y > 0.0 && bU.y < 1.0;
    vec2 bW = (vLife - borderWideBox.xy) / (borderWideBox.zw - borderWideBox.xy);
    vec4 fill = bIn ? texture2D(borderFillDetail, bU) : texture2D(borderFillWide, bW);
    vec4 line = bIn ? texture2D(borderLineDetail, bU) : texture2D(borderLineWide, bW);
    float land = 1.0 - max(water, sea);
    // The area: a faint wash of its colour, less on water.
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.6 + fill.rgb * 0.55, fill.a * mix(0.12, 0.25, land));
    // The border: about two pixels wide, never under 300 m.
    float reach = (bIn ? borderTexel.y : borderTexel.x) * 2.0;
    float half_ = max(0.015, px * 1.1);
    float th = max(1.0 - half_ / reach, 0.3);
    float fw = max(fwidth(line.a), 0.004);
    float edge = smoothstep(th - fw, th + fw, line.a);
    // Faded out right down among the towns.
    edge *= smoothstep(0.0003, 0.002, px);
    // Dashed when seen from close enough for the dashes to show.
    vec3 lineC = line.rgb / max(line.a, 0.01);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(lineC, vec3(1.0), 0.15), edge * 0.85);
  }
`;

const hex = (c: string) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];

export function createBorders(project: (lat: number, lon: number) => [number, number], wide: Region, detail: Region) {
  const make = (r: Region, width: number) => {
    const height = Math.round((width * (r.lat[1] - r.lat[0])) / (r.lon[1] - r.lon[0]));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.premultiplyAlpha = false;
    return { r, canvas, texture };
  };
  const box = (r: Region) => {
    const [x0, z0] = project(r.lat[1], r.lon[0]);
    const [x1, z1] = project(r.lat[0], r.lon[1]);
    return new THREE.Vector4(x0, z0, x1, z1);
  };
  const fillWide = make(wide, 1024);
  const fillDetail = make(detail, 1024);
  const lineWide = make(wide, 2048);
  const lineDetail = make(detail, 2048);
  borderUniforms.borderFillWide.value = fillWide.texture;
  borderUniforms.borderFillDetail.value = fillDetail.texture;
  borderUniforms.borderLineWide.value = lineWide.texture;
  borderUniforms.borderLineDetail.value = lineDetail.texture;
  const wb = box(wide);
  const db = box(detail);
  borderUniforms.borderWideBox.value.copy(wb);
  borderUniforms.borderDetailBox.value.copy(db);
  borderUniforms.borderTexel.value.set(Math.abs(wb.z - wb.x) / 2048, Math.abs(db.z - db.x) / 2048);

  const path = (g: CanvasRenderingContext2D, m: ReturnType<typeof make>, ring: number[][]) => {
    const { r, canvas } = m;
    g.beginPath();
    ring.forEach(([lat, lon], i) => {
      const x = ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * canvas.width;
      const y = ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * canvas.height;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.closePath();
  };
  const drawFill = (m: ReturnType<typeof make>, list: BorderEra[]) => {
    const g = m.canvas.getContext("2d")!;
    g.clearRect(0, 0, m.canvas.width, m.canvas.height);
    for (const era of list)
      for (const region of era.regions) {
        g.fillStyle = region.color;
        path(g, m, region.polygon);
        g.fill();
      }
    m.texture.needsUpdate = true;
  };
  // The ridge is drawn into the alpha, the line's colour into the colour
  // (premultiplied by the canvas: the shader divides it back out).
  const drawLines = (m: ReturnType<typeof make>, list: BorderEra[]) => {
    const g = m.canvas.getContext("2d")!;
    g.clearRect(0, 0, m.canvas.width, m.canvas.height);
    g.lineJoin = "round";
    for (const era of list)
      for (const region of era.regions) {
        const [r, gg, b] = hex(region.color).map((v) => Math.round(v * 0.55));
        for (const [w, a] of [
          [4, 0.25],
          [3, 0.34],
          [2, 0.5],
          [1, 1],
        ]) {
          g.strokeStyle = `rgba(${r},${gg},${b},${a})`;
          g.lineWidth = w;
          path(g, m, region.polygon);
          g.stroke();
        }
      }
    m.texture.needsUpdate = true;
  };

  let shown = "";
  return {
    /** The eras whose borders show in this year. */
    erasAt(year: number) {
      return (eras as BorderEra[]).filter((e) => year >= e.from && year <= e.until);
    },
    setYear(year: number) {
      const list = this.erasAt(year).filter((e) => e.regions.length);
      const key = list.map((e) => e.id).join(",");
      if (key === shown) return;
      shown = key;
      drawFill(fillWide, list);
      drawFill(fillDetail, list);
      drawLines(lineWide, list);
      drawLines(lineDetail, list);
    },
    setVisible(on: boolean) {
      borderUniforms.borderOn.value = on ? 1 : 0;
    },
    dispose() {
      for (const m of [fillWide, fillDetail, lineWide, lineDetail]) m.texture.dispose();
    },
  };
}
