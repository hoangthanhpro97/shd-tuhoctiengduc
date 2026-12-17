# SHD TỰ HỌC TIẾNG ĐỨC — SESSION HANDOFF

**Cập nhật:** 2026-12-17 | **Baseline Git:** `b117bde` (working tree chưa commit cho `LI-BIZ-01B`)
**Trạng thái DB:**
- **Docker `shd_test` (Local Test):** Đã áp dụng **Migration `0047`** (`53/53` bảng, `17/17` security views); đã test rollback `0047 → 0046` → re-apply `0047` và E2E `verify-li-biz-01b.mjs`.
- **Neon DB (Demo / Staging):** Vẫn giữ nguyên ở **Migration `0046`** (chưa chạy `0047` lên Neon, chờ Product Owner duyệt).
- **Kho học liệu:** 31 bộ đề / 1.678 câu hỏi / 32 bài học (không thay đổi).

## Gói vừa hoàn tất: `LI-BIZ-01B` (Migration `0047`)
1. **DB (`packages/db`):**
   - `0047_li_biz_01b_attribution_cost_pql.sql` + `rollback/0047_li_biz_01b_attribution_cost_pql.down.sql`.
   - Thêm 12 cột Dual-Touch UTM / `channel_group` / `device_type` / `trigger_content_slug` / `data_origin` trên `visitors`, `leads` và mở rộng `v_staff_visitor_analytics`, `v_staff_learning_event_analytics` (`shd_analytics_owner`, Zero-PII).
   - Tạo bảng `marketing_cost_ledger` (`INV-34` owner `shd_ledger_admin`, `shd_staff_api` chỉ `SELECT`) + RPC `upsert_marketing_cost_entry` / `delete_marketing_cost_entry` + audit actions.
   - Đồng bộ `packages/db/src/schema/tables.ts` (53 bảng) và `scripts/check-drift.mjs` (`--require-0047`).
2. **Web (`apps/web`, `packages/contracts`):**
   - Giữ nguyên 100% 7 tệp phòng thi đóng băng (`exam-ui-freeze-guard.test.ts` `9/9 PASS`).
   - Thêm `AttributionSnapshotSchema` trong `packages/contracts/src/lead.ts`, `attribution-shared.ts`, `attribution-client.ts`, `WebAttributionTracker.tsx` tại `RootLayout` (cookie Zero-PII `shd_attr_v1`, First-Touch bất biến, Last-Touch + `triggerContentSlug` + `pages_per_session` theo `sessionId` idle `30m`).
   - Nối attribution vào `learning-events-service.ts`, `lead-gate-service.ts`, `LeadGateModal.tsx`, `StartExamButton.tsx` và các API route `/api/v1/events`, `/attempts`, `/submit`, `/lead-gate`.
3. **Admin (`apps/admin`):**
   - API Sổ chi phí `/api/v1/marketing/costs` & `/api/v1/marketing/costs/[id]` (`admin` CRUD + `admin_audit_logs`; `auditor` `GET` `200`, ghi `403`; `teacher` `403`).
   - `growth-attribution-analytics.ts`, `pql-analytics-service.ts`, `pql-scoring.ts`, `content-lead-analytics.ts`.
   - Giao diện `01. Tổng quan` (ô #6 CPL & Pipeline + tóm tắt PQL), `02. Tăng trưởng` (Tách đôi Tự nhiên vs Trả phí, Sổ chi phí & 3 tầng CPL, Pipeline *Ước tính nội bộ*, Campaign Scorecard), `03. Học viên` (Độ giàu 4 lớp & PQL 4 nhóm), `06. Học liệu` (KPI định dạng + Content-to-Lead Leaderboard Zero-PII cho `teacher`) và drill-down `/leads`, `/students`.
   - Báo cáo kỹ thuật: `docs/admin/dashboard/LI_BIZ_01B_GROWTH_ENGINE_REPORT.md`.

## Lưu ý vận hành & Bước tiếp theo (Chờ Product Owner duyệt)
- Working tree sạch kiểm định CI (`lint`, `typecheck`, `check:deps`, `check:secrets`, `vitest`, `build`, `check-drift`, `verify-li-biz-01b.mjs`).
- Khi được duyệt deploy: `node scripts/migrate.mjs` (lên Neon) → `node scripts/check-drift.mjs --require-0046 --require-0047` → `git commit` / `git push`.
