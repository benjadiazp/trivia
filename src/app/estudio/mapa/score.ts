// The map's music: a director that plays recorded cues (scripts/
// generate-music.mjs, listed in src/data/music.json) in time with the story
// on screen.
//
// - Beds loop under a step (travel, suspense, sacred, lament...). The loop is
//   made here, crossfading the end of the take into its start, because an
//   AI-made take doesn't loop by itself and mp3 padding would click.
// - Hits play once, placed so their peak lands on a moment of the scene (the
//   walls of Jericó falling, the sea standing open).
// - A step's cues come from `scene.music` in journeys.json, or from the
//   journey's `music`, or from defaults by effect (the sea, the walls).
//   Stories in code add their own with `cue(name, { at, fade })`.
// - The clock is the story's: a step's second t is mapped to the audio
//   clock once at play (getOutputTimestamp: what is heard, not what is
//   queued), so hits are scheduled sample-exact.
// - A bed that goes on into the next step keeps playing; a new one crossfades.
// - Follows the music setting (sfx.ts) live, steps back under the narrator,
//   and the land's ambience steps back under it.
import music from "@/data/music.json";
import { audioContext, musicEnabled, subscribeMusic } from "../../sfx";
import type { StoryStep } from "./story";
import { JERICHO } from "./storyTimes";

type Recorded = { file: string; kind: "bed" | "hit"; duration: number; hitAt?: number };
const RECORDED = music as Record<string, Recorded>;


/** One entry of a step's music: a cue at a second of the step (for a hit, when its peak lands). */
export type MusicCue = { cue: string; at?: number; fade?: number };
/** `scene.music` in journeys.json: one cue for the whole step, or a list in time. */
export type MusicPlan = string | MusicCue[];

// How loud each cue plays (they are all evened out to the same loudness):
// beds well under the narrator, hits above them, the exploring bed barely there.
const VOLUME: Record<string, number> = {
  journey: 0.3,
  pastoral: 0.3,
  sacred: 0.34,
  creation: 0.32,
  lament: 0.32,
  pursuit: 0.34,
  battle: 0.34,
  storm: 0.34,
  explore: 0.12,
  miracle: 0.55,
  triumph: 0.6,
  stillness: 0.45,
};
// Under the narrator, the music drops to this share.
const UNDER_VOICE = 0.55;
// How much of a bed's end is crossfaded into its start when it loops.
const LOOP_OVERLAP = 2.5;
// A bed fades away this long after its step's scene ended, if nothing follows.
const LINGER = 30;
// The gentle bed while exploring: kept off for now (the owner decides).
const EXPLORE_BED = false;

// The Red Sea (story.ts, crossing): to the shore 0-3 s, the sea opens 3-5 s,
// across 5-11 s, it closes 12.5-14.5 s.
const SEA = { open: 3, opened: 4.6, follow: 7, closes: 12.5, closed: 13.2 };

/** A step's music in time, from its data or from what happens in it. */
export function planFor(step: StoryStep & { music?: MusicPlan }): MusicCue[] {
  const has = (type: string) => step.effects.some((e) => e.type === type);
  const given = step.music;
  // The data may name just the bed; the great moments keep their defaults.
  const bed = typeof given === "string" ? given : undefined;
  if (Array.isArray(given)) return given;
  if (has("wallsFall"))
    // The march to drums, then the music holds its breath for the long
    // blast and the shout (recorded horns), and lands with the walls.
    return [
      { cue: "battle", at: 0, fade: 2 },
      { cue: "silence", at: JERICHO.blast - 0.4, fade: 0.6 },
      { cue: "triumph", at: JERICHO.fall },
    ];
  if (has("partSea"))
    // The chariots closing in at night, awe as the sea stands open, the
    // army following them in, and victory as it closes.
    return [
      { cue: "pursuit", at: 0, fade: 1.5 },
      { cue: "silence", at: SEA.open, fade: 1.2 },
      { cue: "miracle", at: SEA.opened },
      { cue: "pursuit", at: SEA.follow, fade: 3 },
      { cue: "silence", at: SEA.closes - 0.3, fade: 0.6 },
      { cue: "triumph", at: SEA.closed },
    ];
  if (has("pursuit")) return [{ cue: bed ?? "pursuit", at: 0, fade: 1.5 }];
  const plan: MusicCue[] = [{ cue: bed ?? "journey", at: 0, fade: 2.5 }];
  if (has("pillar")) plan.push({ cue: "miracle", at: 2 });
  return plan;
}

/**
 * The bed heard at second t of a step's cues, and the second it began: the
 * same bed asked for again goes on, a silence ends it. Hits play once and pass.
 */
export function bedAt(cues: MusicCue[], t: number): { cue: string; from: number } | null {
  let bed = null as { cue: string; from: number } | null;
  for (const p of [...cues].sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
    const at = p.at ?? 0;
    if (at > t) break;
    if (p.cue === "silence") bed = null;
    else if (RECORDED[p.cue]?.kind === "bed" && bed?.cue !== p.cue) bed = { cue: p.cue, from: at };
  }
  return bed;
}

type Bed = {
  name: string;
  gain: GainNode;
  /** The audio time at which the take's second 0 plays in the current pass. */
  passStart: number;
  /** The next pass's start, already scheduled up to here. */
  next: number;
  sources: AudioBufferSourceNode[];
  buffer: AudioBuffer;
  ending: boolean;
};
type Hit = { name: string; gain: GainNode; source: AudioBufferSourceNode };
/** What was played and when, for checking sync (`?depurar`: scene.debug().score). */
// `at`: the second asked for; `storyAt`: when it is heard, on the step's clock;
// `audioAt`: the same on the audio clock; `perfStart`: the step's second 0 (performance.now()).
export type CueLog = { cue: string; at: number; audioAt: number; storyAt: number; perfStart: number };

export function createScore(ambienceUnder: (level: number) => void) {
  let master: GainNode | null = null;
  let beds: Bed[] = [];
  let hits: Hit[] = [];
  // The step on the clock: its second 0 on the audio clock, and its cues to come.
  let anchor = 0;
  let perfStart = 0;
  let pending: (MusicCue & { key: string })[] = [];
  let fired = new Set<string>();
  let live = false;
  // The cues the story's code asked for while a step is shown still (null: not seeking).
  let told: MusicCue[] | null = null;
  // Bumped by every new step, seek or stop: a cue still loading from before is dropped.
  let gen = 0;
  let lingerTimer: ReturnType<typeof setTimeout> | null = null;
  let voice = false;
  const log: CueLog[] = [];
  const buffers = new Map<string, Promise<AudioBuffer | null>>();
  const decoded: string[] = [];

  const ctx = () => {
    const c = audioContext();
    return c && c.state === "running" ? c : null;
  };
  const out = (c: AudioContext) => {
    if (!master) {
      master = c.createGain();
      master.gain.value = voice ? UNDER_VOICE : 1;
      master.connect(c.destination);
    }
    return master;
  };

  // Loaded when first needed; only the last few kept (a bed decoded is ~15 MB).
  const load = (name: string) => {
    const rec = RECORDED[name];
    const c = audioContext();
    if (!rec || !c) return Promise.resolve(null);
    let p = buffers.get(name);
    if (!p) {
      p = fetch(rec.file)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((b) => c.decodeAudioData(b))
        .catch(() => null);
      buffers.set(name, p);
    }
    const i = decoded.indexOf(name);
    if (i >= 0) decoded.splice(i, 1);
    decoded.push(name);
    while (decoded.length > 6) {
      const old = decoded.shift()!;
      if (!beds.some((b) => b.name === old) && !hits.some((h) => h.name === old)) buffers.delete(old);
    }
    return p;
  };

  /** Story second t on the audio clock. */
  const audioTime = (t: number) => anchor + t;
  const anchorTo = (c: AudioContext, start: number) => {
    perfStart = start;
    // What is heard now (output latency included), mapped to the page's clock.
    const ts = c.getOutputTimestamp?.();
    anchor = ts?.contextTime && ts.performanceTime ? ts.contextTime + (start - ts.performanceTime) / 1000 : c.currentTime - (performance.now() - start) / 1000;
  };

  const underAmbience = () => ambienceUnder(beds.some((b) => !b.ending) || hits.length ? 0.6 : 1);

  // --- Beds -------------------------------------------------------------------

  // One pass of a bed's take from `from` seconds into it, at audio time `when`.
  const pass = (c: AudioContext, bed: Bed, when: number, from: number, first = false) => {
    const D = bed.buffer.duration;
    const X = Math.min(LOOP_OVERLAP, D / 4);
    const source = c.createBufferSource();
    source.buffer = bed.buffer;
    const env = c.createGain();
    // Equal power: in over the first X seconds (unless starting past them, or
    // the bed's first pass, which has its own fade in), out over the last X.
    const start = when - from;
    const fadeIn = !first && from < X;
    env.gain.value = fadeIn ? 0 : 1;
    if (fadeIn) env.gain.setValueCurveAtTime(curve(true), when, X - from);
    env.gain.setValueCurveAtTime(curve(false), start + D - X, X);
    source.connect(env).connect(bed.gain);
    source.start(Math.max(when, c.currentTime), from);
    source.onended = () => {
      env.disconnect();
      bed.sources = bed.sources.filter((s) => s !== source);
    };
    bed.sources.push(source);
    bed.passStart = start;
    bed.next = start + D - X;
  };

  const startBed = async (name: string, when: number, fade: number, from = 0) => {
    const g = gen;
    const buffer = await load(name);
    const c = ctx();
    // Another step (or a stop) came while it loaded: it is no longer wanted.
    if (!buffer || !c || !musicEnabled() || g !== gen) return;
    // Late (still loading): join it where it would be by now.
    const late = Math.max(0, c.currentTime + 0.05 - when);
    when += late;
    from = (from + late) % (buffer.duration - Math.min(LOOP_OVERLAP, buffer.duration / 4));
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(VOLUME[name] ?? 0.3, when + Math.max(0.05, fade));
    gain.connect(out(c));
    const bed: Bed = { name, gain, passStart: when, next: when, sources: [], buffer, ending: false };
    pass(c, bed, when, from, true);
    beds.push(bed);
    underAmbience();
  };

  const endBed = (bed: Bed, when: number, fade: number) => {
    const c = audioContext();
    if (!c || bed.ending) return;
    bed.ending = true;
    const g = bed.gain.gain;
    when = Math.max(when, c.currentTime);
    g.cancelScheduledValues(when);
    g.setValueAtTime(when <= c.currentTime + 0.01 ? g.value : VOLUME[bed.name] ?? 0.3, when);
    g.linearRampToValueAtTime(0, when + Math.max(0.05, fade));
    const end = when + Math.max(0.05, fade) + 0.05;
    for (const s of bed.sources) s.stop(end);
    setTimeout(() => {
      bed.gain.disconnect();
      beds = beds.filter((b) => b !== bed);
      underAmbience();
    }, (end - c.currentTime) * 1000 + 100);
  };

  // --- Hits -------------------------------------------------------------------

  const playHit = async (name: string, peakAt: number, storyAt: number) => {
    const g = gen;
    const buffer = await load(name);
    const c = ctx();
    if (!buffer || !c || !musicEnabled() || g !== gen) return;
    const hitAt = RECORDED[name]?.hitAt ?? 0;
    let when = peakAt - hitAt;
    let from = 0;
    // Too late for its moment (still loading, or the moment just passed): a
    // little late is fine; past its peak it would land on nothing.
    if (when < c.currentTime) {
      from = c.currentTime + 0.02 - when;
      when = c.currentTime + 0.02;
      if (from > hitAt + 0.25) return;
    }
    const gain = c.createGain();
    gain.gain.value = VOLUME[name] ?? 0.5;
    // Its tail fades out rather than stopping on a cut.
    gain.gain.setValueAtTime(VOLUME[name] ?? 0.5, when + buffer.duration - from - 1.5);
    gain.gain.linearRampToValueAtTime(0, when + buffer.duration - from);
    const source = c.createBufferSource();
    source.buffer = buffer;
    source.connect(gain).connect(out(c));
    source.start(when, from);
    const hit = { name, gain, source };
    hits.push(hit);
    source.onended = () => {
      gain.disconnect();
      hits = hits.filter((h) => h !== hit);
      underAmbience();
    };
    log.push({ cue: name, at: storyAt, audioAt: when + hitAt - from, storyAt: when + hitAt - from - anchor, perfStart });
    underAmbience();
  };

  // --- The step's timeline ----------------------------------------------------

  // Cues are scheduled a little ahead, so they land exactly; not more, as
  // the audio clock can fall behind the page's (a busy machine, seen at
  // 0.84×) and each tick maps the story's clock to it again.
  const LOOKAHEAD = 0.35;
  const run = (c: AudioContext, entry: MusicCue, storyAt: number) => {
    const at = audioTime(storyAt);
    const fade = entry.fade ?? 1.5;
    if (entry.cue === "silence") {
      for (const b of beds) endBed(b, at, fade);
      log.push({ cue: "silence", at: storyAt, audioAt: at, storyAt, perfStart });
      return;
    }
    const rec = RECORDED[entry.cue];
    if (!rec) return;
    if (rec.kind === "hit") return void playHit(entry.cue, at, storyAt);
    // The same bed already playing goes on; another crossfades in.
    const same = beds.find((b) => b.name === entry.cue && !b.ending);
    for (const b of beds) if (b !== same) endBed(b, at, fade);
    if (!same) void startBed(entry.cue, at, fade);
    log.push({ cue: entry.cue, at: storyAt, audioAt: at, storyAt, perfStart });
  };

  let timer: ReturnType<typeof setInterval> | null = null;
  const tick = () => {
    const c = ctx();
    if (!c) return;
    // Each bed's next pass, before the current one ends.
    for (const b of beds) if (!b.ending && b.next < c.currentTime + 1.5) pass(c, b, b.next, 0);
    if (!live) return;
    anchorTo(c, perfStart);
    const now = c.currentTime - anchor;
    for (const p of pending.filter((p) => (p.at ?? 0) <= now + LOOKAHEAD)) {
      fired.add(p.key);
      run(c, p, p.at ?? 0);
    }
    pending = pending.filter((p) => !fired.has(p.key));
  };
  const ensureTimer = () => {
    timer ??= setInterval(tick, 50);
  };

  const clearPending = () => {
    gen++;
    pending = [];
    fired = new Set();
    if (lingerTimer) clearTimeout(lingerTimer);
    lingerTimer = null;
  };

  const stopHits = (fade: number) => {
    const c = audioContext();
    if (!c) return;
    for (const h of hits) {
      h.gain.gain.cancelScheduledValues(c.currentTime);
      h.gain.gain.setTargetAtTime(0, c.currentTime, fade / 4);
      try {
        h.source.stop(c.currentTime + fade);
      } catch {
        // not started
      }
    }
  };
  const stopAll = (fade: number) => {
    const c = audioContext();
    if (!c) return;
    for (const b of beds) endBed(b, c.currentTime, fade);
    stopHits(fade);
  };

  // What is on screen, to pick the music up again when it is turned on.
  let current: (() => void) | null = null;
  const unsubscribe = subscribeMusic(() => {
    if (!musicEnabled()) {
      live = false;
      clearPending();
      stopAll(0.6);
    } else current?.();
  });

  type Step = StoryStep & { music?: MusicPlan };
  /**
   * A step starts playing: its music from second 0, on the story's clock
   * (`perfStart`: the story's performance.now() at its second 0). Joined
   * late if the sound was still locked or the music off when it began.
   */
  const play = (step: Step, start: number, ended = false) => {
    current = () => play(step, start, ended);
    clearPending();
    const a = audioContext();
    if (a && a.state !== "running" && musicEnabled()) {
      // The browser lets sound start once the page has been touched anywhere.
      const g = gen;
      void a.resume().then(() => g === gen && play(step, start, ended));
      return;
    }
    const c = ctx();
    live = !!c && musicEnabled();
    if (!c || !live) return;
    anchorTo(c, start);
    const plan = planFor(step);
    // A bed carried over from the step before keeps playing; anything else stops.
    const first = plan[0];
    const keep = first && (first.at ?? 0) <= 0.01 ? beds.find((b) => b.name === first.cue && !b.ending) : undefined;
    for (const b of beds) if (b !== keep) endBed(b, c.currentTime, first?.fade ?? 1.5);
    stopHits(1);
    pending = plan.map((p, i) => ({ ...p, key: `${p.cue}@${p.at ?? 0}#${i}` }));
    for (const p of pending) if (p.cue !== "silence") void load(p.cue);
    ensureTimer();
    tick();
    if (ended) linger();
  };
  // The step on screen, to start it again with ended = true.
  let shown: { step: Step; start: number } | null = null;
  const linger = () => {
    if (lingerTimer) clearTimeout(lingerTimer);
    lingerTimer = setTimeout(() => {
      if (!pending.length) stopAll(4);
    }, LINGER * 1000);
  };

  const seekTo = (step: Step, t: number, cues: MusicCue[]) => {
    current = () => seekTo(step, t, cues);
    shown = null;
    clearPending();
    live = false;
    const c = ctx();
    if (!c || !musicEnabled()) return;
    const bed = bedAt(cues, t);
    const keep = bed ? beds.find((b) => b.name === bed.cue && !b.ending) : undefined;
    for (const b of beds) if (b !== keep) endBed(b, c.currentTime, 0.4);
    stopHits(0.4);
    if (bed && !keep) void startBed(bed.cue, c.currentTime + 0.05, 0.4, t - bed.from);
    log.push({ cue: `seek:${bed?.cue ?? "silence"}`, at: t, audioAt: c.currentTime, storyAt: t, perfStart });
    ensureTimer();
  };

  return {
    play(step: Step, start = performance.now()) {
      shown = { step, start };
      play(step, start);
    },
    /** The step's scene has ended: the bed lingers a while, then fades unless another step starts. */
    ended() {
      const s = shown;
      if (s) current = () => play(s.step, s.start, true);
      linger();
    },
    /**
     * A story's own cue, at second `at` of the step playing (now if left out).
     * Safe to call every frame: each (name, at) plays once per step. Called
     * so (not once, when its moment comes) and with its `at`, seeking past it
     * finds it again; one without `at` belongs to the moment and doesn't come back.
     */
    cue(name: string, options: { at?: number; fade?: number } = {}) {
      if (told) {
        if (options.at != null) told.push({ cue: name, at: options.at, fade: options.fade });
        return;
      }
      const c = ctx();
      if (!c || !live) return;
      const at = options.at ?? c.currentTime - anchor;
      const key = `${name}@${options.at ?? "now"}`;
      if (fired.has(key) || pending.some((p) => p.key === key)) return;
      pending.push({ cue: name, at, fade: options.fade, key });
      tick();
    },
    /**
     * A step shown still at second t (scrubbing): the bed that would be
     * playing then, at the right place, and no hits. `show` draws the step at
     * t: the cues its code asks for meanwhile count as if it had played to t.
     */
    seek(step: Step, t: number, show?: () => void) {
      const own: MusicCue[] = (told = []);
      try {
        show?.();
      } finally {
        told = null;
      }
      seekTo(step, t, [...planFor(step), ...own]);
    },
    /** No story: the music fades (or the exploring bed, when it is turned on). */
    stop(fade = 2) {
      current = null;
      shown = null;
      clearPending();
      live = false;
      stopAll(fade);
      const c = ctx();
      if (EXPLORE_BED && c && musicEnabled()) void startBed("explore", c.currentTime + fade, 4);
    },
    /** Lower while the narrator speaks. */
    duck(on: boolean) {
      voice = on;
      const c = audioContext();
      if (master && c) master.gain.setTargetAtTime(on ? UNDER_VOICE : 1, c.currentTime, 0.3);
    },
    /** What played and when (story seconds), for checking sync. */
    log: () => [...log.slice(-40), { cue: `playing:${beds.filter((b) => !b.ending).map((b) => b.name).join(",")}`, at: 0, audioAt: audioContext()?.currentTime ?? 0, storyAt: 0, perfStart }],
    dispose() {
      unsubscribe();
      clearPending();
      live = false;
      if (timer) clearInterval(timer);
      stopAll(0.2);
      if (master) disconnectSoon(master);
    },
  };
}

/** After the last fade. Apart, so the timer holds the node alone: one still waiting in a page put away kept the whole scene. */
function disconnectSoon(node: AudioNode) {
  setTimeout(() => node.disconnect(), 400);
}

// Equal-power fade curves.
const curves = new Map<boolean, Float32Array>();
function curve(rising: boolean) {
  let k = curves.get(rising);
  if (!k) {
    k = new Float32Array(64);
    for (let i = 0; i < 64; i++) {
      const x = i / 63;
      k[i] = rising ? Math.sin((x * Math.PI) / 2) : Math.cos((x * Math.PI) / 2);
    }
    curves.set(rising, k);
  }
  return k;
}

export type Score = ReturnType<typeof createScore>;
