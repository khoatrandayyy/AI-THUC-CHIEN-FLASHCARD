import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as dbModule from '../../../shared/storage/db';
import {
  getDb,
  listAllCards,
  listQuizSessions,
  saveCards,
  saveDeck,
  saveQuizSession,
  setMeta,
} from '../../../shared/storage/db';
import type { Card, Deck, QuizSession } from '../../../shared/types';
import { buildReportSummary } from '../analyticsSelectors';
import { ReportView } from '../ReportView';
import App from '../../../App';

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
    description: 'Mô tả bộ thẻ',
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

function makeSession(
  overrides: Partial<QuizSession> & { id: string; deckTitle: string }
): QuizSession {
  return {
    deckId: 'deck-1',
    mode: 'deck',
    totalQuestions: 5,
    correctCount: 4,
    wrongCardIds: [],
    completedAt: Date.now(),
    ...overrides,
  };
}

describe('Analytics module & App Shell (src/modules/analytics & src/App.tsx)', () => {
  beforeEach(async () => {
    await clearDatabase();
    window.location.hash = '#/decks';
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('test_buildReportSummary_aggregates_needsReview_sorts_sessions_newest_first_and_ranks_wrongCount', () => {
    const decks: Deck[] = [
      makeDeck({ id: 'deck-a', title: 'Giải tích' }),
      makeDeck({ id: 'deck-b', title: 'Cơ sở dữ liệu' }),
    ];

    const cards: Card[] = [
      makeCard({
        id: 'c1',
        deckId: 'deck-a',
        question: 'Đạo hàm của sin(x) là gì?',
        wrongCount: 2,
        needsReview: true,
      }),
      makeCard({
        id: 'c2',
        deckId: 'deck-a',
        question: 'Tích phân của 1/x là gì?',
        wrongCount: 5,
        needsReview: false,
      }),
      makeCard({
        id: 'c3',
        deckId: 'deck-b',
        question: 'SQL JOIN nào giữ tất cả bản ghi bảng trái?',
        wrongCount: 3,
        needsReview: true,
      }),
      makeCard({
        id: 'c4',
        deckId: 'deck-b',
        question: 'Khóa chính có được null không?',
        wrongCount: 0,
        needsReview: false,
      }),
      makeCard({
        id: 'c-orphan',
        deckId: 'deleted-deck',
        question: 'Thẻ thuộc bộ đã xóa?',
        wrongCount: 4,
        needsReview: true,
      }),
    ];

    const sessions: QuizSession[] = [
      makeSession({
        id: 's-old',
        deckId: 'deck-a',
        deckTitle: 'Giải tích',
        mode: 'deck',
        totalQuestions: 4,
        correctCount: 3,
        wrongCardIds: ['c1'],
        completedAt: 1000,
      }),
      makeSession({
        id: 's-newest',
        deckId: null,
        deckTitle: 'Tất cả câu sai',
        mode: 'review-wrong',
        totalQuestions: 2,
        correctCount: 2,
        wrongCardIds: [],
        completedAt: 3000,
      }),
      makeSession({
        id: 's-mid',
        deckId: 'deck-b',
        deckTitle: 'Cơ sở dữ liệu',
        mode: 'deck',
        totalQuestions: 2,
        correctCount: 1,
        wrongCardIds: ['c3', 'deleted-card-id'],
        completedAt: 2000,
      }),
    ];

    const summary = buildReportSummary(decks, cards, sessions);

    expect(summary.totalDecks).toBe(2);
    expect(summary.totalCards).toBe(5);
    expect(summary.totalNeedsReviewCount).toBe(3);

    const deckA = summary.deckSummaries.find((d) => d.deckId === 'deck-a');
    const deckB = summary.deckSummaries.find((d) => d.deckId === 'deck-b');
    expect(deckA).toEqual({
      deckId: 'deck-a',
      deckTitle: 'Giải tích',
      totalCards: 2,
      needsReviewCount: 1,
    });
    expect(deckB).toEqual({
      deckId: 'deck-b',
      deckTitle: 'Cơ sở dữ liệu',
      totalCards: 2,
      needsReviewCount: 1,
    });

    expect(summary.recentSessions.map((s) => s.id)).toEqual([
      's-newest',
      's-mid',
      's-old',
    ]);
    expect(summary.recentSessions[0].deckId).toBeNull();
    expect(summary.recentSessions[0].accuracyPercent).toBe(100);
    expect(summary.recentSessions[1].existingWrongCardsCount).toBe(1);
    expect(summary.recentSessions[1].deletedWrongCardsCount).toBe(1);

    expect(summary.topWrongCards.map((c) => c.cardId)).toEqual([
      'c2',
      'c-orphan',
      'c3',
      'c1',
    ]);
    expect(summary.topWrongCards[0].wrongCount).toBe(5);
    expect(summary.topWrongCards[1].deckTitle).toBe('Bộ thẻ đã xóa');
  });

  it('test_ReportView_handles_zero_wrong_cards_and_deleted_wrongCardIds_safely', async () => {
    const deck = makeDeck({ id: 'deck-clean', title: 'Mạng máy tính' });
    const card = makeCard({
      id: 'card-clean-1',
      deckId: 'deck-clean',
      question: 'Giao thức tầng vận chuyển tin cậy là gì?',
      correctAnswer: 'TCP',
      wrongCount: 0,
      needsReview: false,
    });
    const sessionWithDeletedWrongCard = makeSession({
      id: 'session-with-deleted',
      deckId: null,
      deckTitle: 'Tất cả câu sai',
      mode: 'review-wrong',
      totalQuestions: 3,
      correctCount: 2,
      wrongCardIds: ['deleted-card-999'],
      completedAt: Date.now(),
    });

    await saveDeck(deck);
    await saveCards([card]);
    await saveQuizSession(sessionWithDeletedWrongCard);

    const onStartReviewAllWrong = vi.fn();
    const onOpenDeck = vi.fn();

    render(
      <ReportView
        onStartReviewAllWrong={onStartReviewAllWrong}
        onOpenDeck={onOpenDeck}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Mạng máy tính')).toBeInTheDocument();
    });

    expect(
      screen.getByText(/Hiện không có câu sai nào cần ôn/i)
    ).toBeInTheDocument();

    const reviewFlashcardBtn = screen.getByRole('button', {
      name: /Ôn lại tất cả câu sai.*Lật thẻ/i,
    });
    const reviewQuizBtn = screen.getByRole('button', {
      name: /Ôn lại tất cả câu sai.*Quiz/i,
    });
    expect(reviewFlashcardBtn).toBeDisabled();
    expect(reviewQuizBtn).toBeDisabled();

    expect(screen.getByText('Tất cả câu sai')).toBeInTheDocument();
    expect(screen.getByText('2/3')).toBeInTheDocument();
    expect(screen.getByText('67%')).toBeInTheDocument();
    expect(
      screen.getByText(/Chưa có câu hỏi nào bị trả lời sai/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mạng máy tính' }));
    expect(onOpenDeck).toHaveBeenCalledWith('deck-clean');
  });

  it('test_App_end_to_end_quiz_mistake_report_and_review_all_wrong_cycle', async () => {
    const deck = makeDeck({
      id: 'deck-math',
      title: 'Toán học cơ bản',
      description: 'Kiểm tra phép tính cơ bản',
    });
    const card1 = makeCard({
      id: 'card-math-1',
      deckId: 'deck-math',
      question: '2 + 2 bằng mấy?',
      correctAnswer: '4',
      distractors: ['3', '5', '6'],
      explanation: 'Hai cộng hai bằng bốn.',
      wrongCount: 0,
      needsReview: false,
      createdAt: 1000,
    });
    const card2 = makeCard({
      id: 'card-math-2',
      deckId: 'deck-math',
      question: '3 x 3 bằng mấy?',
      correctAnswer: '9',
      distractors: ['6', '8', '12'],
      explanation: 'Ba nhân ba bằng chín.',
      wrongCount: 0,
      needsReview: false,
      createdAt: 2000,
    });

    await setMeta('seeded', true);
    await saveDeck(deck);
    await saveCards([card1, card2]);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Toán học cơ bản')).toBeInTheDocument();
    });

    const quizButton = await screen.findByRole('button', { name: 'Làm quiz' });
    fireEvent.click(quizButton);

    await waitFor(() => {
      expect(screen.getByText('Câu 1 / 2')).toBeInTheDocument();
    });

    const answerQuestion = (forceWrong: boolean) => {
      const isCard1 = screen.queryByText('2 + 2 bằng mấy?') !== null;
      const correctText = isCard1 ? '4' : '9';
      const wrongText = isCard1 ? '3' : '6';
      const targetText = forceWrong ? wrongText : correctText;

      const optionButton = screen
        .getAllByRole('button')
        .find((btn) => btn.textContent?.includes(targetText) && !btn.textContent?.includes('Thoát'));
      expect(optionButton).toBeDefined();
      fireEvent.click(optionButton!);
      return isCard1 ? 'card-math-1' : 'card-math-2';
    };

    const wrongCardId = answerQuestion(true);
    fireEvent.click(screen.getByRole('button', { name: 'Câu tiếp theo' }));

    await waitFor(() => {
      expect(screen.getByText('Câu 2 / 2')).toBeInTheDocument();
    });

    answerQuestion(false);
    fireEvent.click(screen.getByRole('button', { name: 'Xem kết quả' }));

    await waitFor(() => {
      expect(screen.getByText('1/2')).toBeInTheDocument();
    });
    expect(screen.getByText('50%')).toBeInTheDocument();

    // Navigate to Report view via top navigation
    fireEvent.click(screen.getByRole('button', { name: /Báo cáo & Ôn sai/i }));

    await waitFor(() => {
      expect(screen.getByText('Báo cáo học tập')).toBeInTheDocument();
    });

    expect(screen.getByText('1 câu cần ôn')).toBeInTheDocument();
    expect(screen.getByText('Sai 1 lần')).toBeInTheDocument();

    const reviewQuizBtn = screen.getByRole('button', {
      name: /Ôn lại tất cả câu sai.*Quiz/i,
    });
    expect(reviewQuizBtn).toBeEnabled();
    fireEvent.click(reviewQuizBtn);

    await waitFor(() => {
      expect(screen.getByText('Tất cả câu sai')).toBeInTheDocument();
      expect(screen.getByText('Câu 1 / 1')).toBeInTheDocument();
    });

    // Answer the wrong card correctly in review mode
    answerQuestion(false);
    fireEvent.click(screen.getByRole('button', { name: 'Xem kết quả' }));

    await waitFor(() => {
      expect(screen.getByText('1/1')).toBeInTheDocument();
    });
    expect(screen.getByText('100%')).toBeInTheDocument();

    // Verify IndexedDB state directly: needsReview === false and wrongCount === 1 preserved
    const storedCards = await listAllCards();
    const reviewedCard = storedCards.find((c) => c.id === wrongCardId);
    expect(reviewedCard).toBeDefined();
    expect(reviewedCard?.needsReview).toBe(false);
    expect(reviewedCard?.wrongCount).toBe(1);

    const sessions = await listQuizSessions();
    expect(sessions).toHaveLength(2);
    expect(sessions[0].deckId).toBeNull();
    expect(sessions[0].deckTitle).toBe('Tất cả câu sai');
    expect(sessions[0].mode).toBe('review-wrong');
    expect(sessions[0].correctCount).toBe(1);
    expect(sessions[0].totalQuestions).toBe(1);
  });

  it('test_App_handles_study_load_rejection_and_preserves_ai_return_hash', async () => {
    const deck = makeDeck({
      id: 'deck-err',
      title: 'Bộ thẻ kiểm tra lỗi',
      description: 'Kiểm tra xử lý lỗi tải phiên học',
    });
    const card = makeCard({
      id: 'card-err-1',
      deckId: 'deck-err',
    });

    await setMeta('seeded', true);
    await saveDeck(deck);
    await saveCards([card]);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Bộ thẻ kiểm tra lỗi')).toBeInTheDocument();
    });

    // Navigate to Report, then click "Trợ lý AI" in navbar, then "Quay lại" -> should return to Report
    fireEvent.click(screen.getByRole('button', { name: /Báo cáo & Ôn sai/i }));
    await waitFor(() => {
      expect(screen.getByText('Báo cáo học tập')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Trợ lý AI' }));
    await waitFor(() => {
      expect(screen.getByText('Trợ lý AI tạo thẻ')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    await waitFor(() => {
      expect(screen.getByText('Báo cáo học tập')).toBeInTheDocument();
    });
    expect(window.location.hash).toBe('#/report');

    // Return to Decks and simulate IndexedDB failure when starting study
    fireEvent.click(screen.getByRole('button', { name: 'Bộ thẻ' }));
    await waitFor(() => {
      expect(screen.getByText('Bộ thẻ kiểm tra lỗi')).toBeInTheDocument();
    });

    vi.spyOn(dbModule, 'listCardsByDeck').mockRejectedValueOnce(
      new Error('Lỗi đọc dữ liệu thẻ từ IndexedDB')
    );

    const quizButton = await screen.findByRole('button', { name: 'Làm quiz' });
    fireEvent.click(quizButton);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Lỗi đọc dữ liệu thẻ từ IndexedDB');
    expect(screen.queryByText('Đang chuẩn bị phiên học...')).not.toBeInTheDocument();

    const backBtn = screen.getByRole('button', { name: 'Quay lại' });
    fireEvent.click(backBtn);

    await waitFor(() => {
      expect(screen.getByText('Bộ thẻ kiểm tra lỗi')).toBeInTheDocument();
    });
    expect(window.location.hash).toBe('#/decks');
  });
});
