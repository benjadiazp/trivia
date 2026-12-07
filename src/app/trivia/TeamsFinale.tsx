"use client";

import { useEffect } from "react";
import { celebratePrize } from "../celebrate";
import { playSfx } from "../sfx";
import EndActions, { NewRecordBadge } from "./EndActions";

export type TeamResult = {
  name: string;
  score: number;
  correct: number;
  answered: number;
};

// End of a team game: scoreboard and the winner.
export default function TeamsFinale({
  teams,
  recordPosition,
  onPlayAgain,
  onChangeSetup,
}: {
  teams: TeamResult[];
  recordPosition: number;
  onPlayAgain: () => void;
  onChangeSetup: () => void;
}) {
  const sorted = [...teams].sort((a, b) => b.score - a.score);
  const tie = sorted.length > 1 && sorted[0].score === sorted[1].score;

  useEffect(() => {
    celebratePrize();
    playSfx("fanfare");
  }, []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-8 p-6 pt-20 text-center">
      <h1 className="text-6xl md:text-8xl font-black text-violet-900 animate-slam">
        {tie ? "¡Empate!" : `¡Gana ${sorted[0].name}!`}
      </h1>
      <div className="flex flex-wrap justify-center gap-6">
        {sorted.map((team, i) => (
          <div
            key={team.name}
            className={`w-72 p-6 rounded-3xl shadow-xl animate-pop ${
              i === 0 && !tie ? "bg-amber-300 text-amber-950 scale-105" : "bg-white text-violet-900"
            }`}
            style={{ animationDelay: `${300 + i * 200}ms` }}
          >
            <div className="text-5xl">{i === 0 && !tie ? "🏆" : "🎖️"}</div>
            <div className="text-3xl font-black truncate">{team.name}</div>
            <div className="text-6xl font-black tabular-nums my-2">{team.score}</div>
            <div className="text-xl">
              {team.correct} de {team.answered} correctas
            </div>
          </div>
        ))}
      </div>
      <NewRecordBadge position={recordPosition} />
      <EndActions onPlayAgain={onPlayAgain} onChangeSetup={onChangeSetup} />
    </div>
  );
}
