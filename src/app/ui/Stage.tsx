// The game-show stage behind every screen: a midnight backdrop with slowly
// drifting spotlights and a few twinkling lights. Pure CSS, so it costs
// nothing while the game runs.
const LIGHTS = [
  { left: "8%", top: "18%", delay: "0s" },
  { left: "22%", top: "72%", delay: "1.2s" },
  { left: "48%", top: "10%", delay: "2.4s" },
  { left: "70%", top: "64%", delay: "0.6s" },
  { left: "88%", top: "22%", delay: "1.8s" },
  { left: "35%", top: "40%", delay: "3s" },
  { left: "80%", top: "86%", delay: "2.1s" },
  { left: "12%", top: "90%", delay: "0.9s" },
];

export default function Stage() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-stage-950">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,theme(colors.stage.700),theme(colors.stage.950)_65%)]" />
      <div className="absolute -left-[15%] -top-[25%] h-[75vh] w-[60vw] rounded-full bg-[radial-gradient(closest-side,rgba(99,77,255,0.45),transparent)] blur-3xl animate-drift" />
      <div className="absolute -right-[10%] top-[30%] h-[70vh] w-[55vw] rounded-full bg-[radial-gradient(closest-side,rgba(236,72,153,0.28),transparent)] blur-3xl animate-drift-reverse" />
      <div className="absolute left-[25%] -bottom-[35%] h-[70vh] w-[50vw] rounded-full bg-[radial-gradient(closest-side,rgba(255,194,26,0.18),transparent)] blur-3xl animate-drift [animation-delay:-9s]" />
      <div className="absolute inset-0 opacity-[0.07] [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:28px_28px]" />
      {LIGHTS.map((light, i) => (
        <span
          key={i}
          className="absolute h-1.5 w-1.5 rounded-full bg-white animate-twinkle"
          style={{ left: light.left, top: light.top, animationDelay: light.delay }}
        />
      ))}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.55))]" />
    </div>
  );
}
