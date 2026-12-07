"use client";

import { GameName } from "./records";

// What came up in recent games on this browser (trivia question ids, rosco
// words), oldest first, so the next game can prefer the rest. Nothing is ever
// excluded: when everything was played recently, the oldest come back first.
const MAX_REMEMBERED = 1000;
const key = (game: GameName) => `recently-played-${game}`;

const read = (game: GameName): string[] => {
  try {
    return JSON.parse(localStorage.getItem(key(game)) ?? "[]");
  } catch {
    return [];
  }
};

export const rememberPlayed = (game: GameName, ids: string[]) => {
  const played = new Set(ids);
  const list = [...read(game).filter((id) => !played.has(id)), ...ids];
  localStorage.setItem(key(game), JSON.stringify(list.slice(-MAX_REMEMBERED)));
};

// Shuffles the items, then puts never-played ones first and the rest from
// least to most recently played.
export const leastRecentFirst = <T,>(game: GameName, items: T[], idOf: (item: T) => string) => {
  const order = new Map(read(game).map((id, i) => [id, i]));
  return shuffle(items).sort((a, b) => (order.get(idOf(a)) ?? -1) - (order.get(idOf(b)) ?? -1));
};

export const shuffle = <T,>(items: T[]) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};
