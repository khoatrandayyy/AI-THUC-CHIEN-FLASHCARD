import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Card, Deck, QuizSession } from '../types';

export const DB_NAME = 'flashcard_mvp_db';
export const DB_VERSION = 1;

/**
 * Generates a unique identifier using `crypto.randomUUID` with a random fallback.
 */
export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export interface FlashcardDbSchema extends DBSchema {
  decks: {
    key: string;
    value: Deck;
  };
  cards: {
    key: string;
    value: Card;
    indexes: {
      'by-deckId': string;
      'by-needsReview': number;
    };
  };
  quizSessions: {
    key: string;
    value: QuizSession;
    indexes: {
      'by-completedAt': number;
    };
  };
  meta: {
    key: string;
    value: MetaRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<FlashcardDbSchema>> | null = null;

/**
 * Opens or returns the singleton IndexedDB connection for `flashcard_mvp_db`.
 * Resets the cached promise when closed so subsequent calls reopen cleanly.
 */
export async function getDb(): Promise<IDBPDatabase<FlashcardDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<FlashcardDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('decks')) {
          db.createObjectStore('decks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('cards')) {
          const cardsStore = db.createObjectStore('cards', { keyPath: 'id' });
          cardsStore.createIndex('by-deckId', 'deckId');
          cardsStore.createIndex('by-needsReview', 'needsReview');
        }
        if (!db.objectStoreNames.contains('quizSessions')) {
          const sessionsStore = db.createObjectStore('quizSessions', { keyPath: 'id' });
          sessionsStore.createIndex('by-completedAt', 'completedAt');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
      blocking(_currentVersion, _blockedVersion, _event) {
        dbPromise = null;
      },
      terminated() {
        dbPromise = null;
      },
    })
      .then((db) => {
        const originalClose = db.close.bind(db);
        db.close = () => {
          dbPromise = null;
          originalClose();
        };
        return db;
      })
      .catch((error) => {
        dbPromise = null;
        throw error;
      });
  }
  return dbPromise;
}

export async function listDecks(): Promise<Deck[]> {
  const db = await getDb();
  const decks = await db.getAll('decks');
  return decks.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getDeck(id: string): Promise<Deck | undefined> {
  const db = await getDb();
  return db.get('decks', id);
}

export async function saveDeck(deck: Deck): Promise<Deck> {
  const db = await getDb();
  await db.put('decks', deck);
  return deck;
}

/**
 * Deletes a deck and all of its child cards atomically in one transaction.
 */
export async function deleteDeckCascade(deckId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['decks', 'cards'], 'readwrite');
  const cardKeys = await tx.objectStore('cards').index('by-deckId').getAllKeys(deckId);
  await Promise.all([
    tx.objectStore('decks').delete(deckId),
    ...cardKeys.map((cardKey) => tx.objectStore('cards').delete(cardKey)),
    tx.done,
  ]);
}

export async function listCardsByDeck(deckId: string): Promise<Card[]> {
  const db = await getDb();
  const cards = await db.getAllFromIndex('cards', 'by-deckId', deckId);
  return cards.sort((a, b) => a.createdAt - b.createdAt);
}

export async function listAllCards(): Promise<Card[]> {
  const db = await getDb();
  return db.getAll('cards');
}

export async function saveCards(cards: Card[]): Promise<Card[]> {
  if (cards.length === 0) {
    return [];
  }
  const db = await getDb();
  const tx = db.transaction('cards', 'readwrite');
  await Promise.all([...cards.map((card) => tx.store.put(card)), tx.done]);
  return cards;
}

export async function deleteCard(cardId: string): Promise<void> {
  const db = await getDb();
  await db.delete('cards', cardId);
}

export async function listQuizSessions(): Promise<QuizSession[]> {
  const db = await getDb();
  const sessions = await db.getAllFromIndex('quizSessions', 'by-completedAt');
  return sessions.reverse();
}

export async function saveQuizSession(session: QuizSession): Promise<QuizSession> {
  const db = await getDb();
  await db.put('quizSessions', session);
  return session;
}

export async function getMeta<T = unknown>(key: string): Promise<T | undefined> {
  const db = await getDb();
  const record = await db.get('meta', key);
  return record?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key, value });
}
