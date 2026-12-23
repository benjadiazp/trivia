// Installs or updates the benches' Chrome for Testing (npm run bench:chrome).
// In package.json the folder was "$HOME/.cache/…", which npm on Windows (cmd)
// leaves as it is: it would have made a folder called $HOME here.
import { spawnSync } from "node:child_process";
import { CFT_DIR, chromePath } from "./chrome.mjs";

// npx is a .cmd file on Windows, which only a shell starts (one command line, quoted here).
const args = ["-y", "@puppeteer/browsers", "install", "chrome@stable", "--path"];
const r = process.platform === "win32" ? spawnSync(`npx ${args.join(" ")} "${CFT_DIR}"`, { stdio: "inherit", shell: true }) : spawnSync("npx", [...args, CFT_DIR], { stdio: "inherit" });
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`The benches will use ${chromePath()}`);
