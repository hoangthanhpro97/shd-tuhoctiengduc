# Báo cáo Thực thi & Nghiệm thu Phase 1 — SHD Learning Intelligence Dashboard (`M01`)

- **Trạng thái ghi nhận:** **Technical Conditional PASS** (chờ Product Owner UAT trực tiếp trên trình duyệt; chưa công nhận `UAT Passed` / `Production Ready`; chưa triển khai Phase 2).
- **Mốc commit nền:** `05038cda47d6d164b15fd95b312e9843206f54a6` (`main`, giữ nguyên trên working tree chưa commit / chưa push).
- **Phạm vi thực thi:** **Phase 1 ONLY** (`Executive Overview + Native SVG Charts + Action Center + Operational Status` hoàn toàn trong `apps/admin/**` + hồ sơ thiết kế/nghiệm thu tại `docs/admin/dashboard/`).
- **Kế hoạch Phase 2:** Xem [PHASE_02_READINESS_PLAN.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/PHASE_02_READINESS_PLAN.md) (`P2-DB-VIEWS` + `P2-01` → `P2-07`, chưa viết code).

---

## 1. Bằng chứng Ảnh chụp Thực tế & Hướng dẫn PO Tự Kiểm tra Cục bộ

### 1.1. Danh sách 10 Ảnh chụp Thực tế (Playwright Chromium trên `@shd/admin` `next start` nối Neon DB)
Toàn bộ ảnh gốc được lưu gọn ngoài git (không làm phình kho mã nguồn) tại thư mục:
`C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase1-screenshots\`

| Hạng mục kiểm tra | Viewport / Ngữ cảnh | Đường dẫn ảnh tuyệt đối |
| :--- | :---: | :--- |
| 1a. Dashboard **BEFORE** (`admin`) | `1366×768` | `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase1-screenshots\before-1366x768.png` |
| 1b. Dashboard **AFTER** (`admin`) | `1366×768` | `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase1-screenshots\after-1366x768.png` |
| 2a. Dashboard **AFTER** Desktop Wide | `1440×900` | `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase1-screenshots\after-1440x900.png` |
| 2b. Dashboard **AFTER** Desktop FHD | `1920×1080` | `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase1-screenshots\after-1920x1080.png` |
| 3a. Dashboard **AFTER** vai trò **Giảng viên (`teacher`)** | `1366×768` | `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase1-screenshots\after-teacher-1366x768.png` |
| 3b. Dashboard **AFTER** vai trò **Tư vấn viên (`advisor`)** | `1366×768` | `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase1-screenshots\after-advisor-1366x768.png` |
| 4. Tab **`Học thuật`** (`Top câu hỏi hay sai nhất`) | `1366×768` | `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase1-screenshots\after-tab-academic-1366x768.png` |
| 5. Ngăn kéo **`MissingResultsDrawer`** đang mở | `1366×768` | `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase1-screenshots\after-drawer-1366x768.png` |
| 6a. Giao diện Tablet | `768×1024` | `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase1-screenshots\after-768x1024.png` |
| 6b. Giao diện Mobile | `390×844` | `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase1-screenshots\after-390x844.png` |

### 1.2. Cách Product Owner Mở Kiểm tra Trực tiếp trên Trình duyệt
- **Chạy server local:**
  ```powershell
  pnpm --filter @shd/admin dev
  ```
- **URL truy cập:** `http://localhost:3001` (trang đăng nhập: `http://localhost:3001/login`).
- **Chuyển nhanh vai trò khi kiểm thử Demo:**
  - Nếu `.env` đang bật `SHD_RUNTIME_STAGE=demo` và `ALLOW_ADMIN_DEMO_LOGIN=true`, thanh **Đổi vai trò** (`Quản trị viên` · `Giảng viên` · `Tư vấn viên`) xuất hiện ngay trên Top Header của `AdminShell` để bấm chuyển 1 chạm.
  - Để kiểm thử đầy đủ cả **`dpo@shd.edu.vn`** và **`auditor@shd.edu.vn`** (hoặc khi đặt `ALLOW_ADMIN_DEMO_LOGIN=false`), đăng nhập tại `http://localhost:3001/login` bằng `5` tài khoản nhân sự đã seed từ [scripts/seed-staff-users.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/seed-staff-users.mjs) (`admin@shd.edu.vn`, `teacher@shd.edu.vn`, `advisor@shd.edu.vn`, `dpo@shd.edu.vn`, `auditor@shd.edu.vn`).

---

## 2. Danh sách Tệp Tác động & Xác nhận Khóa Phạm vi

- **Khóa phạm vi:** `git diff --name-only -- apps/web packages` **rỗng 100%**. Không sửa `packages/db/drizzle/**`, `scripts/**`, hay 7 tệp phòng thi đóng băng.
- **Tệp đã sửa (`5`):**
  1. [apps/admin/app/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/page.tsx)
  2. [apps/admin/components/DashboardClient.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/DashboardClient.tsx) *(đã bổ sung nhãn `Snapshot kiểm toán · 05038cd` ngay trên khối `Mức độ sẵn sàng dữ liệu`)*
  3. [apps/admin/components/ui/index.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/index.ts)
  4. [apps/admin/lib/server/kpi-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/kpi-service.ts)
  5. [apps/admin/tests/wp05-kpi-dashboard.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/wp05-kpi-dashboard.test.tsx)
- **Tệp mới tạo (`11` code/test + `8` docs tại `docs/admin/dashboard/`):**
  - `apps/admin/lib/dashboard-analytics.ts`, `apps/admin/components/ui/charts/{Sparkline,TrendComparisonChart,DonutChart,CohortFunnelChart,DistributionBarChart,index}.tsx`, `apps/admin/components/dashboard/{ExecutiveKpiCard,MissingResultsDrawer,DashboardPreviewTabs}.tsx`, `apps/admin/tests/phase01-learning-intelligence.test.tsx`.
  - `docs/admin/dashboard/{DASHBOARD_MASTER_SPEC,KPI_DEFINITION_MATRIX,DATA_SOURCE_MAPPING,ROLE_BASED_DASHBOARD,IMPLEMENTATION_PLAN,ACCEPTANCE_CRITERIA,PHASE_01_IMPLEMENTATION_REPORT,PHASE_02_READINESS_PLAN}.md`.
- **Dọn script tạm:** Toàn bộ script `.mjs` tạm đã được chạy xong và dọn sạch; không còn bất kỳ script tạm nào trong repo hay thư mục scratch.

---

## 3. Chẩn đoán Chỉ đọc 5 Lượt `submitted` Thiếu `results` & Minh bạch Denominator

Truy vấn `BEGIN READ ONLY` trên Neon PostgreSQL (0 PII, **KHÔNG xóa, sửa hay chấm lại**):

| Mã lượt thi (rút gọn) | `exam_id` (`exam_code`) | `started_at` (UTC) | `submitted_at` (UTC) | Thời lượng | Số `attempt_answers` | `has_learner` |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| `b3563338…` | `4bd606ef-87ae-4924-96d7-01c76afd683c` (`goethe-b1-test-02`) | `2026-12-03T13:40:01.361Z` | `2026-12-03T13:40:01.399Z` | **38 ms** | **0** | `false` |
| `e7a707cc…` | `4bd606ef-87ae-4924-96d7-01c76afd683c` (`goethe-b1-test-02`) | `2026-12-02T10:20:19.941Z` | `2026-12-02T10:20:19.980Z` | **39 ms** | **0** | `false` |
| `b2b4dff9…` | `dcaff5e5-1ceb-442e-9b36-7423f9c7c10b` (`osd-b2-test-04`) | `2026-12-02T05:32:39.638Z` | `2026-12-02T05:32:39.674Z` | **36 ms** | **0** | `false` |
| `0b672efb…` | `dcaff5e5-1ceb-442e-9b36-7423f9c7c10b` (`osd-b2-test-04`) | `2026-12-02T03:18:49.453Z` | `2026-12-02T03:18:49.492Z` | **39 ms** | **0** | `false` |
| `a3cca226…` | `dcaff5e5-1ceb-442e-9b36-7423f9c7c10b` (`osd-b2-test-04`) | `2026-11-30T04:07:33.662Z` | `2026-11-30T04:07:33.717Z` | **55 ms** | **0** | `false` |

- **Kết luận & Thừa nhận trung thực:**
  - Cả 5 lượt đều là **phiên nộp rỗng tốc độ máy (`36–55 ms`, `0` câu trả lời, `has_learner = false`)** từ các lượt kiểm thử API/smoke ban đầu, không phải đề tự luận.
  - Do bảng `exam_attempts` chưa có cột phân loại môi trường/kiểm thử kỹ thuật (`data_origin` / `is_technical_test`), **tỷ lệ hoàn thành `78%` (`7/9`) hiện vẫn đang bao gồm cả `5` lượt nộp rỗng này**.
  - **Đề xuất cho giai đoạn sau:** Khi bổ sung schema mở rộng (sau R1), gắn cờ `origin_channel = 'real' | 'smoke_test'` hoặc tách bộ lọc loại phiên nộp `< 5 giây & 0 câu trả lời` sang chỉ số riêng trong `P2-03` thay vì tự ý xóa dữ liệu lịch sử.
- **Đánh giá lại nhóm Academic KPI:** Dù 9 KPI `AC-01..AC-09` đều có nguồn bảng sẵn sàng, tập dữ liệu chấm hiện tại chỉ có `n = 2` (`1` Full Test đạt `1.7%` và `1` Skill-only) nên mọi kết luận học thuật đều mang nhãn cỡ mẫu nhỏ hoặc `N/A`, còn `AC-09` giữ nhiệm vụ phơi bày 5 lượt thiếu kết quả qua `MissingResultsDrawer`.

---

## 4. Ma trận Phân tầng KPI (`40 / 14 / 6 / 5`), Nguồn `DATA_READINESS_BREAKDOWN` & Đối soát SQL → API → UI

- Khối **`Mức độ sẵn sàng dữ liệu`** hiển thị rõ nhãn **`Snapshot kiểm toán · 05038cd`** (`40` khả dụng · `14` một phần · `6` cần tracking · `5` chờ tích hợp; tổng `65`), tránh hiểu nhầm đây là bộ đếm realtime.
- **Đối soát SQL → API (`/api/v1/dashboard`) → UI (`100%` khớp trên Neon DB):**
  - `range=all`: `Người bắt đầu thi = 4` (khớp Funnel `S1 = 4`), `Lượt thi = 9` (Donut `Goethe B1: 4`, `ÖSD B1: 2`, `ÖSD B2: 3`), `Đã nộp bài = 7 (78%)`, `Đã chấm điểm = 2` (`Cần đối soát 5 lượt`), `Lead đủ điều kiện = 0` (`Trên 1 Lead thật`), `Đề đã xuất bản = 31` (`31/47`).
  - `range=30d`: kỳ trước `= 0` → **`Kỳ nền mới`** (`deltaPct: null`, không chia `0`).
  - `range=7d` (`03/12–09/12` GMT+7): `3` vs kỳ trước `6` → **`-3 (-50%) vs kỳ trước`**.

---

## 5. Tổng hợp Test, Build, DB Integration Tests `SKIPPED` & Trạng thái 5 SVG Charts

- **`pnpm test` (`43` files PASS, `261` tests PASS, `1` file / `2` tests `SKIPPED`, `0` FAIL):**
  - [phase01-learning-intelligence.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/phase01-learning-intelligence.test.tsx): kiểm chứng `Period Comparison`, `Daily Trend`, **tất cả 5 SVG charts** (`Sparkline`, `TrendComparisonChart`, `DonutChart`, `CohortFunnelChart`, `DistributionBarChart`) ở các trạng thái `ready`, `loading`, `empty`, `error`, `insufficient_data` / `N/A` (không sinh số liệu giả), trục Y số nguyên và **RBAC đủ 5 vai trò**.
  - [exam-ui-freeze-guard.test.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/tests/exam-ui-freeze-guard.test.ts): **`9/9 PASS`** (SHA-256 7 tệp phòng thi đóng băng nguyên vẹn).
  - **Giải thích 2 bài test `SKIPPED`:** Nằm tại [packages/db/tests/integration/database.integration.test.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/tests/integration/database.integration.test.ts) với điều kiện `describe.skipIf(!integration || !databaseUrl)` (`SHD_RUN_DB_INTEGRATION === '1'` và `TEST_DATABASE_URL`). Bị skip do môi trường không khai báo `TEST_DATABASE_URL` riêng (test này kiểm tra fixture Bước 2 gồm `{ exams: 8, questions: 298, answer_keys: 298 }`, không chạy trực tiếp lên Neon đang giữ `31 exams, 1678 questions, 1678 answer keys`). Để chạy được: cần chuẩn bị PostgreSQL test DB riêng có schema + seed Bước 2 rồi chạy với `SHD_RUN_DB_INTEGRATION=1 TEST_DATABASE_URL=... DATABASE_URL=<shd_app_url> pnpm test`.
- **`pnpm lint`, `pnpm typecheck`, `pnpm check:deps`, `pnpm --filter @shd/admin build`, `pnpm --filter @shd/web build`, `node scripts/verify-seed.mjs`, `node scripts/check-drift.mjs`:** Đều **PASS**. *(Trên Windows sandbox, bước tạo thư mục `.next` gặp `EPERM on mkdir` theo Rule 7 nên 2 lệnh build được xác minh ngoài sandbox.)*
- **Secret Scan:** `pnpm check:secrets` (`721` tracked files) + quét toàn bộ untracked files = **`0` vi phạm**.

---

## 6. Kiểm tra RBAC Đủ 5 Vai trò & Thực tế Kết nối Database (`shd_staff_api`)

| Vai trò | Tab Dashboard được phép | `conversion` API | Action Center items | Trạng thái kiểm chứng thực tế |
| :--- | :--- | :---: | :--- | :--- |
| **`admin`** | Tất cả `7` tab | Có dữ liệu | Tất cả `4` mục | `200 OK` (Vitest + Playwright) |
| **`teacher`** | `Tổng quan`, `Hành vi học`, `Học thuật`, `Học liệu` *(ẩn `Tăng trưởng`)* | **`null`** (0 PII/Lead) | `Bài thi thiếu kết quả`, `Đề chờ xử lý`, `Audio thiếu metadata` *(ẩn Lead)* | `200 OK` (Vitest + Playwright `after-teacher`) |
| **`advisor`** | `Tổng quan`, `Học viên`, `Tăng trưởng` | Có dữ liệu | `Bài thi thiếu kết quả`, `Lead đủ điều kiện tư vấn` | `200 OK` (Vitest + Playwright `after-advisor`) |
| **`dpo`** | `Tổng quan`, `Học viên`, `Tăng trưởng`, `Vận hành` | Có dữ liệu | `Bài thi thiếu kết quả`, `Lead đủ điều kiện tư vấn` | `200 OK` (Vitest + `next start` `/api/v1/dashboard`) |
| **`auditor`** | Tất cả `7` tab *(chỉ đọc)* | Có dữ liệu | Tất cả `4` mục *(chế độ xem)* | `200 OK` (Vitest + `next start` `/api/v1/dashboard`) |

- **Lưu ý quyền Database (`shd_staff_api`):**
  - Đã kiểm thử từng truy vấn SQL của Phase 1 dưới **`SET LOCAL ROLE shd_staff_api`** trên Neon PostgreSQL (`PASS` 100%, `learners`/`guardians` bị chặn `42501`).
  - Tuy nhiên **chuỗi kết nối `DATABASE_URL` thực tế trên `.env` local và Vercel hiện chưa chuyển sang tài khoản `shd_staff_api`** (đang dùng role quản trị / owner); việc chuyển đổi hoàn toàn `DATABASE_URL` sang role `shd_staff_api` sẽ thực hiện cùng Work Package `P2-DB-VIEWS` (migration `0044`) + `WP12`.

---

## 7. Bảng Đối chiếu Checklist Nghiệm thu Phase 1 (`15` Tiêu chí)

| # | Tiêu chí kiểm tra Phase 1 | Kết quả | Bằng chứng / Ghi chú |
| :---: | :--- | :---: | :--- |
| 1 | Chỉ sửa `apps/admin/**` + docs, `0` đụng `apps/web` & `packages` | **PASS** | `git diff --name-only -- apps/web packages` rỗng |
| 2 | Khóa cứng 7 tệp phòng thi đóng băng (`SHA-256`) | **PASS** | `exam-ui-freeze-guard.test.ts` `9/9 PASS` |
| 3 | `0` migration DB mới, `0` sửa/xóa 5 lượt `submitted` | **PASS** | `verify-seed.mjs` (`31/1678/1678`), `5` bản ghi nguyên vẹn |
| 4 | `DATA_READINESS_BREAKDOWN` có nhãn nguồn kiểm toán | **PASS** | Nhãn `Snapshot kiểm toán · 05038cd` trong UI |
| 5 | Thừa nhận minh bạch `78%` còn gộp 5 lượt nộp rỗng | **PASS** | Ghi rõ ở Mục 3 + nút `Cần đối soát 5 lượt` |
| 6 | Native SVG charts (`0` thư viện ngoài) đủ empty/error/insufficient | **PASS** | Đã test đủ 5 component trong `phase01` test |
| 7 | Period Comparison (`Kỳ nền mới` khi kỳ trước = `0`, không chia `0`) | **PASS** | Verified Vitest + `range=30d` trên live UI |
| 8 | Trục Y số nguyên cho cỡ mẫu nhỏ, `0` đường xu hướng giả | **PASS** |Verified `TrendComparisonChart` ticks & `insufficient_data` |
| 9 | Đẩy bảng `Top câu hỏi hay sai nhất` sang Tab `Học thuật` | **PASS** | `Overview` gọn (`1523px`), Tab `Học thuật` không bị cắt cột |
| 10 | Ngăn kéo đối soát chỉ đọc `MissingResultsDrawer` (`0` PII) | **PASS** | Mở/đóng bằng `Escape`, xem đủ 5 lượt |
| 11 | Bảo toàn `QH-01` (Funnel `4→3→1→0→N/A`, 6 Consent, CRM `N/A`) | **PASS** | `qh01-data-reconciliation.test.tsx` + live DB parity `100%` |
| 12 | RBAC 5 vai trò (`admin`, `teacher`, `advisor`, `dpo`, `auditor`) | **PASS** | API `200` cả 5 role, `teacher` `conversion: null` |
| 13 | Kiểm thử SQL dưới `SET LOCAL ROLE shd_staff_api` | **PASS** | Phase 1 `PASS`; blocker 6 bảng Phase 2+ tách sang `P2-DB-VIEWS` |
| 14 | 5 Viewport responsive (`1366`, `1440`, `1920`, `768`, `390`) | **PASS** | `0px` horizontal overflow cả 5 viewport |
| 15 | CI Build + Lint + Typecheck + Secret Scan + Docs đầy đủ | **PASS** | Chạy lại sạch sau sửa cuối, không commit/push |
