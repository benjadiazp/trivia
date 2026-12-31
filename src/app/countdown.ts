// A countdown that keeps true time: it measures how long it has run instead
// of counting timer callbacks, which come late (or not at all) while the page
// is busy. No React and no timers here, so it can be tested on its own
// (scripts/test-games/countdown.test.mjs). useCountdown.ts puts it on screen.

export type Countdown = {
  // Both can be called again without effect: a second pause takes nothing.
  // A click that takes an answer to be judged later must stop it itself, not
  // leave it to the next render: stopped at 0, it could no longer be closed.
  start: () => void;
  stop: () => void;
  left: () => number; // seconds, never below 0
  // Out of time. An answer given now is late, even if the page was too busy
  // to show the 0: the time out is about to be announced.
  isUp: () => boolean;
  // The countdown ends once, in one of two ways, and only the first counts:
  // an answer closes it, or it expires. Each returns true if it was the one.
  close: () => boolean;
  expire: () => boolean;
};

export default function createCountdown(seconds: number, now = () => performance.now()): Countdown {
  let leftMs = seconds * 1000; // when it last stopped
  let startedAt: number | null = null; // null while stopped
  let ended = false;

  const msLeft = () => Math.max(0, startedAt === null ? leftMs : leftMs - (now() - startedAt));
  const stop = () => {
    leftMs = msLeft();
    startedAt = null;
  };
  // The time that decided is also the time that stays.
  const end = (ms: number) => {
    leftMs = ms;
    startedAt = null;
    return (ended = true);
  };

  return {
    start: () => {
      if (!ended && startedAt === null) startedAt = now();
    },
    stop,
    left: () => msLeft() / 1000,
    isUp: () => msLeft() === 0,
    close: () => {
      const ms = msLeft();
      return !ended && ms > 0 && end(ms);
    },
    // Never while stopped: if the time ran out just before a pause, the time
    // out waits for the host to resume.
    expire: () => !ended && startedAt !== null && msLeft() === 0 && end(0),
  };
}
