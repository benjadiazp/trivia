"use client";

import { useCallback, useEffect, useState } from "react";
import { toSpokenText } from "./spokenText.mjs";

// Lines recorded with ElevenLabs (scripts/generate-voice.mjs), by game and
// by the exact text spoken. Anything else is read by the browser voice.
export type SpeechGame = "trivia" | "rosco" | "quien" | "mapa";
type Clips = Record<string, Record<string, string>>;
// The list (~165 kB) is loaded apart from the page: the games ask for it as
// they mount, the map with its first line. A line spoken before it arrives
// waits for it, so it still plays from its recording.
let CLIPS: Clips | null = null;
let clipsLoading: Promise<Clips> | null = null;
const loadClips = () =>
  (clipsLoading ??= import("@/data/voice-clips.json").then(
    (m) => (CLIPS = m.default as Clips),
    // No list (offline and never saved): the browser voice reads.
    () => (CLIPS = {})
  ));

const STORAGE_KEY = "tts-enabled";

// The rosco is a race against the clock: its recordings play a little faster
// (the pitch stays the same).
const PLAYBACK_RATE: Record<SpeechGame, number> = { trivia: 1, rosco: 1.12, quien: 1, mapa: 1 };

const isSupported = () =>
  typeof window !== "undefined" && "speechSynthesis" in window;

// macOS "Eloquence" and novelty voices sound robotic; use them only as a
// last resort.
const LOW_QUALITY_VOICES =
  /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Bad News|Bells|Boing|Bubbles|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox)\b/i;

// Prefer a natural-sounding Spanish voice, then one matching the browser's
// locale (e.g. es-CL), then Latin American Spanish, then any Spanish voice.
const pickSpanishVoice = () => {
  const voices = speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith("es"));
  const preferred = [navigator.language, "es-419", "es-MX", "es-US", "es-ES"]
    .map((lang) => lang.toLowerCase());
  const localeRank = (v: SpeechSynthesisVoice) => {
    const index = preferred.indexOf(v.lang.toLowerCase());
    return index === -1 ? preferred.length : index;
  };
  const qualityRank = (v: SpeechSynthesisVoice) =>
    LOW_QUALITY_VOICES.test(v.name) ? 1 : 0;
  return [...voices].sort(
    (a, b) => qualityRank(a) - qualityRank(b) || localeRank(a) - localeRank(b)
  )[0];
};

const clipFor = (game: SpeechGame | undefined, text: string) =>
  game ? CLIPS?.[game]?.[text] : undefined;

// Recordings downloaded ahead of time, so a line starts without waiting for
// the network (venue Wi-Fi can be slow). Kept small: the oldest are dropped.
const preloaded = new Map<string, HTMLAudioElement>();
const MAX_PRELOADED = 64; // a whole rosco: 25 letters, 25 definitions and more

const preloadLines = (game: SpeechGame, lines: string[]) => {
  if (!CLIPS) {
    void loadClips().then(() => preloadLines(game, lines));
    return;
  }
  for (const text of lines) {
    const file = clipFor(game, text);
    if (!file || preloaded.has(file)) continue;
    const audio = new Audio();
    audio.preload = "auto";
    audio.src = file;
    preloaded.set(file, audio);
    if (preloaded.size > MAX_PRELOADED) preloaded.delete(preloaded.keys().next().value!);
  }
};

// One voice at a time across the whole page: a new line interrupts the last.
let playback = 0;
let playingClip: HTMLAudioElement | null = null;

// Safari plays an audio element from code only if that same element was
// started by a tap or a key. Lines often start later (the map narrates each
// story step when the step begins), so a new element per line was refused
// and the browser voice read it instead. One element is unlocked at the
// first touch and plays every clip; the preloaded ones only warm the cache.
const SILENCE = "/audio/silence.mp3";
let player: HTMLAudioElement | null = null;
const sharedPlayer = () => (player ??= new Audio());
const unlock = () => {
  const clip = sharedPlayer();
  if (playingClip === clip) return;
  // The last line's handlers must not fire for the silence.
  clip.onended = clip.onerror = null;
  clip.src = SILENCE;
  clip.play().then(() => {
    if (playingClip !== clip) clip.pause();
  }, () => {});
};
if (typeof window !== "undefined") {
  for (const type of ["pointerdown", "keydown", "touchend"]) window.addEventListener(type, unlock, { capture: true, passive: true });
}

const stopAll = () => {
  playback++;
  if (playingClip) {
    playingClip.onended = playingClip.onerror = null;
    playingClip.pause();
  }
  playingClip = null;
  if (isSupported()) speechSynthesis.cancel();
};

const sayWithBrowser = (text: string, done: () => void) => {
  if (!isSupported()) return done();
  const utterance = new SpeechSynthesisUtterance(toSpokenText(text));
  const voice = pickSpanishVoice();
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? "es-ES";
  utterance.onend = done;
  utterance.onerror = done;
  speechSynthesis.speak(utterance);
};

// Speak the lines in order, each from its recording when there is one.
// `onDone` runs once the last line ends (not if something interrupts it).
const speakLines = (lines: string[], game: SpeechGame | undefined, onDone?: () => void) => {
  stopAll();
  const id = playback;
  if (game && !CLIPS) {
    // The list is still on its way: speak once it is here (unless something
    // else was said or stopped meanwhile).
    void loadClips().then(() => id === playback && speakLines(lines, game, onDone));
    return;
  }
  const next = (i: number) => {
    if (id !== playback) return;
    if (i >= lines.length) return onDone?.();
    const text = lines[i];
    const file = clipFor(game, text);
    const done = () => next(i + 1);
    if (!file) {
      // Says why the browser voice reads instead of a recording.
      if (game) console.warn(`[voz] sin grabación (${game}):`, text.slice(0, 80));
      return sayWithBrowser(text, done);
    }
    const clip = sharedPlayer();
    if (!clip.src.endsWith(file)) clip.src = file;
    clip.currentTime = 0;
    clip.defaultPlaybackRate = clip.playbackRate = game ? PLAYBACK_RATE[game] : 1;
    playingClip = clip;
    // If the recording can't play, fall back to the browser voice.
    const fallback = (why?: unknown) => {
      if (id !== playback) return;
      console.warn(`[voz] la grabación no se pudo reproducir (${file}):`, why ?? clip.error);
      sayWithBrowser(text, done);
    };
    clip.onended = done;
    clip.onerror = () => fallback();
    clip.play().catch(fallback);
  };
  next(0);
};

export default function useSpeech(game?: SpeechGame) {
  const [enabled, setEnabledState] = useState(true);
  const [supported, setSupported] = useState(false);

  // Read after mount (browser APIs and localStorage), so the server render
  // matches the first client render.
  useEffect(() => {
    let gone = false;
    const hasClips = () => Object.keys(CLIPS?.[game ?? ""] ?? {}).length > 0;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(isSupported() || hasClips());
    setEnabledState(localStorage.getItem(STORAGE_KEY) !== "false");
    // Some browsers load voices asynchronously; touching getVoices() starts it.
    if (isSupported()) speechSynthesis.getVoices();
    // The games speak soon after they mount: their list comes now. The map
    // asks for it with its first line, unless it is the only voice there is.
    if (game && !CLIPS && (game !== "mapa" || !isSupported())) {
      void loadClips().then(() => {
        if (!gone) setSupported(isSupported() || hasClips());
      });
    }
    return () => {
      gone = true;
    };
  }, [game]);

  const cancel = useCallback(() => stopAll(), []);

  // One line, or several read one after another (e.g. whose turn it is, then
  // the question), so each can come from its own recording. `onDone` runs
  // when the reading ends, right away when the voice is off.
  const speak = useCallback(
    (text: string | string[], onDone?: () => void) => {
      if (!enabled) return onDone?.();
      speakLines(typeof text === "string" ? [text] : text, game, onDone);
    },
    [enabled, game]
  );

  // Download recordings that will be needed soon (nothing when the voice is off).
  const preload = useCallback(
    (lines: string[]) => {
      if (enabled && game) preloadLines(game, lines);
    },
    [enabled, game]
  );

  // Mobile browsers (especially iOS) only allow speech that starts from a
  // user tap. Call this from a click handler (e.g. "Comenzar") so later
  // automatic speech is allowed.
  const unlock = useCallback(() => {
    if (!isSupported()) return;
    speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  }, []);

  const setEnabled = useCallback((value: boolean) => {
    setEnabledState(value);
    localStorage.setItem(STORAGE_KEY, String(value));
    if (!value) stopAll();
  }, []);

  // Stop talking when leaving the page.
  useEffect(() => cancel, [cancel]);

  return { enabled, setEnabled, supported, speak, cancel, unlock, preload };
}
