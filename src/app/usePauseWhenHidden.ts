import { useEffect, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";

// Pauses a game when its page is hidden (another tab, the screen locked).
// `running` is true while the game can be paused; `pause` must only pause,
// never resume. Nothing happens when the page is seen again: the host resumes
// with the game's own button, once everyone is back.
export default function usePauseWhenHidden(running: boolean, pause: () => void) {
  const latest = useRef({ running, pause });
  useLayoutEffect(() => {
    latest.current = { running, pause };
  });

  useEffect(() => {
    const onChange = () => {
      // Drawn at once, not in React's own time: a tablet may freeze the page
      // right after this event, with the clock still running and the last
      // picture (a question, the answer the host was looking at) on screen.
      if (document.hidden && latest.current.running) flushSync(latest.current.pause);
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
}
