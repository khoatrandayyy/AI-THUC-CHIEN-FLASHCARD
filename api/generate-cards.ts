import type { VercelApiHandler, VercelRequest, VercelResponse } from '@vercel/node';
import type { DraftCard } from '../src/shared/types';

export type SupportedLanguage = 'vi' | 'en';

export interface GenerateCardsRequestBody {
  text: string;
  count: number;
  language: SupportedLanguage;
}

export interface GenerateCardsSuccessResponse {
  cards: DraftCard[];
  droppedCount: number;
}

export interface CreateGenerateCardsHandlerOptions {
  fetchFn?: typeof fetch;
  retryDelayMs?: number;
}

const MIN_TEXT_TRIMMED_LENGTH = 150;
const MAX_TEXT_RAW_LENGTH = 12000;
const MIN_CARD_COUNT = 3;
const MAX_CARD_COUNT = 10;
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_FALLBACK_GEMINI_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemma-4-31b-it',
  'gemini-3.8-flash',
];
const DEFAULT_RETRY_DELAY_MS = 350;
const DEFAULT_SECOND_WAVE_DELAY_MS = 1200;

function isRetryableUpstreamStatus(status: number): boolean {
  return (
    status === 404 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

function getRequestTimeoutMs(): number {
  const configured = Number(process.env.GEMINI_TIMEOUT_MS);
  if (Number.isFinite(configured) && configured >= 5000 && configured <= 60000) {
    return Math.floor(configured);
  }
  return 14000;
}

function getThinkingConfigForModel(model: string): Record<string, unknown> | undefined {
  if (model.startsWith('gemini-3.8')) {
    return { thinkingConfig: { thinkingLevel: 'low' } };
  }
  if (model.startsWith('gemini-2.5')) {
    return { thinkingConfig: { thinkingBudget: 0 } };
  }
  return undefined;
}

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiGenerateContent(
  fetchFn: typeof fetch,
  model: string,
  apiKey: string,
  prompt: string
): Promise<Response> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const timeoutSignal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(getRequestTimeoutMs())
      : undefined;
  const thinkingConfig = getThinkingConfigForModel(model);

  return fetchFn(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    ...(timeoutSignal ? { signal: timeoutSignal } : {}),
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            cards: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  question: { type: 'STRING' },
                  correctAnswer: { type: 'STRING' },
                  distractors: {
                    type: 'ARRAY',
                    items: { type: 'STRING' },
                  },
                  explanation: { type: 'STRING' },
                },
                required: ['question', 'correctAnswer', 'distractors'],
              },
            },
          },
          required: ['cards'],
        },
        temperature: 0.4,
        ...(thinkingConfig ?? {}),
      },
    }),
  });
}

async function extractGeminiErrorDetail(
  response: Response,
  apiKey: string
): Promise<string> {
  const redact = (value: string): string =>
    apiKey ? value.split(apiKey).join('[REDACTED]') : value;

  let rawText = '';
  try {
    rawText = await response.text();
  } catch {
    rawText = '';
  }

  let statusTag = '';
  let detail = '';

  if (rawText.trim().length > 0) {
    try {
      const parsed = JSON.parse(rawText) as {
        error?: { status?: unknown; message?: unknown };
      };
      if (parsed && typeof parsed.error === 'object' && parsed.error !== null) {
        if (typeof parsed.error.status === 'string' && parsed.error.status.trim()) {
          statusTag = ` (${parsed.error.status.trim()})`;
        }
        if (typeof parsed.error.message === 'string' && parsed.error.message.trim()) {
          detail = parsed.error.message.trim();
        }
      }
    } catch {
      detail = rawText.trim();
    }
  }

  const safeDetail = redact(detail).slice(0, 240);
  if (safeDetail.length > 0) {
    return `Gemini API ${response.status}${statusTag}: ${safeDetail}`;
  }
  return `Gemini API ${response.status}${statusTag}: Upstream request failed.`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getHeaderValue(
  headers: VercelRequest['headers'] | undefined,
  headerName: string
): string | undefined {
  if (!headers) {
    return undefined;
  }
  const value = headers[headerName.toLowerCase()] ?? headers[headerName];
  if (Array.isArray(value)) {
    return value[0];
  }
  return typeof value === 'string' ? value : undefined;
}

function normalizeGeneratedCard(rawCard: unknown): DraftCard | null {
  if (!isPlainObject(rawCard)) {
    return null;
  }

  if (typeof rawCard.question !== 'string' || typeof rawCard.correctAnswer !== 'string') {
    return null;
  }

  const question = rawCard.question.trim();
  const correctAnswer = rawCard.correctAnswer.trim();
  if (question.length === 0 || correctAnswer.length === 0) {
    return null;
  }

  if (!Array.isArray(rawCard.distractors)) {
    return null;
  }

  const normalizedCorrect = correctAnswer.toLowerCase();
  const uniqueDistractors: string[] = [];
  const seenDistractors = new Set<string>();

  for (const rawDistractor of rawCard.distractors) {
    if (typeof rawDistractor !== 'string') {
      continue;
    }
    const trimmed = rawDistractor.trim();
    if (trimmed.length === 0) {
      continue;
    }
    const normalized = trimmed.toLowerCase();
    if (normalized === normalizedCorrect) {
      return null;
    }
    if (!seenDistractors.has(normalized)) {
      seenDistractors.add(normalized);
      uniqueDistractors.push(trimmed);
    }
  }

  if (uniqueDistractors.length < 3) {
    return null;
  }

  const card: DraftCard = {
    question,
    correctAnswer,
    distractors: [uniqueDistractors[0], uniqueDistractors[1], uniqueDistractors[2]],
  };

  if (typeof rawCard.explanation === 'string' && rawCard.explanation.trim().length > 0) {
    card.explanation = rawCard.explanation.trim();
  }

  return card;
}

/**
 * Validates and filters raw AI-generated card payloads, dropping malformed cards
 * or cards lacking 3 distinct non-empty distractors that differ from correctAnswer.
 */
export function validateAndFilterGeneratedCards(raw: unknown): GenerateCardsSuccessResponse {
  const rawList = Array.isArray(raw)
    ? raw
    : isPlainObject(raw) && Array.isArray(raw.cards)
      ? raw.cards
      : null;

  if (!rawList) {
    return { cards: [], droppedCount: 0 };
  }

  const cards: DraftCard[] = [];
  let droppedCount = 0;

  for (const item of rawList) {
    const normalized = normalizeGeneratedCard(item);
    if (normalized) {
      cards.push(normalized);
    } else {
      droppedCount += 1;
    }
  }

  return { cards, droppedCount };
}

function parseAndValidateRequestBody(
  rawBody: unknown
): { ok: true; data: GenerateCardsRequestBody } | { ok: false; error: string } {
  let parsedBody: unknown = rawBody;
  if (typeof rawBody === 'string') {
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      return { ok: false, error: 'Request body must be valid JSON.' };
    }
  }

  if (!isPlainObject(parsedBody)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const { text, count, language } = parsedBody;

  if (typeof text !== 'string') {
    return { ok: false, error: 'Field "text" must be a string.' };
  }

  if (text.trim().length < MIN_TEXT_TRIMMED_LENGTH) {
    return {
      ok: false,
      error: `Text must contain at least ${MIN_TEXT_TRIMMED_LENGTH} non-whitespace characters.`,
    };
  }

  if (text.length > MAX_TEXT_RAW_LENGTH) {
    return {
      ok: false,
      error: `Text must not exceed ${MAX_TEXT_RAW_LENGTH} characters.`,
    };
  }

  if (
    typeof count !== 'number' ||
    !Number.isInteger(count) ||
    count < MIN_CARD_COUNT ||
    count > MAX_CARD_COUNT
  ) {
    return {
      ok: false,
      error: `Field "count" must be an integer between ${MIN_CARD_COUNT} and ${MAX_CARD_COUNT}.`,
    };
  }

  const resolvedLanguage: unknown = language === undefined ? 'vi' : language;
  if (resolvedLanguage !== 'vi' && resolvedLanguage !== 'en') {
    return {
      ok: false,
      error: 'Field "language" must be either "vi" or "en".',
    };
  }

  return {
    ok: true,
    data: {
      text: text.trim(),
      count,
      language: resolvedLanguage,
    },
  };
}

function buildGeminiPrompt(text: string, count: number, language: SupportedLanguage): string {
  const languageLabel = language === 'en' ? 'English' : 'Vietnamese';

  return [
    `Generate up to ${count} multiple-choice study flashcards in ${languageLabel} based strictly on the provided study material.`,
    'Requirements for every card:',
    '- "question": clear, self-contained question testing an important concept from the text.',
    '- "correctAnswer": accurate, concise correct answer.',
    '- "distractors": array of EXACTLY 3 plausible but incorrect answers, distinct from each other and not equal to "correctAnswer".',
    '- "explanation": brief explanation (1-2 sentences) clarifying why the answer is correct.',
    'Return valid JSON matching: { "cards": [{ "question": string, "correctAnswer": string, "distractors": [string, string, string], "explanation": string }] }.',
    '',
    'Study material:',
    text,
  ].join('\n');
}

function extractGeminiJsonText(payload: unknown): string | null {
  if (!isPlainObject(payload) || !Array.isArray(payload.candidates)) {
    return null;
  }

  const firstCandidate = payload.candidates[0];
  if (!isPlainObject(firstCandidate) || !isPlainObject(firstCandidate.content)) {
    return null;
  }

  const parts = firstCandidate.content.parts;
  if (!Array.isArray(parts)) {
    return null;
  }

  const combined = parts
    .map((part) => (isPlainObject(part) && typeof part.text === 'string' ? part.text : ''))
    .join('')
    .trim();

  if (combined.length === 0) {
    return null;
  }

  // Strip optional markdown code fences if present around JSON output.
  return combined.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
}

/**
 * Creates the Vercel Serverless Function handler for `POST /api/generate-cards`
 * with injectable `fetchFn` for deterministic unit testing.
 */
export function createGenerateCardsHandler(
  fetchFnOrOptions?: typeof fetch | CreateGenerateCardsHandlerOptions
): VercelApiHandler {
  const resolvedFetch: typeof fetch =
    typeof fetchFnOrOptions === 'function'
      ? fetchFnOrOptions
      : (fetchFnOrOptions?.fetchFn ?? globalThis.fetch);
  const retryDelayMs =
    typeof fetchFnOrOptions === 'object' &&
    fetchFnOrOptions !== null &&
    typeof fetchFnOrOptions.retryDelayMs === 'number'
      ? fetchFnOrOptions.retryDelayMs
      : DEFAULT_RETRY_DELAY_MS;

  return async (req: VercelRequest, res: VercelResponse): Promise<void> => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed. Use POST.' });
      return;
    }

    const configuredAccessCode = process.env.AI_ACCESS_CODE?.trim();
    if (configuredAccessCode) {
      const providedAccessCode = getHeaderValue(req.headers, 'x-access-code')?.trim();
      if (!providedAccessCode || providedAccessCode !== configuredAccessCode) {
        res.status(401).json({ error: 'Invalid or missing access code.' });
        return;
      }
    }

    const validated = parseAndValidateRequestBody(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({ error: 'AI service is not configured on the server.' });
      return;
    }

    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
    const customFallbacks = (process.env.GEMINI_FALLBACK_MODEL ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const candidateModels = [
      model,
      ...customFallbacks,
      ...DEFAULT_FALLBACK_GEMINI_MODELS,
    ].filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

    const prompt = buildGeminiPrompt(
      validated.data.text,
      validated.data.count,
      validated.data.language
    );

    const secondWaveDelayMs = retryDelayMs === 0 ? 0 : DEFAULT_SECOND_WAVE_DELAY_MS;
    const triedModels: string[] = [];

    interface PassOutcome {
      ok: boolean;
      response: Response | null;
      timedOut: boolean;
      networkError: boolean;
    }

    const runPass = async (modelsToTry: string[]): Promise<PassOutcome> => {
      let lastResponse: Response | null = null;
      let timedOut = false;

      for (let i = 0; i < modelsToTry.length; i += 1) {
        const currentModel = modelsToTry[i];
        if (!triedModels.includes(currentModel)) {
          triedModels.push(currentModel);
        }
        timedOut = false;

        try {
          lastResponse = await callGeminiGenerateContent(
            resolvedFetch,
            currentModel,
            apiKey,
            prompt
          );
        } catch (error) {
          lastResponse = null;
          const errorName =
            typeof error === 'object' && error !== null && 'name' in error
              ? String((error as { name: unknown }).name)
              : '';
          if (errorName === 'TimeoutError' || errorName === 'AbortError') {
            timedOut = true;
            if (i < modelsToTry.length - 1) {
              await sleepMs(retryDelayMs);
              continue;
            }
            return { ok: false, response: null, timedOut: true, networkError: false };
          }
          return { ok: false, response: null, timedOut: false, networkError: true };
        }

        if (lastResponse.ok) {
          return { ok: true, response: lastResponse, timedOut: false, networkError: false };
        }
        const canRetryNextModel =
          i < modelsToTry.length - 1 && isRetryableUpstreamStatus(lastResponse.status);
        if (!canRetryNextModel) {
          return { ok: false, response: lastResponse, timedOut: false, networkError: false };
        }
        await sleepMs(retryDelayMs);
      }

      return { ok: false, response: lastResponse, timedOut, networkError: false };
    };

    let outcome = await runPass(candidateModels);
    const shouldRunSecondWave =
      !outcome.ok &&
      !outcome.networkError &&
      (outcome.timedOut ||
        outcome.response?.status === 503 ||
        outcome.response?.status === 429);

    if (shouldRunSecondWave) {
      await sleepMs(secondWaveDelayMs);
      outcome = await runPass(candidateModels.slice(0, 2));
    }

    const triedSuffix = triedModels.length > 1 ? ` [tried: ${triedModels.join(', ')}]` : '';

    if (outcome.timedOut) {
      res.status(504).json({
        error: `AI provider request timed out. Try fewer cards or shorter text.${triedSuffix}`,
      });
      return;
    }

    if (outcome.networkError) {
      res.status(500).json({ error: 'Failed to contact AI provider.' });
      return;
    }

    const geminiResponse = outcome.response;
    if (!geminiResponse || !geminiResponse.ok) {
      const detail = geminiResponse
        ? await extractGeminiErrorDetail(geminiResponse, apiKey)
        : 'AI provider returned no response.';
      const outStatus = geminiResponse?.status === 503 ? 503 : 500;
      res.status(outStatus).json({ error: `${detail}${triedSuffix}` });
      return;
    }

    let geminiPayload: unknown;
    try {
      geminiPayload = await geminiResponse.json();
    } catch {
      res.status(500).json({ error: 'AI provider returned an unreadable response.' });
      return;
    }

    const rawJsonText = extractGeminiJsonText(geminiPayload);
    if (!rawJsonText) {
      res.status(500).json({ error: 'AI provider returned an empty response.' });
      return;
    }

    let parsedCardsPayload: unknown;
    try {
      parsedCardsPayload = JSON.parse(rawJsonText);
    } catch {
      res.status(500).json({ error: 'AI provider returned invalid JSON.' });
      return;
    }

    const filtered = validateAndFilterGeneratedCards(parsedCardsPayload);
    const cards = filtered.cards.slice(0, validated.data.count);

    res.status(200).json({
      cards,
      droppedCount: filtered.droppedCount,
    });
  };
}

export default createGenerateCardsHandler();
