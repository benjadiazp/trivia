import Link from "next/link";

const games = [
  {
    href: "/trivia",
    title: "Trivia",
    emoji: "❓",
    description: "15 preguntas bíblicas, cada vez más difíciles",
  },
  {
    href: "/rosco",
    title: "Rosco",
    emoji: "🔤",
    description: "Una palabra por cada letra, contra el reloj",
  },
];

export default function Landing() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-10 p-8 text-center">
      <h1 className="text-5xl md:text-7xl font-black text-violet-900">
        ¿A qué jugamos?
      </h1>
      <div className="flex flex-col md:flex-row gap-6">
        {games.map((game) => (
          <Link
            key={game.href}
            href={game.href}
            className="w-80 p-8 rounded-3xl bg-violet-600 text-white shadow-xl hover:bg-violet-700 hover:scale-105 transition-transform flex flex-col items-center gap-3"
          >
            <span className="text-7xl">{game.emoji}</span>
            <span className="text-4xl font-black">{game.title}</span>
            <span className="text-lg text-violet-100">{game.description}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
