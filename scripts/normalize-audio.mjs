// Evens out the loudness of a recording, so voices from different speakers
// play at the same level as the host (about -22 LUFS). Two passes of
// ffmpeg's loudnorm: measure, then apply one linear gain (no compression).
// Needs ffmpeg. Used by generate-voice.mjs for ¿Quién soy? clues; can also be
// run by hand: node scripts/normalize-audio.mjs public/audio/quien/<file>.mp3 ...
import { execFileSync } from "child_process";
import { renameSync } from "fs";
import { fileURLToPath } from "url";

export const TARGET_LUFS = -22;

const ffmpeg = (args) =>
  execFileSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

export const hasFfmpeg = () => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

// Voices stay mono at 128k; music passes { channels: 2, bitrate: "160k", rate: 48000 }.
export const normalizeLoudness = (path, { channels = 1, bitrate = "128k", rate = 44100 } = {}) => {
  const filter = `loudnorm=I=${TARGET_LUFS}:TP=-1.5:LRA=11`;
  // The measurement goes to stderr: run through sh to capture it.
  const report = execFileSync(
    "sh",
    ["-c", `ffmpeg -hide_banner -nostats -i "$1" -af "${filter}:print_format=json" -f null - 2>&1`, "sh", path],
    { encoding: "utf8" }
  );
  const measured = JSON.parse(report.slice(report.lastIndexOf("{"), report.lastIndexOf("}") + 1));
  const tmp = `${path}.tmp.mp3`;
  ffmpeg([
    "-y", "-i", path,
    "-af",
    `${filter}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true`,
    "-ar", String(rate), "-ac", String(channels), "-c:a", "libmp3lame", "-b:a", bitrate,
    tmp,
  ]);
  renameSync(tmp, path);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const path of process.argv.slice(2)) {
    normalizeLoudness(path);
    process.stdout.write(".");
  }
  console.log(`\n${process.argv.length - 2} files normalized to ${TARGET_LUFS} LUFS.`);
}
