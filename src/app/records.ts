"use client";

import { dropCheckpoint } from "./checkpointStore";

// Best scores, kept in this browser's localStorage.

export type GameName = "trivia" | "rosco" | "quien";

export type GameRecord = {
  name: string;
  score: number; // trivia and ¿Quién soy?: points · rosco: words guessed
  detail: string; // short description shown in the table, e.g. "12 de 15"
  tieBreak?: number; // higher is better (rosco: seconds left)
  date: string; // ISO date
};

const MAX_RECORDS = 5;
const key = (game: GameName) => `records-${game}`;

const compare = (a: GameRecord, b: GameRecord) =>
  b.score - a.score || (b.tieBreak ?? 0) - (a.tieBreak ?? 0);

export const getRecords = (game: GameName): GameRecord[] => {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(key(game)) ?? "[]");
  } catch {
    return [];
  }
};

// Adds a result, when a game ends. Returns its position in the table (0 = best) or -1 if it
// didn't make the top 5.
export const addRecord = (
  game: GameName,
  record: Omit<GameRecord, "date">
): number => {
  // First: a game whose result is saved can't be gone on with, or it would be
  // saved twice.
  dropCheckpoint(game);
  const entry = { ...record, date: new Date().toISOString() };
  const records = [...getRecords(game), entry].sort(compare);
  const position = records.indexOf(entry);
  localStorage.setItem(key(game), JSON.stringify(records.slice(0, MAX_RECORDS)));
  return position < MAX_RECORDS ? position : -1;
};
