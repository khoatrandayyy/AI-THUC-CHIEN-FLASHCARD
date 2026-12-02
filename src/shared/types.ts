export type StudyMode = 'flashcard' | 'quiz';

export interface Deck {
  id: string;
  title: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Card {
  id: string;
  deckId: string;
  question: string;
  correctAnswer: string;
  distractors: [string, string, string];
  explanation?: string;
  wrongCount: number;
  needsReview: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface DraftCard {
  question: string;
  correctAnswer: string;
  distractors: [string, string, string];
  explanation?: string;
}

export interface QuizSession {
  id: string;
  deckId: string | null;
  deckTitle: string;
  mode: 'deck' | 'review-wrong';
  totalQuestions: number;
  correctCount: number;
  wrongCardIds: string[];
  completedAt: number;
}

export interface ExportedCard {
  question: string;
  correctAnswer: string;
  distractors: [string, string, string];
  explanation?: string;
  wrongCount?: number;
  needsReview?: boolean;
}

export interface ExportedDeck {
  title: string;
  description?: string;
  cards: ExportedCard[];
}

export interface DeckExportPayload {
  schemaVersion: 1;
  exportedAt: number;
  includeProgress: boolean;
  decks: ExportedDeck[];
}
