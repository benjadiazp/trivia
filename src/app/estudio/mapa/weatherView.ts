// The weather in the scene (weather.ts gives the values; this hands them
// out each frame): the fields' season from the month, the sky's grey deck,
// haze and flash (sky.ts), the clouds' wind (life.ts), the waves (water.ts),
// the fog's range, the sounds, and the falling rain, snow, hail and dust, the
// splashes, the bolts and the valleys' mist (webgpu/weather.ts).
// scene.ts makes one and calls it at a few points of its frame.
import * as THREE from "three";
import { setCloudWind } from "./life";
import { setWeatherSky } from "./sky";
import { justCutFar, setWeatherSea, watchCuts } from "./water";
import { fieldUniforms } from "./farmland";
import { METER } from "./units";
import type { Levels, StorySound } from "./ambience";
import { flood } from "./floodState";
import { currentWeather, endLightning, monthSeason, onStrike, setWeatherEnabled, updateWeather, weatherMonth, weatherUniforms, type Strike } from "./weather";

type GpuWeather = {
  createWeatherView: (o: { scene: never; quality: number; grass: never }) => {
    group: THREE.Object3D;
    setQuality(q: number): void;
    clearBolt(): void;
    strike(s: Strike, camera: THREE.Camera, groundAt: (x: number, z: number) => number): void;
    update(seconds: number, water: number | null): boolean;
    dispose(): void;
  };
  weatherFogNode: (fog: THREE.Fog) => unknown;
};

export function createWeatherScene(ctx: {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  fog: THREE.Fog;
  /** World x, z → lat, lon. */
  latLon: (x: number, z: number) => [number, number];
  /** The ground's world y at world x, z (with the relief). */
  groundAt: (x: number, z: number) => number;
  /** The still height of the sea or lake at world x, z (null: land, as the coarse map has it). */
  surfaceAt: (x: number, z: number) => number | null;
  /** The falling things, the bolts and the mist (webgpu/weather.ts). */
  gpu: GpuWeather;
  /** The grass's height picture round the target (the splashes stand on it). */
  grass: unknown;
  /** The settings: on, and the falling things' quality. */
  graphics: { weather: boolean; precip: number };
  /** The month's season changed (the crops' stalks are made again). */
  onSeason: () => void;
  requestRender: () => void;
  play: (name: StorySound, volume: number) => void;
}) {
  setWeatherEnabled(ctx.graphics.weather);
  const view = ctx.gpu.createWeatherView({ scene: ctx.scene as never, quality: ctx.graphics.precip, grass: ctx.grass as never });
  (ctx.scene as unknown as { fogNode: unknown }).fogNode = ctx.gpu.weatherFogNode(ctx.fog);
  let season = -1;
  let lowGround = 0;
  let lastLow = -Infinity;
  let last = performance.now() / 1000;
  const timers = new Set<number>();
  let inFlood = false;
  const stopStrikes = onStrike((s) => {
    view.strike(s, ctx.camera, ctx.groundAt);
    // The thunder, after the light: sound takes about 3 s a kilometre
    // (shortened past 3 km, so a far storm is still heard in time).
    const delay = Math.min(s.distance, 3000) / 343 + Math.max(0, s.distance - 3000) / 1500;
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (flood.alone) return;
      ctx.play(s.distance < 3500 ? "thunderNear" : "thunderFar", 0.9 * (1 - Math.min(0.7, s.distance / 16000)));
    }, delay * 1000);
    timers.add(id);
  });

  return {
    /**
     * Each frame, before the fog and the sky: the weather where the view
     * looks. `off`: before Adán. Returns true while it moves.
     */
    frame(target: THREE.Vector3, hour: number, off: boolean, live = true) {
      const seconds = performance.now() / 1000;
      const dt = Math.min(0.1, seconds - last);
      last = seconds;
      const yPerMeter = 1 / fieldUniforms.fieldMeters.value;
      // The lowest ground within ~3 km, twice a second (the mist lies there).
      if (seconds - lastLow > 0.5) {
        lastLow = seconds;
        let low = ctx.groundAt(target.x, target.z);
        const r = 3000 * METER;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          low = Math.min(low, ctx.groundAt(target.x + Math.cos(a) * r, target.z + Math.sin(a) * r), ctx.groundAt(target.x + Math.cos(a) * r * 0.4, target.z + Math.sin(a) * r * 0.4));
        }
        lowGround = low;
      }
      const [lat, lon] = ctx.latLon(target.x, target.z);
      watchCuts(target, ctx.camera.position.distanceTo(target));
      // These scenes have rain but no lightning. Thunder delayed by
      // distance mustn't follow a cut from another story or free view.
      if (flood.alone && !inFlood) {
        for (const id of timers) clearTimeout(id);
        timers.clear();
        endLightning();
        view.clearBolt();
      }
      inFlood = flood.alone;
      const moving = updateWeather(dt, seconds, { lat, lon, elev: target.y / yPerMeter }, hour, lowGround, yPerMeter, off, !live, justCutFar());
      const w = currentWeather();
      // The fields follow the month (barley ripe in Nisán, stubble in summer...).
      const s = monthSeason(weatherMonth());
      if (s !== season) {
        const first = season < 0;
        season = s;
        fieldUniforms.fieldSeason.value = s;
        if (!first) ctx.onSeason();
      }
      setWeatherSky({ overcast: w.overcast, haze: w.haze, flash: weatherUniforms.wFlash.value });
      setWeatherSea({ wind: w.wind, direction: w.windDir, storm: w.storm });
      setCloudWind(Math.cos(w.windDir), Math.sin(w.windDir));
      // Only the rain asks: whether the camera is out over water. The ground
      // as drawn must lie under it too: along a shore the coarse map has sea
      // where the fine tiles draw dry land, and there the rings were all lost.
      const { x, z } = ctx.camera.position;
      const surface = w.rain > 0.05 ? ctx.surfaceAt(x, z) : null;
      const bed = surface === null ? 0 : ctx.groundAt(x, z);
      const shown = view.update(seconds, surface !== null && bed <= surface ? bed : null);
      if (moving || (live && shown)) ctx.requestRender();
      return moving || shown;
    },
    /**
     * The sky's cloud cover: the place and season's (sky.ts cloudClimate)
     * with the weather's, which is about -0.15 on a fair day (so a fair day
     * looks as the sky did before the weather).
     */
    cover(climate: number) {
      return climate + currentWeather().cover + 0.15;
    },
    /**
     * The fog's range, after scene.ts set it for the zoom: rain, snow and
     * dust shorten the view (the mist is the fog node's, webgpu/weather.ts).
     */
    fogRange(fog: THREE.Fog, distance: number) {
      const w = currentWeather();
      const k = Math.max(0.25, 1 - 0.45 * w.rain - 0.5 * w.snow - 0.35 * w.haze - 0.3 * w.hail);
      if (k >= 0.999) return;
      fog.near *= 0.4 + 0.6 * k;
      fog.far = Math.max(distance * 1.6, fog.far * k);
    },
    /** What the weather adds to what the camera hears. */
    hear(levels: Levels, distance: number): Levels {
      const w = currentWeather();
      const near = 1 - THREE.MathUtils.smoothstep(distance, 0.08, 1.2);
      const water = Math.min(1, (levels.sea ?? 0) + (levels.lake ?? 0));
      const fall = w.rain + 0.3 * w.snow;
      return {
        ...levels,
        rain: Math.min(1, w.rain * 1.6) * (1 - THREE.MathUtils.smoothstep(w.rain, 0.5, 0.85)) * near * (1 - water * 0.6),
        rainHeavy: THREE.MathUtils.smoothstep(w.rain, 0.45, 0.9) * near,
        rainWater: Math.min(1, fall * 1.5) * water,
        gale: THREE.MathUtils.smoothstep(w.wind, 10, 20) * (0.6 + 0.4 * near),
        hailLoop: w.cell.w > 0.5 ? 0 : Math.min(1, w.hail * 1.4) * near,
        wind: Math.max(levels.wind ?? 0, THREE.MathUtils.smoothstep(w.wind, 6, 14) * 0.9),
        desertWind: Math.max(levels.desertWind ?? 0, w.dust * near),
        // Birds keep quiet in the rain.
        birds: (levels.birds ?? 0) * (1 - Math.min(1, fall * 2)),
      };
    },
    setGraphics(g: { weather: boolean; precip: number }) {
      setWeatherEnabled(g.weather);
      view.setQuality(g.weather ? g.precip : 0);
      ctx.requestRender();
    },
    dispose() {
      stopStrikes();
      for (const id of timers) clearTimeout(id);
      view.dispose();
      setWeatherSky({ overcast: 0, haze: 0, flash: 0 });
      setWeatherSea(null);
    },
  };
}
