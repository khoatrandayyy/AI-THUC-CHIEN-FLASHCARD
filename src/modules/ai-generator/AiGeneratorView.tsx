import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  createId,
  getDeck,
  listDecks,
  saveCards,
  saveDeck,
} from '../../shared/storage/db';
import type { Card, Deck, DraftCard } from '../../shared/types';
import { createDeckWithDefaults, validateCardInput } from '../decks/deckService';
import {
  AiApiError,
  DEFAULT_AI_CARD_COUNT,
  getStoredAccessCode,
  MAX_AI_CARD_COUNT,
  MAX_AI_TEXT_LENGTH,
  MIN_AI_CARD_COUNT,
  MIN_AI_TEXT_LENGTH,
  requestGeneratedCards,
  setStoredAccessCode,
  type AiLanguage,
} from './aiClient';
import { DEFAULT_MAX_PDF_PAGES, extractTextFromPdf } from './pdfExtractor';

export interface AiGeneratorViewProps {
  initialDeckId?: string;
  onSavedToDeck: (deckId: string) => void;
  onCancel: () => void;
}

interface DraftReviewItem {
  localId: string;
  selected: boolean;
  card: DraftCard;
  error: string | null;
}

type TargetDeckMode = 'existing' | 'new';

const CARD_COUNT_OPTIONS = Array.from(
  { length: MAX_AI_CARD_COUNT - MIN_AI_CARD_COUNT + 1 },
  (_, index) => MIN_AI_CARD_COUNT + index
);

/**
 * AI Flashcard Generator screen supporting PDF/text input, access code handling on 401,
 * draft card review/editing, and batch saving into IndexedDB.
 */
export function AiGeneratorView({
  initialDeckId,
  onSavedToDeck,
  onCancel,
}: AiGeneratorViewProps) {
  const [sourceText, setSourceText] = useState('');
  const [cardCount, setCardCount] = useState<number>(DEFAULT_AI_CARD_COUNT);
  const [language, setLanguage] = useState<AiLanguage>('vi');

  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generationNotice, setGenerationNotice] = useState<string | null>(null);

  const [needsAccessCode, setNeedsAccessCode] = useState(false);
  const [accessCodeInput, setAccessCodeInput] = useState(() => getStoredAccessCode());
  const [accessCodeError, setAccessCodeError] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<DraftReviewItem[]>([]);

  const [decks, setDecks] = useState<Deck[]>([]);
  const [targetDeckMode, setTargetDeckMode] = useState<TargetDeckMode>('new');
  const [selectedDeckId, setSelectedDeckId] = useState<string>(initialDeckId ?? '');
  const [newDeckTitle, setNewDeckTitle] = useState('');
  const [newDeckDescription, setNewDeckDescription] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void listDecks()
      .then((loadedDecks) => {
        if (!active) {
          return;
        }
        setDecks(loadedDecks);
        if (loadedDecks.length > 0) {
          const matched = initialDeckId
            ? loadedDecks.find((deck) => deck.id === initialDeckId)
            : undefined;
          setTargetDeckMode('existing');
          setSelectedDeckId(matched?.id ?? loadedDecks[0].id);
        } else {
          setTargetDeckMode('new');
          setSelectedDeckId('');
        }
      })
      .catch(() => {
        // Keep new deck fallback if listing fails.
      });

    return () => {
      active = false;
    };
  }, [initialDeckId]);

  const rawLength = sourceText.length;
  const trimmedLength = sourceText.trim().length;
  const isUnderMinLength = trimmedLength < MIN_AI_TEXT_LENGTH;
  const isOverMaxLength = rawLength > MAX_AI_TEXT_LENGTH;
  const isTextInvalid = isUnderMinLength || isOverMaxLength;

  const selectedDraftCount = useMemo(
    () => drafts.filter((item) => item.selected).length,
    [drafts]
  );

  const handlePdfChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setPdfError(null);
    setPdfNotice(null);
    setGenerateError(null);
    setIsExtractingPdf(true);

    try {
      const result = await extractTextFromPdf(file);
      setSourceText(result.text);

      if (result.truncatedPages) {
        setPdfNotice(
          `File PDF có ${result.pageCount} trang; hệ thống chỉ đọc ${DEFAULT_MAX_PDF_PAGES} trang đầu. Bạn có thể chỉnh sửa hoặc cắt gọn nội dung trước khi tạo thẻ.`
        );
      } else {
        setPdfNotice(
          `Đã trích xuất văn bản từ ${result.pageCount} trang PDF (${result.text.length.toLocaleString('vi-VN')} ký tự).`
        );
      }
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : 'Không thể trích xuất văn bản từ file PDF đã chọn.'
      );
    } finally {
      setIsExtractingPdf(false);
    }
  };

  const executeGeneration = async (explicitAccessCode?: string) => {
    if (isTextInvalid) {
      setGenerateError(
        isUnderMinLength
          ? `Nội dung cần ít nhất ${MIN_AI_TEXT_LENGTH} ký tự có nội dung.`
          : `Nội dung không được vượt quá ${MAX_AI_TEXT_LENGTH.toLocaleString('vi-VN')} ký tự.`
      );
      return;
    }

    setIsGenerating(true);
    setGenerateError(null);
    setGenerationNotice(null);
    setAccessCodeError(null);
    setSaveError(null);

    try {
      const result = await requestGeneratedCards({
        text: sourceText,
        count: cardCount,
        language,
        accessCode: explicitAccessCode,
      });

      setNeedsAccessCode(false);
      setDrafts(
        result.cards.map((card) => {
          const safeDistractors: [string, string, string] = Array.isArray(card.distractors)
            ? [
                typeof card.distractors[0] === 'string' ? card.distractors[0] : '',
                typeof card.distractors[1] === 'string' ? card.distractors[1] : '',
                typeof card.distractors[2] === 'string' ? card.distractors[2] : '',
              ]
            : ['', '', ''];
          return {
            localId: createId(),
            selected: true,
            card: {
              question: typeof card.question === 'string' ? card.question : '',
              correctAnswer:
                typeof card.correctAnswer === 'string' ? card.correctAnswer : '',
              distractors: safeDistractors,
              explanation:
                typeof card.explanation === 'string' ? card.explanation : '',
            },
            error: null,
          };
        })
      );

      if (result.cards.length === 0) {
        setGenerationNotice(
          'AI không tạo được thẻ hợp lệ nào từ nội dung này. Vui lòng thử điều chỉnh văn bản hoặc tạo lại.'
        );
      } else if (result.droppedCount > 0 || result.cards.length < cardCount) {
        const droppedSuffix =
          result.droppedCount > 0
            ? ` (đã lọc bỏ ${result.droppedCount} thẻ chưa đạt chuẩn)`
            : '';
        setGenerationNotice(
          `Đã tạo ${result.cards.length}/${cardCount} thẻ hợp lệ${droppedSuffix}. Bạn vẫn có thể kiểm tra, chỉnh sửa và lưu các thẻ bên dưới.`
        );
      } else {
        setGenerationNotice(
          `Đã tạo ${result.cards.length} thẻ nháp. Hãy rà soát, chỉnh sửa hoặc bỏ chọn thẻ trước khi lưu.`
        );
      }
    } catch (err) {
      if (err instanceof AiApiError && err.status === 401) {
        setNeedsAccessCode(true);
        setGenerateError(err.message);
      } else {
        setGenerateError(
          err instanceof Error
            ? err.message
            : 'Không thể tạo thẻ bằng AI. Vui lòng thử lại.'
        );
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void executeGeneration();
  };

  const handleAccessCodeRetry = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = accessCodeInput.trim();
    if (trimmed.length === 0) {
      setAccessCodeError('Vui lòng nhập mã truy cập AI.');
      return;
    }
    setStoredAccessCode(trimmed);
    setAccessCodeError(null);
    void executeGeneration(trimmed);
  };

  const updateDraftField = (
    localId: string,
    updater: (card: DraftCard) => DraftCard
  ) => {
    setDrafts((prev) =>
      prev.map((item) => {
        if (item.localId !== localId) {
          return item;
        }
        const updatedCard = updater(item.card);
        return {
          ...item,
          card: updatedCard,
          error: item.error ? validateCardInput(updatedCard) : null,
        };
      })
    );
  };

  const toggleDraftSelection = (localId: string) => {
    setDrafts((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? {
              ...item,
              selected: !item.selected,
              error: item.selected ? null : item.error,
            }
          : item
      )
    );
  };

  const setAllDraftSelection = (selected: boolean) => {
    setDrafts((prev) => prev.map((item) => ({ ...item, selected })));
  };

  const handleSaveSelected = async () => {
    setSaveError(null);
    const selectedItems = drafts.filter((item) => item.selected);
    if (selectedItems.length === 0) {
      setSaveError('Vui lòng chọn ít nhất 1 thẻ để lưu.');
      return;
    }

    let hasInvalidCard = false;
    const validatedDrafts = drafts.map((item) => {
      if (!item.selected) {
        return { ...item, error: null };
      }
      const err = validateCardInput(item.card);
      if (err !== null) {
        hasInvalidCard = true;
      }
      return { ...item, error: err };
    });

    setDrafts(validatedDrafts);
    if (hasInvalidCard) {
      setSaveError('Có thẻ đã chọn chưa hợp lệ. Vui lòng kiểm tra các lỗi được đánh dấu.');
      return;
    }

    if (targetDeckMode === 'existing' && !selectedDeckId) {
      setSaveError('Vui lòng chọn một bộ thẻ để lưu.');
      return;
    }

    if (targetDeckMode === 'new' && newDeckTitle.trim().length === 0) {
      setSaveError('Vui lòng nhập tên cho bộ thẻ mới.');
      return;
    }

    setIsSaving(true);
    try {
      const now = Date.now();
      let targetDeckId: string;

      if (targetDeckMode === 'new') {
        const createdDeck = await createDeckWithDefaults(
          newDeckTitle,
          newDeckDescription
        );
        targetDeckId = createdDeck.id;
      } else {
        targetDeckId = selectedDeckId;
        const existingDeck = await getDeck(targetDeckId);
        if (!existingDeck) {
          setSaveError(
            'Bộ thẻ đã chọn không còn tồn tại. Vui lòng chọn bộ thẻ khác hoặc tạo bộ thẻ mới.'
          );
          return;
        }
        await saveDeck({ ...existingDeck, updatedAt: now });
      }

      const cardsToSave: Card[] = selectedItems.map((item, idx) => {
        const cardTime = now + idx;
        const trimmedExplanation = item.card.explanation?.trim();
        const saved: Card = {
          id: createId(),
          deckId: targetDeckId,
          question: item.card.question.trim(),
          correctAnswer: item.card.correctAnswer.trim(),
          distractors: [
            item.card.distractors[0].trim(),
            item.card.distractors[1].trim(),
            item.card.distractors[2].trim(),
          ],
          wrongCount: 0,
          needsReview: false,
          createdAt: cardTime,
          updatedAt: cardTime,
        };
        if (trimmedExplanation && trimmedExplanation.length > 0) {
          saved.explanation = trimmedExplanation;
        }
        return saved;
      });

      await saveCards(cardsToSave);
      onSavedToDeck(targetDeckId);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Không thể lưu thẻ vào IndexedDB. Vui lòng thử lại.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Trợ lý AI tạo thẻ</h2>
          <p className="mt-1 text-sm text-slate-600">
            Dán văn bản hoặc tải file PDF (tối đa 10 MB, 30 trang đầu) để AI tạo câu hỏi trắc nghiệm 4 lựa chọn.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Quay lại
        </button>
      </div>

      <form
        onSubmit={handleGenerateSubmit}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
          <div>
            <p className="text-sm font-medium text-slate-800">
              Trích xuất từ tài liệu PDF (tùy chọn)
            </p>
            <p className="text-xs text-slate-500">
              Hỗ trợ PDF có lớp chữ, dung lượng tối đa 10 MB, tối đa 30 trang đầu.
            </p>
          </div>
          <label className="cursor-pointer rounded-xl bg-white px-4 py-2 text-sm font-medium text-indigo-700 shadow-sm ring-1 ring-indigo-200 hover:bg-indigo-50">
            {isExtractingPdf ? 'Đang đọc PDF...' : 'Chọn file PDF'}
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={handlePdfChange}
              disabled={isExtractingPdf || isGenerating}
              className="sr-only"
              aria-label="Chọn file PDF"
            />
          </label>
        </div>

        {pdfNotice && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800">
            {pdfNotice}
          </div>
        )}

        {pdfError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {pdfError}
          </div>
        )}

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="ai-source-text"
              className="block text-sm font-medium text-slate-800"
            >
              Nội dung học liệu
            </label>
            <span
              className={`text-xs font-medium ${
                isOverMaxLength
                  ? 'text-red-600'
                  : isUnderMinLength && rawLength > 0
                    ? 'text-amber-600'
                    : 'text-slate-500'
              }`}
            >
              {rawLength.toLocaleString('vi-VN')} / 12.000 ký tự (tối thiểu 150 ký tự)
            </span>
          </div>

          <textarea
            id="ai-source-text"
            rows={8}
            value={sourceText}
            onChange={(event) => {
              setSourceText(event.target.value);
              setGenerateError(null);
            }}
            placeholder="Dán nội dung bài học, ghi chú hoặc đoạn văn bản trích xuất từ PDF tại đây (150 – 12.000 ký tự)..."
            className="mt-2 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />

          {rawLength > 0 && isUnderMinLength && (
            <p className="mt-1.5 text-xs text-amber-700">
              Văn bản cần ít nhất 150 ký tự có nội dung để AI tạo câu hỏi (hiện có{' '}
              {trimmedLength} ký tự).
            </p>
          )}
          {isOverMaxLength && (
            <p className="mt-1.5 text-xs text-red-600">
              Nội dung đã vượt quá 12.000 ký tự. Vui lòng cắt bớt để gửi lên máy chủ.
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="ai-card-count"
              className="block text-sm font-medium text-slate-700"
            >
              Số lượng thẻ muốn tạo
            </label>
            <select
              id="ai-card-count"
              value={cardCount}
              onChange={(event) => setCardCount(Number(event.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              {CARD_COUNT_OPTIONS.map((countOption) => (
                <option key={countOption} value={countOption}>
                  {countOption} thẻ
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ai-language"
              className="block text-sm font-medium text-slate-700"
            >
              Ngôn ngữ thẻ
            </label>
            <select
              id="ai-language"
              value={language}
              onChange={(event) => setLanguage(event.target.value as AiLanguage)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="vi">Tiếng Việt</option>
              <option value="en">English</option>
            </select>
          </div>
        </div>

        {generateError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {generateError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="submit"
            disabled={isTextInvalid || isGenerating || isExtractingPdf}
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isGenerating ? 'Đang tạo thẻ...' : 'Tạo thẻ bằng AI'}
          </button>
        </div>
      </form>

      {needsAccessCode && (
        <form
          onSubmit={handleAccessCodeRetry}
          className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-5"
        >
          <div>
            <h3 className="text-base font-semibold text-amber-950">
              Yêu cầu mã truy cập AI
            </h3>
            <p className="mt-1 text-sm text-amber-800">
              Máy chủ yêu cầu mã truy cập (`AI_ACCESS_CODE`). Mã sẽ được lưu tạm trên trình duyệt để bạn dùng lại cho các lần tạo tiếp theo.
            </p>
          </div>

          {accessCodeError && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {accessCodeError}
            </p>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label
                htmlFor="ai-access-code"
                className="block text-sm font-medium text-amber-950"
              >
                Mã truy cập AI (AI_ACCESS_CODE)
              </label>
              <input
                id="ai-access-code"
                type="password"
                value={accessCodeInput}
                onChange={(event) => setAccessCodeInput(event.target.value)}
                placeholder="Nhập mã truy cập..."
                className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>
            <button
              type="submit"
              disabled={isGenerating}
              className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {isGenerating ? 'Đang thử lại...' : 'Lưu mã và thử lại'}
            </button>
          </div>
        </form>
      )}

      {generationNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {generationNotice}
        </div>
      )}

      {drafts.length > 0 && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">
                Kiểm tra thẻ nháp ({selectedDraftCount}/{drafts.length} thẻ được chọn)
              </h3>
              <p className="text-xs text-slate-500">
                Bạn có thể chỉnh sửa nội dung từng thẻ hoặc bỏ chọn thẻ chưa ưng ý trước khi lưu.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAllDraftSelection(true)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Chọn tất cả
              </button>
              <button
                type="button"
                onClick={() => setAllDraftSelection(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Bỏ chọn tất cả
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {drafts.map((item, index) => (
              <div
                key={item.localId}
                className={`rounded-xl border p-4 transition ${
                  item.selected
                    ? 'border-indigo-200 bg-white'
                    : 'border-slate-200 bg-slate-50 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-3 pb-3">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={() => toggleDraftSelection(item.localId)}
                      aria-label={`Chọn thẻ ${index + 1}`}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Thẻ #{index + 1}
                  </label>
                  <span className="text-xs text-slate-500">
                    {item.selected ? 'Sẽ lưu vào bộ thẻ' : 'Đã bỏ chọn'}
                  </span>
                </div>

                {item.error && (
                  <div
                    role="alert"
                    className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                  >
                    {item.error}
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor={`draft-${item.localId}-question`}
                      className="block text-xs font-medium text-slate-700"
                    >
                      Câu hỏi
                    </label>
                    <input
                      id={`draft-${item.localId}-question`}
                      type="text"
                      value={item.card.question}
                      onChange={(event) =>
                        updateDraftField(item.localId, (card) => ({
                          ...card,
                          question: event.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`draft-${item.localId}-correct`}
                      className="block text-xs font-medium text-emerald-700"
                    >
                      Đáp án đúng
                    </label>
                    <input
                      id={`draft-${item.localId}-correct`}
                      type="text"
                      value={item.card.correctAnswer}
                      onChange={(event) =>
                        updateDraftField(item.localId, (card) => ({
                          ...card,
                          correctAnswer: event.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-emerald-300 bg-emerald-50/40 px-3 py-1.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    {item.card.distractors.map((distractor, distractorIdx) => (
                      <div key={distractorIdx}>
                        <label
                          htmlFor={`draft-${item.localId}-d-${distractorIdx}`}
                          className="block text-xs font-medium text-slate-700"
                        >
                          Đáp án sai {distractorIdx + 1}
                        </label>
                        <input
                          id={`draft-${item.localId}-d-${distractorIdx}`}
                          type="text"
                          value={distractor}
                          onChange={(event) => {
                            const nextValue = event.target.value;
                            updateDraftField(item.localId, (card) => {
                              const nextDistractors = [...card.distractors] as [
                                string,
                                string,
                                string,
                              ];
                              nextDistractors[distractorIdx] = nextValue;
                              return {
                                ...card,
                                distractors: nextDistractors,
                              };
                            });
                          }}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>

                  <div>
                    <label
                      htmlFor={`draft-${item.localId}-explanation`}
                      className="block text-xs font-medium text-slate-700"
                    >
                      Giải thích (tùy chọn)
                    </label>
                    <input
                      id={`draft-${item.localId}-explanation`}
                      type="text"
                      value={item.card.explanation ?? ''}
                      onChange={(event) =>
                        updateDraftField(item.localId, (card) => ({
                          ...card,
                          explanation: event.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h4 className="text-sm font-semibold text-slate-900">Chọn bộ thẻ đích</h4>

            <div className="flex flex-wrap gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                <input
                  type="radio"
                  name="target-deck-mode"
                  value="existing"
                  checked={targetDeckMode === 'existing'}
                  disabled={decks.length === 0}
                  onChange={() => setTargetDeckMode('existing')}
                />
                Lưu vào bộ thẻ có sẵn
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                <input
                  type="radio"
                  name="target-deck-mode"
                  value="new"
                  checked={targetDeckMode === 'new'}
                  onChange={() => setTargetDeckMode('new')}
                />
                Tạo bộ thẻ mới
              </label>
            </div>

            {targetDeckMode === 'existing' ? (
              <div>
                <label
                  htmlFor="ai-target-deck"
                  className="block text-xs font-medium text-slate-700"
                >
                  Bộ thẻ đích
                </label>
                <select
                  id="ai-target-deck"
                  value={selectedDeckId}
                  onChange={(event) => setSelectedDeckId(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  {decks.map((deck) => (
                    <option key={deck.id} value={deck.id}>
                      {deck.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ai-new-deck-title"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Tên bộ thẻ mới <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="ai-new-deck-title"
                    type="text"
                    value={newDeckTitle}
                    onChange={(event) => setNewDeckTitle(event.target.value)}
                    placeholder="Ví dụ: Sinh học chương 2"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ai-new-deck-desc"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Mô tả (tùy chọn)
                  </label>
                  <input
                    id="ai-new-deck-desc"
                    type="text"
                    value={newDeckDescription}
                    onChange={(event) => setNewDeckDescription(event.target.value)}
                    placeholder="Ghi chú ngắn về bộ thẻ..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {saveError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {saveError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSaveSelected}
              disabled={selectedDraftCount === 0 || isSaving}
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {isSaving
                ? 'Đang lưu...'
                : `Lưu ${selectedDraftCount} thẻ đã chọn`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
