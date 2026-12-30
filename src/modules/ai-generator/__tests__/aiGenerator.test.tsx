import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  getDb,
  listCardsByDeck,
  saveDeck,
} from '../../../shared/storage/db';
import type { Deck, DraftCard } from '../../../shared/types';
import { extractTextFromPdf } from '../pdfExtractor';
import {
  getStoredAccessCode,
  requestGeneratedCards,
  setStoredAccessCode,
} from '../aiClient';
import { AiGeneratorView } from '../AiGeneratorView';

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

function makeDraftCards(): DraftCard[] {
  return [
    {
      question: 'Bào quan nào tạo ra phần lớn ATP trong tế bào nhân thực?',
      correctAnswer: 'Ti thể',
      distractors: ['Ribosome', 'Bộ máy Golgi', 'Tiêu thể'],
      explanation: 'Ti thể thực hiện hô hấp tế bào để tổng hợp ATP.',
    },
    {
      question: 'Quá trình quang hợp diễn ra chủ yếu ở bào quan nào?',
      correctAnswer: 'Lục lạp',
      distractors: ['Không bào', 'Lưới nội chất', 'Nhân tế bào'],
      explanation: 'Lục lạp chứa diệp lục hấp thụ ánh sáng mặt trời.',
    },
    {
      question: 'Đơn phân cấu tạo nên protein là gì?',
      correctAnswer: 'Axit amin',
      distractors: ['Nucleotide', 'Monosaccharide', 'Axit béo'],
      explanation: 'Các axit amin liên kết với nhau bằng liên kết peptit tạo nên protein.',
    },
  ];
}

describe('AI Generator module (src/modules/ai-generator)', () => {
  beforeEach(async () => {
    await clearDatabase();
    setStoredAccessCode('');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('test_extractTextFromPdf_rejects_files_over_10MB_before_loading_pdfjs', async () => {
    vi.resetModules();
    let pdfjsLoaded = false;

    vi.doMock('pdfjs-dist', () => {
      pdfjsLoaded = true;
      return {
        GlobalWorkerOptions: { workerSrc: '' },
        getDocument: vi.fn(),
      };
    });

    const { extractTextFromPdf: extractIsolated } = await import('../pdfExtractor');

    const oversizedFile = new File(['%PDF-1.4'], 'tai-lieu-lon.pdf', {
      type: 'application/pdf',
    });
    Object.defineProperty(oversizedFile, 'size', {
      value: 10 * 1024 * 1024 + 1,
    });

    await expect(extractIsolated(oversizedFile)).rejects.toThrow(/10\s*MB/i);
    expect(pdfjsLoaded).toBe(false);
  });

  it('test_extractTextFromPdf_throws_clear_error_for_scanned_pdf_with_empty_text', async () => {
    vi.resetModules();
    const destroyMock = vi.fn().mockResolvedValue(undefined);

    vi.doMock('pdfjs-dist', () => ({
      GlobalWorkerOptions: { workerSrc: '' },
      getDocument: vi.fn(() => ({
        promise: Promise.resolve({
          numPages: 2,
          getPage: vi.fn().mockResolvedValue({
            getTextContent: vi.fn().mockResolvedValue({
              items: [{ str: '   ' }, { str: '\n\t' }],
            }),
          }),
          destroy: destroyMock,
        }),
      })),
    }));

    const { extractTextFromPdf: extractIsolated } = await import('../pdfExtractor');

    const scannedPdf = new File(['%PDF-1.4 scanned bytes'], 'scan.pdf', {
      type: 'application/pdf',
    });

    await expect(extractIsolated(scannedPdf)).rejects.toThrow(
      /(scan|không thể trích xuất|rỗng)/i
    );
    expect(destroyMock).toHaveBeenCalledTimes(1);
    expect(typeof extractTextFromPdf).toBe('function');
  });

  it('test_AiGeneratorView_blocks_under_150_or_over_12000_chars_and_prompts_access_code_on_401', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(<AiGeneratorView onSavedToDeck={vi.fn()} onCancel={vi.fn()} />);

    const textarea = screen.getByLabelText(/nội dung học liệu/i);
    const generateBtn = screen.getByRole('button', { name: /tạo thẻ bằng ai/i });

    // Under 150 chars -> blocked
    fireEvent.change(textarea, { target: { value: 'Ngắn hơn 150 ký tự.' } });
    expect(generateBtn).toBeDisabled();
    expect(screen.getByText(/văn bản cần ít nhất 150 ký tự/i)).toBeInTheDocument();

    // Over 12,000 chars -> blocked
    fireEvent.change(textarea, { target: { value: 'A'.repeat(12001) } });
    expect(generateBtn).toBeDisabled();
    expect(screen.getByText(/nội dung đã vượt quá 12\.000 ký tự/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    // Valid length -> 401 first, then retry with access code -> 200
    const validText = 'Tế bào nhân thực có nhân hoàn chỉnh được bao bọc bởi màng nhân và chứa nhiều bào quan như ti thể, lục lạp, bộ máy Golgi và lưới nội chất giúp thực hiện các chức năng sống phức tạp.';
    fireEvent.change(textarea, { target: { value: validText } });
    expect(generateBtn).toBeEnabled();

    const drafts = makeDraftCards();
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Invalid or missing access code.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ cards: drafts, droppedCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    fireEvent.click(generateBtn);

    const accessCodeInput = await screen.findByLabelText(/mã truy cập ai/i);
    expect(accessCodeInput).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.change(accessCodeInput, { target: { value: 'SECRET-CODE-2026' } });
    fireEvent.click(screen.getByRole('button', { name: /lưu mã và thử lại/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    const secondCallOptions = fetchMock.mock.calls[1][1] as RequestInit;
    const headers = secondCallOptions.headers as Record<string, string>;
    expect(headers['x-access-code']).toBe('SECRET-CODE-2026');
    expect(getStoredAccessCode()).toBe('SECRET-CODE-2026');

    expect(
      await screen.findByDisplayValue(drafts[0].question)
    ).toBeInTheDocument();
  });

  it('test_AiGeneratorView_lets_user_edit_uncheck_and_save_drafts_to_indexeddb', async () => {
    const existingDeck = makeDeck({ id: 'deck-bio-1', title: 'Sinh học tế bào' });
    await saveDeck(existingDeck);

    const drafts = makeDraftCards();
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ cards: drafts, droppedCount: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const onSavedToDeck = vi.fn();
    render(
      <AiGeneratorView
        initialDeckId={existingDeck.id}
        onSavedToDeck={onSavedToDeck}
        onCancel={vi.fn()}
      />
    );

    const textarea = screen.getByLabelText(/nội dung học liệu/i);
    fireEvent.change(textarea, {
      target: {
        value:
          'Sinh học tế bào nghiên cứu cấu trúc và chức năng của tế bào nhân sơ và tế bào nhân thực, bao gồm ti thể tổng hợp ATP, lục lạp thực hiện quang hợp và ribosome tổng hợp protein cho cơ thể.',
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /tạo thẻ bằng ai/i }));

    // Wait for draft cards and dropped notice
    expect(await screen.findByDisplayValue(drafts[0].question)).toBeInTheDocument();
    expect(screen.getByText(/lọc bỏ 1 thẻ/i)).toBeInTheDocument();

    // Uncheck the 2nd draft card
    const secondCardCheckbox = screen.getByRole('checkbox', { name: /chọn thẻ 2/i });
    fireEvent.click(secondCardCheckbox);
    expect(secondCardCheckbox).not.toBeChecked();

    // Edit the 1st draft card's question, correctAnswer, and distractor 1
    const firstQuestionInput = screen.getByDisplayValue(drafts[0].question);
    fireEvent.change(firstQuestionInput, {
      target: { value: 'Bào quan nào là nhà máy năng lượng của tế bào?' },
    });

    const firstCorrectInput = screen.getByDisplayValue(drafts[0].correctAnswer);
    fireEvent.change(firstCorrectInput, {
      target: { value: 'Ti thể (Mitochondria)' },
    });

    const firstDistractorInput = screen.getByDisplayValue(drafts[0].distractors[0]);
    fireEvent.change(firstDistractorInput, {
      target: { value: 'Trung thể' },
    });

    // Save selected cards to the pre-selected existing deck
    const saveButton = screen.getByRole('button', { name: /lưu 2 thẻ đã chọn/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(onSavedToDeck).toHaveBeenCalledWith(existingDeck.id);
    });

    const savedCards = await listCardsByDeck(existingDeck.id);
    expect(savedCards).toHaveLength(2);
    expect(savedCards[0].question).toBe('Bào quan nào là nhà máy năng lượng của tế bào?');
    expect(savedCards[0].correctAnswer).toBe('Ti thể (Mitochondria)');
    expect(savedCards[0].distractors[0]).toBe('Trung thể');
    expect(savedCards[0].wrongCount).toBe(0);
    expect(savedCards[0].needsReview).toBe(false);
    expect(savedCards[1].question).toBe(drafts[2].question);
  });

  it('test_requestGeneratedCards_and_AiGeneratorView_filter_malformed_card_shapes', async () => {
    const validCard = makeDraftCards()[0];
    const malformedPayload = {
      cards: [
        validCard,
        { question: 'Thiếu distractors?', correctAnswer: 'Đúng' },
        { question: 'Distractors sai kiểu?', correctAnswer: 'Đúng', distractors: 'not-array' },
        { question: '   ', correctAnswer: 'Đúng', distractors: ['A', 'B', 'C'] },
        { question: 'Chỉ có 2 đáp án sai?', correctAnswer: 'Đúng', distractors: ['A', 'B'] },
        {
          question: 'Distractor không phải chuỗi?',
          correctAnswer: 'Đúng',
          distractors: ['A', 123, 'C'],
        },
      ],
      droppedCount: 1,
    };

    const unitFetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify(malformedPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const result = await requestGeneratedCards({
      text: 'A'.repeat(200),
      count: 5,
      fetchFn: unitFetchMock as unknown as typeof fetch,
    });

    expect(result.cards).toEqual([validCard]);
    expect(result.droppedCount).toBe(6);

    // Also verify AiGeneratorView renders safely without throwing TypeError
    const viewFetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          cards: [
            validCard,
            {
              question: 'Thẻ lỗi trong UI?',
              correctAnswer: 'Đáp án',
              distractors: null,
            },
          ],
          droppedCount: 0,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    );
    vi.stubGlobal('fetch', viewFetchMock);

    render(<AiGeneratorView onSavedToDeck={vi.fn()} onCancel={vi.fn()} />);

    const textarea = screen.getByLabelText(/nội dung học liệu/i);
    fireEvent.change(textarea, {
      target: {
        value:
          'Sinh học tế bào nghiên cứu cấu trúc và chức năng của tế bào nhân sơ và tế bào nhân thực, bao gồm ti thể tổng hợp ATP, lục lạp thực hiện quang hợp và ribosome tổng hợp protein.',
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /tạo thẻ bằng ai/i }));

    expect(await screen.findByDisplayValue(validCard.question)).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Thẻ lỗi trong UI?')).not.toBeInTheDocument();
    expect(screen.getByText(/lọc bỏ 1 thẻ/i)).toBeInTheDocument();
  });

  it('surfaces clear Vietnamese diagnostics for non-JSON 404 and 504 responses', async () => {
    const fetch404 = vi
      .fn()
      .mockResolvedValueOnce(new Response('<html>Not Found</html>', { status: 404 }));

    await expect(
      requestGeneratedCards({
        text: 'Nội dung học tập đủ dài để kiểm tra lỗi 404 khi gọi endpoint AI.',
        count: 5,
        fetchFn: fetch404,
      })
    ).rejects.toMatchObject({
      status: 404,
      message: expect.stringMatching(/\/api\/generate-cards.*404/i),
    });

    const fetch504 = vi
      .fn()
      .mockResolvedValueOnce(new Response('Gateway Timeout', { status: 504 }));

    await expect(
      requestGeneratedCards({
        text: 'Nội dung học tập đủ dài để kiểm tra lỗi 504 khi gọi endpoint AI.',
        count: 5,
        fetchFn: fetch504,
      })
    ).rejects.toMatchObject({
      status: 504,
      message: expect.stringMatching(/quá thời gian.*504/i),
    });
  });

  it('retries once automatically on transient 503 before succeeding', async () => {
    const validCard = {
      question: 'HTTP 503 có ý nghĩa gì?',
      correctAnswer: 'Dịch vụ tạm thời quá tải',
      distractors: ['Sai mật khẩu', 'Không tìm thấy file', 'Thành công'],
    };

    const retryFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Gemini API 503 (UNAVAILABLE)' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ cards: [validCard], droppedCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const result = await requestGeneratedCards({
      text: 'Nội dung học tập đủ dài để kiểm tra cơ chế tự động thử lại khi server gặp 503.',
      count: 3,
      fetchFn: retryFetch,
      maxTransientRetries: 1,
      retryDelayMs: 0,
    });

    expect(retryFetch).toHaveBeenCalledTimes(2);
    expect(result.cards).toEqual([validCard]);
  });
});
