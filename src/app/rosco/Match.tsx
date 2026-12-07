"use client";
import { Word } from "@/types";
import { useInterval } from "@mantine/hooks";
import { useEffect, useState } from "react";
import Wheel from "./Wheel";
import RoscoFinale, { rating } from "./RoscoFinale";
import { playSfx, unlockSfx } from "../sfx";
import useSpeech from "../useSpeech";
import SpeechControls from "../SpeechControls";

// Only the letter and definition are read: saying the word would give it away.
// The letter is kept because the player can't see the screen.
const wordToSpeech = (word: Word) => `${word.letter}. ${word.definition}`;

const timeLimit = 180;

export default function Match({ wordsData }: { wordsData: Word[] }) {
  const [words, setWords] = useState<Word[]>(wordsData);
  const [currentWordIndex, setCurrentWordIndex] = useState<number>(0); // [0, 1, 2, 3]
  const [currentWord, setCurrentWord] = useState<Word>(words[0]);
  const [seconds, setSeconds] = useState<number>(timeLimit);

  // Increases every time a word is presented, so a word is read again even
  // when it comes back after "Pasar".
  const [turn, setTurn] = useState<number>(0);

  const [gameState, setGameState] = useState<
    "ready" | "playing" | "success" | "failed"
  >("ready");
  const speech = useSpeech();
  const { speak, cancel } = speech;
  const finished = gameState === "success" || gameState === "failed";

  useEffect(() => {
    if (gameState === "playing") speak(wordToSpeech(currentWord));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, gameState, speak]);

  useEffect(() => {
    if (gameState !== "playing") cancel();
  }, [gameState, cancel]);

  // Announce the result. Runs after the cancel above, so it isn't cut off.
  useEffect(() => {
    if (!finished) return;
    const guessed = words.filter((w) => w.state === "guessed").length;
    speak(
      `${gameState === "failed" ? "¡Se acabó el tiempo!" : "¡Rosco completado!"} ` +
        `Acertaste ${guessed} de ${words.length}. ${rating(guessed, words.length)}`
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const interval = useInterval(
    () => setSeconds((s) => (s > 0 ? s - 0.01 : 0)),
    10
  );

  useEffect(() => {
    if (seconds === 0 && gameState === "playing") {
      setGameState("failed");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds]);

  useEffect(() => {
    if (gameState === "playing") {
      interval.start();
    } else {
      interval.stop();
    }
    return () => {
      interval.stop();
    };
  }, [gameState]);

  const nextWord = (words: Word[]) => {
    const newCurrentWordIndex = currentWordIndex + 1;
    const newCurrentWord =
      words.find(
        (word, index) =>
          index >= newCurrentWordIndex && word.state === "unanswered"
      ) ||
      words.find(
        (word, index) =>
          index < newCurrentWordIndex && word.state === "unanswered"
      );
    if (!newCurrentWord) {
      setGameState("success");
      return;
    }
    setCurrentWordIndex(words.indexOf(newCurrentWord));
    setCurrentWord(newCurrentWord);
    setTurn((t) => t + 1);
  };

  const guessedCount = words.filter((word) => word.state === "guessed").length;

  // Tick once per second during the last 10 seconds.
  const wholeSeconds = Math.ceil(seconds);
  useEffect(() => {
    if (gameState === "playing" && wholeSeconds <= 10 && wholeSeconds > 0) {
      playSfx("tick");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wholeSeconds]);

  const markWord = (state: Word["state"]) => {
    playSfx(state === "guessed" ? "correct" : state === "failed" ? "wrong" : "pass");
    const newWords = words.map((word, index) =>
      index === currentWordIndex ? { ...word, state } : word
    );
    setWords(newWords);
    nextWord(newWords);
  };

  return (
    <>
      <SpeechControls
        enabled={speech.enabled}
        supported={speech.supported}
        onToggle={() => speech.setEnabled(!speech.enabled)}
        onRepeat={
          gameState === "playing"
            ? () => speak(wordToSpeech(currentWord))
            : undefined
        }
      />
      {gameState === "ready" ? (
        <div className="min-h-screen w-full flex flex-col items-center justify-center gap-8 p-8 text-center">
          <h1 className="text-6xl md:text-8xl font-black text-violet-900">
            Rosco
          </h1>
          <p className="text-2xl text-violet-700">
            {words.length} letras · {timeLimit / 60} minutos
          </p>
          <button
            className="px-12 py-6 text-3xl font-bold bg-green-500 text-white rounded-2xl shadow-lg hover:bg-green-600 hover:scale-105 transition-transform"
            onClick={() => {
              speech.unlock();
              unlockSfx();
              playSfx("start");
              setGameState("playing");
            }}
          >
            Comenzar
          </button>
        </div>
      ) : (
        <div className="min-h-screen w-full flex flex-col lg:flex-row items-center justify-center gap-6 lg:gap-16 p-6 lg:p-10">
          <Wheel words={words} currentWordIndex={currentWordIndex}>
            <div className="text-center">
              <div
                className={`text-[min(12vw,9vh)] lg:text-[min(7vw,12vh)] font-black tabular-nums leading-none ${
                  seconds <= 30 ? "text-red-600" : "text-violet-900"
                } ${seconds <= 10 && gameState === "playing" ? "animate-pulse" : ""}`}
              >
                {Math.ceil(seconds)}
              </div>
              <div className="text-xl text-violet-600 mt-2">
                {guessedCount} {guessedCount === 1 ? "acierto" : "aciertos"}
              </div>
            </div>
          </Wheel>
          <div className="w-full max-w-2xl flex flex-col items-center lg:items-start gap-6 text-center lg:text-left">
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
              Respuesta:{" "}
              <span className="font-bold text-violet-800">{currentWord.word}</span>
            </div>
            <div className="flex flex-wrap justify-center lg:justify-start gap-4 mt-2">
              <button
                className="px-8 py-5 text-2xl font-bold bg-green-500 text-white rounded-2xl shadow-lg hover:bg-green-600"
                onClick={() => markWord("guessed")}
              >
                Correcta
              </button>
              <button
                className="px-8 py-5 text-2xl font-bold bg-amber-400 text-amber-950 rounded-2xl shadow-lg hover:bg-amber-500"
                onClick={() => markWord("unanswered")}
              >
                Pasar
              </button>
              <button
                className="px-8 py-5 text-2xl font-bold bg-red-500 text-white rounded-2xl shadow-lg hover:bg-red-600"
                onClick={() => markWord("failed")}
              >
                Incorrecta
              </button>
            </div>
          </div>
        </div>
      )}
      {finished && (
        <RoscoFinale
          words={words}
          timedOut={gameState === "failed"}
          secondsLeft={seconds}
          // A fresh page load also picks a new random word for each letter.
          onPlayAgain={() => window.location.reload()}
        />
      )}
    </>
  );
}
