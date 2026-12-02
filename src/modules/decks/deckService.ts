import {
  createId,
  deleteCard,
  deleteDeckCascade,
  getDeck,
  listAllCards,
  listCardsByDeck,
  listDecks,
  saveCards,
  saveDeck,
} from '../../shared/storage/db';
import { exportDecksToJson, importDecksFromJson } from '../../shared/storage/exportImport';
import type { Card, Deck, DraftCard } from '../../shared/types';

export interface DeckSummary {
  deck: Deck;
  totalCards: number;
  needsReviewCount: number;
}

/**
 * Validates a draft 4-option flashcard.
 * Returns a Vietnamese error message when invalid, or `null` when valid.
 */
export function validateCardInput(input: DraftCard): string | null {
  const question = input.question.trim();
  if (question.length === 0) {
    return 'Vui lòng nhập câu hỏi.';
  }

  const correctAnswer = input.correctAnswer.trim();
  if (correctAnswer.length === 0) {
    return 'Vui lòng nhập đáp án đúng.';
  }

  if (!Array.isArray(input.distractors) || input.distractors.length !== 3) {
    return 'Thẻ phải có đủ 3 đáp án sai.';
  }

  const trimmedDistractors = input.distractors.map((item) => item.trim());
  for (let i = 0; i < trimmedDistractors.length; i += 1) {
    if (trimmedDistractors[i].length === 0) {
      return `Vui lòng nhập đầy đủ đáp án sai #${i + 1}.`;
    }
  }

  const normalizedCorrect = correctAnswer.toLowerCase();
  const seen = new Set<string>([normalizedCorrect]);

  for (const distractor of trimmedDistractors) {
    const normalized = distractor.toLowerCase();
    if (normalized === normalizedCorrect) {
      return 'Đáp án sai không được trùng với đáp án đúng.';
    }
    if (seen.has(normalized)) {
      return '3 đáp án sai phải khác nhau.';
    }
    seen.add(normalized);
  }

  return null;
}

/**
 * Filters cards by a keyword across question, correct answer, distractors, and explanation.
 */
export function filterCards(cards: Card[], query: string): Card[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (normalizedQuery.length === 0) {
    return cards;
  }

  return cards.filter((card) => {
    const searchableFields = [
      card.question,
      card.correctAnswer,
      ...card.distractors,
      card.explanation ?? '',
    ];
    return searchableFields.some((field) => field.toLowerCase().includes(normalizedQuery));
  });
}

/**
 * Creates and persists a new deck with default timestamps.
 */
export async function createDeckWithDefaults(
  title: string,
  description?: string
): Promise<Deck> {
  const trimmedTitle = title.trim();
  if (trimmedTitle.length === 0) {
    throw new Error('Tên bộ thẻ không được để trống.');
  }

  const now = Date.now();
  const deck: Deck = {
    id: createId(),
    title: trimmedTitle,
    createdAt: now,
    updatedAt: now,
  };

  const trimmedDescription = description?.trim();
  if (trimmedDescription && trimmedDescription.length > 0) {
    deck.description = trimmedDescription;
  }

  return saveDeck(deck);
}

/**
 * Updates an existing deck's title and optional description.
 */
export async function updateDeckMetadata(
  deckId: string,
  title: string,
  description?: string
): Promise<Deck> {
  const trimmedTitle = title.trim();
  if (trimmedTitle.length === 0) {
    throw new Error('Tên bộ thẻ không được để trống.');
  }

  const existing = await getDeck(deckId);
  if (!existing) {
    throw new Error('Không tìm thấy bộ thẻ.');
  }

  const updated: Deck = {
    id: existing.id,
    title: trimmedTitle,
    createdAt: existing.createdAt,
    updatedAt: Date.now(),
  };

  const trimmedDescription = description?.trim();
  if (trimmedDescription && trimmedDescription.length > 0) {
    updated.description = trimmedDescription;
  }

  return saveDeck(updated);
}

/**
 * Validates and creates or updates a card inside a deck, refreshing the parent deck's `updatedAt`.
 */
export async function upsertCardInDeck(
  deckId: string,
  card: DraftCard,
  existingId?: string
): Promise<Card> {
  const validationError = validateCardInput(card);
  if (validationError !== null) {
    throw new Error(validationError);
  }

  const now = Date.now();
  const existingCards = existingId ? await listCardsByDeck(deckId) : [];
  const existingCard = existingId
    ? existingCards.find((item) => item.id === existingId)
    : undefined;

  const trimmedDistractors: [string, string, string] = [
    card.distractors[0].trim(),
    card.distractors[1].trim(),
    card.distractors[2].trim(),
  ];

  const savedCard: Card = {
    id: existingCard?.id ?? existingId ?? createId(),
    deckId,
    question: card.question.trim(),
    correctAnswer: card.correctAnswer.trim(),
    distractors: trimmedDistractors,
    wrongCount: existingCard?.wrongCount ?? 0,
    needsReview: existingCard?.needsReview ?? false,
    createdAt: existingCard?.createdAt ?? now,
    updatedAt: now,
  };

  const trimmedExplanation = card.explanation?.trim();
  if (trimmedExplanation && trimmedExplanation.length > 0) {
    savedCard.explanation = trimmedExplanation;
  }

  await saveCards([savedCard]);

  const deck = await getDeck(deckId);
  if (deck) {
    await saveDeck({ ...deck, updatedAt: now });
  }

  return savedCard;
}

/**
 * Deletes a card and refreshes the parent deck's `updatedAt`.
 */
export async function deleteCardInDeck(deckId: string, cardId: string): Promise<void> {
  await deleteCard(cardId);
  const deck = await getDeck(deckId);
  if (deck) {
    await saveDeck({ ...deck, updatedAt: Date.now() });
  }
}

/**
 * Loads all decks with card counts and `needsReview === true` counts computed in JS.
 */
export async function listDeckSummaries(): Promise<DeckSummary[]> {
  const [decks, allCards] = await Promise.all([listDecks(), listAllCards()]);

  const statsByDeck = new Map<string, { total: number; review: number }>();
  for (const card of allCards) {
    const current = statsByDeck.get(card.deckId) ?? { total: 0, review: 0 };
    current.total += 1;
    if (card.needsReview === true) {
      current.review += 1;
    }
    statsByDeck.set(card.deckId, current);
  }

  return decks.map((deck) => {
    const stats = statsByDeck.get(deck.id) ?? { total: 0, review: 0 };
    return {
      deck,
      totalCards: stats.total,
      needsReviewCount: stats.review,
    };
  });
}

/**
 * Triggers a `.json` file download in the browser.
 */
export function triggerJsonDownload(filename: string, jsonContent: string): void {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Reads a File object's text content with FileReader fallback for older DOM environments.
 */
export async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Không thể đọc file đã chọn.'));
    reader.readAsText(file);
  });
}

export { deleteDeckCascade, exportDecksToJson, importDecksFromJson };
