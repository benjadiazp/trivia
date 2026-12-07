// Shared motion presets, so every screen moves the same way.
import type { Transition, Variants } from "motion/react";

// Snappy spring for things that pop in or react to a tap.
export const springPop: Transition = { type: "spring", stiffness: 420, damping: 26 };
// Softer spring for larger pieces sliding into place.
export const springSoft: Transition = { type: "spring", stiffness: 220, damping: 26 };

// Children of a `stagger` parent enter one after another.
export const stagger = (gap = 0.06, delay = 0): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: gap, delayChildren: delay } },
});

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: springSoft },
};

export const popIn: Variants = {
  hidden: { opacity: 0, scale: 0.6 },
  show: { opacity: 1, scale: 1, transition: springPop },
};

// Big title that slams onto the screen.
export const slam: Variants = {
  hidden: { opacity: 0, scale: 2.4, rotate: -6 },
  show: { opacity: 1, scale: 1, rotate: 0, transition: { type: "spring", stiffness: 380, damping: 18 } },
};
