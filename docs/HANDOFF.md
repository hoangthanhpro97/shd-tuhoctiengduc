# SHD TỰ HỌC TIẾNG ĐỨC — HANDOFF

## 1. Mốc hiện tại
- **Release mới nhất:** `LI-BIZ-01B` — Dual-Touch UTM Attribution, Sổ chi phí 3 tầng CPL & Bộ chấm điểm PQL.
- **Commit code `LI-BIZ-01B`:** `15427df` (`main`, baseline trước đó: `b117bde`).
- **Docker `shd_test`:** Đã áp dụng `0047_li_biz_01b_attribution_cost_pql.sql` (`53/53` bảng, `17/17` views, `verify-li-biz-01b.mjs` PASS).
- **Neon DB (`shd_tuhoctiengduc`):** Đã nâng cấp từ `0046` lên `0047_li_biz_01b_attribution_cost_pql.sql` và vượt qua toàn bộ postflight (`verify-seed`: `31/1678/1678`, `check-drift --require-0046 --require-0047`: `53/53` bảng & `17/17` views, `shd_staff_api` đọc được `marketing_cost_ledger` + cột UTM mới trên `v_staff_*` và bị chặn `42501` trên `learning_events` / `visitors`).
- **Kho học liệu:** 31 bộ đề / 1.678 câu hỏi / 1.678 đáp án / 32 bài học.

## 2. Phạm vi đã hoàn thành trong `LI-BIZ-01B`
- **Database (`0047` + `.down.sql`):**
  - Dual-Touch UTM (`first_utm_*`, `last_utm_*`, `trigger_content_slug`, `channel_group`, `device_type`, `data_origin`) trên `visitors`, `leads` và mở rộng Security Barrier Views `v_staff_visitor_analytics`, `v_staff_learning_event_analytics` (`shd_analytics_owner`).
  - Bảng `marketing_cost_ledger` (`shd_ledger_admin`, `INV-34`) + 4 RPC `SECURITY DEFINER` (`create/update/delete` chỉ `admin` + ghi `admin_audit_logs`; `auditor` chỉ đọc; `teacher` chặn `403`).
- **Web (`@shd/web`):**
  - Thu thập dual-touch UTM, `referrer`, `device_type`, `first_landing_page`, `trigger_content_slug` và `pages_per_session` không PII; không chạm 7 tệp phòng thi đóng băng (`exam-ui-freeze-guard.test.ts` `9/9` PASS).
- **Admin (`@shd/admin`):**
  - Nối dữ liệu thật lên `01. Tổng quan`, `02. Tăng trưởng`, `03. Học viên`, `06. Học liệu`: tách đôi Organic/GEO vs Paid/Ads, Sổ chi phí & 3 tầng CPL (`Media CPL`, `Blended CPL`, `Fully-Loaded CPL`), Campaign Scorecard, Content-to-Lead Leaderboard, Độ giàu hồ sơ 4 lớp & PQL Rule Engine.
- **Tài liệu chi tiết:** [LI_BIZ_01B_GROWTH_ENGINE_REPORT.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/LI_BIZ_01B_GROWTH_ENGINE_REPORT.md).

## 3. Bước tiếp theo
- Smoke test 3 bước trên Vercel live sau khi deploy từ `main`.
- Lưu ý cấu hình môi trường: file `.env` local có chuỗi `DATABASE_URL` dính liền `ALLOW_DEMO_AUTH` trên một dòng; giữ nguyên file `.env` khi vận hành.
