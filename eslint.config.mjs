import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  // Agents' worktrees are whole copies of the repo with their own builds: lint each from inside itself.
  // Benchmark results can include snapshots of earlier versions of the app.
  globalIgnores([".next/**", "out/**", "bench/results/**", ".wrangler/**", "build/**", "next-env.d.ts", ".claude/worktrees/**"]),
]);
