// The checkpoint of a game being played: what it takes to go on with it after
// a reload or a crash. No React and no storage here, so it can be tested on
// its own (scripts/test-games/checkpoint.test.mjs): checkpointStore.ts keeps
// it, useCheckpoint.ts writes it as the game is played.
//
// It holds what is already counted and the place of the next thing to play,
// never an answer on screen: a question, letter or character already judged
// is behind that place, so it can't be judged (nor give points) again.
//
// Questions, words and characters are saved by id and looked up in today's
// content. If anything doesn't fit (an id that is gone, a number out of
// place) the whole checkpoint is worth nothing and reading it gives null.

const VERSION = 1; // of the shapes below: another one is ignored
export const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export type Setup = { mode: "solo" | "teams"; names: string[]; category: string | null };
type SavedPrize = { slug: string; src: string };
type FindPrize<P> = (slug: string, src: string) => P | undefined;

// Each lifeline can be used once per game (per team).
const LIFELINES = ["hint", "call", "audience", "fifty"] as const;
export type Lifeline = (typeof LIFELINES)[number];
export type TriviaTeam = {
  name: string;
  score: number;
  streak: number;
  correct: number;
  answered: number;
  used: Lifeline[];
};

export type TriviaState = {
  setup: Setup;
  prizes: SavedPrize[];
  questions: string[]; // ids, in order
  index: number; // the question to play; as many as there are: all answered, the end not seen
  left: number | null; // seconds; null: the question hasn't started
  teams: TriviaTeam[];
  removed: number[]; // by 50/50, on this question
  hint: boolean; // this question's hint is on screen
  lifeline: "call" | "audience" | null; // cut half way: it starts again
};

type WordState = "guessed" | "failed" | "unanswered";
export type RoscoState = {
  setup: Setup;
  prizes: SavedPrize[];
  wheels: { letter: string; word: string; state: WordState }[][]; // one per player
  finished: { timedOut: boolean; secondsLeft: number }[]; // the rounds before this one
  current: number; // the letter to play
  left: number; // seconds
};

export type QuienOutcome = {
  winner: number | null; // null: nobody
  points: number;
  wrong?: number; // who answered wrong, if someone did
};
export type QuienState = {
  setup: Setup;
  prizes: SavedPrize[];
  characters: string[]; // names, in order
  outcomes: QuienOutcome[]; // the character to play comes after these
  shown: number; // clues on screen
  left: number | null; // seconds; null: the clue's countdown hasn't started
  peeked: boolean; // the host knows this answer
  checking: number | null; // who said "¡Ya lo sé!" and hasn't been judged
};

export const writeCheckpoint = (game: string, state: object, now: number) =>
  JSON.stringify({ version: VERSION, game, savedAt: now, state });

// The state as it was saved, not yet checked against the content.
const open = (text: string | null, game: string, now: number): any => {
  if (!text) return null;
  const saved = JSON.parse(text);
  if (saved?.version !== VERSION || saved.game !== game) return null;
  // Either way: a device that starts with its clock behind is put right later.
  if (typeof saved.savedAt !== "number" || !(Math.abs(now - saved.savedAt) < MAX_AGE_MS)) return null;
  return saved.state;
};

// Reading is a list of checks; the first that fails ends it.
class Unfit extends Error {}
const check = (fits: unknown) => {
  if (!fits) throw new Unfit();
};
const reader =
  <Args extends unknown[], T>(game: string, build: (state: any, ...args: Args) => T) =>
  (text: string | null, now: number, ...args: Args): T | null => {
    try {
      const state = open(text, game, now);
      return state ? build(state, ...args) : null;
    } catch {
      return null;
    }
  };

const isCount = (n: unknown, max = Number.MAX_SAFE_INTEGER): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
const isSeconds = (n: unknown, max: number): n is number => typeof n === "number" && n >= 0 && n <= max;

const setupFrom = ({ mode, names, category }: Setup): Setup => {
  check(mode === "solo" || mode === "teams");
  check(names.length === (mode === "solo" ? 1 : 2) && names.every((name) => typeof name === "string" && name));
  check(category === null || typeof category === "string");
  return { mode, names, category };
};

const prizesFrom = <P>(saved: SavedPrize[], find: FindPrize<P>): P[] => {
  check(saved.length === 3);
  return saved.map(({ slug, src }) => {
    const prize = find(slug, src);
    check(prize);
    return prize as P;
  });
};

const allDifferent = (ids: string[]) => new Set(ids).size === ids.length;

export const readTrivia = reader(
  "trivia",
  <Q extends { _id: string; answers: string[]; correctAnswerIndex: number }, P>(
    state: TriviaState,
    { questions: all, secondsFor, findPrize }: { questions: Q[]; secondsFor: (question: Q) => number; findPrize: FindPrize<P> }
  ) => {
    const setup = setupFrom(state.setup);
    const byId = new Map(all.map((question) => [question._id, question]));
    const questions = state.questions.map((id) => byId.get(id)!);
    check(questions.length > 0 && questions.every(Boolean) && allDifferent(state.questions));

    const { index, left, removed, hint, lifeline } = state;
    check(isCount(index, questions.length));
    const teams = state.teams.map(({ name, score, streak, correct, answered, used }) => {
      check(isCount(score) && isCount(answered) && isCount(correct, answered) && isCount(streak, correct));
      check(used.every((lifelineUsed) => LIFELINES.includes(lifelineUsed)));
      return { name, score, streak, correct, answered, used };
    });
    check(teams.length === setup.names.length && teams.every((team, i) => team.name === setup.names[i]));
    // Every question before this one was answered once.
    check(teams.reduce((sum, team) => sum + team.answered, 0) === index);
    // Alone, a wrong answer ends the game.
    check(setup.mode === "teams" || teams[0].correct === index);

    const question = questions[index];
    check(lifeline === null || lifeline === "call" || lifeline === "audience");
    if (question) {
      check(left === null || isSeconds(left, secondsFor(question)));
      check(removed.every((i) => isCount(i, question.answers.length - 1) && i !== question.correctAnswerIndex));
      check(removed.length <= question.answers.length - 2);
    }
    return { setup, prizes: prizesFrom(state.prizes, findPrize), questions, index, left, teams, removed, hint: hint === true, lifeline };
  }
);

export const readRosco = reader(
  "rosco",
  <P>(
    state: RoscoState,
    {
      definitions,
      seconds,
      findPrize,
    }: { definitions: Record<string, { word: string; definition: string }[]>; seconds: number; findPrize: FindPrize<P> }
  ) => {
    const setup = setupFrom(state.setup);
    // The wheel of today: the prizes and the spoken score follow its letters.
    const letters = Object.keys(definitions);
    const wheels = state.wheels.map((wheel) => {
      check(wheel.length === letters.length);
      return wheel.map(({ letter, word, state: result }, i) => {
        const found = definitions[letters[i]].find((option) => option.word === word);
        check(letter === letters[i] && found);
        check(result === "guessed" || result === "failed" || result === "unanswered");
        return { letter, word, definition: found!.definition, state: result };
      });
    });
    check(wheels.length === setup.names.length);

    const { current, left } = state;
    const player = state.finished.length;
    check(player < wheels.length);
    const finished = state.finished.map(({ timedOut, secondsLeft }) => {
      check(typeof timedOut === "boolean" && isSeconds(secondsLeft, seconds));
      return { timedOut, secondsLeft };
    });
    check(isCount(current) && wheels[player][current]?.state === "unanswered" && isSeconds(left, seconds));
    return { setup, prizes: prizesFrom(state.prizes, findPrize), wheels, finished, player, current, left };
  }
);

export const readQuien = reader(
  "quien",
  <C extends { name: string }, P>(
    state: QuienState,
    {
      characters: all,
      perGame,
      clues,
      seconds,
      findPrize,
    }: { characters: C[]; perGame: number; clues: number; seconds: number; findPrize: FindPrize<P> }
  ) => {
    const setup = setupFrom(state.setup);
    const byName = new Map(all.map((character) => [character.name, character]));
    const characters = state.characters.map((name) => byName.get(name)!);
    // The points and the spoken score are for this many.
    check(characters.length === perGame && characters.every(Boolean) && allDifferent(state.characters));

    const isPlayer = (n: unknown) => isCount(n, setup.names.length - 1);
    const outcomes = state.outcomes.map(({ winner, points, wrong }) => {
      check(winner === null ? points === 0 : isPlayer(winner) && isCount(points, clues) && points > 0);
      check(wrong === undefined || isPlayer(wrong));
      return { winner, points, wrong };
    });
    check(outcomes.length <= perGame);
    const { shown, left, peeked, checking } = state;
    check(isCount(shown, clues) && shown > 0 && (left === null || isSeconds(left, seconds)));
    check(checking === null || isPlayer(checking));
    return { setup, prizes: prizesFrom(state.prizes, findPrize), characters, outcomes, shown, left, peeked: peeked === true, checking };
  }
);
