// The sounds of the land: seamless recorded loops (public/sfx/mapa/, made by
// scripts/generate-sfx.mjs --set mapa) whose volumes follow what is around
// the camera: the sea and the surf on a coast, a lake's lapping, a river,
// birds over green land, wind over the desert, the murmur of a town, flocks,
// palms rustling. From high up only a faint wind is heard. The stories play
// their own sounds once (horns, walls falling, the sea opening).
//
// Follows the games' sound setting (sfx.ts) and starts only after the user
// has touched the page, as browsers require.
import { audioContext, sfxEnabled, subscribeSfx } from "../../sfx";

export const AMBIENCE = ["sea", "surf", "lake", "river", "wind", "desertWind", "birds", "gulls", "town", "flock", "palms", "crickets", "storm", "rain", "rainHeavy", "rainWater", "gale", "hailLoop"] as const;
export const STORY_SOUNDS = ["feast", "wading", "shipBreaks", "ramsHorn", "longBlast", "warCry", "wallsFall", "march", "rainWood", "downpour", "seaOpens", "seaCloses", "chariots", "crowd", "fire", "eruption", "dinoCalls", "battle", "hail", "thunderNear", "thunderFar"] as const;
export type Ambience = (typeof AMBIENCE)[number];
export type StorySound = (typeof STORY_SOUNDS)[number];
export type Levels = Partial<Record<Ambience, number>>;

// Loops that play a recording made for something else (the weather's heavy
// rain is the Flood's downpour, its hail Gabaón's).
const FILE: Partial<Record<string, string>> = { rainHeavy: "downpour", hailLoop: "hail" };
const fileOf = (name: string) => FILE[name] ?? name;

export const MAP_SOUND_FILES = [...new Set([...AMBIENCE, ...STORY_SOUNDS].map((name) => `/sfx/mapa/${fileOf(name)}.mp3`))];

// How loud each loop is at its fullest: the recordings differ, and none
// should cover the narration.
const MAX: Record<Ambience, number> = {
  sea: 0.35,
  surf: 0.45,
  lake: 0.35,
  river: 0.3,
  wind: 0.22,
  desertWind: 0.3,
  birds: 0.3,
  gulls: 0.22,
  town: 0.35,
  flock: 0.3,
  palms: 0.28,
  crickets: 0.3,
  // The storm over the deep of the creative days (creation.ts).
  storm: 0.35,
  // The weather (weather.ts): rain on the land, a downpour, rain on a lake
  // or the sea, a gale, a hailstorm.
  rain: 0.4,
  rainHeavy: 0.4,
  rainWater: 0.35,
  gale: 0.35,
  hailLoop: 0.3,
};

export function createAmbience() {
  const buffers = new Map<string, Promise<AudioBuffer | null>>();
  const loops = new Map<Ambience, { gain: GainNode; source: AudioBufferSourceNode }>();
  let master: GainNode | null = null;
  let levels: Levels = {};
  let ducked = false;
  // Lower under the story's music (score.ts).
  let under = 1;
  let disposed = false;

  const load = (name: string) => {
    let p = buffers.get(name);
    if (!p) {
      const c = audioContext();
      p = c
        ? fetch(`/sfx/mapa/${fileOf(name)}.mp3`)
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
            .then((b) => c.decodeAudioData(b))
            .catch(() => null)
        : Promise.resolve(null);
      buffers.set(name, p);
    }
    return p;
  };

  const out = () => {
    const c = audioContext();
    if (!c) return null;
    if (!master) {
      master = c.createGain();
      master.gain.value = sfxEnabled() ? 1 : 0;
      master.connect(c.destination);
    }
    return { c, master };
  };

  // Starts a loop the first time it is needed (silent until its level rises).
  const start = async (name: Ambience) => {
    if (loops.has(name)) return;
    const o = out();
    if (!o) return;
    const gain = o.c.createGain();
    gain.gain.value = 0;
    gain.connect(o.master);
    const source = o.c.createBufferSource();
    loops.set(name, { gain, source });
    const buffer = await load(name);
    if (!buffer || disposed) return;
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    // Each loop starts at a different point, so they don't line up.
    source.start(0, Math.random() * buffer.duration);
    apply();
  };

  const apply = () => {
    const c = audioContext();
    if (!c) return;
    for (const [name, loop] of loops) {
      const v = (levels[name] ?? 0) * MAX[name] * (ducked ? 0.45 : 1) * under;
      loop.gain.gain.setTargetAtTime(v, c.currentTime, 0.6);
    }
  };

  const unsubscribe = subscribeSfx(() => {
    const c = audioContext();
    if (master && c) master.gain.setTargetAtTime(sfxEnabled() ? 1 : 0, c.currentTime, 0.2);
  });

  return {
    /** How loud each sound should be now, 0 to 1. */
    set(next: Levels) {
      levels = next;
      const c = audioContext();
      if (!c || c.state !== "running" || !sfxEnabled()) return;
      for (const name of AMBIENCE) if ((next[name] ?? 0) > 0.01) start(name);
      apply();
    },
    /** Quieter while the narrator speaks. */
    duck(on: boolean) {
      if (ducked === on) return;
      ducked = on;
      apply();
    },
    /** Under the music: the loops' share while it plays (1 when it stops). */
    under(level: number) {
      if (under === level) return;
      under = level;
      apply();
    },
    /** A story's sound, once. */
    async play(name: StorySound, volume = 0.7) {
      const o = out();
      if (!o || !sfxEnabled()) return;
      const buffer = await load(name);
      if (!buffer || disposed) return;
      const gain = o.c.createGain();
      gain.gain.value = volume;
      gain.connect(o.master);
      const source = o.c.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      source.start();
      source.onended = () => gain.disconnect();
    },
    dispose() {
      disposed = true;
      unsubscribe();
      for (const { source, gain } of loops.values()) {
        try {
          source.stop();
        } catch {
          // never started
        }
        gain.disconnect();
      }
      loops.clear();
      master?.disconnect();
      master = null;
    },
  };
}

/** What the camera hears, from what lies around the point it looks at. */
export type Surroundings = {
  /** Camera distance to its target (world units; 1 = 10 km). */
  distance: number;
  /** Share of the area around the target that is sea, lake, river, green, sand. */
  sea: number;
  lake: number;
  river: number;
  green: number;
  sand: number;
  /** 0-1: how close a town is. */
  town: number;
  /** 0-1: palms near. */
  palms: number;
  /** A story's night. */
  night: boolean;
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function levelsFor(s: Surroundings): Levels {
  // Heard only fairly close to the ground; from high up, just the wind.
  const near = 1 - smooth(0.08, 1.2, s.distance);
  const veryNear = 1 - smooth(0.01, 0.25, s.distance);
  const coast = Math.min(s.sea, 1 - s.sea) * 2;
  const day = s.night ? 0 : 1;
  return {
    sea: s.sea * near,
    surf: coast * veryNear,
    gulls: coast * near * day * 0.8,
    lake: s.lake * near,
    river: s.river * veryNear,
    wind: 0.35 + 0.65 * (1 - near),
    // Sand, or bare rock: dry land with nothing green.
    desertWind: Math.max(s.sand, (1 - s.sea - s.lake - s.green * 1.5) * 0.7) * near,
    birds: s.green * near * day * (1 - s.town * 0.5),
    town: s.town * veryNear,
    flock: s.green * (1 - s.town) * veryNear * day * 0.6,
    palms: s.palms * veryNear,
    crickets: s.night ? Math.max(s.green, 0.4) * near : 0,
  };
}
