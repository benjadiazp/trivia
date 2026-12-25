// The share of the canvas the scene is drawn at («Reescalado» automático,
// screens over 1x: webgpu/post.ts rebuilds the rest): the sharpest picture
// the card holds at a steady 60. Pure numbers in and out, so it can be tried
// without a map.
//
// It aims at a GPU time. What the scene costs is nearly a straight line in
// its pixels, so one reading says which size fits and the picture goes there
// at once instead of walking. Down fast in a new view (three readings far
// over, about fifteen frames), past a hiccup in one looked at for a while; up
// only after a quiet moment, and more slowly each time a step up had to be
// taken back. Where the browser gives no GPU time, the frames' own
// times say when it is too much, and a small step up is tried now and then.

/** The part of the full-size cost that does not shrink with the pixels (measured at Jerusalén, 0.5 to 1: about a quarter). */
const FIXED = 0.25;
/** The GPU time aimed at, as a share of the frame: the rest is for the browser, the screen and what else the card does. */
const AIM = 0.75;
const cost = (scale: number) => FIXED + (1 - FIXED) * scale * scale;
const median = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1];

export function createPictureScale(min: number) {
  let scale = 1;
  let changedAt = 0;
  // When the last step up was, until it has held (0: none waiting).
  let roseAt = 0;
  // How long the view must be quiet before a step up; doubled by each one taken back.
  let patience = 1;
  // The GPU's times at this scale, the newest last.
  let gpu: number[] = [];
  let gpuAt = -Infinity;
  // The screen's own frames and the map's, the newest last.
  const screen: number[] = [];
  let seen = 0;
  let gaps: number[] = [];
  let lastFrame = 0;
  let seenFrom = 0;
  let seenAt = 0;
  /**
   * The frame to hold: the screen's own, or the multiple of it nearest 60 a
   * second on a faster one (120 Hz: every second frame). From the shortest
   * seen: while the card is late the screen looks slower than it is.
   */
  let fastest = Infinity;
  const period = () => (fastest === Infinity ? 1000 / 60 : Math.min(1000 / 60, fastest * Math.ceil(11 / fastest)));
  /** The scale whose cost would be `aim` ms, if this one's is `ms`. */
  const fit = (ms: number, aim: number) => Math.sqrt(Math.max(0, ((cost(scale) * aim) / ms - FIXED) / (1 - FIXED)));
  const go = (to: number, now: number) => {
    const next = Math.min(1, Math.max(min, to));
    // Under a few per cent the change is not worth making the pictures again.
    if (next !== min && next !== 1 && Math.abs(next / scale - 1) < 0.04) return false;
    if (next === scale) return false;
    if (next < scale) {
      if (roseAt && now - roseAt < 8000) patience = Math.min(32, patience * 2);
      roseAt = 0;
    } else roseAt = now;
    scale = next;
    changedAt = now;
    gpu = [];
    gaps = [];
    return true;
  };
  return {
    get scale() {
      return scale;
    },
    period,
    /** One of the screen's own frames, drawn or not. */
    screenFrame(gap: number) {
      if (gap <= 0 || gap > 50) return;
      screen.push(gap);
      if (screen.length > 60) screen.shift();
      // The shorter ones of the last second.
      if (++seen % 30 === 0 && screen.length === 60) fastest = Math.max(1, Math.min(fastest, [...screen].sort((a, b) => a - b)[12]));
    },
    /** A frame's GPU time, drawn at this scale. */
    gpuTime(ms: number, now: number) {
      if (!(ms > 0.05)) return;
      gpuAt = now;
      gpu.push(ms);
      if (gpu.length > 16) gpu.shift();
    },
    /** Another view (a flight, a zoom): what was learnt of the last one no longer counts. `distance` from the point looked at. */
    view(distance: number, flying: boolean, now: number) {
      if (!flying && seenFrom && Math.abs(Math.log(distance / seenFrom)) < 0.5) return;
      seenFrom = distance;
      seenAt = now;
      patience = Math.min(patience, flying ? 1 : 2);
      roseAt = 0;
    },
    /**
     * Once a frame; true when the scale has changed. `resting`: frames are
     * let go on purpose (nothing moves), so their times say nothing; the
     * GPU's still do.
     */
    frame(now: number, resting: boolean): boolean {
      const gap = now - lastFrame;
      const timed = lastFrame > 0 && gap < 200 && !resting;
      lastFrame = now;
      if (timed) {
        gaps.push(gap);
        if (gaps.length > 60) gaps.shift();
      } else gaps = [];
      if (roseAt && now - roseAt > 8000) {
        roseAt = 0;
        patience = Math.max(1, patience / 2);
      }
      const frame = period();
      // (A television at 30 a second is never late for being one.)
      const due = fastest === Infinity ? frame : Math.max(frame, fastest);
      const late = (n: number, than = due) => gaps.slice(-n).filter((g) => g > than * 1.3).length;
      const quiet = now - changedAt > patience * 1500;
      if (now - gpuAt < 2000) {
        const aim = frame * AIM;
        // Far over: three readings in a row (one or two come from a tile or a
        // town arriving); in a view that had settled, half a second of them, or
        // any other program's hiccup would show as a change of sharpness.
        const need = now - Math.max(changedAt, seenAt) > 4000 ? 7 : 3;
        if (gpu.length >= need && Math.min(...gpu.slice(-need)) > frame * 1.1) return go(fit(median(gpu.slice(-3)), aim), now);
        // A little over, frames still on time: over a second of it.
        if (gpu.length >= 14 && median(gpu) > frame * 0.9) return go(fit(median(gpu), aim), now);
        // Frames late with the GPU well past its aim: something else is on the
        // card too. (Late with it at its aim is the processor's doing, a town
        // or a story being built, and a coarser picture would not help.)
        if (!resting && gpu.length >= 6 && late(20) >= 5 && median(gpu.slice(-6)) > frame * 0.82) return go(fit(median(gpu.slice(-6)), aim * 0.85), now);
        // Up: over a second's readings (another program's work comes in
        // bursts), all but the two slowest leave room, and frames come on time.
        if (scale === 1 || !quiet || gpu.length < 16 || (!resting && (gaps.length < 20 || late(20) > 2))) return false;
        const slow = [...gpu].sort((a, b) => a - b)[13];
        return slow < aim * 0.8 && go(Math.min(fit(slow, aim * 0.95), scale * 1.25), now);
      }
      // No GPU time from this browser.
      if (gaps.length >= 12 && late(12, frame) >= 6) {
        const mean = gaps.slice(-12).reduce((a, b) => a + b, 0) / 12;
        return go(Math.max(fit(mean, frame * 0.9), scale * 0.7), now);
      }
      return scale < 1 && now - changedAt > patience * 4000 && gaps.length >= 60 && late(60, frame) <= 1 && go(scale * 1.12, now);
    },
    /** Back to full sharpness (the settings changed). */
    reset() {
      scale = 1;
      patience = 1;
      roseAt = 0;
      gpu = [];
      gaps = [];
    },
    debug: () => ({ scale, gpu: gpu.length ? median(gpu) : null, frame: period(), aim: period() * AIM, patience, readings: gpu.length }),
  };
}
