#!/usr/bin/env node
// Browser checks for the two map pages on a production export.
//   npm run build
//   node scripts/bench-map/ui.mjs [--port 3084]
import assert from "node:assert/strict";
import { launchChrome, openPage, sleep, waitForMap, waitHttp } from "./chrome.mjs";
import { guard, killTree, serveBuild } from "./guard.mjs";

const args = process.argv.slice(2);
const port = args.includes("--port") ? Number(args[args.indexOf("--port") + 1]) : 3084;
const url = `http://localhost:${port}`;
await guard(args);
if (await waitHttp(url, 500)) throw new Error(`Port ${port} is already in use`);

async function check(page) {
  const errors = [];
  page.listeners.push(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Runtime.consoleAPICalled" && params.type === "error") errors.push(params.args.map((a) => a.description ?? a.value).join(" "));
  });
  const until = async (expression) => {
    for (const deadline = Date.now() + 30000; Date.now() < deadline; ) {
      if (await page.eval(expression)) return;
      await sleep(100);
    }
    throw new Error(`Timed out waiting for ${expression}\n${errors.join("\n")}`);
  };

  // Use a cached model so both requests can finish in the same turn.
  await page.send("Page.navigate", { url: url + "/estudio/mapa/modelos?m=israelite-man" });
  await until("!!window.visor?.debug().objects.length");
  const models = await page.eval(`(async () => {
    await Promise.all([visor.show("israelite-man", 0), visor.show("israelite-man", 0)]);
    return visor.debug().objects.map(o => o.model);
  })()`);
  assert.deepEqual(models, ["israelite-man"]);

  // Use the app link. A full document navigation would hide a retained viewer.
  await page.eval(`window.viewerReleased = false;
    visor.debug().renderer.backend.device.lost.then(() => window.viewerReleased = true);
    document.querySelector('a[href^="/estudio/mapa?"]').click()`);
  await waitForMap(page);
  await until("window.viewerReleased && !window.visor");
  await page.eval("mapa.scene.pictured");
  assert.equal(await page.eval("document.querySelectorAll('canvas').length"), 1);

  // The marker layer has no reason to resubmit work for a historical year.
  await page.eval(`(() => {
    const scene = mapa.scene;
    window.calls = { setYear: 0, setToday: 0, setMarkers: 0 };
    for (const key of Object.keys(calls)) {
      const original = scene[key];
      scene[key] = (...args) => { calls[key]++; return original.apply(scene, args); };
    }
    document.querySelector('button[aria-label="Capas"]').click();
  })()`);
  const toggle = `[...document.querySelectorAll('button[role=switch]')].find(b => b.innerText.includes("Lugares"))`;
  await until(`!!${toggle}`);
  for (let i = 1; i <= 2; i++) {
    await page.eval(`${toggle}.click()`);
    await until(`calls.setMarkers >= ${i}`);
  }
  assert.deepEqual(await page.eval("calls"), { setYear: 0, setToday: 0, setMarkers: 2 });
  await page.eval(`document.querySelector('button[aria-label="Capas"]').click()`);

  // Same date, same place, three different events. Both the keyboard and
  // the card need to advance without building a new year.
  await page.eval(`[...document.querySelectorAll('[data-map-timeline] button')].find(b => b.textContent.trim() === "Diluvio").click()`);
  await until("calls.setYear === 1");
  for (const title of ["El arca toca tierra", "La paloma y la hoja de olivo", "El arcoíris"]) {
    for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight" });
    await until(`document.querySelector('li[aria-current=step] button')?.innerText.includes(${JSON.stringify(title)})`);
  }
  assert.equal(await page.eval("calls.setYear"), 1);
  assert.deepEqual(await page.eval("mapa.scene.debug().work.report().failed"), []);
  assert.deepEqual(errors, []);
}

const server = serveBuild(port);
let chrome;
try {
  if (!(await waitHttp(url + "/estudio/mapa", 30000))) throw new Error("Could not serve the production map");
  const width = 1360, height = 768;
  chrome = await launchChrome({ port: 9333 + Math.floor(Math.random() * 500), width, height });
  const page = await openPage(chrome, width, height);
  try {
    await check(page);
    console.log("Model selection, viewer exit, marker layer and same-year timeline passed.");
  } finally {
    await page.close();
  }
} finally {
  await chrome?.stop();
  if (server.exitCode === null) killTree(server.pid);
}
