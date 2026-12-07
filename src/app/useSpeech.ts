"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "tts-enabled";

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

// Expand things a voice would otherwise read letter by letter or as a time.
const toSpokenText = (text: string) =>
  text
    .replace(/\ba\.\s?E\.\s?C\./g, "antes de la era común")
    .replace(/\bE\.\s?C\./g, "de la era común")
    .replace(/(\d+):(\d+)/g, "$1, versículo $2");

export default function useSpeech() {
  const [enabled, setEnabledState] = useState(true);
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    setSupported(isSupported());
    setEnabledState(localStorage.getItem(STORAGE_KEY) !== "false");
    // Some browsers load voices asynchronously; touching getVoices() starts it.
    if (isSupported()) speechSynthesis.getVoices();
  }, []);

  const cancel = useCallback(() => {
    if (isSupported()) speechSynthesis.cancel();
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!enabled || !isSupported()) return;
      speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(toSpokenText(text));
      const voice = pickSpanishVoice();
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang ?? "es-ES";
      speechSynthesis.speak(utterance);
    },
    [enabled]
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
    if (!value && isSupported()) speechSynthesis.cancel();
  }, []);

  // Stop talking when leaving the page.
  useEffect(() => cancel, [cancel]);

  return { enabled, setEnabled, supported, speak, cancel, unlock };
}
