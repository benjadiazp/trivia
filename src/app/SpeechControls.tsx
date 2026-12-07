"use client";

import {
  ArrowPathIcon,
  BellAlertIcon,
  MusicalNoteIcon,
  SpeakerWaveIcon,
  SpeakerXMarkIcon,
} from "@heroicons/react/24/solid";
import {
  playSfx,
  setMusicEnabled,
  setSfxEnabled,
  useMusicEnabled,
  useSfxEnabled,
} from "./sfx";

const buttonClasses = (on: boolean) =>
  `relative h-10 w-10 p-2 rounded-full bg-white/80 shadow hover:text-gray-900 ${
    on ? "text-gray-600" : "text-gray-400"
  }`;

// Diagonal line over an icon that is turned off.
const Strike = () => (
  <span className="absolute left-1.5 right-1.5 top-1/2 h-0.5 -rotate-45 bg-gray-500" />
);

// Top-right audio controls: music, sound effects, repeat reading and voice.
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
  const musicEnabled = useMusicEnabled();
  return (
    <div className="fixed top-4 right-4 flex gap-2 z-50">
      <button
        className={buttonClasses(musicEnabled)}
        onClick={() => setMusicEnabled(!musicEnabled)}
        title={musicEnabled ? "Desactivar música" : "Activar música"}
        aria-pressed={musicEnabled}
      >
        <span className="sr-only">
          {musicEnabled ? "Desactivar música" : "Activar música"}
        </span>
        <MusicalNoteIcon />
        {!musicEnabled && <Strike />}
      </button>
      <button
        className={buttonClasses(sfxEnabled)}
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
        <BellAlertIcon />
        {!sfxEnabled && <Strike />}
      </button>
      {supported && enabled && onRepeat && (
        <button
          className={buttonClasses(true)}
          onClick={onRepeat}
          title="Repetir lectura"
        >
          <span className="sr-only">Repetir lectura</span>
          <ArrowPathIcon />
        </button>
      )}
      {supported && (
        <button
          className={buttonClasses(enabled)}
          onClick={onToggle}
          title={enabled ? "Desactivar voz" : "Activar voz"}
          aria-pressed={enabled}
        >
          <span className="sr-only">{enabled ? "Desactivar voz" : "Activar voz"}</span>
          {enabled ? <SpeakerWaveIcon /> : <SpeakerXMarkIcon />}
        </button>
      )}
    </div>
  );
}
