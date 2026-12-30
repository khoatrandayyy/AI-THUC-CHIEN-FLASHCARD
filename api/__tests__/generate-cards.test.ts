import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  createGenerateCardsHandler,
  validateAndFilterGeneratedCards,
} from '../generate-cards';

interface MockResponseState {
  statusCode: number;
  body: unknown;
}

function createMockRequest(options: {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}): VercelRequest {
  return {
    method: options.method ?? 'POST',
    headers: options.headers ?? {},
    body: options.body ?? {},
    query: {},
    cookies: {},
  } as unknown as VercelRequest;
}

function createMockResponse(): {
  res: VercelResponse;
  state: MockResponseState;
} {
  const state: MockResponseState = {
    statusCode: 200,
    body: undefined,
  };

  const res = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
      return res;
    },
    send(payload: unknown) {
      state.body = payload;
      return res;
    },
  } as unknown as VercelResponse;

  return { res, state };
}

const VALID_TEXT =
  'HTTP is a stateless application-layer protocol used for distributed hypermedia information systems. ' +
  'REST APIs commonly use standard methods like GET, POST, PUT, PATCH, and DELETE along with status codes.';

function buildGeminiSuccessResponse(cards: unknown[]) {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({ cards }),
              },
            ],
          },
        },
      ],
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

describe('POST /api/generate-cards', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.AI_ACCESS_CODE;
    delete process.env.GEMINI_MODEL;
    process.env.GEMINI_API_KEY = 'test-secret-gemini-key';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('test_returns_401_when_AI_ACCESS_CODE_set_and_header_invalid', async () => {
    process.env.AI_ACCESS_CODE = 'lop-web-2026';
    const mockFetch = vi.fn();
    const handler = createGenerateCardsHandler(mockFetch as unknown as typeof fetch);

    // Missing header
    const missingReq = createMockRequest({
      method: 'POST',
      body: { text: VALID_TEXT, count: 3, language: 'vi' },
    });
    const missingMock = createMockResponse();
    await handler(missingReq, missingMock.res);
    expect(missingMock.state.statusCode).toBe(401);

    // Wrong header
    const wrongReq = createMockRequest({
      method: 'POST',
      headers: { 'x-access-code': 'wrong-code' },
      body: { text: VALID_TEXT, count: 3, language: 'vi' },
    });
    const wrongMock = createMockResponse();
    await handler(wrongReq, wrongMock.res);
    expect(wrongMock.state.statusCode).toBe(401);

    // Non-POST returns 405
    const getReq = createMockRequest({ method: 'GET' });
    const getMock = createMockResponse();
    await handler(getReq, getMock.res);
    expect(getMock.state.statusCode).toBe(405);

    expect(mockFetch).not.toHaveBeenCalled();

    // Valid x-access-code succeeds
    const validFetch = vi.fn().mockResolvedValue(
      buildGeminiSuccessResponse([
        {
          question: 'Q1?',
          correctAnswer: 'A1',
          distractors: ['D1', 'D2', 'D3'],
        },
      ])
    );
    const validHandler = createGenerateCardsHandler(validFetch as unknown as typeof fetch);
    const validReq = createMockRequest({
      method: 'POST',
      headers: { 'x-access-code': 'lop-web-2026' },
      body: { text: VALID_TEXT, count: 3, language: 'vi' },
    });
    const validMock = createMockResponse();
    await validHandler(validReq, validMock.res);
    expect(validMock.state.statusCode).toBe(200);
    expect(validFetch).toHaveBeenCalledTimes(1);
  });

  it('test_allows_request_when_AI_ACCESS_CODE_unset', async () => {
    delete process.env.AI_ACCESS_CODE;

    const generatedCards = [
      {
        question: 'HTTP là giao thức thuộc tầng nào trong mô hình OSI/TCP-IP?',
        correctAnswer: 'Tầng ứng dụng',
        distractors: ['Tầng vật lý', 'Tầng liên kết dữ liệu', 'Tầng mạng'],
        explanation: 'HTTP hoạt động ở tầng ứng dụng.',
      },
      {
        question: 'Phương thức HTTP nào thường dùng để tạo mới tài nguyên?',
        correctAnswer: 'POST',
        distractors: ['GET', 'HEAD', 'OPTIONS'],
      },
      {
        question: 'Tính chất nào mô tả việc mỗi request HTTP độc lập với nhau?',
        correctAnswer: 'Stateless',
        distractors: ['Stateful', 'Persistent lock', 'Full-duplex'],
      },
    ];

    const mockFetch = vi.fn().mockResolvedValue(buildGeminiSuccessResponse(generatedCards));
    const handler = createGenerateCardsHandler(mockFetch as unknown as typeof fetch);

    const req = createMockRequest({
      method: 'POST',
      body: { text: VALID_TEXT, count: 3 },
    });
    const { res, state } = createMockResponse();

    await handler(req, res);

    expect(state.statusCode).toBe(200);
    expect(state.body).toEqual({
      cards: generatedCards,
      droppedCount: 0,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'
    );
    const parsedBody = JSON.parse(String(init.body));
    expect(parsedBody.generationConfig?.responseMimeType).toBe('application/json');

    // Empty/whitespace AI_ACCESS_CODE skips auth and custom GEMINI_MODEL (gemini-3.8-flash) sets thinkingLevel low
    process.env.AI_ACCESS_CODE = '   ';
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    const customFetch = vi.fn().mockResolvedValue(buildGeminiSuccessResponse(generatedCards));
    const customHandler = createGenerateCardsHandler(customFetch as unknown as typeof fetch);
    const req2 = createMockRequest({
      method: 'POST',
      body: { text: VALID_TEXT, count: 3, language: 'en' },
    });
    const mock2 = createMockResponse();
    await customHandler(req2, mock2.res);
    expect(mock2.state.statusCode).toBe(200);
    const [customUrl, customInit] = customFetch.mock.calls[0] as [string, RequestInit];
    expect(customUrl).toContain(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent'
    );
    const customParsedBody = JSON.parse(String(customInit?.body ?? '{}')) as {
      generationConfig?: { thinkingConfig?: { thinkingLevel?: string } };
    };
    expect(customParsedBody.generationConfig?.thinkingConfig).toEqual({
      thinkingLevel: 'low',
    });
  });

  it('test_returns_400_for_short_under_150_or_over_12000_char_text_or_invalid_count', async () => {
    const mockFetch = vi.fn();
    const handler = createGenerateCardsHandler(mockFetch as unknown as typeof fetch);

    const invalidPayloads = [
      { text: '', count: 5 },
      { text: 'a'.repeat(149), count: 5 },
      { text: `${' '.repeat(50)}${'a'.repeat(140)}${' '.repeat(50)}`, count: 5 },
      { text: 'a'.repeat(12001), count: 5 },
      { text: VALID_TEXT, count: 2 },
      { text: VALID_TEXT, count: 11 },
      { text: VALID_TEXT, count: 4.5 },
      { text: VALID_TEXT, count: 5, language: 'fr' },
    ];

    for (const payload of invalidPayloads) {
      const req = createMockRequest({ method: 'POST', body: payload });
      const { res, state } = createMockResponse();
      await handler(req, res);
      expect(state.statusCode).toBe(400);
    }

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('test_returns_500_when_GEMINI_API_KEY_missing', async () => {
    delete process.env.GEMINI_API_KEY;
    const mockFetch = vi.fn();
    const handler = createGenerateCardsHandler(mockFetch as unknown as typeof fetch);

    const req = createMockRequest({
      method: 'POST',
      body: { text: VALID_TEXT, count: 3, language: 'en' },
    });
    const { res, state } = createMockResponse();

    await handler(req, res);

    expect(state.statusCode).toBe(500);
    expect(mockFetch).not.toHaveBeenCalled();

    // Also verify upstream Gemini failure returns 500 without leaking API key
    process.env.GEMINI_API_KEY = 'super-secret-do-not-leak';
    const failingFetch = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(new Response('upstream error with super-secret-do-not-leak', { status: 502 }))
      );
    const failingHandler = createGenerateCardsHandler({
      fetchFn: failingFetch as unknown as typeof fetch,
      retryDelayMs: 0,
    });
    const req2 = createMockRequest({
      method: 'POST',
      body: { text: VALID_TEXT, count: 3, language: 'en' },
    });
    const mock2 = createMockResponse();
    await failingHandler(req2, mock2.res);

    expect(mock2.state.statusCode).toBe(500);
    expect(JSON.stringify(mock2.state.body)).not.toContain('super-secret-do-not-leak');
  });

  it('test_validateAndFilterGeneratedCards_drops_cards_with_missing_or_duplicate_distractors', () => {
    const raw = {
      cards: [
        // Valid card (with extra whitespace and explanation)
        {
          question: '  What is JSX?  ',
          correctAnswer: '  JavaScript XML  ',
          distractors: ['  JSON Schema  ', '  Java Syntax  ', '  JQuery Extension  '],
          explanation: '  Syntax extension for JavaScript used in React.  ',
        },
        // Empty question -> drop
        {
          question: '   ',
          correctAnswer: 'Answer',
          distractors: ['D1', 'D2', 'D3'],
        },
        // Empty correctAnswer -> drop
        {
          question: 'Question?',
          correctAnswer: '',
          distractors: ['D1', 'D2', 'D3'],
        },
        // Fewer than 3 distractors -> drop
        {
          question: 'Question 2?',
          correctAnswer: 'Correct',
          distractors: ['D1', 'D2'],
        },
        // Empty distractor leaving < 3 -> drop
        {
          question: 'Question 3?',
          correctAnswer: 'Correct',
          distractors: ['D1', '   ', 'D3'],
        },
        // Duplicate distractors (case-insensitive) -> drop
        {
          question: 'Question 4?',
          correctAnswer: 'Correct',
          distractors: ['Same', 'same ', 'Other'],
        },
        // Distractor matching correctAnswer (case-insensitive) -> drop
        {
          question: 'Question 5?',
          correctAnswer: 'React',
          distractors: ['Vue', 'Angular', ' react '],
        },
      ],
    };

    const result = validateAndFilterGeneratedCards(raw);

    expect(result.droppedCount).toBe(6);
    expect(result.cards).toEqual([
      {
        question: 'What is JSX?',
        correctAnswer: 'JavaScript XML',
        distractors: ['JSON Schema', 'Java Syntax', 'JQuery Extension'],
        explanation: 'Syntax extension for JavaScript used in React.',
      },
    ]);
  });

  it('uses gemini-3.5-flash-lite by default and surfaces upstream Gemini status and message', async () => {
    process.env.GEMINI_API_KEY = 'secret-gemini-key';
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_FALLBACK_MODEL;

    const notFoundFetch = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            error: {
              code: 404,
              status: 'NOT_FOUND',
              message: 'models/gemini-3.5-flash-lite is not found for API version v1beta',
            },
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    const notFoundHandler = createGenerateCardsHandler({
      fetchFn: notFoundFetch,
      retryDelayMs: 0,
    });
    const { res: notFoundRes, state: notFoundState } = createMockResponse();
    await notFoundHandler(
      createMockRequest({
        method: 'POST',
        body: { text: VALID_TEXT, count: 5, language: 'vi' },
      }),
      notFoundRes
    );
    expect(notFoundFetch).toHaveBeenCalledWith(
      expect.stringContaining('/models/gemini-3.5-flash-lite:generateContent'),
      expect.any(Object)
    );
    expect(notFoundState.statusCode).toBe(500);
    expect(notFoundState.body).toEqual({
      error:
        'Gemini API 404 (NOT_FOUND): models/gemini-3.5-flash-lite is not found for API version v1beta [tried: gemini-3.5-flash-lite, gemini-3.1-flash-lite, gemini-flash-lite-latest, gemma-4-31b-it, gemini-3.8-flash]',
    });

    const rateLimitHandler = createGenerateCardsHandler({
      fetchFn: vi
        .fn()
        .mockImplementation(() => Promise.resolve(new Response('Quota exceeded', { status: 429 }))),
      retryDelayMs: 0,
    });
    const { res: rateLimitRes, state: rateLimitState } = createMockResponse();
    await rateLimitHandler(
      createMockRequest({
        method: 'POST',
        body: { text: VALID_TEXT, count: 5, language: 'vi' },
      }),
      rateLimitRes
    );
    expect(rateLimitState.statusCode).toBe(500);
    expect(rateLimitState.body).toEqual({
      error:
        'Gemini API 429: Quota exceeded [tried: gemini-3.5-flash-lite, gemini-3.1-flash-lite, gemini-flash-lite-latest, gemma-4-31b-it, gemini-3.8-flash]',
    });

    const timeoutError = new Error('The operation was aborted due to timeout');
    timeoutError.name = 'TimeoutError';
    const timeoutHandler = createGenerateCardsHandler({
      fetchFn: vi.fn().mockRejectedValue(timeoutError),
      retryDelayMs: 0,
    });
    const { res: timeoutRes, state: timeoutState } = createMockResponse();
    await timeoutHandler(
      createMockRequest({
        method: 'POST',
        body: { text: VALID_TEXT, count: 5, language: 'vi' },
      }),
      timeoutRes
    );
    expect(timeoutState.statusCode).toBe(504);
    expect(timeoutState.body).toEqual({
      error:
        'AI provider request timed out. Try fewer cards or shorter text. [tried: gemini-3.5-flash-lite, gemini-3.1-flash-lite, gemini-flash-lite-latest, gemma-4-31b-it, gemini-3.8-flash]',
    });
  });

  it('appends DEFAULT_FALLBACK_GEMINI_MODELS even when GEMINI_FALLBACK_MODEL is set and recovers via second pool on 503/429', async () => {
    process.env.GEMINI_API_KEY = 'secret-gemini-key';
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

    const multiPoolFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { status: 'UNAVAILABLE', message: 'Busy' } }), {
          status: 503,
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { status: 'UNAVAILABLE', message: 'Busy' } }), {
          status: 503,
        })
      )
      .mockResolvedValueOnce(
        buildGeminiSuccessResponse([
          {
            question: 'What is HTTP?',
            correctAnswer: 'Hypertext Transfer Protocol',
            distractors: ['HTML Transport', 'Host Terminal', 'Hyperlink Text'],
          },
          {
            question: 'What is GET?',
            correctAnswer: 'Retrieves data',
            distractors: ['Deletes data', 'Creates user', 'Closes socket'],
          },
          {
            question: 'What is 200?',
            correctAnswer: 'OK status',
            distractors: ['Not Found', 'Server Error', 'Unauthorized'],
          },
        ])
      );

    const handler = createGenerateCardsHandler({
      fetchFn: multiPoolFetch,
      retryDelayMs: 0,
    });
    const { res, state } = createMockResponse();
    await handler(
      createMockRequest({
        method: 'POST',
        body: { text: VALID_TEXT, count: 3, language: 'en' },
      }),
      res
    );

    expect(multiPoolFetch).toHaveBeenCalledTimes(3);
    expect(multiPoolFetch.mock.calls[0]?.[0]).toContain('/models/gemini-3.8-flash:generateContent');
    expect(multiPoolFetch.mock.calls[1]?.[0]).toContain(
      '/models/gemini-3.5-flash-lite:generateContent'
    );
    expect(multiPoolFetch.mock.calls[2]?.[0]).toContain(
      '/models/gemini-3.1-flash-lite:generateContent'
    );
    expect(state.statusCode).toBe(200);
    expect((state.body as { cards: unknown[] }).cards).toHaveLength(3);
  });

  it('falls back to gemini-3.1-flash-lite when primary model times out', async () => {
    process.env.GEMINI_API_KEY = 'secret-gemini-key';
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_FALLBACK_MODEL;

    const timeoutError = new Error('The operation was aborted due to timeout');
    timeoutError.name = 'TimeoutError';

    const timeoutThenSuccessFetch = vi
      .fn()
      .mockRejectedValueOnce(timeoutError)
      .mockResolvedValueOnce(
        buildGeminiSuccessResponse([
          {
            question: 'What is HTTP?',
            correctAnswer: 'Hypertext Transfer Protocol',
            distractors: ['HTML Transport', 'Host Terminal', 'Hyperlink Text'],
          },
          {
            question: 'What is GET?',
            correctAnswer: 'Retrieves data',
            distractors: ['Deletes data', 'Creates user', 'Closes socket'],
          },
          {
            question: 'What is 200?',
            correctAnswer: 'OK status',
            distractors: ['Not Found', 'Server Error', 'Unauthorized'],
          },
        ])
      );

    const handler = createGenerateCardsHandler({
      fetchFn: timeoutThenSuccessFetch,
      retryDelayMs: 0,
    });
    const { res, state } = createMockResponse();
    await handler(
      createMockRequest({
        method: 'POST',
        body: { text: VALID_TEXT, count: 3, language: 'en' },
      }),
      res
    );

    expect(timeoutThenSuccessFetch).toHaveBeenCalledTimes(2);
    expect(timeoutThenSuccessFetch.mock.calls[0]?.[0]).toContain(
      '/models/gemini-3.5-flash-lite:generateContent'
    );
    expect(timeoutThenSuccessFetch.mock.calls[1]?.[0]).toContain(
      '/models/gemini-3.1-flash-lite:generateContent'
    );
    expect(state.statusCode).toBe(200);
    expect((state.body as { cards: unknown[] }).cards).toHaveLength(3);
  });

  it('falls back to gemini-3.1-flash-lite when primary model returns 503 UNAVAILABLE', async () => {
    process.env.GEMINI_API_KEY = 'secret-gemini-key';
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    delete process.env.GEMINI_FALLBACK_MODEL;

    const fallbackFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 503,
              status: 'UNAVAILABLE',
              message: 'This model is currently experiencing high demand.',
            },
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        buildGeminiSuccessResponse([
          {
            question: 'What is HTTP?',
            correctAnswer: 'Hypertext Transfer Protocol',
            distractors: ['HTML Transport', 'Host Terminal', 'Hyperlink Text'],
            explanation: 'Application-layer protocol.',
          },
          {
            question: 'What is GET?',
            correctAnswer: 'Retrieves data',
            distractors: ['Deletes data', 'Creates user', 'Closes socket'],
          },
          {
            question: 'What is 200?',
            correctAnswer: 'OK status',
            distractors: ['Not Found', 'Server Error', 'Unauthorized'],
          },
        ])
      );

    const handler = createGenerateCardsHandler({
      fetchFn: fallbackFetch,
      retryDelayMs: 0,
    });
    const { res, state } = createMockResponse();
    await handler(
      createMockRequest({
        method: 'POST',
        body: { text: VALID_TEXT, count: 3, language: 'en' },
      }),
      res
    );

    expect(fallbackFetch).toHaveBeenCalledTimes(2);
    expect(fallbackFetch.mock.calls[0]?.[0]).toContain('/models/gemini-3.8-flash:generateContent');
    expect(fallbackFetch.mock.calls[1]?.[0]).toContain(
      '/models/gemini-3.1-flash-lite:generateContent'
    );
    expect(state.statusCode).toBe(200);
    expect((state.body as { cards: unknown[] }).cards).toHaveLength(3);
  });
});
