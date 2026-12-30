// Share the same source resolution in the map checks and Node tests.
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

// The map's TypeScript as Node reads it: "@/…", imports without an ending, JSON as modules.
export const SRC = new URL("../src/", import.meta.url);
registerHooks({
  resolve(spec, context, next) {
    if (!spec.startsWith("@/") && !(spec.startsWith(".") && context.parentURL?.startsWith(SRC.href))) return next(spec, context);
    const url = spec.startsWith("@/") ? new URL(spec.slice(2), SRC) : new URL(spec, context.parentURL);
    const found = ["", ".ts", ".tsx", ".mjs"].map((e) => url.href + e).find((u) => /\.\w+$/.test(u) && existsSync(fileURLToPath(u)));
    return found ? { url: found, shortCircuit: true } : next(spec, context);
  },
  load(url, context, next) {
    if (url.startsWith(SRC.href) && url.endsWith(".json")) return { format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")}`, shortCircuit: true };
    return next(url, context);
  },
});

export const map = (file) => import(new URL(`app/estudio/mapa/${file}`, SRC).href);
