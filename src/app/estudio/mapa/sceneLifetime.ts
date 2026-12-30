// Stop work before releasing the resources it reads. Layers release their
// resources in registration order (some share terrain buffers). Stop and
// release hooks unwind in reverse so the renderer outlives its dependents.
type Cleanup = () => void;
type Resource = { dispose: Cleanup };

export function createSceneLifetime() {
  const stops: Cleanup[] = [];
  const resources: Resource[] = [];
  const releases: Cleanup[] = [];
  let disposed = false;

  // Even a broken layer must not strand a worker or the WebGPU device.
  const run = (cleanup: Cleanup) => {
    try {
      cleanup();
    } catch (error) {
      console.error("Map cleanup failed", error);
    }
  };
  const release = (resource: Resource) => run(() => resource.dispose());
  const defer = (stack: Cleanup[], cleanup: Cleanup) => {
    // The renderer may finish loading after a timeout or navigation.
    if (disposed) run(cleanup);
    else stack.push(cleanup);
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    while (stops.length) run(stops.pop()!);
    resources.forEach(release);
    resources.length = 0;
    while (releases.length) run(releases.pop()!);
  };

  return {
    get disposed() {
      return disposed;
    },
    check() {
      if (disposed) throw new Error("The map was closed while loading");
    },
    onStop: (cleanup: Cleanup) => defer(stops, cleanup),
    own(...items: Resource[]) {
      if (disposed) items.forEach(release);
      else resources.push(...items);
    },
    onRelease: (...callbacks: Cleanup[]) => defer(releases, () => callbacks.forEach(run)),
    dispose,
  };
}

export type SceneLifetime = ReturnType<typeof createSceneLifetime>;

/** One owner from the first download until the page leaves, even if setup fails. */
export async function openScene<T>(left: AbortSignal, build: (lifetime: SceneLifetime) => Promise<T>): Promise<T> {
  left.throwIfAborted();
  const lifetime = createSceneLifetime();
  // A terminated worker cannot resolve its pending requests. Let the caller
  // finish on abort even if it was waiting for one of those replies.
  const stopped = new Promise<never>((_, reject) => {
    const leave = () => {
      lifetime.dispose();
      reject(left.reason);
    };
    left.addEventListener("abort", leave, { once: true });
    lifetime.onRelease(() => left.removeEventListener("abort", leave));
  });
  try {
    return await Promise.race([build(lifetime), stopped]);
  } catch (error) {
    lifetime.dispose();
    throw error;
  }
}
