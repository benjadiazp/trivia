// Stills of a recorded clip on one sheet, to check a second named in a review
// (this PC has no ffmpeg: Chrome for Testing plays the file and draws it).
//   node scripts/review/frames.mjs clip.mp4 sheet.jpg [--at 3,8.2,8.4] [--cols 4] [--width 480]
// Without --at, twelve moments spread over the clip. Prints the clip's length.
import { createReadStream, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launchChrome, openPage } from "../bench-map/chrome.mjs";

/** Draws `file` at the seconds `at` (or 12 spread ones) into the picture `out`. */
export async function sheet(chrome, file, out, { at = null, cols = 4, width = 480 } = {}) {
  const server = createServer((_, res) => {
    res.writeHead(200, { "content-type": "video/mp4", "access-control-allow-origin": "*" });
    createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const page = await openPage(chrome, 800, 600);
  try {
    const got = await page.eval(`(async () => {
      const v = document.createElement("video");
      v.muted = true;
      v.src = URL.createObjectURL(await (await fetch("http://127.0.0.1:${server.address().port}/")).blob());
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error("the clip does not play: " + v.error?.message)); });
      const secs = v.duration;
      const at = ${JSON.stringify(at)} ?? Array.from({ length: 12 }, (_, i) => (secs * (i + 0.5)) / 12);
      const w = ${width}, h = Math.round((w * v.videoHeight) / v.videoWidth), cols = Math.min(${cols}, at.length);
      const c = document.createElement("canvas");
      c.width = w * cols; c.height = h * Math.ceil(at.length / cols);
      const g = c.getContext("2d");
      g.font = "bold 16px sans-serif";
      for (let i = 0; i < at.length; i++) {
        // "seeked" alone gave the frame before on a busy PC: waits for the one asked to be shown.
        const want = Math.min(at[i], secs - 0.05);
        await new Promise((r) => {
          const seen = (_, m) => (Math.abs(m.mediaTime - want) < 0.05 ? r() : v.requestVideoFrameCallback(seen));
          v.requestVideoFrameCallback(seen);
          setTimeout(r, 5000);
          v.currentTime = want;
        });
        const x = (i % cols) * w, y = Math.floor(i / cols) * h;
        g.drawImage(v, x, y, w, h);
        g.fillStyle = "#000"; g.fillRect(x, y + h - 20, 90, 20);
        g.fillStyle = "#fff"; g.fillText("file " + at[i].toFixed(1), x + 4, y + h - 5);
      }
      return { secs, width: v.videoWidth, height: v.videoHeight, jpg: c.toDataURL("image/jpeg", 0.88).split(",")[1] };
    })()`);
    writeFileSync(out, Buffer.from(got.jpg, "base64"));
    return { secs: got.secs, width: got.width, height: got.height };
  } finally {
    await page.close();
    server.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : null);
  const at = flag("--at")?.split(",").map(Number) ?? null;
  const cols = Number(flag("--cols") ?? 4);
  const width = Number(flag("--width") ?? 480);
  const chrome = await launchChrome({ port: Number(flag("--port") ?? 9386), width: 800, height: 600 });
  try {
    console.log(await sheet(chrome, args[0], args[1], { at, cols, width }));
  } finally {
    await chrome.stop();
  }
}
