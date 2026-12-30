import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Picked } from "./inspect";
import { nearestPlace } from "./mapNavigation";
import type { SceneHost } from "./useMapScene";

type Menu = {
  x: number;
  y: number;
  cx: number;
  cy: number;
  picked: Picked | null;
  point: { lat: number; lon: number } | null;
  place: string | null;
};

function useDismissOutside(
  container: SceneHost["container"],
  open: boolean,
  selector: string,
  dismiss: (value: null) => void,
  onWheel = false,
) {
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(selector)) return;
      // A tap closing a menu does only that. Don't open a card or start a drag.
      if (event.type === "pointerdown" && event.target instanceof Node && container.current?.contains(event.target)) event.stopPropagation();
      dismiss(null);
    };
    document.addEventListener("pointerdown", away, true);
    if (onWheel) document.addEventListener("wheel", away, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      if (onWheel) document.removeEventListener("wheel", away, true);
    };
  }, [container, open, selector, dismiss, onWheel]);
}

export function useMapMenus(
  { ready, sceneRef, container }: Pick<SceneHost, "ready" | "sceneRef" | "container">,
  root: RefObject<HTMLDivElement | null>,
  year: number,
  blocked: boolean,
) {
  // The toolbar's popover open (Cámara, Capas, Hora y clima, Sonido, Ajustes): one at a time.
  const [tool, setTool] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);

  // The context menu: a right click without dragging (a right drag turns
  // the map), or a long press of a finger that doesn't move. Longer than
  // inspect.ts's tap (600 ms), so the finger lifting doesn't also open a card.
  const blockedRef = useRef(blocked);
  const yearRef = useRef(year);
  useLayoutEffect(() => {
    blockedRef.current = blocked;
    yearRef.current = year;
  });
  const openMenu = useCallback((clientX: number, clientY: number) => {
    const scene = sceneRef.current;
    const box = root.current?.getBoundingClientRect();
    if (!scene || !box || blockedRef.current) return;
    const point = scene.groundPoint(clientX, clientY);
    const place = nearestPlace(point, yearRef.current);
    setTool(null);
    setMenu({ x: clientX - box.left, y: clientY - box.top, cx: clientX, cy: clientY, picked: scene.inspect.peekAt(clientX, clientY), point, place });
  }, [sceneRef, root]);

  useEffect(() => {
    const el = container.current;
    if (!ready || !el) return;
    let right: { x: number; y: number } | null = null;
    let press: { x: number; y: number; id: number; timer: number } | null = null;
    const cancelPress = () => {
      if (press) clearTimeout(press.timer);
      press = null;
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse") {
        right = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
        return;
      }
      // A second finger is a pinch, not a press.
      if (!e.isPrimary || press) return cancelPress();
      const at = { x: e.clientX, y: e.clientY };
      press = { ...at, id: e.pointerId, timer: window.setTimeout(() => {
        press = null;
        openMenu(at.x, at.y);
      }, 650) };
    };
    const move = (e: PointerEvent) => {
      if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) cancelPress();
    };
    const up = (e: PointerEvent) => {
      if (press && e.pointerId === press.id) cancelPress();
      if (e.pointerType === "mouse" && e.button === 2 && right && Math.hypot(e.clientX - right.x, e.clientY - right.y) < 6) openMenu(e.clientX, e.clientY);
      right = null;
    };
    const noMenu = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true);
    el.addEventListener("pointercancel", cancelPress, true);
    el.addEventListener("contextmenu", noMenu);
    return () => {
      cancelPress();
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true);
      el.removeEventListener("pointercancel", cancelPress, true);
      el.removeEventListener("contextmenu", noMenu);
    };
  }, [ready, container, openMenu]);

  useDismissOutside(container, !!menu, "[data-map-menu]", setMenu, true);
  useDismissOutside(container, !!tool, "[data-map-toolbar]", setTool);
  return { menu, setMenu, tool, setTool };
}
