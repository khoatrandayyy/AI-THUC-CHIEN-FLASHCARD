import { useEffect, useState, type FormEvent } from 'react';
import type { Card } from '../../shared/types';
import { upsertCardInDeck, validateCardInput } from './deckService';

export interface CardFormModalProps {
  deckId: string;
  initialCard?: Card | null;
  onClose: () => void;
  onSaved: (savedCard: Card) => void | Promise<void>;
}

/**
 * Modal form for creating or editing a 4-option flashcard with validation.
 */
export function CardFormModal({
  deckId,
  initialCard,
  onClose,
  onSaved,
}: CardFormModalProps) {
  const [question, setQuestion] = useState(initialCard?.question ?? '');
  const [correctAnswer, setCorrectAnswer] = useState(initialCard?.correctAnswer ?? '');
  const [distractor1, setDistractor1] = useState(initialCard?.distractors[0] ?? '');
  const [distractor2, setDistractor2] = useState(initialCard?.distractors[1] ?? '');
  const [distractor3, setDistractor3] = useState(initialCard?.distractors[2] ?? '');
  const [explanation, setExplanation] = useState(initialCard?.explanation ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setQuestion(initialCard?.question ?? '');
    setCorrectAnswer(initialCard?.correctAnswer ?? '');
    setDistractor1(initialCard?.distractors[0] ?? '');
    setDistractor2(initialCard?.distractors[1] ?? '');
    setDistractor3(initialCard?.distractors[2] ?? '');
    setExplanation(initialCard?.explanation ?? '');
    setError(null);
  }, [initialCard]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const draft = {
      question,
      correctAnswer,
      distractors: [distractor1, distractor2, distractor3] as [string, string, string],
      explanation,
    };

    const validationError = validateCardInput(draft);
    if (validationError !== null) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    try {
      const savedCard = await upsertCardInDeck(deckId, draft, initialCard?.id);
      await onSaved(savedCard);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu thẻ. Vui lòng thử lại.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-form-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <h2 id="card-form-modal-title" className="text-lg font-semibold text-slate-900">
            {initialCard ? 'Chỉnh sửa thẻ' : 'Thêm thẻ mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Đóng hộp thoại"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="card-question"
              className="block text-sm font-medium text-slate-700"
            >
              Câu hỏi <span className="text-red-600">*</span>
            </label>
            <textarea
              id="card-question"
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Nhập câu hỏi..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div>
            <label
              htmlFor="card-correct-answer"
              className="block text-sm font-medium text-slate-700"
            >
              Đáp án đúng <span className="text-red-600">*</span>
            </label>
            <input
              id="card-correct-answer"
              type="text"
              value={correctAnswer}
              onChange={(e) => setCorrectAnswer(e.target.value)}
              placeholder="Nhập đáp án đúng..."
              className="mt-1 w-full rounded-lg border border-emerald-300 bg-emerald-50/40 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="card-distractor-1"
                className="block text-sm font-medium text-slate-700"
              >
                Đáp án sai 1 <span className="text-red-600">*</span>
              </label>
              <input
                id="card-distractor-1"
                type="text"
                value={distractor1}
                onChange={(e) => setDistractor1(e.target.value)}
                placeholder="Lựa chọn sai 1"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div>
              <label
                htmlFor="card-distractor-2"
                className="block text-sm font-medium text-slate-700"
              >
                Đáp án sai 2 <span className="text-red-600">*</span>
              </label>
              <input
                id="card-distractor-2"
                type="text"
                value={distractor2}
                onChange={(e) => setDistractor2(e.target.value)}
                placeholder="Lựa chọn sai 2"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div>
              <label
                htmlFor="card-distractor-3"
                className="block text-sm font-medium text-slate-700"
              >
                Đáp án sai 3 <span className="text-red-600">*</span>
              </label>
              <input
                id="card-distractor-3"
                type="text"
                value={distractor3}
                onChange={(e) => setDistractor3(e.target.value)}
                placeholder="Lựa chọn sai 3"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="card-explanation"
              className="block text-sm font-medium text-slate-700"
            >
              Lời giải thích (tùy chọn)
            </label>
            <textarea
              id="card-explanation"
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Ghi chú ngắn gọn vì sao đáp án này đúng..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {isSaving ? 'Đang lưu...' : 'Lưu thẻ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
