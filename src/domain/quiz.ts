/** Optional self-check quiz per skill: scoring is pure, answers stay server-side until submitted. */
import type { NodeContent, QuizItem } from "../graph/schema.ts";

/** What the UI gets before answering: no correct answers. */
export type QuizQuestion = Pick<QuizItem, "question" | "options">;

export interface QuizResult {
  score: number;
  total: number;
  items: { correct: boolean; answer: number; why: string }[];
}

export const quizQuestions = (content: NodeContent): QuizQuestion[] =>
  content.quiz.map(({ question, options }) => ({ question, options }));

/** `answers[i]` is the chosen option index for question i; missing answers count as wrong. */
export function scoreQuiz(content: NodeContent, answers: readonly (number | null)[]): QuizResult {
  const items = content.quiz.map((q, i) => ({ correct: answers[i] === q.answer, answer: q.answer, why: q.why }));
  return { score: items.filter((x) => x.correct).length, total: items.length, items };
}
