# SHD TỰ HỌC TIẾNG ĐỨC — MASTER SESSION HANDOFF

> **Mục đích:** Tệp cầu nối ngữ cảnh duy nhất khi mở khung chat Antigravity mới (`1 Work Package = 1 Chat`).
> **Cập nhật lần cuối:** 13/12/2026 · **Baseline Git:** `origin/main` @ `798b596e341393345240782c2aed844be6d4dd37` + **Working Tree `LI-QA-01` (chưa commit)**
> **Trạng thái tổng thể:** Đã hoàn tất mã nguồn & kiểm định **`LI-QA-01`** trên **Docker `shd_test` (`0046`)**; đang giữ ở working tree chờ Product Owner duyệt commit/push và chạy `0046` lên Neon. Chưa đạt Commercial Production Ready (hoãn Cutover DB & Phase 4–7 tới trước Go-Live).

---

## 1. Kiến Trúc & Hạ Tầng Thực Tế

- **Monorepo (`pnpm`):**
  - `apps/web` (`@shd/web`): Web học viên miễn phí 100% (`tuhoctiengduc.shdeducation.vn`, Vercel `shd-tuhoctiengduc`).
  - `apps/admin` (`@shd/admin`): SHD Learning Operations Center (port `3001`, Vercel `shd-tuhoctiengduc-quantri`, `noindex, nofollow`).
  - `apps/worker`, `packages/{contracts,core,db,adapters}`: Tuân thủ `.dependency-cruiser.cjs`.
- **Hai môi trường Database tách biệt:**
  - **Docker Test DB (`127.0.0.1:5432/shd_test`):** Đã nâng cấp & kiểm thử sạch tại **Migration `0046`** (kèm rollback `0046 → 0045`).
  - **Neon DB vận hành (Demo Stage):** Vẫn giữ nguyên tại **Migration `0045`** (`52/52` bảng, `17/17` views, `31` đề / `1.678` câu hỏi / `1.678` đáp án / `32` bài học). **Chưa chạy `0046` lên Neon.**

---

## 2. Các Mốc Đã Hoàn Thành & Working Tree Hiện Tại

| Mốc | Trạng thái | Tóm tắt xác minh |
| :--- | :---: | :--- |
| **Phase 1–2 (`P2-01..06`, `0044`–`0045`)** | `origin/main` (`5cac960`) | 5 role workspaces, 7 tab Dashboard, 6 Security Barrier Views (`shd_analytics_owner`), hotfix `0045`. |
| **Phase 3 (Event Tracking)** | `origin/main` (`798b596`) | `POST /api/v1/events` (`10` sự kiện), `LearningEventTracker`, Tab `03. Hành vi học`, Cohort Retention. |
| **`LI-QA-01` (`0046`)** | **Working Tree (Đã test Docker)** | Cô lập `data_origin` (`production\|demo\|test\|legacy_unclassified`), dedupe DB `UNIQUE (event_id)` + `ON CONFLICT DO NOTHING` bảo toàn retry, chuẩn hóa `sessionId` (idle `>30m`), `lessonRunId` ghép cặp qua ngày, tách `Learning Active` vs `Platform Active`, loại ngày hôm nay chưa kết thúc (`GMT+7`) khỏi Retention + 2 phạm vi Visitor/Learner, cập nhật `DATA_READINESS_BREAKDOWN` (`40/12/8/5`). |

---

## 3. Bản Đồ Mã Nguồn Trọng Yếu (Gắn `@` Trực Tiếp Khi Sửa)

- **Database (`packages/db/`):** `src/schema/tables.ts`, `drizzle/0044..0046*.sql`, `drizzle/rollback/0044..0046*.down.sql`, `scripts/{check-drift,verify-p2-db-views,verify-p2-runtime-flows}.mjs`.
- **Web Tracking (`apps/web/`):** `lib/learning-events-contract.ts`, `lib/learning-events-client.ts`, `lib/server/learning-events-service.ts`, `components/analytics/LearningEventTracker.tsx`, `app/api/v1/{events,attempts}/route.ts`. **7 tệp phòng thi đóng băng:** bảo vệ bởi `exam-ui-freeze-guard.test.ts` (`9/9 PASS`, cấm sửa).
- **Admin Analytics (`apps/admin/`):** `lib/dashboard-analytics.ts`, `lib/server/{kpi-service,dashboard-deep-analytics}.ts`, `app/api/v1/dashboard/route.ts`, `components/{DashboardClient,dashboard/{AdminOverviewWorkspace,LearnerAnalyticsTab,LearningEngagementTab,SystemOperationsTab}}.tsx`.
- **Báo cáo chi tiết:** `docs/admin/dashboard/LI_QA_01_IMPLEMENTATION_REPORT.md`.

---

## 4. Bộ Lệnh Kiểm Định & Kết Quả Gần Nhất (`13/12/2026`)

- **Static & Build:** `pnpm lint`, `pnpm typecheck`, `pnpm check:deps`, `pnpm check:secrets`, `pnpm --filter @shd/web build`, `pnpm --filter @shd/admin build` → **PASS (`0` lỗi)**.
- **Tests:** `pnpm test` (`51` passed / `1` skipped DB integration offline; `290` tests PASS), `exam-ui-freeze-guard.test.ts` **`9/9 PASS`**.
- **Docker `shd_test` (`0046`):** `check-drift.mjs --test --require-0044 --require-0045 --require-0046` **PASS**, Rollback `0046 → 0045` → Re-apply `0046` **PASS**, `verify-p2-db-views.mjs --with-rollback-reapply` **PASS**, `SHD_RUN_DB_INTEGRATION=1` **`2/2 PASS`**, `verify-p2-runtime-flows.mjs` **PASS**, Synthetic 4-origin + 3-session + overnight + dedupe E2E (`shd_app` + `shd_staff_api LOGIN`) **PASS (`0` lỗi `42501`)**.

---

## 5. Bước Kế Tiếp & Điểm Chặn Giữ Riêng Trước Go-Live

1. **Chờ duyệt phát hành `LI-QA-01`:** Product Owner duyệt working tree → áp dụng `0046` lên Neon (`pnpm db:migrate` + `check-drift.mjs`) → commit/push → UAT live trên Vercel theo checklist trong `LI_QA_01_IMPLEMENTATION_REPORT.md`.
2. **Giữ riêng cho tiền Go-Live (ngoài `LI-QA-01`):** DB Cutover sang `LOGIN` quyền tối thiểu, chuyển repo GitHub `Private` + tách `serverGradingKeys`, xử lý `117` Audio thiếu byte size / `5` bài nộp rỗng cũ, và triển khai Phase 4–7 (One Center CRM thật, GA4/UTM, giám sát Uptime/Backup).

---

## 6. Quy Trình Bắt Buộc Cho Mọi Khung Chat Mới
1. **Đầu phiên:** Chỉ đọc `docs/HANDOFF.md` và các tệp gắn `@` — không quét toàn repo hay `content/exams/*.json`.
2. **An toàn:** Không sửa 7 tệp phòng thi đóng băng hoặc migrations `0000`–`0045`; mọi migration mới thử trên Docker `shd_test` trước; không tự ý `git commit`, `git push` hoặc migrate Neon khi chưa được duyệt.
