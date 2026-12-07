"use client";

import { useSyncExternalStore } from "react";
import {
  ArrowPathIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  BellAlertIcon,
  MusicalNoteIcon,
  SpeakerWaveIcon,
  SpeakerXMarkIcon,
} from "@heroicons/react/24/solid";
import { motion } from "motion/react";
import { springPop } from "./ui/motion";
import useKeyboard from "./useKeyboard";
import {
  playSfx,
  setMusicEnabled,
  setSfxEnabled,
  useMusicEnabled,
  useSfxEnabled,
} from "./sfx";

const buttonClasses = (on: boolean) =>
  `relative h-11 w-11 p-2.5 rounded-full bg-white border-2 border-violet-100 shadow-soft transition-colors hover:text-violet-700 ${
    on ? "text-violet-500" : "text-violet-200"
  }`;

// Diagonal line over an icon that is turned off.
const Strike = () => (
  <motion.span
    initial={{ scaleX: 0 }}
    animate={{ scaleX: 1 }}
    className="absolute left-2 right-2 top-1/2 h-0.5 -rotate-45 bg-violet-300"
  />
);

// Full screen hides the browser's bars on the TV. Some browsers (iPhone)
// don't allow it: then there is no button.
const onFullscreenChange = (listener: () => void) => {
  document.addEventListener("fullscreenchange", listener);
  return () => document.removeEventListener("fullscreenchange", listener);
};
const useFullscreen = () => {
  const available = useSyncExternalStore(
    () => () => {},
    () => document.fullscreenEnabled,
    () => false
  );
  const active = useSyncExternalStore(onFullscreenChange, () => !!document.fullscreenElement, () => false);
  const toggle = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  };
  return { available, active, toggle };
};

const tap = { whileHover: { scale: 1.1 }, whileTap: { scale: 0.85 }, transition: springPop };

// Top-right controls: music, sound effects, repeat reading, voice and full
// screen. Keys: R repeats the reading, F toggles full screen.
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
  const fullscreen = useFullscreen();
  const canRepeat = supported && enabled && !!onRepeat;
  useKeyboard((key) => {
    if (key === "r" && canRepeat) onRepeat!();
    else if (key === "f" && fullscreen.available) fullscreen.toggle();
    else return;
    return true;
  });
  return (
    <motion.div
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      className="fixed top-4 right-4 flex gap-2 z-50"
    >
      <motion.button
        {...tap}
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
      </motion.button>
      <motion.button
        {...tap}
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
      </motion.button>
      {canRepeat && (
        <motion.button
          {...tap}
          className={buttonClasses(true)}
          onClick={onRepeat}
          title="Repetir lectura (R)"
        >
          <span className="sr-only">Repetir lectura</span>
          <ArrowPathIcon />
        </motion.button>
      )}
      {supported && (
        <motion.button
          {...tap}
          className={buttonClasses(enabled)}
          onClick={onToggle}
          title={enabled ? "Desactivar voz" : "Activar voz"}
          aria-pressed={enabled}
        >
          <span className="sr-only">{enabled ? "Desactivar voz" : "Activar voz"}</span>
          {enabled ? <SpeakerWaveIcon /> : <SpeakerXMarkIcon />}
        </motion.button>
      )}
      {fullscreen.available && (
        <motion.button
          {...tap}
          className={buttonClasses(true)}
          onClick={fullscreen.toggle}
          title={fullscreen.active ? "Salir de pantalla completa (F)" : "Pantalla completa (F)"}
        >
          <span className="sr-only">
            {fullscreen.active ? "Salir de pantalla completa" : "Pantalla completa"}
          </span>
          {fullscreen.active ? <ArrowsPointingInIcon /> : <ArrowsPointingOutIcon />}
        </motion.button>
      )}
    </motion.div>
  );
}
