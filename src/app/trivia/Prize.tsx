"use client";

import { useEffect, useState } from "react";
import { celebratePrize } from "../celebrate";
import Image from "next/image";
import { Prize as PrizeType } from "@/data/prizes";

export default function Prize({
  prize,
  onPlayAgain,
}: {
  prize: PrizeType;
  onPlayAgain: () => void;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => celebratePrize(), []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-6">
      <p className="text-5xl md:text-7xl font-black text-violet-900 animate-pop">
        ¡Ganaste {prize.name}!
      </p>
      {photoFailed ? (
        <div
          className="h-[55vmin] w-[55vmin] rounded-3xl shadow-2xl bg-white flex items-center justify-center text-[30vmin] animate-pop [animation-delay:150ms]"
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
          // browser preload the exact file during the last question.
          unoptimized
          priority
          className="rounded-3xl shadow-2xl h-[55vmin] w-[55vmin] object-cover ring-8 ring-white animate-pop [animation-delay:150ms]"
          onError={() => setPhotoFailed(true)}
        />
      )}
      <button
        className="px-10 py-5 text-2xl font-bold bg-green-500 text-white rounded-2xl shadow-lg hover:bg-green-600"
        onClick={onPlayAgain}
      >
        Volver a jugar
      </button>
    </div>
  );
}
