import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const rendererBoundary = {
  regex: "^(three(/|$)|.*/(webgpu(/|$)|scene(?!Api([.]|$))[a-zA-Z]*([.][jt]s)?$))",
  message: "Use sceneApi for the map contract. Load the scene dynamically in useMapScene.",
};
const uiBoundary = {
  regex: "^(react|react-dom|next|motion/react)(/|$)|.*/(BibleMap|scene)([.][jt]sx?)?$",
  message: "Keep UI bindings in components or hooks. Pass dependencies into map layers.",
};

export default defineConfig([
  ...nextVitals,
  // The UI starts loading the map during hydration via import("./scene").
  // A static import would bring the renderer into the page's initial graph.
  {
    files: ["src/app/estudio/mapa/**/*.tsx", "src/app/estudio/mapa/use*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [rendererBoundary] }],
    },
  },
  // Keep scene code, workers and data usable without a React tree.
  {
    files: ["src/app/estudio/mapa/**/*.{ts,mjs}"],
    ignores: ["src/app/estudio/mapa/use*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [uiBoundary] }],
    },
  },
  {
    files: ["src/app/estudio/mapa/{atlasLayers,mapNavigation,mapPlayback,sceneApi,sceneLifetime,storyPrefetch}.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [uiBoundary, rendererBoundary] }],
    },
  },
  {
    files: ["src/app/estudio/mapa/webgpu/model*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [uiBoundary, {
        regex: "^([.]/|.*/webgpu/)models([.]ts)?$",
        message: "Pass dependencies into model stages. Shared data belongs in modelLayout.",
      }] }],
    },
  },
  // Agents' worktrees are whole copies of the repo with their own builds: lint each from inside itself.
  // Benchmark results can include snapshots of earlier versions of the app.
  globalIgnores([".next/**", "out/**", "bench/results/**", ".wrangler/**", "build/**", "next-env.d.ts", ".claude/worktrees/**"]),
]);
