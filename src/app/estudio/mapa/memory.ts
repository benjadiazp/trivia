// How much memory the map may use on this device.
//
// iOS gives a Safari tab far less than the device has (an iPhone tab is
// killed past a limit Apple doesn't publish, thought to be ~1.5-2 GB, and the
// page reloads: the owner saw that when
// moving the timeline). Phones, devices that report 4 GB or less
// (navigator.deviceMemory, Chrome only) and small screens get the "low"
// budget: fewer terrain tiles kept, smaller pictures, fewer people, fields and
// particles, smaller shadow maps. `?memoria=baja` (or `?memoria=normal`)
// chooses it by hand, for testing on the desktop.
//
// Read once, when the map starts: every module sizes itself from it.

export type MemoryTier = "low" | "normal";

const detect = (): MemoryTier => {
  if (typeof window === "undefined") return "normal";
  const asked = new URLSearchParams(window.location.search).get("memoria");
  if (asked === "baja") return "low";
  if (asked === "normal") return "normal";
  const ua = navigator.userAgent;
  // Phones only. The iPads (iPadOS reports itself as a Mac with a touch
  // screen) get the full budget: the owner wants the richer look there
  // (2026-12-10); their screens are large, so they don't match `small`.
  const phone = /iPhone|iPod/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua));
  const reported = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const small = Math.min(window.screen.width, window.screen.height) < 600;
  return phone || (reported != null && reported <= 4) || small ? "low" : "normal";
};

export const MEMORY_TIER: MemoryTier = detect();
const low = MEMORY_TIER === "low";
// A computer, not a tablet (no touch) with cores to spare: room for more of
// what costs only copies. The iPads keep the normal numbers.
const roomy = !low && typeof navigator !== "undefined" && !navigator.maxTouchPoints && (navigator.hardwareConcurrency ?? 4) >= 8;

/** The sizes and counts that follow the budget (normal → low). */
export const BUDGET = {
  tier: MEMORY_TIER,
  /** Streamed ground tiles kept (scene.ts createStream): fine ~6 MB each with their pictures. */
  fineTiles: low ? 24 : 64,
  ultraTiles: low ? 16 : 40,
  /** How far tiles load and are let go (world units), fine and ultra. */
  fineLoad: low ? 10 : 16,
  fineUnload: low ? 14 : 24,
  ultraLoad: low ? 1.8 : 2.5,
  ultraUnload: low ? 2.4 : 3.5,
  /** Years whose generated town plans are kept (towns.ts). */
  keepYears: low ? 2 : 8,
  /** People in one town at most (crowd.ts). */
  crowd: low ? 160 : 600,
  /** Trees near and far (vegetation.ts). */
  trees: low ? 2500 : 6000,
  farTrees: low ? 2500 : roomy ? 16000 : 6000,
  /** The ground's close-up detail pictures (groundDetail.ts), pixels a side. */
  groundDetail: low ? 256 : 512,
  /** Model cards (impostors.ts), pixels a view. */
  cardTile: low ? 64 : 128,
  /** Fields' masks (farmland.ts), texels a side. */
  fieldMask: low ? 1024 : 2048,
  /** Particles (vfx.ts) and falling rain or snow (weather), at most. */
  particles: low ? 2500 : 6000,
  precipScale: low ? 0.4 : 1,
  /** Shadow map size a cascade (webgpu/shadows.ts), at most. */
  shadowMap: low ? 1024 : 4096,
  /** A year change waits this long for the slider to settle (ms). */
  settleMs: 300,
};
