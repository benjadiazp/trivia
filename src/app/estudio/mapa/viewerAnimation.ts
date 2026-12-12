// The clips played on the model workbench's copies (viewer.ts,
// /estudio/mapa/modelos), which draws with WebGL: a GLSL patch on the
// material. The map plays the same clips (animation.ts's texture and clocks)
// in webgpu/models.ts's node material.
import * as THREE from "three";
import { animTime, clipClock, type AnimData } from "./animation";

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
        // A copy's own clip: first row, frames (negative: looped), seconds, start on animClock (frames 0: none).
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
        // Played once and held at its last frame, or (negative frames) looped.
        mat4 animOnce() {
          float frames = abs(animPlay.y);
          bool loops = animPlay.y < 0.0;
          float last = frames - 1.0;
          // A loop runs on the free clock, a clip played once on the story's.
          float along = ((loops ? animTime : animClock) - animPlay.w) / animPlay.z;
          float f = loops ? fract(along) * frames : clamp(along, 0.0, 1.0) * last;
          float f0 = floor(f);
          mat4 m = animPose(int(animPlay.x + f0));
          #ifdef ANIM_SMOOTH
          float t = f - f0;
          if (t > 0.01) m = m * (1.0 - t) + animPose(int(animPlay.x + (loops ? mod(f0 + 1.0, frames) : min(f0 + 1.0, last)))) * t;
          #endif
          return m;
        }
        mat4 animMatrix() {
          if (animState.x < 0.5) return mat4(1.0);
          float w = animState.w;
          mat4 m;
          if (animPlay.y < -0.5 || (animPlay.y > 0.5 && animClock >= animPlay.w)) m = animOnce();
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
