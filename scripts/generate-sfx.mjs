// Records the games' sound effects and music loops with ElevenLabs.
//
//   node --env-file=.env scripts/generate-sfx.mjs [--only tick,wrong] [--force] [--dry-run]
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

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const only = arg("only")?.split(",");
const force = args.includes("--force");
const dryRun = args.includes("--dry-run");

const unknown = (only ?? []).filter((name) => !SOUNDS[name]);
if (unknown.length) {
  console.error(`Unknown sound: ${unknown.join(", ")}. Known: ${Object.keys(SOUNDS).join(", ")}`);
  process.exit(1);
}

const dir = new URL("../public/sfx/", import.meta.url);
const fileFor = (name) => new URL(`${name}.mp3`, dir);
const todo = Object.keys(SOUNDS)
  .filter((name) => !only || only.includes(name))
  .filter((name) => force || !existsSync(fileFor(name)));
const seconds = todo.reduce((sum, name) => sum + SOUNDS[name].duration, 0);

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
  const { prompt, duration, loop = false } = SOUNDS[name];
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
