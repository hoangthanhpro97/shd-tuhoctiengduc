# Báo cáo Triển khai `P2-04` (Học liệu), `P2-05` (Tăng trưởng) & `P2-06` (Vận hành) — SHD Learning Intelligence

- **Mốc Git Baseline (`P2-02` + `P2-03`):** `0212e02523209e00bb748cff0331466345e1b9bc` (`origin/main` giữ nguyên `3ea1a57034098d9a0e36c90e7026e77b23ca3e8d`).
- **Trạng thái hiện tại:** Đã hoàn tất triển khai và kiểm định toàn diện 3 phân khu `P2-04`, `P2-05`, `P2-06` trên Docker `shd_test` bằng tài khoản `shd_staff_api LOGIN` quyền tối thiểu; toàn bộ thay đổi được giữ ở working tree (**chưa commit, chưa `git push`**) chờ Product Owner nghiệm thu để chuyển sang Phase 3 hoặc phát hành trọn gói Phase 2.
- **Bảo toàn phạm vi khóa cứng:**
  + **`0` thay đổi** trong `apps/web/**`, `packages/**`, 7 tệp phòng thi đóng băng (`exam-ui-freeze-guard.test.ts` đạt `9/9 PASS`), Migrations `0000`–`0045` (`git diff HEAD --name-only -- apps/web packages` rỗng 100%).
  + **Neon `DATABASE_URL` vận hành:** Nguyên trạng ở `0043` (`31 exams, 1678 questions, 1678 answer keys`, `52/52` bảng, `11/11` baseline views).

---

## 1. Tổng kết Mức độ Hoàn thành `SHD Learning Intelligence` (6/7 Khu vực Phase 2)

| Khu vực | Tên tab | Phân hệ / Mốc | Quyền truy cập (`RBAC`) | Trạng thái hiện tại |
| :--- | :--- | :--- | :--- | :--- |
| `01` | `Tổng quan` | `Phase 1` + `P2-01` | Tất cả 5 vai trò (layout riêng từng role) | Đã hoàn thiện |
| `02` | `Học viên` | `P2-02` (`0212e02`) | `admin`, `advisor`, `dpo`, `auditor` | Đã hoàn thiện (`D1/D7/D30` `N/A` chờ Phase 3) |
| `03` | `Hành vi học` | Preview Phase 3–4 | `admin`, `teacher`, `auditor` | Giữ khung Preview (`Chờ Phase 3 · Event Tracking`) |
| `04` | `Học thuật` | `P2-03` (`0212e02`) | `admin`, `teacher`, `auditor` | Đã hoàn thiện |
| `05` | `Học liệu` | `P2-04` *(mới)* | `admin`, `teacher`, `auditor` (chỉ đọc) | Đã hoàn thiện |
| `06` | `Tăng trưởng` | `P2-05` *(mới)* | `admin`, `advisor`, `dpo`, `auditor` (chặn `teacher` 100%) | Đã hoàn thiện (`GA4/CRM/CAC` `N/A` chờ R2) |
| `07` | `Vận hành` | `P2-06` *(mới)* | Chỉ `admin` và `auditor` (ẩn với `teacher`, `advisor`, `dpo`) | Đã hoàn thiện |

---

## 2. Chi tiết Triển khai Backend & Giao diện (`apps/admin/**`)

### 2.1 `P2-04` — Tab `Học liệu` ([ContentIntelligenceTab.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/ContentIntelligenceTab.tsx))
- **Truy vấn & Bảo mật ([dashboard-deep-analytics.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/dashboard-deep-analytics.ts)):**
  + Tổng hợp từ `exams`, `exam_versions`, `exam_standards`, `levels`, `questions` (tuyệt đối không truy vấn `answer_keys`), `learning_lessons`, `admin_exam_drafts`, `assets`, `stimuli`, `exam_attempts` và Security Barrier View **`v_staff_audio_usage_summary`** (`0044`, có phòng vệ `SQLSTATE 42P01` tự hạ về `N/A`).
  + Áp dụng ngưỡng cỡ mẫu học thuật (`>= 5` lượt làm mới đưa vào danh sách đề bỏ dở cao `> 40%`; không tính phiên đang làm còn hạn vào bỏ dở).
- **Giao diện 4 tầng (Minimal Enterprise Analytics UI):**
  + **Tầng 1:** 5 KPI (`Đề thi đã xuất bản` vs `47`, `Bài học tự học xuất bản`, `Tổng câu hỏi hiện có`, `Tài nguyên Audio R2 đã xác minh` vs `300` kèm cảnh báo thiếu byte/thiếu FK, `Bản nháp chờ xử lý` kèm quá hạn `> 48h` & thời gian duyệt TB `CT-08`).
  + **Tầng 2:** `DonutChart` trạng thái xuất bản tách bạch từng dòng `X đề thi · Y bài học` + `DistributionBarChart` độ phủ theo chuẩn/trình độ (`ÖSD B1`, `ÖSD B2`, `Goethe B1`) và chế độ luyện tập (`Diktat`, `Sprechen`, `Schreiben`, `Hören`, `Lesen`, `Shadowing`).
  + **Tầng 3:** Bảng `Top nội dung được sử dụng nhiều nhất`, cảnh báo đề bỏ dở cao (`>= 5` lượt), danh sách cần hoàn thiện (`stale_draft`, `zero_usage_exam`, `missing_audio_fk`, `asset_metadata`) kèm liên kết drill-down (`/exams`, `/exams/reviews`, `/lessons`, `/media` — tự ẩn khi vai trò là `auditor`).
  + **Tầng 4:** Minh bạch `N/A · Chờ Phase 3 · Event Tracking` cho `Bài học bỏ dở cao`, `Lượt nghe Audio ngoài bài thi` (tách riêng thống kê `Audio trong bài thi` từ `v_staff_audio_usage_summary`), `Báo lỗi học liệu` và `Bài học Zero-View`.

### 2.2 `P2-05` — Tab `Tăng trưởng` ([GrowthAnalyticsTab.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/GrowthAnalyticsTab.tsx))
- **Tái sử dụng nhất quán `QH-01` & `buildLeadCrmSql`:** Dùng chung logic tách `admin_demo_leads`, loại `OC-DEMO-%`, phân tách `shd_education` vs `shd_career`, truy vấn qua `v_masked_learners`, `v_masked_guardians`, `v_masked_consents`, `leads` và `lead_signals`.
- **Giao diện 3 tầng:**
  + **Tầng 1:** 5 KPI (`Lead mới định danh`, `SĐT đã xác thực OTP`, `Lead đủ điều kiện tư vấn`, `Chờ xác nhận phụ huynh (<18)`, `Tỷ lệ đồng bộ CRM = N/A · Chờ R2`) kèm so sánh kỳ trước.
  + **Tầng 2:** `CohortFunnelChart` đủ 5 bước `S1→S5`, `TrendComparisonChart` (`Lead mới` / `Đủ điều kiện CRM` theo ngày GMT+7), `DistributionBarChart` 5 nhóm vòng đời (`lifecycle_group` giữ nguyên `unclassified`), phân tầng `Hot/Warm/Nurture/Chưa phân tầng`, mốc thi dự kiến, tín hiệu `lead_signals`, và 6 ô Consent/Phụ huynh `<18` tách bạch + tỷ lệ thu hồi/opt-out (`GR-06`).
  + **Tầng 3:** Bảng chỉ số chờ R2/Phase 3 (`UTM/GA4`, `Test 1-1 & Hợp đồng`, `CPL/CAC/ROI`, `CTA chiến dịch`) hiển thị `N/A · Chờ tích hợp R2` không ước lượng giả.
- **RBAC cứng cho `teacher`:** Tab bị ẩn hoàn toàn, API `/api/v1/dashboard` trả `growthAnalytics: null` và `conversion: null`.

### 2.3 `P2-06` — Tab `Vận hành` ([SystemOperationsTab.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/SystemOperationsTab.tsx))
- **Truy vấn & Bảo mật `0044`:**
  + Đọc cả 3 Security Barrier Views `0044`: **`v_staff_crm_event_summary`**, **`v_staff_audit_summary`** và **`v_staff_entitlement_summary`** (bắt `42P01` tự hạ về `N/A`), kết hợp `admin_audit_logs` (chỉ nhóm hành động & xu hướng ngày — tuyệt đối không chọn email, SĐT, IP hay payload thô), `assets`, `crm_outbox`, `gift_codes`, `staff_users`, `staff_sessions`, `data_requests`.
  + Khóa RBAC trong [dashboard-analytics.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/dashboard-analytics.ts) và [kpi-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/kpi-service.ts): chỉ mở cho **`admin`** và **`auditor`** (chỉ đọc); `teacher`, `advisor` và **`dpo`** nhận `operationsAnalytics: null`.
- **Giao diện 3 tầng:**
  + **Tầng 1:** 4 thẻ dịch vụ (`PostgreSQL Database` + latency ms, `Cloudflare R2 Storage` kèm nhãn `PARTIAL` khi thiếu metadata byte, `Website học viên`, `One Center CRM` + `crm_outbox` + sự kiện đến từ `v_staff_crm_event_summary`) và dải cô lập môi trường (`SHD_RUNTIME_STAGE`).
  + **Tầng 2:** Cụm giám sát bảo mật & nhật ký quản trị (`VIEW_LEAD_PHONE`, `429`, đăng nhập lỗi từ `v_staff_audit_summary`, chuyển đổi `Xu hướng theo ngày` / `Phân bổ nhóm hành động`) + thẻ `Quyền lợi & Mã quà tặng` (`v_staff_entitlement_summary` + `gift_codes` kèm ghi chú `Phạm vi Gift Code Demo R1`) + thẻ nhân sự, phiên hoạt động và `data_requests`.
  + **Tầng 3:** Khối `Mức độ sẵn sàng dữ liệu (65 chỉ số · Snapshot kiểm toán · 05038cd)` và bảng chỉ số hạ tầng chờ cấu hình (`Uptime 30 ngày`, `API Latency p50 / p95`, `Xác minh khôi phục Backup tự động` → `Chưa cấu hình`).

---

## 3. Kết quả Kiểm định Sau Chỉnh sửa Cuối

1. **Khóa phạm vi (`git diff HEAD --name-only -- apps/web packages`):** Rỗng 100% (`0` tệp thay đổi ngoài `apps/admin/**` và tài liệu).
2. **Static Gates & Production Builds:**
   - `pnpm lint` → Exit `0`.
   - `pnpm typecheck` → Exit `0` (`tsc -b`, `@shd/web`, `@shd/admin`).
   - `pnpm check:deps` → Exit `0` (`153` modules, `296` dependencies, `0` vi phạm).
   - `pnpm test` → **`48 passed | 1 skipped (49)` files · `279 passed | 2 skipped (281)` tests**:
     + [p2-04-05-06-content-growth-ops.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/p2-04-05-06-content-growth-ops.test.tsx): `4/4 PASS` (KPI parity, `42P01` fallback, cấm bảng nhạy cảm, RBAC 5 vai trò & chế độ chỉ đọc `auditor`).
     + [phase01-learning-intelligence.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/phase01-learning-intelligence.test.tsx): `4/4 PASS` (cập nhật nhất quán tab `dpo` chỉ gồm `overview`, `learners`, `growth`).
     + `exam-ui-freeze-guard.test.ts`: `9/9 PASS`.
     + `database.integration.test.ts`: `2 skipped` (tắt mặc định khi không bật `SHD_RUN_DB_INTEGRATION=1`).
   - `pnpm --filter @shd/admin build` & `pnpm --filter @shd/web build` → Cả 2 build nối tiếp exit `0`.
3. **Kiểm định Live trên Docker `shd_test` dưới tài khoản `shd_staff_api LOGIN`:**
   - `node scripts/verify-p2-runtime-flows.mjs` → PASS toàn bộ (`0` lỗi `42501`, 25 request đồng thời đa vai trò, 12 route Playwright).
   - Kịch bản đối soát chuyên biệt `P2-04..06` trên `next start` (`shd_staff_api LOGIN`, sau đó reset sạch về `baseline-8` bằng `setup-test-db.mjs --reset --seed-baseline-8`):
     + Xác nhận đọc thành công cả 4 security views `0044`: `audio_records=6, audio_plays=9`, `ent_total=18, ent_unlocked=12`, `audit_core_total=2, audit_failed=2`, `crm_inbound_total=4, crm_inbound_processed=2`, `total_leads=17, total_signals=6` (`0` lỗi `42501`).
     + Xác nhận RBAC thực tế cho 5 vai trò và kiểm tra `auditor` không hiển thị link quản trị `/staff`, `/gift-codes` trên tab `Vận hành`.
     + Playwright kiểm tra 0 `console.error`, 0 `pageerror`, 0 HTTP `>=400`, và `0px` tràn ngang trên cả 4 khung hình (`1366×768`, `1440×900`, `768×1024`, `390×844`).
4. **Neon DB vận hành:** `node scripts/verify-seed.mjs` (`31 exams, 1678 questions, 1678 answer keys`) và `node scripts/check-drift.mjs` (`52/52` bảng, `11/11` baseline views tại `0043`).

---

## 4. Ảnh chụp Nghiệm thu Trực quan (`1366×768`, Full-Page)

1. **Tab `Học liệu` — `admin`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-04-05-06-screenshots\p2-04-content-admin-1366x768.png`
2. **Tab `Học liệu` — `teacher`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-04-05-06-screenshots\p2-04-content-teacher-1366x768.png`
3. **Tab `Tăng trưởng` — `admin`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-04-05-06-screenshots\p2-05-growth-admin-1366x768.png`
4. **Tab `Tăng trưởng` — `advisor`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-04-05-06-screenshots\p2-05-growth-advisor-1366x768.png`
5. **Tab `Vận hành` — `admin`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-04-05-06-screenshots\p2-06-operations-admin-1366x768.png`
6. **Tab `Vận hành` — `auditor` (chỉ đọc):** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-04-05-06-screenshots\p2-06-operations-auditor-1366x768.png`
