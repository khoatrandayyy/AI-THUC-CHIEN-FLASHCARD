import type { Card, Deck, DeckExportPayload, ExportedCard, ExportedDeck } from '../types';
import { createId, getDb, listCardsByDeck, listDecks } from './db';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateCardPayload(rawCard: unknown, deckIndex: number, cardIndex: number): ExportedCard {
  const prefix = `Bộ thẻ #${deckIndex + 1}, thẻ #${cardIndex + 1}`;
  if (!isPlainObject(rawCard)) {
    throw new Error(`${prefix}: cấu trúc thẻ không hợp lệ.`);
  }

  if (typeof rawCard.question !== 'string' || rawCard.question.trim().length === 0) {
    throw new Error(`${prefix}: thiếu câu hỏi hợp lệ.`);
  }
  if (typeof rawCard.correctAnswer !== 'string' || rawCard.correctAnswer.trim().length === 0) {
    throw new Error(`${prefix}: thiếu đáp án đúng hợp lệ.`);
  }
  if (!Array.isArray(rawCard.distractors) || rawCard.distractors.length !== 3) {
    throw new Error(`${prefix}: phải có đúng 3 đáp án sai (distractors).`);
  }

  const distractors: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    const item = rawCard.distractors[i];
    if (typeof item !== 'string' || item.trim().length === 0) {
      throw new Error(`${prefix}: đáp án sai #${i + 1} không được rỗng.`);
    }
    distractors.push(item.trim());
  }

  const normalizedCorrect = rawCard.correctAnswer.trim().toLowerCase();
  const normalizedSet = new Set<string>([normalizedCorrect]);
  for (const d of distractors) {
    const norm = d.toLowerCase();
    if (norm === normalizedCorrect) {
      throw new Error(`${prefix}: đáp án sai không được trùng với đáp án đúng.`);
    }
    if (normalizedSet.has(norm)) {
      throw new Error(`${prefix}: 3 đáp án sai phải khác nhau.`);
    }
    normalizedSet.add(norm);
  }

  if (rawCard.explanation !== undefined && typeof rawCard.explanation !== 'string') {
    throw new Error(`${prefix}: lời giải thích phải là chuỗi văn bản.`);
  }

  if (
    rawCard.wrongCount !== undefined &&
    (typeof rawCard.wrongCount !== 'number' || !Number.isFinite(rawCard.wrongCount) || rawCard.wrongCount < 0)
  ) {
    throw new Error(`${prefix}: wrongCount không hợp lệ.`);
  }

  if (rawCard.needsReview !== undefined && typeof rawCard.needsReview !== 'boolean') {
    throw new Error(`${prefix}: needsReview phải là boolean.`);
  }

  const normalizedCard: ExportedCard = {
    question: rawCard.question.trim(),
    correctAnswer: rawCard.correctAnswer.trim(),
    distractors: [distractors[0], distractors[1], distractors[2]],
  };

  if (rawCard.explanation !== undefined && rawCard.explanation.trim().length > 0) {
    normalizedCard.explanation = rawCard.explanation.trim();
  }
  if (rawCard.wrongCount !== undefined) {
    normalizedCard.wrongCount = Math.floor(rawCard.wrongCount);
  }
  if (rawCard.needsReview !== undefined) {
    normalizedCard.needsReview = rawCard.needsReview;
  }

  return normalizedCard;
}

function validateImportPayload(rawJson: string): DeckExportPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('File JSON không đúng cú pháp.');
  }

  if (!isPlainObject(parsed)) {
    throw new Error('Dữ liệu JSON phải là một object hợp lệ.');
  }

  if (parsed.schemaVersion !== 1) {
    throw new Error('Phiên bản schema JSON không được hỗ trợ (yêu cầu schemaVersion: 1).');
  }

  if (!Array.isArray(parsed.decks) || parsed.decks.length === 0) {
    throw new Error('File JSON phải chứa ít nhất 1 bộ thẻ trong mảng decks.');
  }

  const includeProgress = typeof parsed.includeProgress === 'boolean' ? parsed.includeProgress : false;

  const validatedDecks: ExportedDeck[] = parsed.decks.map((rawDeck, deckIndex) => {
    if (!isPlainObject(rawDeck)) {
      throw new Error(`Bộ thẻ #${deckIndex + 1}: cấu trúc không hợp lệ.`);
    }
    if (typeof rawDeck.title !== 'string' || rawDeck.title.trim().length === 0) {
      throw new Error(`Bộ thẻ #${deckIndex + 1}: thiếu tên bộ thẻ (title).`);
    }
    if (rawDeck.description !== undefined && typeof rawDeck.description !== 'string') {
      throw new Error(`Bộ thẻ #${deckIndex + 1}: description phải là chuỗi văn bản.`);
    }
    if (!Array.isArray(rawDeck.cards)) {
      throw new Error(`Bộ thẻ #${deckIndex + 1}: danh sách thẻ (cards) phải là mảng.`);
    }

    const cards = rawDeck.cards.map((rawCard, cardIndex) =>
      validateCardPayload(rawCard, deckIndex, cardIndex)
    );

    const exportedDeck: ExportedDeck = {
      title: rawDeck.title.trim(),
      cards,
    };
    if (rawDeck.description !== undefined && rawDeck.description.trim().length > 0) {
      exportedDeck.description = rawDeck.description.trim();
    }
    return exportedDeck;
  });

  return {
    schemaVersion: 1,
    exportedAt: typeof parsed.exportedAt === 'number' ? parsed.exportedAt : Date.now(),
    includeProgress,
    decks: validatedDecks,
  };
}

function resolveUniqueDeckTitle(baseTitle: string, existingTitlesLower: Set<string>): string {
  const normalizedBase = baseTitle.trim().toLowerCase();
  if (!existingTitlesLower.has(normalizedBase)) {
    existingTitlesLower.add(normalizedBase);
    return baseTitle.trim();
  }

  const firstCandidate = `${baseTitle.trim()} (Imported)`;
  if (!existingTitlesLower.has(firstCandidate.toLowerCase())) {
    existingTitlesLower.add(firstCandidate.toLowerCase());
    return firstCandidate;
  }

  let suffixIndex = 2;
  while (true) {
    const candidate = `${baseTitle.trim()} (Imported ${suffixIndex})`;
    if (!existingTitlesLower.has(candidate.toLowerCase())) {
      existingTitlesLower.add(candidate.toLowerCase());
      return candidate;
    }
    suffixIndex += 1;
  }
}

/**
 * Exports selected (or all) decks to a schemaVersion 1 JSON string.
 * When `includeProgress` is false, resets `wrongCount` to 0 and `needsReview` to false.
 */
export async function exportDecksToJson(
  deckIds?: string[],
  includeProgress = false
): Promise<string> {
  const allDecks = await listDecks();
  const targetDecks =
    deckIds === undefined ? allDecks : allDecks.filter((deck) => deckIds.includes(deck.id));

  const exportedDecks: ExportedDeck[] = await Promise.all(
    targetDecks.map(async (deck) => {
      const cards = await listCardsByDeck(deck.id);
      const exportedCards: ExportedCard[] = cards.map((card) => {
        const entry: ExportedCard = {
          question: card.question,
          correctAnswer: card.correctAnswer,
          distractors: [...card.distractors] as [string, string, string],
          wrongCount: includeProgress ? card.wrongCount : 0,
          needsReview: includeProgress ? card.needsReview : false,
        };
        if (card.explanation !== undefined && card.explanation.length > 0) {
          entry.explanation = card.explanation;
        }
        return entry;
      });

      const exportedDeck: ExportedDeck = {
        title: deck.title,
        cards: exportedCards,
      };
      if (deck.description !== undefined && deck.description.length > 0) {
        exportedDeck.description = deck.description;
      }
      return exportedDeck;
    })
  );

  const payload: DeckExportPayload = {
    schemaVersion: 1,
    exportedAt: Date.now(),
    includeProgress,
    decks: exportedDecks,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Validates and imports decks from a JSON string into IndexedDB atomically.
 * Rejects malformed payloads without mutating existing DB records.
 * Renames duplicate deck titles with the `(Imported)` suffix.
 */
export async function importDecksFromJson(rawJson: string): Promise<Deck[]> {
  const payload = validateImportPayload(rawJson);
  const existingDecks = await listDecks();
  const existingTitlesLower = new Set(existingDecks.map((d) => d.title.trim().toLowerCase()));

  const now = Date.now();
  const newDecks: Deck[] = [];
  const newCards: Card[] = [];

  payload.decks.forEach((importedDeck, deckIndex) => {
    const deckId = createId();
    const deckTime = now + deckIndex;
    const resolvedTitle = resolveUniqueDeckTitle(importedDeck.title, existingTitlesLower);

    const deckRecord: Deck = {
      id: deckId,
      title: resolvedTitle,
      createdAt: deckTime,
      updatedAt: deckTime,
    };
    if (importedDeck.description !== undefined) {
      deckRecord.description = importedDeck.description;
    }
    newDecks.push(deckRecord);

    importedDeck.cards.forEach((importedCard, cardIndex) => {
      const cardTime = now + deckIndex * 1000 + cardIndex;
      const cardRecord: Card = {
        id: createId(),
        deckId,
        question: importedCard.question,
        correctAnswer: importedCard.correctAnswer,
        distractors: [...importedCard.distractors] as [string, string, string],
        wrongCount: payload.includeProgress ? (importedCard.wrongCount ?? 0) : 0,
        needsReview: payload.includeProgress ? (importedCard.needsReview ?? false) : false,
        createdAt: cardTime,
        updatedAt: cardTime,
      };
      if (importedCard.explanation !== undefined) {
        cardRecord.explanation = importedCard.explanation;
      }
      newCards.push(cardRecord);
    });
  });

  const db = await getDb();
  const tx = db.transaction(['decks', 'cards'], 'readwrite');
  await Promise.all([
    ...newDecks.map((deck) => tx.objectStore('decks').put(deck)),
    ...newCards.map((card) => tx.objectStore('cards').put(card)),
    tx.done,
  ]);

  return newDecks;
}
