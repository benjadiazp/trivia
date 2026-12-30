// Records the games' sound effects and music loops with ElevenLabs.
//
//   node --env-file=.env scripts/generate-sfx.mjs [--set mapa] [--only tick,wrong] [--force] [--dry-run]
//   (or: npm run sfx -- --only tick)
//
// Each sound is saved as public/sfx/<name>.mp3. Existing files are kept
// unless --force is given, so running it again costs nothing. src/app/sfx.ts
// plays these files and falls back to its synthesized sounds when one is
// missing.
//
// Needs ELEVENLABS_API_KEY in the environment (it is in .env, never committed).
import { existsSync, mkdirSync, writeFileSync } from "fs";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";

const MODEL = "eleven_text_to_sound_v3";

// name → what to generate. Durations are in seconds (0.5–30).
export const SOUNDS = {
  start: {
    prompt: "Short bright game show opening sting, upbeat brass and synth hit, TV quiz show, energetic",
    duration: 2,
  },
  correct: {
    prompt: "Game show correct answer sound, bright cheerful two-note bell ding with a sparkle, TV quiz show",
    duration: 1.5,
  },
  wrong: {
    prompt: "Game show wrong answer buzzer, short low harsh buzz, TV quiz show",
    duration: 1,
  },
  pass: {
    prompt: "Quick light whoosh swipe, playful game transition",
    duration: 0.6,
  },
  next: {
    prompt: "Soft airy whoosh with a tiny chime, next question transition, game show",
    duration: 0.8,
  },
  powerUp: {
    prompt: "Magical sparkle power-up chime rising quickly, video game bonus, bright and short",
    duration: 1,
  },
  tick: {
    prompt: "Single crisp clock tick, close and dry, countdown",
    duration: 0.5,
  },
  blip: {
    prompt: "Tiny soft UI click blip, button tap",
    duration: 0.5,
  },
  timeUp: {
    prompt: "Game show time's up alarm, loud electronic buzzer that ends abruptly, TV quiz show",
    duration: 1.5,
  },
  gameOver: {
    prompt: "Comedic sad trombone, wah wah wah waaah, descending, game show loss",
    duration: 3,
  },
  fanfare: {
    prompt: "Triumphant victory fanfare, bold brass and timpani, game show grand prize winner celebration with crowd cheering",
    duration: 5,
  },
  // Background loops: well under the voice, seamless.
  tension: {
    prompt: "Instrumental TV quiz show thinking music loop, suspenseful steady pulse, ticking clock, soft synth bass and light percussion, moderate tempo, no melody spikes",
    duration: 20,
    loop: true,
  },
  urgent: {
    prompt: "Instrumental TV quiz show final countdown music loop, fast urgent pulse, racing ticking clock, driving percussion and tense synth stabs, high energy",
    duration: 10,
    loop: true,
  },
};

// The Bible map's sounds (--set mapa), saved in public/sfx/mapa/: ambience
// loops that grow louder near their source, and the sounds of the stories.
// Natural sound only: no music, no voices saying words.
export const MAP_SOUNDS = {
  sea: { prompt: "Open sea ambience, gentle rolling waves in deep water, soft wind over the water, no shore, no gulls, calm and continuous", duration: 20, loop: true },
  surf: { prompt: "Waves breaking gently on a sandy Mediterranean beach, foam washing up and pulling back over pebbles, steady rhythm, natural", duration: 20, loop: true },
  lake: { prompt: "Small waves lapping on the stony shore of a freshwater lake, quiet, a light breeze, calm afternoon", duration: 20, loop: true },
  river: { prompt: "A river flowing steadily between reeds and stones, gentle current, natural water sounds", duration: 20, loop: true },
  wind: { prompt: "Light wind over open hills and grass, soft gusts, airy and calm, natural outdoor ambience, no birds", duration: 20, loop: true },
  desertWind: { prompt: "Dry desert wind over sand and rock, hollow gusts, fine sand hissing, vast empty landscape", duration: 20, loop: true },
  birds: { prompt: "Songbirds in olive trees on a spring morning in the Middle East, varied chirps and warbles, light breeze, natural", duration: 20, loop: true },
  gulls: { prompt: "Seagulls calling over a harbour by the sea, distant waves, a few gull cries at a time, natural", duration: 20, loop: true },
  town: { prompt: "Ancient Middle Eastern town ambience, distant indistinct voices and murmur without words, footsteps on dirt, a donkey braying far off, a dog, clay pots, a hammer tapping, no music, no modern sounds", duration: 20, loop: true },
  flock: { prompt: "A flock of sheep and goats grazing on a hillside, occasional bleating, small bells, grass being chewed, light wind", duration: 20, loop: true },
  palms: { prompt: "Wind rustling through the dry fronds of date palms in an oasis, soft rattling leaves, warm breeze", duration: 20, loop: true },
  crickets: { prompt: "Night ambience in a warm dry land, crickets chirping steadily, a distant owl, very calm", duration: 20, loop: true },
  // The stories.
  ramsHorn: { prompt: "A ram's horn shofar blown outdoors, rough brassy natural horn call, several short blasts, ancient", duration: 4 },
  longBlast: { prompt: "Seven ram's horn shofars sounding one long sustained blast together outdoors, powerful, rough and brassy, ancient", duration: 6 },
  warCry: { prompt: "A great army of thousands of men raising a loud war cry shout together outdoors, a roar of voices without words", duration: 4 },
  wallsFall: { prompt: "Massive ancient city walls of mud brick and stone collapsing, deep rumble, ground shaking, bricks cracking and sliding, long roar of rubble, dust settling", duration: 6 },
  march: { prompt: "A large army marching on dry ground in silence, many footsteps in rhythm, spears and shields clinking softly, no voices", duration: 8, loop: true },
  rainWood: { prompt: "Heavy rain drumming on a large wooden roof, water running off timbers, wood creaking softly, from inside", duration: 10, loop: true },
  downpour: { prompt: "Torrential rain pouring down without end, rushing water everywhere, deep continuous downpour, no thunder", duration: 15, loop: true },
  seaOpens: { prompt: "A strong east wind blowing at night as huge walls of sea water part and rise, roaring wind, surging water pulling back, deep rumble", duration: 8 },
  seaCloses: { prompt: "Enormous walls of sea water crashing back together, a thunderous surge of waves, rushing water, then the sea settling", duration: 8 },
  chariots: { prompt: "Ancient war chariots racing, galloping horses, wooden wheels rattling over ground, harness jingling, many chariots", duration: 6, loop: true },
  crowd: { prompt: "A great multitude walking across a dry stony riverbed, many footsteps, sheep and goats bleating, ox carts creaking, children, murmur without words", duration: 10, loop: true },
  fire: { prompt: "A city burning, roaring flames, crackling timber, beams collapsing, wind", duration: 10, loop: true },
  // The creative days (creation.ts).
  storm: { prompt: "Primordial storm over a vast dark ocean, heavy rain on open water, deep rolling swell, strong wind, distant low thunder, no land, no birds", duration: 20, loop: true },
  eruption: { prompt: "A volcano erupting heard from several kilometres away, a deep explosive boom, then a long roaring rumble of lava and ash, the ground trembling, rocks falling", duration: 8 },
  dinoCalls: { prompt: "Distant calls of huge prehistoric animals across a wide valley, deep resonant low bellows and honks echoing, heavy footsteps far off, wind in tall grass, no music", duration: 7 },
  // The battle for Gabaón (gabaon.ts).
  battle: { prompt: "An ancient battle in open hill country: bronze swords striking shields, spears clattering, many men shouting and running, chaos, dust, no music, no horns", duration: 8 },
  hail: { prompt: "A violent hailstorm on rocky hillsides: huge hailstones pounding the ground and stones with hard cracking impacts everywhere, roaring wind, heavy rolling thunder overhead, outdoors, no rain, no music", duration: 12 },
  // Belsasar's feast and the troops in the riverbed (babylon.ts); the ship driven aground (wreck.ts).
  feast: { prompt: "A great banquet of hundreds of guests in a large echoing stone palace hall in the ancient Near East: loud merry murmur and laughter without words, metal cups clinking, wine poured, dishes set down, no music, no modern sounds, cut off all at once at the end", duration: 9.2 },
  wading: { prompt: "A hundred armoured soldiers trudging together through knee-deep water, loud close heavy splashing footsteps overlapping without pause, legs pushing through water, leather and metal gear clinking, night, no birds, no flowing stream, no voices, no music", duration: 13 },
  shipBreaks: { prompt: "Violent shipwreck: a huge wooden ship smashes into the seabed with a massive deep impact, the hull cracks loudly, thick beams snap and splinter, timbers groan and tear apart, heavy storm waves crash over it, very loud and destructive, no voices, no music", duration: 8 },
  // The weather (weather.ts). The heavy rain reuses `downpour`, the hail loop `hail`.
  rain: { prompt: "Steady moderate rain falling outdoors on stone paving, earth and flat roofs in a small ancient town, drops pattering and dripping from eaves, a little water running, no thunder, no wind gusts, no voices", duration: 20, loop: true },
  rainWater: { prompt: "Rain falling on the open surface of a calm lake, countless drops hissing and plinking on the water, soft and continuous, no shore, no thunder", duration: 20, loop: true },
  gale: { prompt: "A strong gale over open hills, howling gusts rising and falling, air rushing past, no rain, no thunder, no birds", duration: 20, loop: true },
  thunderNear: { prompt: "A close lightning strike: a sharp cracking thunderclap overhead followed by a deep rolling rumble, outdoors in the rain", duration: 6 },
  thunderFar: { prompt: "Distant thunder from a storm far away across the hills, a long low rolling rumble fading out, outdoors", duration: 7 },
};

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const only = arg("only")?.split(",");
const set = arg("set") === "mapa" ? MAP_SOUNDS : SOUNDS;
const force = args.includes("--force");
const dryRun = args.includes("--dry-run");

const unknown = (only ?? []).filter((name) => !set[name]);
if (unknown.length) {
  console.error(`Unknown sound: ${unknown.join(", ")}. Known: ${Object.keys(set).join(", ")}`);
  process.exit(1);
}

const dir = new URL(set === MAP_SOUNDS ? "../public/sfx/mapa/" : "../public/sfx/", import.meta.url);
const fileFor = (name) => new URL(`${name}.mp3`, dir);
const todo = Object.keys(set)
  .filter((name) => !only || only.includes(name))
  .filter((name) => force || !existsSync(fileFor(name)));
const seconds = todo.reduce((sum, name) => sum + set[name].duration, 0);

console.log(`To generate: ${todo.length} sounds (${todo.join(", ") || "none"}), ${seconds} s of audio.`);
if (dryRun || !todo.length) process.exit(0);

if (!process.env.ELEVENLABS_API_KEY) {
  console.error("ELEVENLABS_API_KEY is not set. Run with: node --env-file=.env scripts/generate-sfx.mjs ...");
  process.exit(1);
}
const client = new ElevenLabsClient();
mkdirSync(dir, { recursive: true });

let failed = 0;
for (const name of todo) {
  const { prompt, duration, loop = false } = set[name];
  try {
    const audio = await client.textToSoundEffects.convert({
      text: prompt,
      modelId: MODEL,
      durationSeconds: duration,
      promptInfluence: 0.6,
      loop,
      outputFormat: "mp3_44100_128",
    });
    const chunks = [];
    for await (const chunk of audio) chunks.push(chunk);
    writeFileSync(fileFor(name), Buffer.concat(chunks));
    console.log(`Recorded ${name}`);
  } catch (error) {
    failed++;
    console.error(`Failed: ${name}: ${error?.message ?? error}`);
  }
}
if (failed) process.exit(1);
