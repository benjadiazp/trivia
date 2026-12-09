// The sky and the light of the hour: one place sets where the sun is, what
// colour the sky and the light are, and what the water, the clouds, the
// ground and the models see.
//
// - A sky dome, drawn before everything: blue above, hazy at the horizon,
//   the sun and its glow by day, warm at dawn and dusk, stars and the moon
//   at night.
// - The light: a soft light from the sky, the sun (or the moon at night),
//   and a tint for the ground, whose relief shading is painted into its
//   colours (it can't be lit again from a new direction, so it is tinted).
// - A reflection of the sky ("probe") for the models' metal and polish,
//   captured again only when the hour has moved on.
// - Fog the colour of the horizon, so far land fades into the sky.
//
// A story can bring the night (the Red Sea opening at night): it is blended
// over the hour of the map.
import * as THREE from "three";

/** Shared by the water, the ground's rivers and the clouds. */
export const skyUniforms = {
  sunDirection: { value: new THREE.Vector3(-0.5, 0.8, 0.4).normalize() },
  sunColor: { value: new THREE.Color(1, 0.95, 0.85) },
  skyReflect: { value: new THREE.Color(0.45, 0.6, 0.78) },
};
export const SKY_GLSL = "uniform vec3 sunDirection;\nuniform vec3 sunColor;\nuniform vec3 skyReflect;\n";

let storyNight = 0;
/** How dark a story's scene makes it, 0 to 1. */
export const setStoryNight = (k: number) => {
  storyNight = k;
};

// The weather of the creative days (creation.ts): `overcast` 0-1 hides the
// sun's disk behind a grey cloud cover (diffuse light, Génesis 1:3); `gloom`
// 0-1 darkens like night but, under the clouds, without stars or moon.
let storyOvercast = 0;
let storyGloom = 0;
export const setStoryWeather = (overcast: number, gloom: number) => {
  storyOvercast = overcast;
  storyGloom = gloom;
};
const OVERCAST = { zenith: new THREE.Color("#8b929b"), horizon: new THREE.Color("#a9aeb3") };

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The sun's direction at an hour (0–24). It rises in the east (+x), crosses
 * the south (+z) at noon some 70° up, and sets in the west.
 */
export function sunAt(hour: number) {
  const a = ((hour - 6) / 12) * Math.PI;
  return new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.94, Math.sin(a) * 0.4).normalize();
}

const C = (hex: string) => new THREE.Color(hex);
const DAY = { zenith: C("#8fb9de"), horizon: C("#e4eef4"), tint: C("#ffffff") };
const GOLD = { zenith: C("#6d86b8"), horizon: C("#f3b98a"), tint: C("#ffdcb8") };
const NIGHT = { zenith: C("#050913"), horizon: C("#1a2538"), tint: new THREE.Color(0.16, 0.2, 0.36) };

const DOME_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const DOME_FRAGMENT = /* glsl */ `
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 sunDir;
uniform vec3 moonDir;
uniform vec3 sunTint;
uniform float night;
varying vec3 vDir;
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
void main() {
  vec3 d = normalize(vDir);
  float up = clamp(d.y, -0.2, 1.0);
  // Hazy toward the horizon, deeper overhead; below the horizon the haze.
  vec3 col = mix(horizon, zenith, pow(smoothstep(-0.02, 0.9, up), 0.6));
  // The sun: a soft glow around a bright disk, warm when low.
  float s = max(dot(d, sunDir), 0.0);
  col += sunTint * (pow(s, 12.0) * 0.35 + pow(s, 900.0) * 6.0) * (1.0 - night);
  // At night: stars (fewer near the horizon) and the moon.
  if (night > 0.01) {
    vec3 cell = floor(d * 420.0);
    float star = step(0.9975, hash(cell)) * hash(cell + 7.0);
    col += vec3(0.85, 0.9, 1.0) * star * night * smoothstep(0.02, 0.25, d.y) * 1.4;
    float m = max(dot(d, moonDir), 0.0);
    col += vec3(0.85, 0.88, 0.95) * (smoothstep(0.9996, 0.99975, m) * 1.2 + pow(m, 40.0) * 0.06) * night;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

type Probe = { texture: THREE.Texture; dispose: () => void };
/** On the WebGPU path (?webgpu): the dome's node material and its probe maker (webgpu/). */
export type SkyGpu = {
  dome: (u: { zenith: { value: THREE.Color }; horizon: { value: THREE.Color }; sunDir: { value: THREE.Vector3 }; sunTint: { value: THREE.Color }; night: { value: number } }) => THREE.Material;
  pmrem: () => { fromScene: (scene: THREE.Scene, sigma: number, near: number, far: number) => Probe; dispose: () => void };
};

/** `tint`: the colour the ground and water are multiplied by (life.ts). */
export function createSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer, fog: THREE.Fog, tint: THREE.Color, gpu?: SkyGpu) {
  const domeUniforms = {
    zenith: { value: DAY.zenith.clone() },
    horizon: { value: DAY.horizon.clone() },
    sunDir: { value: new THREE.Vector3() },
    moonDir: { value: new THREE.Vector3() },
    sunTint: { value: new THREE.Color() },
    night: { value: 0 },
  };
  const domeMaterial = gpu
    ? gpu.dome(domeUniforms)
    : new THREE.ShaderMaterial({
        uniforms: domeUniforms,
        vertexShader: DOME_VERTEX,
        fragmentShader: DOME_FRAGMENT,
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
        fog: false,
      });
  const domeGeometry = new THREE.SphereGeometry(1, 48, 24);
  const dome = new THREE.Mesh(domeGeometry, domeMaterial);
  // Drawn first, behind everything, wherever the camera is.
  dome.renderOrder = -1000;
  dome.frustumCulled = false;
  scene.add(dome);
  scene.background = null;

  // The light the models get.
  const hemi = new THREE.HemisphereLight("#fff6e6", "#6b5a44", 1.4);
  const sun = new THREE.DirectionalLight("#fff1d6", 1.6);
  const moon = new THREE.DirectionalLight("#9fb4e0", 0);
  scene.add(hemi, sun, sun.target, moon, moon.target);

  // The reflection probe: the sky alone, as the models' surroundings.
  const pmrem = gpu ? gpu.pmrem() : new THREE.PMREMGenerator(renderer);
  const probeScene = new THREE.Scene();
  const probeDome = new THREE.Mesh(domeGeometry, domeMaterial);
  probeDome.scale.setScalar(50);
  probeScene.add(probeDome);
  let probe: Probe | null = null;

  let hour = 15;
  let applied = { hour: NaN, night: NaN, overcast: NaN, gloom: NaN };

  const apply = () => {
    const sunDir = sunAt(hour);
    const e = sunDir.y;
    // 0 by day, 1 at night (sun well below the horizon), with the story's night.
    const dark = Math.max(1 - smooth(-0.18, 0.02, e), storyNight, storyGloom);
    // Golden around sunrise and sunset.
    const gold = (1 - smooth(0.05, 0.35, e)) * (1 - dark) * (1 - storyOvercast);
    const zenith = DAY.zenith.clone().lerp(GOLD.zenith, gold).lerp(OVERCAST.zenith, storyOvercast).lerp(NIGHT.zenith, dark);
    const horizon = DAY.horizon.clone().lerp(GOLD.horizon, gold).lerp(OVERCAST.horizon, storyOvercast).lerp(NIGHT.horizon, dark);
    domeUniforms.zenith.value.copy(zenith);
    domeUniforms.horizon.value.copy(horizon);
    domeUniforms.sunDir.value.copy(sunDir);
    const moonDir = new THREE.Vector3(-sunDir.x, Math.max(0.35, -sunDir.y), -sunDir.z * 0.5).normalize();
    domeUniforms.moonDir.value.copy(moonDir);
    domeUniforms.sunTint.value.setRGB(1, 0.92 - gold * 0.25, 0.8 - gold * 0.45).multiplyScalar(1 - storyOvercast);
    // Under the cloud cover, no stars or moon either.
    domeUniforms.night.value = dark * (1 - storyOvercast);
    fog.color.copy(horizon);

    // The ground and the water: tinted by the light of the hour.
    tint.copy(DAY.tint).lerp(GOLD.tint, gold).lerp(NIGHT.tint, dark);
    // Glints come from the sun by day, the moon by night.
    const lightDir = dark > 0.5 ? moonDir : sunDir;
    skyUniforms.sunDirection.value.copy(lightDir);
    skyUniforms.sunColor.value.setRGB(1, 0.95 - gold * 0.3, 0.85 - gold * 0.5).lerp(new THREE.Color(0.45, 0.5, 0.65), dark);
    skyUniforms.skyReflect.value.copy(horizon).lerp(zenith, 0.5);

    // The lights for the models.
    const day = 1 - dark;
    hemi.color.copy(horizon).lerp(new THREE.Color("#fff6e6"), 0.6 * day);
    hemi.groundColor.set("#6b5a44").multiplyScalar(0.3 + 0.7 * day);
    hemi.intensity = 0.35 + 1.05 * day;
    sun.position.copy(sunDir).multiplyScalar(10);
    sun.color.setRGB(1, 0.94 - gold * 0.25, 0.84 - gold * 0.4);
    sun.intensity = 1.6 * smooth(-0.04, 0.12, e) * day * (1 - 0.75 * storyOvercast);
    moon.position.copy(moonDir).multiplyScalar(10);
    moon.intensity = 0.45 * dark;

    // A new reflection only when the light has really changed.
    probe?.dispose();
    probe = pmrem.fromScene(probeScene, 0, 0.1, 100);
    scene.environment = probe.texture;
    applied = { hour, night: storyNight, overcast: storyOvercast, gloom: storyGloom };
  };

  return {
    /** The hour of the day, 0–24. */
    setHour(h: number) {
      hour = ((h % 24) + 24) % 24;
    },
    get hour() {
      return hour;
    },
    /** Each frame: follows the camera; returns true when the light changed. */
    update(camera: THREE.PerspectiveCamera) {
      dome.position.copy(camera.position);
      dome.scale.setScalar((camera.near + camera.far) / 2);
      if (
        Math.abs(hour - applied.hour) < 0.1 &&
        Math.abs(storyNight - applied.night) < 0.03 &&
        Math.abs(storyOvercast - applied.overcast) < 0.03 &&
        Math.abs(storyGloom - applied.gloom) < 0.03
      )
        return false;
      apply();
      return true;
    },
    dispose() {
      probe?.dispose();
      pmrem.dispose();
      domeGeometry.dispose();
      domeMaterial.dispose();
      scene.remove(dome, hemi, sun, sun.target, moon, moon.target);
    },
  };
}
