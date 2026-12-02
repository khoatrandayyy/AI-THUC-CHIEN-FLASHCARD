import { useCallback, useEffect, useRef, useState } from 'react';
import { AiGeneratorView } from './modules/ai-generator/AiGeneratorView';
import { ReportView } from './modules/analytics/ReportView';
import { DeckDetailView } from './modules/decks/DeckDetailView';
import { DeckListView } from './modules/decks/DeckListView';
import { FlashcardView } from './modules/study/FlashcardView';
import { QuizView } from './modules/study/QuizView';
import {
  getDeck,
  listAllCards,
  listCardsByDeck,
} from './shared/storage/db';
import { ensureSeededOnce } from './shared/storage/seed';
import type { Card, StudyMode } from './shared/types';

type AppRoute =
  | { page: 'decks' }
  | { page: 'deck-detail'; deckId: string }
  | { page: 'ai'; initialDeckId?: string }
  | { page: 'report' }
  | {
      page: 'study';
      scope: 'deck';
      deckId: string;
      mode: StudyMode;
      reviewOnly: boolean;
    }
  | {
      page: 'study';
      scope: 'all-wrong';
      mode: StudyMode;
      reviewOnly: true;
    };

interface ActiveStudySession {
  deckId: string | null;
  deckTitle: string;
  mode: StudyMode;
  cards: Card[];
  isReviewMode: boolean;
}

const ALL_WRONG_TITLE = 'Tất cả câu sai';

async function fetchStudySession(
  studyRoute: Extract<AppRoute, { page: 'study' }>
): Promise<ActiveStudySession> {
  if (studyRoute.scope === 'all-wrong') {
    const allCards = await listAllCards();
    const wrongCards = allCards.filter((card) => card.needsReview === true);
    return {
      deckId: null,
      deckTitle: ALL_WRONG_TITLE,
      mode: studyRoute.mode,
      cards: wrongCards,
      isReviewMode: true,
    };
  }

  const [deck, cards] = await Promise.all([
    getDeck(studyRoute.deckId),
    listCardsByDeck(studyRoute.deckId),
  ]);
  const targetCards = studyRoute.reviewOnly
    ? cards.filter((card) => card.needsReview === true)
    : cards;

  return {
    deckId: studyRoute.deckId,
    deckTitle: deck?.title ?? 'Bộ thẻ',
    mode: studyRoute.mode,
    cards: targetCards,
    isReviewMode: studyRoute.reviewOnly,
  };
}

function parseStudyMode(segment: string | undefined): StudyMode {
  return segment === 'flashcard' ? 'flashcard' : 'quiz';
}

function parseHashRoute(rawHash: string): AppRoute {
  const cleaned = rawHash.replace(/^#/, '');
  const [pathPart, queryPart = ''] = cleaned.split('?');
  const segments = pathPart.split('/').filter(Boolean);

  if (segments.length === 0 || segments[0] === 'decks') {
    if (segments.length >= 2) {
      return { page: 'deck-detail', deckId: decodeURIComponent(segments[1]) };
    }
    return { page: 'decks' };
  }

  if (segments[0] === 'ai') {
    const params = new URLSearchParams(queryPart);
    const deckId = params.get('deckId') ?? undefined;
    return { page: 'ai', initialDeckId: deckId };
  }

  if (segments[0] === 'report') {
    return { page: 'report' };
  }

  if (segments[0] === 'study') {
    if (segments[1] === 'review-wrong') {
      return {
        page: 'study',
        scope: 'all-wrong',
        mode: parseStudyMode(segments[2]),
        reviewOnly: true,
      };
    }
    if (segments[1] === 'deck' && segments[2]) {
      return {
        page: 'study',
        scope: 'deck',
        deckId: decodeURIComponent(segments[2]),
        mode: parseStudyMode(segments[3]),
        reviewOnly: segments[4] === 'review',
      };
    }
  }

  return { page: 'decks' };
}

function buildHashForRoute(route: AppRoute): string {
  switch (route.page) {
    case 'decks':
      return '#/decks';
    case 'deck-detail':
      return `#/decks/${encodeURIComponent(route.deckId)}`;
    case 'ai':
      return route.initialDeckId
        ? `#/ai?deckId=${encodeURIComponent(route.initialDeckId)}`
        : '#/ai';
    case 'report':
      return '#/report';
    case 'study':
      if (route.scope === 'all-wrong') {
        return `#/study/review-wrong/${route.mode}`;
      }
      return `#/study/deck/${encodeURIComponent(route.deckId)}/${route.mode}${
        route.reviewOnly ? '/review' : ''
      }`;
  }
}

/**
 * Root application shell managing IndexedDB one-time seeding, hash routing,
 * top-level navigation, and cross-module study sessions.
 */
export default function App() {
  const [isInitializing, setIsInitializing] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [route, setRoute] = useState<AppRoute>(() =>
    parseHashRoute(window.location.hash)
  );
  const [studySession, setStudySession] = useState<ActiveStudySession | null>(
    null
  );
  const [studySessionKey, setStudySessionKey] = useState(0);
  const [isLoadingStudy, setIsLoadingStudy] = useState(false);
  const [studyError, setStudyError] = useState<string | null>(null);

  const returnHashRef = useRef<string>('#/decks');
  const skipNextStudyHashLoadRef = useRef<string | null>(null);

  const navigateToHash = useCallback((nextHash: string) => {
    if (window.location.hash === nextHash) {
      setRoute(parseHashRoute(nextHash));
      return;
    }
    window.location.hash = nextHash;
  }, []);

  const loadStudySessionFromRoute = useCallback(
    async (studyRoute: Extract<AppRoute, { page: 'study' }>) => {
      setIsLoadingStudy(true);
      setStudyError(null);
      setStudySession(null);
      try {
        const session = await fetchStudySession(studyRoute);
        setStudySession(session);
        setStudySessionKey((prev) => prev + 1);
      } catch (err) {
        setStudySession(null);
        setStudyError(
          err instanceof Error && err.message
            ? err.message
            : 'Không thể tải dữ liệu phiên học từ IndexedDB.'
        );
      } finally {
        setIsLoadingStudy(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    void ensureSeededOnce()
      .then(async () => {
        if (!active) {
          return;
        }
        const initialRoute = parseHashRoute(window.location.hash);
        setRoute(initialRoute);
        if (initialRoute.page === 'study') {
          await loadStudySessionFromRoute(initialRoute);
        }
      })
      .catch((err) => {
        if (!active) {
          return;
        }
        setInitError(
          err instanceof Error
            ? err.message
            : 'Không thể khởi tạo cơ sở dữ liệu IndexedDB.'
        );
      })
      .finally(() => {
        if (active) {
          setIsInitializing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [loadStudySessionFromRoute]);

  useEffect(() => {
    const handleHashChange = () => {
      const nextHash = window.location.hash || '#/decks';
      const parsed = parseHashRoute(nextHash);
      setRoute(parsed);

      if (parsed.page !== 'study') {
        skipNextStudyHashLoadRef.current = null;
        setStudySession(null);
        setStudyError(null);
        return;
      }

      if (skipNextStudyHashLoadRef.current === nextHash) {
        skipNextStudyHashLoadRef.current = null;
        return;
      }

      void loadStudySessionFromRoute(parsed);
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, [loadStudySessionFromRoute]);

  const startStudySession = async (
    studyRoute: Extract<AppRoute, { page: 'study' }>
  ) => {
    const targetHash = buildHashForRoute(studyRoute);
    const shouldUpdateHash = window.location.hash !== targetHash;
    if (shouldUpdateHash) {
      skipNextStudyHashLoadRef.current = targetHash;
    }

    setStudyError(null);
    setStudySession(null);
    setIsLoadingStudy(true);
    setRoute(studyRoute);
    if (shouldUpdateHash) {
      window.location.hash = targetHash;
    }

    try {
      const session = await fetchStudySession(studyRoute);
      setStudySession(session);
      setStudySessionKey((prev) => prev + 1);
    } catch (err) {
      setStudySession(null);
      setStudyError(
        err instanceof Error && err.message
          ? err.message
          : 'Không thể tải dữ liệu phiên học từ IndexedDB.'
      );
    } finally {
      setIsLoadingStudy(false);
    }
  };

  const handleStartDeckStudy = async (
    deckId: string,
    mode: StudyMode,
    reviewOnly: boolean
  ) => {
    const currentRoute = parseHashRoute(window.location.hash);
    if (currentRoute.page !== 'study') {
      returnHashRef.current = buildHashForRoute(currentRoute);
    }

    await startStudySession({
      page: 'study',
      scope: 'deck',
      deckId,
      mode,
      reviewOnly,
    });
  };

  const handleStartReviewAllWrong = async (mode: StudyMode) => {
    returnHashRef.current = '#/report';

    await startStudySession({
      page: 'study',
      scope: 'all-wrong',
      mode,
      reviewOnly: true,
    });
  };

  const handleRetryWrongCards = (wrongCards: Card[]) => {
    setStudySession((prev) => {
      if (!prev) {
        return prev;
      }
      return {
        ...prev,
        mode: 'quiz',
        cards: wrongCards,
        isReviewMode: true,
      };
    });
    setStudySessionKey((prev) => prev + 1);
  };

  const handleExitStudy = () => {
    setStudySession(null);
    setStudyError(null);
    navigateToHash(returnHashRef.current || '#/decks');
  };

  const handleOpenDeck = (deckId: string) => {
    navigateToHash(buildHashForRoute({ page: 'deck-detail', deckId }));
  };

  const handleOpenAiForDeck = (deckId?: string) => {
    const currentRoute = parseHashRoute(window.location.hash);
    if (currentRoute.page !== 'study' && currentRoute.page !== 'ai') {
      returnHashRef.current = buildHashForRoute(currentRoute);
    }
    navigateToHash(buildHashForRoute({ page: 'ai', initialDeckId: deckId }));
  };

  if (isInitializing) {
    return (
      <div className="min-h-screen bg-slate-50">
        <main className="mx-auto max-w-5xl px-4 py-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-xl font-bold text-slate-900">Flashcard MVP</h1>
            <p className="mt-2 text-sm text-slate-600">
              Đang khởi tạo dữ liệu học tập trong IndexedDB...
            </p>
          </div>
        </main>
      </div>
    );
  }

  if (initError) {
    return (
      <div className="min-h-screen bg-slate-50">
        <main className="mx-auto max-w-5xl px-4 py-12">
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700"
          >
            {initError}
          </div>
        </main>
      </div>
    );
  }

  const activeNav: 'decks' | 'ai' | 'report' | null =
    route.page === 'decks' || route.page === 'deck-detail'
      ? 'decks'
      : route.page === 'ai'
        ? 'ai'
        : route.page === 'report'
          ? 'report'
          : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => navigateToHash('#/decks')}
            className="flex items-center gap-2 text-left"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
              FC
            </span>
            <div>
              <span className="block text-base font-bold text-slate-900">
                Flashcard MVP
              </span>
              <span className="block text-xs text-slate-500">
                Ôn tập trắc nghiệm &amp; Trợ lý AI
              </span>
            </div>
          </button>

          <nav aria-label="Điều hướng chính" className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigateToHash('#/decks')}
              className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
                activeNav === 'decks'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Bộ thẻ
            </button>
            <button
              type="button"
              onClick={() => handleOpenAiForDeck()}
              className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
                activeNav === 'ai'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Trợ lý AI
            </button>
            <button
              type="button"
              onClick={() => navigateToHash('#/report')}
              className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
                activeNav === 'report'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Báo cáo &amp; Ôn sai
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
        {route.page === 'decks' && (
          <DeckListView
            onOpenDeck={handleOpenDeck}
            onStartStudy={(deckId, mode, reviewOnly) => {
              void handleStartDeckStudy(deckId, mode, reviewOnly);
            }}
            onOpenAiForDeck={handleOpenAiForDeck}
          />
        )}

        {route.page === 'deck-detail' && (
          <DeckDetailView
            deckId={route.deckId}
            onBack={() => navigateToHash('#/decks')}
            onStartStudy={(deckId, mode, reviewOnly) => {
              void handleStartDeckStudy(deckId, mode, reviewOnly);
            }}
            onOpenAiForDeck={(deckId) => handleOpenAiForDeck(deckId)}
          />
        )}

        {route.page === 'ai' && (
          <AiGeneratorView
            initialDeckId={route.initialDeckId}
            onSavedToDeck={handleOpenDeck}
            onCancel={() => navigateToHash(returnHashRef.current || '#/decks')}
          />
        )}

        {route.page === 'report' && (
          <ReportView
            onStartReviewAllWrong={(mode) => {
              void handleStartReviewAllWrong(mode);
            }}
            onOpenDeck={handleOpenDeck}
          />
        )}

        {route.page === 'study' && (
          <>
            {studyError ? (
              <div
                role="alert"
                className="space-y-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700"
              >
                <p>{studyError}</p>
                <button
                  type="button"
                  onClick={handleExitStudy}
                  className="rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
                >
                  Quay lại
                </button>
              </div>
            ) : isLoadingStudy || !studySession ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Đang chuẩn bị phiên học...
              </div>
            ) : studySession.mode === 'flashcard' ? (
              <FlashcardView
                key={studySessionKey}
                cards={studySession.cards}
                title={studySession.deckTitle}
                isReviewMode={studySession.isReviewMode}
                onCardUpdated={() => {}}
                onExit={handleExitStudy}
              />
            ) : (
              <QuizView
                key={studySessionKey}
                deckId={studySession.deckId}
                deckTitle={studySession.deckTitle}
                cards={studySession.cards}
                isReviewMode={studySession.isReviewMode}
                onFinishSession={() => {}}
                onRetryWrongCards={handleRetryWrongCards}
                onExit={handleExitStudy}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
