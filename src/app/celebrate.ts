import confetti from "canvas-confetti";

const common = { disableForReducedMotion: true, zIndex: 60 };

// Short burst from both bottom corners, for a correct answer.
export const celebrateCorrect = () => {
  confetti({ ...common, particleCount: 80, angle: 60, spread: 70, origin: { x: 0, y: 0.9 } });
  confetti({ ...common, particleCount: 80, angle: 120, spread: 70, origin: { x: 1, y: 0.9 } });
};

// Longer show for winning the prize: bursts from both sides for ~2.5 s.
export const celebratePrize = () => {
  const end = Date.now() + 2500;
  const frame = () => {
    confetti({ ...common, particleCount: 6, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } });
    confetti({ ...common, particleCount: 6, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } });
    if (Date.now() < end) requestAnimationFrame(frame);
  };
  frame();
  confetti({ ...common, particleCount: 150, spread: 100, startVelocity: 55, origin: { y: 0.6 } });
};
