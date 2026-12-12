// Pictures of people of the Mixamo family playing their clips in the model
// workbench (/estudio/mapa/modelos, window.visor), in Chrome for Testing:
// a frame of each clip, front and side, joined into one sheet per person.
// Serve a build first (npm run serve -- --port 3201).
//
//   node scripts/models/mixamo-shots.mjs --url http://localhost:3201 --out /tmp/shots pedro maria … [--clips walk,idle,talk]
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { launchChrome, openPage, sleep } from "../bench-map/chrome.mjs";

const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const url = opt("--url", "http://localhost:3201");
const out = opt("--out", "/tmp/mixamo-shots");
const clips = opt("--clips", "walk,idle,talk,pray,sit,work,point,dig").split(",");
const ids = argv.filter((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--"));
mkdirSync(out, { recursive: true });

const chrome = await launchChrome({ port: 9341, width: 1100, height: 700 });
try {
  const page = await openPage(chrome, 1100, 700);
  for (const id of ids) {
    await page.send("Page.navigate", { url: `${url}/estudio/mapa/modelos?m=${id}` });
    for (let i = 0; i < 60 && !(await page.eval("!!window.visor").catch(() => false)); i++) await sleep(500);
    const frames = [];
    for (const clip of clips) {
      for (const yaw of [0, Math.PI / 2]) {
        const ok = await page.eval(`(async () => {
          const v = window.visor;
          v.clear();
          const uid = await v.add(${JSON.stringify(id)}, { level: 0, yaw: ${yaw} });
          v.setGrid(false);
          v.setPlaying(false);
          v.setClip(uid, ${JSON.stringify(clip)});
          v.focus();
          v.seek(0.45);
          return true;
        })()`).catch((e) => String(e));
        if (ok !== true) console.log(id, clip, ok);
        await sleep(1200);
        const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 80, clip: { x: 300, y: 70, width: 470, height: 580, scale: 0.5 } });
        const f = `${out}/${id}-${clip}-${yaw ? "side" : "front"}.jpg`;
        writeFileSync(f, Buffer.from(data, "base64"));
        frames.push(f);
      }
    }
    // One sheet: a column per clip, front above side.
    const n = clips.length;
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...frames.flatMap((f) => ["-i", f]), "-filter_complex", `xstack=inputs=${frames.length}:layout=${frames.map((_, i) => `${Math.floor(i / 2) * 235}_${(i % 2) * 290}`).join("|")}`, `${out}/${id}.jpg`]);
    console.log(`${out}/${id}.jpg`);
  }
  await page.close();
} finally {
  await chrome.stop();
}
