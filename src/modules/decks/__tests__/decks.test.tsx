import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  getDb,
  getDeck,
  listCardsByDeck,
  listDecks,
  saveCards,
  saveDeck,
} from '../../../shared/storage/db';
import type { Card, Deck } from '../../../shared/types';
import { validateCardInput } from '../deckService';
import { DeckListView } from '../DeckListView';
import { DeckDetailView } from '../DeckDetailView';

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

function makeDeck(overrides: Partial<Deck> & { id: string; title: string }): Deck {
  const now = Date.now();
  return {
    description: 'Mô tả mặc định',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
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

describe('Decks module (src/modules/decks)', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('test_validateCardInput_requires_question_correctAnswer_and_3_distinct_distractors', () => {
    expect(
      validateCardInput({
        question: '   ',
        correctAnswer: 'A',
        distractors: ['B', 'C', 'D'],
      })
    ).not.toBeNull();

    expect(
      validateCardInput({
        question: 'Thủ đô của Việt Nam là gì?',
        correctAnswer: '  ',
        distractors: ['TP.HCM', 'Đà Nẵng', 'Huế'],
      })
    ).not.toBeNull();

    expect(
      validateCardInput({
        question: 'Thủ đô của Việt Nam là gì?',
        correctAnswer: 'Hà Nội',
        distractors: ['TP.HCM', '', 'Huế'],
      })
    ).not.toBeNull();

    expect(
      validateCardInput({
        question: 'Thủ đô của Việt Nam là gì?',
        correctAnswer: 'Hà Nội',
        distractors: ['hà nội', 'TP.HCM', 'Huế'],
      })
    ).not.toBeNull();

    expect(
      validateCardInput({
        question: 'Thủ đô của Việt Nam là gì?',
        correctAnswer: 'Hà Nội',
        distractors: ['TP.HCM', 'tp.hcm', 'Huế'],
      })
    ).not.toBeNull();

    expect(
      validateCardInput({
        question: 'Thủ đô của Việt Nam là gì?',
        correctAnswer: 'Hà Nội',
        distractors: ['TP.HCM', 'Đà Nẵng', 'Huế'],
        explanation: 'Hà Nội là thủ đô từ năm 1945.',
      })
    ).toBeNull();
  });

  it('test_DeckListView_persists_new_deck_in_indexeddb_and_rejects_invalid_json_import', async () => {
    const onOpenDeck = vi.fn();
    const onStartStudy = vi.fn();
    const onOpenAiForDeck = vi.fn();

    const firstRender = render(
      <DeckListView
        onOpenDeck={onOpenDeck}
        onStartStudy={onStartStudy}
        onOpenAiForDeck={onOpenAiForDeck}
      />
    );

    const createBtn = await screen.findByRole('button', { name: /tạo bộ thẻ/i });
    fireEvent.click(createBtn);

    const titleInput = screen.getByLabelText(/tên bộ thẻ/i);
    const descInput = screen.getByLabelText(/mô tả/i);
    fireEvent.change(titleInput, { target: { value: 'Từ vựng IELTS' } });
    fireEvent.change(descInput, { target: { value: 'Chủ đề công nghệ' } });

    const submitBtn = screen.getByRole('button', { name: /lưu bộ thẻ/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Từ vựng IELTS')).toBeInTheDocument();
    });

    const storedDecks = await listDecks();
    expect(storedDecks).toHaveLength(1);
    expect(storedDecks[0].title).toBe('Từ vựng IELTS');
    expect(storedDecks[0].description).toBe('Chủ đề công nghệ');

    firstRender.unmount();

    render(
      <DeckListView
        onOpenDeck={onOpenDeck}
        onStartStudy={onStartStudy}
        onOpenAiForDeck={onOpenAiForDeck}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Từ vựng IELTS')).toBeInTheDocument();
    });

    const invalidFile = new File(['{ invalid json'], 'broken.json', {
      type: 'application/json',
    });
    const fileInput = screen.getByLabelText(/nhập json|import json/i) as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [invalidFile] } });

    await waitFor(() => {
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(/json/i);
    });

    const decksAfterInvalidImport = await listDecks();
    expect(decksAfterInvalidImport).toHaveLength(1);
    expect(decksAfterInvalidImport[0].title).toBe('Từ vựng IELTS');
  });

  it('test_DeckDetailView_filters_cards_by_keyword_edits_card_and_toggles_review_wrong_cta', async () => {
    const deck = makeDeck({ id: 'deck-detail-1', title: 'Kiến thức Web' });
    const card1 = makeCard({
      id: 'card-1',
      deckId: 'deck-detail-1',
      question: 'HTTP 404 là gì?',
      correctAnswer: 'Not Found',
      distractors: ['OK', 'Forbidden', 'Bad Request'],
      needsReview: false,
    });
    const card2 = makeCard({
      id: 'card-2',
      deckId: 'deck-detail-1',
      question: 'Thẻ HTML nào tạo liên kết?',
      correctAnswer: '<a>',
      distractors: ['<div>', '<span>', '<p>'],
      needsReview: false,
    });

    await saveDeck(deck);
    await saveCards([card1, card2]);

    const onBack = vi.fn();
    const onStartStudy = vi.fn();
    const onOpenAiForDeck = vi.fn();

    const firstView = render(
      <DeckDetailView
        deckId="deck-detail-1"
        onBack={onBack}
        onStartStudy={onStartStudy}
        onOpenAiForDeck={onOpenAiForDeck}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('HTTP 404 là gì?')).toBeInTheDocument();
      expect(screen.getByText('Thẻ HTML nào tạo liên kết?')).toBeInTheDocument();
    });

    const reviewWrongBtnDisabled = screen.getByRole('button', { name: /ôn câu sai/i });
    expect(reviewWrongBtnDisabled).toBeDisabled();

    const searchInput = screen.getByLabelText(/tìm kiếm thẻ/i);
    fireEvent.change(searchInput, { target: { value: 'HTML' } });

    expect(screen.queryByText('HTTP 404 là gì?')).not.toBeInTheDocument();
    expect(screen.getByText('Thẻ HTML nào tạo liên kết?')).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: '' } });
    expect(screen.getByText('HTTP 404 là gì?')).toBeInTheDocument();

    const editButtons = screen.getAllByRole('button', { name: /^sửa$/i });
    fireEvent.click(editButtons[0]);

    const modal = screen.getByRole('dialog');
    const questionInput = within(modal).getByLabelText(/câu hỏi/i);
    fireEvent.change(questionInput, { target: { value: 'HTTP 404 nghĩa là gì?' } });

    const saveCardBtn = within(modal).getByRole('button', { name: /lưu thẻ/i });
    fireEvent.click(saveCardBtn);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByText('HTTP 404 nghĩa là gì?')).toBeInTheDocument();
    });

    const persistedCards = await listCardsByDeck('deck-detail-1');
    expect(persistedCards.find((c) => c.id === 'card-1')?.question).toBe(
      'HTTP 404 nghĩa là gì?'
    );

    firstView.unmount();

    await saveCards([{ ...card2, needsReview: true, wrongCount: 1 }]);

    render(
      <DeckDetailView
        deckId="deck-detail-1"
        onBack={onBack}
        onStartStudy={onStartStudy}
        onOpenAiForDeck={onOpenAiForDeck}
      />
    );

    const reviewWrongBtnEnabled = await screen.findByRole('button', { name: /ôn câu sai/i });
    await waitFor(() => {
      expect(reviewWrongBtnEnabled).toBeEnabled();
    });

    fireEvent.click(reviewWrongBtnEnabled);
    expect(onStartStudy).toHaveBeenCalledWith('deck-detail-1', 'quiz', true);
  });

  it('test_DeckListView_deleting_deck_with_confirmation_cascades_cards', async () => {
    const deckToDelete = makeDeck({ id: 'deck-del', title: 'Bộ thẻ cần xóa' });
    const deckToKeep = makeDeck({ id: 'deck-keep', title: 'Bộ thẻ giữ lại' });

    await saveDeck(deckToDelete);
    await saveDeck(deckToKeep);
    await saveCards([
      makeCard({ id: 'c-del-1', deckId: 'deck-del', question: 'Q xóa 1' }),
      makeCard({ id: 'c-del-2', deckId: 'deck-del', question: 'Q xóa 2' }),
      makeCard({ id: 'c-keep-1', deckId: 'deck-keep', question: 'Q giữ 1' }),
    ]);

    render(
      <DeckListView
        onOpenDeck={vi.fn()}
        onStartStudy={vi.fn()}
        onOpenAiForDeck={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Bộ thẻ cần xóa')).toBeInTheDocument();
      expect(screen.getByText('Bộ thẻ giữ lại')).toBeInTheDocument();
    });

    const deleteCardContainer = screen
      .getByText('Bộ thẻ cần xóa')
      .closest('article, li, div[data-deck-id]') as HTMLElement;
    const deleteBtn = within(deleteCardContainer).getByRole('button', { name: /^xóa$/i });
    fireEvent.click(deleteBtn);

    const confirmDialog = await screen.findByRole('dialog');
    expect(confirmDialog).toHaveTextContent(/Bộ thẻ cần xóa/);

    // Before confirming, deck is still present in IndexedDB
    expect(await getDeck('deck-del')).toBeDefined();

    const confirmBtn = within(confirmDialog).getByRole('button', { name: /xác nhận xóa/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.queryByText('Bộ thẻ cần xóa')).not.toBeInTheDocument();
    });

    expect(await getDeck('deck-del')).toBeUndefined();
    expect(await listCardsByDeck('deck-del')).toHaveLength(0);

    expect(await getDeck('deck-keep')).toBeDefined();
    expect(await listCardsByDeck('deck-keep')).toHaveLength(1);
  });
});
