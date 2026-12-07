import { Question as QuestionType } from "@/types";
import Match from "./Match";
import { questions as questionsData } from "@/data/questions";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

function shuffleArray(array: QuestionType[]) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
}

const getQuestions = () => {
  const questions = questionsData.map((question): QuestionType => ({
    ...question,
    difficulty: question.difficulty ?? 5,
    time: question.time ?? 60,
  }));

  shuffleArray(questions);

  // Get the first 15 questions
  questions.splice(15);

  // Sort questions by difficulty
  questions.sort(
    (a: QuestionType, b: QuestionType) => a.difficulty - b.difficulty
  );
  return questions;
};

export default async function Game() {
  const questions = getQuestions();
  cookies().get("questions");
  return (
    <div>
      <Match questions={questions} />
    </div>
  );
}
