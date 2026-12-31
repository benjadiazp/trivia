import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import type { Countdown } from "./countdown";
import useInterval from "./useInterval";

const exact = (seconds: number) => seconds;

// Runs a countdown while `running` is true and returns the seconds left, for
// a component to show. The clock keeps the time: `every` (ms) is only how
// often the screen looks at it, so a late look costs nothing. `show` rounds
// what is returned, so a component that shows whole seconds redraws once a
// second. `onTimeout` is called once, only while running.
export default function useCountdown({
  clock,
  running,
  every,
  onTimeout,
  show = exact,
}: {
  clock: Countdown;
  running: boolean;
  every: number;
  onTimeout: () => void;
  show?: (seconds: number) => number;
}) {
  const [seconds, setSeconds] = useState(() => show(clock.left()));
  const { start, stop } = useInterval(() => {
    if (!clock.expire()) return setSeconds(show(clock.left()));
    // On screen before anything else can happen: a click or a pause handled
    // in between would still see the round as open.
    flushSync(() => {
      setSeconds(0);
      onTimeout();
    });
  }, every);

  useEffect(() => {
    if (!running) return;
    clock.start();
    start();
    return () => {
      stop();
      clock.stop();
      // The screen may be some time behind if the page was busy.
      setSeconds(show(clock.left()));
    };
  }, [clock, running, show, start, stop]);

  return seconds;
}
