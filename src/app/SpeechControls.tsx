"use client";

import {
  ArrowPathIcon,
  MusicalNoteIcon,
  SpeakerWaveIcon,
  SpeakerXMarkIcon,
} from "@heroicons/react/24/solid";
import { playSfx, setSfxEnabled, useSfxEnabled } from "./sfx";

export default function SpeechControls({
  enabled,
  supported,
  onToggle,
  onRepeat,
}: {
  enabled: boolean;
  supported: boolean;
  onToggle: () => void;
  onRepeat?: () => void;
}) {
  const sfxEnabled = useSfxEnabled();
  return (
    <div className="fixed top-4 right-4 flex gap-2 z-50">
      <button
        className={`relative h-10 w-10 p-2 rounded-full bg-white/80 shadow hover:text-gray-900 ${
          sfxEnabled ? "text-gray-600" : "text-gray-400"
        }`}
        onClick={() => {
          setSfxEnabled(!sfxEnabled);
          if (!sfxEnabled) playSfx("blip");
        }}
        title={sfxEnabled ? "Desactivar efectos de sonido" : "Activar efectos de sonido"}
        aria-pressed={sfxEnabled}
      >
        <span className="sr-only">
          {sfxEnabled ? "Desactivar efectos de sonido" : "Activar efectos de sonido"}
        </span>
        <MusicalNoteIcon />
        {!sfxEnabled && (
          <span className="absolute left-1.5 right-1.5 top-1/2 h-0.5 -rotate-45 bg-gray-500" />
        )}
      </button>
      {supported && enabled && onRepeat && (
        <button
          className="h-10 w-10 p-2 rounded-full bg-white/80 shadow text-gray-600 hover:text-gray-900"
          onClick={onRepeat}
          title="Repetir lectura"
        >
          <span className="sr-only">Repetir lectura</span>
          <ArrowPathIcon />
        </button>
      )}
      {supported && (
      <button
        className="h-10 w-10 p-2 rounded-full bg-white/80 shadow text-gray-600 hover:text-gray-900"
        onClick={onToggle}
        title={enabled ? "Desactivar voz" : "Activar voz"}
        aria-pressed={enabled}
      >
        <span className="sr-only">
          {enabled ? "Desactivar voz" : "Activar voz"}
        </span>
        {enabled ? <SpeakerWaveIcon /> : <SpeakerXMarkIcon />}
      </button>
      )}
    </div>
  );
}
