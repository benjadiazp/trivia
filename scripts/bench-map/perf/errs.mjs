// The page's errors and warnings while the map opens (for a map that never
// comes): node scripts/bench-map/perf/errs.mjs --url http://localhost:3198 [--params "&gente=cpu"] [--secs 40]
import { launchChrome, openPage, sleep, deviceFrom } from "../chrome.mjs";
import { guard } from "../guard.mjs";

await guard(process.argv.slice(2));
const args = process.argv.slice(2);
const opt = (n, f) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : f;
};
const DEV = deviceFrom(args);
const chrome = await launchChrome({ port: 9300 + Math.floor(Math.random() * 500), width: DEV.width, height: DEV.height });
try {
  const page = await openPage(chrome, DEV.width, DEV.height, DEV);
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.__errs = []; addEventListener("error", (e) => window.__errs.push("error: " + String(e.message) + " " + (e.error?.stack ?? "").slice(0, 600))); addEventListener("unhandledrejection", (e) => window.__errs.push("rejection: " + String(e.reason?.stack ?? e.reason).slice(0, 800))); for (const k of ["error", "warn"]) { const f = console[k]; console[k] = (...a) => { window.__errs.push(k + ": " + a.map((x) => x?.stack ?? String(x)).join(" ").slice(0, 800)); return f.apply(console, a); }; }`,
  });
  await page.send("Page.navigate", { url: `${opt("url", "http://localhost:3198")}/estudio/mapa?depurar&webgpu${DEV.query}${opt("params", "")}` });
  await sleep(Number(opt("secs", 40)) * 1000);
  const out = await page.eval(`JSON.stringify({ mapa: typeof window.mapa, errs: window.__errs })`);
  console.log(out);
} finally {
  await chrome.stop();
}
