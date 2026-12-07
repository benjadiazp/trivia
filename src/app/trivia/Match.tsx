"use client";

import { useEffect, useState } from "react";

import { GameState, Question as QuestionType } from "@/types";
import Question from "./Question";
import {
  PhoneIcon,
  QuestionMarkCircleIcon,
  ScaleIcon,
  UsersIcon,
  XMarkIcon,
} from "@heroicons/react/24/solid";
import PowerUp from "./PowerUp";

import Prize from "./Prize";
import LostOverlay from "./LostOverlay";
import CorrectOverlay from "./CorrectOverlay";
import { celebrateCorrect } from "../celebrate";
import { playSfx, unlockSfx } from "../sfx";
import { Prize as PrizeType, pickPrize } from "@/data/prizes";
import useSpeech from "../useSpeech";
import SpeechControls from "../SpeechControls";

const questionToSpeech = (question: QuestionType) =>
  [
    question.question,
    ...question.answers.map(
      (answer, index) => `${String.fromCharCode(65 + index)}: ${answer}.`
    ),
  ].join(" ");

export default function Match({ questions }: { questions: QuestionType[] }) {
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0); // [0, 1, 2, 3]
  const [currentQuestion, setCurrentQuestion] = useState<QuestionType>(
    questions[0]
  );
  const [gameState, setGameState] = useState<GameState>("ready");
  const speech = useSpeech();
  const { speak, cancel } = speech;
  const started = gameState !== "ready";

  // Read each question (and its options) aloud when it appears. This also
  // re-reads the remaining options after using 50/50.
  useEffect(() => {
    if (started) speak(questionToSpeech(currentQuestion));
  }, [currentQuestion, started, speak]);

  // Stop reading when the game is paused (options are hidden) or answered.
  useEffect(() => {
    if (gameState !== "playing") cancel();
  }, [gameState, cancel]);

  // Choose the prize on the client (random, so not during server rendering)
  // and preload its photo while the player reaches the last question.
  const [prize, setPrize] = useState<PrizeType | null>(null);
  useEffect(() => setPrize(pickPrize()), []);
  const isLastQuestion = currentQuestionIndex === questions.length - 1;
  useEffect(() => {
    if (prize && isLastQuestion) new window.Image().src = prize.src;
  }, [prize, isLastQuestion]);

  useEffect(() => {
    if (gameState === "finished" && prize) speak(`¡Ganaste ${prize.name}!`);
  }, [gameState, prize, speak]);

  useEffect(() => {
    if (gameState === "finished") playSfx("fanfare");
  }, [gameState]);

  // Whether the player picked a wrong answer (vs. running out of time).
  const [answeredWrong, setAnsweredWrong] = useState(false);
  const correctAnswer =
    currentQuestion.answers[currentQuestion.correctAnswerIndex];
  // Buzzer (or time-up sound) right away, then the sad trombone when the
  // "¡Perdiste!" title slams in.
  useEffect(() => {
    if (gameState !== "failed") return;
    if (!answeredWrong) playSfx("timeUp");
    const timer = setTimeout(() => playSfx("gameOver"), 1400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState]);

  useEffect(() => {
    if (gameState === "failed") {
      speak(
        `${answeredWrong ? "¡Perdiste!" : "¡Se acabó el tiempo!"} La respuesta correcta era ${correctAnswer}.`
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState]);

  const [showHint, setShowHint] = useState(false);
  useEffect(() => setShowHint(false), [currentQuestion._id]);

  const speechControls = (
    <SpeechControls
      enabled={speech.enabled}
      supported={speech.supported}
      onToggle={() => speech.setEnabled(!speech.enabled)}
      onRepeat={
        gameState === "playing"
          ? () => speak(questionToSpeech(currentQuestion))
          : undefined
      }
    />
  );

  if (gameState === "finished" && prize) {
    return (
      <>
        {speechControls}
        <Prize prize={prize} onPlayAgain={() => window.location.reload()} />
      </>
    );
  }

  const applyFiftyFifty = () => {
    playSfx("powerUp");
    const correctAnswer =
      currentQuestion.answers[currentQuestion.correctAnswerIndex];
    const wrongAnswers = currentQuestion.answers
      .filter((answer) => answer !== correctAnswer)
      .sort(() => Math.random() - 0.5);
    wrongAnswers.splice(0, Math.ceil(wrongAnswers.length / 2));
    const newIndexOfCorrectAnswer = Math.round(
      Math.random() * wrongAnswers.length
    );
    wrongAnswers.splice(newIndexOfCorrectAnswer, 0, correctAnswer);
    setCurrentQuestion({
      ...currentQuestion,
      answers: wrongAnswers,
      correctAnswerIndex: newIndexOfCorrectAnswer,
    });
  };

  if (gameState === "ready") {
    return (
      <>
        {speechControls}
        <div className="min-h-screen flex flex-col items-center justify-center gap-8 p-8">
          <h1 className="text-6xl md:text-8xl font-black text-violet-900">
            Trivia
          </h1>
          <p className="text-2xl text-violet-700">
            {questions.length} preguntas · cada vez más difíciles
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
      </>
    );
  }

  return (
    <>
      {speechControls}
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-4 md:p-6">
        {/* Progress: one step per question */}
        <div className="flex flex-col items-center gap-2">
          <div className="flex gap-1.5">
            {questions.map((question, index) => (
              <div
                key={question._id}
                className={`h-3 w-6 md:w-10 rounded-full ${
                  index < currentQuestionIndex
                    ? "bg-green-500"
                    : index === currentQuestionIndex
                    ? "bg-violet-600"
                    : "bg-violet-200"
                }`}
              />
            ))}
          </div>
          <p className="text-xl font-semibold text-violet-700">
            Pregunta {currentQuestionIndex + 1} de {questions.length}
          </p>
        </div>

        {/* Power-ups */}
        <div className="flex flex-row items-center justify-center gap-4">
          {currentQuestion.hint && (
            <PowerUp
              disabled={gameState !== "playing"}
              onPowerUp={() => {
                playSfx("powerUp");
                setShowHint(true);
                speak(`Pista: ${currentQuestion.hint}`);
              }}
            >
              <QuestionMarkCircleIcon className="w-8 h-8" />
              Pista
            </PowerUp>
          )}
          <PowerUp disabled={gameState !== "playing"} onPowerUp={() => {
              playSfx("powerUp");
              setGameState("paused");
            }}>
            <PhoneIcon className="w-8 h-8" />
            Llamada
          </PowerUp>
          <PowerUp disabled={gameState !== "playing"} onPowerUp={() => {
              playSfx("powerUp");
              setGameState("paused");
            }}>
            <UsersIcon className="w-8 h-8" />
            Público
          </PowerUp>
          <PowerUp disabled={gameState !== "playing"} onPowerUp={applyFiftyFifty}>
            <ScaleIcon className="w-8 h-8" />
            50/50
          </PowerUp>
        </div>

        {/* The timer keeps running while the hint is shown. */}
        {showHint && currentQuestion.hint && (
          <div className="animate-pop flex items-center gap-4 px-6 py-4 rounded-2xl bg-amber-100 border-2 border-amber-300 text-2xl text-amber-900 shadow">
            <QuestionMarkCircleIcon className="w-8 h-8 shrink-0" />
            <span>
              <strong>Pista:</strong> {currentQuestion.hint}
            </span>
            <button
              className="ml-2 h-8 w-8 text-amber-700 hover:text-amber-900"
              onClick={() => setShowHint(false)}
            >
              <span className="sr-only">Cerrar pista</span>
              <XMarkIcon />
            </button>
          </div>
        )}

        <Question
          question={currentQuestion}
          onAnswer={(isCorrect) => {
            if (isCorrect) {
              celebrateCorrect();
              playSfx("correct");
            } else {
              setAnsweredWrong(true);
              playSfx("wrong");
            }
            setGameState(isCorrect ? "correct" : "failed");
          }}
          gameState={gameState}
          setGameState={setGameState}
        />

        {gameState === "correct" && (
          <CorrectOverlay
            questionNumber={currentQuestionIndex + 1}
            totalQuestions={questions.length}
            isLastQuestion={isLastQuestion}
            onContinue={() => {
              if (isLastQuestion) {
                setGameState("finished");
                return;
              }
              playSfx("next");
              setCurrentQuestionIndex((i) => i + 1);
              setCurrentQuestion(questions[currentQuestionIndex + 1]);
              setGameState("playing");
            }}
          />
        )}
        {gameState === "failed" && (
          <LostOverlay
            timedOut={!answeredWrong}
            correctAnswer={correctAnswer}
            questionNumber={currentQuestionIndex + 1}
            totalQuestions={questions.length}
            onPlayAgain={() => window.location.reload()}
          />
        )}
      </div>
    </>
  );
}
