# SHD TỰ HỌC TIẾNG ĐỨC — HANDOFF

## 1. Mốc hiện tại
- **Release mới nhất:** `WP-WEB-01` — Nối dữ liệu DB thật cho `/hoc-tap` & `/tai-khoan`.
- **Commit code `WP-WEB-01`:** `fe9198f` (`main`, sau `LI-BIZ-01B` `15427df` / `900da2b`).
- **Docker `shd_test`:** Đã áp dụng `0048_wp_web_01_student_hub_profile.sql` (`54/54` bảng, `17/17` views, `verify-wp-web-01.mjs` PASS).
- **Neon DB (`shd_tuhoctiengduc`):** Đã nâng cấp từ `0047` lên `0048_wp_web_01_student_hub_profile.sql` và vượt qua toàn bộ postflight (`verify-seed`: `31/1678/1678`, `check-drift --require-0046 --require-0047 --require-0048`: `54/54` bảng & `17/17` views, `shd_app` gọi được `get_student_learning_hub` / `get_student_account_profile` và bị chặn `42501` trên `learners`, `guardians`, `learning_events`, `gift_code_redemptions`).
- **Kho học liệu:** 31 bộ đề / 1.678 câu hỏi / 1.678 đáp án / 32 bài học.

## 2. Phạm vi đã hoàn thành trong `WP-WEB-01`
- **Database (`0048` + `.down.sql`):** Bảng `gift_code_redemptions` (`INV-34`), cột mục tiêu trên `learners`/`visitors`, 5 RPC `SECURITY DEFINER` cho `shd_app`.
- **`@shd/web`:** Nối 100% `/hoc-tap` (Streak VN, thời gian học, kỹ năng/`Teil` tách `Full Test` vs `Luyện kỹ năng`, gợi ý ôn tiếp, lịch sử) và `/tai-khoan` (Mục tiêu CEFR/ngày thi, Gift Code + lịch sử DB, Trung tâm Quyền riêng tư Luật 91/2025/QH15 + opt-out) chống IDOR, responsive `390×844` & `1366×768` (`0px` tràn ngang).
- **Báo cáo chi tiết:** [WP_WEB_01_STUDENT_HUB_REPORT.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/web/WP_WEB_01_STUDENT_HUB_REPORT.md).

## 3. Bước tiếp theo
- Smoke test 3 bước trên Vercel live (`/hoc-tap`, `/tai-khoan` cập nhật mục tiêu & kiểm tra Trung tâm Quyền riêng tư).
- Lưu ý cấu hình môi trường: giữ nguyên file `.env` local khi vận hành.
