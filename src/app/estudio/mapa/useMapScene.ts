import { useCallback, useEffect, useRef, useState } from "react";
import { unlockSfx } from "../../sfx";
import { places } from "./atlas.mjs";
import { importance } from "./atlasLayers";
import { cardShift } from "./mapNavigation";
import { loadPeopleWhenIdle } from "./people";
import { MapUnsupported, type MapScene } from "./sceneApi";

// The scene's chunk (three.js and the map) starts downloading as this
// module runs, while the page hydrates, not after its first effect.
if (typeof window !== "undefined") import("./scene").catch(() => {});

export function useMapScene(onPlace: (id: string) => void) {
  const container = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MapScene | null>(null);
  const [ready, setReady] = useState(false);
  const [updatingTowns, setUpdatingTowns] = useState(false);
  // The first picture: the map's pipelines are made before it (scene.ts).
  const [pictured, setPictured] = useState(false);
  // Why the map can't show: no WebGPU (the map draws only with it since
  // 2026-12-11), a GPU that never answered, or the terrain didn't load
  // (offline without the saved files).
  const [failed, setFailed] = useState<"webgpu" | "gpu" | "load" | null>(null);
  // The profiler's panel (?depurar) is moved here, into its own corner.
  const profilerSlot = useRef<HTMLDivElement>(null);
  const [walking, setWalking] = useState(false);
  const [filming, setFilming] = useState(false);

  // Browser Back can restore the page with its timers and GPU state frozen.
  // Release the scene on pagehide, then rebuild on pageshow with the same
  // timeline state. Hearing a new map on the channel evicts an older cached
  // page in Chrome, which otherwise kept several large heaps per tab.
  const [opening, setOpening] = useState(0);
  useEffect(() => {
    let disposed = false;
    const left = new AbortController();
    const el = container.current;
    if (!el) return;
    if (!("gpu" in navigator) || !navigator.gpu) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- no WebGPU: show a message instead of the map
      setFailed("webgpu");
      return;
    }
    const maps = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("mapa-abierto");
    if (maps) {
      // Listening is what matters (nothing to do in a map that is alive).
      maps.onmessage = () => {};
      maps.postMessage("open");
    }
    // The sounds of the land can start only after the user touches the page.
    const unlock = () => unlockSfx();
    el.addEventListener("pointerdown", unlock);
    // (scene.ts goes on from here: what the making waits for.)
    el.dataset.making = "code";
    import("./scene")
      .then(({ createMapScene }) => createMapScene(el, places, importance, left.signal))
      .then((created) => {
        if (disposed) return;
        sceneRef.current = created;
        created.onWalk(setWalking);
        created.onUpdatingTowns(setUpdatingTowns);
        created.onCinema(setFilming);
        created.onPick(onPlace);
        setReady(true);
        void created.pictured.then(() => {
          if (disposed) return;
          setPictured(true);
          // The genealogy's people, off the page's first load (people.ts).
          loadPeopleWhenIdle();
        });
      })
      .catch((e: unknown) => {
        if (disposed) return;
        left.abort();
        setFailed(e instanceof MapUnsupported ? (e.reason === "timeout" ? "gpu" : "webgpu") : "load");
      });
    const leave = () => {
      if (disposed) return;
      disposed = true;
      left.abort();
      el.removeEventListener("pointerdown", unlock);
      sceneRef.current = null;
      // The hooks of ?depurar would hold the whole scene just left.
      delete (window as unknown as { mapa?: object }).mapa;
    };
    const back = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setReady(false);
      setUpdatingTowns(false);
      setPictured(false);
      setFailed(null);
      setOpening((n) => n + 1);
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", back);
      leave();
      // Not in leave(): a page put away must still hear the next map.
      maps?.close();
    };
  }, [opening, onPlace]);

  // ?depurar: the profiler's panel leaves the stage (where every panel
  // would cover it) for its own place under the toolbar.
  useEffect(() => {
    const pre = container.current?.querySelector<HTMLPreElement>(":scope > pre");
    const slot = profilerSlot.current;
    if (!ready || !pre || !slot) return;
    Object.assign(pre.style, { position: "static", right: "", top: "", fontSize: "10px", lineHeight: "1.3" });
    slot.appendChild(pre);
  }, [ready]);

  const shift = useCallback(() => cardShift(container.current?.clientWidth ?? window.innerWidth), []);
  return { container, sceneRef, profilerSlot, ready, pictured, updatingTowns, walking, filming, failed, opening, shift };
}

export type SceneHost = ReturnType<typeof useMapScene>;

export function useMapViewport({ sceneRef }: Pick<SceneHost, "sceneRef">) {
  const root = useRef<HTMLDivElement>(null);
  // Full screen and nobody touching anything: the timeline slides away.
  const [idle, setIdle] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // Full screen: the map alone, without the site's menu.
  useEffect(() => {
    const changed = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else root.current?.requestFullscreen?.().catch(() => {});
  };

  // Full screen: the timeline slides away after a few quiet seconds and
  // comes back with any touch, move or key.
  useEffect(() => {
    if (!fullscreen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leaving full screen shows the timeline again
      setIdle(false);
      return;
    }
    let timer = 0;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 3500);
    };
    wake();
    const events = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
    for (const e of events) window.addEventListener(e, wake, true);
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, wake, true);
    };
  }, [fullscreen]);

  // A card that comes up over what it tells of (on a phone it takes half the
  // screen) moves the map, not itself. Its place in the page, not on the
  // screen: it is still sliding in.
  const clearOf = useCallback((id: string | null, card: HTMLElement) => {
    const box = root.current?.getBoundingClientRect();
    const column = card.offsetParent?.getBoundingClientRect();
    if (!box || !column) return;
    const left = column.left - box.left + card.offsetLeft;
    const top = column.top - box.top + card.offsetTop;
    sceneRef.current?.keepClear(id, { left, top, right: left + card.offsetWidth, bottom: top + card.offsetHeight });
  }, [sceneRef]);
  return { root, fullscreen, toggleFullscreen, idle, clearOf };
}
