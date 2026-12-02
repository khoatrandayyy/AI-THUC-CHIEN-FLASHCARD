# Tài liệu thiết kế MVP: Ứng dụng Flashcard ôn tập cho sinh viên

- **Ngày lập:** 2026-12-02
- **Tham chiếu gốc:** `# SPEC-03 Ứng dụng flashcard ôn tập.md`
- **Trạng thái:** Đã được người dùng phê duyệt (chưa viết mã nguồn).

---

## 1. Mục tiêu & Lý do (Intent & Why)

Sinh viên cần một ứng dụng web gọn nhẹ để tự tạo bộ thẻ ghi nhớ từ bài giảng/ghi chú, luyện tập nhanh bằng hai hình thức **lật thẻ** và **làm quiz trắc nghiệm**, đồng thời theo dõi được các kiến thức bản thân hay trả lời sai để tập trung ôn lại trước kỳ thi.

Ứng dụng được tổ chức thành **5 module tách bạch** nhằm vừa phục vụ nhu cầu học tập cá nhân thực tế, vừa dễ phân chia công việc, nghiệm thu và deploy lên môi trường web công khai mà không cần dựng backend hay database server riêng.

---

## 2. Phạm vi MVP: Goals, Non-goals & Anti-goals

### Goals (Mục tiêu phải đạt trong MVP)
1. **Quản lý bộ thẻ & Lưu trữ cục bộ:** Tạo, sửa, xóa bộ thẻ và thẻ (bắt buộc 4 phương án); có 1–2 bộ thẻ mẫu khởi tạo sẵn; hỗ trợ Export/Import file `.json` để sao lưu và chuyển dữ liệu giữa các máy.
2. **Học tập (Lật thẻ + Quiz):** Lật thẻ xem đáp án đúng + lời giải; làm quiz 4 chọn 1 có xáo trộn phương án và chấm điểm phiên học.
3. **Trợ lý AI tạo thẻ:** Hỗ trợ dán văn bản bài học hoặc tải file `.pdf` (trích chữ ngay trên trình duyệt), gọi 1 Serverless Function để AI đề xuất thẻ nháp, cho phép kiểm tra/chỉnh sửa/xóa trước khi lưu vào bộ thẻ.
4. **Báo cáo & Ôn câu sai:** Ghi nhận thẻ sai từ cả Lật thẻ ("Chưa nhớ") và Quiz (chọn sai); hỗ trợ chế độ ôn riêng các câu sai; hiển thị báo cáo tiến độ, lịch sử điểm quiz và danh sách câu hay sai nhất.
5. **Nghiệm thu & Deploy:** Đóng gói sạch sẽ, deploy được lên Vercel với 1 Serverless Function bảo mật API key, kèm bộ thẻ mẫu và kịch bản nghiệm thu rõ ràng.

### Non-goals (Loại trừ khỏi MVP để giữ đúng mức Cơ bản)
- Không có hệ thống tài khoản, đăng nhập/đăng ký hay đồng bộ dữ liệu lên cloud.
- Không áp dụng thuật toán lặp lại ngắt quãng nâng cao (như SM-2 / Anki scheduling theo ngày hẹn).
- Không hỗ trợ OCR nhận diện chữ từ file PDF dạng ảnh scan hoặc tải trực tiếp ảnh slide/Word/PPTX lên AI.
- Không xây dựng mạng xã hội chia sẻ bộ thẻ công khai hay bảng xếp hạng nhiều người dùng.
- Không tích hợp thư viện biểu đồ phức tạp cho phần báo cáo (ưu tiên thẻ số liệu, thanh tiến độ và bảng tổng hợp rõ ràng).

### Anti-goals (Những điều tuyệt đối tránh)
- **Lộ API key AI ở frontend:** Tuyệt đối không gọi trực tiếp Gemini API từ trình duyệt hay nhúng key vào bundle client.
- **Mất kiểm soát chất lượng thẻ AI:** Không tự động lưu thẳng thẻ AI sinh ra vào bộ thẻ chính khi chưa qua bước kiểm tra và xác nhận của người học.
- **Đứng ứng dụng khi gặp PDF lỗi/nặng:** Không gửi nhị phân PDF thô qua Serverless Function gây vượt giới hạn payload hoặc timeout (~10s trên Vercel gói miễn phí).

---

## 3. Ràng buộc kỹ thuật & Vận hành (Constraints)

- **Dữ liệu thuần cục bộ:** Toàn bộ bộ thẻ, thẻ, trạng thái ôn và lịch sử quiz lưu trong **IndexedDB** của trình duyệt; không có database server.
- **Serverless đơn lẻ:** Chỉ có đúng **1 endpoint trung gian** (`POST /api/generate-cards`) chạy trên Vercel Serverless Function để giữ `GEMINI_API_KEY` ở biến môi trường server.
- **Giới hạn gói miễn phí Serverless:** Thời gian xử lý tối đa thường ngắn (~10 giây trên Vercel Hobby); cần giới hạn độ dài văn bản đầu vào mỗi lần gọi AI và số thẻ yêu cầu mỗi lượt.
- **Tính tương thích trình duyệt:** IndexedDB và `pdfjs-dist` chỉ chạy ở môi trường trình duyệt (client-side), không phụ thuộc SSR.

---

## 4. Các hướng tiếp cận đã cân nhắc (Approaches)

| Tiêu chí | Hướng 1: Vite + React (TS) + `idb` + Vercel Function *(Đã chọn)* | Hướng 2: Next.js App Router + Dexie.js + Route Handler | Hướng 3: Vite + React (TS) + IndexedDB thuần + Netlify Functions |
| :--- | :--- | :--- | :--- |
| **Kiến trúc** | SPA thuần client, chia 5 module trong `src/modules/`, `api/generate-cards.ts` cho Vercel, Gemini API. | Gộp UI `'use client'` và `app/api/generate-cards/route.ts` trong Next.js, query bằng Dexie ORM. | Tương tự Hướng 1 nhưng tự viết wrapper IndexedDB và dùng `netlify/functions/` + adapter đa AI. |
| **Ưu điểm** | Nhẹ, build nhanh, không dính bẫy SSR vs IndexedDB, chia 5 module rõ ràng để phát triển/nghiệm thu. | Chạy đồng thời web + API bằng `npm run dev`, Dexie có reactive query tiện lợi. | Ít phụ thuộc thư viện ngoài, linh hoạt đổi AI provider và nền tảng Netlify. |
| **Đánh đổi** | Cần `vercel dev` (hoặc Vite dev proxy) để test endpoint AI cục bộ; chuyển sang Netlify cần bọc lại handler. | Framework nặng so với app 100% client-side; dễ lỗi nếu nhầm ranh giới Server/Client component. | Tự quản lý transaction/migration IndexedDB dễ phát sinh bug; Netlify CLI local nặng hơn. |

**Lý do chọn Hướng 1:** Phù hợp nhất với mục tiêu MVP cơ bản, giữ ứng dụng nhẹ và nhanh, tách bạch rành mạch 5 module và đáp ứng đúng nhu cầu deploy nhanh lên Vercel với 1 Serverless Function.

---

## 5. Thiết kế chi tiết các phần đã chốt & Đề xuất kỹ thuật

*(Các mục đánh dấu **[Đề xuất kỹ thuật]** là phần người thiết kế điền hợp lý dựa trên những gì bạn đã chốt để builder có thể triển khai thống nhất.)*

### 5.1. Kiến trúc module tổng thể
- `src/shared/storage/` — Quản lý schema IndexedDB (qua `idb`), seed dữ liệu mẫu, export/import JSON.
- `src/modules/decks/` — Quản lý bộ thẻ, CRUD thẻ, màn hình danh sách bộ thẻ.
- `src/modules/study/` — Màn hình Lật thẻ và màn hình Làm quiz.
- `src/modules/ai-generator/` — Giao diện dán văn bản / tải PDF (`pdfjs-dist` lazy-load), gọi `/api/generate-cards`, duyệt & sửa thẻ nháp.
- `src/modules/analytics/` — Màn hình Báo cáo kết quả, thống kê câu hay sai và điều phối chế độ Ôn lại câu sai.
- `api/generate-cards.ts` — Vercel Serverless Function gọi Gemini API.

### 5.2. Mô hình dữ liệu & Lưu trữ (`src/shared/storage`)
Mỗi thẻ thống nhất cấu trúc bắt buộc 4 phương án để dùng chung cho cả Lật thẻ, Quiz và AI:

- **Deck (Bộ thẻ):**
  - `id: string` (UUID)
  - `title: string` (bắt buộc, không rỗng)
  - `description?: string`
  - `createdAt: number`, `updatedAt: number`
- **Card (Thẻ ghi nhớ):**
  - `id: string` (UUID)
  - `deckId: string`
  - `question: string` (mặt trước — bắt buộc)
  - `correctAnswer: string` (đáp án đúng — bắt buộc)
  - `distractors: [string, string, string]` (3 đáp án sai — bắt buộc đủ 3 phương án không rỗng)
  - `explanation?: string` (lời giải thích — tùy chọn)
  - `wrongCount: number` (mặc định `0`, cộng dồn lịch sử sai/chưa nhớ)
  - `needsReview: boolean` (mặc định `false`, bật `true` khi sai hoặc bấm "Chưa nhớ")
  - `createdAt: number`, `updatedAt: number`
- **QuizSession (Lịch sử lượt làm Quiz):**
  - `id: string` (UUID)
  - `deckId: string | null` *(`null` khi là phiên ôn tổng hợp tất cả câu sai xuyên bộ thẻ — [Đề xuất kỹ thuật])*
  - `deckTitle: string` *(lưu snapshot tên bộ thẻ hoặc `'Tất cả câu sai'` để báo cáo không bị mất ngữ cảnh nếu bộ thẻ bị đổi tên/xóa — [Đề xuất kỹ thuật])*
  - `mode: 'deck' | 'review-wrong'`
  - `totalQuestions: number`
  - `correctCount: number`
  - `wrongCardIds: string[]`
  - `completedAt: number`

**[Đề xuất kỹ thuật] Quy tắc Seed & Export/Import JSON:**
- **Seed dữ liệu mẫu:** Khi mở app lần đầu (IndexedDB chưa có bộ thẻ nào và chưa từng seed — dùng cờ metadata `seeded: true` để nếu người dùng chủ động xóa hết bộ thẻ thì không tự tạo lại), hệ thống nạp sẵn **2 bộ thẻ mẫu** cho sinh viên (ví dụ: 1 bộ về Kiến thức Lập trình Web cơ bản và 1 bộ về Tiếng Anh chuyên ngành IT, mỗi bộ 6–8 thẻ đầy đủ 4 phương án và lời giải).
- **Export JSON:** Cho phép xuất từng bộ thẻ hoặc toàn bộ các bộ thẻ ra file `.json` có trường `schemaVersion: 1` qua 2 tùy chọn (`includeProgress: boolean`): **"Chia sẻ bộ thẻ sạch"** (mặc định đặt lại `wrongCount: 0, needsReview: false`) và **"Sao lưu kèm tiến độ"** (giữ nguyên `wrongCount`, `needsReview`).
- **Import JSON:** Kiểm tra chặt chẽ `schemaVersion`, tên bộ thẻ, và mỗi thẻ phải có đủ `question`, `correctAnswer`, và đúng 3 `distractors` hợp lệ; nếu file sai định dạng thì báo lỗi cụ thể và không ghi đè dữ liệu cũ. Khi nhập bộ thẻ mới luôn cấp `id` mới (nếu trùng tên thì thêm hậu tố `(Imported)` để không ghi đè mất bộ đang có).

### 5.3. Module 1: Quản lý bộ thẻ (`src/modules/decks`)
- Tạo, sửa, xóa bộ thẻ (xóa bộ thẻ sẽ xóa kèm toàn bộ thẻ thuộc bộ đó trong IndexedDB sau khi hỏi xác nhận).
- Trong chi tiết bộ thẻ: xem danh sách thẻ, tìm kiếm nhanh theo từ khóa câu hỏi/đáp án **[Đề xuất kỹ thuật]**, tạo/sửa/xóa từng thẻ.
- Form tạo/sửa thẻ: kiểm tra bắt buộc nhập đủ Câu hỏi, Đáp án đúng và 3 Đáp án sai; Lời giải thích là tùy chọn.
- Nút kích hoạt nhanh từ trang bộ thẻ: **Lật thẻ**, **Làm quiz**, **Tạo bằng AI**, **Xuất JSON** và **Ôn câu sai** (nếu bộ có thẻ `needsReview === true`).

### 5.4. Module 2: Lật thẻ & Quiz (`src/modules/study`)
- **Chế độ Lật thẻ:**
  - Mặt trước chỉ hiển thị `question`.
  - Bấm lật thẻ để xem mặt sau: chỉ hiển thị `correctAnswer` và `explanation` (nếu có); **ẩn 3 đáp án nhiễu** để người học tập trung ghi nhớ kiến thức thuần túy.
  - Sau khi lật, hiển thị 2 nút tự đánh giá: **"Chưa nhớ"** (tăng `wrongCount += 1`, đặt `needsReview = true`) và **"Đã nhớ"** (nếu đang trong phiên *Ôn lại câu sai*, đặt `needsReview = false`; giữ nguyên `wrongCount`).
- **Chế độ Làm quiz:**
  - Xáo trộn thứ tự câu hỏi và xáo trộn vị trí 4 phương án (`correctAnswer` + 3 `distractors`) ở mỗi câu **[Đề xuất kỹ thuật]**.
  - Khi người học chọn 1 phương án: khóa lựa chọn câu đó, hiển thị ngay đáp án đúng/sai kèm `explanation` (nếu có). Nếu chọn sai, cập nhật `wrongCount += 1` và `needsReview = true` (hoặc lưu batch khi hoàn thành câu/phiên).
  - Sau câu cuối cùng: lưu bản ghi `QuizSession` vào IndexedDB và hiện màn hình tổng kết lượt thi (điểm `đúng/tổng`, `%`, danh sách câu làm sai kèm nút **"Ôn lại các câu sai vừa làm"**).
- **Quy tắc thoát hàng đợi câu sai:** Ở chế độ **"Ôn lại câu sai"** (áp dụng cho cả Lật thẻ lẫn Quiz), chỉ cần trả lời đúng (Quiz) hoặc bấm **"Đã nhớ"** (Lật thẻ) **1 lần** thì đặt `needsReview = false`, giữ nguyên `wrongCount` để phản ánh lịch sử các kiến thức hay sai.

### 5.5. Module 3: Trợ lý AI tạo thẻ (`src/modules/ai-generator` + `api/generate-cards.ts`)
- **Đầu vào phía trình duyệt:**
  - Hỗ trợ 2 cách nhập liệu: **dán văn bản trực tiếp** hoặc **chọn file `.pdf`**.
  - Khi chọn file `.pdf`, kiểm tra giới hạn đầu vào phía trình duyệt (tối đa **10 MB**, trích tối đa **30 trang** đầu để tránh treo tab trên máy cấu hình yếu — **[Đề xuất kỹ thuật]**), rồi lazy-load `pdfjs-dist` để trích xuất text và đổ nội dung vào khung văn bản cho người dùng xem lại, chỉnh sửa hoặc cắt gọn đoạn muốn tạo thẻ.
  - Nếu file `.pdf` là dạng ảnh scan (không trích xuất được text hoặc text rỗng), hiển thị thông báo rõ ràng hướng dẫn người dùng dán văn bản thủ công.
  - **[Đề xuất kỹ thuật] Giới hạn an toàn:** Văn bản gửi lên `/api/generate-cards` tối thiểu **150 ký tự** và tối đa **12.000 ký tự** (hiển thị bộ đếm ký tự và gợi ý bổ sung/cắt bớt nếu ngoài ngưỡng); chọn số lượng thẻ muốn sinh từ **3 đến 10 thẻ** (mặc định `5`). Nếu nội dung hợp lệ (`>= 150` ký tự) nhưng AI sinh được ít thẻ hơn số lượng yêu cầu thì vẫn trả về các thẻ hợp lệ và hiển thị thông báo rõ cho người học.
- **Serverless Function (`POST /api/generate-cards`):**
  - Nhận `{ text: string, count: number, language?: 'vi' | 'en' }` **[Đề xuất kỹ thuật]**.
  - Đọc `GEMINI_API_KEY` và `GEMINI_MODEL` (mặc định `gemini-2.5-flash`) từ biến môi trường server (không bao giờ trả key về client). Nếu thiếu key hoặc vượt giới hạn input, trả HTTP status và thông báo lỗi JSON rõ ràng.
  - **Bảo vệ quota bằng mã truy cập tùy chọn (`AI_ACCESS_CODE` — Lựa chọn B đã chốt):** Hỗ trợ biến môi trường tùy chọn `AI_ACCESS_CODE`. Nếu server có đặt `AI_ACCESS_CODE`, endpoint yêu cầu header `x-access-code` khớp mã (trả HTTP `401` khi thiếu/sai để giao diện AI hiển thị ô nhập mã và lưu tạm trong trình duyệt); nếu để trống biến này thì endpoint chạy mở (chỉ giới hạn độ dài `12.000` ký tự và `3–10` thẻ).
  - Gọi Gemini API với cấu hình ép trả về JSON chuẩn (Structured Output) gồm mảng `{ question, correctAnswer, distractors: [string, string, string], explanation }`.
  - Validate kết quả AI trước khi trả về client: lọc bỏ/báo lỗi các item thiếu đủ 3 `distractors` hoặc trùng đáp án đúng.
- **Bước kiểm tra & chỉnh sửa trước khi lưu:**
  - Hiển thị danh sách thẻ nháp do AI đề xuất; cho phép tick chọn/bỏ chọn, sửa trực tiếp nội dung câu hỏi, đáp án đúng, 3 đáp án sai và lời giải của từng thẻ, chọn **lưu vào bộ thẻ có sẵn** hoặc **tạo bộ thẻ mới**.

### 5.6. Module 4: Báo cáo & Ôn câu sai (`src/modules/analytics`)
- **Trang Báo cáo tổng hợp:**
  - Tổng quan các bộ thẻ và số lượng thẻ đang ở trạng thái **cần ôn lại** (`needsReview === true`) theo từng bộ.
  - **Lịch sử các lượt làm Quiz:** danh sách xếp từ mới nhất (thời gian, tên bộ thẻ, chế độ, điểm số `đúng/tổng` và `%`).
  - **Top câu hay sai nhất:** danh sách các thẻ có `wrongCount > 0` sắp xếp giảm dần theo `wrongCount` (kèm tên bộ thẻ và trạng thái hiện đang cần ôn hay đã nhớ).
- **Điều phối Ôn câu sai:**
  - Có nút **"Ôn lại tất cả câu sai"** trên màn hình Báo cáo và nút **"Ôn câu sai"** trong từng bộ thẻ (nếu bộ đó có thẻ `needsReview === true`).
  - Cho phép người học chọn ôn số câu sai đó bằng **Lật thẻ** hoặc **Làm quiz**.

### 5.7. Module 5: Nghiệm thu & Deploy
- Cấu hình build tĩnh Vite + Vercel Serverless Function tại `api/generate-cards.ts`.
- Cung cấp file `.env.example` ghi rõ `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash` và `AI_ACCESS_CODE` (tùy chọn), kèm hướng dẫn chạy thử local + deploy Vercel.
- Danh sách tiêu chí nghiệm thu tối thiểu (sẽ cụ thể hóa thành test case trong giai đoạn lập kế hoạch):
  1. Mở app lần đầu thấy bộ thẻ mẫu, tạo/sửa/xóa bộ thẻ và thẻ hoạt động bền qua F5 (IndexedDB).
  2. Lật thẻ ẩn 3 đáp án nhiễu, Quiz xáo 4 phương án và lưu lịch sử điểm.
  3. Trả lời sai ở Quiz hoặc bấm "Chưa nhớ" ở Lật thẻ làm thẻ xuất hiện trong danh sách Ôn câu sai & Báo cáo; ôn đúng lại 1 lần thì rời khỏi hàng đợi cần ôn nhưng vẫn giữ `wrongCount`.
  4. Dán text hoặc tải PDF có chữ tạo ra danh sách thẻ nháp từ `/api/generate-cards`, chỉnh sửa được trước khi lưu; tải PDF scan báo lỗi rõ ràng.
  5. Export bộ thẻ ra `.json`, xóa bộ đó rồi Import lại thành công; deploy được lên Vercel với biến môi trường `GEMINI_API_KEY`.

---

## 6. Quyết định kỹ thuật đã chốt & Phần để lại cho người triển khai

**Đã chốt bổ sung:**
- **UI/CSS:** Dùng **Tailwind CSS** để dựng giao diện sạch, responsive cho desktop/mobile.
- **Điều hướng màn hình:** Dùng **Hash routing gọn nhẹ trong `App.tsx`** (không thêm thư viện router ngoài).
- **Model AI:** Dùng **`gemini-2.5-flash`** (cấu hình qua biến môi trường `GEMINI_MODEL`, mặc định `gemini-2.5-flash`).
- **Export JSON:** Có đủ 2 tùy chọn qua cờ `includeProgress`: **"Chia sẻ bộ thẻ sạch"** và **"Sao lưu kèm tiến độ"**.
- **Kiểm thử & Nghiệm thu:** Dùng **Vitest (`fake-indexeddb`)** cho unit/integration test kết hợp **checklist kiểm thử thủ công trên Vercel Preview** (không dùng Playwright E2E cho MVP).

**Còn để lại cho người triển khai (Builder):**
- Bố cục chi tiết từng màn hình, bảng màu Tailwind và tinh chỉnh prompt sinh câu hỏi trắc nghiệm tiếng Việt/tiếng Anh.
- Soạn nội dung chi tiết cho 2 bộ thẻ mẫu ban đầu.
