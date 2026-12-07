// Points for a correct trivia answer.

export const BASE_POINTS = 100;
const MAX_SPEED_BONUS = 100;
const STREAK_BONUS = 50; // per correct answer in a row, after the first
const MAX_STREAK_BONUS = 200;
// After the question has been read, the speed bonus shrinks to 0 over this many seconds.
const SPEED_WINDOW = 20;

export type Points = {
  base: number;
  speed: number;
  streak: number;
  total: number;
};

// Rough time the voice needs to read the question and its options. The
// player shouldn't lose speed bonus while it's still being read.
export const readingSeconds = (text: string, voiceOn: boolean) =>
  voiceOn ? Math.min(25, text.split(/\s+/).length / 2.5 + 1) : 0;

export const pointsFor = ({
  secondsUsed,
  readingAllowance,
  streak,
}: {
  secondsUsed: number; // question time spent before answering (pauses excluded)
  readingAllowance: number;
  streak: number; // correct answers in a row, including this one
}): Points => {
  const late = Math.max(0, secondsUsed - readingAllowance);
  const speed = Math.round(MAX_SPEED_BONUS * Math.max(0, 1 - late / SPEED_WINDOW));
  const streakBonus = Math.min(MAX_STREAK_BONUS, STREAK_BONUS * (streak - 1));
  return {
    base: BASE_POINTS,
    speed,
    streak: streakBonus,
    total: BASE_POINTS + speed + streakBonus,
  };
};
