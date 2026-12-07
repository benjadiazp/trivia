// One color per answer option, like a classic quiz: coral, sky, sunny and
// mint, each with a darker edge underneath so the cards look pressable.
// Questions with more than four options start over (E is coral like A). The
// answer cards and the audience panel both use this, so a letter always has
// the same color.
const OPTION_COLORS = [
  { fill: "#ff6b81", edge: "#e0435d", text: "text-white" },
  { fill: "#4dabf7", edge: "#1c7ed6", text: "text-white" },
  { fill: "#fcc419", edge: "#e8a200", text: "text-amber-950" },
  { fill: "#38d9a9", edge: "#0ca678", text: "text-white" },
];

export const optionColor = (index: number) => OPTION_COLORS[index % OPTION_COLORS.length];
