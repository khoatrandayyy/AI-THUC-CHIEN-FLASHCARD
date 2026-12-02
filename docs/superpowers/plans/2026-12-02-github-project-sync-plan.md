# Kế hoạch đồng bộ SRS & MVP Plan lên GitHub Project #5 (`FLASHCARD`)

- **Ngày lập:** 2026-12-02
- **Trạng thái:** Sẵn sàng rà soát trước khi chạy đồng bộ thật (chưa tạo issue hay sửa đổi GitHub Project).
- **GitHub Project đích:** https://github.com/users/khoatrandayyy/projects/5
  - **Owner:** `khoatrandayyy` | **Number:** `5` | **Title:** `FLASHCARD` | **Node ID:** `PVT_kwHOEfZLmc4BuM2P`
- **Repository đích dự kiến:** https://github.com/khoatrandayyy/AI-THUC-CHIEN-FLASHCARD *(hiện đang trống, `0` issues)*
- **Tài liệu nguồn (SRS & Plan đã duyệt):**
  - [# SPEC-03 Ứng dụng flashcard ôn tập.md](file:///d:/Flashcard/#%20SPEC-03%20%E1%BB%A8ng%20d%E1%BB%A5ng%20flashcard%20%C3%B4n%20t%E1%BA%ADp.md)
  - [2026-12-02-flashcard-mvp-design.md](file:///d:/Flashcard/docs/superpowers/specs/2026-12-02-flashcard-mvp-design.md)
  - [2026-12-02-flashcard-mvp.md](file:///d:/Flashcard/docs/superpowers/plans/2026-12-02-flashcard-mvp.md)

---

## 1. Mục tiêu đồng bộ

Chuyển toàn bộ đặc tả SRS đã phê duyệt (5 module, 10 tiêu chí nghiệm thu `AC-01` → `AC-10`, các ràng buộc kỹ thuật và bằng chứng kiểm thử) thành hệ thống công việc có cấu trúc trên GitHub Project **FLASHCARD (#5)**, bảo đảm:
1. Mỗi hạng mục trong SRS đều có **AC ID**, **In/Output**, **File dự kiến**, **Phụ thuộc**, **Cách kiểm tra**, **Bằng chứng** và **Điều kiện chuyển nghiệm thu**.
2. Toàn bộ trường phân loại có sẵn của Project #5 (`Status`, `Priority`, `Size`, `Milestone`, `Labels`, `Parent/Sub-issues`) được điền nhất quán, không tạo trùng lặp khi chạy lại.
3. Giữ nguyên ràng buộc của dự án: **không dùng dữ liệu giả hay `localStorage` thay cho IndexedDB thật**.

---

## 2. Cấu trúc trường dữ liệu thực tế trên GitHub Project #5

*(Thông tin đọc trực tiếp từ Project `PVT_kwHOEfZLmc4BuM2P`; hiện Project đang có `0` items.)*

### 2.1. Các trường Single-Select & Option IDs
- **`Status`** (`PVTSSF_lAHOEfZLmc4BuM2PzhsSc6Y`):
  - `Backlog`: `f75ad846`
  - `Ready`: `61e4505c`
  - `In progress`: `47fc9ee4`
  - `In review`: `df73e18b`
  - `Done`: `98236657`
- **`Priority`** (`PVTSSF_lAHOEfZLmc4BuM2PzhsSdCs`):
  - `P0`: `79628723` *(Lõi bắt buộc cho MVP)*
  - `P1`: `0a877460` *(Tính năng AI / Deploy)*
  - `P2`: `da944a9c` *(Cải tiến bổ sung nếu còn thời gian)*
- **`Size`** (`PVTSSF_lAHOEfZLmc4BuM2PzhsSdCw`):
  - `XS`: `6c6483d2` | `S`: `f784b110` | `M`: `7515a9f1` | `L`: `817d0097` | `XL`: `db339eb2`

### 2.2. Milestones & Labels đề xuất trên Repository `AI-THUC-CHIEN-FLASHCARD`
- **Milestones (3 chặng):**
  1. `M1: Storage & Quản lý bộ thẻ` — Phủ `AC-01`, `AC-02`, `AC-03`
  2. `M2: Học tập (Lật thẻ, Quiz) & Trợ lý AI` — Phủ `AC-04`, `AC-05`, `AC-06`, `AC-07`, `AC-08`
  3. `M3: Báo cáo, Ôn câu sai & Deploy Vercel` — Phủ `AC-06`, `AC-09`, `AC-10`
- **Labels bổ sung** *(bên cạnh các nhãn mặc định sẵn có như `documentation`, `enhancement`, `bug`)*:
  - `type:srs-epic` (`#5319e7`) — Epic đại diện cho 1 module trong SRS
  - `module:storage` (`#0e8a16`) — IndexedDB, seed, Export/Import JSON
  - `module:decks` (`#1d76db`) — CRUD bộ thẻ & thẻ 4 phương án
  - `module:study` (`#fbca04`) — Lật thẻ & Quiz
  - `module:ai` (`#d93f0b`) — `/api/generate-cards` & trích xuất PDF
  - `module:analytics` (`#006b75`) — Báo cáo & Ôn lại câu sai
  - `module:deploy` (`#c2e0c6`) — Nghiệm thu & Deploy Vercel

---

## 3. Bảng ánh xạ SRS → Epics & Tasks trên GitHub Project #5

Tổng cộng đồng bộ **5 Epics (Parent Issues) + 8 Tasks (Sub-issues) = 13 items**, phủ đủ `10/10` AC IDs (`AC-01` → `AC-10`).

| Mã | Loại | Tiêu đề đề xuất trên GitHub | AC ID | Milestone | Labels | Status | Priority | Size | Phụ thuộc |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **E1** | Epic | `[Epic] Module 1: Quản lý bộ thẻ & IndexedDB Storage` | `AC-01`, `AC-02`, `AC-03` | `M1` | `type:srs-epic`, `module:storage`, `module:decks` | `Ready` | `P0` | `L` | — |
| **T1.1** | Task | `[Storage] Khởi tạo Vite/React/TS/Tailwind/Vitest & tầng IndexedDB thật (idb)` | `AC-01`, `AC-02`, `AC-03` | `M1` | `module:storage`, `enhancement` | `Ready` | `P0` | `M` | — |
| **T1.2** | Task | `[Decks] UI & nghiệp vụ Quản lý bộ thẻ, thẻ 4 phương án, Export/Import JSON` | `AC-01`, `AC-02`, `AC-03` | `M1` | `module:decks`, `enhancement` | `Ready` | `P0` | `M` | `T1.1` |
| **E2** | Epic | `[Epic] Module 2: Lật thẻ & Làm Quiz` | `AC-04`, `AC-05`, `AC-06` | `M2` | `type:srs-epic`, `module:study` | `Backlog` | `P0` | `L` | `E1` |
| **T2.1** | Task | `[Study] Bộ xử lý học tập (studyEngine) & Chế độ Lật thẻ ẩn 3 đáp án nhiễu` | `AC-04`, `AC-06` | `M2` | `module:study`, `enhancement` | `Backlog` | `P0` | `M` | `T1.1` |
| **T2.2** | Task | `[Study] Chế độ Làm Quiz xáo 4 phương án, giải thích & lưu QuizSession` | `AC-05`, `AC-06` | `M2` | `module:study`, `enhancement` | `Backlog` | `P0` | `M` | `T1.1`, `T2.1` |
| **E3** | Epic | `[Epic] Module 3: Trợ lý AI tạo thẻ (PDF + Vercel Serverless)` | `AC-07`, `AC-08` | `M2` | `type:srs-epic`, `module:ai` | `Backlog` | `P1` | `XL` | `E1` |
| **T3.1** | Task | `[AI-API] Vercel Function POST /api/generate-cards (gemini-2.5-flash & AI_ACCESS_CODE)` | `AC-07` | `M2` | `module:ai`, `enhancement` | `Backlog` | `P1` | `M` | `T1.1` |
| **T3.2** | Task | `[AI-UI] Trích xuất PDF lazy-load (pdfjs-dist) & màn hình duyệt/sửa thẻ nháp` | `AC-08` | `M2` | `module:ai`, `enhancement` | `Backlog` | `P1` | `L` | `T1.2`, `T3.1` |
| **E4** | Epic | `[Epic] Module 4: Báo cáo kết quả, Ôn câu sai & Hash Routing` | `AC-06`, `AC-09` | `M3` | `type:srs-epic`, `module:analytics` | `Backlog` | `P0` | `M` | `E2`, `E3` |
| **T4.1** | Task | `[Analytics] Dashboard Báo cáo, Top câu hay sai, Ôn tất cả câu sai (deckId: null) & App.tsx` | `AC-06`, `AC-09` | `M3` | `module:analytics`, `enhancement` | `Backlog` | `P0` | `M` | `T1.2`, `T2.2`, `T3.2` |
| **E5** | Epic | `[Epic] Module 5: Nghiệm thu toàn diện & Deploy Vercel` | `AC-10` | `M3` | `type:srs-epic`, `module:deploy`, `documentation` | `Backlog` | `P1` | `S` | `E4` |
| **T5.1** | Task | `[Deploy] Tài liệu README, .env.example, vercel.json & Checklist nghiệm thu AC-01..AC-10` | `AC-10` | `M3` | `module:deploy`, `documentation` | `Backlog` | `P1` | `S` | `T3.1`, `T4.1` |

---

## 4. Mẫu nội dung chuẩn (Issue Body Template) khi đồng bộ từng Task

Mỗi Issue tạo ra phải chứa đủ 7 mục sau (lấy nguyên giá trị từ [2026-12-02-flashcard-mvp.md](file:///d:/Flashcard/docs/superpowers/plans/2026-12-02-flashcard-mvp.md)) để bất kỳ ai đọc trên GitHub Project đều nghiệm thu được ngay:

```markdown
## Mục tiêu
[Mô tả 1-2 câu theo Task tương ứng trong plan]

## Tiêu chí nghiệm thu (AC ID)
- `AC-xx`: [Nội dung AC cụ thể]

## In / Output & Hợp đồng dữ liệu
- **Input:** [Dữ liệu/hàm đầu vào]
- **Output:** [Hàm, component, endpoint hoặc dữ liệu IndexedDB đầu ra]

## File dự kiến
- Create/Modify: `...`
- Test: `...`

## Phụ thuộc & Ràng buộc
- Phụ thuộc issue: #...
- Ràng buộc bắt buộc: Lưu persistence thật bằng IndexedDB (`idb`), không dùng `localStorage` hay dữ liệu giả thay thế.

## Cách kiểm tra & Bằng chứng cần đính kèm
- [ ] Chạy lệnh test: `npx vitest run ...` (đính kèm log PASS)
- [ ] Kiểm tra thủ công trên trình duyệt / F5 giữ nguyên dữ liệu IndexedDB

## Điều kiện chuyển nghiệm thu (`In review` -> `Done`)
- Pass 100% test cases liên quan, `npx tsc --noEmit` không lỗi, có bằng chứng đính kèm trong comment trước khi đóng issue.
```

---

## 5. Kế hoạch các bước thực hiện đồng bộ lên GitHub Project #5

### Bước 1: Chuẩn bị & Kiểm tra điều kiện tiên quyết
- **Mục tiêu:** Đảm bảo CLI `gh` có quyền `project` + `repo`, và chốt nơi lưu issue (Repo `AI-THUC-CHIEN-FLASHCARD` hay Draft Issues).
- **Lệnh kiểm tra:**
  ```powershell
  gh auth status
  gh project view 5 --owner khoatrandayyy --format json
  gh repo view khoatrandayyy/AI-THUC-CHIEN-FLASHCARD --json name,isEmpty,url
  ```
- **Lưu ý quan trọng:** Hiện repository `khoatrandayyy/AI-THUC-CHIEN-FLASHCARD` đang trống (`isEmpty: true`). Nếu muốn link trực tiếp file spec/plan trong issue trên GitHub, cần đẩy nhánh đầu tiên chứa `docs/superpowers/specs/` và `docs/superpowers/plans/` (hoặc nhúng tóm tắt trực tiếp vào Issue Body + Project README).

### Bước 2: Cập nhật thông tin Project #5 & Liên kết Repository
- **Mục tiêu:** Cập nhật mô tả ngắn, README tổng quan SRS cho Project `FLASHCARD` và liên kết Project #5 với repo `AI-THUC-CHIEN-FLASHCARD`.
- **Lệnh dự kiến:**
  ```powershell
  gh project edit 5 --owner khoatrandayyy `
    --description "MVP Flashcard ôn tập cho sinh viên: React + TS + Tailwind + IndexedDB + Vercel Serverless (Gemini)"
  gh project link 5 --owner khoatrandayyy --repo khoatrandayyy/AI-THUC-CHIEN-FLASHCARD
  ```

### Bước 3: Khởi tạo Labels & Milestones trên `AI-THUC-CHIEN-FLASHCARD` (Idempotent)
- **Mục tiêu:** Tạo đủ 7 labels phân loại (`type:srs-epic`, `module:*`) bằng cờ `--force` và 3 milestones (`M1`, `M2`, `M3`) nếu chưa tồn tại.
- **Cách kiểm tra tránh trùng:** Kiểm tra danh sách milestone qua `gh api repos/khoatrandayyy/AI-THUC-CHIEN-FLASHCARD/milestones` trước khi `POST` tạo mới.

### Bước 4: Tạo 5 Epic Issues & 8 Task Issues, gắn quan hệ Sub-issue và đưa vào Project #5
- **Mục tiêu:**
  1. Kiểm tra danh sách issue hiện có (`gh issue list -R khoatrandayyy/AI-THUC-CHIEN-FLASHCARD --state all`) để **bỏ qua nếu tiêu đề đã tồn tại** (chống tạo trùng khi chạy lại).
  2. Tạo 5 Epic issues trước, lấy `number`/`id` -> tạo 8 Task issues có nhãn, milestone và body theo mẫu mục 4 -> liên kết Sub-issue vào Epic cha qua GitHub REST/GraphQL (`sub_issues`).
  3. Thêm cả 13 issues vào Project #5 bằng `gh project item-add 5 --owner khoatrandayyy --url <issue_url> --format json` và lưu lại `itemId` của từng issue.

### Bước 5: Cập nhật đầy đủ `Status`, `Priority`, `Size` cho cả 13 items trên Project #5
- **Mục tiêu:** Gán đúng Option ID của Project `PVT_kwHOEfZLmc4BuM2P` (theo bảng mục 3):
  ```powershell
  # Ví dụ mẫu cho 1 item:
  gh project item-edit --project-id PVT_kwHOEfZLmc4BuM2P --id <ITEM_ID> `
    --field-id PVTSSF_lAHOEfZLmc4BuM2PzhsSc6Y --single-select-option-id 61e4505c # Ready
  gh project item-edit --project-id PVT_kwHOEfZLmc4BuM2P --id <ITEM_ID> `
    --field-id PVTSSF_lAHOEfZLmc4BuM2PzhsSdCs --single-select-option-id 79628723 # P0
  gh project item-edit --project-id PVT_kwHOEfZLmc4BuM2P --id <ITEM_ID> `
    --field-id PVTSSF_lAHOEfZLmc4BuM2PzhsSdCw --single-select-option-id 7515a9f1 # M
  ```
- **Gợi ý thực thi an toàn:** Viết 1 script PowerShell/Node tạm chạy trong bước đồng bộ đọc cấu trúc JSON và kiểm tra tồn tại trước khi ghi, rồi in bảng ánh xạ `AC ID -> Issue # -> Project Item ID`.

### Bước 6: Kiểm tra & Nghiệm thu sau đồng bộ
- **Cách kiểm tra:**
  ```powershell
  gh project item-list 5 --owner khoatrandayyy --format json
  gh issue list -R khoatrandayyy/AI-THUC-CHIEN-FLASHCARD --json number,title,milestone,labels
  ```
- **Bằng chứng đạt:**
  - `gh project item-list 5` trả về đúng `13` items (`5` Epics + `8` Tasks), không có item rỗng `Status` / `Priority` / `Size`.
  - Toàn bộ `10/10` mã `AC-01` → `AC-10` đều xuất hiện trong danh sách issue.
  - Project board hiển thị đúng: **E1, T1.1, T1.2** nằm ở cột `Ready`; các module phụ thuộc (**E2–E5, T2.1–T5.1**) nằm ở cột `Backlog`.

---

## 6. Quy tắc đồng bộ trạng thái trong suốt quá trình triển khai code

| Sự kiện thực tế khi code | Trạng thái Issue Repo | Cột `Status` trên Project #5 | Yêu cầu bắt buộc khi chuyển cột |
| :--- | :--- | :--- | :--- |
| Bắt đầu triển khai task | `Open` | `In progress` (`47fc9ee4`) | Gán Assignee, tạo nhánh/PR liên kết issue |
| Hoàn thành code + pass unit test | `Open` | `In review` (`df73e18b`) | Đính kèm log `vitest` & `tsc --noEmit` vào comment/PR |
| Đạt toàn bộ AC & kiểm tra IndexedDB thật | `Closed` | `Done` (`98236657`) | Đủ bằng chứng nghiệm thu theo từng task, merge vào nhánh chính |

---

## 7. Phần cần quyền & Quyết định nhỏ cần xác nhận trước khi bấm nút đồng bộ thật

1. **Quyền GitHub hiện tại:** Tài khoản `khoatrandayyy` trên máy đã đăng nhập `gh` với đủ scope `repo`, `project` — **đủ quyền chạy đồng bộ ngay khi bạn cho phép**.
2. **Điểm cần bạn chốt trước khi chạy lệnh đồng bộ thật:**
   - **Hình thức tạo item:** Tạo **Issues thật trong repo `khoatrandayyy/AI-THUC-CHIEN-FLASHCARD` rồi gắn vào Project #5** *(Khuyên dùng — có Labels, Milestones, Sub-issues, PR tracking)* hay chỉ tạo **Draft Issues trên Project #5** (nếu chưa muốn tạo issue vào repo)?
   - **Ngày dự kiến (`Start date` / `Target date`) & `Assignees`:** Bạn có muốn gán sẵn `khoatrandayyy` làm Assignee và đặt lịch `Start date` / `Target date` cho `M1`, `M2`, `M3` không, hay để trống rồi cập nhật tay trên bảng GitHub Project?
   - **Đồng bộ file `.md` lên repo:** Hiện `khoatrandayyy/AI-THUC-CHIEN-FLASHCARD` đang trống (`isEmpty: true`); khi thực hiện đồng bộ, bạn có muốn khởi tạo git và push trước 3 file tài liệu (`SPEC-03`, spec thiết kế, plan triển khai + plan đồng bộ) lên nhánh `main` của repo đó để issue trỏ link trực tiếp được không?
