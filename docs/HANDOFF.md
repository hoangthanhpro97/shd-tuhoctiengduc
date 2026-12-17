# SHD TỰ HỌC TIẾNG ĐỨC — MASTER SESSION HANDOFF

> **Mục đích:** Tệp cầu nối ngữ cảnh duy nhất khi mở khung chat Antigravity mới (`1 Work Package = 1 Chat`).
> **Cập nhật lần cuối:** 17/12/2026 · **Baseline Git:** `origin/main` @ `b117bde67a901295c167b6c6d78cb62899028403` (`LI-BIZ-01A`)
> **Trạng thái tổng thể:** **`LI-QA-01` (`0046`)** đã chạy sạch trên cả Neon & Docker; đã hoàn tất & phát hành **`LI-BIZ-01A`** (chỉ trong `apps/admin/**`) lên `origin/main` — sẵn sàng cho **`LI-BIZ-01B`**.

---

## 1. Kiến Trúc & Hạ Tầng Thực Tế

- **Monorepo (`pnpm`):**
  - `apps/web` (`@shd/web`): Web học viên miễn phí 100% (`tuhoctiengduc.shdeducation.vn`, Vercel `shd-tuhoctiengduc`). **Không chạm trong `LI-BIZ-01A`.**
  - `apps/admin` (`@shd/admin`): SHD Learning Operations Center (port `3001`, Vercel `shd-tuhoctiengduc-quantri`, `noindex, nofollow`).
  - `apps/worker`, `packages/{contracts,core,db,adapters}`: Tuân thủ `.dependency-cruiser.cjs`. **Không chạm trong `LI-BIZ-01A`.**
- **Hai môi trường Database đều ở Migration `0046`:**
  - **Neon DB vận hành (Demo Stage):** `0046` (`52/52` bảng, `17/17` views, `31` đề / `1.678` câu hỏi / `1.678` đáp án / `32` bài học). Không thay đổi trong `LI-BIZ-01A`.
  - **Docker Test DB (`127.0.0.1:5432/shd_test`):** `0046` (`baseline-8` + `staff_users`).

---

## 2. Các Mốc Đã Hoàn Thành & Working Tree Hiện Tại

| Mốc | Trạng thái | Tóm tắt xác minh |
| :--- | :---: | :--- |
| **Phase 1–3 + `LI-QA-01` (`0046`)** | `origin/main` (`79a0b26`) | `data_origin` isolation, `event_id` DB dedupe (`ON CONFLICT DO NOTHING`), `sessionId`, `lessonRunId`, Learning Active vs Platform, Cohort `GMT+7`. |
| **`LI-BIZ-01A` (`apps/admin/**`)** | **`origin/main` (`b117bde`)** | Sắp 7 tab kinh doanh (`01. Tổng quan → 02. Tăng trưởng → ... → 07. Vận hành`); mặt tiền 4 tầng Executive (`Proposal V4.1` bar + 6 Business KPI Meta+Stripe + Trend switch + `Ưu tiên Kinh doanh hôm nay` + Cohort Funnel/Top Content); dời khối kỹ thuật/giáo vụ về `05/06/07`; drill-down URL `/leads` & `/students`; CSV UTF-8 BOM + Zero-PII `teacher`. |

---

## 3. Bản Đồ Mã Nguồn Trọng Yếu (Gắn `@` Trực Tiếp Khi Sửa)

- **Admin UI & Export (`apps/admin/`):** `lib/{dashboard-analytics,csv-export}.ts`, `lib/server/{kpi-service,dashboard-deep-analytics,leads-service,students-service}.ts`, `app/{leads,students}/page.tsx`, `app/api/v1/students/route.ts`, `components/{DashboardClient,LeadsClient,StudentsClient}.tsx`, `components/dashboard/{AdminOverviewWorkspace,ExecutiveKpiCard,DashboardPreviewTabs,TeacherAcademicWorkspace,AcademicAnalyticsTab,ContentIntelligenceTab,SystemOperationsTab}.tsx`.
- **Web Tracking (`apps/web/`, đóng băng ở `79a0b26`):** `lib/learning-events-*.ts`, `components/analytics/LearningEventTracker.tsx`. **7 tệp phòng thi đóng băng:** bảo vệ bởi `exam-ui-freeze-guard.test.ts` (`9/9 PASS`).
- **Báo cáo & Ảnh chụp `LI-BIZ-01A`:** `docs/admin/dashboard/LI_BIZ_01A_UI_FLOW_REPORT.md`, `screenshots/desktop/li-biz-01a-{admin,teacher,advisor}-overview.png`.

---

## 4. Bộ Lệnh Kiểm Định & Kết Quả Gần Nhất (`17/12/2026`)

- **Phạm vi khóa cứng:** `git diff HEAD --name-only -- apps/web packages` → **Rỗng `100%`**.
- **Static, Build & Tests:** `pnpm lint`, `pnpm typecheck`, `pnpm check:deps`, `pnpm check:secrets`, `pnpm --filter @shd/admin build` → **PASS (`0` lỗi)**; `apps/admin/tests` (**21 files / 97 tests PASS**, gồm `li-biz-01a-executive-console.test.tsx`); `pnpm test` PASS toàn monorepo.
- **Playwright Docker `shd_test`:** `admin`, `teacher`, `advisor` `1366×768` Full-Page PASS (`0` lỗi `42501`), **`0px` tràn ngang** trên `1440×900`, `768×1024`, `390×844`; verify download CSV UTF-8 BOM (`EF BB BF`) và drill-down `/leads?tier=hot`, `/students?minScore=65&goalScope=ausbildung_18b`.

---

## 5. Bước Kế Tiếp

1. **Duyệt phát hành `LI-BIZ-01A`:** Product Owner duyệt diff working tree → commit & push `main` để Vercel deploy `@shd/admin`.
2. **Gói kế tiếp `LI-BIZ-01B`:** Thiết kế & triển khai UTM Dual-Touch (`First/Last Touch`), Sổ chi phí 3 tầng (`CPL/CAC/ROI`) và `PQL Scoring` thay thế trạng thái chờ trên Card 6.
3. **Điểm chặn giữ riêng trước Go-Live:** DB Cutover sang `LOGIN` quyền tối thiểu, repo `Private` + tách `serverGradingKeys`, xử lý `117` Audio R2 thiếu byte size / `5` lượt nộp cũ, và Phase 4–7.

---

## 6. Quy Trình Bắt Buộc Cho Mọi Khung Chat Mới
1. **Đầu phiên:** Chỉ đọc `docs/HANDOFF.md` và các tệp gắn `@` — không quét toàn repo hay `content/exams/*.json`.
2. **An toàn:** Không sửa 7 tệp phòng thi đóng băng hoặc migrations `0000`–`0046`; không tự ý `git commit`, `git push` hoặc chạm Neon khi chưa được duyệt.
