// One place decides how much of a display frame to spend on the scene.
// pictureScale chooses a scale for an upscaled pass. Without that pass,
// we adapt the canvas itself and can skip alternate animation frames.
import { createPictureScale } from "./pictureScale";
import type { createProfiler } from "./profiler";
import type { Post } from "./webgpu/post";
import type { WebGPURenderer } from "three/webgpu";

type PacingOptions = {
  fullRatio: number;
  sharpness: number;
  minScale: number;
  lowMemory: boolean;
  prof: Pick<ReturnType<typeof createProfiler>, "timing" | "takeGpuTimes" | "busy" | "newSize">;
  post: Pick<NonNullable<Post>, "compiling" | "warming" | "upscaling" | "setRenderScale"> | null;
  renderer: Pick<WebGPURenderer, "getPixelRatio" | "setPixelRatio" | "setSize">;
  container: Pick<HTMLElement, "clientWidth" | "clientHeight">;
  readonly pictured: boolean;
  readonly distance: number;
  readonly flying: boolean;
  readonly cut: number;
  readonly directing: boolean;
  readonly step: unknown;
  readonly followingStory: boolean;
};

export function createScenePacing(view: PacingOptions) {
  const { fullRatio, prof, post, renderer, container } = view;
  let slowDevice = false;
  let pinnedRatio = view.sharpness;
  let bestRatio = pinnedRatio || fullRatio;
  let frameSum = 0;
  let frameCount = 0;
  let lastLife = 0;
  let lastProbe = 0;
  // With the upscaling the canvas stays whole and the scene's share of it
  // follows the card (pictureScale.ts); without it (phones, other smoothings)
  // the canvas itself changes size, by the rule below.
  const picture = createPictureScale(view.minScale, prof.timing);
  const passScaled = () => !!post?.upscaling && !pinnedRatio;
  let compilingSince = 0;
  let compiledAt = 0;
  // The last story step whose shots directed the camera.
  let shotStep: unknown = null;
  let lastCut = 0;
  let lastFrame = 0;
  let slowFrames = 0;
  // When the scale's rule last ran from a drawn frame («Animación» off).
  let pacedAt = 0;
  // «Animación» off and the map still: drawn at full sharpness, whatever the scale while it moves.
  let atRest = false;
  const setRatio = (ratio: number) => {
    // Upsampling (webgpu/post.ts, «Reescalado» automático): the canvas stays
    // at full sharpness and the scene pass takes the lower ratio, rebuilt by
    // TAAU; the names and the effects after the pass keep every pixel.
    if (post?.upscaling && !pinnedRatio) {
      post.setRenderScale(ratio / fullRatio);
      ratio = fullRatio;
    } else post?.setRenderScale(1);
    if (renderer.getPixelRatio() === ratio) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(container.clientWidth, container.clientHeight, false);
  };

  // A device found slow is given another chance, except the phones: the page
  // may have opened while the machine was busy. After 10 s, twice as long
  // each time it proves slow again, and not while the GPU still needs more
  // than half a frame.
  let slowSince = 0;
  let slowWait = 10000;
  const quicken = (now: number, times: number[]) => {
    if (!slowDevice || view.lowMemory) return;
    slowSince ||= now;
    if (times.some((ms) => ms > 9)) slowSince = Math.max(slowSince, now - slowWait + 2000);
    if (now - slowSince < slowWait) return;
    slowDevice = false;
    slowFrames = slowSince = 0;
    slowWait *= 2;
  };

  const pace = (now: number, resting: boolean) => {
    const times = prof.takeGpuTimes();
    const cut = view.cut !== lastCut;
    lastCut = view.cut;
    if (view.directing) shotStep = view.step;
    if (prof.busy() || pinnedRatio) return;
    quicken(now, times);
    if (passScaled()) {
      // Set while the map was opening, before there was an upscaling.
      slowDevice = false;
      // Opening, or shaders being compiled: the frames and the GPU are busy
      // with that. (Compiled while frames go on, 4 s at most, one batch after
      // another counted together: on a full card it can take long, just when
      // a coarser picture helps.)
      if (post?.compiling) {
        compilingSince ||= now;
        compiledAt = now;
      } else if (now - compiledAt > 2000) compilingSince = 0;
      if (!view.pictured || post?.warming || (post?.compiling && now - compilingSince < 4000)) return picture.pause();
      for (const ms of times) picture.gpuTime(ms, now);
      picture.view(view.distance, view.flying, now);
      // A step counts as filmed while its camera is the story's: not once the
      // user has taken it (shots let go, a drag, a walk).
      const filming = view.followingStory && (view.directing || shotStep !== view.step) ? view.step : null;
      if (!picture.frame(now, resting, filming, cut)) return;
      bestRatio = fullRatio * picture.scale;
      setRatio(bestRatio);
      prof.newSize();
      return;
    }
    // Reads the frame rate: not while frames are let go on purpose.
    if (resting) {
      lastLife = 0;
      return;
    }
    if (lastLife && now - lastLife < 100) {
      frameSum += now - lastLife;
      frameCount++;
    }
    lastLife = now;
    if (frameCount < 30) return;
    const mean = frameSum / frameCount;
    frameSum = frameCount = 0;
    // Frames held to the display (~16.7 ms) say nothing about room to spare:
    // try a little sharper now and then, and step back if it doesn't hold.
    const room = mean < 12 || (mean < 18 && now - lastProbe > 6000);
    if (room && mean >= 12) lastProbe = now;
    // Down to one pixel per point. Twice the step when frames are far too
    // slow (under ~30 a second).
    const next = mean > 20 ? Math.max(1, bestRatio - (mean > 33 ? 0.5 : 0.25)) : room ? Math.min(fullRatio, bestRatio + 0.25) : bestRatio;
    if (next !== bestRatio) {
      bestRatio = next;
      setRatio(bestRatio);
      lastLife = 0;
    }
  };

  function resume() {
    if (!atRest) return;
    atRest = false;
    setRatio(bestRatio);
    prof.newSize();
  }

  // Count consecutive frames only. A drag or story with Animación off
  // supplies its own frames even when no animation loop is running.
  function beforeDraw(now: number, chained: boolean, animated: boolean, active: boolean) {
    const recent = lastFrame > 0 && now - lastFrame < 200;
    if (chained && recent) {
      slowFrames = now - lastFrame > 22 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames > 8 && !passScaled()) slowDevice = true;
    }
    const manual = !animated && recent && active && passScaled();
    if (!animated && (chained || manual) && passScaled()) {
      if (lastFrame) picture.screenFrame(now - lastFrame);
      resume();
      pace(now, pacedAt !== lastFrame);
      pacedAt = now;
    }
    lastFrame = now;
    return manual;
  }

  return {
    screenFrame: picture.screenFrame,
    get skipAlternate() { return slowDevice && !pinnedRatio; },
    passScaled, pace, beforeDraw, resume,
    moving() {
      if (slowDevice && !pinnedRatio && !passScaled()) setRatio(Math.min(fullRatio, 1));
    },
    /** Returns whether another frame must be drawn at the restored resolution. */
    settle(animated: boolean) {
      lastFrame = 0;
      if (!animated && passScaled() && picture.scale < 1) {
        atRest = true;
        setRatio(fullRatio);
        prof.newSize();
        return true;
      }
      if (renderer.getPixelRatio() === bestRatio) return false;
      setRatio(bestRatio);
      return true;
    },
    setSharpness(value: number) {
      pinnedRatio = value;
      bestRatio = pinnedRatio || fullRatio;
      picture.reset();
      prof.newSize();
      if (passScaled()) slowDevice = false;
      setRatio(bestRatio);
    },
    debug: () => ({ ...picture.debug(), slowDevice }),
  };
}
