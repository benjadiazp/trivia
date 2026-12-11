// People that walk: a model rigged and animated by Meshy has its clips (walk,
// idle) baked into a small texture of bone matrices (scripts/models/
// blender-anim.py): a row per frame, three texels per bone. Its levels of
// detail keep the 4 bones and weights of each vertex, and the instanced
// shader moves every vertex by them, for the frame each copy is at. So a
// crowd of hundreds walks for one draw call per model and level, with no
// skeleton on the CPU.
//
// Each copy carries its own state (one vec4 per instance): whether it is
// animated at all, where it is in its walk, its own offset in the idle loop
// (so a crowd doesn't breathe in step) and how much it walks rather than
// stands. The walk advances with the distance actually covered, so the feet
// don't slide whatever the pace; the idle plays by the clock.
//
// A copy can also play one clip once (a soldier falling in a battle): a
// second vec4 per instance, `animPlay`, holds the clip's first row, frames
// and seconds, and when it starts on the story's clock (`clipClock`). Before
// that the copy walks or stands as usual; after it, the clip plays and holds
// its last frame. It is a pure function of the clock, so a story scrubbed
// backward stands its fallen up again.
import * as THREE from "three";

/** `once`: baked with its last frame, played a single time and held (a fall). */
export type Clip = { start: number; frames: number; seconds: number; stride: number; once?: boolean };
export type AnimData = { file: string; bones: number; fps: number; clips: Record<string, Clip> };

/** The clock of every idle loop (seconds). */
export const animTime = { value: 0 };
/** The story's clock (seconds into the step playing), which per-copy clips start on. */
export const clipClock = { value: 0 };

// The one array clipState writes into: it runs per moving copy per frame,
// and a new array each time was garbage the phones then had to collect.
const clipScratch: [number, number, number, number] = [0, 0, 1, 0];

/**
 * A copy's own clip, as the `animPlay` attribute holds it: first row, frames,
 * seconds, start (frames 0: none). The array is shared and overwritten by the
 * next call: read or copy it at once.
 */
export function clipState(anim: AnimData | undefined, clip: { name: string; start: number } | undefined): readonly [number, number, number, number] {
  const c = clip && anim?.clips[clip.name];
  const o = clipScratch;
  if (c) {
    o[0] = c.start;
    o[1] = c.frames;
    o[2] = c.seconds;
    o[3] = clip.start;
  } else {
    o[0] = 0;
    o[1] = 0;
    o[2] = 1;
    o[3] = 0;
  }
  return o;
}

const textures = new Map<string, Promise<THREE.DataTexture | null>>();

/** The model's clips as a texture of half floats (loaded once). */
export function animTexture(anim: AnimData) {
  let p = textures.get(anim.file);
  if (!p) {
    const rows = Object.values(anim.clips).reduce((n, c) => Math.max(n, c.start + c.frames), 0);
    p = fetch(anim.file)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
      .then((buffer) => {
        const texture = new THREE.DataTexture(new Uint16Array(buffer), anim.bones * 3, rows, THREE.RGBAFormat, THREE.HalfFloatType);
        texture.minFilter = texture.magFilter = THREE.NearestFilter;
        texture.generateMipmaps = false;
        texture.needsUpdate = true;
        return texture;
      })
      // Without its clips the model still stands, as before.
      .catch(() => null);
    textures.set(anim.file, p);
  }
  return p;
}

/**
 * Makes a level's material play the clips on instanced copies. `local` is
 * the part's own transform in the file (its quantization): the bone
 * matrices work in the model's metres. Only the nearest level blends
 * between frames; further away a step of 1/30 s can't be seen.
 * Outside an InstancedMesh (the impostor bake) the shader is untouched, so
 * the cards show the model at rest.
 * Returns the uniforms: the model workbench (viewer.ts) points `animWalk`
 * at any clip (a fall) and drives the idle by its own clock.
 */
export function animateMaterial(material: THREE.Material, texture: THREE.DataTexture, anim: AnimData, local: THREE.Matrix4, smooth: boolean, time = animTime, clock = clipClock) {
  const walk = anim.clips.walk;
  const idle = anim.clips.idle ?? walk;
  const uniforms = {
    animTex: { value: texture },
    animTime: time,
    animClock: clock,
    animWalk: { value: new THREE.Vector2(walk.start, walk.frames) },
    animIdle: { value: new THREE.Vector3(idle.start, idle.frames, idle.seconds) },
    animLocal: { value: local.clone() },
    animLocalInverse: { value: local.clone().invert() },
  };
  material.defines = { ...material.defines, ANIMATED: "", ...(smooth ? { ANIM_SMOOTH: "" } : {}) };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        #if defined(USE_INSTANCING) && defined(ANIMATED)
        uniform highp sampler2D animTex;
        uniform float animTime;
        uniform float animClock;
        uniform vec2 animWalk; // first row, frames
        uniform vec3 animIdle; // first row, frames, seconds
        uniform mat4 animLocal;
        uniform mat4 animLocalInverse;
        attribute vec4 skinIndex;
        attribute vec4 skinWeight;
        // x: animated (0 = at rest), y: walk phase, z: idle offset, w: walking (0-1).
        attribute vec4 animState;
        // A clip played once: first row, frames, seconds, start on animClock (frames 0: none).
        attribute vec4 animPlay;
        mat4 animBone(float bone, int row) {
          int x = int(bone + 0.5) * 3;
          vec4 a = texelFetch(animTex, ivec2(x, row), 0);
          vec4 b = texelFetch(animTex, ivec2(x + 1, row), 0);
          vec4 c = texelFetch(animTex, ivec2(x + 2, row), 0);
          return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
        }
        mat4 animPose(int row) {
          return skinWeight.x * animBone(skinIndex.x, row) + skinWeight.y * animBone(skinIndex.y, row)
            + skinWeight.z * animBone(skinIndex.z, row) + skinWeight.w * animBone(skinIndex.w, row);
        }
        mat4 animClip(float phase, vec2 clip) {
          float f = fract(phase) * clip.y;
          float f0 = floor(f);
          mat4 m = animPose(int(clip.x + f0));
          #ifdef ANIM_SMOOTH
          float t = f - f0;
          if (t > 0.01) m = m * (1.0 - t) + animPose(int(clip.x + mod(f0 + 1.0, clip.y))) * t;
          #endif
          return m;
        }
        // Played once and held at its last frame.
        mat4 animOnce() {
          float last = animPlay.y - 1.0;
          float f = clamp((animClock - animPlay.w) / animPlay.z, 0.0, 1.0) * last;
          float f0 = floor(f);
          mat4 m = animPose(int(animPlay.x + f0));
          #ifdef ANIM_SMOOTH
          float t = f - f0;
          if (t > 0.01) m = m * (1.0 - t) + animPose(int(animPlay.x + min(f0 + 1.0, last))) * t;
          #endif
          return m;
        }
        mat4 animMatrix() {
          if (animState.x < 0.5) return mat4(1.0);
          float w = animState.w;
          mat4 m;
          if (animPlay.y > 0.5 && animClock >= animPlay.w) m = animOnce();
          // Only while starting or stopping are both clips read.
          else if (w > 0.99) m = animClip(animState.y, animWalk);
          else {
            m = animClip(animTime / animIdle.z + animState.z, animIdle.xy);
            if (w > 0.01) m = m * (1.0 - w) + animClip(animState.y, animWalk) * w;
          }
          return animLocalInverse * m * animLocal;
        }
        #endif`
      )
      .replace(
        "void main() {",
        `void main() {
        #if defined(USE_INSTANCING) && defined(ANIMATED)
        mat4 animM = animMatrix();
        #endif`
      )
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
        #if defined(USE_INSTANCING) && defined(ANIMATED)
        objectNormal = mat3(animM) * objectNormal;
        #ifdef USE_TANGENT
        objectTangent = mat3(animM) * objectTangent;
        #endif
        #endif`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #if defined(USE_INSTANCING) && defined(ANIMATED)
        transformed = (animM * vec4(transformed, 1.0)).xyz;
        #endif`
      );
  };
  return uniforms;
}

/** A copy's gait: where it was, how far into its walk, how much it walks. */
type Gait = { x: number; z: number; t: number; phase: number; idle: number; walking: number };
const gaits = new WeakMap<object, Gait>();

/**
 * Moves a copy's gait on to `now` (seconds) from how far it went since:
 * the walk's phase by distance over the stride, walking or standing by its
 * speed. Called once per frame per drawn copy (again within the same frame
 * changes nothing). A copy unseen for a while takes no step when it comes
 * back.
 */
export function gaitOf(key: object, x: number, z: number, metresPerUnit: number, stride: number, now: number) {
  let g = gaits.get(key);
  if (!g) {
    g = { x, z, t: now, phase: Math.random(), idle: Math.random(), walking: 0 };
    gaits.set(key, g);
    return g;
  }
  const dt = now - g.t;
  if (dt <= 0) return g;
  const metres = Math.hypot(x - g.x, z - g.z) * metresPerUnit;
  g.x = x;
  g.z = z;
  g.t = now;
  if (dt > 0.5) return g;
  // A story's people cross the map faster than anyone walks (and a seek
  // jumps them): the legs then keep a brisk natural cadence instead of
  // whirling.
  g.phase = (g.phase + Math.min(metres / stride, dt * 1.6)) % 1;
  // Walking above a slow shuffle; eased so starting and stopping blend.
  const target = metres / dt > 0.2 ? 1 : 0;
  g.walking += (target - g.walking) * Math.min(1, dt * 5);
  if (Math.abs(target - g.walking) < 0.01) g.walking = target;
  return g;
}
