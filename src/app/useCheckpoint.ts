import { useEffect, useLayoutEffect, useRef } from "react";
import { keepCheckpoint, startPlaying } from "./checkpointStore";
import type { GameName } from "./records";

// Keeps the checkpoint of the game on screen up to date. `state` says where
// the game is, or null once it has ended; it is asked after every redraw (a
// question answered, a letter marked, a pause) and as the page goes away, for
// the seconds left. It is a kB or two: cheaper to write than to compare.
export default function useCheckpoint(game: GameName, state: () => object | null) {
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  });
  // First, so that the game counts as being played before it is written down.
  useEffect(() => {
    const stop = startPlaying(game);
    const onLeave = () => keepCheckpoint(game, latest.current());
    window.addEventListener("pagehide", onLeave);
    return () => {
      window.removeEventListener("pagehide", onLeave);
      stop();
    };
  }, [game]);
  useEffect(() => keepCheckpoint(game, latest.current()));
}
