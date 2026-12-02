import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  getDb,
  listAllCards,
  listQuizSessions,
  saveCards,
} from '../../../shared/storage/db';
import type { Card, QuizSession } from '../../../shared/types';
import {
  buildQuizItems,
  recordFlashcardOutcome,
  recordQuizOutcome,
} from '../studyEngine';
import { FlashcardView } from '../FlashcardView';
import { QuizView } from '../QuizView';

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

describe('Study module (src/modules/study)', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('test_FlashcardView_hides_distractors_on_back_and_marks_needsReview_on_chua_nho', async () => {
    const card = makeCard({
      id: 'card-fc-1',
      deckId: 'deck-1',
      question: 'Thuật toán nào có độ phức tạp O(log n)?',
      correctAnswer: 'Tìm kiếm nhị phân',
      distractors: ['Tìm kiếm tuyến tính', 'Sắp xếp nổi bọt', 'Duyệt toàn bộ'],
      explanation: 'Mỗi bước chia đôi không gian tìm kiếm.',
      wrongCount: 0,
      needsReview: false,
    });
    await saveCards([card]);

    const onCardUpdated = vi.fn();
    const onExit = vi.fn();

    render(
      <FlashcardView
        cards={[card]}
        title="Giải thuật"
        isReviewMode={false}
        onCardUpdated={onCardUpdated}
        onExit={onExit}
      />
    );

    expect(screen.getByText(card.question)).toBeInTheDocument();
    expect(screen.queryByText(card.correctAnswer)).not.toBeInTheDocument();
    expect(screen.queryByText(card.explanation!)).not.toBeInTheDocument();
    for (const distractor of card.distractors) {
      expect(screen.queryByText(distractor)).not.toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('button', { name: /Lật thẻ/i }));

    expect(screen.getByText(card.correctAnswer)).toBeInTheDocument();
    expect(screen.getByText(card.explanation!)).toBeInTheDocument();
    for (const distractor of card.distractors) {
      expect(screen.queryByText(distractor)).not.toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('button', { name: /Chưa nhớ/i }));

    await waitFor(() => {
      expect(onCardUpdated).toHaveBeenCalledTimes(1);
    });

    const updatedArg = onCardUpdated.mock.calls[0][0] as Card;
    expect(updatedArg.wrongCount).toBe(1);
    expect(updatedArg.needsReview).toBe(true);

    const storedCards = await listAllCards();
    expect(storedCards).toHaveLength(1);
    expect(storedCards[0].wrongCount).toBe(1);
    expect(storedCards[0].needsReview).toBe(true);
  });

  it('test_review_mode_clears_needsReview_after_one_correct_or_remembered_while_preserving_wrongCount', async () => {
    const fcCard = makeCard({
      id: 'card-review-fc',
      deckId: 'deck-1',
      question: 'Thẻ ôn tập flashcard?',
      correctAnswer: 'Đáp án flashcard',
      distractors: ['Nhiễu A', 'Nhiễu B', 'Nhiễu C'],
      wrongCount: 3,
      needsReview: true,
    });
    const quizCard = makeCard({
      id: 'card-review-quiz',
      deckId: 'deck-2',
      question: 'Thẻ ôn tập quiz?',
      correctAnswer: 'Đáp án quiz',
      distractors: ['Sai X', 'Sai Y', 'Sai Z'],
      wrongCount: 4,
      needsReview: true,
    });
    await saveCards([fcCard, quizCard]);

    // Pure engine check for normal mode vs review mode
    const normalRemembered = recordFlashcardOutcome(fcCard, true, false);
    expect(normalRemembered.needsReview).toBe(true);
    expect(normalRemembered.wrongCount).toBe(3);

    const normalQuizCorrect = recordQuizOutcome(quizCard, true, false);
    expect(normalQuizCorrect.needsReview).toBe(true);
    expect(normalQuizCorrect.wrongCount).toBe(4);

    // FlashcardView in review mode
    const onCardUpdated = vi.fn();
    const { unmount } = render(
      <FlashcardView
        cards={[fcCard]}
        title="Ôn câu sai"
        isReviewMode={true}
        onCardUpdated={onCardUpdated}
        onExit={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Lật thẻ/i }));
    fireEvent.click(screen.getByRole('button', { name: /Đã nhớ/i }));

    await waitFor(() => {
      expect(onCardUpdated).toHaveBeenCalledTimes(1);
    });
    const updatedFc = onCardUpdated.mock.calls[0][0] as Card;
    expect(updatedFc.needsReview).toBe(false);
    expect(updatedFc.wrongCount).toBe(3);

    unmount();

    // QuizView in review mode
    const onFinishSession = vi.fn();
    render(
      <QuizView
        deckId={null}
        deckTitle="Tất cả câu sai"
        cards={[quizCard]}
        isReviewMode={true}
        onFinishSession={onFinishSession}
        onRetryWrongCards={vi.fn()}
        onExit={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: new RegExp(quizCard.correctAnswer) }));
    fireEvent.click(screen.getByRole('button', { name: /Xem kết quả/i }));

    await waitFor(() => {
      expect(onFinishSession).toHaveBeenCalledTimes(1);
    });

    const [, updatedQuizCards] = onFinishSession.mock.calls[0] as [QuizSession, Card[]];
    expect(updatedQuizCards[0].needsReview).toBe(false);
    expect(updatedQuizCards[0].wrongCount).toBe(4);

    const allStored = await listAllCards();
    const storedFc = allStored.find((c) => c.id === fcCard.id);
    const storedQuiz = allStored.find((c) => c.id === quizCard.id);
    expect(storedFc?.needsReview).toBe(false);
    expect(storedFc?.wrongCount).toBe(3);
    expect(storedQuiz?.needsReview).toBe(false);
    expect(storedQuiz?.wrongCount).toBe(4);
  });

  it('test_QuizView_shuffles_4_options_displays_explanation_and_saves_QuizSession_including_null_deckId', async () => {
    const card1 = makeCard({
      id: 'card-q1',
      deckId: 'deck-a',
      question: 'HTTP 404 nghĩa là gì?',
      correctAnswer: 'Không tìm thấy tài nguyên',
      distractors: ['Lỗi máy chủ nội bộ', 'Chưa xác thực', 'Thành công'],
      explanation: 'Mã 404 biểu thị Not Found.',
      wrongCount: 0,
      needsReview: false,
    });
    const card2 = makeCard({
      id: 'card-q2',
      deckId: 'deck-b',
      question: 'HTTP 201 nghĩa là gì?',
      correctAnswer: 'Đã tạo mới thành công',
      distractors: ['Không có quyền', 'Chuyển hướng tạm thời', 'Yêu cầu quá lớn'],
      explanation: 'Mã 201 biểu thị Created.',
      wrongCount: 2,
      needsReview: true,
    });

    // Deterministic Fisher-Yates shuffle check
    const values = [0.1, 0.8, 0.3, 0.6, 0.2, 0.9, 0.4];
    let cursor = 0;
    const deterministicRng = () => {
      const value = values[cursor % values.length];
      cursor += 1;
      return value;
    };

    const itemsA = buildQuizItems([card1, card2], deterministicRng);
    expect(itemsA).toHaveLength(2);
    for (const item of itemsA) {
      expect(item.options).toHaveLength(4);
      expect(item.options[item.correctIndex]).toBe(item.card.correctAnswer);
      expect(new Set(item.options)).toEqual(
        new Set([item.card.correctAnswer, ...item.card.distractors])
      );
    }
    const itemsDefaultOrder = buildQuizItems([card1, card2], () => 0.999999);
    expect(itemsDefaultOrder[0].options[0]).toBe(card1.correctAnswer);
    expect(itemsA[0].options).not.toEqual([card1.correctAnswer, ...card1.distractors]);

    await saveCards([card1, card2]);

    const onFinishSession = vi.fn();
    render(
      <QuizView
        deckId={null}
        deckTitle="Tất cả câu sai"
        cards={[card1, card2]}
        isReviewMode={true}
        onFinishSession={onFinishSession}
        onRetryWrongCards={vi.fn()}
        onExit={vi.fn()}
        rng={() => 0.25}
      />
    );

    const cardMap = new Map([
      [card1.question, card1],
      [card2.question, card2],
    ]);

    // Answer question 1 (answer card1 right, card2 wrong)
    const firstCard = cardMap.get(
      screen.getByRole('heading', { level: 2 }).textContent ?? ''
    )!;
    for (const opt of [firstCard.correctAnswer, ...firstCard.distractors]) {
      expect(screen.getByRole('button', { name: new RegExp(opt) })).toBeInTheDocument();
    }

    const firstChoice =
      firstCard.id === card1.id ? firstCard.correctAnswer : firstCard.distractors[0];
    fireEvent.click(screen.getByRole('button', { name: new RegExp(firstChoice) }));

    // Options are locked and explanation appears immediately
    expect(screen.getByRole('button', { name: new RegExp(firstCard.correctAnswer) })).toBeDisabled();
    expect(screen.getByText(firstCard.explanation!)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Câu tiếp theo/i }));

    // Answer question 2
    const secondCard = cardMap.get(
      screen.getByRole('heading', { level: 2 }).textContent ?? ''
    )!;
    const secondChoice =
      secondCard.id === card1.id ? secondCard.correctAnswer : secondCard.distractors[0];
    fireEvent.click(screen.getByRole('button', { name: new RegExp(secondChoice) }));

    expect(screen.getByText(secondCard.explanation!)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Xem kết quả/i }));

    await waitFor(() => {
      expect(onFinishSession).toHaveBeenCalledTimes(1);
    });

    const [session] = onFinishSession.mock.calls[0] as [QuizSession, Card[]];
    expect(session.deckId).toBeNull();
    expect(session.deckTitle).toBe('Tất cả câu sai');
    expect(session.mode).toBe('review-wrong');
    expect(session.totalQuestions).toBe(2);
    expect(session.correctCount).toBe(1);
    expect(session.wrongCardIds).toEqual([card2.id]);

    const savedSessions = await listQuizSessions();
    expect(savedSessions).toHaveLength(1);
    expect(savedSessions[0].id).toBe(session.id);
    expect(savedSessions[0].deckId).toBeNull();
    expect(savedSessions[0].wrongCardIds).toEqual([card2.id]);
  });

  it('test_QuizView_summary_allows_retrying_only_wrong_cards', async () => {
    const rightCard = makeCard({
      id: 'card-right',
      deckId: 'deck-1',
      question: 'React dùng hook nào để lưu state?',
      correctAnswer: 'useState',
      distractors: ['useFetch', 'useRouter', 'useStyle'],
      explanation: 'useState quản lý state cục bộ trong function component.',
    });
    const wrongCard = makeCard({
      id: 'card-wrong',
      deckId: 'deck-1',
      question: 'IndexedDB lưu dữ liệu ở đâu?',
      correctAnswer: 'Trình duyệt phía client',
      distractors: ['Server Node.js', 'File .env', 'DNS cache'],
      explanation: 'IndexedDB là cơ sở dữ liệu NoSQL tích hợp trong trình duyệt.',
    });
    await saveCards([rightCard, wrongCard]);

    const onRetryWrongCards = vi.fn();
    const onFinishSession = vi.fn();

    render(
      <QuizView
        deckId="deck-1"
        deckTitle="Web Frontend"
        cards={[rightCard, wrongCard]}
        isReviewMode={false}
        onFinishSession={onFinishSession}
        onRetryWrongCards={onRetryWrongCards}
        onExit={vi.fn()}
      />
    );

    const answerCurrent = () => {
      const questionText = screen.getByRole('heading', { level: 2 }).textContent ?? '';
      if (questionText === rightCard.question) {
        fireEvent.click(
          screen.getByRole('button', { name: new RegExp(rightCard.correctAnswer) })
        );
      } else {
        fireEvent.click(
          screen.getByRole('button', { name: new RegExp(wrongCard.distractors[0]) })
        );
      }
    };

    answerCurrent();
    fireEvent.click(screen.getByRole('button', { name: /Câu tiếp theo/i }));
    answerCurrent();
    fireEvent.click(screen.getByRole('button', { name: /Xem kết quả/i }));

    await waitFor(() => {
      expect(onFinishSession).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText(/1\/2/)).toBeInTheDocument();
    expect(screen.getByText(/50%/)).toBeInTheDocument();
    expect(screen.getByText(wrongCard.question)).toBeInTheDocument();

    const retryButton = screen.getByRole('button', {
      name: /Ôn lại các câu sai vừa làm/i,
    });
    fireEvent.click(retryButton);

    expect(onRetryWrongCards).toHaveBeenCalledTimes(1);
    const retryArg = onRetryWrongCards.mock.calls[0][0] as Card[];
    expect(retryArg).toHaveLength(1);
    expect(retryArg[0].id).toBe(wrongCard.id);
    expect(retryArg[0].wrongCount).toBe(1);
    expect(retryArg[0].needsReview).toBe(true);
  });
});
