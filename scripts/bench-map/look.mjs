// Pictures of the map from a script, for looking (never for timing):
//
//   node scripts/bench-map/look.mjs my-look.mjs [--out out] [--against ../old/out] [--size 1200x675]
//
// It waits its turn for the benches' lock, serves the static export, opens a
// muted Chrome for Testing with a profile of its own, runs the script's
// default export with the helpers below, and closes everything. Keep a script
// to a few minutes: others wait for the lock (it is stopped after ten).
//
//   export default async ({ step, near, shot, evaluate, open }) => {
//     await step("jesus", 12);                 // a story step, waited for until it has settled
//     await shot("five-6.png", 6);             // at second 6 of it
//     console.log(await near("townsman", { t: 6, turn: 30, metres: 3 })); // beside the copy nearest the camera
//     await shot("five-near.png");
//     await open({ year: 30, place: "jerusalen", distance: 0.1 });        // a place, without a story
//     console.log(await evaluate("mapa.scene.debug().towns.offGround()"));
//   };
//
// `step` and `open` take `against: true` for the other build.
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { CAMERA } from "./camera.mjs";
import { launchChrome, openPage, waitForMap } from "./chrome.mjs";
import { guard } from "./guard.mjs";

const args = process.argv.slice(2);
const option = (name, or) => (args.includes(name) ? args[args.indexOf(name) + 1] : or);
const script = args[0];
if (!script || script.startsWith("--")) throw Error("which script? (see the top of this file)");
const [width, height] = option("--size", "1200x675").split("x").map(Number);
const { default: run } = await import(pathToFileURL(resolve(script)).href);

// Pictures don't mind a busy machine: only the lock is waited for.
await guard(["--force"]);

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".mp3": "audio/mpeg" };
const serve = (dir) =>
  new Promise((done) => {
    const server = createServer((q, r) => {
      r.setHeader("cache-control", "no-store");
      let path;
      try {
        path = decodeURIComponent(new URL(q.url, "http://x").pathname);
      } catch {
        return r.writeHead(400).end();
      }
      // Only the export, and only for this page: its parent folder holds the keys (an encoded "../", another site's name for this address).
      let file = resolve(dir, `.${path}`);
      if ((file !== dir && !file.startsWith(dir + sep)) || q.headers.host !== `localhost:${server.address().port}`) return r.writeHead(403).end();
      if (!existsSync(file) || statSync(file).isDirectory()) file = existsSync(`${file}.html`) ? `${file}.html` : join(file, "index.html");
      // No service worker: a saved copy would hide the build.
      if (path === "/sw.js" || !existsSync(file)) return r.writeHead(404).end();
      r.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
      createReadStream(file).pipe(r);
    });
    server.listen(0, "127.0.0.1", () => done(`http://localhost:${server.address().port}`));
  });
const urls = [await serve(resolve(option("--out", "out")))];
if (option("--against")) urls.push(await serve(resolve(option("--against"))));

const chrome = await launchChrome({ port: 9700 + (process.pid % 200), width, height });
const end = async (code) => {
  await chrome.stop();
  process.exit(code);
};
const late = setTimeout(() => {
  console.error("stopped after ten minutes: split the script");
  end(3);
}, 600_000);

let page;
const evaluate = (js) => page.eval(js);
const fresh = async ({ against = false, query = "medir&nitidez=1&sombras=0" } = {}) => {
  await page?.close();
  page = await openPage(chrome, width, height, {});
  await page.send("Page.navigate", { url: `${urls[against ? 1 : 0]}/estudio/mapa?${query}` });
  await waitForMap(page);
  await evaluate(`window.B=(()=>{${CAMERA} return {go,pose,sleep,d}})();mapa.weather.setWeatherMode("clear");mapa.scene.setTime(15,false);true`);
};
const seek = (t) => evaluate(`mapa.seek(${t});B.sleep(1600)`);
const helpers = {
  evaluate,
  /** The map at a place. `turn`: radians the camera is turned from its usual side (camera.mjs `pose`). */
  async open({ year = 30, place = "jerusalen", distance = 0.1, ...how } = {}) {
    await fresh(how);
    await evaluate(`B.go(${year}, ${JSON.stringify(place)}, ${distance})`);
  },
  /** A step of a journey, on a fresh page. Says "late" if it had not settled in 48 s. */
  async step(journey, index, how) {
    await fresh(how);
    await evaluate(`mapa.chooseJourney(${JSON.stringify(journey)});B.sleep(1000)`);
    await evaluate(`mapa.goToStep(${index});true`);
    return evaluate(`(async()=>{for(let i=0,still=0;i<120;i++){await B.sleep(400);const d=B.d();still=!d.towns.busy()&&!(d.work?.pending?.()>0)&&d.storyModels.length?still+1:0;if(still>4)return"settled"}return"late"})()`);
  },
  seek,
  /** Beside the copy of a model nearest the camera, sharp: its clip and how many there are. `turn`: degrees from its front; `clip`: only of those in that clip. */
  async near(model, { t, clip, turn = 30, metres = 3, up = 1.4, at = 0.9 } = {}) {
    await evaluate("window.look=null");
    if (t !== undefined) await seek(t);
    return evaluate(`(async()=>{const d=B.d(),c=d.camera,V=c.position.constructor,u=1e-4;
      if(!window.looking){window.looking=true;const r=d.post.render;d.post.render=function(f){const L=window.look;if(L){c.position.copy(L.p);c.up.set(0,1,0);c.lookAt(L.a);c.updateMatrixWorld();f={...f,lens:{depth:L.p.distanceTo(L.a),range:1,amount:0}}}return r.call(this,f)}}
      const all=d.storyModels.filter(x=>x.model===${JSON.stringify(model)}${clip ? `&&x.clip?.name===${JSON.stringify(clip)}` : ""}).sort((a,b)=>a.position.distanceTo(c.position)-b.position.distanceTo(c.position));
      if(!all.length)return"none";const{position:p,yaw=0,clip}=all[0],a=${turn}*Math.PI/180+yaw;
      window.look={a:new V(p.x,p.y+${at}*u,p.z),p:new V(p.x+Math.sin(a)*${metres}*u,p.y+${up}*u,p.z+Math.cos(a)*${metres}*u)};
      await B.sleep(900);return{clip:clip?.name,copies:all.length}})()`);
  },
  /** Saves a picture; with `t`, at that second of the step from the story's own camera. */
  async shot(file, t) {
    if (t !== undefined) {
      await evaluate("window.look=null");
      await seek(t);
    }
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    mkdirSync(dirname(resolve(file)), { recursive: true });
    writeFileSync(file, Buffer.from(data, "base64"));
  },
};
try {
  await run(helpers);
  clearTimeout(late);
  await end(0);
} catch (e) {
  console.error(e);
  await end(1);
}
