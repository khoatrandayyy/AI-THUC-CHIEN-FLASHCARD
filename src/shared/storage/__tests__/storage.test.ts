import { beforeEach, describe, expect, it } from 'vitest';
import {
  deleteCard,
  deleteDeckCascade,
  getDb,
  getDeck,
  listAllCards,
  listCardsByDeck,
  listDecks,
  listQuizSessions,
  saveCards,
  saveDeck,
  saveQuizSession,
} from '../db';
import { ensureSeededOnce } from '../seed';
import { exportDecksToJson, importDecksFromJson } from '../exportImport';
import type { Card, Deck, DeckExportPayload, QuizSession } from '../../types';

async function clearDatabase(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['decks', 'cards', 'quizSessions', 'meta'], 'readwrite');
  await Promise.all([
    tx.objectStore('decks').clear(),
    tx.objectStore('cards').clear(),
    tx.objectStore('quizSessions').clear(),
    tx.objectStore('meta').clear(),
    tx.done,
  ]);
}

function makeCard(overrides: Partial<Card> & { id: string; deckId: string }): Card {
  const now = Date.now();
  return {
    question: 'Câu hỏi mẫu?',
    correctAnswer: 'Đáp án đúng',
    distractors: ['Sai 1', 'Sai 2', 'Sai 3'],
    explanation: 'Giải thích mẫu',
    wrongCount: 0,
    needsReview: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeDeck(overrides: Partial<Deck> & { id: string; title: string }): Deck {
  const now = Date.now();
  return {
    description: 'Mô tả bộ thẻ',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('IndexedDB storage layer (src/shared/storage)', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  it('test_ensureSeededOnce_creates_sample_decks_once_and_does_not_reseed_after_delete_all', async () => {
    const firstSeed = await ensureSeededOnce();
    expect(firstSeed).toBe(true);

    const decks = await listDecks();
    expect(decks).toHaveLength(2);

    for (const deck of decks) {
      const cards = await listCardsByDeck(deck.id);
      expect(cards.length).toBeGreaterThanOrEqual(6);
      expect(cards.length).toBeLessThanOrEqual(8);
      for (const card of cards) {
        expect(card.question.trim().length).toBeGreaterThan(0);
        expect(card.correctAnswer.trim().length).toBeGreaterThan(0);
        expect(card.distractors).toHaveLength(3);
        const normalizedChoices = new Set(
          [card.correctAnswer, ...card.distractors].map((item) => item.trim().toLowerCase())
        );
        expect(normalizedChoices.size).toBe(4);
        expect(card.explanation?.trim().length).toBeGreaterThan(0);
      }
    }

    const db = await getDb();
    const seededMeta = await db.get('meta', 'seeded');
    expect(seededMeta).toEqual({ key: 'seeded', value: true });

    for (const deck of decks) {
      await deleteDeckCascade(deck.id);
    }

    expect(await listDecks()).toHaveLength(0);
    expect(await listAllCards()).toHaveLength(0);

    const secondSeed = await ensureSeededOnce();
    expect(secondSeed).toBe(false);
    expect(await listDecks()).toHaveLength(0);
  });

  it('test_deleteDeckCascade_removes_deck_and_its_cards', async () => {
    const deck1 = makeDeck({ id: 'deck-1', title: 'Bộ 1' });
    const deck2 = makeDeck({ id: 'deck-2', title: 'Bộ 2' });
    await saveDeck(deck1);
    await saveDeck(deck2);

    await saveCards([
      makeCard({ id: 'card-1', deckId: 'deck-1', question: 'Q1' }),
      makeCard({ id: 'card-2', deckId: 'deck-1', question: 'Q2' }),
      makeCard({ id: 'card-3', deckId: 'deck-2', question: 'Q3' }),
    ]);

    await deleteDeckCascade('deck-1');

    expect(await getDeck('deck-1')).toBeUndefined();
    expect(await listCardsByDeck('deck-1')).toHaveLength(0);

    const remainingDeck = await getDeck('deck-2');
    expect(remainingDeck?.title).toBe('Bộ 2');
    const remainingCards = await listCardsByDeck('deck-2');
    expect(remainingCards).toHaveLength(1);
    expect(remainingCards[0].id).toBe('card-3');

    await deleteCard('card-3');
    expect(await listCardsByDeck('deck-2')).toHaveLength(0);
  });

  it('test_importDecksFromJson_rejects_invalid_distractors_without_mutating_db', async () => {
    const existingDeck = makeDeck({ id: 'deck-existing', title: 'Bộ hiện có' });
    const existingCard = makeCard({
      id: 'card-existing',
      deckId: 'deck-existing',
      question: 'Câu hỏi gốc',
    });
    await saveDeck(existingDeck);
    await saveCards([existingCard]);

    const invalidPayloads = [
      JSON.stringify({
        schemaVersion: 2,
        exportedAt: Date.now(),
        includeProgress: false,
        decks: [
          {
            title: 'Sai version',
            cards: [
              {
                question: 'Q',
                correctAnswer: 'A',
                distractors: ['B', 'C', 'D'],
              },
            ],
          },
        ],
      }),
      JSON.stringify({
        schemaVersion: 1,
        exportedAt: Date.now(),
        includeProgress: false,
        decks: [
          {
            title: 'Thiếu distractor',
            cards: [
              {
                question: 'Q',
                correctAnswer: 'A',
                distractors: ['B', 'C'],
              },
            ],
          },
        ],
      }),
      JSON.stringify({
        schemaVersion: 1,
        exportedAt: Date.now(),
        includeProgress: false,
        decks: [
          {
            title: 'Trùng đáp án đúng',
            cards: [
              {
                question: 'Q',
                correctAnswer: 'A',
                distractors: ['a', 'C', 'D'],
              },
            ],
          },
        ],
      }),
      JSON.stringify({
        schemaVersion: 1,
        exportedAt: Date.now(),
        includeProgress: false,
        decks: [
          {
            title: 'Distractor rỗng',
            cards: [
              {
                question: 'Q',
                correctAnswer: 'A',
                distractors: ['B', '   ', 'D'],
              },
            ],
          },
        ],
      }),
    ];

    for (const rawJson of invalidPayloads) {
      await expect(importDecksFromJson(rawJson)).rejects.toThrow();
    }

    const decksAfter = await listDecks();
    const cardsAfter = await listAllCards();
    expect(decksAfter).toHaveLength(1);
    expect(decksAfter[0].id).toBe('deck-existing');
    expect(cardsAfter).toHaveLength(1);
    expect(cardsAfter[0].id).toBe('card-existing');
  });

  it('test_importDecksFromJson_renames_duplicate_title_with_imported_suffix', async () => {
    const deck = makeDeck({ id: 'deck-web', title: 'Lập trình Web' });
    const card = makeCard({
      id: 'card-web-1',
      deckId: 'deck-web',
      question: 'HTTP 404 nghĩa là gì?',
      correctAnswer: 'Not Found',
      distractors: ['OK', 'Unauthorized', 'Internal Server Error'],
      wrongCount: 3,
      needsReview: true,
    });
    await saveDeck(deck);
    await saveCards([card]);

    const cleanJson = await exportDecksToJson(['deck-web'], false);
    const parsedClean = JSON.parse(cleanJson) as DeckExportPayload;
    expect(parsedClean.schemaVersion).toBe(1);
    expect(parsedClean.includeProgress).toBe(false);
    expect(parsedClean.decks[0].cards[0].wrongCount).toBe(0);
    expect(parsedClean.decks[0].cards[0].needsReview).toBe(false);

    const importedDecks = await importDecksFromJson(cleanJson);
    expect(importedDecks).toHaveLength(1);
    expect(importedDecks[0].id).not.toBe('deck-web');
    expect(importedDecks[0].title).toBe('Lập trình Web (Imported)');

    const allDecks = await listDecks();
    expect(allDecks).toHaveLength(2);
    expect(allDecks.map((d) => d.title).sort()).toEqual([
      'Lập trình Web',
      'Lập trình Web (Imported)',
    ]);

    const importedCards = await listCardsByDeck(importedDecks[0].id);
    expect(importedCards).toHaveLength(1);
    expect(importedCards[0].id).not.toBe('card-web-1');
    expect(importedCards[0].wrongCount).toBe(0);
    expect(importedCards[0].needsReview).toBe(false);

    const progressJson = await exportDecksToJson(['deck-web'], true);
    const importedWithProgress = await importDecksFromJson(progressJson);
    const progressCards = await listCardsByDeck(importedWithProgress[0].id);
    expect(progressCards[0].wrongCount).toBe(3);
    expect(progressCards[0].needsReview).toBe(true);
  });

  it('test_quiz_sessions_and_cards_persist_across_db_reopen', async () => {
    const deck = makeDeck({ id: 'deck-persist', title: 'Bộ bền vững' });
    const card = makeCard({
      id: 'card-persist-1',
      deckId: 'deck-persist',
      wrongCount: 2,
      needsReview: true,
    });
    const session: QuizSession = {
      id: 'session-1',
      deckId: null,
      deckTitle: 'Tất cả câu sai',
      mode: 'review-wrong',
      totalQuestions: 5,
      correctCount: 4,
      wrongCardIds: ['card-persist-1'],
      completedAt: 1733100000000,
    };

    await saveDeck(deck);
    await saveCards([card]);
    await saveQuizSession(session);

    const dbBeforeClose = await getDb();
    expect(Array.from(dbBeforeClose.objectStoreNames).sort()).toEqual([
      'cards',
      'decks',
      'meta',
      'quizSessions',
    ]);
    dbBeforeClose.close();

    const dbReopened = await getDb();
    const cardsTx = dbReopened.transaction('cards', 'readonly');
    expect(Array.from(cardsTx.store.indexNames).sort()).toEqual(['by-deckId', 'by-needsReview']);
    await cardsTx.done;

    const sessionsTx = dbReopened.transaction('quizSessions', 'readonly');
    expect(Array.from(sessionsTx.store.indexNames)).toEqual(['by-completedAt']);
    await sessionsTx.done;

    const loadedDecks = await listDecks();
    const loadedCards = await listAllCards();
    const loadedSessions = await listQuizSessions();

    expect(loadedDecks).toHaveLength(1);
    expect(loadedDecks[0].title).toBe('Bộ bền vững');
    expect(loadedCards).toHaveLength(1);
    expect(loadedCards[0].wrongCount).toBe(2);
    expect(loadedCards[0].needsReview).toBe(true);
    expect(loadedSessions).toHaveLength(1);
    expect(loadedSessions[0]).toEqual(session);
  });
});
