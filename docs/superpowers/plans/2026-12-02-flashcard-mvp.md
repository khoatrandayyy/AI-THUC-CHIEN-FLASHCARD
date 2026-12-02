# Flashcard MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xây dựng hoàn chỉnh ứng dụng web Flashcard ôn tập cho sinh viên gồm 5 module độc lập (`Quản lý bộ thẻ + Storage`, `Lật thẻ + Quiz`, `Trợ lý AI tạo thẻ`, `Báo cáo & Ôn câu sai`, `Nghiệm thu & Deploy`) trên nền persistence thật bằng IndexedDB và 1 Serverless Function bảo mật API key.

**Architecture:** Ứng dụng SPA Vite + React (TypeScript) chạy hoàn toàn ở trình duyệt, tổ chức theo module dưới `src/modules/` và `src/shared/storage/`. Toàn bộ dữ liệu học tập (`decks`, `cards`, `quizSessions`, `meta`) được lưu trực tiếp trong **IndexedDB** qua `idb` — nghiêm cấm thay thế persistence thật bằng dữ liệu mẫu tĩnh hay `localStorage`. Tính năng đọc PDF tải lười `pdfjs-dist` tại trình duyệt, còn sinh thẻ AI đi qua duy nhất endpoint `POST /api/generate-cards` trên Vercel Serverless Function.

**Tech Stack:** Vite, React 18, TypeScript, Tailwind CSS, Hash routing (`App.tsx`), `idb`, `pdfjs-dist`, Vitest + React Testing Library + `fake-indexeddb`, `@vercel/node`, Gemini API (`gemini-2.5-flash` qua `GEMINI_MODEL`).

**Spec:** [2026-12-02-flashcard-mvp-design.md](file:///d:/Flashcard/docs/superpowers/specs/2026-12-02-flashcard-mvp-design.md)

---

## Global Constraints

- **Persistence thật 100%:** Toàn bộ `Deck`, `Card`, `QuizSession` và cờ `seeded` phải đọc/ghi vào IndexedDB thật qua `idb`. Tuyệt đối không dùng `localStorage`, mảng RAM cứng hay dữ liệu mock để giả lập persistence cho nghiệp vụ chính (`localStorage`/`sessionStorage` chỉ được phép lưu tạm chuỗi `AI_ACCESS_CODE` tiện ích nhập liệu nếu bật bảo vệ API).
- **Cấu trúc thẻ bắt buộc:** Mọi `Card` phải có đủ `question`, `correctAnswer`, đủ 3 `distractors` khác rỗng và không trùng `correctAnswer`, cùng `explanation?: string`.
- **Giới hạn kiến trúc server:** Không dựng backend/database server; chỉ có đúng 1 Serverless Function `POST /api/generate-cards` giữ `GEMINI_API_KEY`, `GEMINI_MODEL` (mặc định `gemini-2.5-flash`) và biến tùy chọn `AI_ACCESS_CODE`.
- **Ngưỡng an toàn đầu vào PDF & AI:** Kiểm tra file `.pdf` phía trình duyệt tối đa `10 MB`, trích tối đa `30` trang đầu; text gửi lên `/api/generate-cards` tối thiểu `150` ký tự và tối đa `12.000` ký tự; số thẻ yêu cầu từ `3` đến `10` (mặc định `5`). Nếu văn bản `>= 150` ký tự nhưng AI sinh ít hơn số lượng yêu cầu thì vẫn trả về các thẻ hợp lệ và hiển thị thông báo rõ.
- **Quy tắc ghi nhận & thoát câu sai:** Quiz chọn sai hoặc Lật thẻ bấm "Chưa nhớ" đều tăng `wrongCount += 1` và bật `needsReview = true`. Trong chế độ Ôn câu sai, làm đúng (Quiz) hoặc bấm "Đã nhớ" (Lật thẻ) 1 lần sẽ tắt `needsReview = false` và giữ nguyên `wrongCount`.

---

## Review Focus

1. **Import `.json` lỗi hoặc trùng tên:** File thiếu đủ 3 `distractors`, sai `schemaVersion`, hoặc trùng tên bộ thẻ đang có -> phải từ chối file lỗi mà không làm mất dữ liệu IndexedDB cũ, và thêm hậu tố `(Imported)` khi trùng tên. *(Kiểm tra ở Task 1 & Task 2)*
2. **Xóa sạch bộ thẻ sau khi seed:** Người dùng xóa hết cả 2 bộ thẻ mẫu rồi tải lại trang (`F5`) -> app không được tự seed lại vì cờ `seeded: true` vẫn tồn tại trong IndexedDB `meta`. *(Kiểm tra ở Task 1)*
3. **PDF scan hoặc quá lớn:** File `.pdf` dạng ảnh scan (text rỗng) hoặc `> 10 MB` / `> 30` trang -> báo lỗi rõ ràng ở UI, không treo tab và không gọi `/api/generate-cards` với chuỗi rỗng. *(Kiểm tra ở Task 5)*
4. **Bảo vệ quota `AI_ACCESS_CODE` & lọc thẻ lỗi từ AI:** Khi `AI_ACCESS_CODE` được cấu hình, request thiếu/sai header `x-access-code` phải trả `401`; thẻ AI sinh ra có `< 3` đáp án nhiễu hoặc trùng đáp án đúng phải bị lọc bỏ trước khi trả client. *(Kiểm tra ở Task 4)*
5. **Ôn tất cả câu sai xuyên bộ thẻ (`deckId: null`):** Khi làm Quiz ở chế độ ôn tất cả câu sai xuyên bộ thẻ, hoặc khi có thẻ trong `wrongCardIds` bị xóa sau đó -> `QuizSession` vẫn lưu được và trang Báo cáo render không lỗi. *(Kiểm tra ở Task 3 & Task 6)*

---

## Bảng ánh xạ Tiêu chí nghiệm thu (AC Registry)

| AC ID | Mô tả tiêu chí nghiệm thu | Task sở hữu |
| :--- | :--- | :--- |
| **AC-01** | Mở app lần đầu tự nạp đúng 2 bộ thẻ mẫu vào IndexedDB; xóa hết và F5 không seed lại; dữ liệu tạo/sửa/xóa bền qua F5. | Task 1, Task 2 |
| **AC-02** | CRUD đầy đủ bộ thẻ và thẻ 4 phương án (validate đủ 1 câu hỏi + 1 đáp án đúng + 3 đáp án sai khác nhau); tìm kiếm thẻ trong bộ; xóa bộ thẻ xóa sạch thẻ con. | Task 1, Task 2 |
| **AC-03** | Export bộ thẻ ra `.json` (`schemaVersion: 1`) và Import lại thành công; từ chối file sai định dạng mà không hỏng DB cũ; đổi tên `(Imported)` khi trùng tên. | Task 1, Task 2 |
| **AC-04** | Chế độ Lật thẻ chỉ hiện câu hỏi ở mặt trước và `correctAnswer` + `explanation` ở mặt sau (ẩn 3 `distractors`); bấm "Chưa nhớ" ghi nhận `wrongCount += 1`, `needsReview = true`. | Task 3 |
| **AC-05** | Chế độ Quiz xáo trộn câu hỏi và 4 phương án; chọn đáp án hiện ngay đúng/sai + `explanation`; kết thúc phiên lưu `QuizSession` vào IndexedDB và cho ôn ngay các câu vừa sai. | Task 3 |
| **AC-06** | Trong chế độ Ôn câu sai (Lật thẻ hoặc Quiz), trả lời đúng / bấm "Đã nhớ" 1 lần gỡ `needsReview = false` nhưng giữ nguyên `wrongCount`. | Task 3, Task 6 |
| **AC-07** | `POST /api/generate-cards` giấu `GEMINI_API_KEY` ở server, hỗ trợ `AI_ACCESS_CODE` (`401` khi thiếu/sai), giới hạn `12.000` ký tự & `3–10` thẻ, validate cấu trúc thẻ AI trước khi trả client. | Task 4 |
| **AC-08** | Giao diện AI hỗ trợ dán text hoặc tải `.pdf` (lazy-load `pdfjs-dist`, chặn `> 10 MB`, giới hạn `30` trang, báo lỗi PDF scan), cho chỉnh sửa/bỏ chọn thẻ nháp trước khi lưu vào IndexedDB. | Task 5 |
| **AC-09** | Trang Báo cáo đọc từ IndexedDB hiển thị số thẻ `needsReview` từng bộ, lịch sử `QuizSession` mới nhất trước, Top câu hay sai (`wrongCount > 0`), và nút "Ôn lại tất cả câu sai" (Lật thẻ hoặc Quiz). | Task 6 |
| **AC-10** | Build production sạch, chạy kiểm thử toàn cục đạt, cấu hình sẵn `.env.example`, `vercel.json` và kịch bản deploy + nghiệm thu đầy đủ trên Vercel. | Task 4, Task 6 |

---

## Cấu trúc file dự kiến toàn dự án

```text
d:\Flashcard\
├── api/
│   ├── generate-cards.ts
│   └── __tests__/generate-cards.test.ts
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── shared/
│   │   ├── types.ts
│   │   └── storage/
│   │       ├── db.ts
│   │       ├── seed.ts
│   │       ├── exportImport.ts
│   │       └── __tests__/storage.test.ts
│   └── modules/
│       ├── decks/
│       │   ├── deckService.ts
│       │   ├── DeckListView.tsx
│       │   ├── DeckDetailView.tsx
│       │   ├── CardFormModal.tsx
│       │   └── __tests__/decks.test.tsx
│       ├── study/
│       │   ├── studyEngine.ts
│       │   ├── FlashcardView.tsx
│       │   ├── QuizView.tsx
│       │   └── __tests__/study.test.tsx
│       ├── ai-generator/
│       │   ├── pdfExtractor.ts
│       │   ├── aiClient.ts
│       │   ├── AiGeneratorView.tsx
│       │   └── __tests__/aiGenerator.test.tsx
│       └── analytics/
│           ├── analyticsSelectors.ts
│           ├── ReportView.tsx
│           └── __tests__/analytics.test.tsx
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── vercel.json
├── .env.example
└── README.md
```

---

### Task 1: Khởi tạo dự án & Tầng Persistence thật bằng IndexedDB (`src/shared/storage`)

- **Mục tiêu:** Thiết lập khung dự án Vite + React + TypeScript + Vitest và xây dựng hoàn chỉnh tầng lưu trữ IndexedDB thật (qua `idb`) cho `Deck`, `Card`, `QuizSession`, cơ chế seed 1 lần 2 bộ thẻ mẫu và Export/Import JSON có kiểm tra schema chặt chẽ.
- **AC ID:** `AC-01`, `AC-02` (một phần schema), `AC-03`
- **In / Output:**
  - *Input:* Dữ liệu `Deck`, `Card`, `QuizSession` từ UI các module; chuỗi JSON khi Import; cấu hình DB name/version (`flashcard_mvp_db`, v1).
  - *Output (Produces):*
    - `src/shared/types.ts`: `Deck`, `Card`, `DraftCard`, `QuizSession` (`deckId: string | null`), `DeckExportPayload`, `StudyMode` (`'flashcard' | 'quiz'`).
    - `src/shared/storage/db.ts`: `getDb()`, `listDecks()`, `getDeck(id)`, `saveDeck(deck)`, `deleteDeckCascade(deckId)`, `listCardsByDeck(deckId)`, `listAllCards()`, `saveCards(cards)`, `deleteCard(cardId)`, `listQuizSessions()`, `saveQuizSession(session)`.
    - `src/shared/storage/seed.ts`: `ensureSeededOnce(): Promise<boolean>`.
    - `src/shared/storage/exportImport.ts`: `exportDecksToJson(deckIds?: string[], includeProgress?: boolean): Promise<string>`, `importDecksFromJson(rawJson: string): Promise<Deck[]>`.
- **File dự kiến:**
  - Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `src/main.tsx`
  - Create: `src/shared/types.ts`, `src/shared/storage/db.ts`, `src/shared/storage/seed.ts`, `src/shared/storage/exportImport.ts`
  - Test: `src/shared/storage/__tests__/storage.test.ts`
- **Phụ thuộc:** Không phụ thuộc task trước; cần `react`, `react-dom`, `idb`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `fake-indexeddb`.

- [ ] **Step 1: Khởi tạo khung Vite + React + TS + Tailwind CSS + Vitest**
  - Cài Tailwind CSS cùng Vitest; cấu hình `vitest.config.ts` với `environment: 'jsdom'` và `setupFiles` nạp `fake-indexeddb/auto` để mọi test storage chạy trên API IndexedDB chuẩn (không mock `localStorage`).
- [ ] **Step 2: Viết test thất bại trước (TDD) tại `src/shared/storage/__tests__/storage.test.ts`**
  - `test_ensureSeededOnce_creates_sample_decks_once_and_does_not_reseed_after_delete_all`
  - `test_deleteDeckCascade_removes_deck_and_its_cards`
  - `test_importDecksFromJson_rejects_invalid_distractors_without_mutating_db`
  - `test_importDecksFromJson_renames_duplicate_title_with_imported_suffix`
  - `test_quiz_sessions_and_cards_persist_across_db_reopen` (đóng kết nối `db.close()` và mở lại `getDb()` để chứng minh dữ liệu đọc từ IndexedDB thật, không giữ trên biến RAM).
- [ ] **Step 3: Chạy test xác nhận FAIL**
  - Run: `npx vitest run src/shared/storage/__tests__/storage.test.ts` -> Expected: FAIL.
- [ ] **Step 4: Cài đặt `types.ts`, `db.ts`, `seed.ts`, `exportImport.ts`**
  - IndexedDB gồm 4 object stores: `decks`, `cards` (index `by-deckId`, `by-needsReview`), `quizSessions` (index `by-completedAt`), `meta` (lưu `{ key: 'seeded', value: true }`).
  - `seed.ts` nạp 2 bộ thẻ mẫu (6–8 thẻ/bộ, đủ 4 phương án + lời giải).
  - `exportImport.ts` validate `schemaVersion === 1`, `distractors.length === 3`, không rỗng/không trùng `correctAnswer`; khi trùng tên bộ thẻ gắn `(Imported)`.
- [ ] **Step 5: Chạy lại test xác nhận PASS**
  - Run: `npx vitest run src/shared/storage/__tests__/storage.test.ts`

- **Cách kiểm tra:**
  - Chạy `npx vitest run src/shared/storage/__tests__/storage.test.ts` và `npx tsc --noEmit`.
  - Mở Inspect DevTools -> Application -> IndexedDB trong trình duyệt sau khi scaffold để kiểm chứng có đủ 4 stores và bản ghi sau F5.
- **Bằng chứng:** Log chạy `vitest` đạt `5/5` test cases PASS; `tsc --noEmit` thoát mã `0`; xác nhận không có bất kỳ lời gọi `localStorage` nào trong `src/shared/storage/`.
- **Điều kiện chuyển nghiệm thu:** Toàn bộ test storage & TypeScript typecheck pass, `ensureSeededOnce()` + `exportDecksToJson()` + `importDecksFromJson()` hoạt động đúng hợp đồng kiểu cho Task 2, 3, 5, 6 dùng chung.

---

### Task 2: Module Quản lý bộ thẻ (`src/modules/decks`)

- **Mục tiêu:** Xây dựng đầy đủ giao diện và nghiệp vụ quản lý bộ thẻ & thẻ 4 phương án (danh sách bộ thẻ, chi tiết bộ thẻ, tìm kiếm thẻ, form tạo/sửa thẻ có validate, thao tác Export/Import JSON trên UI và nút khởi chạy học tập).
- **AC ID:** `AC-01`, `AC-02`, `AC-03`
- **In / Output:**
  - *Input (Consumes):* Các hàm từ `src/shared/storage/db.ts` & `exportImport.ts`; props điều hướng từ `App.tsx`.
  - *Output (Produces):*
    - `src/modules/decks/deckService.ts`: `validateCardInput(input: DraftCard): string | null`, `filterCards(cards: Card[], query: string): Card[]`, `createDeckWithDefaults(title: string, description?: string): Promise<Deck>`, `upsertCardInDeck(deckId: string, card: DraftCard, existingId?: string): Promise<Card>`.
    - `DeckListView` (`{ onOpenDeck(deckId), onStartStudy(deckId, mode, reviewOnly), onOpenAiForDeck(deckId?) }`).
    - `DeckDetailView` (`{ deckId, onBack(), onStartStudy(deckId, mode, reviewOnly), onOpenAiForDeck(deckId) }`).
- **File dự kiến:**
  - Create: `src/modules/decks/deckService.ts`, `src/modules/decks/DeckListView.tsx`, `src/modules/decks/DeckDetailView.tsx`, `src/modules/decks/CardFormModal.tsx`
  - Test: `src/modules/decks/__tests__/decks.test.tsx`
- **Phụ thuộc:** Task 1 (`src/shared/types.ts`, `src/shared/storage/*`).

- [ ] **Step 1: Viết test thất bại tại `src/modules/decks/__tests__/decks.test.tsx`**
  - `test_validateCardInput_requires_question_correctAnswer_and_3_distinct_distractors`
  - `test_DeckListView_persists_new_deck_in_indexeddb_and_rejects_invalid_json_import`
  - `test_DeckDetailView_filters_cards_by_keyword_edits_card_and_toggles_review_wrong_cta`
  - `test_DeckListView_deleting_deck_with_confirmation_cascades_cards`
- [ ] **Step 2: Chạy test xác nhận FAIL**
  - Run: `npx vitest run src/modules/decks/__tests__/decks.test.tsx` -> Expected: FAIL.
- [ ] **Step 3: Triển khai `deckService.ts`, `DeckListView.tsx`, `DeckDetailView.tsx`, `CardFormModal.tsx`**
  - Form thẻ bắt buộc đủ 1 câu hỏi, 1 đáp án đúng, 3 đáp án sai khác rỗng và không trùng đáp án đúng; lời giải thích tùy chọn.
  - Export cho tải file `.json` với 2 lựa chọn sử dụng cờ `includeProgress`: **"Chia sẻ bộ thẻ sạch"** (`includeProgress = false`, đặt lại `wrongCount = 0, needsReview = false`) và **"Sao lưu kèm tiến độ"** (`includeProgress = true`, giữ nguyên tiến độ ôn); Import đọc file từ `<input type="file" accept=".json">` và hiển thị thông báo lỗi cụ thể nếu file không hợp lệ.
  - Nút "Ôn câu sai" ở từng bộ thẻ chỉ kích hoạt khi bộ đó có ít nhất 1 thẻ `needsReview === true`.
- [ ] **Step 4: Chạy lại test xác nhận PASS**
  - Run: `npx vitest run src/modules/decks/__tests__/decks.test.tsx`

- **Cách kiểm tra:**
  - Chạy `npx vitest run src/modules/decks/__tests__/decks.test.tsx` và kiểm tra trực tiếp thao tác tạo/sửa/xóa + Export/Import trên trình duyệt.
- **Bằng chứng:** Log chạy `vitest` đạt `4/4` test cases PASS; dữ liệu tạo từ UI xuất hiện trong IndexedDB và còn nguyên sau khi tải lại `DeckListView`.
- **Điều kiện chuyển nghiệm thu:** Người dùng tạo/sửa/xóa được bộ thẻ và thẻ 4 phương án, tìm kiếm hoạt động đúng, Export/Import file `.json` xử lý được cả trường hợp hợp lệ lẫn file lỗi mà không làm mất dữ liệu cũ.

---

### Task 3: Module Lật thẻ & Làm Quiz (`src/modules/study`)

- **Mục tiêu:** Xây dựng bộ xử lý học tập thuần (`studyEngine.ts`) và hai màn hình học tương tác: **Lật thẻ** (ẩn 3 đáp án nhiễu, tự đánh giá "Đã nhớ / Chưa nhớ") và **Làm quiz** (xáo câu hỏi & 4 phương án, giải thích tức thì, chấm điểm, lưu `QuizSession` vào IndexedDB và cho phép ôn ngay câu vừa sai).
- **AC ID:** `AC-04`, `AC-05`, `AC-06`
- **In / Output:**
  - *Input (Consumes):* Danh sách `Card[]`, `deckId: string | null`, `deckTitle: string`, `isReviewMode: boolean`; hàm `saveCards`, `saveQuizSession` từ Task 1.
  - *Output (Produces):*
    - `src/modules/study/studyEngine.ts`: `buildQuizItems(cards: Card[], rng?: () => number): QuizItem[]`, `recordFlashcardOutcome(card: Card, remembered: boolean, isReviewMode: boolean): Card`, `recordQuizOutcome(card: Card, isCorrect: boolean, isReviewMode: boolean): Card`, `createQuizSessionRecord(...)`.
    - `FlashcardView` (`{ cards, title, isReviewMode, onCardUpdated(card), onExit() }`).
    - `QuizView` (`{ deckId, deckTitle, cards, isReviewMode, onFinishSession(session, updatedCards), onRetryWrongCards(wrongCards), onExit() }`).
- **File dự kiến:**
  - Create: `src/modules/study/studyEngine.ts`, `src/modules/study/FlashcardView.tsx`, `src/modules/study/QuizView.tsx`
  - Test: `src/modules/study/__tests__/study.test.tsx`
- **Phụ thuộc:** Task 1 (`src/shared/types.ts`, `src/shared/storage/db.ts`).

- [ ] **Step 1: Viết test thất bại tại `src/modules/study/__tests__/study.test.tsx`**
  - `test_FlashcardView_hides_distractors_on_back_and_marks_needsReview_on_chua_nho`
  - `test_review_mode_clears_needsReview_after_one_correct_or_remembered_while_preserving_wrongCount`
  - `test_QuizView_shuffles_4_options_displays_explanation_and_saves_QuizSession_including_null_deckId`
  - `test_QuizView_summary_allows_retrying_only_wrong_cards`
- [ ] **Step 2: Chạy test xác nhận FAIL**
  - Run: `npx vitest run src/modules/study/__tests__/study.test.tsx` -> Expected: FAIL.
- [ ] **Step 3: Triển khai `studyEngine.ts`, `FlashcardView.tsx`, `QuizView.tsx`**
  - Lật thẻ chỉ render `question` ở mặt trước và `correctAnswer` + `explanation` ở mặt sau (3 `distractors` không hiển thị).
  - Quiz xáo trộn vị trí 4 phương án bằng Fisher-Yates; sau mỗi lựa chọn khóa đáp án câu đó và hiện `explanation`; kết thúc phiên gọi `onFinishSession` lưu `QuizSession` và các thẻ cập nhật `wrongCount`/`needsReview` xuống IndexedDB.
- [ ] **Step 4: Chạy lại test xác nhận PASS**
  - Run: `npx vitest run src/modules/study/__tests__/study.test.tsx`

- **Cách kiểm tra:**
  - Chạy `npx vitest run src/modules/study/__tests__/study.test.tsx`.
  - Test thủ công chu trình Lật thẻ ("Chưa nhớ" -> "Đã nhớ") và Quiz (làm sai 1 câu -> lưu phiên -> xem tổng kết).
- **Bằng chứng:** Log chạy `vitest` đạt `4/4` test cases PASS; kiểm tra bản ghi `quizSessions` và `cards.wrongCount` / `cards.needsReview` được ghi thật xuống IndexedDB.
- **Điều kiện chuyển nghiệm thu:** Cả Lật thẻ và Quiz hoạt động trơn tru, cập nhật đúng trạng thái `needsReview`/`wrongCount`, lưu `QuizSession` (hỗ trợ cả `deckId: null` cho phiên ôn tổng hợp) để Task 6 hiển thị Báo cáo.

---

### Task 4: Serverless Endpoint Tạo thẻ bằng AI (`api/generate-cards.ts`)

- **Mục tiêu:** Triển khai duy nhất 1 Vercel Serverless Function `POST /api/generate-cards` đọc `GEMINI_API_KEY` từ môi trường server, hỗ trợ bảo vệ quota bằng `AI_ACCESS_CODE` tùy chọn, gọi Gemini xuất JSON chuẩn 4 phương án và lọc chặt các thẻ lỗi trước khi trả về client.
- **AC ID:** `AC-07`, `AC-10` (cấu hình Vercel & `.env.example`)
- **In / Output:**
  - *Input:* HTTP `POST` body `{ text: string, count: number, language?: 'vi' | 'en' }`, header tùy chọn `x-access-code`, env `GEMINI_API_KEY`, `GEMINI_MODEL` (mặc định `gemini-2.5-flash`), env tùy chọn `AI_ACCESS_CODE`.
  - *Output:*
    - `200`: `{ cards: DraftCard[], droppedCount: number }`
    - `400`: input rỗng, `text.trim().length < 150`, `text.length > 12000`, hoặc `count` ngoài `[3, 10]`.
    - `401`: bật `AI_ACCESS_CODE` nhưng header `x-access-code` thiếu hoặc sai.
    - `405`: method khác `POST`.
    - `500`: thiếu `GEMINI_API_KEY` hoặc lỗi phản hồi từ Gemini.
- **File dự kiến:**
  - Create: `api/generate-cards.ts`, `.env.example`, `vercel.json`
  - Test: `api/__tests__/generate-cards.test.ts`
- **Phụ thuộc:** Task 1 (`DraftCard` trong `src/shared/types.ts`). Phụ thuộc dịch vụ ngoài khi chạy thật: tài khoản Google AI Studio (`GEMINI_API_KEY`) và Vercel.

- [ ] **Step 1: Viết test thất bại tại `api/__tests__/generate-cards.test.ts`**
  - `test_returns_401_when_AI_ACCESS_CODE_set_and_header_invalid`
  - `test_allows_request_when_AI_ACCESS_CODE_unset`
  - `test_returns_400_for_short_under_150_or_over_12000_char_text_or_invalid_count`
  - `test_returns_500_when_GEMINI_API_KEY_missing`
  - `test_validateAndFilterGeneratedCards_drops_cards_with_missing_or_duplicate_distractors`
- [ ] **Step 2: Chạy test xác nhận FAIL**
  - Run: `npx vitest run api/__tests__/generate-cards.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Triển khai `api/generate-cards.ts`, `.env.example`, `vercel.json`**
  - Tách handler cho phép inject `fetchFn` để test đơn vị không gọi mạng thật; đọc `process.env.GEMINI_MODEL || 'gemini-2.5-flash'`; cấu hình Gemini `responseMimeType: 'application/json'`; lọc bỏ thẻ có `< 3` đáp án nhiễu, rỗng hoặc trùng `correctAnswer`.
  - `.env.example` ghi rõ `GEMINI_API_KEY=`, `GEMINI_MODEL=gemini-2.5-flash` và `AI_ACCESS_CODE=`.
  - `vercel.json` cấu hình rewrite SPA về `/index.html` nhưng giữ nguyên `/api/*`.
- [ ] **Step 4: Chạy lại test xác nhận PASS**
  - Run: `npx vitest run api/__tests__/generate-cards.test.ts`

- **Cách kiểm tra:**
  - Chạy `npx vitest run api/__tests__/generate-cards.test.ts`.
  - Khi có key thật, chạy `vercel dev` thử gọi `POST http://localhost:3000/api/generate-cards` với payload mẫu và kiểm tra `401` khi bật `AI_ACCESS_CODE`.
- **Bằng chứng:** Log chạy `vitest` đạt `5/5` test cases PASS; `.env.example` và `vercel.json` tồn tại và hợp lệ; response payload khớp kiểu `DraftCard[]` của Task 5.
- **Điều kiện chuyển nghiệm thu:** Endpoint xử lý chuẩn mọi mã trạng thái (`200`, `400`, `401`, `405`, `500`), không bao giờ trả `GEMINI_API_KEY` về client, thẻ trả về luôn đủ 3 `distractors` hợp lệ.

---

### Task 5: Module Trợ lý AI tạo thẻ phía Client (`src/modules/ai-generator`)

- **Mục tiêu:** Xây dựng luồng nhập liệu AI từ văn bản hoặc file `.pdf` (lazy-load `pdfjs-dist` tại trình duyệt, bảo vệ giới hạn file/trang và phát hiện PDF scan), tích hợp gọi `/api/generate-cards` (kèm xử lý nhập `AI_ACCESS_CODE` khi nhận `401`) và màn hình kiểm tra, chỉnh sửa, bỏ chọn thẻ nháp trước khi lưu vào IndexedDB.
- **AC ID:** `AC-08`
- **In / Output:**
  - *Input (Consumes):* File `.pdf` hoặc text từ người học; `POST /api/generate-cards` (Task 4); `listDecks`, `saveDeck`, `saveCards` (Task 1); `validateCardInput` (Task 2).
  - *Output (Produces):*
    - `src/modules/ai-generator/pdfExtractor.ts`: `extractTextFromPdf(file: File, options?: { maxBytes?: number; maxPages?: number }): Promise<{ text: string; pageCount: number; truncatedPages: boolean }>`.
    - `src/modules/ai-generator/aiClient.ts`: `requestGeneratedCards(...)`, `getStoredAccessCode()`, `setStoredAccessCode(code)`.
    - `AiGeneratorView` (`{ initialDeckId?, onSavedToDeck(deckId), onCancel() }`).
- **File dự kiến:**
  - Create: `src/modules/ai-generator/pdfExtractor.ts`, `src/modules/ai-generator/aiClient.ts`, `src/modules/ai-generator/AiGeneratorView.tsx`
  - Test: `src/modules/ai-generator/__tests__/aiGenerator.test.tsx`
- **Phụ thuộc:** Task 1 (`storage`), Task 2 (`validateCardInput`), Task 4 (contract `/api/generate-cards`).

- [ ] **Step 1: Viết test thất bại tại `src/modules/ai-generator/__tests__/aiGenerator.test.tsx`**
  - `test_extractTextFromPdf_rejects_files_over_10MB_before_loading_pdfjs`
  - `test_extractTextFromPdf_throws_clear_error_for_scanned_pdf_with_empty_text`
  - `test_AiGeneratorView_blocks_under_150_or_over_12000_chars_and_prompts_access_code_on_401`
  - `test_AiGeneratorView_lets_user_edit_uncheck_and_save_drafts_to_indexeddb`
- [ ] **Step 2: Chạy test xác nhận FAIL**
  - Run: `npx vitest run src/modules/ai-generator/__tests__/aiGenerator.test.tsx` -> Expected: FAIL.
- [ ] **Step 3: Triển khai `pdfExtractor.ts`, `aiClient.ts`, `AiGeneratorView.tsx`**
  - `pdfExtractor.ts` kiểm tra `file.size <= 10 * 1024 * 1024` trước khi dynamic `import('pdfjs-dist')`, chỉ đọc tối đa `30` trang đầu và báo rõ nếu bị cắt trang hoặc nếu text trích ra rỗng (PDF scan).
  - Hiển thị bộ đếm ký tự (ngưỡng `150`–`12.000`) để người học bổ sung hoặc cắt gọn text sau khi trích từ PDF; nếu AI trả ít thẻ hơn số lượng yêu cầu thì hiển thị thông báo rõ và vẫn cho duyệt các thẻ hợp lệ.
  - Màn hình duyệt thẻ nháp cho phép sửa từng trường (`question`, `correctAnswer`, 3 `distractors`, `explanation`), validate trước khi lưu vào bộ thẻ có sẵn hoặc tạo bộ thẻ mới trong IndexedDB.
- [ ] **Step 4: Chạy lại test xác nhận PASS**
  - Run: `npx vitest run src/modules/ai-generator/__tests__/aiGenerator.test.tsx`

- **Cách kiểm tra:**
  - Chạy `npx vitest run src/modules/ai-generator/__tests__/aiGenerator.test.tsx`.
  - Thử tải 1 file PDF có chữ thật và 1 file PDF scan trên trình duyệt, chỉnh sửa thẻ nháp và kiểm tra thẻ đã lưu trong IndexedDB.
- **Bằng chứng:** Log chạy `vitest` đạt `4/4` test cases PASS; bundle trang chủ (`npm run build`) tách riêng chunk `pdfjs-dist` (lazy-load).
- **Điều kiện chuyển nghiệm thu:** Không gửi payload PDF thô hay > `12.000` ký tự lên server; xử lý mượt lỗi `401` access code và PDF scan; thẻ đã duyệt lưu thật xuống IndexedDB và học được ngay ở Task 3.

---

### Task 6: Module Báo cáo & Ôn câu sai + App Shell + Nghiệm thu & Deploy (`src/modules/analytics`, `src/App.tsx`)

- **Mục tiêu:** Kết nối toàn bộ 5 module vào `App.tsx`, xây dựng trang Báo cáo & điều phối Ôn câu sai đọc dữ liệu trực tiếp từ IndexedDB, và hoàn thiện tài liệu chạy local/deploy Vercel cùng checklist nghiệm thu toàn hệ thống.
- **AC ID:** `AC-06`, `AC-09`, `AC-10`
- **In / Output:**
  - *Input (Consumes):* `listDecks`, `listAllCards`, `listQuizSessions` (Task 1); các view từ Task 2, Task 3, Task 5.
  - *Output (Produces):*
    - `src/modules/analytics/analyticsSelectors.ts`: `buildReportSummary(decks: Deck[], cards: Card[], sessions: QuizSession[]): ReportSummary`.
    - `ReportView` (`{ onStartReviewAllWrong(mode: StudyMode), onOpenDeck(deckId: string) }`).
    - `src/App.tsx` (hash routing gọn nhẹ `#/decks`, `#/decks/:id`, `#/study/...`, `#/ai`, `#/report` + khởi tạo `ensureSeededOnce()`).
    - `README.md` (hướng dẫn biến môi trường, chạy local `vercel dev`, kiểm thử và nghiệm thu).
- **File dự kiến:**
  - Create: `src/modules/analytics/analyticsSelectors.ts`, `src/modules/analytics/ReportView.tsx`, `src/App.tsx`, `README.md`
  - Test: `src/modules/analytics/__tests__/analytics.test.tsx`
- **Phụ thuộc:** Task 1, 2, 3, 4, 5.

- [ ] **Step 1: Viết test thất bại tại `src/modules/analytics/__tests__/analytics.test.tsx`**
  - `test_buildReportSummary_aggregates_needsReview_sorts_sessions_newest_first_and_ranks_wrongCount`
  - `test_ReportView_handles_zero_wrong_cards_and_deleted_wrongCardIds_safely`
  - `test_App_end_to_end_quiz_mistake_report_and_review_all_wrong_cycle` (từ `App`, vào Quiz làm sai -> sang Báo cáo thấy câu sai & lịch sử -> bấm "Ôn lại tất cả câu sai" và làm đúng -> xác minh trong IndexedDB `needsReview === false` và `wrongCount` giữ nguyên).
- [ ] **Step 2: Chạy test xác nhận FAIL**
  - Run: `npx vitest run src/modules/analytics/__tests__/analytics.test.tsx` -> Expected: FAIL.
- [ ] **Step 3: Triển khai `analyticsSelectors.ts`, `ReportView.tsx`, `App.tsx`, `README.md`**
  - `App.tsx` chờ `ensureSeededOnce()` xong trước khi nạp danh sách bộ thẻ lần đầu để không chớp trạng thái rỗng giả.
  - Phiên "Ôn lại tất cả câu sai" truyền `deckId = null` và `deckTitle = 'Tất cả câu sai'` cho `QuizView`.
- [ ] **Step 4: Chạy toàn bộ bộ kiểm thử và build kiểm chứng**
  - Run: `npx vitest run`
  - Run: `npx tsc --noEmit && npm run build`

- **Cách kiểm tra:**
  - Chạy toàn bộ `npx vitest run`, `npx tsc --noEmit`, `npm run build`.
  - Nghiệm thu thực tế trên trình duyệt (với `vercel dev` hoặc bản deploy Vercel preview) đủ `AC-01` đến `AC-10`, bao gồm test `F5` kiểm tra persistence IndexedDB thật.
- **Bằng chứng:** Toàn bộ test suite (`storage`, `decks`, `study`, `api`, `aiGenerator`, `analytics`) PASS; build `dist/` không lỗi; chunk `pdfjs-dist` tách riêng; biên bản/checklist xác nhận 10/10 AC đạt trên bản chạy thật.
- **Điều kiện chuyển nghiệm thu:** Tất cả test và build đạt 100%, không còn mock persistence hay lỗi console, ứng dụng sẵn sàng bàn giao và deploy Vercel.

---

## Phần cần quyền / tài khoản dịch vụ ngoài (External Services & Permissions)

1. **Google AI Studio (`GEMINI_API_KEY`):**
   - Cần tài khoản Google cá nhân của bạn để tạo API key Gemini và gắn vào biến môi trường server (`GEMINI_API_KEY`).
   - *Lưu ý vận hành:* Gói miễn phí Gemini có giới hạn số request/phút và token/ngày; khi test vượt ngưỡng sẽ nhận lỗi rate limit từ upstream.
2. **Vercel Account (Deploy & Serverless Environment Variables):**
   - Cần tài khoản Vercel (và quyền nối repo GitHub nếu muốn tự động deploy mỗi lần push) để:
     - Chạy `vercel dev` hoặc deploy ứng dụng tĩnh Vite + Serverless Function `api/generate-cards.ts`.
     - Cấu hình `GEMINI_API_KEY` và biến tùy chọn `AI_ACCESS_CODE` trong Project Settings -> Environment Variables.
3. **Quyền lưu trữ trình duyệt (IndexedDB):**
   - Không cần OAuth hay tài khoản người dùng cuối, nhưng trình duyệt người học phải cho phép IndexedDB (trình duyệt ở chế độ ẩn danh quá chặt hoặc người dùng chủ động "Clear site data" sẽ mất dữ liệu cục bộ nếu chưa Export `.json`).

---

## Các quyết định kỹ thuật vừa chốt & Phần còn mở rất nhỏ cho lúc triển khai

1. **Thư viện UI/CSS:** Đã chốt **Tailwind CSS**.
2. **Điều hướng màn hình:** Đã chốt **Hash routing gọn nhẹ trong `App.tsx`** (không thêm dependency router ngoài).
3. **Model AI & Ngưỡng text ngắn:** Đã chốt **`gemini-2.5-flash` (qua biến `GEMINI_MODEL`)**; với văn bản ngắn `< 150` ký tự sẽ chặn ở client & trả `400` ở server kèm thông báo gợi ý nhập thêm nội dung, còn nếu văn bản `>= 150` ký tự nhưng AI sinh ít thẻ hơn yêu cầu thì vẫn trả về số thẻ hợp lệ và báo rõ trên UI.
4. **Export JSON:** Đã chốt **2 lựa chọn** dùng chung cờ `includeProgress`: **"Chia sẻ bộ thẻ sạch"** (`includeProgress = false`) và **"Sao lưu kèm tiến độ"** (`includeProgress = true`).
5. **Kiểm thử & Nghiệm thu:** Đã chốt **Vitest (`fake-indexeddb`) + checklist kiểm thử thủ công trên Vercel Preview** (không dùng Playwright E2E cho MVP).

*(Phần duy nhất còn để cho người triển khai tinh chỉnh khi bắt tay vào code là câu chữ prompt cụ thể cho Gemini và nội dung chi tiết 2 bộ thẻ mẫu ban đầu.)*

---

## Self-Review Check (Completed)
- **Spec coverage:** Đủ 10/10 tiêu chí nghiệm thu (`AC-01`..`AC-10`), phủ đủ 5 module và toàn bộ ranh giới thiết kế đã duyệt.
- **Persistence check:** Ghi rõ ràng cấm dùng `localStorage` hoặc dữ liệu mẫu giả lập persistence; mọi CRUD, seed metadata và `QuizSession` đi qua `idb` (IndexedDB).
- **Task completeness:** Mỗi Task từ 1–6 đều có đủ: Mục tiêu, AC ID, In/Output, File dự kiến, Phụ thuộc, TDD Steps, Cách kiểm tra, Bằng chứng, Điều kiện chuyển nghiệm thu.
