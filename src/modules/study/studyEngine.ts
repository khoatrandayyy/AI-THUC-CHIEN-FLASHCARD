import { createId } from '../../shared/storage/db';
import type { Card, QuizSession } from '../../shared/types';

export interface QuizItem {
  card: Card;
  options: string[];
  correctIndex: number;
}

export interface CreateQuizSessionInput {
  deckId: string | null;
  deckTitle: string;
  isReviewMode: boolean;
  totalQuestions: number;
  correctCount: number;
  wrongCardIds: string[];
  completedAt?: number;
}

/**
 * Returns a new array shuffled using Fisher-Yates with the supplied RNG.
 */
export function shuffleArray<T>(
  items: readonly T[],
  rng: () => number = Math.random
): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const raw = rng();
    const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
    const j = Math.floor(clamped * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Builds quiz questions with shuffled card order and shuffled 4-option choices.
 */
export function buildQuizItems(
  cards: readonly Card[],
  rng: () => number = Math.random
): QuizItem[] {
  const shuffledCards = shuffleArray(cards, rng);
  return shuffledCards.map((card) => {
    const taggedOptions = [
      { text: card.correctAnswer, isCorrect: true },
      ...card.distractors.map((text) => ({ text, isCorrect: false })),
    ];
    const shuffledOptions = shuffleArray(taggedOptions, rng);
    const correctIndex = shuffledOptions.findIndex((option) => option.isCorrect);
    return {
      card,
      options: shuffledOptions.map((option) => option.text),
      correctIndex,
    };
  });
}

function applyStudyOutcome(
  card: Card,
  isSuccess: boolean,
  isReviewMode: boolean,
  now: number = Date.now()
): Card {
  if (!isSuccess) {
    return {
      ...card,
      wrongCount: card.wrongCount + 1,
      needsReview: true,
      updatedAt: now,
    };
  }

  return {
    ...card,
    needsReview: isReviewMode ? false : card.needsReview,
    updatedAt: now,
  };
}

/**
 * Computes the updated Card after a flashcard self-assessment ("Đã nhớ" / "Chưa nhớ").
 */
export function recordFlashcardOutcome(
  card: Card,
  remembered: boolean,
  isReviewMode: boolean
): Card {
  return applyStudyOutcome(card, remembered, isReviewMode);
}

/**
 * Computes the updated Card after answering a quiz question.
 */
export function recordQuizOutcome(
  card: Card,
  isCorrect: boolean,
  isReviewMode: boolean
): Card {
  return applyStudyOutcome(card, isCorrect, isReviewMode);
}

/**
 * Builds a persistent QuizSession record supporting both per-deck and cross-deck review modes.
 */
export function createQuizSessionRecord(
  input: CreateQuizSessionInput
): QuizSession {
  return {
    id: createId(),
    deckId: input.deckId,
    deckTitle: input.deckTitle,
    mode: input.isReviewMode ? 'review-wrong' : 'deck',
    totalQuestions: input.totalQuestions,
    correctCount: input.correctCount,
    wrongCardIds: [...input.wrongCardIds],
    completedAt: input.completedAt ?? Date.now(),
  };
}
