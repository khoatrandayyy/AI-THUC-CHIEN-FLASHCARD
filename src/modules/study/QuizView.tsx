import { useEffect, useRef, useState } from 'react';
import { saveCards, saveQuizSession } from '../../shared/storage/db';
import type { Card, QuizSession } from '../../shared/types';
import {
  buildQuizItems,
  createQuizSessionRecord,
  recordQuizOutcome,
  type QuizItem,
} from './studyEngine';

export interface QuizViewProps {
  deckId: string | null;
  deckTitle: string;
  cards: Card[];
  isReviewMode: boolean;
  onFinishSession: (
    session: QuizSession,
    updatedCards: Card[]
  ) => void | Promise<void>;
  onRetryWrongCards: (wrongCards: Card[]) => void;
  onExit: () => void;
  rng?: () => number;
}

interface QuestionOutcome {
  updatedCard: Card;
  isCorrect: boolean;
}

const OPTION_LABELS = ['A', 'B', 'C', 'D'] as const;

/**
 * Interactive multiple-choice quiz screen with Fisher-Yates shuffling, instant explanations,
 * IndexedDB session persistence, and one-click retry for wrong answers.
 */
export function QuizView({
  deckId,
  deckTitle,
  cards,
  isReviewMode,
  onFinishSession,
  onRetryWrongCards,
  onExit,
  rng,
}: QuizViewProps) {
  const sessionSignature = `${deckId ?? 'null'}|${deckTitle}|${isReviewMode}|${cards
    .map((card) => card.id)
    .join(',')}`;
  const lastSignatureRef = useRef(sessionSignature);

  const [quizItems, setQuizItems] = useState<QuizItem[]>(() =>
    buildQuizItems(cards, rng)
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOptionIndex, setSelectedOptionIndex] = useState<number | null>(
    null
  );
  const [outcomes, setOutcomes] = useState<QuestionOutcome[]>([]);
  const [completedSession, setCompletedSession] = useState<QuizSession | null>(
    null
  );
  const [summaryWrongCards, setSummaryWrongCards] = useState<Card[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (lastSignatureRef.current !== sessionSignature) {
      lastSignatureRef.current = sessionSignature;
      setQuizItems(buildQuizItems(cards, rng));
      setCurrentIndex(0);
      setSelectedOptionIndex(null);
      setOutcomes([]);
      setCompletedSession(null);
      setSummaryWrongCards([]);
      setErrorMessage(null);
    }
  }, [cards, rng, sessionSignature]);

  if (quizItems.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h2 className="text-xl font-semibold text-slate-900">{deckTitle}</h2>
        <p className="mt-3 text-sm text-slate-600">
          Không có câu hỏi nào để làm quiz.
        </p>
        <button
          type="button"
          onClick={onExit}
          className="mt-6 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800"
        >
          Quay lại
        </button>
      </div>
    );
  }

  if (completedSession) {
    const scorePercent = Math.round(
      (completedSession.correctCount / completedSession.totalQuestions) * 100
    );

    return (
      <div className="mx-auto max-w-2xl space-y-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              {isReviewMode ? 'Ôn câu sai · Quiz' : 'Kết quả Quiz'}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              {deckTitle}
            </h1>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Quay lại
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-5 text-center">
          <div>
            <div className="text-3xl font-bold text-slate-900">
              {completedSession.correctCount}/{completedSession.totalQuestions}
            </div>
            <div className="mt-1 text-xs font-medium text-slate-600">
              Số câu đúng
            </div>
          </div>
          <div>
            <div className="text-3xl font-bold text-indigo-600">
              {scorePercent}%
            </div>
            <div className="mt-1 text-xs font-medium text-slate-600">
              Tỷ lệ chính xác
            </div>
          </div>
        </div>

        {summaryWrongCards.length > 0 ? (
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Các câu trả lời sai ({summaryWrongCards.length})
            </h2>
            <ul className="space-y-3">
              {summaryWrongCards.map((card) => (
                <li
                  key={card.id}
                  className="rounded-xl border border-rose-200 bg-rose-50/60 p-4"
                >
                  <p className="font-medium text-slate-900">{card.question}</p>
                  <p className="mt-1.5 text-sm text-emerald-800">
                    Đáp án đúng:{' '}
                    <span className="font-semibold">{card.correctAnswer}</span>
                  </p>
                  {card.explanation && card.explanation.trim().length > 0 && (
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {card.explanation}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center text-sm font-medium text-emerald-800">
            Xuất sắc! Bạn đã trả lời đúng tất cả câu hỏi.
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
          {summaryWrongCards.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryWrongCards(summaryWrongCards)}
              className="rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-700"
            >
              Ôn lại các câu sai vừa làm
            </button>
          )}
          <button
            type="button"
            onClick={onExit}
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
          >
            Hoàn tất
          </button>
        </div>
      </div>
    );
  }

  const currentItem = quizItems[currentIndex];
  const isAnswered = selectedOptionIndex !== null;
  const isCurrentCorrect =
    isAnswered && selectedOptionIndex === currentItem.correctIndex;
  const isLastQuestion = currentIndex + 1 >= quizItems.length;
  const progressPercent = Math.round(
    ((currentIndex + 1) / quizItems.length) * 100
  );

  const handleSelectOption = (optionIndex: number) => {
    if (selectedOptionIndex !== null) {
      return;
    }

    const isCorrect = optionIndex === currentItem.correctIndex;
    const updatedCard = recordQuizOutcome(
      currentItem.card,
      isCorrect,
      isReviewMode
    );

    setSelectedOptionIndex(optionIndex);
    setOutcomes((prev) => [...prev, { updatedCard, isCorrect }]);
    setErrorMessage(null);
  };

  const handleAdvance = async () => {
    if (!isAnswered || isSaving) {
      return;
    }

    if (!isLastQuestion) {
      setCurrentIndex((idx) => idx + 1);
      setSelectedOptionIndex(null);
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    const updatedCards = outcomes.map((item) => item.updatedCard);
    const wrongCards = outcomes
      .filter((item) => !item.isCorrect)
      .map((item) => item.updatedCard);
    const correctCount = outcomes.filter((item) => item.isCorrect).length;

    const session = createQuizSessionRecord({
      deckId,
      deckTitle,
      isReviewMode,
      totalQuestions: quizItems.length,
      correctCount,
      wrongCardIds: wrongCards.map((card) => card.id),
    });

    try {
      await saveCards(updatedCards);
      await saveQuizSession(session);
      await onFinishSession(session, updatedCards);
      setSummaryWrongCards(wrongCards);
      setCompletedSession(session);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Không thể lưu kết quả bài quiz. Vui lòng thử lại.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              {isReviewMode ? 'Ôn câu sai · Quiz' : 'Làm Quiz'}
            </span>
            <span className="text-xs font-medium text-slate-500">
              Câu {currentIndex + 1} / {quizItems.length}
            </span>
          </div>
          <h1 className="mt-1 text-xl font-bold text-slate-900">{deckTitle}</h1>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          Thoát
        </button>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-indigo-600 transition-all"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {errorMessage}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-lg font-semibold leading-relaxed text-slate-900 sm:text-xl">
          {currentItem.card.question}
        </h2>

        <div className="mt-6 space-y-3">
          {currentItem.options.map((option, idx) => {
            let buttonStyle =
              'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/50';
            if (isAnswered) {
              if (idx === currentItem.correctIndex) {
                buttonStyle =
                  'border-emerald-500 bg-emerald-50 text-emerald-900';
              } else if (idx === selectedOptionIndex) {
                buttonStyle = 'border-rose-500 bg-rose-50 text-rose-900';
              } else {
                buttonStyle = 'border-slate-200 bg-slate-50 text-slate-400';
              }
            }

            return (
              <button
                key={`${currentItem.card.id}-opt-${idx}`}
                type="button"
                disabled={isAnswered}
                onClick={() => handleSelectOption(idx)}
                className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-left text-sm font-medium transition disabled:cursor-default ${buttonStyle}`}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-700">
                  {OPTION_LABELS[idx] ?? idx + 1}
                </span>
                <span className="leading-relaxed">{option}</span>
              </button>
            );
          })}
        </div>

        {isAnswered && (
          <div className="mt-6 space-y-4 border-t border-slate-100 pt-5">
            <div
              className={`rounded-xl border px-4 py-3 text-sm font-medium ${
                isCurrentCorrect
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {isCurrentCorrect ? (
                <span>Chính xác!</span>
              ) : (
                <span>
                  Chưa chính xác. Đáp án đúng:{' '}
                  <strong>{currentItem.card.correctAnswer}</strong>
                </span>
              )}
            </div>

            {currentItem.card.explanation &&
              currentItem.card.explanation.trim().length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Giải thích
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-700">
                    {currentItem.card.explanation}
                  </p>
                </div>
              )}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleAdvance()}
                className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {isLastQuestion ? 'Xem kết quả' : 'Câu tiếp theo'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
