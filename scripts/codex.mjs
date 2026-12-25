// Runs the Codex CLI that ships inside the Codex desktop app (it is not on
// PATH), as an outside reviewer of recorded clips (scripts/review/ask.mjs).
//   node scripts/codex.mjs --version
// The rules for what Codex may see are built in, not left to the caller
// (plans/estudio/outside-review.md): `runCodex` always asks for the read-only
// sandbox with no approvals, and only from a folder outside this repository,
// its worktrees and any other repository: a read-only sandbox still reads
// files, and an untracked `.env` with a paid key lives in the main folder.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function codexPath() {
  if (process.platform !== "win32") throw new Error("The Codex CLI is looked for in the Windows desktop app only.");
  const ask = "(Get-AppxPackage -Name 'OpenAI.Codex' | Sort-Object Version -Descending | Select-Object -First 1).InstallLocation";
  const folder = execFileSync("powershell", ["-NoProfile", "-Command", ask], { encoding: "utf8" }).trim();
  if (!folder) throw new Error("The Codex desktop app is not installed.");
  const exe = join(folder, "app", "resources", "codex.exe");
  if (!existsSync(exe)) throw new Error(`No codex.exe in ${folder}.`);
  return exe;
}

/** Throws unless `folder` lies outside every repository (a worktree has a `.git` file). */
export function assertOutside(folder) {
  for (let at = realpathSync(resolve(folder)); ; at = dirname(at)) {
    if (existsSync(join(at, ".git"))) throw new Error(`Codex may not run in ${folder}: ${at} is a repository.`);
    if (dirname(at) === at) return;
  }
}

/** One `codex exec`, without the user's own settings (their connectors and notes; its shell is then refused too), in `folder`. Returns { code, events (JSON lines), stderr }. */
export function runCodex({ folder, prompt, schema, answer, model = "gpt-6.3-astra", timeoutMs = 600000 }) {
  assertOutside(folder);
  const args = ["exec", "--json", "-m", model, "-s", "read-only", "-c", 'approval_policy="never"', "-C", folder, "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--output-schema", schema, "-o", answer, prompt];
  return new Promise((done, failed) => {
    // Its input is closed, so `exec` starts at once instead of waiting for more.
    const proc = spawn(codexPath(), args, { cwd: folder, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let events = "";
    let stderr = "";
    proc.stdout.setEncoding("utf8").on("data", (d) => (events += d));
    proc.stderr.setEncoding("utf8").on("data", (d) => (stderr += d));
    const late = setTimeout(() => proc.kill(), timeoutMs);
    proc.on("error", failed);
    proc.on("close", (code) => {
      clearTimeout(late);
      done({ code, events, stderr });
    });
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // By hand only what asks no model: a real call goes through runCodex and its rules.
  if (!["--version", "--help"].includes(process.argv[2])) {
    console.log("node scripts/codex.mjs --version | --help   (reviews: node scripts/review/ask.mjs)");
    process.exit(2);
  }
  process.stdout.write(execFileSync(codexPath(), [process.argv[2]], { encoding: "utf8" }));
}
