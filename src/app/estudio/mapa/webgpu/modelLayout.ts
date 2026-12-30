// Storage layout shared by the culling passes, vertex shaders and CPU
// readback. A slot is a list of copies, not a single draw: a model with
// several parts draws the same slot once per part.

import type * as THREE from "three/webgpu";
import { BUDGET } from "../memory";
import { MODELS, LEVELS, type ModelInstance } from "../models";
import type { N } from "./common";
import type { AnimData } from "../animation";

export type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 };
// One draw: a part of a model at a level, drawn from that level's list.
// `seen`: when the GPU last drew copies with it (read back), in seconds.
/** `ready`: its shader is built (drawn before that, it was built inside the frame). */
export type Draw = { mesh: THREE.Mesh; counter: number; tris: number; seen: number; ready: boolean };
export type Level = { parts: Part[]; draws: Draw[]; anim?: AnimData; texture?: THREE.DataTexture };

export const MAX_MODELS = 1024;
export const MAX_DRAWS = 8192;

export type WarmModel = (object: THREE.Object3D, into?: { target: THREE.RenderTarget; camera: THREE.Camera; scene: THREE.Scene }, turn?: number | (() => number)) => Promise<unknown>;
export type ModelVertex = { pos: N; scale: N; tilt: N; anim: N; play: N; list: N };

export const L = LEVELS.length;
// The lists per model: the levels, then the cards (CARD), then the stand-ins (STAND).
export const CARD = L;
export const STAND = L + 1;
// Smooth levels (package 6): a copy within BAND of the way below a level's
// limit is drawn by that level and by the next (or its card) at once, each
// on a dithered share of the pixels, the same pattern for both and
// complementary, so one dissolves into the other as the copy goes through
// the band instead of popping at the limit. Those copies go into the fade
// draws (slot FADE + level), a second draw of each part whose material
// discards the pixels not its own: the plain draws keep no discard (it
// costs Apple's GPUs their hidden-surface removal). A list entry carries,
// above the copy's index, how far through the band it is (7 bits, 0: not
// fading) and whether this draw is the nearer level or the farther one.
export const FADE = L + 2;
export const VIEW_LISTS = FADE + L;
// With shadow maps (shadows.ts), more lists per model: per cascade, the
// copies whose shadow falls in that cascade's map, by the level that casts.
// Cascade c casts with level c or a lighter one (its texels are larger than
// what the finer levels add), so it has the lists of levels c to L - 1.
export const CAST_CASCADES = 3;
export const CAST_FROM = Array.from({ length: CAST_CASCADES }, (_, c) => VIEW_LISTS + c * L - (c * (c - 1)) / 2);
export const CAST_LISTS = CAST_FROM[CAST_CASCADES - 1] + L - (CAST_CASCADES - 1) - VIEW_LISTS;
export const BAND = 0.1;
// How far ahead of a level's limit it is asked for (its distance times this).
export const PREFETCH = BUDGET.tier === "low" ? 1.25 : 1.5;
export const ENTRY = 0xffffff;
// ?fundido=0: the levels switch at their limits as before (to compare).
export const FADES = typeof location === "undefined" || new URLSearchParams(location.search).get("fundido") !== "0";
// What the GPU asks for, per model: each level, then its card (slot L),
// then each level's fade draw shown (L + 1 + level; FADE), then (with
// shadow maps) each cast list a copy is about to come into.
export const WANTS = 2 * L + 1;
// In the loaded mask: the model's card draw is shown (a copy fades into it only then).
export const CARD_SHOWN = VIEW_LISTS;
// In the loaded mask too: the model is the date palm, whose levels end nearer (models.ts PALM_LEVELS, PALM_CARDS).
export const PALM = 1 << (CARD_SHOWN + 1);
// And there, a bit a level: its draws are shown in this frame (a copy changes level only into those).
export const LEVEL_SHOWN = CARD_SHOWN + 2;
// And a bit a cast list (from VIEW_LISTS on), the same for the shadow maps' draws.
export const CAST_SHOWN = LEVEL_SHOWN + L;
export const REFLECTS = 1 << (CAST_SHOWN + CAST_LISTS);
// And last: an olive or a vine, whose middle level ends nearer (models.ts LEAFY).
export const LEAVES = 1 << (CAST_SHOWN + CAST_LISTS + 1);
// What the GPU asks of a level (bits): its file, and its draws shown.
export const ASK_LOAD = 1;
export const ASK_SHOW = 2;
// A spare bit on level zero. A distant stand-in can appear only
// in a reflection and shouldn't wake the full-detail model.
export const ASK_STAND = 4;
// A copy's flags (info.w).
export const SHOWN = 1;
export const PLAIN = 2;
export const CLIP = 4;
export const RIDE = 8;
export const flagsOf = (inst: ModelInstance) =>
  (inst.visible === false ? 0 : SHOWN) | (inst.stretch && !inst.varied ? 0 : PLAIN) | (inst.clip && MODELS[inst.model].anim ? CLIP : 0) | (inst.ride ? RIDE : 0);

// Per draw of a model's part: its transform (rows 0-3), inverse (4-7),
// normal matrix (8-10, padded), then list start, where its kind's rows are
// (kindRow) and 1 for smooth poses between frames (row 12).
export const DRAW_ROWS = 13;
export const IK_SLOTS = 96;
// Per slot: 10 groups × 3 rows, then two rows of measures (?depurar).
export const IK_GROUPS = 10;
export const IK_ROWS = IK_GROUPS * 3 + 2;
