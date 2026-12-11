#!/usr/bin/env node
// Several bench commands under one turn of the machine-wide lock
// (guard.mjs): each command runs as a child under this process's lock
// (BENCH_LOCK_PID), so a list of runs doesn't queue again behind everyone
// after each one. After --hold-minutes (10) the lock is handed on between
// two commands when someone is waiting, and this queues again.
//
//   node scripts/bench-map/session.mjs [--hold-minutes 10] -- "npm run bench:mapa -- --hitch year" "node scripts/bench-map/perf/towns.mjs --url … --mode year"
import { spawn } from "node:child_process";
import { acquireBenchLock, shareBenchLock, track } from "./guard.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--");
const own = at >= 0 ? args.slice(0, at) : [];
const commands = at >= 0 ? args.slice(at + 1) : args;
if (!commands.length) {
  console.log('usage: session.mjs [--hold-minutes 10] -- "command 1" "command 2" …');
  process.exit(1);
}
await acquireBenchLock(`session: ${commands.join(" ; ")}`.slice(0, 400));
let failed = 0;
for (const [i, command] of commands.entries()) {
  if (i > 0) await shareBenchLock(own);
  console.log(`=== session ${i + 1}/${commands.length}: ${command}`);
  const child = spawn(command, { shell: true, stdio: "inherit", env: process.env });
  track(child);
  const code = await new Promise((resolve) => child.on("exit", (c) => resolve(c ?? 1)));
  if (code !== 0) {
    failed++;
    console.log(`=== session: exit ${code}: ${command}`);
  }
}
process.exit(failed ? 1 : 0);
