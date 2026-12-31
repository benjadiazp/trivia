"use client";

import { useEffect, useRef, useState } from "react";
import {
  PhoneIcon,
  QuestionMarkCircleIcon,
  ScaleIcon,
  UsersIcon,
  XMarkIcon,
} from "@heroicons/react/24/solid";

import { Category, GameState, Question as QuestionType } from "@/types";
import { Prize as PrizeType, PrizeTier, findPrize, pickPrize } from "@/data/prizes";
import Question, { questionSeconds } from "./Question";
import PowerUp from "./PowerUp";
import Prize from "./Prize";
import LostOverlay from "./LostOverlay";
import CorrectOverlay from "./CorrectOverlay";
import TeamsFinale from "./TeamsFinale";
import { AudiencePanel, CallPanel } from "./Lifelines";
import { Points, pointsFor, readingSeconds } from "./scoring";
import GameSetup, { SetupResult } from "../GameSetup";
import { celebrateCorrect } from "../celebrate";
import { Lifeline, TriviaState, TriviaTeam as Team, readTrivia } from "../checkpoint";
import { storedCheckpoint } from "../checkpointStore";
import createCountdown from "../countdown";
import useCheckpoint from "../useCheckpoint";
import usePauseWhenHidden from "../usePauseWhenHidden";
import { playSfx, unlockSfx, useTensionMusic } from "../sfx";
import { addRecord } from "../records";
import { leastRecentFirst, rememberPlayed, shuffle } from "../recentlyPlayed";
import useSpeech from "../useSpeech";
import {
  correctAnswerToSpeech,
  hintToSpeech,
  prizeToSpeech,
  questionToSpeech,
  reducedQuestionToSpeech,
  remainingOptionsToSpeech,
  randomReaction,
  securedToSpeech,
  streakToSpeech,
  turnToSpeech,
  TIE,
  winnerToSpeech,
} from "../spokenText.mjs";
import SpeechControls from "../SpeechControls";
import { AnimatePresence, motion } from "motion/react";
import AnimatedNumber from "../ui/AnimatedNumber";
import { popIn, springPop } from "../ui/motion";

const CATEGORIES: Category[] = [
  "Escrituras Hebreas",
  "Vida de Jesús",
  "Congregación cristiana",
  "Profecías y enseñanzas",
];
const SOLO_QUESTIONS = 15; // the prize ladder: safe levels at 5, 10 and 15
const TEAM_QUESTIONS = 16; // 8 per team, alternating
const SAFE_EVERY = 5;

// A game cut by a reload or a crash, to go on with (null: nothing usable).
const readSaved = (questions: QuestionType[]) =>
  readTrivia(storedCheckpoint("trivia"), Date.now(), { questions, secondsFor: questionSeconds, findPrize });
type Resume = NonNullable<ReturnType<typeof readSaved>>;

// Random questions from the category, preferring ones not played recently,
// ordered from easiest to hardest.
const pickQuestions = (all: QuestionType[], category: string | null, count: number) =>
  leastRecentFirst("trivia", all.filter((q) => !category || q.category === category), (q) => q._id)
    .slice(0, count)
    .sort((a, b) => a.difficulty - b.difficulty);

const formatPoints = (n: number) => n.toLocaleString("es");

export default function Match({ questions }: { questions: QuestionType[] }) {
  const [setup, setSetup] = useState<SetupResult | null>(null);
  const [round, setRound] = useState(0); // new value = new game with new questions
  const [resume, setResume] = useState<Resume | null>(null);
  const speech = useSpeech("trivia");

  const start = (result: SetupResult, saved: Resume | null) => {
    // These clicks count as the user gesture browsers need for audio.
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
          game="trivia"
          title="Trivia"
          subtitle={`${questions.length} preguntas bíblicas`}
          modeDescriptions={{
            solo: "15 preguntas cada vez más difíciles. Las preguntas 5 y 10 aseguran un premio.",
            teams: "16 preguntas por turnos. Gana el equipo con más puntos.",
          }}
          categories={CATEGORIES}
          findSaved={() => {
            const saved = readSaved(questions);
            if (!saved) return null;
            const { setup, index, questions: all } = saved;
            return {
              place: `${setup.names.join(" y ")} · ${index < all.length ? `Pregunta ${index + 1} de ${all.length}` : "Falta ver el final"}`,
              resume: () => start(setup, saved),
            };
          }}
          onStart={(result) => start(result, null)}
        />
      </>
    );
  }

  return (
    <TriviaGame
      key={round}
      setup={setup}
      resume={resume}
      questions={
        resume?.questions ??
        pickQuestions(questions, setup.category, setup.mode === "solo" ? SOLO_QUESTIONS : TEAM_QUESTIONS)
      }
      onPlayAgain={() => {
        playSfx("start");
        setResume(null);
        setRound((r) => r + 1);
      }}
      onChangeSetup={() => setSetup(null)}
    />
  );
}

function TriviaGame({
  setup,
  resume,
  questions: initialQuestions,
  onPlayAgain,
  onChangeSetup,
}: {
  setup: SetupResult;
  resume: Resume | null; // comes back paused
  questions: QuestionType[];
  onPlayAgain: () => void;
  onChangeSetup: () => void;
}) {
  const teamsMode = setup.mode === "teams";
  // Picked once per game (the parent re-renders with new picks on replay).
  const [questions] = useState(initialQuestions);
  // Remembered as soon as the game starts, so the next one picks others.
  useEffect(() => rememberPlayed("trivia", questions.map((q) => q._id)), [questions]);
  // Every question was answered, but the prize or the winner wasn't seen.
  const onlyEndLeft = resume?.index === questions.length;
  const firstIndex = onlyEndLeft ? questions.length - 1 : (resume?.index ?? 0);
  const [index, setIndex] = useState(firstIndex);
  const [current, setCurrent] = useState(questions[firstIndex]);
  const [clock, setClock] = useState(() => createCountdown(resume?.left ?? questionSeconds(questions[firstIndex])));
  const [gameState, setGameState] = useState<GameState>(onlyEndLeft ? "finished" : resume ? "paused" : "playing");
  const [teams, setTeams] = useState<Team[]>(
    () => resume?.teams ?? setup.names.map((name) => ({ name, score: 0, streak: 0, correct: 0, answered: 0, used: [] }))
  );
  const [answeredWrong, setAnsweredWrong] = useState(false);
  const [lastPoints, setLastPoints] = useState<Points | null>(null);
  const [showHint, setShowHint] = useState(resume?.hint ?? false);
  // Set while paused only when the call or the audience was cut by a reload:
  // it starts again as the game does.
  const [lifeline, setLifeline] = useState<"call" | "audience" | null>(resume?.lifeline ?? null);
  // Options taken away by 50/50 (indexes); the others keep their letters.
  const [removed, setRemoved] = useState<number[]>(resume?.removed ?? []);
  const [urgent, setUrgent] = useState(false);
  // Solo prize ladder: one animal per safe level, chosen at the start.
  const [prizes] = useState<PrizeType[]>(() => resume?.prizes ?? ([1, 2, 3] as PrizeTier[]).map(pickPrize));
  const [ending, setEnding] = useState<{ prize: PrizeType | null; won: boolean } | null>(
    onlyEndLeft ? { prize: teamsMode ? null : prizes[2], won: true } : null
  );
  const [recordPosition, setRecordPosition] = useState(-1);
  const readingAllowance = useRef(0);

  const speech = useSpeech("trivia");
  const { speak, cancel, preload } = speech;

  const turn = teamsMode ? index % teams.length : 0;
  const team = teams[turn];
  // This question is the one a reload cut.
  const resumed = resume !== null && index === firstIndex;
  const nextTeam = teams[(turn + 1) % teams.length];
  const isLastQuestion = index === questions.length - 1;
  const correctAnswer = current.answers[current.correctAnswerIndex];
  // Solo: safe levels reached so far (0–3).
  const safeLevel = Math.floor(team.correct / SAFE_EVERY);
  const securedPrize = safeLevel > 0 ? prizes[safeLevel - 1] : null;

  const updateTeam = (change: (team: Team) => Team) =>
    setTeams((all) => all.map((t, i) => (i === turn ? change(t) : t)));

  useTensionMusic(gameState === "playing", urgent);

  // The call and the audience have no pause: the question's clock is already
  // stopped there.
  usePauseWhenHidden(gameState === "playing", () => setGameState("paused"));

  // Read each question aloud when it appears. In team games, say whose turn
  // it is first.
  // After 50/50 the same question comes back with two options: the screen
  // shows them, so it isn't read again.
  // A game that comes back paused reads its question when it goes on.
  const lastReadId = useRef<string | null>(null);
  useEffect(() => {
    if (lastReadId.current === current._id) return;
    if (gameState !== "playing" && gameState !== "lifeline") return;
    lastReadId.current = current._id;
    const lines = removed.length ? reducedQuestionToSpeech(current, removed) : [questionToSpeech(current)];
    const reading = readingSeconds(lines.join(" "), speech.enabled);
    // A question that comes back is read twice: neither reading may cost
    // points for speed.
    const usedBefore = resumed && resume?.left != null ? questionSeconds(current) - resume.left : 0;
    readingAllowance.current = Math.min(usedBefore, reading) + reading;
    speak(teamsMode ? [turnToSpeech(team.name), ...lines] : lines);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, gameState]);

  // Stop reading when paused (options hidden) or answered.
  useEffect(() => {
    if (gameState !== "playing" && gameState !== "lifeline") cancel();
  }, [gameState, cancel]);

  // The host reacts to a correct answer: a secured prize, a streak of 3 or
  // more, or one of several cheers.
  useEffect(() => {
    if (gameState !== "correct") return;
    const secured =
      !teamsMode && !isLastQuestion && team.correct % SAFE_EVERY === 0
        ? prizes[team.correct / SAFE_EVERY - 1]
        : null;
    speak(
      secured
        ? securedToSpeech(secured.name)
        : team.streak >= 3
          ? streakToSpeech(team.streak)
          : randomReaction()
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState]);

  // A new question starts with no hint, lifeline panel or 50/50. (The one that
  // comes back after a reload keeps its own.)
  useEffect(() => {
    if (resumed) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShowHint(false);
    setLifeline(null);
    setRemoved([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current._id]);

  // Download the next question's recording while this one is played, plus
  // the short lines that may come right after an answer.
  useEffect(() => {
    const upcoming = questions[index + 1];
    preload([
      ...(upcoming ? [questionToSpeech(upcoming)] : []),
      ...(teamsMode ? teams.map((t) => turnToSpeech(t.name)) : []),
      "¡Perdiste!",
      "¡Incorrecto!",
      "¡Se acabó el tiempo!",
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, preload]);

  // Preload the photo of the next safe level a question ahead.
  useEffect(() => {
    if (teamsMode) return;
    const level = Math.floor((index + 1) / SAFE_EVERY);
    if ((index + 1) % SAFE_EVERY === 0 && prizes[level - 1]) {
      new window.Image().src = prizes[level - 1].src;
    }
  }, [index, teamsMode, prizes]);

  // Wrong answer / time-out sounds. In an individual game it's game over:
  // the sad trombone plays when "¡Perdiste!" slams in.
  useEffect(() => {
    if (gameState !== "failed") return;
    if (!answeredWrong) playSfx("timeUp");
    speak([
      answeredWrong ? (teamsMode ? "¡Incorrecto!" : "¡Perdiste!") : "¡Se acabó el tiempo!",
      correctAnswerToSpeech(correctAnswer),
    ]);
    if (teamsMode) return;
    const timer = setTimeout(() => playSfx("gameOver"), 1400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState]);

  // Save the result once the game is over.
  const saved = useRef(false);
  const saveRecord = () => {
    if (saved.current) return;
    saved.current = true;
    if (teamsMode) {
      const best = [...teams].sort((a, b) => b.score - a.score)[0];
      setRecordPosition(
        addRecord("trivia", {
          name: best.name,
          score: best.score,
          detail: `${best.correct} de ${best.answered} · equipos`,
        })
      );
    } else {
      setRecordPosition(
        addRecord("trivia", {
          name: team.name,
          score: team.score,
          detail: `${team.correct} de ${questions.length}`,
        })
      );
    }
  };

  // Only the end was left: the result hadn't been saved.
  useEffect(() => {
    if (!onlyEndLeft) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- saving it is what tells its place in the table
    saveRecord();
    if (!teamsMode) playSfx("fanfare");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useCheckpoint("trivia", (): TriviaState | null => {
    if (gameState === "finished" || (gameState === "failed" && !teamsMode)) return null;
    const game = {
      setup,
      prizes: prizes.map(({ slug, src }) => ({ slug, src })),
      questions: questions.map((q) => q._id),
      teams,
    };
    // Answered: the next question is the one to go on with.
    if (gameState === "correct" || gameState === "failed")
      return { ...game, index: index + 1, left: null, removed: [], hint: false, lifeline: null };
    return { ...game, index, left: clock.left(), removed, hint: showHint, lifeline };
  });

  // The end: the prize, or which team won.
  useEffect(() => {
    if (gameState !== "finished") return;
    if (ending?.prize) speak(prizeToSpeech(ending.prize.name, ending.won));
    else if (teamsMode) {
      const [first, second] = [...teams].sort((a, b) => b.score - a.score);
      speak(second && first.score === second.score ? TIE : winnerToSpeech(first.name));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState]);

  const answer = (isCorrect: boolean, secondsUsed: number) => {
    if (!isCorrect) {
      updateTeam((t) => ({ ...t, streak: 0, answered: t.answered + 1 }));
      setAnsweredWrong(true);
      playSfx("wrong");
      setGameState("failed");
      if (!teamsMode) saveRecord();
      return;
    }
    const streak = team.streak + 1;
    const points = pointsFor({ secondsUsed, readingAllowance: readingAllowance.current, streak });
    updateTeam((t) => ({
      ...t,
      streak,
      score: t.score + points.total,
      correct: t.correct + 1,
      answered: t.answered + 1,
    }));
    setLastPoints(points);
    celebrateCorrect();
    playSfx("correct");
    setGameState("correct");
  };

  const timeout = () => {
    updateTeam((t) => ({ ...t, streak: 0, answered: t.answered + 1 }));
    setAnsweredWrong(false);
    setGameState("failed");
    if (!teamsMode) saveRecord();
  };

  const nextQuestion = () => {
    if (isLastQuestion) {
      saveRecord();
      setEnding({ prize: teamsMode ? null : prizes[2], won: true });
      if (!teamsMode) playSfx("fanfare");
      setGameState("finished");
      return;
    }
    playSfx("next");
    setAnsweredWrong(false);
    setUrgent(false);
    setIndex((i) => i + 1);
    setCurrent(questions[index + 1]);
    setClock(createCountdown(questionSeconds(questions[index + 1])));
    setGameState("playing");
  };

  // Returns false, and keeps the lifeline, when the time has just run out.
  const spendLifeline = (name: Lifeline) => {
    if (clock.isUp()) return false;
    playSfx("powerUp");
    updateTeam((t) => ({ ...t, used: [...t.used, name] }));
    return true;
  };

  const applyFiftyFifty = () => {
    if (!spendLifeline("fifty")) return;
    const wrong = current.answers.map((_, i) => i).filter((i) => i !== current.correctAnswerIndex);
    const taken = shuffle(wrong).slice(0, Math.ceil(wrong.length / 2));
    setRemoved(taken);
    // Stop the full reading (it names the removed options) and read the two
    // that are left.
    speak(remainingOptionsToSpeech(current, taken));
  };

  const startLifeline = (name: "call" | "audience") => {
    if (!spendLifeline(name)) return;
    clock.stop();
    setLifeline(name);
    setGameState("lifeline");
  };

  // `away`: the call ran out with the page hidden, so nobody saw it end. The
  // question waits, paused, for the host.
  const endLifeline = (away = false) => {
    setLifeline(null);
    setGameState(away ? "paused" : "playing");
  };

  const speechControls = (
    <SpeechControls
      enabled={speech.enabled}
      supported={speech.supported}
      onToggle={() => speech.setEnabled(!speech.enabled)}
      // After 50/50 only the question and the two options left are read.
      onRepeat={
        gameState === "playing"
          ? () =>
              speak(removed.length ? reducedQuestionToSpeech(current, removed) : questionToSpeech(current))
          : undefined
      }
    />
  );

  if (gameState === "finished") {
    if (teamsMode) {
      return (
        <>
          {speechControls}
          <TeamsFinale
            teams={teams}
            recordPosition={recordPosition}
            onPlayAgain={onPlayAgain}
            onChangeSetup={onChangeSetup}
          />
        </>
      );
    }
    if (ending?.prize) {
      return (
        <>
          {speechControls}
          <Prize
            prize={ending.prize}
            title={`¡${ending.won ? "Ganaste" : "Te llevas"} ${ending.prize.name}!`}
            summary={`${team.correct} de ${questions.length} · ${formatPoints(team.score)} puntos`}
            recordPosition={recordPosition}
            onPlayAgain={onPlayAgain}
            onChangeSetup={onChangeSetup}
          />
        </>
      );
    }
  }

  const canUse = (name: Lifeline) => gameState === "playing" && !team.used.includes(name);

  const correctMessage = () => {
    if (teamsMode) {
      return isLastQuestion ? "¡Era la última pregunta!" : `Ahora le toca a ${nextTeam.name}`;
    }
    if (team.correct % SAFE_EVERY === 0 && securedPrize) {
      return isLastQuestion
        ? "¡Respondiste todas las preguntas!"
        : `🔒 ¡Aseguraste ${securedPrize.name}!`;
    }
    return `Llevas ${team.correct} de ${questions.length} preguntas`;
  };

  return (
    <>
      {speechControls}
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-4 pt-16 md:p-6 md:pt-16">
        {/* Progress, with the prize ladder (solo) or the turn (teams) */}
        <div className="flex flex-col items-center gap-2">
          <div className="flex gap-1.5 items-end">
            {questions.map((q, i) => {
              const safe = !teamsMode && (i + 1) % SAFE_EVERY === 0;
              const prize = safe ? prizes[(i + 1) / SAFE_EVERY - 1] : null;
              return (
                <div key={q._id} className="flex flex-col items-center gap-1">
                  {prize && (
                    <motion.span
                      animate={i < index ? { scale: [1, 1.4, 1], rotate: [0, -10, 0] } : { scale: 1 }}
                      transition={{ duration: 0.5, ease: "easeOut" }}
                      className={`grid place-items-center w-10 h-10 rounded-full border-2 bg-white text-2xl leading-none shadow-soft ${
                        i < index ? "border-amber-300" : "border-violet-100 grayscale opacity-60"
                      }`}
                      title={prize.name}
                    >
                      {prize.emoji}
                    </motion.span>
                  )}
                  <div
                    className={`relative h-3.5 w-5 md:w-9 rounded-full ${
                      i < index ? "bg-emerald-400" : safe ? "bg-amber-200" : "bg-violet-100"
                    }`}
                  >
                    {i === index && (
                      <motion.div
                        layoutId="ladder-current"
                        transition={springPop}
                        className="absolute -inset-1 rounded-full bg-violet-500 shadow-[0_3px_0_#6d28d9]"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xl font-display font-bold text-violet-600">
            Pregunta {index + 1} de {questions.length}
            {current.category && <span className="text-ink-soft font-semibold"> · {current.category}</span>}
          </p>
        </div>

        {/* Score: points and streak (solo) or both teams with the active one highlighted */}
        <div className="flex flex-wrap justify-center gap-3">
          {teams.map((t, i) => {
            const active = teamsMode && i === turn;
            return (
              <motion.div
                key={t.name}
                animate={{ scale: active ? 1.1 : 1 }}
                transition={springPop}
                className={`flex items-center gap-3 px-5 py-2 rounded-full border-2 font-display text-xl font-bold shadow-soft ${
                  active ? "bg-violet-500 border-violet-500 text-white" : "bg-white border-violet-100 text-ink"
                }`}
              >
                <span className="truncate max-w-48">{t.name}</span>
                <span>
                  ⭐ <AnimatedNumber value={t.score} />
                </span>
                <AnimatePresence>
                  {t.streak >= 2 && (
                    <motion.span
                      key="streak"
                      initial={{ scale: 0 }}
                      animate={{ scale: 1, rotate: [0, -12, 12, 0] }}
                      exit={{ scale: 0 }}
                      transition={{ duration: 0.45, ease: "easeOut" }}
                    >
                      🔥 {t.streak}
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>

        {/* Lifelines: each one can be used once per game (per team) */}
        <div className="flex flex-row items-center justify-center gap-4">
          {current.hint && (
            <PowerUp
              disabled={!canUse("hint")}
              onPowerUp={() => {
                if (!spendLifeline("hint")) return;
                setShowHint(true);
                speak(hintToSpeech(current.hint!));
              }}
            >
              <QuestionMarkCircleIcon className="w-8 h-8 text-amber-400" />
              Pista
            </PowerUp>
          )}
          <PowerUp disabled={!canUse("call")} onPowerUp={() => startLifeline("call")}>
            <PhoneIcon className="w-8 h-8 text-emerald-400" />
            Llamada
          </PowerUp>
          <PowerUp disabled={!canUse("audience")} onPowerUp={() => startLifeline("audience")}>
            <UsersIcon className="w-8 h-8 text-sky-400" />
            Público
          </PowerUp>
          <PowerUp disabled={!canUse("fifty")} onPowerUp={applyFiftyFifty}>
            <ScaleIcon className="w-8 h-8 text-rose-400" />
            50/50
          </PowerUp>
        </div>

        {gameState === "lifeline" && lifeline === "call" && <CallPanel onDone={endLifeline} />}
        {gameState === "lifeline" && lifeline === "audience" && (
          <AudiencePanel options={current.answers} removed={removed} onDone={() => endLifeline()} />
        )}

        {/* The timer keeps running while the hint is shown. */}
        <AnimatePresence>
          {showHint && current.hint && (
            <motion.div
              key="hint"
              initial="hidden"
              animate="show"
              exit={{ opacity: 0, scale: 0.8 }}
              variants={popIn}
              className="flex items-center gap-4 px-6 py-4 rounded-3xl bg-amber-50 border-2 border-amber-200 text-2xl text-amber-900 shadow-[0_5px_0_#fde68a]"
            >
              <motion.span animate={{ rotate: [0, -15, 15, 0] }} transition={{ delay: 0.2, duration: 0.5 }}>
                <QuestionMarkCircleIcon className="w-9 h-9 shrink-0 text-amber-400" />
              </motion.span>
              <span>
                <strong className="font-display">Pista:</strong> {current.hint}
              </span>
              <button
                className="ml-2 h-8 w-8 shrink-0 text-amber-500 hover:text-amber-800"
                onClick={() => setShowHint(false)}
              >
                <span className="sr-only">Cerrar pista</span>
                <XMarkIcon />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <Question
          question={current}
          clock={clock}
          removed={removed}
          onAnswer={answer}
          onTimeout={timeout}
          onUrgentChange={setUrgent}
          gameState={gameState}
          setGameState={(state) => setGameState(state === "playing" && lifeline ? "lifeline" : state)}
        />

        {gameState === "correct" && lastPoints && (
          <CorrectOverlay
            title={teamsMode ? `¡Correcto, ${team.name}!` : "¡Correcto!"}
            points={lastPoints}
            streak={team.streak}
            message={correctMessage()}
            continueLabel={
              isLastQuestion
                ? teamsMode
                  ? "Ver resultados"
                  : "Ver premio"
                : teamsMode
                ? `Turno de ${nextTeam.name}`
                : "Siguiente pregunta"
            }
            onContinue={nextQuestion}
          />
        )}

        {gameState === "failed" &&
          (teamsMode ? (
            <LostOverlay
              dramatic={false}
              title={answeredWrong ? "¡Incorrecto!" : "¡Se acabó el tiempo!"}
              correctAnswer={correctAnswer}
              actions={[
                {
                  label: isLastQuestion ? "Ver resultados" : `Turno de ${nextTeam.name}`,
                  onClick: nextQuestion,
                },
              ]}
            />
          ) : (
            <LostOverlay
              dramatic
              title={answeredWrong ? "¡Perdiste!" : "¡Se acabó el tiempo!"}
              correctAnswer={correctAnswer}
              message={
                securedPrize
                  ? `Pero te llevas ${securedPrize.name} ${securedPrize.emoji}`
                  : `Llegaste a la pregunta ${index + 1} · ${formatPoints(team.score)} puntos`
              }
              actions={
                securedPrize
                  ? [
                      {
                        label: "Ver mi premio",
                        onClick: () => {
                          setEnding({ prize: securedPrize, won: false });
                          playSfx("fanfare");
                          setGameState("finished");
                        },
                      },
                    ]
                  : [
                      { label: "Volver a jugar", onClick: onPlayAgain },
                      { label: "Cambiar jugadores", onClick: onChangeSetup },
                    ]
              }
            />
          ))}
      </div>
    </>
  );
}
