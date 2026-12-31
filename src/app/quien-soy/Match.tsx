"use client";

import { memo, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { EyeIcon, PauseIcon, PlayIcon, SpeakerWaveIcon } from "@heroicons/react/24/solid";
import { CLUES_PER_CHARACTER, Character } from "@/data/characters";
import { Prize as PrizeType, PrizeTier, findPrize, pickPrize } from "@/data/prizes";
import GameSetup, { SetupResult } from "../GameSetup";
import SpeechControls from "../SpeechControls";
import Prize from "../trivia/Prize";
import TeamsFinale from "../trivia/TeamsFinale";
import { NewRecordBadge } from "../trivia/EndActions";
import KeyboardHint from "../ui/KeyboardHint";
import Button from "../ui/Button";
import { fadeUp, popIn, slam, springPop, springSoft, stagger } from "../ui/motion";
import { celebrateCorrect } from "../celebrate";
import { playSfx, unlockSfx, useTensionMusic } from "../sfx";
import { QuienOutcome as Outcome, QuienState, readQuien } from "../checkpoint";
import { storedCheckpoint } from "../checkpointStore";
import createCountdown, { Countdown } from "../countdown";
import useCheckpoint from "../useCheckpoint";
import useCountdown from "../useCountdown";
import usePauseWhenHidden from "../usePauseWhenHidden";
import { addRecord } from "../records";
import { leastRecentFirst, rememberPlayed } from "../recentlyPlayed";
import useKeyboard from "../useKeyboard";
import useSpeech from "../useSpeech";
import {
  TIE,
  prizeToSpeech,
  quienScoreToSpeech,
  randomReaction,
  rating,
  revealToSpeech,
  winnerToSpeech,
} from "../spokenText.mjs";

// A game is 8 characters. Guessing on the first clue is worth 5 points, on
// the last one 1 point. scripts/generate-voice.mjs records the score lines
// for this maximum (QUIEN_MAX_POINTS): change both together.
const CHARACTERS_PER_GAME = 8;
const MAX_POINTS = CHARACTERS_PER_GAME * CLUES_PER_CHARACTER;
const pointsFor = (cluesShown: number) => CLUES_PER_CHARACTER - cluesShown + 1;

// Each clue's countdown starts once it has been read aloud. When it runs out
// the next clue appears (one point less); after the last one, the answer.
const CLUE_SECONDS = 15;
// If the voice never reports the end of a reading (a browser voice that
// hangs), the countdown starts anyway after this long.
const READING_TIMEOUT_MS = 12000;

// Solo prizes, like the other games: one animal per level.
const PRIZE_LEVELS = [0.4, 0.6, 0.8].map((share) => Math.round(MAX_POINTS * share));
const prizeFor = (points: number, prizes: PrizeType[]) => {
  const reached = PRIZE_LEVELS.filter((level) => points >= level).length;
  return reached > 0 ? prizes[reached - 1] : null;
};

// Characters not played recently come first.
const pickCharacters = (characters: Character[]) =>
  leastRecentFirst("quien", characters, (c) => c.name).slice(0, CHARACTERS_PER_GAME);

// Both teams play the same characters: whoever guesses first gets the points.
// Everyone sees the same screen, so the answer is never on it while playing.
// Two ways for the host to judge:
// - "Ver respuesta": the players look away, the host sees the name, hides it
//   and the clock continues. Then the host marks answers right or wrong, and
//   a wrong answer lets the players keep guessing.
// - Without looking, "¡Ya lo sé!": the clock stops and the answer shows, and
//   the host marks whether it matched. A wrong answer ends the character.

// A game cut by a reload or a crash, to go on with (null: nothing usable).
const readSaved = (characters: Character[]) =>
  readQuien(storedCheckpoint("quien"), Date.now(), {
    characters,
    perGame: CHARACTERS_PER_GAME,
    clues: CLUES_PER_CHARACTER,
    seconds: CLUE_SECONDS,
    findPrize,
  });
type Resume = NonNullable<ReturnType<typeof readSaved>>;

const TEAM_LOOKS = [
  { variant: "primary", chip: "bg-violet-500 text-white", edge: "#6d28d9" },
  { variant: "sun", chip: "bg-amber-300 text-amber-950", edge: "#d97706" },
] as const;

export default function Match({ characters }: { characters: Character[] }) {
  const [setup, setSetup] = useState<SetupResult | null>(null);
  const [round, setRound] = useState(0);
  const [resume, setResume] = useState<Resume | null>(null);
  const speech = useSpeech("quien");

  const start = (result: SetupResult, saved: Resume | null) => {
    speech.unlock();
    unlockSfx();
    playSfx("start");
    setResume(saved);
    setSetup(result);
  };

  if (!setup) {
    return (
      <>
        <SpeechControls
          enabled={speech.enabled}
          supported={speech.supported}
          onToggle={() => speech.setEnabled(!speech.enabled)}
        />
        <GameSetup
          game="quien"
          title="¿Quién soy?"
          subtitle={`${CHARACTERS_PER_GAME} personajes · ${CLUES_PER_CHARACTER} pistas cada uno`}
          modeDescriptions={{
            solo: "Adivina el personaje con la menor cantidad de pistas: con la primera vale 5 puntos, con la última 1.",
            teams: "Los dos equipos escuchan las mismas pistas. El primero que acierta se lleva los puntos.",
          }}
          findSaved={() => {
            const saved = readSaved(characters);
            if (!saved) return null;
            const { setup, outcomes } = saved;
            const next = outcomes.length + 1;
            return {
              place: `${setup.names.join(" y ")} · ${next <= CHARACTERS_PER_GAME ? `Personaje ${next} de ${CHARACTERS_PER_GAME}` : "Falta ver el final"}`,
              resume: () => start(setup, saved),
            };
          }}
          onStart={(result) => start(result, null)}
        />
      </>
    );
  }

  return (
    <QuienGame
      key={round}
      setup={setup}
      resume={resume}
      characters={resume?.characters ?? pickCharacters(characters)}
      onPlayAgain={() => {
        playSfx("start");
        setResume(null);
        setRound((r) => r + 1);
      }}
      onChangeSetup={() => setSetup(null)}
    />
  );
}

function QuienGame({
  setup,
  resume,
  characters: initialCharacters,
  onPlayAgain,
  onChangeSetup,
}: {
  setup: SetupResult;
  resume: Resume | null; // comes back paused
  characters: Character[];
  onPlayAgain: () => void;
  onChangeSetup: () => void;
}) {
  const [characters] = useState(initialCharacters);
  // Every character was judged, but the result wasn't seen.
  const onlyEndLeft = resume?.outcomes.length === characters.length;
  const [index, setIndex] = useState(onlyEndLeft ? characters.length - 1 : (resume?.outcomes.length ?? 0));
  const [shown, setShown] = useState(resume?.shown ?? 1); // clues on screen
  const [started, setStarted] = useState(resume?.left != null); // this clue's countdown
  const [clock, setClock] = useState(() => createCountdown(resume?.left ?? CLUE_SECONDS)); // one per clue
  // Somebody was answering: that comes back as it was, its clock stopped and
  // the answer not shown yet. Anything else comes back paused.
  const [paused, setPaused] = useState(resume !== null && !onlyEndLeft && resume.checking === null);
  const [checking, setChecking] = useState<number | null>(resume?.checking ?? null); // who is answering
  const [answerShown, setAnswerShown] = useState(false); // after "¡Ya lo sé!"
  const [peeking, setPeeking] = useState(false); // the host is looking at the answer
  const [peeked, setPeeked] = useState(resume?.peeked ?? false); // the host knows this answer
  const [outcomes, setOutcomes] = useState<Outcome[]>(resume?.outcomes ?? []);
  const [finished, setFinished] = useState(onlyEndLeft);
  const [recordPosition, setRecordPosition] = useState(-1);
  const [prizes] = useState<PrizeType[]>(() => resume?.prizes ?? ([1, 2, 3] as PrizeTier[]).map(pickPrize));
  const [showPrize, setShowPrize] = useState(false);
  const speech = useSpeech("quien");
  const { speak, preload } = speech;

  const teamsMode = setup.mode === "teams";
  const character = characters[index];
  const outcome = outcomes[index]; // set once the character is revealed
  const revealed = outcome !== undefined;
  const isLast = index === characters.length - 1;
  const scores = setup.names.map((_, player) =>
    outcomes.reduce((sum, o) => sum + (o.winner === player ? o.points : 0), 0)
  );
  const soloPoints = scores[0];
  const wonPrize = !teamsMode && finished ? prizeFor(soloPoints, prizes) : null;
  const inPlay = !revealed && !finished;
  const isChecking = checking !== null;
  const halted = paused || isChecking || peeking;
  const running = inPlay && started && !halted;

  useTensionMusic(inPlay && !halted, shown === CLUES_PER_CHARACTER);

  // Remembered as soon as the game starts, so the next one picks others; and
  // every clue is downloaded ahead of time.
  useEffect(() => {
    rememberPlayed("quien", characters.map((c) => c.name));
    preload(characters.flatMap((c) => [...c.clues.map((clue) => clue.text), revealToSpeech(c.name)]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characters]);

  // Read the current clue; its countdown starts when the reading ends.
  const startCountdown = () => setStarted(true);
  const readClue = () => speak(character.clues[shown - 1].text, startCountdown);

  // Read each new clue as it appears (one that comes back, when it goes on).
  useEffect(() => {
    if (inPlay && !halted) readClue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, shown]);
  // Only while it is being read: a pause cuts the reading off, and resuming
  // reads the clue again before its countdown.
  const reading = inPlay && !started && !halted;
  useEffect(() => {
    if (!reading) return;
    const fallback = setTimeout(startCountdown, READING_TIMEOUT_MS);
    return () => clearTimeout(fallback);
  }, [index, shown, reading]);

  // The end of a character: the host judged the answer, or time ran out.
  const conclude = (winner: number | null, wrong?: number) => {
    const points = winner === null ? 0 : pointsFor(shown);
    // After "¡Ya lo sé!" the name was already announced: don't repeat it.
    const named = isChecking && answerShown;
    setChecking(null);
    setOutcomes((all) => [...all, { winner, points, wrong }]);
    if (winner === null) {
      playSfx("wrong");
      if (!named) speak(revealToSpeech(character.name));
    } else {
      playSfx("correct");
      celebrateCorrect();
      speak(named ? randomReaction() : [randomReaction(), revealToSpeech(character.name)]);
    }
  };

  const reveal = (winner: number | null, wrong?: number) => {
    if (revealed || paused || !clock.close()) return;
    conclude(winner, wrong);
  };

  // A player knows it: stop the clock. They say their answer out loud, then
  // the host shows the real one (and it is announced) to compare.
  const check = (player: number) => {
    if (!inPlay || halted || clock.isUp()) return;
    // Now, not after the next render: time that ran out in between would
    // leave an answer that can be neither right nor wrong.
    clock.stop();
    setChecking(player);
    setAnswerShown(false);
    speech.cancel();
    playSfx("blip");
  };
  const showAnswer = () => {
    if (!isChecking || answerShown) return;
    setAnswerShown(true);
    speak(revealToSpeech(character.name));
  };
  const judge = (correct: boolean) => {
    if (checking === null || !answerShown) return;
    if (correct) reveal(checking);
    else reveal(null, checking);
  };

  // The host looks at the answer while the players look away; hiding it
  // continues the clock (or reads the clue, if it was cut off).
  const peek = () => {
    if (!inPlay || halted || clock.isUp()) return;
    clock.stop();
    setPeeking(true);
    setPeeked(true);
    speech.cancel();
  };
  const hidePeek = () => {
    if (!peeking) return;
    setPeeking(false);
    if (!started) readClue();
  };
  // The host knows the answer and it was wrong: the players keep guessing.
  const wrongGuess = () => {
    if (!inPlay || halted) return;
    playSfx("wrong");
  };

  const newClue = (number: number) => {
    setShown(number);
    setStarted(false);
    setClock(createCountdown(CLUE_SECONDS));
  };
  const nextClue = () => {
    if (revealed || paused || isChecking || shown >= CLUES_PER_CHARACTER || !clock.close()) return;
    playSfx("pass");
    newClue(shown + 1);
  };

  const timeUp = () => {
    if (shown < CLUES_PER_CHARACTER) {
      playSfx("pass");
      return newClue(shown + 1);
    }
    playSfx("timeUp");
    conclude(null);
  };

  // Pause stops the countdown, the music and the voice. Resuming reads the
  // clue again if it was cut off before its countdown started.
  const pause = () => {
    setPaused(true);
    speech.cancel();
  };
  const togglePause = () => {
    if (!inPlay || isChecking) return;
    if (paused) {
      setPaused(false);
      if (!started) readClue();
    } else pause();
  };
  // If the host was looking at the answer, it goes too: whoever comes back to
  // the screen first may be a player.
  usePauseWhenHidden(inPlay && !paused && !isChecking, () => {
    setPeeking(false);
    pause();
  });

  const finish = () => {
    setFinished(true);
    if (!teamsMode) {
      const guessed = outcomes.filter((o) => o.winner === 0).length;
      setRecordPosition(
        addRecord("quien", {
          name: setup.names[0],
          score: soloPoints,
          detail: `${guessed} de ${characters.length}`,
        })
      );
      speak([quienScoreToSpeech(soloPoints, MAX_POINTS), rating(soloPoints, MAX_POINTS)]);
      return;
    }
    const best = scores[0] >= scores[1] ? 0 : 1;
    setRecordPosition(
      addRecord("quien", {
        name: setup.names[best],
        score: scores[best],
        detail: `${outcomes.filter((o) => o.winner === best).length} de ${characters.length} · equipos`,
      })
    );
    speak(scores[0] === scores[1] ? TIE : winnerToSpeech(setup.names[best]));
  };

  // Only the end was left: the result hadn't been saved.
  const endSeen = useRef(false);
  useEffect(() => {
    if (!onlyEndLeft || endSeen.current) return;
    endSeen.current = true;
    finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useCheckpoint("quien", (): QuienState | null => {
    if (finished) return null;
    const game = {
      setup,
      prizes: prizes.map(({ slug, src }) => ({ slug, src })),
      characters: characters.map((c) => c.name),
      outcomes,
    };
    // Judged: the next character is the one to go on with.
    if (revealed) return { ...game, shown: 1, left: null, peeked: false, checking: null };
    return { ...game, shown, left: started ? clock.left() : null, peeked, checking };
  });

  const next = () => {
    if (!revealed) return;
    if (isLast) return finish();
    playSfx("next");
    setIndex((i) => i + 1);
    newClue(1);
    setPeeked(false);
  };

  // Announce the prize once its screen is up.
  useEffect(() => {
    if (showPrize && wonPrize) speak(prizeToSpeech(wonPrize.name, true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPrize]);

  // Host shortcuts. Only the keys of the buttons on screen do anything.
  useKeyboard((key) => {
    if (finished) return;
    if (revealed) {
      if (key !== " " && key !== "enter") return;
      next();
      return true;
    }
    if (peeking) {
      if (key === "v" || key === " " || key === "enter") hidePeek();
      return true; // nothing else while the answer is on screen
    }
    if (isChecking && !answerShown) {
      if (key !== " " && key !== "enter" && key !== "c" && key !== "m") return;
      showAnswer();
      return true;
    }
    if (isChecking) {
      if (key === "c" || key === "s") judge(true);
      else if (key === "i" || key === "n") judge(false);
      else return;
      return true;
    }
    if (key === " ") togglePause();
    else if (paused) return;
    else if (key === "v") peek();
    else if (key === "p" && shown < CLUES_PER_CHARACTER) nextClue();
    else if (key === "n") reveal(null);
    else if (peeked && key === "i") wrongGuess();
    else if (!teamsMode && key === "c") (peeked ? reveal(0) : check(0));
    else if (teamsMode && (key === "1" || key === "2")) {
      const player = Number(key) - 1;
      if (peeked) reveal(player);
      else check(player);
    } else return;
    return true;
  });

  const controls = (
    <SpeechControls
      enabled={speech.enabled}
      supported={speech.supported}
      onToggle={() => speech.setEnabled(!speech.enabled)}
      onRepeat={inPlay && !halted ? readClue : undefined}
    />
  );

  if (showPrize && wonPrize) {
    return (
      <>
        {controls}
        <Prize
          prize={wonPrize}
          title={prizeToSpeech(wonPrize.name, true)}
          summary={`${soloPoints} de ${MAX_POINTS} puntos · ${rating(soloPoints, MAX_POINTS)}`}
          recordPosition={recordPosition}
          onPlayAgain={onPlayAgain}
          onChangeSetup={onChangeSetup}
        />
      </>
    );
  }

  if (finished && teamsMode) {
    return (
      <>
        {controls}
        <TeamsFinale
          teams={setup.names.map((name, player) => ({
            name,
            score: scores[player],
            correct: outcomes.filter((o) => o.winner === player).length,
            answered: characters.length,
          }))}
          recordPosition={recordPosition}
          onPlayAgain={onPlayAgain}
          onChangeSetup={onChangeSetup}
        />
      </>
    );
  }

  if (finished) {
    return (
      <>
        {controls}
        <SoloFinale
          characters={characters}
          outcomes={outcomes}
          points={soloPoints}
          recordPosition={wonPrize ? -1 : recordPosition}
          actions={
            wonPrize
              ? [{ label: "🎁 Ver mi premio", onClick: () => setShowPrize(true) }]
              : [
                  { label: "Volver a jugar", onClick: onPlayAgain },
                  { label: "Cambiar jugadores", onClick: onChangeSetup },
                ]
          }
        />
      </>
    );
  }

  return (
    <>
      {controls}
      <div className="min-h-screen w-full flex flex-col items-center justify-center gap-5 p-4 pt-20 md:p-8 md:pt-20">
        <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-3">
          <Progress current={index + 1} total={characters.length} />
          <Scoreboard
            names={setup.names}
            scores={scores}
            teamsMode={teamsMode}
            prizes={teamsMode ? undefined : prizes}
          />
        </div>

        <div className="card w-full max-w-4xl p-6 md:p-8 flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="title text-4xl md:text-5xl leading-none">¿Quién soy?</h1>
            {!revealed && <PointsBadge points={pointsFor(shown)} />}
            {inPlay && !isChecking && (
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.92 }}
                transition={springPop}
                onClick={peek}
                disabled={paused}
                title="Ver la respuesta: que los jugadores no miren (V)"
                className={`ml-auto flex items-center gap-2 px-3 py-2 rounded-2xl border-2 font-display font-bold text-lg disabled:opacity-40 ${
                  peeked ? "bg-violet-500 border-violet-500 text-white" : "bg-violet-50 border-violet-100 text-violet-600 hover:bg-violet-100"
                }`}
              >
                <EyeIcon className="w-5 h-5" aria-hidden />
                {peeked ? "Ya la viste" : "Ver respuesta"}
              </motion.button>
            )}
            {!revealed && (
              <ClueTimer
                key={`${index}-${shown}`}
                clock={clock}
                running={running}
                started={started}
                paused={paused}
                onTogglePause={togglePause}
                onTimeUp={timeUp}
              />
            )}
          </div>

          {/* Paused: the clues are hidden, so the pause isn't extra thinking time. */}
          {paused ? (
            <div className="flex flex-col items-center gap-5 py-10">
              <p className="font-display font-extrabold text-4xl md:text-5xl text-violet-300">En pausa</p>
              <Button variant="primary" size="lg" onClick={togglePause}>
                <span className="flex items-center gap-2">
                  <PlayIcon className="w-7 h-7" aria-hidden />
                  Reanudar
                </span>
              </Button>
            </div>
          ) : (
            <ol className="flex flex-col gap-3">
              {character.clues.map((clue, i) => (
                <ClueRow
                  key={`${index}-${i}`}
                  number={i + 1}
                  text={clue.text}
                  visible={revealed || i < shown}
                  current={!revealed && i === shown - 1}
                    onRepeat={inPlay && !paused && !isChecking && i === shown - 1 && speech.enabled ? readClue : undefined}
                />
              ))}
            </ol>
          )}

          <AnimatePresence>
            {isChecking && (
              <CheckAnswer
                key={`check-${index}`}
                character={character}
                shown={answerShown}
                answeredBy={teamsMode ? setup.names[checking] : null}
              />
            )}
            {revealed && (
              <Reveal
                key={index}
                character={character}
                outcome={outcome}
                winnerName={outcome.winner === null ? null : setup.names[outcome.winner]}
                wrongName={outcome.wrong === undefined ? null : setup.names[outcome.wrong]}
                teamsMode={teamsMode}
              />
            )}
          </AnimatePresence>
        </div>

        {revealed ? (
          <NextButton label={isLast ? "Ver resultados" : "Siguiente personaje"} onClick={next} />
        ) : isChecking && !answerShown ? (
          <ShowAnswerButton onClick={showAnswer} />
        ) : isChecking ? (
          <div className="flex flex-wrap justify-center gap-4">
            <Button variant="green" size="lg" onClick={() => judge(true)}>
              Sí, correcta
            </Button>
            <Button variant="red" size="lg" onClick={() => judge(false)}>
              No, incorrecta
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap justify-center gap-4">
            {teamsMode ? (
              setup.names.map((name, player) => (
                <Button
                  key={name}
                  variant={TEAM_LOOKS[player].variant}
                  size="lg"
                  onClick={() => (peeked ? reveal(player) : check(player))}
                  disabled={paused}
                >
                  {peeked ? "Acertó" : "Responde"} {name}
                </Button>
              ))
            ) : (
              <Button variant="green" size="lg" onClick={() => (peeked ? reveal(0) : check(0))} disabled={paused}>
                {peeked ? "Correcta" : "¡Ya lo sé!"}
              </Button>
            )}
            {peeked && (
              <Button variant="red" size="lg" onClick={wrongGuess} disabled={paused}>
                Incorrecta
              </Button>
            )}
            <Button variant="amber" size="lg" onClick={nextClue} disabled={paused || shown >= CLUES_PER_CHARACTER}>
              Otra pista
            </Button>
            <Button variant="white" size="lg" onClick={() => reveal(null)} disabled={paused}>
              {teamsMode ? "Nadie acertó" : "Me rindo"}
            </Button>
          </div>
        )}

        {/* Paused, it goes at once: a fade-out would wait for the page to be
            seen again, and show the answer then. */}
        {!paused && (
          <AnimatePresence>
            {peeking && <HostPeek key="peek" character={character} onHide={hidePeek} />}
          </AnimatePresence>
        )}

        <KeyboardHint
          keys={
            revealed
              ? [["Espacio", "siguiente"]]
              : isChecking
              ? [
                  ...((answerShown
                    ? [
                        ["C", "correcta"],
                        ["I", "incorrecta"],
                      ]
                    : [["Espacio", "mostrar respuesta"]]) as [string, string][]),
                ]
              : [
                  ...(teamsMode
                    ? ([
                        ["1", `${peeked ? "acertó" : "responde"} ${setup.names[0]}`],
                        ["2", `${peeked ? "acertó" : "responde"} ${setup.names[1]}`],
                      ] as [string, string][])
                    : ([["C", peeked ? "correcta" : "ya lo sé"]] as [string, string][])),
                  ...(peeked ? ([["I", "incorrecta"]] as [string, string][]) : []),
                  ["V", "ver respuesta"],
                  ["P", "otra pista"],
                  ["N", teamsMode ? "nadie" : "me rindo"],
                  ["Espacio", "pausa"],
                  ["R", "repetir"],
                ]
          }
        />
      </div>
    </>
  );
}

const Progress = memo(function Progress({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-3 font-display font-bold text-xl text-violet-600">
      Personaje {current} de {total}
      <div className="flex gap-1.5">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`h-3 w-3 rounded-full transition-colors ${
              i < current - 1 ? "bg-violet-400" : i === current - 1 ? "bg-amber-400 scale-125" : "bg-violet-100"
            }`}
          />
        ))}
      </div>
    </div>
  );
});

const Scoreboard = memo(function Scoreboard({
  names,
  scores,
  teamsMode,
  prizes,
}: {
  names: string[];
  scores: number[];
  teamsMode: boolean;
  prizes?: PrizeType[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {prizes &&
        prizes.map((prize, i) => {
          const won = scores[0] >= PRIZE_LEVELS[i];
          return (
            <motion.span
              key={prize.slug}
              animate={won ? { scale: [1, 1.3, 1] } : { scale: 1 }}
              title={`${prize.name}: ${PRIZE_LEVELS[i]} puntos`}
              className={`flex items-center gap-1 pl-1.5 pr-3 py-1 rounded-full border-2 font-display font-bold ${
                won ? "bg-amber-100 border-amber-300 text-amber-700" : "bg-white border-violet-100 text-ink-soft"
              }`}
            >
              <span className={`text-2xl leading-none ${won ? "" : "grayscale opacity-60"}`}>{prize.emoji}</span>
              {PRIZE_LEVELS[i]}
            </motion.span>
          );
        })}
      {names.map((name, player) => (
        <motion.span
          key={`${name}-${scores[player]}`}
          initial={scores[player] > 0 ? { scale: 1.3 } : false}
          animate={{ scale: 1 }}
          transition={springPop}
          className={`px-4 py-1.5 rounded-full font-display font-extrabold text-xl ${
            teamsMode ? TEAM_LOOKS[player].chip : "bg-emerald-500 text-white"
          }`}
          style={{ boxShadow: `0 4px 0 ${teamsMode ? TEAM_LOOKS[player].edge : "#047857"}` }}
        >
          {teamsMode ? `${name}: ` : ""}
          {scores[player]} {scores[player] === 1 ? "punto" : "puntos"}
        </motion.span>
      ))}
    </div>
  );
});

// The seconds left for the current clue, with a pause button. Owns its
// countdown, so only this chip redraws while the clock runs. Waits (full)
// while the clue is being read.
function ClueTimer({
  clock,
  running,
  started,
  paused,
  onTogglePause,
  onTimeUp,
}: {
  clock: Countdown;
  running: boolean;
  started: boolean;
  paused: boolean;
  onTogglePause: () => void;
  onTimeUp: () => void;
}) {
  const seconds = useCountdown({ clock, running, every: 100, onTimeout: onTimeUp });
  const whole = Math.ceil(seconds);
  useEffect(() => {
    if (running && whole <= 5 && whole > 0) playSfx("tick");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whole]);

  const color = whole <= 5 ? "bg-rose-500" : whole <= 10 ? "bg-amber-400" : "bg-violet-500";
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-12 w-28 overflow-hidden rounded-full bg-violet-50 border-2 border-violet-100">
        <div
          className={`absolute inset-y-0 left-0 transition-[width,background-color] duration-100 ease-linear ${color}`}
          style={{ width: `${(seconds / CLUE_SECONDS) * 100}%` }}
        />
        <motion.span
          key={whole <= 5 && running ? whole : "calm"}
          initial={whole <= 5 && running ? { scale: 1.3 } : false}
          animate={{ scale: 1 }}
          transition={springPop}
          className="relative grid h-full place-items-center font-display font-extrabold text-2xl tabular-nums text-ink"
          role="timer"
          aria-label={`${whole} segundos`}
        >
          {started ? whole : "🔊"}
        </motion.span>
      </div>
      <motion.button
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.85 }}
        transition={springPop}
        onClick={onTogglePause}
        title={paused ? "Reanudar (Espacio)" : "Pausar (Espacio)"}
        className={`h-12 w-12 p-2.5 rounded-full border-2 ${
          paused
            ? "bg-emerald-500 border-emerald-500 text-white"
            : "bg-violet-50 border-violet-100 text-violet-500 hover:bg-violet-100"
        }`}
      >
        <span className="sr-only">{paused ? "Reanudar" : "Pausar"}</span>
        {paused ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
      </motion.button>
    </div>
  );
}

const PointsBadge = memo(function PointsBadge({ points }: { points: number }) {
  return (
    <motion.span
      key={points}
      initial={{ scale: 1.4, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={springPop}
      className="px-4 py-1 rounded-full bg-amber-300 text-amber-950 font-display font-extrabold text-xl shadow-[0_4px_0_#d97706]"
    >
      Vale {points} {points === 1 ? "punto" : "puntos"}
    </motion.span>
  );
});

const ClueRow = memo(function ClueRow({
  number,
  text,
  visible,
  current,
  onRepeat,
}: {
  number: number;
  text: string;
  visible: boolean;
  current: boolean;
  onRepeat?: () => void;
}) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={`shrink-0 grid place-items-center w-10 h-10 md:w-12 md:h-12 rounded-full font-display font-extrabold text-xl md:text-2xl transition-colors ${
          current ? "bg-violet-500 text-white shadow-[0_4px_0_#6d28d9]" : visible ? "bg-violet-100 text-violet-600" : "bg-violet-50 text-violet-200"
        }`}
      >
        {number}
      </span>
      {visible ? (
        <motion.p
          initial={{ opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={springSoft}
          className={`flex-1 pt-1 font-bold leading-snug ${
            current ? "text-3xl md:text-4xl text-ink" : "text-xl md:text-2xl text-ink-soft"
          }`}
        >
          {text}
          {onRepeat && (
            <button
              onClick={onRepeat}
              title="Repetir la pista"
              className="ml-3 inline-flex align-middle p-2 rounded-full bg-violet-50 border-2 border-violet-100 text-violet-500 hover:bg-violet-100"
            >
              <SpeakerWaveIcon className="w-5 h-5" aria-hidden />
              <span className="sr-only">Repetir</span>
            </button>
          )}
        </motion.p>
      ) : (
        <span className="flex-1 h-10 md:h-12 rounded-2xl bg-violet-50/70 border-2 border-dashed border-violet-100" />
      )}
    </li>
  );
});

function Reveal({
  character,
  outcome,
  winnerName,
  wrongName,
  teamsMode,
}: {
  character: Character;
  outcome: Outcome;
  winnerName: string | null;
  wrongName: string | null;
  teamsMode: boolean;
}) {
  const guessed = outcome.winner !== null;
  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={springPop}
      className={`flex flex-col items-center gap-1 p-4 rounded-3xl text-center ${
        guessed ? "bg-emerald-50 border-2 border-emerald-200" : "bg-rose-50 border-2 border-rose-200"
      }`}
      role="status"
    >
      <motion.p initial="hidden" animate="show" variants={slam} className="title text-5xl md:text-6xl leading-tight">
        {character.name}
      </motion.p>
      {character.note && <p className="text-xl text-ink-soft font-semibold">({character.note})</p>}
      <p className={`font-display font-extrabold text-2xl ${guessed ? "text-emerald-600" : "text-rose-500"}`}>
        {guessed
          ? `+${outcome.points} ${outcome.points === 1 ? "punto" : "puntos"}${teamsMode ? ` para ${winnerName}` : ""}`
          : wrongName
          ? teamsMode
            ? `${wrongName} se equivocó`
            : "No era la respuesta"
          : teamsMode
          ? "Nadie acertó"
          : "Sin puntos esta vez"}
      </p>
    </motion.div>
  );
}

// The answer for the host only, over the whole screen, while the players
// look away. Hiding it continues the game.
function HostPeek({ character, onHide }: { character: Character; onHide: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 p-6 bg-ink/95 text-center"
      role="dialog"
      aria-label="Respuesta para el anfitrión"
    >
      <p className="font-display font-extrabold text-3xl md:text-4xl text-amber-300">🙈 ¡Jugadores, no miren!</p>
      <p className="text-xl text-white/70">Solo para quien dirige el juego</p>
      <motion.p
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={springPop}
        className="font-display font-extrabold text-6xl md:text-8xl text-white leading-tight"
      >
        {character.name}
      </motion.p>
      {character.note && <p className="text-2xl text-white/80 font-semibold">({character.note})</p>}
      <Button ref={ref} variant="sun" size="lg" onClick={onHide}>
        Ocultar y seguir
      </Button>
      <p className="hidden pointer-fine:block text-sm text-white/60">V o Espacio para ocultar</p>
    </motion.div>
  );
}

// After "¡Ya lo sé!": first the player says their answer (the name is still
// hidden), then the host shows the real one to compare.
function CheckAnswer({
  character,
  shown,
  answeredBy,
}: {
  character: Character;
  shown: boolean;
  answeredBy: string | null;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={springPop}
      className="flex flex-col items-center gap-1 p-4 rounded-3xl text-center bg-violet-50 border-2 border-violet-200"
      role="status"
    >
      {shown ? (
        <>
          <p className="font-display font-bold text-xl text-violet-500">La respuesta es…</p>
          <motion.p initial="hidden" animate="show" variants={slam} className="title text-5xl md:text-6xl leading-tight">
            {character.name}
          </motion.p>
          {character.note && <p className="text-xl text-ink-soft font-semibold">({character.note})</p>}
          <p className="font-display font-extrabold text-2xl text-ink">¿Acertó?</p>
        </>
      ) : (
        <>
          <p className="font-display font-bold text-xl text-violet-500">
            {answeredBy ? `Responde ${answeredBy}` : "¡Tienes la respuesta!"}
          </p>
          <p className="title text-6xl md:text-7xl leading-tight">?</p>
          <p className="font-display font-extrabold text-2xl text-ink">Di en voz alta quién es</p>
        </>
      )}
    </motion.div>
  );
}

function ShowAnswerButton({ onClick }: { onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <Button ref={ref} variant="primary" size="lg" onClick={onClick}>
      Mostrar respuesta
    </Button>
  );
}

function NextButton({ label, onClick }: { label: string; onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <motion.div initial="hidden" animate="show" variants={popIn}>
      <Button ref={ref} variant="primary" size="lg" onClick={onClick}>
        {label}
      </Button>
    </motion.div>
  );
}

// End of a solo game: the points, the rating and how each character went.
function SoloFinale({
  characters,
  outcomes,
  points,
  recordPosition,
  actions,
}: {
  characters: Character[];
  outcomes: Outcome[];
  points: number;
  recordPosition: number;
  actions: { label: string; onClick: () => void }[];
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    playSfx("fanfare");
    if (points / MAX_POINTS >= 0.6) celebrateCorrect();
    buttonRef.current?.focus();
  }, [points]);

  return (
    <motion.div
      className="min-h-screen flex flex-col items-center justify-center gap-5 p-6 pt-20 text-center"
      initial="hidden"
      animate="show"
      variants={stagger(0.08)}
    >
      <motion.h1 variants={slam} className="title text-6xl md:text-7xl leading-tight">
        {rating(points, MAX_POINTS)}
      </motion.h1>
      <motion.p variants={fadeUp} className="font-display font-extrabold text-4xl text-violet-600">
        {points} de {MAX_POINTS} puntos
      </motion.p>
      <NewRecordBadge position={recordPosition} />
      <motion.ul variants={stagger(0.05)} className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-2xl">
        {characters.map((character, i) => {
          const outcome = outcomes[i];
          const guessed = outcome?.winner !== null;
          return (
            <motion.li
              key={character.name}
              variants={fadeUp}
              className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-white border-2 border-violet-100 shadow-soft text-left"
            >
              <span className="flex-1 font-display font-bold text-xl text-ink">{character.name}</span>
              <span
                className={`px-3 py-0.5 rounded-full font-display font-extrabold ${
                  guessed ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-600"
                }`}
              >
                {guessed ? `+${outcome.points}` : "—"}
              </span>
            </motion.li>
          );
        })}
      </motion.ul>
      <motion.div variants={fadeUp} className="flex flex-wrap justify-center gap-4">
        {actions.map((action, i) => (
          <Button
            key={action.label}
            ref={i === 0 ? buttonRef : undefined}
            variant={i === 0 ? "green" : "white"}
            size="lg"
            onClick={action.onClick}
          >
            {action.label}
          </Button>
        ))}
      </motion.div>
    </motion.div>
  );
}
