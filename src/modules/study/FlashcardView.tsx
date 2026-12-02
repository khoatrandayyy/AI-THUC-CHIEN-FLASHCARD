import { useEffect, useRef, useState } from 'react';
import { saveCards } from '../../shared/storage/db';
import type { Card } from '../../shared/types';
import { recordFlashcardOutcome } from './studyEngine';

export interface FlashcardViewProps {
  cards: Card[];
  title: string;
  isReviewMode: boolean;
  onCardUpdated: (updatedCard: Card) => void | Promise<void>;
  onExit: () => void;
}

/**
 * Interactive flashcard study screen hiding distractors and tracking self-assessed recall.
 */
export function FlashcardView({
  cards,
  title,
  isReviewMode,
  onCardUpdated,
  onExit,
}: FlashcardViewProps) {
  const sessionSignature = `${title}|${isReviewMode}|${cards.map((c) => c.id).join(',')}`;
  const lastSignatureRef = useRef(sessionSignature);

  const [studyCards, setStudyCards] = useState<Card[]>(() => [...cards]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [rememberedCount, setRememberedCount] = useState(0);
  const [forgottenCount, setForgottenCount] = useState(0);
  const [isComplete, setIsComplete] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (lastSignatureRef.current !== sessionSignature) {
      lastSignatureRef.current = sessionSignature;
      setStudyCards([...cards]);
      setCurrentIndex(0);
      setIsFlipped(false);
      setRememberedCount(0);
      setForgottenCount(0);
      setIsComplete(false);
      setErrorMessage(null);
    }
  }, [cards, sessionSignature]);

  if (studyCards.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
        <p className="mt-3 text-sm text-slate-600">
          Không có thẻ nào để học trong chế độ này.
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

  const handleRestart = () => {
    setCurrentIndex(0);
    setIsFlipped(false);
    setRememberedCount(0);
    setForgottenCount(0);
    setIsComplete(false);
    setErrorMessage(null);
  };

  if (isComplete) {
    const total = studyCards.length;
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              {isReviewMode ? 'Ôn câu sai · Lật thẻ' : 'Lật thẻ'}
            </p>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Thoát
          </button>
        </div>

        <div className="mt-6 text-center">
          <h3 className="text-xl font-semibold text-slate-900">
            Hoàn thành lượt lật thẻ!
          </h3>
          <p className="mt-2 text-sm text-slate-600">
            Bạn đã ôn qua {total} thẻ trong lượt học này.
          </p>

          <div className="mt-6 grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="text-2xl font-bold text-emerald-700">{rememberedCount}</div>
              <div className="mt-1 text-xs font-medium text-emerald-800">Đã nhớ</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="text-2xl font-bold text-amber-700">{forgottenCount}</div>
              <div className="mt-1 text-xs font-medium text-amber-800">Chưa nhớ</div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={handleRestart}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50"
            >
              Học lại lượt này
            </button>
            <button
              type="button"
              onClick={onExit}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700"
            >
              Quay lại
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentCard = studyCards[currentIndex];
  const progressPercent = Math.round(((currentIndex + 1) / studyCards.length) * 100);

  const handleAssess = async (remembered: boolean) => {
    if (isSaving || !isFlipped) {
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    const updatedCard = recordFlashcardOutcome(currentCard, remembered, isReviewMode);

    try {
      await saveCards([updatedCard]);
      await onCardUpdated(updatedCard);

      setStudyCards((prev) =>
        prev.map((item, idx) => (idx === currentIndex ? updatedCard : item))
      );

      if (remembered) {
        setRememberedCount((count) => count + 1);
      } else {
        setForgottenCount((count) => count + 1);
      }

      if (currentIndex + 1 >= studyCards.length) {
        setIsComplete(true);
      } else {
        setCurrentIndex((idx) => idx + 1);
      }
      setIsFlipped(false);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Không thể lưu tiến độ thẻ. Vui lòng thử lại.'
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
              {isReviewMode ? 'Ôn câu sai · Lật thẻ' : 'Lật thẻ'}
            </span>
            <span className="text-xs font-medium text-slate-500">
              Thẻ {currentIndex + 1} / {studyCards.length}
            </span>
          </div>
          <h1 className="mt-1 text-xl font-bold text-slate-900">{title}</h1>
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

      <div className="flex min-h-[280px] flex-col justify-between rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        {!isFlipped ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Mặt trước · Câu hỏi
            </span>
            <h2 className="mt-4 text-xl font-semibold leading-relaxed text-slate-900">
              {currentCard.question}
            </h2>
            {currentCard.needsReview && (
              <span className="mt-4 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
                Cần ôn lại · Sai {currentCard.wrongCount} lần
              </span>
            )}
          </div>
        ) : (
          <div className="flex flex-1 flex-col justify-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
              Mặt sau · Đáp án đúng
            </span>
            <p className="mt-3 text-xl font-bold leading-relaxed text-slate-900">
              {currentCard.correctAnswer}
            </p>
            {currentCard.explanation && currentCard.explanation.trim().length > 0 && (
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Giải thích
                </p>
                <p className="mt-1 text-sm leading-relaxed text-slate-700">
                  {currentCard.explanation}
                </p>
              </div>
            )}
          </div>
        )}

        <div className="mt-8 border-t border-slate-100 pt-5">
          {!isFlipped ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setIsFlipped(true)}
                className="w-full rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 sm:w-auto"
              >
                Lật thẻ
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleAssess(false)}
                className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50"
              >
                Chưa nhớ
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleAssess(true)}
                className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                Đã nhớ
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
