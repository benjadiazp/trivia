// Runs wrangler with the .env file kept out of the Worker: wrangler would
// otherwise load it as the Worker's variables, and the ElevenLabs key lives
// there. The variable was set inline in package.json, which only a POSIX shell
// understands: on Windows npm runs scripts through cmd, and `npm run serve`
// failed there.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const child = spawn(process.execPath, [wrangler, ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false" },
});
// Ctrl+C reaches wrangler by itself (same terminal); a kill of this process must be passed on.
for (const signal of ["SIGTERM", "SIGHUP"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
