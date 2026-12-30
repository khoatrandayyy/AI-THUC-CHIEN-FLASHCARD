# Flashcard MVP — Ứng dụng ôn tập trắc nghiệm & Trợ lý AI

Ứng dụng web học tập giúp sinh viên quản lý bộ thẻ trắc nghiệm 4 phương án, ôn tập theo chế độ **Lật thẻ** hoặc **Làm quiz**, trích xuất văn bản từ tài liệu PDF / ghi chú để **tạo thẻ bằng AI**, theo dõi **Báo cáo học tập** và **Ôn lại câu sai** xuyên bộ thẻ.

---

## 1. Tính năng chính

- **Quản lý bộ thẻ & thẻ 4 phương án (`src/modules/decks`):**
  - Tự động nạp 2 bộ thẻ mẫu ngay lần mở ứng dụng đầu tiên (`Kiến thức Lập trình Web cơ bản` và `Tiếng Anh chuyên ngành IT`), không nạp lại nếu người dùng chủ động xóa hết.
  - Tạo, sửa, xóa bộ thẻ (xóa bộ thẻ tự động xóa sạch các thẻ con).
  - Thêm, sửa, xóa và tìm kiếm thẻ trong từng bộ; bắt buộc đủ `1 câu hỏi + 1 đáp án đúng + 3 đáp án sai khác nhau` (kèm giải thích tùy chọn).
  - Xuất/nhập dữ liệu `.json` (`schemaVersion: 1`) với 2 chế độ: **Chia sẻ bộ thẻ sạch** (`includeProgress = false`) và **Sao lưu kèm tiến độ** (`includeProgress = true`). File trùng tên được tự động gắn hậu tố `(Imported)`.
- **Lật thẻ & Làm quiz (`src/modules/study`):**
  - **Lật thẻ:** Mặt trước chỉ hiển thị câu hỏi; mặt sau hiển thị đáp án đúng và giải thích (ẩn hoàn toàn 3 đáp án nhiễu). Tự đánh giá `Chưa nhớ` / `Đã nhớ`.
  - **Làm quiz:** Xáo trộn thứ tự câu hỏi và 4 phương án bằng Fisher-Yates; phản hồi đúng/sai + giải thích tức thì; lưu lịch sử `QuizSession` vào IndexedDB và hỗ trợ nút `Ôn lại các câu sai vừa làm`.
- **Trợ lý AI tạo thẻ (`src/modules/ai-generator` & `api/generate-cards.ts`):**
  - Dán văn bản trực tiếp hoặc tải file `.pdf` (tải lười `pdfjs-dist` tại trình duyệt, chặn file `> 10 MB`, đọc tối đa `30` trang đầu, phát hiện PDF scan không có lớp chữ).
  - Gửi đoạn văn bản (`150`–`12.000` ký tự) tới Serverless Function `POST /api/generate-cards` để sinh `3`–`10` thẻ (tiếng Việt hoặc tiếng Anh).
  - Cho phép chỉnh sửa từng trường, bỏ chọn thẻ nháp và lưu vào bộ thẻ có sẵn hoặc tạo bộ thẻ mới.
- **Báo cáo & Ôn câu sai (`src/modules/analytics`):**
  - Đọc trực tiếp từ IndexedDB: số thẻ `needsReview` theo từng bộ, lịch sử `QuizSession` mới nhất trước (hỗ trợ cả phiên `deckId: null`), và Top câu hay sai (`wrongCount > 0`).
  - Nút **Ôn lại tất cả câu sai** theo cả chế độ **Lật thẻ** và **Quiz**. Trả lời đúng / bấm `Đã nhớ` 1 lần trong chế độ ôn sai sẽ tắt `needsReview = false` và giữ nguyên `wrongCount`.

---

## 2. Kiến trúc hệ thống

Ứng dụng sử dụng **Vite + React 18 + TypeScript + Tailwind CSS**, điều hướng bằng hash routing trong `src/App.tsx` (`#/decks`, `#/decks/:id`, `#/study/...`, `#/ai`, `#/report`).

- **5 module chức năng & tầng lưu trữ:**
  1. `src/shared/storage/`: Persistence thật 100% trên **IndexedDB** (`flashcard_mvp_db`, v1) qua thư viện `idb` gồm 4 object stores: `decks`, `cards`, `quizSessions`, `meta`.
  2. `src/modules/decks/`: `deckService.ts`, `DeckListView.tsx`, `DeckDetailView.tsx`, `CardFormModal.tsx`.
  3. `src/modules/study/`: `studyEngine.ts`, `FlashcardView.tsx`, `QuizView.tsx`.
  4. `src/modules/ai-generator/`: `pdfExtractor.ts` (lazy-load `pdfjs-dist`), `aiClient.ts`, `AiGeneratorView.tsx`.
  5. `src/modules/analytics/`: `analyticsSelectors.ts`, `ReportView.tsx`.
- **1 Vercel Serverless Function:**
  - `api/generate-cards.ts`: Endpoint duy nhất `POST /api/generate-cards`, giữ bí mật `GEMINI_API_KEY` ở server, hỗ trợ bảo vệ quota bằng `AI_ACCESS_CODE` (trả `401` khi thiếu/sai header `x-access-code`), validate input (`150`–`12.000` ký tự, `3`–`10` thẻ), và lọc bỏ các thẻ AI thiếu 3 đáp án nhiễu hợp lệ trước khi trả về client.

---

## 3. Biến môi trường (`.env.example`)

Tạo file `.env.local` (khi chạy với `vercel dev`) hoặc khai báo trong **Vercel Project Settings -> Environment Variables**:

```env
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite,gemini-flash-lite-latest,gemma-4-31b-it,gemini-3.8-flash
AI_ACCESS_CODE=
```

- `GEMINI_API_KEY` *(bắt buộc cho tính năng AI)*: API key lấy từ Google AI Studio.
- `GEMINI_MODEL` *(tùy chọn, mặc định `gemini-3.5-flash-lite`)*: Model Gemini chính sử dụng để sinh thẻ.
- `GEMINI_FALLBACK_MODEL` *(tùy chọn, danh sách phân tách dấu phẩy; mặc định nối tiếp `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, `gemma-4-31b-it`, `gemini-3.8-flash`)*: Các model dự phòng tự động chuyển đổi khi gặp `503`/`429`/`404`/timeout.
- `AI_ACCESS_CODE` *(tùy chọn)*: Mã truy cập dùng để bảo vệ endpoint `/api/generate-cards` khỏi bị dùng quá hạn mức. Khi cấu hình biến này, client sẽ yêu cầu người dùng nhập mã và gửi qua header `x-access-code`.

---

## 4. Chạy & Kiểm thử ở máy cá nhân (Local)

### Cài đặt phụ thuộc

```bash
npm install
```

### Chạy giao diện & `/api/generate-cards` ở chế độ dev

```bash
npm run dev
```

> Lưu ý: `vite.config.ts` đã tích hợp middleware dev nạp `.env.local` và chạy trực tiếp `api/generate-cards.ts`. Bạn cũng có thể dùng `npx vercel dev` nếu muốn mô phỏng môi trường Vercel CLI đầy đủ.

### Hoặc chạy với Vercel CLI (tùy chọn)

```bash
npx vercel dev
```

> Lưu ý: Cần đăng nhập Vercel CLI (`npx vercel login`) và khai báo `GEMINI_API_KEY` trong `.env.local` để kiểm thử tính năng AI thật.

### Kiểm thử, kiểm tra kiểu & build production

```bash
npm test            # Chạy toàn bộ Vitest (fake-indexeddb + React Testing Library)
npm run typecheck   # Kiểm tra TypeScript (tsc --noEmit)
npm run build       # Đóng gói production vào thư mục dist/
```

---

## 5. Triển khai lên Vercel

Dự án đã cấu hình sẵn `vercel.json`:

- `buildCommand`: `npm run build`
- `outputDirectory`: `dist`
- `rewrites`: chuyển mọi route không bắt đầu bằng `/api/` về `/index.html` để giữ hoạt động cho SPA và không chặn Serverless Function `/api/generate-cards`.

### Các bước deploy:

1. Đẩy mã nguồn lên GitHub/GitLab/Bitbucket hoặc chạy trực tiếp `npx vercel`.
2. Trên Vercel Dashboard, vào **Project Settings -> Environment Variables**, thêm:
   - `GEMINI_API_KEY` (Preview & Production)
   - `GEMINI_MODEL=gemini-3.5-flash-lite` *(tùy chọn)*
   - `GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite,gemini-flash-lite-latest,gemma-4-31b-it,gemini-3.8-flash` *(tùy chọn)*
   - `AI_ACCESS_CODE` *(tùy chọn, nếu muốn giới hạn quyền tạo thẻ AI)*
3. Trigger deploy để tạo bản **Vercel Preview** (hoặc **Production**).

---

## 6. Checklist nghiệm thu thủ công trên Vercel Preview (`AC-01` – `AC-10`)

Thực hiện tuần tự trên trình duyệt (khuyến nghị mở thêm `DevTools -> Application -> IndexedDB -> flashcard_mvp_db` và `Console`):

- [ ] **AC-01 — Seed 1 lần & Persistence qua `F5`:**
  - Mở trang lần đầu -> thấy đúng 2 bộ thẻ mẫu (`Kiến thức Lập trình Web cơ bản`, `Tiếng Anh chuyên ngành IT`).
  - Nhấn `F5` -> dữ liệu vẫn giữ nguyên.
  - Xóa hết cả 2 bộ thẻ mẫu, nhấn `F5` -> ứng dụng **không** tự seed lại (kiểm tra `meta` store vẫn có `{ key: 'seeded', value: true }`).
- [ ] **AC-02 — CRUD bộ thẻ, thẻ 4 phương án & tìm kiếm:**
  - Tạo bộ thẻ mới, mở chi tiết bộ thẻ, thử lưu thẻ thiếu đáp án nhiễu hoặc trùng đáp án đúng -> form báo lỗi và chặn lưu.
  - Thêm thẻ hợp lệ, sửa thẻ, tìm kiếm theo từ khóa -> hiển thị đúng kết quả.
  - Xóa bộ thẻ -> kiểm tra trong IndexedDB store `cards` không còn thẻ mồ côi của bộ vừa xóa.
- [ ] **AC-03 — Export / Import `.json`:**
  - Xuất bộ thẻ ở chế độ `Chia sẻ bộ thẻ sạch` và `Sao lưu kèm tiến độ`, kiểm tra file tải về có `schemaVersion: 1`.
  - Import lại chính file vừa xuất -> bộ thẻ trùng tên được tạo mới kèm hậu tố `(Imported)`.
  - Import một file `.json` sai định dạng (ví dụ thiếu `distractors`) -> hiển thị thông báo lỗi rõ ràng, dữ liệu IndexedDB cũ giữ nguyên.
- [ ] **AC-04 — Chế độ Lật thẻ:**
  - Mở `Lật thẻ`: mặt trước chỉ có câu hỏi; sau khi bấm `Lật thẻ` chỉ có `Đáp án đúng` và `Giải thích` (không hiện 3 phương án nhiễu).
  - Bấm `Chưa nhớ` trên 1 thẻ -> kiểm tra thẻ được đánh dấu `Cần ôn lại` (`needsReview: true`, `wrongCount` tăng `1`).
- [ ] **AC-05 — Chế độ Làm quiz:**
  - Mở `Làm quiz`: câu hỏi và 4 đáp án được xáo trộn; chọn đáp án hiện ngay phản hồi đúng/sai + giải thích.
  - Hoàn thành bài quiz -> kết quả lưu vào store `quizSessions`; nếu có câu sai, nút `Ôn lại các câu sai vừa làm` hoạt động ngay với đúng tập câu sai đó.
- [ ] **AC-06 — Thoát trạng thái cần ôn trong chế độ Ôn câu sai:**
  - Vào `Ôn câu sai` (Lật thẻ hoặc Quiz), bấm `Đã nhớ` hoặc chọn đáp án đúng **1 lần**.
  - Kiểm tra thẻ hết trạng thái `Cần ôn lại` (`needsReview === false`) nhưng `wrongCount` vẫn giữ nguyên số lần từng sai.
- [ ] **AC-07 — Bảo mật & kiểm soát API `/api/generate-cards`:**
  - Kiểm tra Network DevTools khi gọi AI: không bao giờ lộ `GEMINI_API_KEY` ở client.
  - Khi bật `AI_ACCESS_CODE` trên Vercel, gọi chưa có mã -> server trả `401` và UI hiển thị ô nhập mã truy cập.
- [ ] **AC-08 — Trợ lý AI đọc text / `.pdf` & duyệt thẻ nháp:**
  - Dán văn bản `< 150` ký tự -> bị chặn ở client.
  - Tải file `.pdf` `> 10 MB` -> báo lỗi ngay không làm treo tab; tải `.pdf` dạng ảnh scan -> báo lỗi không trích được chữ; tải `.pdf` có chữ hợp lệ -> trích text lên ô nhập liệu.
  - Tạo thẻ AI thành công -> chỉnh sửa nội dung 1 thẻ nháp, bỏ chọn 1 thẻ nháp, lưu vào bộ thẻ -> thẻ đã lưu xuất hiện trong bộ thẻ và bền vững qua `F5`.
- [ ] **AC-09 — Trang Báo cáo & Ôn lại tất cả câu sai:**
  - Mở tab `Báo cáo & Ôn sai` -> thấy tổng số thẻ cần ôn từng bộ, lịch sử các phiên `QuizSession` mới nhất ở trên cùng (gồm cả phiên `Tất cả câu sai` với `deckId: null`), và `Top câu hay sai`.
  - Bấm `Ôn lại tất cả câu sai (Quiz)` hoặc `(Lật thẻ)` -> ôn đúng các thẻ đang `needsReview === true`; sau khi hoàn thành tất cả, nút `Ôn lại tất cả câu sai` tự động vô hiệu hóa kèm thông báo trạng thái trống.
- [ ] **AC-10 — Build, kiểm thử & vận hành sạch:**
  - `npm test`, `npm run typecheck`, `npm run build` đều PASS 100%; bundle build tách chunk `pdfjs-dist` riêng; Console trình duyệt không có lỗi đỏ khi thao tác toàn luồng trên Vercel Preview.
