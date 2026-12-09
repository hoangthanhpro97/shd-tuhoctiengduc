# Kế hoạch Triển khai Theo Giai đoạn (Phase 1 → Phase 7)

- **Nguyên tắc chia pha:** Tách bạch dứt khoát giữa **Phase 1–2** (triển khai ngay lập tức **100% trong `apps/admin`**, khai thác trọn vẹn `40` KPI `AVAILABLE` + `14` KPI `PARTIAL` từ dữ liệu Neon PostgreSQL hiện có, **0 đụng chạm `apps/web`**) và **Phase 3+** (bổ sung lớp thu thập sự kiện `learning_events` trên `apps/web` nhưng vẫn **khóa cứng 7 file UI phòng thi đóng băng**).
- **Bảo toàn kiến trúc:** Mọi phase tuân thủ `INV-34`, `INV-40`, cô lập `Demo vs Production`, chuẩn `QH-01`, và khóa 7 file được kiểm chứng bởi `apps/web/tests/exam-ui-freeze-guard.test.ts`.

---

## Tổng quan Lộ trình 7 Phase

| Phase | Tên Work Package | Phạm vi Codebase | DB / Migration | Giá trị Điều hành Mở khóa |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 1** | **Executive Overview + SVG Chart Kit + Period Comparison + Action Center** | `apps/admin/**` **ONLY** | **0** migration mới | Khung dashboard 4 trụ cột gọn đẹp, so sánh kỳ `7d/30d/90d`, Action Center 1 chạm, Smart Insights dựa trên ngưỡng thống kê. |
| **Phase 2** | **Role-Based Workspaces & Deep-dive Tabs (`Learners`, `Academic`, `Content`, `Growth`, `Operations`)** | `apps/admin/**` **ONLY** | **0** *(khuyến nghị `0044` least-privilege view trước khi chuyển Production non-owner)* | Mở khóa toàn bộ **54/65 KPI** có dữ liệu thật (`Academic 9/9`, `Growth S1–S4 + 6 Consent`, `Content 47 đề`, `Ops latency/outbox/429`). |
| **Phase 3** | **Web Learning Event Tracking (`POST /api/v1/events`) + Audio/Section RPC Wiring + Asset Backfill** | `apps/web/**` (ngoài 7 file đóng băng) + `packages/contracts`, `packages/db`, `scripts` | Additive migration (`0045`): `record_learning_event`, `attempt_answers.time_spent_seconds`, `v_staff_visitors`, backfill `assets` & `learning_lessons` | Bắt đầu ghi dữ liệu thật cho **7 chế độ học**, `audio_play`, `lesson_viewed/completed`, `cta_clicked`, `Time-on-Question`. |
| **Phase 4** | **Learning Engagement, Cohort Retention (D1/D7/D30) & Hourly Study Heatmap** | `apps/admin/**` | **0** | Kích hoạt đầy đủ Tab `03. Learning Engagement`, ma trận giữ chân Cohort và bản đồ nhiệt `T2–CN × 00–23h (GMT+7)`. |
| **Phase 5** | **Academic Mastery Matrix (`Teil` / Độ khó câu hỏi) & Export Kiểm toán** | `apps/admin/**` | **0** | Phân rã điểm yếu đến từng `Teil`, hiệu chỉnh câu hỏi (`n >= 10`), phân tích cải thiện làm lại đề, xuất báo cáo có audit log. |
| **Phase 6** | **Proposal V3.0 Target Tracking & Quản trị Ngưỡng Cảnh báo** | `apps/admin/**` | **0** | Đối chiếu tiến độ trực quan với các mốc Proposal (`47 đề`, `300 MP3`, `350–700+ Leads/tháng`), cấu hình ngưỡng cảnh báo không PII. |
| **Phase 7** | **Tích hợp Đối tác R2 (`M09` CRM + `M12` GA4/UTM + `M14`/`M15` Console)** | `apps/admin/**`, worker CRM, GA4 connector | Theo thiết kế R2 tương ứng | Mở khóa **5 KPI `BLOCKED`**: `OV-07`, `OV-08`, `GR-08`, `GR-09`, `GR-10` và bước phễu `S5` (CRM thật, Test 1-1, doanh thu, CAC). |

---

## Chi tiết từng Work Package

### Phase 1 — Executive Overview, Shared SVG Charts & So sánh Kỳ (Làm ngay)
- **Phạm vi tác động (`apps/admin/**` ONLY):**
  1. `apps/admin/components/ui/charts/` *(mới)*: xây dựng `Sparkline.tsx`, `TrendComparisonChart.tsx`, `CohortFunnelChart.tsx`, `DistributionBarChart.tsx` (React 19 SSR-safe SVG, `tabular-nums`, bảng màu SHD `#DA2527` / `#111827` / `#9CA3AF`, hover tooltip không phụ thuộc `ResizeObserver`).
  2. `apps/admin/lib/server/kpi-service.ts` & `apps/admin/app/api/v1/dashboard/route.ts`:
     - Bổ sung `range = '90d'` (bên cạnh `'7d' | '30d' | 'all'`), `tab` query param.
     - Thêm bộ truy vấn kỳ trước liền kề (`comparison`: tính delta tuyệt đối, điểm phần trăm `pp`, hoặc `deltaType: 'new_baseline'` khi kỳ trước = `0` — theo đúng `Asia/Ho_Chi_Minh`).
     - Thêm chuỗi thời gian theo ngày (`timeSeries: DailyMetricPoint[]`) cho Lượt thi, Người học thi, Lead mới.
     - Thêm `actionCenter: ActionCenterItem[]` (đã lọc chặt theo `actorRole`: `teacher` không nhận item chứa PII/Lead).
     - Thêm `smartInsights: SmartInsightItem[]` chạy hoàn toàn theo quy tắc ngưỡng mẫu (`gradedCount >= 10`, `cohortS1 >= 20`) — khi chưa đủ dữ liệu trả về trạng thái *"Chưa đủ cỡ mẫu tối thiểu"*.
  3. `apps/admin/components/DashboardClient.tsx` + sub-components trong `apps/admin/components/dashboard/`:
     - Tách trang Tổng quan gọn trong ~1.5–2 màn hình, đẩy `Top câu hỏi hay sai nhất` sang Tab `Học thuật` để tránh bảng dài trên màn hình đầu.
     - Gắn tab bar phong cách Linear/Stripe (`underline #DA2527`) chỉ hiển thị các tab mà vai trò được phép truy cập.

### Phase 2 — Deep-dive Analytics Tabs & Least-Privilege Preparation (Làm ngay)
- **Phạm vi tác động chính (`apps/admin/**` ONLY):**
  1. Xây dựng 5 module truy vấn & UI tab chuyên sâu tận dụng 100% dữ liệu đang có trên DB:
     - **Tab `02. Học viên`:** `LR-01..LR-10` (cơ cấu `age_group`, `<18`, mục tiêu CEFR, tỷ lệ xác thực OTP, học viên thi lại `>= 2` lượt, DAU/WAU/MAU kèm nhãn trung thực *"Phạm vi: Hoạt động thi"*).
     - **Tab `04. Học thuật`:** `AC-01..AC-09` (Score Histogram `Full Test` vs `Skill-only`, Pass Rate Trend, chuẩn thi không hạ cấp CEFR, `Lesen` vs `Hören`, danh sách bài nộp `submitted` bị kẹt chưa chấm, bảng `Top câu hỏi hay sai nhất` có `Mẫu nhỏ (<5)`).
     - **Tab `05. Học liệu`:** `CT-01..CT-08` (tiến độ `31/47` đề theo chuẩn/cấp độ, pipeline 4 bước `admin_exam_drafts`, bản nháp quá hạn `>48h`, kho `32` bài học theo loại, đề chưa có lượt thi, đề bỏ dở cao, kiểm kê `117/300` file MP3 R2 & file mồ côi).
     - **Tab `06. Tăng trưởng & Lead`:** `GR-01..GR-06` (Cohort Funnel `S1–S4` + `S5 N/A`, bảng 6 chỉ số Consent tách bạch, 5 nhóm vòng đời Proposal v3.0 + `unclassified`, phân tầng `Hot/Warm/Nurture`, `exam_timeline`, `lead_signals`, tỷ lệ thu hồi consent/opt-out, dải trạng thái minh bạch phần `GA4/CRM` chờ R2).
     - **Tab `07. Vận hành hệ thống`:** `OP-01..OP-08` (độ trễ kết nối Neon PostgreSQL live, trạng thái R2/CRM/GA4, cờ cô lập Demo vs Production, `crm_outbox`, thống kê `VIEW_LEAD_PHONE` & `429 Rate-Limited`, `assets` upload status kèm cảnh báo thiếu `file_size_bytes`, `data_requests`, Gift Code Demo R1, phiên nhân sự hoạt động).
  2. **Chuẩn bị cắt chuyển Role Production (`shd_staff_api`):** Nếu vận hành Production kết nối Postgres bằng `shd_staff_api` thay vì Owner ngay sau Phase 2, thực hiện 1 migration additive `0044_dashboard_least_privilege_views.sql` (tạo `v_staff_visitors`, `v_staff_learning_events`, và `GRANT SELECT` cho `attempt_audio_plays`, `attempt_entitlements`, `audit_logs`, `crm_inbound_events`, cập nhật `scripts/check-drift.mjs`).

### Phase 3 — Web Learning Event Tracking & Data Quality Backfill
- **Ràng buộc khóa cứng:** Kiểm tra SHA-256 trước và sau chỉnh sửa — **0 byte thay đổi** trên cả 7 file UI phòng thi đóng băng (`exam-ui-freeze-guard.test.ts` = `9/9 PASS`).
- **Công việc thực thi:**
  1. **Migration DB (`0045`):**
     - Hàm `record_learning_event(p_visitor_id, p_attempt_id, p_event_name, p_payload)` (`SECURITY DEFINER`, ép allowlist event & từ chối key PII/đáp án).
     - Thêm cột nullable `attempt_answers.time_spent_seconds integer` và cập nhật `save_attempt_answer` lưu giá trị hợp lệ.
  2. **Backfill dữ liệu seed (chạy script an toàn idempotent):**
     - Đọc `HEAD` metadata từ Cloudflare R2 (hoặc file nguồn seed) cập nhật `assets.file_size_bytes` & `duration_seconds` cho `117` bản ghi hiện có (mở khóa số liệu `MB / 885.75 MB` thật).
     - Gắn `learning_lessons.audio_asset_id` cho các bài `diktat` / `hoeren` / `sprechen` đang tham chiếu file MP3 trong `payload`.
     - Kiểm tra và xử lý `5` bản ghi `exam_attempts` trạng thái `submitted` đang thiếu `results` (xác minh nguyên nhân trước khi tính chấm lại hay đánh dấu lỗi).
  3. **Backend API (`apps/web/app/api/v1/`):**
     - Tạo `POST /api/v1/events/route.ts` (Zod validation + rate limit `60 req/min/visitor`).
     - Bổ sung gọi `record_learning_event` & `start_audio_play` / `enter_section` tại server bên trong `attempts/route.ts`, `attempts/[id]/submit/route.ts`, `attempts/[id]/unlock/route.ts`, `media/stream/route.ts`.
  4. **Frontend Beacon (`apps/web` non-frozen components):**
     - Gắn `<LearningEventTracker />` nhẹ vào `(public)/layout.tsx`, `LearningCatalog`, `LearningDetail`, `WritingWorkspace`, `SpeakingPracticeWorkspace`, `TopAnnouncementBar`, `FloatingSupportBar`, `LeadGateModal` (chỉ sự kiện mở modal, 0 PII).

### Phase 4 — Learning Engagement, Retention Cohort & Hourly Heatmap
- Mở khóa dữ liệu thật trên `03. Learning Engagement` (`EN-01..EN-10`) và `GR-07` (`CTA Click-Through`).
- Triển khai `<RetentionCohortMatrix />` (`LR-06`: D1 / D7 / D30) với cơ chế đánh dấu `Chưa đủ ngày` khi cohort mới chưa tới mốc `D+7` hoặc `D+30`.
- Triển khai `<HourlyHeatmapGrid />` (`EN-07`) theo `Asia/Ho_Chi_Minh`.

### Phase 5 — Academic Mastery Matrix & Export Kiểm toán
- Mở khóa ma trận năng lực `Chuẩn thi × Cấp độ × Kỹ năng × Teil` (`AC-05`), phân tích độ khó câu hỏi khi `n >= 10` (`AC-07`), bảng cải thiện điểm thi lại (`AC-08`).
- Bổ sung xuất CSV an toàn cho báo cáo học thuật/hệ thống (loại trừ PII thô, ghi `admin_audit_logs`, chặn `teacher` xuất danh sách học viên có trường định danh).

### Phase 6 — Proposal Target Tracking & Ngưỡng Cảnh báo
- Hiển thị thanh tiến độ mục tiêu Proposal v3.0 trên Dashboard (`admin` / `advisor` / `teacher` theo đúng mục tiêu vai trò).
- Cho phép `admin` điều chỉnh ngưỡng Smart Insights / cảnh báo (VD: số giờ coi là bản nháp quá hạn `48h`, cỡ mẫu tối thiểu `10`) lưu riêng tại cấu hình nội bộ, không trộn vào `site_settings` public.

### Phase 7 — Tích hợp R2 (`M09` CRM, `M12` Marketing/GA4, `M14` DPO, `M15` Ops)
- Nối `M09` One Center CRM Worker + Webhook inbound → kích hoạt `OV-07`, `OV-08`, bước `S5` của Funnel và `GR-09` (Test 1-1, ghi danh khóa học, hợp đồng Ausbildung/§18b).
- Nối `M12` Google Analytics 4 / Search Console / Chi phí Marketing → kích hoạt `GR-08` (nguồn kênh SEO/UTM) và `GR-10` (CAC/ROI so sánh với mục tiêu giảm `≥ 40%`).
- Liên kết nút Drill-down sang tuyến chuyên biệt `/compliance` (`M14`) và `/system` (`M15`) khi các phân hệ R2 được phê duyệt xây dựng.
