"use client";

import { memo, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { EyeIcon, SpeakerWaveIcon } from "@heroicons/react/24/solid";
import { CLUES_PER_CHARACTER, Character } from "@/data/characters";
import { Prize as PrizeType, PrizeTier, pickPrize } from "@/data/prizes";
import GameSetup, { SetupResult } from "../GameSetup";
import SpeechControls from "../SpeechControls";
import Prize from "../trivia/Prize";
import TeamsFinale from "../trivia/TeamsFinale";
import { NewRecordBadge } from "../trivia/EndActions";
import KeyboardHint from "../ui/KeyboardHint";
import Button from "../ui/Button";
import { fadeUp, popIn, slam, springPop, springSoft, stagger } from "../ui/motion";
import { celebrateCorrect } from "../celebrate";
import { playSfx, unlockSfx } from "../sfx";
import { addRecord } from "../records";
import { leastRecentFirst, rememberPlayed } from "../recentlyPlayed";
import useKeyboard from "../useKeyboard";
import useSpeech from "../useSpeech";
import {
  QUIEN_TIE,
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
type Outcome = { winner: number | null; points: number }; // winner null: nobody

const TEAM_LOOKS = [
  { variant: "primary", chip: "bg-violet-500 text-white", edge: "#6d28d9" },
  { variant: "sun", chip: "bg-amber-300 text-amber-950", edge: "#d97706" },
] as const;

export default function Match({ characters }: { characters: Character[] }) {
  const [setup, setSetup] = useState<SetupResult | null>(null);
  const [round, setRound] = useState(0);
  const speech = useSpeech("quien");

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
    <QuienGame
      key={round}
      setup={setup}
      characters={pickCharacters(characters)}
      onPlayAgain={() => {
        playSfx("start");
        setRound((r) => r + 1);
      }}
      onChangeSetup={() => setSetup(null)}
    />
  );
}

function QuienGame({
  setup,
  characters: initialCharacters,
  onPlayAgain,
  onChangeSetup,
}: {
  setup: SetupResult;
  characters: Character[];
  onPlayAgain: () => void;
  onChangeSetup: () => void;
}) {
  const [characters] = useState(initialCharacters);
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(1); // clues on screen
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [finished, setFinished] = useState(false);
  const [recordPosition, setRecordPosition] = useState(-1);
  const [prizes] = useState<PrizeType[]>(() => ([1, 2, 3] as PrizeTier[]).map(pickPrize));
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

  // Remembered as soon as the game starts, so the next one picks others; and
  // every clue is downloaded ahead of time.
  useEffect(() => {
    rememberPlayed("quien", characters.map((c) => c.name));
    preload(characters.flatMap((c) => [...c.clues.map((clue) => clue.text), revealToSpeech(c.name)]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characters]);

  // Read each new clue as it appears.
  useEffect(() => {
    if (!revealed && !finished) speak(character.clues[shown - 1].text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, shown]);

  const reveal = (winner: number | null) => {
    if (revealed) return;
    const points = winner === null ? 0 : pointsFor(shown);
    setOutcomes((all) => [...all, { winner, points }]);
    if (winner === null) {
      playSfx("wrong");
      speak(revealToSpeech(character.name));
    } else {
      playSfx("correct");
      celebrateCorrect();
      speak([randomReaction(), revealToSpeech(character.name)]);
    }
  };

  const nextClue = () => {
    if (revealed || shown >= CLUES_PER_CHARACTER) return;
    playSfx("pass");
    setShown((s) => s + 1);
  };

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
    speak(scores[0] === scores[1] ? QUIEN_TIE : winnerToSpeech(setup.names[best]));
  };

  const next = () => {
    if (!revealed) return;
    if (isLast) return finish();
    playSfx("next");
    setIndex((i) => i + 1);
    setShown(1);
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
    if (key === "p" && shown < CLUES_PER_CHARACTER) nextClue();
    else if (key === "n") reveal(null);
    else if (!teamsMode && key === "c") reveal(0);
    else if (teamsMode && (key === "1" || key === "2")) reveal(Number(key) - 1);
    else return;
    return true;
  });

  const controls = (
    <SpeechControls
      enabled={speech.enabled}
      supported={speech.supported}
      onToggle={() => speech.setEnabled(!speech.enabled)}
      onRepeat={!finished && !revealed ? () => speak(character.clues[shown - 1].text) : undefined}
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
            {!revealed && <HostPeek name={character.name} />}
          </div>

          <ol className="flex flex-col gap-3">
            {character.clues.map((clue, i) => (
              <ClueRow
                key={`${index}-${i}`}
                number={i + 1}
                text={clue.text}
                visible={revealed || i < shown}
                current={!revealed && i === shown - 1}
                onRepeat={!revealed && i === shown - 1 && speech.enabled ? () => speak(clue.text) : undefined}
              />
            ))}
          </ol>

          <AnimatePresence>
            {revealed && (
              <Reveal
                key={index}
                character={character}
                outcome={outcome}
                winnerName={outcome.winner === null ? null : setup.names[outcome.winner]}
                teamsMode={teamsMode}
              />
            )}
          </AnimatePresence>
        </div>

        {revealed ? (
          <NextButton label={isLast ? "Ver resultados" : "Siguiente personaje"} onClick={next} />
        ) : (
          <div className="flex flex-wrap justify-center gap-4">
            {teamsMode ? (
              setup.names.map((name, player) => (
                <Button key={name} variant={TEAM_LOOKS[player].variant} size="lg" onClick={() => reveal(player)}>
                  Acertó {name}
                </Button>
              ))
            ) : (
              <Button variant="green" size="lg" onClick={() => reveal(0)}>
                Correcta
              </Button>
            )}
            <Button variant="amber" size="lg" onClick={nextClue} disabled={shown >= CLUES_PER_CHARACTER}>
              Otra pista
            </Button>
            <Button variant="red" size="lg" onClick={() => reveal(null)}>
              {teamsMode ? "Nadie acertó" : "Me rindo"}
            </Button>
          </div>
        )}

        <KeyboardHint
          keys={
            revealed
              ? [["Espacio", "siguiente"]]
              : [
                  ...(teamsMode
                    ? ([
                        ["1", `acertó ${setup.names[0]}`],
                        ["2", `acertó ${setup.names[1]}`],
                      ] as [string, string][])
                    : ([["C", "correcta"]] as [string, string][])),
                  ["P", "otra pista"],
                  ["N", teamsMode ? "nadie" : "me rindo"],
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

// The answer, for the host: blurred so the players can't read it on the TV;
// it shows while the mouse is over it (or it has keyboard focus).
function HostPeek({ name }: { name: string }) {
  return (
    <button
      type="button"
      title="Respuesta para quien dirige el juego"
      className="group ml-auto flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-violet-50 border-2 border-violet-100 text-violet-500 focus:outline-hidden"
    >
      <EyeIcon className="w-5 h-5" aria-hidden />
      <span className="font-display font-bold text-lg blur-md select-none transition group-hover:blur-none group-focus:blur-none">
        {name}
      </span>
    </button>
  );
}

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
  teamsMode,
}: {
  character: Character;
  outcome: Outcome;
  winnerName: string | null;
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
          : teamsMode
          ? "Nadie acertó"
          : "Sin puntos esta vez"}
      </p>
    </motion.div>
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
