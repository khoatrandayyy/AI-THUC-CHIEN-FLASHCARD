import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { getDeck, listCardsByDeck } from '../../shared/storage/db';
import type { Card, Deck, StudyMode } from '../../shared/types';
import { CardFormModal } from './CardFormModal';
import {
  deleteCardInDeck,
  exportDecksToJson,
  filterCards,
  triggerJsonDownload,
  updateDeckMetadata,
} from './deckService';

export interface DeckDetailViewProps {
  deckId: string;
  onBack: () => void;
  onStartStudy: (deckId: string, mode: StudyMode, reviewOnly: boolean) => void;
  onOpenAiForDeck: (deckId: string) => void;
}

/**
 * Displays a single deck's metadata, study CTAs, per-deck JSON export, card search, and card CRUD.
 */
export function DeckDetailView({
  deckId,
  onBack,
  onStartStudy,
  onOpenAiForDeck,
}: DeckDetailViewProps) {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isCardModalOpen, setIsCardModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [cardPendingDelete, setCardPendingDelete] = useState<Card | null>(null);
  const [isEditingDeck, setIsEditingDeck] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const loadDeckData = useCallback(async () => {
    setIsLoading(true);
    setBannerError(null);
    try {
      const [loadedDeck, loadedCards] = await Promise.all([
        getDeck(deckId),
        listCardsByDeck(deckId),
      ]);
      setDeck(loadedDeck ?? null);
      setCards(loadedCards);
      if (loadedDeck) {
        setEditTitle(loadedDeck.title);
        setEditDescription(loadedDeck.description ?? '');
      }
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Không thể tải chi tiết bộ thẻ.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [deckId]);

  useEffect(() => {
    void loadDeckData();
  }, [loadDeckData]);

  const filteredCards = useMemo(
    () => filterCards(cards, searchQuery),
    [cards, searchQuery]
  );

  const needsReviewCount = useMemo(
    () => cards.filter((card) => card.needsReview === true).length,
    [cards]
  );

  const handleSaveDeckMeta = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBannerError(null);
    setBannerSuccess(null);
    try {
      setIsBusy(true);
      const updated = await updateDeckMetadata(deckId, editTitle, editDescription);
      setDeck(updated);
      setIsEditingDeck(false);
      setBannerSuccess('Đã cập nhật thông tin bộ thẻ.');
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Không thể cập nhật bộ thẻ.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportDeck = async (includeProgress: boolean) => {
    if (!deck) {
      return;
    }
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const json = await exportDecksToJson([deck.id], includeProgress);
      const slug = deck.title
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\u00c0-\u1ef9]+/gi, '-')
        .replace(/^-|-$/g, '') || 'deck';
      const suffix = includeProgress ? 'backup-progress' : 'clean-share';
      triggerJsonDownload(`${slug}-${suffix}.json`, json);
      setBannerSuccess(
        includeProgress
          ? 'Đã xuất file sao lưu kèm tiến độ.'
          : 'Đã xuất file bộ thẻ sạch để chia sẻ.'
      );
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Không thể xuất bộ thẻ.'
      );
    }
  };

  const handleConfirmDeleteCard = async () => {
    if (!cardPendingDelete) {
      return;
    }
    setBannerError(null);
    setBannerSuccess(null);
    try {
      setIsBusy(true);
      await deleteCardInDeck(deckId, cardPendingDelete.id);
      setCardPendingDelete(null);
      setBannerSuccess('Đã xóa thẻ.');
      await loadDeckData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Không thể xóa thẻ.');
    } finally {
      setIsBusy(false);
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Đang tải thông tin bộ thẻ...
      </div>
    );
  }

  if (!deck) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-base font-medium text-slate-800">Không tìm thấy bộ thẻ này.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Quay lại danh sách
        </button>
      </div>
    );
  }

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Quay lại
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportDeck(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Chia sẻ bộ thẻ sạch
            </button>
            <button
              type="button"
              onClick={() => void handleExportDeck(true)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Sao lưu kèm tiến độ
            </button>
            <button
              type="button"
              onClick={() => setIsEditingDeck((prev) => !prev)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {isEditingDeck ? 'Đóng sửa tên' : 'Sửa bộ thẻ'}
            </button>
          </div>
        </div>

        {isEditingDeck ? (
          <form onSubmit={handleSaveDeckMeta} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            <div>
              <label htmlFor="edit-deck-title" className="block text-sm font-medium text-slate-700">
                Tên bộ thẻ
              </label>
              <input
                id="edit-deck-title"
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>
            <div>
              <label
                htmlFor="edit-deck-description"
                className="block text-sm font-medium text-slate-700"
              >
                Mô tả
              </label>
              <textarea
                id="edit-deck-description"
                rows={2}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingDeck(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Lưu thay đổi
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4">
            <h2 className="text-2xl font-bold text-slate-900">{deck.title}</h2>
            {deck.description && (
              <p className="mt-1 text-sm text-slate-600">{deck.description}</p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                {cards.length} thẻ
              </span>
              {needsReviewCount > 0 ? (
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">
                  {needsReviewCount} câu cần ôn
                </span>
              ) : (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
                  Không có câu sai
                </span>
              )}
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={cards.length === 0}
            onClick={() => onStartStudy(deckId, 'flashcard', false)}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Lật thẻ
          </button>
          <button
            type="button"
            disabled={cards.length === 0}
            onClick={() => onStartStudy(deckId, 'quiz', false)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Làm quiz
          </button>
          <button
            type="button"
            disabled={needsReviewCount === 0}
            onClick={() => onStartStudy(deckId, 'quiz', true)}
            className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Ôn câu sai
          </button>
          <button
            type="button"
            onClick={() => onOpenAiForDeck(deckId)}
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
          >
            Thêm thẻ bằng AI
          </button>
        </div>
      </div>

      {bannerError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {bannerError}
        </div>
      )}

      {bannerSuccess && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
        >
          {bannerSuccess}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <label htmlFor="deck-card-search" className="sr-only">
            Tìm kiếm thẻ
          </label>
          <input
            id="deck-card-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm kiếm thẻ theo câu hỏi, đáp án..."
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingCard(null);
            setIsCardModalOpen(true);
          }}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          + Thêm thẻ
        </button>
      </div>

      {cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-base font-medium text-slate-800">Bộ thẻ này chưa có thẻ nào</p>
          <p className="mt-1 text-sm text-slate-500">
            Nhấn "+ Thêm thẻ" hoặc "Thêm thẻ bằng AI" để bắt đầu xây dựng nội dung.
          </p>
        </div>
      ) : filteredCards.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Không tìm thấy thẻ nào khớp với từ khóa "{searchQuery}".
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCards.map((card, index) => (
            <article
              key={card.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-400">#{index + 1}</span>
                    {card.needsReview === true && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                        Cần ôn lại
                      </span>
                    )}
                    {card.wrongCount > 0 && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                        Sai {card.wrongCount} lần
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">{card.question}</h3>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCard(card);
                      setIsCardModalOpen(true);
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={() => setCardPendingDelete(card)}
                    className="rounded-lg px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    Xóa
                  </button>
                </div>
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                  <span className="font-semibold">Đúng: </span>
                  {card.correctAnswer}
                </div>
                {card.distractors.map((distractor, idx) => (
                  <div
                    key={`${card.id}-d-${idx}`}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"
                  >
                    <span className="font-medium text-slate-500">Nhiễu {idx + 1}: </span>
                    {distractor}
                  </div>
                ))}
              </div>

              {card.explanation && (
                <p className="mt-3 rounded-lg bg-indigo-50/60 px-3 py-2 text-xs text-slate-700">
                  <span className="font-semibold text-indigo-900">Giải thích: </span>
                  {card.explanation}
                </p>
              )}
            </article>
          ))}
        </div>
      )}

      {isCardModalOpen && (
        <CardFormModal
          deckId={deckId}
          initialCard={editingCard}
          onClose={() => {
            setIsCardModalOpen(false);
            setEditingCard(null);
          }}
          onSaved={async () => {
            setBannerSuccess(editingCard ? 'Đã cập nhật thẻ.' : 'Đã thêm thẻ mới.');
            await loadDeckData();
          }}
        />
      )}

      {cardPendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-card-dialog-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 id="delete-card-dialog-title" className="text-lg font-semibold text-slate-900">
              Xác nhận xóa thẻ
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Bạn có chắc muốn xóa câu hỏi{' '}
              <span className="font-semibold text-slate-900">
                "{cardPendingDelete.question}"
              </span>
              ?
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setCardPendingDelete(null)}
                disabled={isBusy}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteCard()}
                disabled={isBusy}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
