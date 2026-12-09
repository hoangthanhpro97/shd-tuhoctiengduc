# Kế hoạch Sẵn sàng Phase 2 — SHD Learning Intelligence Dashboard (`M01`)

- **Trạng thái hiện tại:** Phase 1 đạt mức **Technical Conditional PASS** (`apps/admin` Executive Overview + 5 SVG Charts + Action Center). Tài liệu này lập kế hoạch chi tiết cho Phase 2 (**CHƯA viết mã Phase 2**).
- **Cơ sở tham chiếu:** Bộ 6 tài liệu trong `docs/admin/dashboard/` ([DASHBOARD_MASTER_SPEC.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/DASHBOARD_MASTER_SPEC.md), [KPI_DEFINITION_MATRIX.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/KPI_DEFINITION_MATRIX.md), [DATA_SOURCE_MAPPING.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/DATA_SOURCE_MAPPING.md), [ROLE_BASED_DASHBOARD.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/ROLE_BASED_DASHBOARD.md), [IMPLEMENTATION_PLAN.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/IMPLEMENTATION_PLAN.md), [ACCEPTANCE_CRITERIA.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/ACCEPTANCE_CRITERIA.md)).
- **Giới hạn bất biến cho toàn bộ Phase 2:**
  1. Giữ nguyên **0 thay đổi** tại `apps/web/**` và 7 tệp UI phòng thi đóng băng (`exam-ui-freeze-guard.test.ts` `9/9 PASS`).
  2. Bảo toàn `INV-34` (Zero-Direct-Write trên 14 bảng bảo mật) và `INV-40` (cấm `SELECT` trực tiếp trên `learners` / `guardians`).
  3. Bảo toàn tuyệt đối chuẩn `QH-01` (Unique Cohort Funnel `S1 >= S2 >= S3 >= S4 >= S5`, 6 chỉ số Consent độc lập, `OC-DEMO-%` excluded, CRM `N/A`, không hạ cấp nhãn CEFR, ngưỡng mẫu `n < 5` và `n >= 10`).
  4. Không suy diễn hay tự động bịa số cho `6` KPI `NEED_TRACKING` và `5` KPI `BLOCKED` — hiển thị `N/A` kèm nhãn rõ ràng tới Phase 3 / R2.

---

## Phần A — Blocker Quyền DB & Work Package DB Chuyên biệt (`P2-DB-VIEWS`)

Qua kiểm thử thực tế bằng `SET LOCAL ROLE shd_staff_api` ở Phase 1, hiện có **6 bảng** đang bị trả lỗi `42501 permission denied for table ...` dưới role ứng dụng ít quyền `shd_staff_api` (hiện local/Vercel kết nối qua DB Owner trong giai đoạn Demo, nhưng **TUYỆT ĐỐI KHÔNG dùng DB Owner để đi vòng bảo mật khi chạy Production**):

| Bảng bị chặn dưới `shd_staff_api` | Các KPI Phase 2/3 bị ảnh hưởng | Giải pháp Least-Privilege bắt buộc trong `P2-DB-VIEWS` (Migration `0044`) |
| :--- | :--- | :--- |
| `visitors` | `LR-02`, `EN-10` | Tạo Security Barrier View **`v_staff_visitors`** chỉ xuất `(id, first_seen_at, last_active_at)`, **cắt bỏ hoàn toàn** `visitor_token_hash`, `user_agent`, `ip_hash`; cấp `GRANT SELECT ON v_staff_visitors TO shd_staff_api`. |
| `learning_events` | Chuẩn bị Phase 3–4 (`LR-06`, `EN-01`, `EN-02`, `EN-05`, `GR-07`) | Tạo Security Barrier View **`v_staff_learning_events`** xuất `(id, attempt_id, visitor_id, event_name, event_payload, created_at)` kèm điều kiện bảo đảm không lộ IP/PII; cấp `GRANT SELECT` cho `shd_staff_api`. |
| `attempt_audio_plays` | Chuẩn bị Phase 3 (`EN-05`) | Cấp `GRANT SELECT ON TABLE attempt_audio_plays TO shd_staff_api` *(bảng chỉ chứa `id`, `attempt_id`, `stimulus_id`, `play_count`, `expires_at` — cân nhắc loại `current_session_token_hash` qua view `v_staff_audio_plays`)*. |
| `attempt_entitlements` | `EN-09` (Tỷ lệ mở khóa đáp án) | Cấp `GRANT SELECT ON TABLE attempt_entitlements TO shd_staff_api` *(chỉ chứa `id`, `attempt_id`, `full_solution_unlocked`, `unlocked_at` — zero PII)*. |
| `audit_logs` | `OP-04` (nếu mở rộng kiểm toán hệ thống cũ) | Cấp `GRANT SELECT ON TABLE audit_logs TO shd_staff_api` hoặc view `v_staff_audit_logs` ẩn `ip_hash`. |
| `crm_inbound_events` | `OP-03`, `GR-09` (Hàng đợi & webhook CRM R2) | Cấp `GRANT SELECT ON TABLE crm_inbound_events TO shd_staff_api` (chỉ đọc, zero write). |

**Phụ lục `P2-DB-VIEWS` (tùy chọn tăng cường `M08` / `M01`):**
- Bổ sung 6 cột lifecycle từ migration `0041` (`lifecycle_group`, `lifecycle_tier`, `expected_graduation_year`, `has_relatives_in_germany`, `tier_updated_at`, `marketing_opt_out_at`) vào view **`v_masked_leads`** (tạo ở `0005`) hoặc tạo `v_staff_leads_analytics`, đồng thời cập nhật [scripts/check-drift.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/check-drift.mjs) xác nhận `INV-34` & `INV-40` tiếp tục **PASS** và chạy kiểm định toàn bộ bằng `SET LOCAL ROLE shd_staff_api`.

---

## Phần B — Phân rã 7 Work Packages cho Phase 2 (`P2-01` → `P2-07`)

### `P2-01` — Role-Based Dashboard Foundation & Chart Kit Extension
- **Mục tiêu:** Nâng cấp nền tảng khung đa tab và mở rộng bộ SVG Charts nội bộ phục vụ các biến thể biểu đồ tỷ lệ %, điểm số và phân bố điểm.
- **KPI liên quan:** Khung điều hướng dùng chung cho toàn bộ `7` khu vực (`OV`, `LR`, `EN`, `AC`, `CT`, `GR`, `OP`).
- **Quyền RBAC:** `dashboard:read` (tất cả `5` role; lọc tab & landing section mặc định theo `admin`, `teacher`, `advisor`, `dpo`, `auditor` đúng như [ROLE_BASED_DASHBOARD.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/ROLE_BASED_DASHBOARD.md)).
- **Component tái sử dụng & mở rộng:**
  - Mở rộng `TrendComparisonChart`, `DistributionBarChart`, `Sparkline` hỗ trợ **`valueFormat: 'integer' | 'percent' | 'decimal'`** (Phase 1 cố định trục Y số nguyên cho số đếm; Phase 2 cần format `0%–100%` cho Pass Rate Trend `AC-02` và điểm trung bình thập phân cho `AC-04`/`AC-05`).
  - Bổ sung `<ScoreHistogramChart />` trong `apps/admin/components/ui/charts/` cho `5` khoảng điểm `0–20`, `20–40`, `40–60`, `60–80`, `80–100`.
  - Chuẩn hóa URL query sync (`?tab=...&range=...&standard=...`) kèm Smart Insights engine deterministic (chỉ bật khi `gradedCount >= 10` hoặc `S1 >= 20`, không hard-code).
- **Tiêu chí nghiệm thu:** Snapshot SSR render `valueFormat='percent'` không làm gãy trục Y `integer` ở Phase 1; điều hướng tab trực tiếp qua URL không làm lộ tab cấm với `teacher`.
- **Blocker hiện tại:** Không có (thuần `apps/admin`).

---

### `P2-02` — Learner Analytics (`02. Học viên`)
- **KPI phạm vi:** `LR-01` (Active vs Anonymized Learners), `LR-02` (Visitors `PARTIAL`), `LR-03` (Học viên mới theo ngày), `LR-04` (DAU/WAU/MAU phiên thi `PARTIAL`), `LR-05` (Stickiness `PARTIAL`), `LR-06` (Cohort Retention D1/D7/D30 — hiển thị thẻ `N/A · Chờ Event Tracking Phase 3`), `LR-07` (`age_group` & `<18`), `LR-08` (Mục tiêu & Trình độ mục tiêu), `LR-09` (Tỷ lệ OTP), `LR-10` (Thi lại `>= 2` lượt).
- **Nguồn dữ liệu thật:** `v_staff_learners`, `v_staff_visitors` (qua `P2-DB-VIEWS`), `exam_attempts`.
- **Quyền truy cập theo role:**
  - `admin`, `advisor`, `dpo`, `auditor`: xem đầy đủ chỉ số tổng hợp & tỷ lệ OTP.
  - `teacher`: **chỉ xem số liệu tổng hợp ẩn danh (`LR-01` count, `LR-07`, `LR-08`, `LR-10`)** — ẩn `LR-09` (trạng thái OTP cá nhân) và cấm đọc `full_name`/`email`/`phone_masked`.
- **Component tái sử dụng:** `MetricStrip`, `DistributionBarChart`, `TrendComparisonChart` (`valueFormat: 'integer'`), `StatusBadge`.
- **Tiêu chí nghiệm thu:** Tách rõ `active` (`1`) vs `anonymized` (`3`) trên `v_staff_learners`; `LR-04`/`LR-05` luôn gắn nhãn phạm vi *"Theo phiên thi"*; `LR-06` giữ `N/A`.
- **Blocker hiện tại:** Cần **`P2-DB-VIEWS`** (`v_staff_visitors`) để `LR-02` và `EN-10` chạy dưới quyền `shd_staff_api` (tránh fallback owner).

---

### `P2-03` — Academic Analytics (`04. Học thuật`)
- **KPI phạm vi:** Toàn bộ **`AC-01` → `AC-09`** (`Score Histogram`, `Pass Rate Trend`, Kết quả trung thực theo chuẩn/level không hạ cấp CEFR, Kỹ năng `Lesen` vs `Hören`, Phân rã theo `Teil`, `Top Wrong Questions` với ngưỡng `Mẫu nhỏ (<5)`, `Item Difficulty` ngưỡng `n >= 10`, `Retake Delta`, `Submitted Without Result Backlog`).
- **Quyền truy cập theo role:** `admin`, `teacher`, `auditor` xem đầy đủ (gồm `Top Wrong Questions` & `Teil`); `advisor` xem bảng tóm tắt điểm theo chuẩn để tư vấn; `dpo` ẩn tab Học thuật; **tuyệt đối không truy vấn `answer_keys`**.
- **Component tái sử dụng:** `ScoreHistogramChart` (mới từ `P2-01`), `TrendComparisonChart` (`valueFormat: 'percent'`), `DistributionBarChart`, `DataTable`, `MissingResultsDrawer` (`QH-04` + Phase 1).
- **Tiêu chí nghiệm thu:**
  - `Full Test` và `Skill-only` luôn tách 2 chuỗi/hàng độc lập (`AC-01`, `AC-02`).
  - Câu hỏi `< 10` lượt chấm trong `AC-07` trả `N/A (Thiếu cỡ mẫu)`.
  - Đề xuất phân tách rõ dữ liệu **lượt thử nghiệm kỹ thuật (`36–55 ms`, `0 câu trả lời`)** khỏi mẫu số `Tỷ lệ hoàn thành` thực tế (qua cờ nghiệp vụ hoặc lọc ngưỡng ở giai đoạn xử lý dữ liệu sạch, không tự ý sửa lịch sử).
- **Blocker hiện tại:** Cỡ mẫu thật trên Neon DB còn ít (`gradedCount = 2` vs `5` lượt `submitted` thiếu điểm) nên nhiều biểu đồ sẽ ở trạng thái cảnh báo cỡ mẫu nhỏ / `N/A` theo đúng quy tắc trung thực.

---

### `P2-04` — Content Intelligence (`05. Học liệu`)
- **KPI phạm vi:** **`CT-01` → `CT-08`** (`31/47` đề theo chuẩn/cấp độ, Pipeline bản nháp 4 bước `draft`/`ai_checked`/`teacher_approved`/`rejected`/`published`, Cảnh báo bản nháp quá hạn `>48h`, Kho `32` bài học theo `lesson_type` & `level_code`, Đề `0` lượt thi `AVAILABLE`, Đề bỏ dở cao `n >= 5`, Kiểm kê `117/300` file Audio & file mồ côi `PARTIAL`, Thời gian duyệt trung bình `CT-08`).
- **Nguồn dữ liệu thật:** `exams`, `exam_versions`, `exam_standards`, `levels`, `admin_exam_drafts`, `content_reviews`, `learning_lessons`, `assets`, `stimuli`, `exam_attempts`.
- **Quyền truy cập theo role:** Chỉ **`admin`, `teacher`, `auditor`** (`advisor` & `dpo` bị chặn `403` trên tab & API chi tiết học liệu).
- **Component tái sử dụng:** `MetricStrip`, `DistributionBarChart`, `DataTable`, `StatusBadge`, Drill-down links tới `/exams/reviews`, `/lessons`, `/media`.
- **Tiêu chí nghiệm thu:** Phần `Zero-View Lessons` (`CT-05`) và dung lượng `MB` (`CT-07`, khi `file_size_bytes = 0`) giữ trạng thái `PARTIAL`/`N/A` trung thực; không đánh đồng `22` bài học chưa gắn `audio_asset_id` thành `0` file âm thanh.
- **Blocker hiện tại:** Metadata `file_size_bytes` (`0`) và `learning_lessons.audio_asset_id` (`NULL`) chỉ được backfill ở Phase 3.

---

### `P2-05` — Growth & Lead Analytics (`06. Tăng trưởng`)
- **KPI phạm vi:** **`GR-01` → `GR-10`** (`Unique Cohort Funnel S1–S4` + `S5 N/A`, Bảng 6 chỉ số Consent & PH `<18` tách bạch, Phân bố **5 Nhóm Vòng đời Proposal v3.0 + `unclassified`**, Phân tầng `hot`/`warm`/`nurture` & `exam_timeline`, Lịch sử `lead_signals`, Tỷ lệ thu hồi Consent / Opt-out `GR-06`, thẻ trạng thái minh bạch cho `GR-07 NEED_TRACKING` và `GR-08/GR-09/GR-10 BLOCKED`).
- **Nguồn dữ liệu thật:** `leads`, `lead_signals`, `v_masked_learners`, `v_masked_guardians`, `v_masked_consents`, `consent_texts`, `consent_purposes`, `crm_outbox`, `crm_links` (loại `OC-DEMO-%`), tách sạch `admin_demo_leads`.
- **Quyền truy cập theo role:** `admin`, `advisor`, `dpo` (tập trung tuân thủ & thu hồi consent), `auditor` (chỉ đọc); **`teacher` BỊ CHẶN 100%** (cả tab lẫn API trả `null`/`403`).
- **Component tái sử dụng:** `CohortFunnelChart`, `DistributionBarChart`, `MetricStrip`, `StatusBadge`, Drill-down tới `/leads?lifecycleGroup=...&guardian=pending`.
- **Tiêu chí nghiệm thu:** Thiếu dữ liệu tuổi/nhóm luôn gắn `unclassified` (không tự suy diễn); mọi biến thể `OC-DEMO-%` bị loại khỏi `crmConfirmedCount`; `admin_demo_leads` bị loại hoàn toàn ở `production`.
- **Blocker hiện tại:** `GR-08..10` phụ thuộc R2 (`M09`/`M12`); `GR-07` chờ Phase 3 `learning_events`.

---

### `P2-06` — System Operations Analytics (`07. Vận hành`)
- **KPI phạm vi:** **`OP-01` → `OP-08`** (Độ trễ DB & cấu hình R2/Web/CRM, Cờ cô lập `Demo vs Production` + đếm riêng `admin_demo_leads`, Hàng đợi `crm_outbox` + `crm_inbound_events`, Thống kê truy cập PII `VIEW_LEAD_PHONE` & `REVEAL_PHONE_RATE_LIMITED` `HTTP 429`, Kiểm kê `assets.upload_status` + `PARTIAL` storage MB, Yêu cầu GDPR/Luật 91 `data_requests`, Gift Code Demo R1 `used_count / max_uses` `PARTIAL`, Phiên nhân sự hoạt động `staff_users`/`staff_sessions`).
- **Quyền truy cập theo role:** `admin`, `dpo` (tập trung PII audit, `429`, `data_requests`), `auditor` (chỉ đọc); ẩn với `teacher` & `advisor`.
- **Component tái sử dụng:** `MetricStrip`, `DataTable`, `StatusBadge`, `ErrorBanner`, liên kết tới `/staff` & `/gift-codes`.
- **Tiêu chí nghiệm thu:** Không lộ SĐT thô, khóa bí mật hoặc stack trace trong bảng audit `OP-04`; giữ rõ ghi chú phạm vi Gift Code Demo R1 (`Q14`).
- **Blocker hiện tại:** Cần **`P2-DB-VIEWS`** cấp `SELECT` cho `shd_staff_api` trên `crm_inbound_events` và `audit_logs` trước khi chuyển kết nối Production sang non-owner.

---

### `P2-07` — Regression, SQL Rollback Parity & Phase 2 Acceptance (`AC-LI-P2`)
- **Phạm vi kiểm định:**
  1. Kịch bản tích hợp PostgreSQL `BEGIN ... ROLLBACK` kiểm chứng số liệu thật giữa SQL và toàn bộ 7 khu vực API `/api/v1/dashboard?tab=...`.
  2. Chạy toàn bộ truy vấn Phase 2 dưới `SET LOCAL ROLE shd_staff_api` sau khi áp dụng `P2-DB-VIEWS` (`0` lỗi `42501`).
  3. Kiểm thử RBAC 5 vai trò (`admin`, `teacher`, `advisor`, `dpo`, `auditor`) + unauthenticated `401` + `teacher` bị chặn `growth`/`content-leads` và zero PII.
  4. Xác nhận `AC-LI-P2.01`..`AC-LI-P2.05`, `exam-ui-freeze-guard.test.ts` `9/9 PASS`, `node scripts/check-drift.mjs` Exit `0` (`INV-34`, `INV-40`), `pnpm lint`, `typecheck`, `check:deps`, `check:secrets`, build cả `@shd/admin` & `@shd/web`, và Playwright 5 viewport qua đủ 7 tab.
- **Tiêu chí nghiệm thu:** `100%` bất biến `QH-01`, `QH-02` và `AC-LI-P2` đạt PASS trước khi trình Product Owner UAT.

---

## Phần C — Thứ tự Triển khai Đề xuất

1. **`P2-DB-VIEWS`** *(Migration `0044` additive-only + `check-drift.mjs`)* → Gỡ blocker quyền `shd_staff_api` sạch sẽ theo Least Privilege.
2. **`P2-01`** → Hoàn thiện `valueFormat`, `ScoreHistogramChart` & bộ khung tab/RBAC.
3. **`P2-03` + `P2-04` + `P2-05` + `P2-02` + `P2-06`** → Triển khai các tab phân tích dùng dữ liệu thật.
4. **`P2-07`** → Kiểm định tổng hợp trên Neon Live & `next start` 5 viewport trước khi bàn giao UAT.
