"use client";

// Sound effects synthesized with the Web Audio API: no audio files to load.
import { useEffect, useSyncExternalStore } from "react";

let ctx: AudioContext | null = null;

// An on/off setting saved in localStorage that components can subscribe to.
const createSetting = (storageKey: string) => {
  let value = true;
  let loaded = false;
  const listeners = new Set<() => void>();
  const get = () => {
    if (!loaded && typeof window !== "undefined") {
      loaded = true;
      value = localStorage.getItem(storageKey) !== "false";
    }
    return value;
  };
  const set = (next: boolean) => {
    value = next;
    loaded = true;
    localStorage.setItem(storageKey, String(next));
    listeners.forEach((listener) => listener());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const useValue = () => useSyncExternalStore(subscribe, get, () => true);
  return { get, set, subscribe, useValue };
};

const sfxSetting = createSetting("sfx-enabled");
const musicSetting = createSetting("music-enabled");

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

// Recorded versions (ElevenLabs, scripts/generate-sfx.mjs) in public/sfx/.
// Each plays at its own volume: effects near the voice's level, the music
// loops about 12 dB under it. The synthesized sounds above are the fallback
// while a recording loads or if it is missing.
const RECORDED_VOLUME: Record<SoundName | MusicLoop, number> = {
  start: 0.8,
  correct: 0.9,
  wrong: 0.6,
  pass: 0.8,
  next: 0.6,
  powerUp: 0.9,
  tick: 1,
  blip: 0.6,
  timeUp: 0.9,
  gameOver: 0.6,
  fanfare: 0.6,
  tension: 0.3,
  urgent: 0.16,
};
type MusicLoop = "tension" | "urgent";

// Every recorded file, for saving the games to play without internet.
export const SFX_FILES = Object.keys(RECORDED_VOLUME).map((name) => `/sfx/${name}.mp3`);

const recorded = new Map<string, AudioBuffer>();
let loading: Promise<void> | null = null;

// Download and decode every recording once. Decoding uses an offline context,
// so it can start before the first click without a browser warning.
export const preloadSfx = () => {
  if (loading || typeof window === "undefined" || !("OfflineAudioContext" in window)) return;
  const decoder = new OfflineAudioContext(2, 1, 44100);
  loading = Promise.all(
    Object.keys(RECORDED_VOLUME).map(async (name) => {
      try {
        const response = await fetch(`/sfx/${name}.mp3`);
        if (!response.ok) return;
        recorded.set(name, await decoder.decodeAudioData(await response.arrayBuffer()));
      } catch {
        // Keep the synthesized sound.
      }
    })
  ).then(() => undefined);
};

const playRecorded = (c: AudioContext, name: SoundName) => {
  const buffer = recorded.get(name);
  if (!buffer) return false;
  const source = c.createBufferSource();
  const gain = c.createGain();
  source.buffer = buffer;
  gain.gain.value = RECORDED_VOLUME[name];
  source.connect(gain).connect(c.destination);
  source.start();
  return true;
};

export const playSfx = (name: SoundName) => {
  if (!sfxSetting.get()) return;
  const c = audio();
  if (!c) return;
  if (c.state === "suspended") c.resume();
  preloadSfx();
  if (!playRecorded(c, name)) sounds[name](c);
};

export const setSfxEnabled = sfxSetting.set;
// For other sound players (the map's ambience): the same audio context and setting.
export const audioContext = audio;
export const sfxEnabled = sfxSetting.get;
export const subscribeSfx = sfxSetting.subscribe;
export const useSfxEnabled = sfxSetting.useValue;

// ---------------------------------------------------------------------------
// Tension music: a quiet bass-and-drums loop that speeds up near the end.
// ---------------------------------------------------------------------------

const BASS_PATTERN = [110, 0, 110, 131, 110, 0, 98, 104]; // A2 · A2 C3 A2 · G2 G#2
const NORMAL_BPM = 104;
const URGENT_BPM = 150;

let musicTimer: ReturnType<typeof setInterval> | null = null;
let musicGain: GainNode | null = null;
let nextNoteTime = 0;
let step = 0;
let bpm = NORMAL_BPM;

const kick = (c: AudioContext, out: AudioNode, t: number) => {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.frequency.setValueAtTime(120, t);
  osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  gain.gain.setValueAtTime(0.9, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
  osc.connect(gain).connect(out);
  osc.start(t);
  osc.stop(t + 0.2);
};

const hat = (c: AudioContext, out: AudioNode, t: number) => {
  const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * 0.04), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = c.createBufferSource();
  noise.buffer = buffer;
  const filter = c.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 7000;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.25, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
  noise.connect(filter).connect(gain).connect(out);
  noise.start(t);
};

const bass = (c: AudioContext, out: AudioNode, freq: number, t: number, length: number) => {
  const osc = c.createOscillator();
  const filter = c.createBiquadFilter();
  const gain = c.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(freq, t);
  filter.type = "lowpass";
  filter.frequency.value = 500;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length * 0.9);
  osc.connect(filter).connect(gain).connect(out);
  osc.start(t);
  osc.stop(t + length);
};

// Schedules notes slightly ahead of time so timers jitter doesn't matter.
const scheduleMusic = () => {
  const c = audio();
  if (!c || !musicGain) return;
  const eighth = 60 / bpm / 2;
  while (nextNoteTime < c.currentTime + 0.15) {
    const t = nextNoteTime;
    if (step % 4 === 0) kick(c, musicGain, t);
    if (step % 2 === 1) hat(c, musicGain, t);
    const note = BASS_PATTERN[step % BASS_PATTERN.length];
    if (note) bass(c, musicGain, note, t, eighth);
    nextNoteTime += eighth;
    step++;
  }
};

// Recorded music: a seamless loop, swapped for the faster one when time is
// running out, with a short crossfade.
let loop: { name: MusicLoop; source: AudioBufferSourceNode; gain: GainNode } | null = null;

const playLoop = (name: MusicLoop) => {
  const c = audio();
  const buffer = recorded.get(name);
  if (!c || !musicGain || !buffer || loop?.name === name) return Boolean(loop);
  const source = c.createBufferSource();
  const gain = c.createGain();
  source.buffer = buffer;
  source.loop = true;
  gain.gain.setValueAtTime(0.0001, c.currentTime);
  gain.gain.exponentialRampToValueAtTime(RECORDED_VOLUME[name], c.currentTime + 0.4);
  source.connect(gain).connect(musicGain);
  source.start();
  fadeOutLoop();
  loop = { name, source, gain };
  return true;
};

const fadeOutLoop = () => {
  const c = ctx;
  if (!loop || !c) return;
  const { source, gain } = loop;
  gain.gain.setTargetAtTime(0.0001, c.currentTime, 0.1);
  source.stop(c.currentTime + 0.6);
  loop = null;
};

const startMusic = () => {
  const c = audio();
  if (!c || musicTimer || musicGain) return;
  if (c.state === "suspended") c.resume();
  musicGain = c.createGain();
  musicGain.connect(c.destination);
  if (playLoop(bpm === URGENT_BPM ? "urgent" : "tension")) return;
  // No recording yet: the synthesized loop, well below the voice, until the
  // recordings finish loading.
  musicGain.gain.value = 0.07;
  nextNoteTime = c.currentTime + 0.05;
  step = 0;
  musicTimer = setInterval(scheduleMusic, 25);
  preloadSfx();
  loading?.then(switchToRecordedMusic);
};

// Replace the synthesized loop with the recording if it is still playing.
const switchToRecordedMusic = () => {
  if (!musicTimer || !musicGain || !recorded.has("tension")) return;
  clearInterval(musicTimer);
  musicTimer = null;
  musicGain.gain.value = 1;
  playLoop(bpm === URGENT_BPM ? "urgent" : "tension");
};

const stopMusic = () => {
  fadeOutLoop();
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
  if (musicGain && ctx) {
    const gain = musicGain;
    gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
    setTimeout(() => gain.disconnect(), 300);
  }
  musicGain = null;
};

export const setMusicEnabled = musicSetting.set;
export const useMusicEnabled = musicSetting.useValue;
// For the map's score (estudio/mapa/score.ts): the same setting, read and followed live.
export const musicEnabled = musicSetting.get;
export const subscribeMusic = musicSetting.subscribe;

// Plays the loop while `active` is true (and music is on), faster when
// `urgent`. Stops when the component unmounts, e.g. when leaving the page.
export const useTensionMusic = (active: boolean, urgent: boolean) => {
  const enabled = musicSetting.useValue();
  useEffect(() => {
    if (!active || !enabled) return;
    startMusic();
    return stopMusic;
  }, [active, enabled]);
  useEffect(() => {
    bpm = urgent ? URGENT_BPM : NORMAL_BPM;
    if (loop) playLoop(urgent ? "urgent" : "tension");
  }, [urgent]);
  // Start downloading the recordings as soon as a game screen is open.
  useEffect(preloadSfx, []);
};
