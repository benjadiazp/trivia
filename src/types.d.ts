//Each question has 4 options, only one is correct.
export type Question = {
  _id: string;
  time: number;
  question: string;
  answers: string[];
  correctAnswerIndex: number;
  difficulty: any;
  category: Category;
  hint?: string;
  source?: string; // where the question was checked (new questions)
};

export type Category =
  | "Escrituras Hebreas"
  | "Vida de Jesús"
  | "Congregación cristiana"
  | "Profecías y enseñanzas";

export type GameState =
  | "playing"
  | "finished"
  | "failed"
  | "correct"
  | "paused"
  | "lifeline" // Llamada or Público in progress: clock stopped, answers locked
  | "ready";

export type Word = {
  letter: string;
  word: string;
  definition: string;
  state: "guessed" | "failed" | "unanswered";
};
