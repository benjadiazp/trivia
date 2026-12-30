// A stand-in texture (one texel until the real one arrives) must be filtered
// as the real one is. three writes a shader for the kind of texture it sees:
// one with no filter gets no sampler (WGSLNodeBuilder.isUnfilterable), and a
// shader built over several frames while the real texture arrives then has
// one binding more than its layout. Its pipeline fails for good, with one
// console warning, and what it draws is missing until a reload (the light
// probes, the masonry and the fields, December 2026).
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";

const MAP = fileURLToPath(new URL("../../src/app/estudio/mapa/", import.meta.url));

/**
 * Every one-texel texture of the map, as `file owner.variable` (the owner is
 * the function that makes it, none for the module's own), with the real
 * textures that take its place. "texel": its shader reads it with
 * textureLoad or setSampler(false), so no filter is ever asked for.
 */
const STAND_INS = {
  "farmland.ts empty": ["farmland.ts createFarmland.texture"],
  "masonry.ts neutral.t": ["masonry.ts make.t"],
  "wakes.ts none": ["wakes.ts draw.target"],
  // sharedTexture's: the clouds and the fields' mask, before they are made.
  "webgpu/common.ts placeholder": ["life.ts cloudTexture.t", "farmland.ts createFarmland.texture"],
  "webgpu/gi.ts emptyArray.t": ["webgpu/gi.ts makeVis.t", "webgpu/gi.ts makeProbes.t"],
  "webgpu/wadis.ts none": ["wadis.ts build.texture"],
  "webgpu/ground.ts noMask": "texel",
  "webgpu/ground.ts noRoads": "texel",
  "webgpu/ground.ts noNearRoads": "texel",
  "webgpu/modelMaterials.ts noBones": "texel",
};

const nameOf = (n) => (n && ts.isIdentifier(n) ? n.text : "");
/** The nearest named function round a node ("" at the module's top). */
function ownerOf(node) {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) return nameOf(n.name);
    if ((ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && ts.isVariableDeclaration(n.parent)) return nameOf(n.parent.name);
  }
  return "";
}
/** The variable a `new` is kept in: declared with it, or set later. */
function variableOf(node) {
  let n = node.parent;
  while (n && (ts.isConditionalExpression(n) || ts.isParenthesizedExpression(n) || ts.isAsExpression(n))) n = n.parent;
  if (n && ts.isVariableDeclaration(n)) return nameOf(n.name);
  if (n && ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken) return nameOf(n.left);
  return "";
}

/** The textures and render targets made in a source, with whether three would give them a sampler. */
export function texturesIn(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const made = [];
  const filters = new Map(); // `owner.variable` -> { mag, min }
  const visit = (node) => {
    if (ts.isNewExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const type = node.expression.name.text;
      const args = node.arguments ?? [];
      const key = [ownerOf(node), variableOf(node)].filter(Boolean).join(".");
      if (/^(Data|DataArray|Data3D)Texture$/.test(type)) {
        const one = args[1]?.getText() === "1" && args[2]?.getText() === "1";
        // DataTexture(data, w, h, format, type, mapping, wrapS, wrapT, mag, min): both nearest when not said.
        const said = type === "DataTexture" ? { mag: args[8]?.getText(), min: args[9]?.getText() } : {};
        made.push({ key, one, line: tree.getLineAndCharacterOfPosition(node.pos).line + 1, mag: said.mag ?? "THREE.NearestFilter", min: said.min ?? "THREE.NearestFilter" });
      } else if (type === "RenderTarget") made.push({ key, one: false, mag: "THREE.LinearFilter", min: "THREE.LinearFilter", options: args[2]?.getText() ?? "" });
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left)) {
      const which = { magFilter: "mag", minFilter: "min" }[node.left.name.text];
      if (which) {
        let value = node.right;
        while (ts.isBinaryExpression(value)) value = value.right;
        const variable = node.left.expression.getText().replace(/\.texture$/, "");
        const key = [ownerOf(node), variable].filter(Boolean).join(".");
        filters.set(key, { ...filters.get(key), [which]: value.getText() });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return made.map((t) => {
    const { mag, min } = { mag: t.mag, min: t.min, ...filters.get(t.key) };
    return { ...t, filtered: !(/Nearest(Filter)?$/.test(mag) && /Nearest(Filter)?$/.test(min)) };
  });
}

const files = readdirSync(MAP, { recursive: true }).map((f) => String(f).replaceAll("\\", "/")).filter((f) => f.endsWith(".ts"));
const all = new Map();
const sources = new Map();
for (const file of files) {
  const source = readFileSync(MAP + file, "utf8");
  sources.set(file, source);
  for (const t of texturesIn(file, source)) all.set(`${file} ${t.key}`, t);
}

test("every one-texel texture says what it stands for", () => {
  const found = [...all].filter(([, t]) => t.one).map(([k]) => k);
  assert.deepEqual(found.filter((k) => !(k in STAND_INS)), [], "a new stand-in: add it to STAND_INS (scripts/test-map/standIns.test.mjs) with the texture that takes its place");
  assert.deepEqual(Object.keys(STAND_INS).filter((k) => !found.includes(k)), [], "listed, but no longer in the code");
});

test("a stand-in is filtered as the real texture is", () => {
  for (const [key, real] of Object.entries(STAND_INS)) {
    if (real === "texel") continue;
    for (const other of real) {
      assert.ok(all.has(other), `${other} (what ${key} stands for) is no longer in the code`);
      assert.equal(all.get(key).filtered, all.get(other).filtered, `${key} and ${other}: one is filtered and the other isn't`);
    }
  }
});

test("a stand-in read texel by texel is never sampled", () => {
  for (const [key, real] of Object.entries(STAND_INS)) {
    if (real !== "texel") continue;
    const [file, name] = key.split(" ");
    for (const m of sources.get(file).matchAll(new RegExp(`\\b(texture\\w*|sharedTexture)\\((?:[^()]|\\([^()]*\\))*?\\b${name}\\b[^\\n]*`, "g")))
      assert.ok(m[1] === "textureLoad" || m[0].includes(".setSampler(false)"), `${key} is sampled: ${m[0].slice(0, 120)}`);
  }
});

test("the check sees a stand-in with no filter", () => {
  const [bad, good] = ["", "t.magFilter = t.minFilter = THREE.LinearFilter;"].map((said) => texturesIn("x.ts", `const f = () => { const t = new THREE.DataTexture(data, 1, 1); ${said} return t; };`)[0]);
  assert.deepEqual([bad.key, bad.one, bad.filtered], ["f.t", true, false]);
  assert.equal(good.filtered, true);
});
