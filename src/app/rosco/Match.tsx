"use client";
import { Word } from "@/types";
import { Definition } from "@/data/definitions";
import { Prize as PrizeType, PrizeTier, findPrize, pickPrize } from "@/data/prizes";
import Prize from "../trivia/Prize";
import { RoscoState, readRosco } from "../checkpoint";
import { storedCheckpoint } from "../checkpointStore";
import createCountdown from "../countdown";
import useCheckpoint from "../useCheckpoint";
import useCountdown from "../useCountdown";
import usePauseWhenHidden from "../usePauseWhenHidden";
import useKeyboard from "../useKeyboard";
import KeyboardHint from "../ui/KeyboardHint";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { PauseIcon, PlayIcon, SpeakerWaveIcon } from "@heroicons/react/24/solid";
import Wheel from "./Wheel";
import RoscoFinale from "./RoscoFinale";
import TeamsFinale from "../trivia/TeamsFinale";
import GameSetup, { SetupResult } from "../GameSetup";
import { playSfx, unlockSfx, useTensionMusic } from "../sfx";
import { addRecord } from "../records";
import { leastRecentFirst, rememberPlayed } from "../recentlyPlayed";
import useSpeech from "../useSpeech";
import {
  LETTER_HINTS,
  ROSCO_COMPLETED,
  ROSCO_TIME_UP,
  prizeToSpeech,
  rating,
  roscoNextTeamToSpeech,
  roscoScoreToSpeech,
  roscoTieToSpeech,
  roscoWinnerToSpeech,
  turnToSpeech,
  wordToSpeech,
} from "../spokenText.mjs";
import SpeechControls from "../SpeechControls";
import Button from "../ui/Button";
import { popIn, springPop, springSoft } from "../ui/motion";

const TIME_LIMIT = 180;

type RoundResult = {
  name: string;
  words: Word[];
  timedOut: boolean;
  secondsLeft: number;
};

// Where the round on screen is.
type RoundPlace = { words: Word[]; current: number; left: number };

// A game cut by a reload or a crash, to go on with (null: nothing usable).
const readSaved = (definitions: Record<string, Definition[]>) =>
  readRosco(storedCheckpoint("rosco"), Date.now(), { definitions, seconds: TIME_LIMIT, findPrize });
type Resume = NonNullable<ReturnType<typeof readSaved>>;

const guessedIn = (words: Word[]) => words.filter((w) => w.state === "guessed").length;

// Solo prizes, like the trivia ladder: one animal per level, unlocked by the
// number of correct words (9, 16 and all 23 on a 23-letter wheel).
const prizeLevels = (total: number) => [Math.round(total * 0.4), Math.round(total * 0.7), total];
const prizeFor = (guessed: number, total: number, prizes: PrizeType[]) => {
  const reached = prizeLevels(total).filter((level) => guessed >= level).length;
  return reached > 0 ? prizes[reached - 1] : null;
};

// One wheel per player. With two teams, each letter gets a different word
// for each team. Words not played recently come first.
const wordId = (letter: string, word: string) => `${letter}:${word}`;
const buildWordSets = (definitions: Record<string, Definition[]>, players: number) => {
  const sets: Word[][] = Array.from({ length: players }, () => []);
  for (const [letter, options] of Object.entries(definitions)) {
    const ordered = leastRecentFirst("rosco", options, (o) => wordId(letter, o.word));
    sets.forEach((set, i) => {
      const pick = ordered[i % ordered.length];
      set.push({ letter, word: pick.word, definition: pick.definition, state: "unanswered" });
    });
  }
  return sets;
};

export default function Match({
  definitions,
}: {
  definitions: Record<string, Definition[]>;
}) {
  const [setup, setSetup] = useState<SetupResult | null>(null);
  const [round, setRound] = useState(0);
  const [resume, setResume] = useState<Resume | null>(null);
  const speech = useSpeech("rosco");
  const letters = Object.keys(definitions).length;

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
          game="rosco"
          title="Rosco"
          subtitle={`${letters} letras · ${TIME_LIMIT / 60} minutos`}
          modeDescriptions={{
            solo: "Una palabra por cada letra antes de que se acabe el tiempo.",
            teams: "Cada equipo juega su propio rosco, con palabras distintas. Gana el que acierte más.",
          }}
          findSaved={() => {
            const saved = readSaved(definitions);
            if (!saved) return null;
            const { setup, player, left } = saved;
            return {
              place: `${setup.mode === "teams" ? `Turno de ${setup.names[player]}` : setup.names[0]} · Quedan ${Math.ceil(left)} segundos`,
              resume: () => start(setup, saved),
            };
          }}
          onStart={(result) => start(result, null)}
        />
      </>
    );
  }

  return (
    <RoscoGame
      key={round}
      setup={setup}
      resume={resume}
      wordSets={resume?.wheels ?? buildWordSets(definitions, setup.names.length)}
      onPlayAgain={() => {
        playSfx("start");
        setResume(null);
        setRound((r) => r + 1);
      }}
      onChangeSetup={() => setSetup(null)}
    />
  );
}

function RoscoGame({
  setup,
  resume,
  wordSets: initialWordSets,
  onPlayAgain,
  onChangeSetup,
}: {
  setup: SetupResult;
  resume: Resume | null; // comes back paused
  wordSets: Word[][];
  onPlayAgain: () => void;
  onChangeSetup: () => void;
}) {
  const [wordSets] = useState(initialWordSets);
  // Remembered as soon as the game starts, so the next one picks others.
  useEffect(
    () => rememberPlayed("rosco", wordSets.flat().map((w) => wordId(w.letter, w.word))),
    [wordSets]
  );
  const [player, setPlayer] = useState(resume?.player ?? 0);
  const [results, setResults] = useState<RoundResult[]>(
    () => resume?.finished.map((round, i) => ({ ...round, name: setup.names[i], words: resume.wheels[i] })) ?? []
  );
  const [roundActive, setRoundActive] = useState(true);
  const [recordPosition, setRecordPosition] = useState(-1);
  const [prizes] = useState<PrizeType[]>(() => resume?.prizes ?? ([1, 2, 3] as PrizeTier[]).map(pickPrize));
  const [showPrize, setShowPrize] = useState(false);
  const speech = useSpeech("rosco");
  const { speak } = speech;
  const teamsMode = setup.mode === "teams";
  const lastResult = results[results.length - 1];
  const allDone = results.length === setup.names.length;
  const wonPrize =
    !teamsMode && lastResult
      ? prizeFor(guessedIn(lastResult.words), lastResult.words.length, prizes)
      : null;

  const finishRound = (result: RoundResult) => {
    const all = [...results, result];
    setResults(all);
    setRoundActive(false);
    const guessed = guessedIn(result.words);
    const outcome = result.timedOut ? ROSCO_TIME_UP : ROSCO_COMPLETED;
    if (!teamsMode) {
      setRecordPosition(
        addRecord("rosco", {
          name: result.name,
          score: guessed,
          detail: `${guessed} de ${result.words.length}`,
          tieBreak: Math.ceil(result.secondsLeft),
        })
      );
      speak([
        outcome,
        roscoScoreToSpeech(guessed, result.words.length),
        rating(guessed, result.words.length),
      ]);
    } else if (all.length < setup.names.length) {
      speak([outcome, roscoNextTeamToSpeech(result.name, guessed, setup.names[all.length])]);
    } else {
      const best = [...all].sort((a, b) => guessedIn(b.words) - guessedIn(a.words))[0];
      setRecordPosition(
        addRecord("rosco", {
          name: best.name,
          score: guessedIn(best.words),
          detail: `${guessedIn(best.words)} de ${best.words.length} · equipos`,
          tieBreak: Math.ceil(best.secondsLeft),
        })
      );
      const scores = all.map((r) => guessedIn(r.words));
      speak(
        scores[0] === scores[1]
          ? roscoTieToSpeech(scores[0])
          : roscoWinnerToSpeech(best.name, guessedIn(best.words))
      );
    }
  };

  // Announce the prize once its screen is up. Speaking from the click is too
  // early: the round leaving the screen stops the voice as it unmounts.
  useEffect(() => {
    if (showPrize && wonPrize) speak(prizeToSpeech(wonPrize.name, true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPrize]);

  // The checkpoint. `place`: null once the round on screen has ended; the
  // next player's is then the one to go on with, if there is one.
  const stateAt = (place: RoundPlace | null): RoscoState | null => {
    if (!place && allDone) return null;
    const wheels = wordSets.map((set, i) => results[i]?.words ?? (place && i === player ? place.words : set));
    return {
      setup,
      prizes: prizes.map(({ slug, src }) => ({ slug, src })),
      wheels: wheels.map((words) => words.map(({ letter, word, state }) => ({ letter, word, state }))),
      finished: results.map(({ timedOut, secondsLeft }) => ({ timedOut, secondsLeft })),
      current: place?.current ?? 0,
      left: place?.left ?? TIME_LIMIT,
    };
  };

  const startNextPlayer = () => {
    playSfx("start");
    setPlayer((p) => p + 1);
    setRoundActive(true);
  };

  if (showPrize && wonPrize && lastResult) {
    const guessed = guessedIn(lastResult.words);
    return (
      <>
        <SpeechControls
          enabled={speech.enabled}
          supported={speech.supported}
          onToggle={() => speech.setEnabled(!speech.enabled)}
        />
        <Prize
          prize={wonPrize}
          title={prizeToSpeech(wonPrize.name, true)}
          summary={`${guessed} de ${lastResult.words.length} · ${rating(guessed, lastResult.words.length)}`}
          recordPosition={recordPosition}
          onPlayAgain={onPlayAgain}
          onChangeSetup={onChangeSetup}
        />
      </>
    );
  }

  if (allDone && teamsMode) {
    return (
      <>
        <SpeechControls
          enabled={speech.enabled}
          supported={speech.supported}
          onToggle={() => speech.setEnabled(!speech.enabled)}
        />
        <TeamsFinale
          teams={results.map((r) => ({
            name: r.name,
            score: guessedIn(r.words),
            correct: guessedIn(r.words),
            answered: r.words.length,
          }))}
          recordPosition={recordPosition}
          onPlayAgain={onPlayAgain}
          onChangeSetup={onChangeSetup}
        />
      </>
    );
  }

  return (
    <>
      <RoscoRound
        key={player}
        name={setup.names[player]}
        showName={teamsMode}
        initialWords={wordSets[player]}
        prizes={teamsMode ? undefined : prizes}
        active={roundActive}
        resume={resume && player === resume.player ? resume : null}
        stateAt={stateAt}
        onFinish={finishRound}
      />
      {!roundActive && lastResult && (
        <RoscoFinale
          words={lastResult.words}
          timedOut={lastResult.timedOut}
          secondsLeft={lastResult.secondsLeft}
          playerName={teamsMode ? lastResult.name : undefined}
          recordPosition={allDone && !wonPrize ? recordPosition : -1}
          actions={
            wonPrize
              ? [
                  {
                    label: "🎁 Ver mi premio",
                    onClick: () => setShowPrize(true),
                  },
                ]
              : allDone
              ? [
                  { label: "Volver a jugar", onClick: onPlayAgain },
                  { label: "Cambiar jugadores", onClick: onChangeSetup },
                ]
              : [{ label: `Turno de ${setup.names[player + 1]}`, onClick: startNextPlayer }]
          }
        />
      )}
    </>
  );
}

function RoscoRound({
  name,
  showName,
  initialWords,
  prizes,
  active,
  resume,
  stateAt,
  onFinish,
}: {
  name: string;
  showName: boolean;
  initialWords: Word[];
  prizes?: PrizeType[]; // solo games
  active: boolean;
  resume: { current: number; left: number } | null; // comes back paused
  stateAt: (place: RoundPlace | null) => RoscoState | null;
  onFinish: (result: RoundResult) => void;
}) {
  const [words, setWords] = useState<Word[]>(initialWords);
  const [currentWordIndex, setCurrentWordIndex] = useState<number>(resume?.current ?? 0);
  const [currentWord, setCurrentWord] = useState<Word>(initialWords[resume?.current ?? 0]);
  const [clock] = useState(() => createCountdown(resume?.left ?? TIME_LIMIT));
  // Increases every time a word is presented, so a word is read again even
  // when it comes back after "Pasar".
  const [turn, setTurn] = useState<number>(0);
  const [playing, setPlaying] = useState(true); // false once the round ends
  const [paused, setPaused] = useState(resume !== null);
  const running = playing && !paused;

  const finish = (finalWords: Word[], timedOut: boolean) => {
    setPlaying(false);
    onFinish({ name, words: finalWords, timedOut, secondsLeft: clock.left() });
  };
  // In whole seconds, so the round redraws once a second.
  const wholeSeconds = useCountdown({
    clock,
    running,
    every: 10,
    show: Math.ceil,
    onTimeout: () => finish(words, true),
  });

  const speech = useSpeech("rosco");
  const { speak, preload } = speech;

  // The whole wheel is small (about 1.5 MB): download every definition's
  // recording at the start so no letter waits for the network.
  useEffect(() => {
    preload([turnToSpeech(name), ...initialWords.flatMap(wordToSpeech)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preload]);

  useTensionMusic(running && active, wholeSeconds <= 30);

  // The first line says whose turn it is; a round that comes back says it, and
  // its word, when it goes on.
  const started = useRef(false);
  const readWord = () => {
    const line = wordToSpeech(currentWord);
    speak(!started.current && showName ? [turnToSpeech(name), ...line] : line);
    started.current = true;
  };
  useEffect(() => {
    if (running) readWord();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);

  // No cancel when the round ends: the end-of-round announcement starts right
  // away and already interrupts the last definition.

  // Tick once per second during the last 10 seconds.
  useEffect(() => {
    if (running && wholeSeconds <= 10 && wholeSeconds > 0) playSfx("tick");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wholeSeconds]);

  const nextWord = (words: Word[]) => {
    const next =
      words.find((w, i) => i > currentWordIndex && w.state === "unanswered") ||
      words.find((w, i) => i <= currentWordIndex && w.state === "unanswered");
    if (!next) {
      finish(words, false);
      return;
    }
    setCurrentWordIndex(words.indexOf(next));
    setCurrentWord(next);
    setTurn((t) => t + 1);
  };

  const markWord = (state: Word["state"]) => {
    if (!running) return;
    const newWords = words.map((word, index) =>
      index === currentWordIndex ? { ...word, state } : word
    );
    // The last word stops the clock. Too late: the time out comes instead.
    const last = newWords.every((w) => w.state !== "unanswered");
    if (last ? !clock.close() : clock.isUp()) return;
    playSfx(state === "guessed" ? "correct" : state === "failed" ? "wrong" : "pass");
    setWords(newWords);
    nextWord(newWords);
  };

  // Stable handlers for the memoized buttons: they always call the latest
  // markWord, so the buttons don't redraw on every countdown tick.
  const markWordRef = useRef(markWord);
  const markGuessed = useCallback(() => markWordRef.current("guessed"), []);
  const markPassed = useCallback(() => markWordRef.current("unanswered"), []);
  const markFailed = useCallback(() => markWordRef.current("failed"), []);
  const repeatRef = useRef(() => {});
  const repeat = useCallback(() => repeatRef.current(), []);

  // Pause stops the clock, the music and the voice, and hides the definition
  // and the answer; resuming reads the current word again.
  const pause = () => {
    setPaused(true);
    speech.cancel();
  };
  usePauseWhenHidden(running, pause);
  const togglePauseRef = useRef(() => {});
  const togglePause = useCallback(() => togglePauseRef.current(), []);
  // Point the stable handlers at this render's functions.
  useLayoutEffect(() => {
    markWordRef.current = markWord;
    repeatRef.current = () => speak(wordToSpeech(currentWord));
    togglePauseRef.current = () => {
      if (!playing) return;
      if (paused) {
        setPaused(false);
        readWord();
      } else pause();
    };
  });

  // Host shortcuts: C correcta, P pasar, I incorrecta, space bar pause.
  useKeyboard((key) => {
    if (!active || !playing) return;
    if (key === " ") togglePause();
    else if (paused) return;
    else if (key === "c") markGuessed();
    else if (key === "p") markPassed();
    else if (key === "i") markFailed();
    else return;
    return true;
  });

  useCheckpoint("rosco", () => stateAt(playing ? { words, current: currentWordIndex, left: clock.left() } : null));

  const guessedCount = guessedIn(words);

  // A prize unlocked: a sparkle, and its photo starts downloading.
  const unlocked = prizes ? prizeLevels(words.length).filter((l) => guessedCount >= l).length : 0;
  useEffect(() => {
    if (unlocked === 0 || !prizes) return;
    // Not for a prize won before a reload.
    if (!paused) playSfx("powerUp");
    new window.Image().src = prizes[unlocked - 1].src;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked]);

  return (
    <>
      <SpeechControls
        enabled={speech.enabled}
        supported={speech.supported}
        onToggle={() => speech.setEnabled(!speech.enabled)}
        onRepeat={running ? repeat : undefined}
      />
      <div className="min-h-screen w-full flex flex-col lg:flex-row items-center justify-center gap-6 lg:gap-14 p-4 pt-16 md:p-6 md:pt-16 lg:p-10">
        <Wheel words={words} currentWordIndex={currentWordIndex}>
          <div className="flex flex-col items-center text-center">
            <Countdown whole={wholeSeconds} playing={running} />
            <Score count={guessedCount} />
          </div>
        </Wheel>
        <div className="w-full max-w-2xl flex flex-col items-center lg:items-start gap-5 text-center lg:text-left">
          {showName && <TurnBadge name={name} />}
          <DefinitionCard
            turn={turn}
            letter={currentWord.letter}
            definition={currentWord.definition}
            word={currentWord.word}
            onRepeat={running && speech.enabled ? repeat : undefined}
            paused={paused}
            onTogglePause={playing ? togglePause : undefined}
          />
          <MarkButtons
            disabled={!running}
            onCorrect={markGuessed}
            onPass={markPassed}
            onWrong={markFailed}
          />
          <KeyboardHint
            keys={[
              ["C", "correcta"],
              ["P", "pasar"],
              ["I", "incorrecta"],
              ["Espacio", "pausa"],
              ["R", "repetir"],
            ]}
          />
          {prizes && <PrizeLadder prizes={prizes} levels={prizeLevels(words.length)} unlocked={unlocked} />}
        </div>
      </div>
    </>
  );
}

// The seconds left in the center of the wheel. Violet, then amber at 30 s and
// rose (beating) at 10 s.
const Countdown = memo(function Countdown({ whole, playing }: { whole: number; playing: boolean }) {
  const urgent = whole <= 10 && playing;
  const color = whole <= 10 ? "text-rose-500" : whole <= 30 ? "text-amber-500" : "text-violet-600";
  return (
    <motion.div
      // A heartbeat on each of the last 10 seconds.
      key={urgent ? whole : "calm"}
      initial={urgent ? { scale: 1.2 } : false}
      animate={{ scale: 1 }}
      transition={springPop}
      className={`font-display font-extrabold tabular-nums leading-none transition-colors duration-300 text-[min(13vw,9vh)] lg:text-[min(7vw,12vh)] ${color}`}
      role="timer"
      aria-label={`${whole} segundos`}
    >
      {whole}
    </motion.div>
  );
});

const Score = memo(function Score({ count }: { count: number }) {
  return (
    <motion.div
      key={count}
      initial={count > 0 ? { scale: 1.5 } : false}
      animate={{ scale: 1 }}
      transition={springPop}
      className="mt-1 lg:mt-2 font-display font-bold text-lg md:text-xl lg:text-2xl text-emerald-600"
    >
      {count} {count === 1 ? "acierto" : "aciertos"}
    </motion.div>
  );
});

const TurnBadge = memo(function TurnBadge({ name }: { name: string }) {
  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={popIn}
      className="px-6 py-2 rounded-full bg-violet-500 text-white font-display font-extrabold text-2xl md:text-3xl shadow-[0_5px_0_#6d28d9]"
    >
      Turno de {name}
    </motion.div>
  );
});

// The definition being read, with the answer for the host. Changes only when
// a new word is presented (keyed on the turn counter).
const DefinitionCard = memo(function DefinitionCard({
  turn,
  letter,
  definition,
  word,
  onRepeat,
  paused,
  onTogglePause,
}: {
  turn: number;
  letter: string;
  definition: string;
  word: string;
  onRepeat?: () => void;
  paused: boolean;
  onTogglePause?: () => void;
}) {
  return (
    <div className="card w-full p-6 md:p-8 flex flex-col items-center lg:items-start gap-4">
      <div className="w-full flex items-center gap-3 font-display font-extrabold text-2xl md:text-3xl text-violet-600">
        Con{" "}
        <motion.span
          key={turn}
          initial={{ scale: 0.4, rotate: -20, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={springPop}
          className="grid place-items-center w-16 h-16 md:w-20 md:h-20 rounded-full bg-violet-500 text-white text-4xl md:text-5xl leading-none shadow-[0_5px_0_#6d28d9]"
        >
          {letter}
        </motion.span>
        {LETTER_HINTS[letter]}
        {onRepeat && (
          <motion.button
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.9 }}
            transition={springPop}
            onClick={onRepeat}
            title="Repetir la definición"
            className="ml-auto flex items-center gap-2 px-4 py-2 rounded-2xl bg-violet-50 border-2 border-violet-100 text-violet-600 text-lg md:text-xl font-bold hover:bg-violet-100"
          >
            <SpeakerWaveIcon className="w-6 h-6" aria-hidden />
            Repetir
          </motion.button>
        )}
        {onTogglePause && !paused && (
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.85 }}
            transition={springPop}
            onClick={onTogglePause}
            title="Pausar"
            className={`${onRepeat ? "" : "ml-auto "}h-12 w-12 p-2.5 rounded-full bg-violet-50 border-2 border-violet-100 text-violet-500 hover:bg-violet-100 hover:text-violet-700`}
          >
            <span className="sr-only">Pausar</span>
            <PauseIcon aria-hidden />
          </motion.button>
        )}
      </div>
      {paused ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={springSoft}
          className="w-full flex flex-col items-center gap-5 py-6 md:py-10"
        >
          <p className="font-display font-extrabold text-4xl md:text-5xl text-violet-300">En pausa</p>
          <Button variant="primary" size="lg" onClick={onTogglePause}>
            <span className="flex items-center gap-2">
              <PlayIcon className="w-7 h-7" aria-hidden />
              Reanudar
            </span>
          </Button>
        </motion.div>
      ) : (
        <>
          <motion.p
            key={turn}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={springSoft}
            className="text-3xl md:text-4xl lg:text-5xl font-bold leading-tight text-ink"
          >
            {definition}
          </motion.p>
          <motion.p
            key={`answer-${turn}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.25, delay: 0.1 }}
            className="px-4 py-2 rounded-2xl bg-violet-50 text-xl md:text-2xl text-ink-soft"
          >
            Respuesta: <span className="font-display font-extrabold text-violet-700">{word}</span>
          </motion.p>
        </>
      )}
    </div>
  );
});

// The three prizes and how many correct words each needs; a prize lights up
// and pops when it is unlocked.
const PrizeLadder = memo(function PrizeLadder({
  prizes,
  levels,
  unlocked,
}: {
  prizes: PrizeType[];
  levels: number[];
  unlocked: number;
}) {
  return (
    <div className="flex flex-wrap justify-center lg:justify-start gap-3">
      {prizes.map((prize, i) => {
        const won = i < unlocked;
        return (
          <motion.div
            key={prize.slug}
            animate={won ? { scale: [1, 1.25, 1], rotate: [0, -8, 0] } : { scale: 1, rotate: 0 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            title={`${prize.name}: ${levels[i]} aciertos`}
            className={`flex items-center gap-2 pl-2 pr-4 py-1.5 rounded-full border-2 font-display font-bold text-lg transition-colors ${
              won
                ? "bg-amber-100 border-amber-300 text-amber-700 shadow-[0_4px_0_#fcd34d]"
                : "bg-white border-violet-100 text-ink-soft shadow-soft"
            }`}
          >
            <span className={`text-3xl leading-none ${won ? "" : "grayscale opacity-60"}`}>{prize.emoji}</span>
            {won ? "¡Ganado!" : `${levels[i]} aciertos`}
          </motion.div>
        );
      })}
    </div>
  );
});

const MarkButtons = memo(function MarkButtons({
  disabled,
  onCorrect,
  onPass,
  onWrong,
}: {
  disabled: boolean;
  onCorrect: () => void;
  onPass: () => void;
  onWrong: () => void;
}) {
  return (
    <div className="flex flex-wrap justify-center lg:justify-start gap-4 mt-1">
      <Button variant="green" size="lg" onClick={onCorrect} disabled={disabled}>
        Correcta
      </Button>
      <Button variant="amber" size="lg" onClick={onPass} disabled={disabled}>
        Pasar
      </Button>
      <Button variant="red" size="lg" onClick={onWrong} disabled={disabled}>
        Incorrecta
      </Button>
    </div>
  );
});
