import type { Card, Deck, QuizSession } from '../../shared/types';

export interface DeckReviewSummary {
  deckId: string;
  deckTitle: string;
  totalCards: number;
  needsReviewCount: number;
}

export interface QuizHistoryItem {
  id: string;
  deckId: string | null;
  deckTitle: string;
  mode: 'deck' | 'review-wrong';
  totalQuestions: number;
  correctCount: number;
  accuracyPercent: number;
  wrongCardIds: string[];
  existingWrongCardsCount: number;
  deletedWrongCardsCount: number;
  completedAt: number;
}

export interface TopWrongCardItem {
  cardId: string;
  deckId: string;
  deckTitle: string;
  question: string;
  correctAnswer: string;
  wrongCount: number;
  needsReview: boolean;
}

export interface ReportSummary {
  totalDecks: number;
  totalCards: number;
  totalNeedsReviewCount: number;
  deckSummaries: DeckReviewSummary[];
  recentSessions: QuizHistoryItem[];
  topWrongCards: TopWrongCardItem[];
}

const DELETED_DECK_LABEL = 'Bộ thẻ đã xóa';
const ALL_WRONG_DECK_TITLE = 'Tất cả câu sai';

/**
 * Aggregates per-deck review counts, quiz history sorted newest-first,
 * and top wrong cards directly from persisted IndexedDB records.
 */
export function buildReportSummary(
  decks: Deck[],
  cards: Card[],
  sessions: QuizSession[],
  topWrongLimit = 10
): ReportSummary {
  const deckMap = new Map<string, Deck>();
  for (const deck of decks) {
    deckMap.set(deck.id, deck);
  }

  const cardIdSet = new Set<string>();
  const statsByDeckId = new Map<string, { totalCards: number; needsReviewCount: number }>();
  let totalNeedsReviewCount = 0;

  for (const card of cards) {
    cardIdSet.add(card.id);
    if (card.needsReview === true) {
      totalNeedsReviewCount += 1;
    }

    const current = statsByDeckId.get(card.deckId) ?? {
      totalCards: 0,
      needsReviewCount: 0,
    };
    current.totalCards += 1;
    if (card.needsReview === true) {
      current.needsReviewCount += 1;
    }
    statsByDeckId.set(card.deckId, current);
  }

  const deckSummaries: DeckReviewSummary[] = decks
    .map((deck) => {
      const stats = statsByDeckId.get(deck.id) ?? {
        totalCards: 0,
        needsReviewCount: 0,
      };
      return {
        deckId: deck.id,
        deckTitle: deck.title,
        totalCards: stats.totalCards,
        needsReviewCount: stats.needsReviewCount,
      };
    })
    .sort((a, b) => {
      if (b.needsReviewCount !== a.needsReviewCount) {
        return b.needsReviewCount - a.needsReviewCount;
      }
      return a.deckTitle.localeCompare(b.deckTitle, 'vi');
    });

  const recentSessions: QuizHistoryItem[] = [...sessions]
    .sort((a, b) => b.completedAt - a.completedAt)
    .map((session) => {
      const existingWrongCardsCount = session.wrongCardIds.filter((id) =>
        cardIdSet.has(id)
      ).length;
      const deletedWrongCardsCount =
        session.wrongCardIds.length - existingWrongCardsCount;
      const accuracyPercent =
        session.totalQuestions > 0
          ? Math.round((session.correctCount / session.totalQuestions) * 100)
          : 0;

      const resolvedDeckTitle =
        session.deckId === null
          ? session.deckTitle || ALL_WRONG_DECK_TITLE
          : deckMap.get(session.deckId)?.title ?? session.deckTitle ?? DELETED_DECK_LABEL;

      return {
        id: session.id,
        deckId: session.deckId,
        deckTitle: resolvedDeckTitle,
        mode: session.mode,
        totalQuestions: session.totalQuestions,
        correctCount: session.correctCount,
        accuracyPercent,
        wrongCardIds: [...session.wrongCardIds],
        existingWrongCardsCount,
        deletedWrongCardsCount,
        completedAt: session.completedAt,
      };
    });

  const topWrongCards: TopWrongCardItem[] = cards
    .filter((card) => card.wrongCount > 0)
    .sort((a, b) => {
      if (b.wrongCount !== a.wrongCount) {
        return b.wrongCount - a.wrongCount;
      }
      if (a.needsReview !== b.needsReview) {
        return a.needsReview ? -1 : 1;
      }
      return b.updatedAt - a.updatedAt;
    })
    .slice(0, topWrongLimit)
    .map((card) => ({
      cardId: card.id,
      deckId: card.deckId,
      deckTitle: deckMap.get(card.deckId)?.title ?? DELETED_DECK_LABEL,
      question: card.question,
      correctAnswer: card.correctAnswer,
      wrongCount: card.wrongCount,
      needsReview: card.needsReview === true,
    }));

  return {
    totalDecks: decks.length,
    totalCards: cards.length,
    totalNeedsReviewCount,
    deckSummaries,
    recentSessions,
    topWrongCards,
  };
}
