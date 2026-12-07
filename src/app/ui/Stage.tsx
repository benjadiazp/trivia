// The backdrop behind every screen: warm paper with soft pastel blobs and a
// few small shapes bobbing gently. Pure CSS, so it costs nothing while the
// game runs.
const SHAPES = [
  { char: "✦", left: "6%", top: "14%", color: "text-amber-300", size: "text-4xl", delay: "0s" },
  { char: "●", left: "90%", top: "18%", color: "text-sky-300", size: "text-2xl", delay: "-2s" },
  { char: "♥", left: "8%", top: "78%", color: "text-rose-300", size: "text-3xl", delay: "-4s" },
  { char: "✦", left: "86%", top: "74%", color: "text-violet-300", size: "text-3xl", delay: "-1s" },
  { char: "●", left: "48%", top: "6%", color: "text-emerald-300", size: "text-xl", delay: "-3s" },
  { char: "✿", left: "94%", top: "48%", color: "text-pink-300", size: "text-3xl", delay: "-5s" },
  { char: "✿", left: "3%", top: "46%", color: "text-sky-300", size: "text-2xl", delay: "-2.5s" },
];

export default function Stage() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-cream">
      <div className="absolute -left-[10%] -top-[20%] h-[60vh] w-[50vw] rounded-full bg-violet-200/60 blur-3xl animate-drift" />
      <div className="absolute -right-[12%] top-[25%] h-[60vh] w-[45vw] rounded-full bg-pink-200/50 blur-3xl animate-drift-reverse" />
      <div className="absolute left-[20%] -bottom-[30%] h-[60vh] w-[50vw] rounded-full bg-sky-200/50 blur-3xl animate-drift [animation-delay:-9s]" />
      <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(#ddd6fe_1.5px,transparent_1.5px)] [background-size:34px_34px]" />
      {SHAPES.map((shape, i) => (
        <span
          key={i}
          className={`absolute animate-bob ${shape.color} ${shape.size}`}
          style={{ left: shape.left, top: shape.top, animationDelay: shape.delay }}
        >
          {shape.char}
        </span>
      ))}
    </div>
  );
}
