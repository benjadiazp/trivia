"use client";

import { useEffect, useState } from "react";
import { celebratePrize } from "../celebrate";
import Image from "next/image";
import { Prize as PrizeType } from "@/data/prizes";
import EndActions, { NewRecordBadge } from "./EndActions";

// End of an individual game with a prize: either the player answered every
// question, or they lost after securing a safe level.
export default function Prize({
  prize,
  title,
  summary,
  recordPosition,
  onPlayAgain,
  onChangeSetup,
}: {
  prize: PrizeType;
  title: string; // "¡Ganaste un oso!" or "¡Te llevas una paloma!"
  summary: string; // e.g. "12 de 15 · 1.540 puntos"
  recordPosition: number; // -1 if not a record
  onPlayAgain: () => void;
  onChangeSetup: () => void;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => celebratePrize(), []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-5 p-6 pt-20">
      <p className="text-5xl md:text-7xl font-black text-violet-900 animate-pop text-center">
        {title}
      </p>
      {photoFailed ? (
        <div
          className="h-[45vmin] w-[45vmin] rounded-3xl shadow-2xl bg-white flex items-center justify-center text-[25vmin] animate-pop [animation-delay:150ms]"
          role="img"
          aria-label={prize.name}
        >
          {prize.emoji}
        </div>
      ) : (
        <Image
          src={prize.src}
          alt={`Foto de ${prize.name}`}
          width={800}
          height={800}
          // Photos are already 800×800 WebP; serving them as-is lets the
          // browser preload the exact file ahead of time.
          unoptimized
          priority
          className="rounded-3xl shadow-2xl h-[45vmin] w-[45vmin] object-cover ring-8 ring-white animate-pop [animation-delay:150ms]"
          onError={() => setPhotoFailed(true)}
        />
      )}
      <p className="text-2xl md:text-3xl font-bold text-violet-700">{summary}</p>
      <NewRecordBadge position={recordPosition} />
      <EndActions onPlayAgain={onPlayAgain} onChangeSetup={onChangeSetup} />
    </div>
  );
}
