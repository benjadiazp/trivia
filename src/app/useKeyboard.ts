import { useEffect, useLayoutEffect, useRef } from "react";

// Keyboard shortcuts for the host. `onKey` gets the key in lower case (" "
// for the space bar) and returns true when it used it. Held-down keys,
// shortcuts with Ctrl/Cmd/Alt and typing in a text field are ignored.
export default function useKeyboard(onKey: (key: string) => boolean | void) {
  const latest = useRef(onKey);
  useLayoutEffect(() => {
    latest.current = onKey;
  });

  useEffect(() => {
    let usedSpace = false;
    const typing = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
    const down = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
      if (latest.current(event.key.toLowerCase())) {
        // Otherwise the space bar would also press the button that has the
        // focus (e.g. "Correcta" after a mouse click).
        event.preventDefault();
        usedSpace = event.key === " ";
      }
    };
    // Buttons react to the space bar when it is released: stop that too.
    const up = (event: KeyboardEvent) => {
      if (event.key === " " && usedSpace) {
        event.preventDefault();
        usedSpace = false;
      }
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
    };
  }, []);
}
