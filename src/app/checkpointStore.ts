"use client";

import { writeCheckpoint } from "./checkpoint";
import type { GameName } from "./records";

// Where the checkpoints are kept: this browser's localStorage, one per game.
// A browser without it (or with it full) plays the same, only that nothing is
// offered after a reload: every error here is silent.
const key = (game: GameName) => `checkpoint-${game}`;

// The game being played now, and whether the host has just left it.
let playing: GameName | null = null;
let left = false;

export const storedCheckpoint = (game: GameName) => {
  try {
    return localStorage.getItem(key(game));
  } catch {
    return null;
  }
};

export const dropCheckpoint = (game: GameName) => {
  try {
    localStorage.removeItem(key(game));
  } catch {}
};

// `state`: null when there is nothing to go on with (the game has ended).
export const keepCheckpoint = (game: GameName, state: object | null) => {
  if (left && playing === game) return;
  if (!state) return dropCheckpoint(game);
  try {
    localStorage.setItem(key(game), writeCheckpoint(game, state, Date.now()));
  } catch {}
};

export const startPlaying = (game: GameName) => {
  playing = game;
  left = false;
  return () => {
    playing = null;
  };
};

// The host goes to another page with the bar at the top: the game is over on
// purpose. It stays on screen until the other page is here, and must not write
// itself down again meanwhile. (The browser's own "back" isn't this: a finger
// that slips on a tablet does it too, so the game is still offered.)
export const leaveGame = () => {
  if (!playing) return;
  left = true;
  dropCheckpoint(playing);
};
