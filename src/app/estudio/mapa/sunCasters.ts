// What of the great buildings stands between the ground and the sun, as a few
// plain shapes: walls and roofs (boxes) and rows of columns. With the shadow
// maps off (the default) webgpu/sunShade.ts works out from them, pixel by
// pixel, whether the sun is hidden: the shade under the temple's porticoes,
// their columns' stripes on the paving, the courts' walls and the sanctuary.
// Nothing is drawn for it and no picture is kept.
//
// The measures are those monuments.ts builds with: change them together.
import type { Instance } from "./cities";
import { COURT_LEVEL } from "./monuments";
import { METER } from "./units";

/** A box in its building's frame (metres, from the building's floor). */
export type SunBox = { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number };
/** Columns along x from `x0`, every `step`, `count` of them, `top` high. */
export type SunRow = { x0: number; z: number; step: number; count: number; radius: number; top: number };
/** A building: its middle (world x, z), its floor's height (world), how it is turned, and what casts. */
export type SunGroup = { x: number; y: number; z: number; yaw: number; boxes: SunBox[]; rows: SunRow[] };

const box = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): SunBox => ({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0, y1 });

/** monuments.ts `stoa`: a back wall, a roof on rows of columns, and the Royal Portico's high nave. */
function stoa(W: number, D: number, H: number, rows: number) {
  const boxes = [box(-W / 2, -D / 2, W / 2, -D / 2 + 1.2, -2, H), box(-W / 2 - 0.2, -D / 2, W / 2 + 0.2, D / 2 + 0.3, H, H + 0.8)];
  if (rows > 2) boxes.push(box(-W / 2, -D / 4, W / 2, D / 4, H, H * 1.25 + 2));
  const count = Math.floor((W - 4) / 6 + 1e-6) + 1;
  return {
    boxes,
    rows: Array.from({ length: rows }, (_, r) => ({ x0: -W / 2 + 2, z: -D / 2 + 3 + (r * (D - 5)) / Math.max(1, rows - 1), step: 6, count, radius: 0.55, top: H })),
  };
}

/** monuments.ts `templeCourt`: its walls with their gates, and the Women's Court's two porticoes. */
function court(W: number, D: number, H: number, women: boolean) {
  const [X, Z] = [W / 2, D / 2];
  const gate = Math.min(10, W / 6) / 2;
  const h = H + 0.35;
  const boxes = [box(-X, -Z, -X + 1.4, Z, -4, h), box(X - 1.4, -Z, X, Z, -4, h), box(-X, Z - 1.4, -gate, Z, -4, h), box(gate, Z - 1.4, X, Z, -4, h)];
  if (women) boxes.push(box(-X, -Z, -gate, -Z + 1.4, -4, h), box(gate, -Z, X, -Z + 1.4, -4, h));
  else boxes.push(box(-X, -Z, X, -Z + 1.4, -4, h));
  const rows: SunRow[] = [];
  if (women) {
    const z1 = Z - 13.4;
    for (const s of [-1, 1]) boxes.push(box(s * (X - 6.4) - s * 0.7, -z1, s * (X - 1.4), z1, 5, 5.6));
  }
  return { boxes, rows };
}

/**
 * Herodes' sanctuary, a model on the court of the priests: a porch as wide as
 * it is high and a narrower house behind it (Perspicacia «Templo»). In that
 * court's frame, 11 m behind its middle.
 */
const sanctuary = (level: number) => [box(-22, 0, 22, 10, 0, level + 44), box(-14, -33, 14, 0, 0, level + 40)];

/** What casts of one great building; null when nothing of it is worth it. */
export function sunGroup(k: Instance): SunGroup | null {
  const mo = k.monument;
  if (!mo) return null;
  const [W, D] = [k.w / METER, k.d / METER];
  const base = mo.slope > 0.3 ? mo.slope : 0;
  const at = { x: k.x, z: k.z, yaw: k.yaw };
  if (mo.id === "portico-real") return { ...at, y: k.y + base * METER, ...stoa(W, D, mo.height, 4) };
  if (mo.id.startsWith("portico-salomon") || mo.id.startsWith("porticos") || mo.id === "portico-columnas") return { ...at, y: k.y + base * METER, ...stoa(W, D, mo.height, 2) };
  const level = COURT_LEVEL[mo.id];
  if (level) {
    const women = mo.id === "patio-mujeres";
    const made = court(W, D, mo.height, women);
    // (Sunk half a metre, with 25 cm of paving: monuments.ts SUNK, COURT_PAVING.)
    const y = k.y + (base + level + 0.25) * METER;
    if (!women) made.boxes.push(...sanctuary(0));
    return { ...at, y, ...made };
  }
  // (Not the mount itself: its shade would fall on the valleys, whose ground doesn't ask for it.)
  return null;
}
