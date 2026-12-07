"use client";
import { memo, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { GameState, Question as QuestionType } from "@/types";
import useInterval from "../useInterval";
import useKeyboard from "../useKeyboard";
import { PauseIcon, PlayIcon } from "@heroicons/react/24/solid";
import { playSfx } from "../sfx";
import { springPop, springSoft } from "../ui/motion";
import { optionColor } from "./optionColors";
import KeyboardHint from "../ui/KeyboardHint";

const CORRECT = { fill: "#22c55e", edge: "#15803d" };
const WRONG = { fill: "#f43f5e", edge: "#be123c" };

type AnswerLook = "idle" | "correct" | "wrong" | "dimmed";

const answerLook = (
  index: number,
  question: QuestionType,
  gameState: GameState,
  selectedAnswer: number | null
): AnswerLook => {
  const revealed = gameState === "failed" || gameState === "correct";
  if (!revealed) return "idle";
  if (index === question.correctAnswerIndex) return "correct";
  if (index === selectedAnswer) return "wrong";
  return "dimmed";
};

const LOOK_ANIMATION = {
  idle: { opacity: 1, scale: 1, x: 0 },
  correct: { opacity: 1, scale: [1, 1.06, 1.02], x: 0 },
  wrong: { opacity: 1, scale: 1, x: [0, -14, 12, -8, 6, 0] },
  dimmed: { opacity: 0.3, scale: 0.97, x: 0 },
};

// The countdown lives in its own component: it updates 100 times a second,
// and only this small piece should redraw that often.
const Countdown = memo(function Countdown({
  total,
  running,
  onTick,
  onTimeout,
  onUrgentChange,
}: {
  total: number;
  running: boolean;
  onTick: (seconds: number) => void;
  onTimeout: () => void;
  onUrgentChange: (urgent: boolean) => void;
}) {
  const [seconds, setSeconds] = useState(total);
  const interval = useInterval(() => setSeconds((s) => (s > 0 ? s - 0.01 : 0)), 10);

  useEffect(() => {
    if (running) interval.start();
    else interval.stop();
    return interval.stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  useEffect(() => {
    onTick(seconds);
    if (seconds === 0 && running) onTimeout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds]);

  // Tick once per second during the last 10 seconds.
  const wholeSeconds = Math.ceil(seconds);
  const urgent = wholeSeconds <= 10;
  useEffect(() => {
    onUrgentChange(urgent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urgent]);
  useEffect(() => {
    if (running && wholeSeconds <= 10 && wholeSeconds > 0) playSfx("tick");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wholeSeconds]);

  const remaining = Math.max(0, Math.min(1, seconds / total));
  const barColor =
    remaining > 0.5
      ? "from-emerald-300 to-emerald-500"
      : remaining > 0.2
      ? "from-amber-300 to-amber-400"
      : "from-rose-400 to-rose-500";

  return (
    <>
      <div className="flex-1 h-6 rounded-full bg-white border-2 border-violet-100 p-1 overflow-hidden shadow-soft">
        <div
          className={`h-full w-full origin-left rounded-full bg-linear-to-r ${barColor}`}
          style={{ transform: `scaleX(${remaining})` }}
        />
      </div>
      <motion.div
        key={urgent ? wholeSeconds : "calm"}
        initial={urgent ? { scale: 1.45 } : false}
        animate={{ scale: 1 }}
        transition={springPop}
        className={`w-20 h-20 shrink-0 grid place-items-center rounded-full border-4 bg-white font-display font-extrabold text-4xl tabular-nums shadow-soft ${
          urgent ? "border-rose-300 text-rose-500" : remaining <= 0.5 ? "border-amber-200 text-amber-500" : "border-violet-100 text-violet-600"
        }`}
      >
        {wholeSeconds}
      </motion.div>
    </>
  );
});

export default function Question({
  question,
  removed,
  onAnswer,
  onTimeout,
  onUrgentChange,
  gameState,
  setGameState,
}: {
  question: QuestionType;
  removed: number[]; // options taken away by 50/50
  // secondsUsed: question time spent before answering (pauses excluded)
  onAnswer: (isCorrect: boolean, secondsUsed: number) => void;
  onTimeout: () => void;
  onUrgentChange: (urgent: boolean) => void; // last 10 seconds
  gameState: GameState;
  setGameState: (gameState: GameState) => void;
}) {
  const totalTime = question.time ?? 60;
  const secondsLeft = useRef(totalTime);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);

  // Reset only when the question itself changes.
  useEffect(() => {
    secondsLeft.current = totalTime;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedAnswer(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question._id]);

  const paused = gameState === "paused";

  const choose = (index: number) => {
    setSelectedAnswer(index);
    onAnswer(index === question.correctAnswerIndex, totalTime - secondsLeft.current);
  };

  // Host shortcuts: the option's letter answers, the space bar pauses.
  useKeyboard((key) => {
    if (key === " " && (gameState === "playing" || paused)) {
      setGameState(paused ? "playing" : "paused");
      return true;
    }
    const index = "abcdefg".indexOf(key);
    if (key.length !== 1 || index === -1 || gameState !== "playing") return;
    if (index >= question.answers.length || removed.includes(index)) return;
    choose(index);
    return true;
  });

  return (
    <div className="w-full max-w-6xl flex flex-col gap-5">
      {/* Timer */}
      <div className="flex items-center gap-4">
        <Countdown
          key={question._id}
          total={totalTime}
          running={gameState === "playing"}
          onTick={(s) => (secondsLeft.current = s)}
          onTimeout={onTimeout}
          onUrgentChange={onUrgentChange}
        />
        {(gameState === "playing" || paused) && (
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.85 }}
            className="h-12 w-12 p-2.5 rounded-full bg-white border-2 border-violet-100 shadow-soft text-violet-400 hover:text-violet-600"
            onClick={() => setGameState(paused ? "playing" : "paused")}
          >
            <span className="sr-only">{paused ? "Reanudar" : "Pausar"}</span>
            {paused ? <PlayIcon /> : <PauseIcon />}
          </motion.button>
        )}
      </div>

      {/* Question */}
      <motion.h2
        key={`question-${question._id}`}
        initial={{ opacity: 0, y: 24, filter: "blur(8px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={springSoft}
        className={`font-display font-extrabold text-4xl md:text-6xl text-center leading-tight transition-colors ${
          gameState === "failed" ? "text-rose-500" : "text-ink"
        }`}
      >
        {question.question}
      </motion.h2>

      {/* Answers: they enter one by one; after 50/50 the removed ones shrink
          away and the rest slide into place, keeping their letters. */}
      <div key={`answers-${question._id}`} className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <AnimatePresence initial mode="popLayout">
          {question.answers.map((alternative, index) => {
            if (removed.includes(index)) return null;
            const look = answerLook(index, question, gameState, selectedAnswer);
            const option = optionColor(index);
            const colors = look === "correct" ? CORRECT : look === "wrong" ? WRONG : option;
            const enabled = gameState === "playing";
            return (
              <motion.button
                key={alternative}
                layout
                initial={{ opacity: 0, x: index % 2 === 0 ? -40 : 40, scale: 0.95 }}
                animate={LOOK_ANIMATION[look]}
                exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.25 } }}
                transition={
                  look === "idle"
                    ? { ...springSoft, delay: 0.15 + index * 0.08 }
                    : look === "dimmed"
                    ? springSoft
                    : // multi-step bounce and shake: springs only support two keyframes
                      { duration: 0.45, ease: "easeOut" }
                }
                whileHover={enabled ? { scale: 1.03, y: -3 } : undefined}
                whileTap={enabled ? { y: 5, boxShadow: `0 2px 0 ${colors.edge}` } : undefined}
                disabled={!enabled}
                style={{ background: colors.fill, boxShadow: `0 7px 0 ${colors.edge}` }}
                className={`group flex items-center gap-4 p-4 md:px-6 md:py-5 rounded-3xl text-left text-2xl md:text-4xl font-display font-bold disabled:cursor-default ${
                  look === "idle" || look === "dimmed" ? option.text : "text-white"
                }`}
                onClick={() => choose(index)}
              >
                <span
                  className="shrink-0 w-12 h-12 md:w-14 md:h-14 rounded-2xl grid place-items-center bg-white font-extrabold transition-transform group-hover:rotate-[-8deg]"
                  style={{ color: colors.edge }}
                >
                  {look === "correct" ? "✓" : look === "wrong" ? "✗" : String.fromCharCode(65 + index)}
                </span>
                <span data-answer className={paused ? "blur-md select-none" : ""}>
                  {paused ? "???" : alternative}
                </span>
              </motion.button>
            );
          })}
        </AnimatePresence>
      </div>
      <KeyboardHint
        keys={[
          [`A–${String.fromCharCode(64 + question.answers.length)}`, "responder"],
          ["Espacio", "pausa"],
          ["R", "repetir"],
        ]}
      />
    </div>
  );
}
