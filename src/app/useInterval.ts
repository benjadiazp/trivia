import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

// Calls fn every `ms` milliseconds between start() and stop(). Always calls
// the latest fn, so it can read fresh state.
export default function useInterval(fn: () => void, ms: number) {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  const id = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = useCallback(() => {
    if (id.current !== null) clearInterval(id.current);
    id.current = null;
  }, []);
  const start = useCallback(() => {
    if (id.current !== null) return;
    id.current = setInterval(() => latest.current(), ms);
  }, [ms]);

  useEffect(() => stop, [stop]);
  return { start, stop };
}
