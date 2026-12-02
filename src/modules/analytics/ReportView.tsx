import { useCallback, useEffect, useState } from 'react';
import {
  listAllCards,
  listDecks,
  listQuizSessions,
} from '../../shared/storage/db';
import type { StudyMode } from '../../shared/types';
import { buildReportSummary, type ReportSummary } from './analyticsSelectors';

export interface ReportViewProps {
  onStartReviewAllWrong: (mode: StudyMode) => void;
  onOpenDeck: (deckId: string) => void;
}

function formatCompletedAt(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString('vi-VN', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

/**
 * Learning analytics dashboard reading live deck, card, and quiz session data from IndexedDB
 * and launching cross-deck wrong-card review sessions.
 */
export function ReportView({
  onStartReviewAllWrong,
  onOpenDeck,
}: ReportViewProps) {
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [decks, cards, sessions] = await Promise.all([
        listDecks(),
        listAllCards(),
        listQuizSessions(),
      ]);
      setSummary(buildReportSummary(decks, cards, sessions));
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Không thể tải dữ liệu báo cáo từ IndexedDB.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Đang tải báo cáo học tập...
      </div>
    );
  }

  if (errorMessage || !summary) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700"
      >
        {errorMessage ?? 'Không thể hiển thị báo cáo.'}
      </div>
    );
  }

  const hasWrongCardsToReview = summary.totalNeedsReviewCount > 0;

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Báo cáo học tập</h2>
            <p className="mt-1 text-sm text-slate-600">
              Tổng hợp tiến độ ôn tập, lịch sử làm quiz và các câu hay sai từ IndexedDB.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!hasWrongCardsToReview}
              onClick={() => onStartReviewAllWrong('flashcard')}
              className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Ôn lại tất cả câu sai (Lật thẻ)
            </button>
            <button
              type="button"
              disabled={!hasWrongCardsToReview}
              onClick={() => onStartReviewAllWrong('quiz')}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Ôn lại tất cả câu sai (Quiz)
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-2xl font-bold text-slate-900">{summary.totalDecks}</div>
            <div className="mt-0.5 text-xs font-medium text-slate-600">Tổng số bộ thẻ</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-2xl font-bold text-slate-900">{summary.totalCards}</div>
            <div className="mt-0.5 text-xs font-medium text-slate-600">Tổng số thẻ</div>
          </div>
          <div
            className={`rounded-xl border p-4 ${
              hasWrongCardsToReview
                ? 'border-amber-200 bg-amber-50'
                : 'border-emerald-200 bg-emerald-50'
            }`}
          >
            <div
              className={`text-2xl font-bold ${
                hasWrongCardsToReview ? 'text-amber-800' : 'text-emerald-700'
              }`}
            >
              {summary.totalNeedsReviewCount}
            </div>
            <div
              className={`mt-0.5 text-xs font-medium ${
                hasWrongCardsToReview ? 'text-amber-900' : 'text-emerald-800'
              }`}
            >
              Thẻ đang cần ôn lại
            </div>
          </div>
        </div>

        {!hasWrongCardsToReview && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-800">
            Hiện không có câu sai nào cần ôn. Hãy tiếp tục làm quiz hoặc lật thẻ để kiểm tra kiến thức!
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900">
            Thẻ cần ôn theo từng bộ
          </h3>

          {summary.deckSummaries.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Chưa có bộ thẻ nào trong hệ thống.</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {summary.deckSummaries.map((item) => (
                <li
                  key={item.deckId}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenDeck(item.deckId)}
                      className="truncate text-left text-sm font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {item.deckTitle}
                    </button>
                    <p className="text-xs text-slate-500">{item.totalCards} thẻ</p>
                  </div>
                  {item.needsReviewCount > 0 ? (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                      {item.needsReviewCount} câu cần ôn
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                      Không có câu sai
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900">Top câu hay sai</h3>

          {summary.topWrongCards.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              Chưa có câu hỏi nào bị trả lời sai.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {summary.topWrongCards.map((card, index) => (
                <li
                  key={card.cardId}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-900">
                      <span className="mr-1.5 text-xs font-bold text-slate-400">
                        #{index + 1}
                      </span>
                      {card.question}
                    </p>
                    <span className="shrink-0 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                      Sai {card.wrongCount} lần
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span>Bộ thẻ: {card.deckTitle}</span>
                    <span
                      className={
                        card.needsReview
                          ? 'font-medium text-amber-700'
                          : 'font-medium text-emerald-700'
                      }
                    >
                      {card.needsReview ? 'Cần ôn lại' : 'Đã ôn xong'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900">Lịch sử làm Quiz</h3>

        {summary.recentSessions.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">Chưa có phiên làm quiz nào.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {summary.recentSessions.map((session) => (
              <div
                key={session.id}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {session.deckTitle}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        session.mode === 'review-wrong'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-indigo-50 text-indigo-700'
                      }`}
                    >
                      {session.mode === 'review-wrong' ? 'Ôn câu sai' : 'Làm quiz'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatCompletedAt(session.completedAt)}
                    {session.deletedWrongCardsCount > 0 &&
                      ` · ${session.deletedWrongCardsCount} thẻ sai trong phiên này đã bị xóa`}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="rounded-lg bg-white px-3 py-1.5 text-sm font-bold text-slate-900 ring-1 ring-slate-200">
                    {session.correctCount}/{session.totalQuestions}
                  </span>
                  <span className="rounded-lg bg-indigo-50 px-3 py-1.5 text-sm font-bold text-indigo-700">
                    {session.accuracyPercent}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
