import type { DraftCard } from '../../shared/types';

export const ACCESS_CODE_STORAGE_KEY = 'flashcard_ai_access_code';
export const MIN_AI_TEXT_LENGTH = 150;
export const MAX_AI_TEXT_LENGTH = 12000;
export const MIN_AI_CARD_COUNT = 3;
export const MAX_AI_CARD_COUNT = 10;
export const DEFAULT_AI_CARD_COUNT = 5;

export type AiLanguage = 'vi' | 'en';

export interface GenerateCardsParams {
  text: string;
  count: number;
  language?: AiLanguage;
  accessCode?: string;
  fetchFn?: typeof fetch;
  maxTransientRetries?: number;
  retryDelayMs?: number;
}

export interface GenerateCardsResult {
  cards: DraftCard[];
  droppedCount: number;
}

/**
 * Error thrown by the AI card generation client with the HTTP status code when available.
 */
export class AiApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AiApiError';
    this.status = status;
  }
}

let inMemoryAccessCode = '';

function getBrowserStorage(): Storage | null {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.getItem === 'function' &&
      typeof window.localStorage.setItem === 'function' &&
      typeof window.localStorage.removeItem === 'function'
    ) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted environments.
  }
  return null;
}

/**
 * Reads the temporary AI access code from `localStorage` (with safe in-memory fallback).
 */
export function getStoredAccessCode(): string {
  const storage = getBrowserStorage();
  if (storage) {
    try {
      return storage.getItem(ACCESS_CODE_STORAGE_KEY) ?? '';
    } catch {
      // Ignore storage read errors.
    }
  }
  return inMemoryAccessCode;
}

/**
 * Saves or clears the temporary AI access code in `localStorage`.
 */
export function setStoredAccessCode(code: string): void {
  const trimmed = code.trim();
  inMemoryAccessCode = trimmed;
  const storage = getBrowserStorage();
  if (storage) {
    try {
      if (trimmed.length === 0) {
        storage.removeItem(ACCESS_CODE_STORAGE_KEY);
      } else {
        storage.setItem(ACCESS_CODE_STORAGE_KEY, trimmed);
      }
    } catch {
      // Ignore storage write errors.
    }
  }
}

function getDefaultErrorMessage(status: number): string {
  if (status === 401) {
    return 'Mã truy cập AI không đúng hoặc còn thiếu. Vui lòng nhập mã truy cập để tiếp tục.';
  }
  if (status === 400) {
    return 'Dữ liệu gửi lên chưa hợp lệ. Vui lòng kiểm tra độ dài văn bản (150–12.000 ký tự) và số lượng thẻ.';
  }
  if (status === 404) {
    return 'Không tìm thấy endpoint /api/generate-cards (404). Nếu đang chạy local, hãy dùng "npm run dev" (hoặc "npx vercel dev") thay vì "npm run preview".';
  }
  if (status === 504) {
    return 'Yêu cầu tạo thẻ AI bị quá thời gian (504). Hãy thử giảm số lượng thẻ hoặc rút gọn nội dung.';
  }
  return 'Hệ thống AI tạm thời gặp lỗi khi tạo thẻ. Vui lòng thử lại sau.';
}

function parseDraftCard(raw: unknown): DraftCard | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  if (typeof record.question !== 'string' || record.question.trim().length === 0) {
    return null;
  }
  if (
    typeof record.correctAnswer !== 'string' ||
    record.correctAnswer.trim().length === 0
  ) {
    return null;
  }
  if (
    !Array.isArray(record.distractors) ||
    record.distractors.length !== 3 ||
    !record.distractors.every((item) => typeof item === 'string' && item.trim().length > 0)
  ) {
    return null;
  }
  if (record.explanation !== undefined && typeof record.explanation !== 'string') {
    return null;
  }

  const card: DraftCard = {
    question: record.question.trim(),
    correctAnswer: record.correctAnswer.trim(),
    distractors: [
      record.distractors[0],
      record.distractors[1],
      record.distractors[2],
    ],
  };

  if (typeof record.explanation === 'string' && record.explanation.trim().length > 0) {
    card.explanation = record.explanation.trim();
  }

  return card;
}

/**
 * Calls `POST /api/generate-cards` to generate draft flashcards from study text.
 */
function sleepClientMs(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestGeneratedCardsOnce(
  params: GenerateCardsParams
): Promise<GenerateCardsResult> {
  const resolvedFetch = params.fetchFn ?? globalThis.fetch;
  const resolvedAccessCode = (params.accessCode ?? getStoredAccessCode()).trim();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (resolvedAccessCode.length > 0) {
    headers['x-access-code'] = resolvedAccessCode;
  }

  let response: Response;
  try {
    response = await resolvedFetch('/api/generate-cards', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        text: params.text,
        count: params.count,
        language: params.language ?? 'vi',
      }),
    });
  } catch {
    throw new AiApiError(
      'Không thể kết nối tới máy chủ tạo thẻ AI. Vui lòng kiểm tra kết nối mạng.',
      0
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const serverError =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof (payload as { error: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : null;

    if (response.status === 401) {
      throw new AiApiError(getDefaultErrorMessage(401), 401);
    }

    throw new AiApiError(serverError || getDefaultErrorMessage(response.status), response.status);
  }

  if (
    typeof payload !== 'object' ||
    payload === null ||
    !Array.isArray((payload as { cards?: unknown }).cards)
  ) {
    throw new AiApiError('Phản hồi từ máy chủ AI không đúng định dạng.', 500);
  }

  const typedPayload = payload as { cards: unknown[]; droppedCount?: unknown };
  const serverDroppedCount =
    typeof typedPayload.droppedCount === 'number' &&
    Number.isFinite(typedPayload.droppedCount) &&
    typedPayload.droppedCount > 0
      ? typedPayload.droppedCount
      : 0;

  const validCards: DraftCard[] = [];
  let clientDroppedCount = 0;

  for (const item of typedPayload.cards) {
    const parsedCard = parseDraftCard(item);
    if (parsedCard) {
      validCards.push(parsedCard);
    } else {
      clientDroppedCount += 1;
    }
  }

  return {
    cards: validCards,
    droppedCount: serverDroppedCount + clientDroppedCount,
  };
}

/**
 * Calls `POST /api/generate-cards` to generate draft flashcards from study text,
 * retrying once automatically on transient 503/504/network failures in browser runs.
 */
export async function requestGeneratedCards(
  params: GenerateCardsParams
): Promise<GenerateCardsResult> {
  const maxTransientRetries =
    params.maxTransientRetries ?? (params.fetchFn ? 0 : 1);
  const retryDelayMs = params.retryDelayMs ?? 1200;

  let attempt = 0;
  while (true) {
    try {
      return await requestGeneratedCardsOnce(params);
    } catch (error) {
      const isTransient =
        error instanceof AiApiError &&
        (error.status === 0 || error.status === 503 || error.status === 504);
      if (!isTransient || attempt >= maxTransientRetries) {
        throw error;
      }
      attempt += 1;
      await sleepClientMs(retryDelayMs);
    }
  }
}
