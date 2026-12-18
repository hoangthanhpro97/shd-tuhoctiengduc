# SHD TỰ HỌC TIẾNG ĐỨC — HANDOFF

## 1. Mốc hiện tại
- **Release đã push (`main`):** `15427df` (`LI-BIZ-01B`) / `900da2b` (`HANDOFF.md`).
- **Đang chờ duyệt (Working tree):** **`WP-WEB-01`** — Nối dữ liệu DB thật cho `/hoc-tap` và `/tai-khoan`.
- **Docker `shd_test`:** Đã áp dụng Migration `0048_wp_web_01_student_hub_profile.sql` (`54/54` bảng, `17/17` views, rollback `0048 → 0047 → 0048` & `verify-wp-web-01.mjs` PASS).
- **Neon DB (`shd_tuhoctiengduc`):** Vẫn ở mốc `0047_li_biz_01b_attribution_cost_pql.sql` (**chưa** áp dụng `0048`).
- **Kho học liệu:** 31 bộ đề / 1.678 câu hỏi / 1.678 đáp án / 32 bài học.

## 2. Phạm vi đã hoàn thành trong `WP-WEB-01`
- **Database (`0048` + `.down.sql`):** Bảng `gift_code_redemptions` (`INV-34`), cột mục tiêu trên `learners`/`visitors`, 5 RPC `SECURITY DEFINER` cho `shd_app` (`get_student_learning_hub`, `get_student_account_profile`, `update_student_account_goal`, `revoke_student_career_consent`, `redeem_gift_code_for_visitor`), giữ `shd_app` không có `SELECT` trực tiếp trên `learners`, `guardians`, `learning_events`, `answer_keys`.
- **`@shd/web`:** Nối 100% `/hoc-tap` (Streak VN, thời gian học, kỹ năng/`Teil` tách `Full Test` vs `Luyện kỹ năng`, gợi ý ôn tiếp, lịch sử) và `/tai-khoan` (Mục tiêu CEFR/ngày thi, Gift Code + lịch sử DB, Trung tâm Quyền riêng tư Luật 91/2025/QH15 + opt-out) chống IDOR, responsive `390×844` & `1366×768` (`0px` tràn ngang).
- **Báo cáo chi tiết:** [WP_WEB_01_STUDENT_HUB_REPORT.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/web/WP_WEB_01_STUDENT_HUB_REPORT.md).

## 3. Bước tiếp theo
- Chờ Product Owner duyệt `WP-WEB-01` để commit, áp dụng Migration `0048` lên Neon DB và đẩy `main`.
