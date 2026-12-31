import assert from "node:assert/strict";
import test from "node:test";

const { MAX_AGE_MS, readQuien, readRosco, readTrivia, writeCheckpoint } = await import(new URL("../../src/app/checkpoint.ts", import.meta.url).href);

const NOW = 1_800_000_000_000;
const solo = { mode: "solo", names: ["Ana"], category: null };
const teams = { mode: "teams", names: ["Rojos", "Azules"], category: null };
const prizes = ["oveja", "lobo", "oso"].map((slug) => ({ slug, src: `/prizes/${slug}/01.webp` }));
const findPrize = (slug, src) => (["oveja", "lobo", "oso"].includes(slug) ? { slug, src, name: slug } : undefined);
const through = (state) => JSON.parse(JSON.stringify(state));

// Each game: today's content, a good state, and how to read it.
const questions = Array.from({ length: 6 }, (_, i) => ({ _id: `q${i}`, answers: ["a", "b", "c", "d"], correctAnswerIndex: 1, time: 60 }));
const definitions = {
  A: [{ word: "Adán", definition: "el primero" }, { word: "Abel", definition: "pastor" }],
  B: [{ word: "Belén", definition: "pueblo" }, { word: "Betel", definition: "lugar" }],
  C: [{ word: "Caín", definition: "labrador" }, { word: "Caná", definition: "bodas" }],
};
const characters = Array.from({ length: 10 }, (_, i) => ({ name: `Persona ${i}` }));

const trivia = (change = {}) => ({
  setup: solo,
  prizes,
  questions: ["q3", "q1", "q5", "q0"],
  index: 2,
  left: 31.4,
  teams: [{ name: "Ana", score: 450, streak: 2, correct: 2, answered: 2, used: ["fifty", "hint"] }],
  removed: [0, 3],
  hint: true,
  lifeline: null,
  ...change,
});
const triviaTeams = (change = {}) =>
  trivia({
    setup: teams,
    index: 3,
    left: null,
    removed: [],
    teams: [
      { name: "Rojos", score: 200, streak: 0, correct: 1, answered: 2, used: ["call"] },
      { name: "Azules", score: 0, streak: 0, correct: 0, answered: 1, used: [] },
    ],
    ...change,
  });
const wheel = (words, states) => words.map((word, i) => ({ letter: "ABC"[i], word, state: states[i] }));
const rosco = (change = {}) => ({
  setup: teams,
  prizes,
  wheels: [wheel(["Adán", "Belén", "Caín"], ["guessed", "failed", "guessed"]), wheel(["Abel", "Betel", "Caná"], ["guessed", "unanswered", "unanswered"])],
  finished: [{ timedOut: false, secondsLeft: 42.5 }],
  current: 2,
  left: 95.2,
  ...change,
});
const quien = (change = {}) => ({
  setup: teams,
  prizes,
  characters: characters.slice(1, 9).map((c) => c.name),
  outcomes: [{ winner: 1, points: 4 }, { winner: null, points: 0, wrong: 0 }],
  shown: 3,
  left: 9.1,
  peeked: true,
  checking: null,
  ...change,
});

const readers = {
  trivia: (text, now = NOW, all = questions) => readTrivia(text, now, { questions: all, secondsFor: (q) => q.time, findPrize }),
  rosco: (text, now = NOW, all = definitions) => readRosco(text, now, { definitions: all, seconds: 180, findPrize }),
  quien: (text, now = NOW, all = characters) => readQuien(text, now, { characters: all, perGame: 8, clues: 5, seconds: 15, findPrize }),
};
const good = { trivia: trivia(), rosco: rosco(), quien: quien() };
const read = (game, state, ...rest) => readers[game](writeCheckpoint(game, state, NOW), ...rest);

test("trivia comes back where it was", () => {
  const back = read("trivia", trivia());
  assert.deepEqual(back.questions.map((q) => q._id), ["q3", "q1", "q5", "q0"]);
  assert.equal(back.questions[0], questions[3]); // today's content, not a copy
  assert.deepEqual(through({ ...back, questions: null, prizes: null }), { ...trivia(), questions: null, prizes: null });
  assert.equal(read("trivia", triviaTeams()).teams[0].score, 200);
});

test("rosco comes back with each wheel, its marks and the rounds played", () => {
  const back = read("rosco", rosco());
  assert.equal(back.player, 1);
  assert.deepEqual(back.finished, [{ timedOut: false, secondsLeft: 42.5 }]);
  assert.deepEqual(back.wheels[1][2], { letter: "C", word: "Caná", definition: "bodas", state: "unanswered" });
  assert.equal(back.left, 95.2);
});

test("¿Quién soy? comes back at the clue, with the points given", () => {
  const back = read("quien", quien({ checking: 1 }));
  assert.equal(back.characters[2], characters[3]);
  assert.equal(back.outcomes.length, 2);
  assert.deepEqual([back.shown, back.left, back.peeked, back.checking], [3, 9.1, true, 1]);
});

test("a game with only its end left can be finished", () => {
  const all = trivia({ index: 4, left: null, removed: [], teams: [{ name: "Ana", score: 900, streak: 4, correct: 4, answered: 4, used: [] }] });
  assert.equal(read("trivia", all).index, 4);
  const outcomes = Array.from({ length: 8 }, () => ({ winner: 0, points: 5 }));
  assert.equal(read("quien", quien({ outcomes, shown: 1, left: null })).outcomes.length, 8);
});

test("twelve hours, by either side of the clock", () => {
  for (const game of Object.keys(readers)) {
    assert.ok(read(game, good[game], NOW + MAX_AGE_MS - 1));
    assert.equal(read(game, good[game], NOW + MAX_AGE_MS), null);
    assert.ok(read(game, good[game], NOW - 60_000));
    assert.equal(read(game, good[game], NOW - MAX_AGE_MS), null);
  }
});

test("nothing, not JSON, another version or another game: ignored", () => {
  for (const [game, reader] of Object.entries(readers)) {
    const text = writeCheckpoint(game, good[game], NOW);
    for (const bad of [null, "", "{", "null", "[]", "7", '{"version":1}', text.slice(0, -5), text.replace('"version":1', '"version":2')]) assert.equal(reader(bad), null, `${game}: ${bad}`);
    for (const other of Object.keys(readers)) if (other !== game) assert.equal(readers[other](text), null);
    assert.equal(reader(writeCheckpoint(game, {}, NOW)), null);
    // Any part missing or of another kind.
    for (const part of Object.keys(good[game])) {
      if (["hint", "peeked"].includes(part)) continue; // anything but true is no
      assert.equal(read(game, { ...good[game], [part]: undefined }) === null || part === "wrong", true, `${game} without ${part}`);
      assert.equal(read(game, { ...good[game], [part]: "x" }), null, `${game} with a strange ${part}`);
    }
  }
});

test("content that has changed: ignored", () => {
  assert.equal(read("trivia", trivia(), NOW, questions.filter((q) => q._id !== "q0")), null);
  assert.equal(read("trivia", trivia(), NOW, questions.map((q) => ({ ...q, correctAnswerIndex: 3 }))), null); // the 50/50 took it away
  assert.equal(read("rosco", rosco(), NOW, { ...definitions, B: [definitions.B[0]] }), null);
  assert.equal(read("rosco", rosco(), NOW, { ...definitions, D: [{ word: "David", definition: "rey" }] }), null); // a letter more on the wheel
  assert.equal(read("quien", quien(), NOW, characters.slice(2)), null);
  assert.equal(read("trivia", trivia({ prizes: [...prizes.slice(1), { slug: "dragón", src: "" }] })), null);
});

test("a game that doesn't add up: ignored", () => {
  const team = trivia().teams[0];
  for (const change of [
    { index: 3 }, // three questions behind, two answered
    { index: 1 },
    { left: 61 },
    { left: -1 },
    { removed: [1] },
    { removed: [0, 2, 3] },
    { questions: ["q3", "q3", "q5", "q0"] },
    { teams: [{ ...team, correct: 1 }] }, // alone, a wrong answer had ended it
    { teams: [{ ...team, used: ["joker"] }] },
    { teams: [{ ...team, score: 1.5 }] },
    { teams: [team, team] },
  ])
    assert.equal(read("trivia", trivia(change)), null, JSON.stringify(change));
  for (const change of [
    { current: 0 }, // marked already
    { current: 3 },
    { left: 181 },
    { finished: [] , current: 1 }, // the first wheel has nothing left to play
    { finished: [...rosco().finished, ...rosco().finished] },
    { wheels: [rosco().wheels[0]] },
  ])
    assert.equal(read("rosco", rosco(change)), null, JSON.stringify(change));
  for (const change of [
    { shown: 0 },
    { shown: 6 },
    { left: 16 },
    { checking: 2 },
    { outcomes: [{ winner: 2, points: 4 }] },
    { outcomes: [{ winner: 0, points: 6 }] },
    { outcomes: [{ winner: null, points: 3 }] },
    { outcomes: Array.from({ length: 9 }, () => ({ winner: 0, points: 1 })) },
  ])
    assert.equal(read("quien", quien(change)), null, JSON.stringify(change));
});
