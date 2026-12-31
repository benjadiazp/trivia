"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { PhoneIcon, UsersIcon } from "@heroicons/react/24/solid";
import createCountdown from "../countdown";
import useCountdown from "../useCountdown";
import { playSfx } from "../sfx";
import Button from "../ui/Button";
import AnimatedNumber from "../ui/AnimatedNumber";
import { springPop, springSoft } from "../ui/motion";
import { optionColor } from "./optionColors";

const CALL_SECONDS = 30;
const LETTERS = "ABCDEFG";

const panelClasses =
  "w-full max-w-3xl flex flex-col items-center gap-4 px-6 py-5 rounded-4xl bg-white border-2";

const panelEntrance = {
  initial: { opacity: 0, scale: 0.85, y: 20 },
  animate: { opacity: 1, scale: 1, y: 0 },
  transition: springPop,
};

// Ring around the call countdown.
const RING_RADIUS = 52;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

// "Llamada": 30 seconds to ask someone in the room. The question clock is
// stopped meanwhile. The call itself can't be paused: it goes on if the page
// is hidden, and `away` tells the game that it ended then.
export function CallPanel({ onDone }: { onDone: (away: boolean) => void }) {
  const [clock] = useState(() => createCountdown(CALL_SECONDS));
  const away = useRef(false);
  const left = useCountdown({
    clock,
    running: true,
    every: 100,
    show: Math.ceil,
    onTimeout: () => {
      playSfx("timeUp");
      onDone(away.current);
    },
  });

  useEffect(() => {
    // Coming back in time clears it. Coming back late doesn't: a tablet
    // freezes a hidden page, so the end is only noticed on the way back.
    const onChange = () => {
      if (document.hidden) away.current = true;
      else if (!clock.isUp()) away.current = false;
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [clock]);

  useEffect(() => {
    if (left <= 5 && left > 0) playSfx("tick");
  }, [left]);

  const urgent = left <= 5;

  return (
    <motion.div
      className={`${panelClasses} md:flex-row md:gap-8 border-sky-100`}
      style={{ boxShadow: "0 6px 0 #bae6fd, 0 18px 40px -22px rgba(3, 105, 161, 0.4)" }}
      {...panelEntrance}
    >
      {/* Countdown ring around a big number. */}
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="60" cy="60" r={RING_RADIUS} fill="none" stroke="#e0f2fe" strokeWidth="12" />
          <motion.circle
            cx="60"
            cy="60"
            r={RING_RADIUS}
            fill="none"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={RING_LENGTH}
            initial={{ strokeDashoffset: 0, stroke: "#38bdf8" }}
            animate={{
              strokeDashoffset: RING_LENGTH * (1 - left / CALL_SECONDS),
              stroke: urgent ? "#f43f5e" : "#38bdf8",
            }}
            transition={{ type: "tween", ease: "linear", duration: 1 }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <motion.span
            key={left}
            className={`font-display font-extrabold text-6xl tabular-nums ${
              urgent ? "text-rose-500" : "text-sky-600"
            }`}
            initial={{ scale: urgent ? 1.5 : 1.2, opacity: 0.4 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={springPop}
          >
            {left}
          </motion.span>
        </div>
      </div>

      <div className="flex flex-col items-center gap-3 text-center md:items-start md:text-left">
        <div className="flex items-center gap-3 font-display font-extrabold text-3xl text-sky-600">
          <span
            className="flex h-12 w-12 items-center justify-center rounded-full bg-sky-400 text-white"
            style={{ boxShadow: "0 4px 0 #0284c7" }}
          >
            <motion.span
              className="inline-flex"
              animate={{ rotate: [0, -18, 16, -12, 10, 0] }}
              transition={{
                type: "tween",
                ease: "easeInOut",
                duration: 0.6,
                repeat: Infinity,
                repeatDelay: 0.9,
              }}
            >
              <PhoneIcon className="w-7 h-7" />
            </motion.span>
          </span>
          Llamada a un amigo
        </div>
        <p className="text-xl text-ink-soft">
          Tienes {CALL_SECONDS} segundos para consultar a alguien de la sala.
        </p>
        <Button variant="primary" size="md" onClick={() => clock.close() && onDone(false)}>
          Terminar llamada
        </Button>
      </div>
    </motion.div>
  );
}

// Small round +/− button with a chunky edge.
function VoteButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <motion.button
      className="h-11 w-11 rounded-full bg-white border-2 border-violet-200 font-display text-2xl font-extrabold leading-none text-violet-600"
      style={{ boxShadow: "0 4px 0 #ddd6fe" }}
      whileHover={{ y: -2, scale: 1.06 }}
      whileTap={{ y: 3, boxShadow: "0 1px 0 #ddd6fe" }}
      transition={springPop}
      onClick={onClick}
      aria-label={label}
    >
      {children}
    </motion.button>
  );
}

// A percentage that counts up from 0 once the bars appear.
function CountUpPercent({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  // Starts at 0 and then moves to the value, so the number counts up.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setShown(value), [value]);
  return <AnimatedNumber value={shown} format={(n) => `${Math.round(n)}%`} />;
}

// "Público": the host counts raised hands for each option, then a bar chart
// shows the result.
export function AudiencePanel({
  options,
  removed = [],
  onDone,
}: {
  options: string[];
  removed?: number[]; // taken away by 50/50: not voted on, letters unchanged
  onDone: () => void;
}) {
  const [votes, setVotes] = useState(() => options.map(() => 0));
  const [showResults, setShowResults] = useState(false);
  const total = votes.reduce((a, b) => a + b, 0);

  const change = (index: number, delta: number) =>
    setVotes((v) => v.map((n, i) => (i === index ? Math.max(0, n + delta) : n)));

  return (
    <motion.div
      className={`${panelClasses} border-amber-100`}
      style={{ boxShadow: "0 6px 0 #fde68a, 0 18px 40px -22px rgba(180, 83, 9, 0.4)" }}
      {...panelEntrance}
    >
      <div className="flex items-center gap-3 font-display font-extrabold text-3xl text-amber-600">
        <span
          className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-400 text-white"
          style={{ boxShadow: "0 4px 0 #d97706" }}
        >
          <UsersIcon className="w-7 h-7" />
        </span>
        Pregunta al público
      </div>

      {!showResults ? (
        <>
          <p className="text-xl text-ink-soft">
            Que levanten la mano para cada opción y anota cuántas hay.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            {options.map((option, i) => {
              if (removed.includes(i)) return null;
              const color = optionColor(i);
              return (
                <motion.div
                  key={option}
                  className="flex flex-col items-center gap-2 px-3 py-3 rounded-3xl bg-violet-50/60 border-2 border-violet-100"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...springPop, delay: 0.05 + i * 0.05 }}
                >
                  <span
                    className="w-12 h-12 rounded-full text-white text-2xl font-display font-extrabold flex items-center justify-center"
                    style={{ backgroundColor: color.fill, boxShadow: `0 4px 0 ${color.edge}` }}
                  >
                    {LETTERS[i]}
                  </span>
                  <div className="flex items-center gap-2">
                    <VoteButton label={`Quitar un voto a ${LETTERS[i]}`} onClick={() => change(i, -1)}>
                      −
                    </VoteButton>
                    <motion.span
                      key={votes[i]}
                      className="w-12 text-center font-display text-4xl font-extrabold tabular-nums text-ink"
                      initial={{ scale: 1.4 }}
                      animate={{ scale: 1 }}
                      transition={springPop}
                    >
                      {votes[i]}
                    </motion.span>
                    <VoteButton label={`Agregar un voto a ${LETTERS[i]}`} onClick={() => change(i, 1)}>
                      +
                    </VoteButton>
                  </div>
                </motion.div>
              );
            })}
          </div>
          <Button
            variant="amber"
            size="md"
            disabled={total === 0}
            onClick={() => {
              playSfx("powerUp");
              setShowResults(true);
            }}
          >
            Ver resultados
          </Button>
        </>
      ) : (
        <>
          <div className="flex items-end justify-center gap-5 md:gap-8">
            {options.map((option, i) => {
              if (removed.includes(i)) return null;
              const percent = Math.round((votes[i] / total) * 100);
              const color = optionColor(i);
              return (
                <div key={option} className="flex flex-col items-center gap-2">
                  <span className="font-display text-2xl font-extrabold text-ink">
                    <CountUpPercent value={percent} />
                  </span>
                  <div className="flex h-40 w-16 items-end overflow-hidden rounded-t-2xl bg-violet-50">
                    <motion.div
                      className="w-full rounded-t-2xl"
                      style={{
                        backgroundColor: color.fill,
                        boxShadow: `inset 0 -6px 0 ${color.edge}`,
                      }}
                      initial={{ height: "0%" }}
                      animate={{ height: `${Math.max(4, percent)}%` }}
                      transition={{ ...springSoft, delay: i * 0.08 }}
                    />
                  </div>
                  <span
                    className="w-10 h-10 rounded-full text-white text-xl font-display font-extrabold flex items-center justify-center"
                    style={{ backgroundColor: color.fill, boxShadow: `0 3px 0 ${color.edge}` }}
                  >
                    {LETTERS[i]}
                  </span>
                </div>
              );
            })}
          </div>
          <Button variant="primary" size="md" onClick={onDone}>
            Continuar
          </Button>
        </>
      )}
    </motion.div>
  );
}
