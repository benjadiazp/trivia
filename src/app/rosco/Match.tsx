"use client";
import { Word } from "@/types";
import { Definition } from "@/data/definitions";
import { useInterval } from "@mantine/hooks";
import { useEffect, useRef, useState } from "react";
import Wheel from "./Wheel";
import RoscoFinale from "./RoscoFinale";
import TeamsFinale from "../trivia/TeamsFinale";
import GameSetup, { SetupResult } from "../GameSetup";
import { playSfx, unlockSfx, useTensionMusic } from "../sfx";
import { addRecord } from "../records";
import useSpeech from "../useSpeech";
import {
  ROSCO_COMPLETED,
  ROSCO_TIME_UP,
  rating,
  roscoScoreToSpeech,
  turnToSpeech,
  wordToSpeech,
} from "../spokenText.mjs";
import SpeechControls from "../SpeechControls";

const TIME_LIMIT = 180;

type RoundResult = {
  name: string;
  words: Word[];
  timedOut: boolean;
  secondsLeft: number;
};

const guessedIn = (words: Word[]) => words.filter((w) => w.state === "guessed").length;

// One wheel per player. With two teams, each letter gets a different word
// for each team.
const buildWordSets = (definitions: Record<string, Definition[]>, players: number) => {
  const sets: Word[][] = Array.from({ length: players }, () => []);
  for (const [letter, options] of Object.entries(definitions)) {
    const shuffled = [...options].sort(() => Math.random() - 0.5);
    sets.forEach((set, i) => {
      const pick = shuffled[i % shuffled.length];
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
  const speech = useSpeech("rosco");
  const letters = Object.keys(definitions).length;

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
          onStart={(result) => {
            speech.unlock();
            unlockSfx();
            playSfx("start");
            setSetup(result);
          }}
        />
      </>
    );
  }

  return (
    <RoscoGame
      key={round}
      setup={setup}
      wordSets={buildWordSets(definitions, setup.names.length)}
      onPlayAgain={() => {
        playSfx("start");
        setRound((r) => r + 1);
      }}
      onChangeSetup={() => setSetup(null)}
    />
  );
}

function RoscoGame({
  setup,
  wordSets: initialWordSets,
  onPlayAgain,
  onChangeSetup,
}: {
  setup: SetupResult;
  wordSets: Word[][];
  onPlayAgain: () => void;
  onChangeSetup: () => void;
}) {
  const [wordSets] = useState(initialWordSets);
  const [player, setPlayer] = useState(0);
  const [results, setResults] = useState<RoundResult[]>([]);
  const [roundActive, setRoundActive] = useState(true);
  const [recordPosition, setRecordPosition] = useState(-1);
  const speech = useSpeech("rosco");
  const { speak } = speech;
  const teamsMode = setup.mode === "teams";
  const lastResult = results[results.length - 1];
  const allDone = results.length === setup.names.length;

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
      speak([outcome, `${result.name} acertó ${guessed}. Ahora le toca a ${setup.names[all.length]}.`]);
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
          ? `¡Empate! Ambos equipos acertaron ${scores[0]}.`
          : `¡Gana ${best.name} con ${guessedIn(best.words)} aciertos!`
      );
    }
  };

  const startNextPlayer = () => {
    playSfx("start");
    setPlayer((p) => p + 1);
    setRoundActive(true);
  };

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
        active={roundActive}
        onFinish={finishRound}
      />
      {!roundActive && lastResult && (
        <RoscoFinale
          words={lastResult.words}
          timedOut={lastResult.timedOut}
          secondsLeft={lastResult.secondsLeft}
          playerName={teamsMode ? lastResult.name : undefined}
          recordPosition={allDone ? recordPosition : -1}
          actions={
            allDone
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
  active,
  onFinish,
}: {
  name: string;
  showName: boolean;
  initialWords: Word[];
  active: boolean;
  onFinish: (result: RoundResult) => void;
}) {
  const [words, setWords] = useState<Word[]>(initialWords);
  const [currentWordIndex, setCurrentWordIndex] = useState<number>(0);
  const [currentWord, setCurrentWord] = useState<Word>(initialWords[0]);
  const [seconds, setSeconds] = useState<number>(TIME_LIMIT);
  // Increases every time a word is presented, so a word is read again even
  // when it comes back after "Pasar".
  const [turn, setTurn] = useState<number>(0);
  const [playing, setPlaying] = useState(true);
  const finished = useRef(false);

  const speech = useSpeech("rosco");
  const { speak, preload } = speech;

  // The whole wheel is small (about 1.5 MB): download every definition's
  // recording at the start so no letter waits for the network.
  useEffect(() => {
    preload([turnToSpeech(name), ...initialWords.map(wordToSpeech)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preload]);

  useTensionMusic(playing && active, seconds <= 30);

  useEffect(() => {
    if (playing) {
      const line = wordToSpeech(currentWord);
      speak(turn === 0 && showName ? [turnToSpeech(name), line] : line);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);

  // No cancel when the round ends: the end-of-round announcement starts right
  // away and already interrupts the last definition.

  const interval = useInterval(() => setSeconds((s) => (s > 0 ? s - 0.01 : 0)), 10);

  useEffect(() => {
    if (playing) interval.start();
    else interval.stop();
    return interval.stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const finish = (finalWords: Word[], timedOut: boolean) => {
    if (finished.current) return;
    finished.current = true;
    setPlaying(false);
    onFinish({ name, words: finalWords, timedOut, secondsLeft: seconds });
  };

  useEffect(() => {
    if (seconds === 0 && playing) finish(words, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds]);

  // Tick once per second during the last 10 seconds.
  const wholeSeconds = Math.ceil(seconds);
  useEffect(() => {
    if (playing && wholeSeconds <= 10 && wholeSeconds > 0) playSfx("tick");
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
    playSfx(state === "guessed" ? "correct" : state === "failed" ? "wrong" : "pass");
    const newWords = words.map((word, index) =>
      index === currentWordIndex ? { ...word, state } : word
    );
    setWords(newWords);
    nextWord(newWords);
  };

  const guessedCount = guessedIn(words);

  return (
    <>
      <SpeechControls
        enabled={speech.enabled}
        supported={speech.supported}
        onToggle={() => speech.setEnabled(!speech.enabled)}
        onRepeat={playing ? () => speak(wordToSpeech(currentWord)) : undefined}
      />
      <div className="min-h-screen w-full flex flex-col lg:flex-row items-center justify-center gap-6 lg:gap-16 p-6 pt-16 lg:p-10">
        <Wheel words={words} currentWordIndex={currentWordIndex}>
          <div className="text-center">
            <div
              className={`text-[min(12vw,9vh)] lg:text-[min(7vw,12vh)] font-black tabular-nums leading-none ${
                seconds <= 30 ? "text-red-600" : "text-violet-900"
              } ${seconds <= 10 && playing ? "animate-pulse" : ""}`}
            >
              {Math.ceil(seconds)}
            </div>
            <div className="text-xl text-violet-600 mt-2">
              {guessedCount} {guessedCount === 1 ? "acierto" : "aciertos"}
            </div>
          </div>
        </Wheel>
        <div className="w-full max-w-2xl flex flex-col items-center lg:items-start gap-6 text-center lg:text-left">
          {showName && (
            <div className="px-5 py-2 rounded-full bg-violet-600 text-white text-2xl font-bold">
              Turno de {name}
            </div>
          )}
          <div className="text-3xl md:text-4xl font-bold text-blue-600">
            Con la {currentWord.letter}
          </div>
          <div
            key={turn}
            className="animate-pop text-3xl md:text-5xl font-semibold leading-tight text-violet-950"
          >
            {currentWord.definition}
          </div>
          <div className="text-2xl text-violet-500">
            Respuesta: <span className="font-bold text-violet-800">{currentWord.word}</span>
          </div>
          <div className="flex flex-wrap justify-center lg:justify-start gap-4 mt-2">
            <button
              className="px-8 py-5 text-2xl font-bold bg-green-500 text-white rounded-2xl shadow-lg hover:bg-green-600"
              onClick={() => markWord("guessed")}
              disabled={!playing}
            >
              Correcta
            </button>
            <button
              className="px-8 py-5 text-2xl font-bold bg-amber-400 text-amber-950 rounded-2xl shadow-lg hover:bg-amber-500"
              onClick={() => markWord("unanswered")}
              disabled={!playing}
            >
              Pasar
            </button>
            <button
              className="px-8 py-5 text-2xl font-bold bg-red-500 text-white rounded-2xl shadow-lg hover:bg-red-600"
              onClick={() => markWord("failed")}
              disabled={!playing}
            >
              Incorrecta
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
