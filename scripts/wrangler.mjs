// Runs wrangler with the .env file kept out of the Worker: wrangler would
// otherwise load it as the Worker's variables, and the ElevenLabs key lives
// there. The variable was set inline in package.json, which only a POSIX shell
// understands: on Windows npm runs scripts through cmd, and `npm run serve`
// failed there.
import { spawn, spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const out = fileURLToPath(new URL("../out/", import.meta.url));
const args = process.argv.slice(2);

let child;
let restarting = false;
let stopped = false;
/** Times it was started again after failing by itself, since the last build. */
let retries = 0;
/** Which build is in out/; null while there is none. */
const build = () => {
  try {
    return [out, `${out}index.html`, `${out}404.html`].map((f) => statSync(f).mtimeMs).join();
  } catch {
    return null;
  }
};
let served = build();
let rebuilt = false;
function start() {
  child = spawn(process.execPath, [wrangler, ...args], {
    stdio: "inherit",
    env: { ...process.env, CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false" },
  });
  child.on("exit", (code, signal) => {
    child = null;
    if (restarting) {
      restarting = false;
      start();
      // It failed in the middle of a build: the watch below starts it again.
    } else if (!stopped && code && args[0] === "dev" && build() !== served) console.log("wrangler stopped while out/ was being built: waiting for the build");
    // Started again too early (a slow PC still writing or freeing the port).
    else if (!stopped && code && rebuilt && retries < 3) setTimeout(start, 2000 * ++retries);
    else process.exit(code ?? (signal ? 1 : 0));
  });
}
/** Stops wrangler with the programs it started: on Windows they would outlive it and keep the port. */
function stop(signal) {
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill(signal);
}
// Ctrl+C reaches wrangler by itself (same terminal); a kill of this process must be passed on.
for (const signal of ["SIGTERM", "SIGHUP"])
  process.on(signal, () => {
    if (!child) process.exit(1);
    restarting = false;
    stopped = true;
    stop(signal);
  });
start();

// A build deletes out/ and writes it again. Wrangler watches the deleted
// folder, gives up («Assets directory watcher encountered an error») and
// answers 404 to every page, or stops altogether, so it is started again once
// the new build has been still for a few seconds.
if (args[0] === "dev") {
  let last = served;
  let still = 0;
  setInterval(() => {
    const now = build();
    still = now === last ? still + 1 : 0;
    last = now;
    if (!now || now === served || still < 3 || restarting) return;
    served = now;
    rebuilt = true;
    retries = 0;
    console.log("out/ was built again: starting wrangler again");
    if (!child) return start();
    restarting = true;
    stop("SIGTERM");
  }, 1000);
}
