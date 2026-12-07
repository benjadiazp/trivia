"use client";

// Sound effects synthesized with the Web Audio API: no audio files to load.
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "sfx-enabled";

let ctx: AudioContext | null = null;
let enabled = true;
let loaded = false;
const listeners = new Set<() => void>();

const loadSetting = () => {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  enabled = localStorage.getItem(STORAGE_KEY) !== "false";
};

const audio = () => {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
};

// Browsers only allow audio after a user gesture: call this from a click.
export const unlockSfx = () => {
  const c = audio();
  if (c && c.state === "suspended") c.resume();
};

type ToneOptions = {
  type?: OscillatorType;
  volume?: number;
  slideTo?: number; // end frequency, for pitch slides
  vibrato?: number; // vibrato depth in Hz
};

const tone = (
  c: AudioContext,
  freq: number,
  start: number,
  duration: number,
  { type = "triangle", volume = 0.25, slideTo, vibrato }: ToneOptions = {}
) => {
  const t = c.currentTime + start;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
  if (vibrato) {
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    lfo.frequency.value = 6;
    lfoGain.gain.value = vibrato;
    lfo.connect(lfoGain).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + duration);
  }
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + duration + 0.05);
};

// Filtered noise sweep, like air moving.
const whoosh = (c: AudioContext, start = 0, duration = 0.35, volume = 0.18) => {
  const t = c.currentTime + start;
  const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * duration), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = c.createBufferSource();
  noise.buffer = buffer;
  const filter = c.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 1.5;
  filter.frequency.setValueAtTime(400, t);
  filter.frequency.exponentialRampToValueAtTime(3000, t + duration);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + duration * 0.4);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  noise.connect(filter).connect(gain).connect(c.destination);
  noise.start(t);
};

const sounds = {
  start: (c: AudioContext) =>
    [523, 659, 784, 1047].forEach((f, i) => tone(c, f, i * 0.08, 0.25)),
  correct: (c: AudioContext) => {
    tone(c, 880, 0, 0.18);
    tone(c, 1319, 0.1, 0.4);
  },
  wrong: (c: AudioContext) => {
    tone(c, 110, 0, 0.55, { type: "sawtooth", volume: 0.18 });
    tone(c, 116, 0, 0.55, { type: "sawtooth", volume: 0.18 });
  },
  pass: (c: AudioContext) => whoosh(c),
  next: (c: AudioContext) => whoosh(c, 0, 0.3, 0.12),
  powerUp: (c: AudioContext) =>
    [1047, 1319, 1568, 2093].forEach((f, i) =>
      tone(c, f, i * 0.05, 0.15, { type: "sine", volume: 0.15 })
    ),
  tick: (c: AudioContext) => tone(c, 1200, 0, 0.05, { type: "square", volume: 0.08 }),
  blip: (c: AudioContext) => tone(c, 1500, 0, 0.04, { type: "sine", volume: 0.08 }),
  timeUp: (c: AudioContext) =>
    tone(c, 600, 0, 0.7, { type: "square", volume: 0.12, slideTo: 150 }),
  // Descending "sad trombone".
  gameOver: (c: AudioContext) => {
    [392, 370, 349].forEach((f, i) =>
      tone(c, f, i * 0.35, 0.35, { type: "sawtooth", volume: 0.12 })
    );
    tone(c, 330, 1.05, 1.0, { type: "sawtooth", volume: 0.12, vibrato: 8 });
  },
  // Rising fanfare ending in a held chord.
  fanfare: (c: AudioContext) => {
    [523, 659, 784].forEach((f, i) => tone(c, f, i * 0.12, 0.2, { type: "square", volume: 0.1 }));
    [523, 659, 784, 1047].forEach((f) =>
      tone(c, f, 0.4, 1.2, { type: "square", volume: 0.07 })
    );
  },
};

export type SoundName = keyof typeof sounds;

export const playSfx = (name: SoundName) => {
  loadSetting();
  if (!enabled) return;
  const c = audio();
  if (!c) return;
  if (c.state === "suspended") c.resume();
  sounds[name](c);
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const getSnapshot = () => {
  loadSetting();
  return enabled;
};

export const setSfxEnabled = (value: boolean) => {
  enabled = value;
  localStorage.setItem(STORAGE_KEY, String(value));
  listeners.forEach((listener) => listener());
};

export const useSfxEnabled = () =>
  useSyncExternalStore(subscribe, getSnapshot, () => true);
