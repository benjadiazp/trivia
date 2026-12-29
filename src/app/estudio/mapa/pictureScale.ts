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

/** `timed`: the renderer reads the GPU's times; without them the frames' own say when it is too much. */
export function createPictureScale(min: number, timed: boolean) {
  let scale = 1;
  let changedAt = 0;
  // When the last step up was, until it has held (0: none waiting), and the scale before it.
  let roseAt = 0;
  let roseFrom = 1;
  // How long the view must be quiet before a step up; doubled by each one taken back.
  let patience = 1;
  // The GPU's times at this scale, the newest last, and when each was read.
  let gpu: number[] = [];
  let readAt: number[] = [];
  let gpuAt = -Infinity;
  // Frames timed with never a GPU time: a browser that says it gives them and doesn't.
  let unread = 0;
  // The screen's own frames and the map's, the newest last.
  const screen: number[] = [];
  let seen = 0;
  let clock = 0;
  // The shortest frames of each half second, for the last ten seconds.
  let shortest: { at: number; gap: number }[] = [];
  let gaps: number[] = [];
  let lastFrame = 0;
  let seenFrom = 0;
  let seenAt = 0;
  // Without GPU times: a run of drops being tried (the scale and the frame it
  // started from), and the frame found not to depend on the scale (a screen
  // or browser held to 30 a second, a busy processor; 0: none).
  let trial: { from: number; gap: number } | null = null;
  let held = 0;
  // The step of a story being filmed, and whether its one drop was taken.
  let film: unknown = null;
  let filmDropped = false;
  /**
   * The frame to hold: the screen's own, or the multiple of it nearest 60 a
   * second on a faster one (120 Hz: every second frame). From the shortest
   * of the last ten seconds: while the card is late the screen looks slower
   * than it is, but the window may move to a slower screen.
   */
  const fastest = () => Math.min(...shortest.map((s) => s.gap));
  const period = () => {
    const f = fastest();
    return f === Infinity ? 1000 / 60 : Math.min(1000 / 60, f * Math.ceil(11 / f));
  };
  /** The scale whose cost would be `aim` ms, if this one's is `ms`. */
  const fit = (ms: number, aim: number) => Math.sqrt(Math.max(0, ((cost(scale) * aim) / ms - FIXED) / (1 - FIXED)));
  const go = (to: number, now: number) => {
    const next = Math.min(1, Math.max(min, to));
    // Under a few per cent the change is not worth making the pictures again.
    if (next !== min && next !== 1 && Math.abs(next / scale - 1) < 0.04) return false;
    if (next === scale) return false;
    if (next < scale) {
      if (roseAt) patience = Math.min(32, patience * 2);
      roseAt = 0;
      filmDropped = true;
    } else {
      roseAt = now;
      roseFrom = scale;
    }
    scale = next;
    changedAt = now;
    gpu = [];
    readAt = [];
    gaps = [];
    return true;
  };
  /** Number and span of consecutive readings over the limit. */
  const over = (limit: number) => {
    let n = 0;
    const last = gpu.length - 1;
    while (n <= last && gpu[last - n] > limit) n++;
    return { n, span: n ? readAt[last] - readAt[last - n + 1] : 0 };
  };
  return {
    get scale() {
      return scale;
    },
    period,
    /** One of the screen's own frames, drawn or not. */
    screenFrame(gap: number) {
      if (!(gap > 0)) return;
      clock += gap;
      if (gap > 50) return;
      screen.push(gap);
      if (screen.length > 60) screen.shift();
      if (++seen % 30 || screen.length < 60) return;
      // The shorter ones of the last second.
      shortest = shortest.filter((s) => clock - s.at < 10000);
      shortest.push({ at: clock, gap: Math.max(1, [...screen].sort((a, b) => a - b)[12]) });
    },
    /** A frame's GPU time, drawn at this scale. */
    gpuTime(ms: number, now: number) {
      if (!(ms > 0.05)) return;
      // The profiler samples about every five frames. Forget readings
      // across a pause, leaving room for slow cards whose samples can
      // be over a second apart even while they draw continuously.
      const previous = gpu[gpu.length - 1];
      if (previous && now - gpuAt >= Math.min(2500, Math.max(1000, 12 * Math.min(previous, ms)))) {
        gpu.length = readAt.length = gaps.length = 0;
      }
      gpuAt = now;
      gpu.push(ms);
      readAt.push(now);
      if (gpu.length > 16) {
        gpu.shift();
        readAt.shift();
      }
    },
    /** Another view (a flight, a zoom): what was learnt of the last one no longer counts. `distance` from the point looked at. */
    view(distance: number, flying: boolean, now: number) {
      if (!flying && seenFrom && Math.abs(Math.log(distance / seenFrom)) < 0.5) return;
      seenFrom = distance;
      seenAt = now;
      patience = Math.min(patience, flying ? 1 : 2);
      roseAt = 0;
    },
    /** The map isn't being drawn as usual (opening, shaders compiling): what was read says nothing. */
    pause() {
      gpu = [];
      readAt = [];
      gaps = [];
      lastFrame = 0;
    },
    /**
     * Once a frame; true when the scale has changed. `resting`: frames are
     * let go on purpose (nothing moves), so their times say nothing; the
     * GPU's still do. `filming`: the story step being told, if any; a change
     * of sharpness shows in a shot, so only step up at a hard cut. After one drop another
     * only for what stays far over for a whole second.
     */
    frame(now: number, resting: boolean, filming: unknown = null, cut = false): boolean {
      const gap = now - lastFrame;
      const fair = lastFrame > 0 && gap < 200 && !resting;
      lastFrame = now;
      if (filming !== film) {
        film = filming;
        filmDropped = false;
      }
      if (fair) {
        gaps.push(gap);
        if (gaps.length > 60) gaps.shift();
      } else gaps = [];
      if (roseAt && now - roseAt > patience * 8000) {
        roseAt = 0;
        patience = Math.max(1, patience / 2);
      }
      const frame = period();
      // (A television at 30 a second is never late for being one.)
      const due = shortest.length ? Math.max(frame, fastest()) : frame;
      const late = (n: number, than = due) => gaps.slice(-n).filter((g) => g > than * 1.3).length;
      const quiet = now - changedAt > patience * 1500;
      if (timed && gpuAt === -Infinity && fair) unread++;
      const dropped = !!film && filmDropped;
      if (timed && unread < 300) {
        if (now - gpuAt > 2000) return false;
        const aim = frame * AIM;
        // A busy opening can leave the rest of the scene soft even when
        // the GPU is now idle. Use the same headroom test as a free view,
        // once at the edit between two shots. After a rise the new shot
        // can still drop if it is more expensive than the previous one.
        const canRaise = () => scale < 1 && quiet && gpu.length >= 16 && (resting || (gaps.length >= 20 && late(20) <= 2));
        const raise = () => {
          const slow = [...gpu].sort((a, b) => a - b)[13];
          return slow < aim * 0.8 && go(Math.min(fit(slow, aim * 0.95), scale * 1.25), now);
        };
        if (film && cut && canRaise() && raise()) {
          filmDropped = false;
          return true;
        }
        // A step's one drop was fitted while its town and people were still
        // arriving: if it keeps getting heavier, the rest must not run late.
        // (A whole frame of GPU time for a second: no hiccup lasts that.)
        if (dropped) {
          const far = over(frame);
          return far.n >= 4 && far.span >= 1000 && go(fit(median(gpu.slice(-3)), aim), now);
        }
        // Far over: three readings in a row (one or two come from a tile or a
        // town arriving); in a view that had settled, half a second of them, or
        // any other program's hiccup would show as a change of sharpness. (In
        // time as well as in readings: they come every fifth frame, so far
        // over the frame seven of them would take a second and more. Not in a
        // step being filmed: its one drop is better fitted a little later.)
        const settled = !!film || now - Math.max(changedAt, seenAt) > 4000;
        const some = settled ? 12 : 6;
        const far = over(frame * 1.1);
        if (far.n >= (settled ? 7 : 3) || (!film && far.n >= 4 && far.span >= 550)) return go(fit(median(gpu.slice(-3)), aim), now);
        // A little over, frames still on time: over a second of it.
        if (gpu.length >= 14 && median(gpu) > frame * 0.9) return go(fit(median(gpu), aim), now);
        // Frames late with the GPU well past its aim: something else is on the
        // card too. (Late with it at its aim is the processor's doing, a town
        // or a story being built, and a coarser picture would not help.)
        if (!resting && gpu.length >= some && late(20) >= 5 && median(gpu.slice(-some)) > frame * 0.82) return go(fit(median(gpu.slice(-some)), aim * 0.85), now);
        // Up: over a second's readings (another program's work comes in
        // bursts), all but the two slowest leave room, and frames come on time.
        return !film && canRaise() && raise();
      }
      // No GPU time from this browser.
      if (dropped || gaps.length < 12) return false;
      const mean = gaps.slice(-12).reduce((a, b) => a + b, 0) / 12;
      if (mean < held * 0.7) held = 0;
      const wanted = Math.max(frame, held);
      if (late(12, wanted) >= 6) {
        // A step up that didn't hold: back to the size that did.
        if (roseAt && roseFrom < scale) return go(roseFrom, now);
        if (scale > min) {
          trial ??= { from: scale, gap: mean };
          return go(Math.max(fit(mean, wanted * 0.9), scale * 0.7), now);
        }
        // As small as it gets and no faster: the size was not the cause.
        // Back to where it was, and that frame is the one to hold.
        if (trial && gaps.length >= 24 && mean > trial.gap * 0.85) {
          const { from } = trial;
          held = mean;
          trial = null;
          const changed = !film && go(from, now);
          roseAt = 0;
          return changed;
        }
        // It helped, but not enough: what it gives is the frame to hold.
        if (gaps.length >= 60) {
          held = mean;
          trial = null;
        }
        return false;
      }
      if (gaps.length < 60) return false;
      trial = null;
      return !film && scale < 1 && now - changedAt > patience * 4000 && late(60, wanted) <= 1 && go(scale * 1.12, now);
    },
    /** Back to full sharpness (the settings changed). */
    reset() {
      scale = 1;
      patience = 1;
      roseAt = 0;
      gpu = [];
      readAt = [];
      gaps = [];
      shortest = [];
      trial = null;
      held = 0;
      film = null;
      filmDropped = false;
    },
    debug: () => ({ scale, gpu: gpu.length ? median(gpu) : null, frame: period(), aim: period() * AIM, patience, readings: gpu.length, filming: !!film }),
  };
}
