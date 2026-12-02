import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import type { Deck, StudyMode } from '../../shared/types';
import {
  createDeckWithDefaults,
  deleteDeckCascade,
  exportDecksToJson,
  importDecksFromJson,
  listDeckSummaries,
  readFileText,
  triggerJsonDownload,
  type DeckSummary,
} from './deckService';

export interface DeckListViewProps {
  onOpenDeck: (deckId: string) => void;
  onStartStudy: (deckId: string, mode: StudyMode, reviewOnly: boolean) => void;
  onOpenAiForDeck: (deckId?: string) => void;
}

/**
 * Displays all flashcard decks with creation, cascade deletion, JSON export/import, and study launch actions.
 */
export function DeckListView({
  onOpenDeck,
  onStartStudy,
  onOpenAiForDeck,
}: DeckListViewProps) {
  const [summaries, setSummaries] = useState<DeckSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [deckPendingDelete, setDeckPendingDelete] = useState<Deck | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const loadSummaries = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await listDeckSummaries();
      setSummaries(data);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Không thể tải danh sách bộ thẻ.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummaries();
  }, [loadSummaries]);

  const handleCreateDeck = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setBannerError(null);
    setBannerSuccess(null);

    try {
      setIsBusy(true);
      await createDeckWithDefaults(newTitle, newDescription);
      setNewTitle('');
      setNewDescription('');
      setIsCreating(false);
      setBannerSuccess('Đã tạo bộ thẻ mới.');
      await loadSummaries();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Không thể tạo bộ thẻ. Vui lòng thử lại.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deckPendingDelete) {
      return;
    }
    setBannerError(null);
    setBannerSuccess(null);

    try {
      setIsBusy(true);
      const deletedTitle = deckPendingDelete.title;
      await deleteDeckCascade(deckPendingDelete.id);
      setDeckPendingDelete(null);
      setBannerSuccess(`Đã xóa bộ thẻ "${deletedTitle}".`);
      await loadSummaries();
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Không thể xóa bộ thẻ. Vui lòng thử lại.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportAll = async (includeProgress: boolean) => {
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const json = await exportDecksToJson(undefined, includeProgress);
      const suffix = includeProgress ? 'backup-progress' : 'clean-share';
      const filename = `flashcard-decks-${suffix}.json`;
      triggerJsonDownload(filename, json);
      setBannerSuccess(
        includeProgress
          ? 'Đã xuất file sao lưu kèm tiến độ.'
          : 'Đã xuất file bộ thẻ sạch để chia sẻ.'
      );
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Không thể xuất file JSON.'
      );
    }
  };

  const handleImportJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setBannerError(null);
    setBannerSuccess(null);
    try {
      setIsBusy(true);
      const rawJson = await readFileText(file);
      const importedDecks = await importDecksFromJson(rawJson);
      setBannerSuccess(`Đã nhập thành công ${importedDecks.length} bộ thẻ từ JSON.`);
      await loadSummaries();
    } catch (err) {
      setBannerError(
        err instanceof Error
          ? err.message
          : 'File JSON không hợp lệ. Vui lòng kiểm tra lại.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Bộ thẻ của bạn</h2>
          <p className="mt-1 text-sm text-slate-600">
            Quản lý bộ thẻ trắc nghiệm 4 phương án, ôn tập hoặc chia sẻ qua JSON.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setIsCreating((prev) => !prev);
              setFormError(null);
            }}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            + Tạo bộ thẻ
          </button>

          <button
            type="button"
            onClick={() => onOpenAiForDeck()}
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
          >
            Tạo bằng AI
          </button>

          <label
            htmlFor="import-decks-json"
            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Nhập JSON
            <input
              id="import-decks-json"
              type="file"
              accept=".json"
              onChange={handleImportJson}
              disabled={isBusy}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {summaries.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <span className="text-sm font-medium text-slate-700">Xuất dữ liệu (.json):</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportAll(false)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Chia sẻ bộ thẻ sạch
            </button>
            <button
              type="button"
              onClick={() => void handleExportAll(true)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Sao lưu kèm tiến độ
            </button>
          </div>
        </div>
      )}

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

      {isCreating && (
        <form
          onSubmit={handleCreateDeck}
          className="space-y-4 rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm"
        >
          <h3 className="text-base font-semibold text-slate-900">Tạo bộ thẻ mới</h3>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="new-deck-title" className="block text-sm font-medium text-slate-700">
              Tên bộ thẻ <span className="text-red-600">*</span>
            </label>
            <input
              id="new-deck-title"
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Ví dụ: Từ vựng IELTS, JavaScript cơ bản..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div>
            <label
              htmlFor="new-deck-description"
              className="block text-sm font-medium text-slate-700"
            >
              Mô tả (tùy chọn)
            </label>
            <textarea
              id="new-deck-description"
              rows={2}
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Mô tả ngắn nội dung bộ thẻ..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setIsCreating(false);
                setFormError(null);
              }}
              disabled={isBusy}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Lưu bộ thẻ
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Đang tải danh sách bộ thẻ...
        </div>
      ) : summaries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-base font-medium text-slate-800">Chưa có bộ thẻ nào</p>
          <p className="mt-1 text-sm text-slate-500">
            Hãy tạo bộ thẻ mới, tạo bằng AI hoặc nhập từ file JSON.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {summaries.map(({ deck, totalCards, needsReviewCount }) => (
            <article
              key={deck.id}
              data-deck-id={deck.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenDeck(deck.id)}
                    className="text-left text-lg font-semibold text-slate-900 hover:text-indigo-600"
                  >
                    {deck.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeckPendingDelete(deck)}
                    className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    Xóa
                  </button>
                </div>

                {deck.description && (
                  <p className="mt-1 line-clamp-2 text-sm text-slate-600">{deck.description}</p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-medium">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                    {totalCards} thẻ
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

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => onOpenDeck(deck.id)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Chi tiết
                </button>
                <button
                  type="button"
                  disabled={totalCards === 0}
                  onClick={() => onStartStudy(deck.id, 'flashcard', false)}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Lật thẻ
                </button>
                <button
                  type="button"
                  disabled={totalCards === 0}
                  onClick={() => onStartStudy(deck.id, 'quiz', false)}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Làm quiz
                </button>
                <button
                  type="button"
                  disabled={needsReviewCount === 0}
                  onClick={() => onStartStudy(deck.id, 'quiz', true)}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Ôn câu sai
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAiForDeck(deck.id)}
                  className="rounded-lg border border-indigo-200 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                >
                  + AI
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {deckPendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-deck-dialog-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 id="delete-deck-dialog-title" className="text-lg font-semibold text-slate-900">
              Xác nhận xóa bộ thẻ
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Bạn có chắc muốn xóa bộ thẻ{' '}
              <span className="font-semibold text-slate-900">"{deckPendingDelete.title}"</span>?
              Tất cả thẻ trong bộ này cũng sẽ bị xóa vĩnh viễn.
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeckPendingDelete(null)}
                disabled={isBusy}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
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
