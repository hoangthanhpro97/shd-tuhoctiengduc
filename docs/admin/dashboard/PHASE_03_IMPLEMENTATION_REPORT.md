# Báo cáo Triển khai `Phase 3` — Learning Event Tracking & Tab `03. Hành vi học` (`SHD Learning Intelligence`)

- **Mốc Git Baseline (`P2-04..06`):** `5cac960249b6b76ddf6a0719ad85f3c9203bdf18`.
- **Trạng thái hiện tại:** Hoàn tất triển khai và kiểm định toàn diện **Phase 3 (Learning Event Tracking trên `@shd/web` + Tab `03. Hành vi học` + DAU/WAU/MAU/Retention thực trên Tab `02. Học viên` tại `@shd/admin`)** trên môi trường `next start` nối Docker `shd_test` (`0045`, tài khoản LOGIN quyền tối thiểu `shd_app` và `shd_staff_api`). Toàn bộ thay đổi đang giữ ở working tree (**chưa `git commit`, chưa `git push`**) để Product Owner nghiệm thu.
- **Bảo toàn phạm vi khóa cứng:**
  + **`0` thay đổi trên 7 tệp phòng thi đóng băng:** [exam-ui-freeze-guard.test.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/tests/exam-ui-freeze-guard.test.ts) đạt **`9/9 PASS`**.
  + **`0` migration mới, `0` sửa migrations `0000`–`0045`:** Tận dụng bảng `public.learning_events` (đã cấp `INSERT` cho `shd_app` và `create_visitor()` `EXECUTE`) cùng Security Barrier View `v_staff_learning_event_analytics` và `v_staff_audio_usage_summary` từ Migration `0044`.
  + **Neon `DATABASE_URL` vận hành:** Giữ nguyên trạng tuyệt đối tại `0043` (`31 exams, 1678 questions, 1678 answer keys`, `52/52` bảng, `11/11` baseline views). Khi chạy trên DB `0043` chưa áp dụng `0044`, Dashboard tự bắt `SQLSTATE 42P01` và hạ trạng thái các chỉ số phụ thuộc về `N/A` thay vì lỗi HTTP 500.

---

## 1. Kiến trúc Thu thập Sự kiện Học tập An toàn (`@shd/web`)

1. **Hợp đồng & Bộ lọc Bảo mật ([learning-events-contract.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/learning-events-contract.ts)):**
   - Whitelist **8 sự kiện client** (`lesson_started`, `lesson_completed`, `diktat_completed`, `audio_played`, `explanation_viewed`, `learning_session_ended`, `cta_clicked`, `page_feature_opened`) và **2 sự kiện server-only** (`exam_started`, `exam_submitted` — trình duyệt không thể giả mạo qua API công khai).
   - Chuẩn hóa payload (`MAX_EVENT_PAYLOAD_BYTES = 2048`), tự động chuẩn hóa `durationSec` (`0..86400`), gắn `data_origin` (`production | demo | test`), và **chặn cứng `HTTP 400`** đối với khóa PII/đáp án (`phone`, `email`, `fullName`, `ipAddress`, các trường `answerKey`/lựa chọn đúng/khóa chấm điểm, và chuỗi email/SĐT Việt Nam).
2. **Service & API Route ([learning-events-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/server/learning-events-service.ts), [route.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/api/v1/events/route.ts)):**
   - Gọi `create_visitor(tokenHash, ua, NULL)` lấy `visitor_id` và `INSERT INTO learning_events` trực tiếp dưới **`shd_app LOGIN`** (tuyệt đối không chạy `SELECT` trên `learning_events`).
   - Giới hạn tốc độ `60` sự kiện/phút/visitor (`HTTP 429`), chống trùng lặp theo `eventId` (`5` phút) và burst cùng ngữ cảnh (`3–5` giây) trong bộ nhớ giới hạn kích thước; trả HTTP `202` fail-safe không làm gián đoạn luồng học khi DB tạm gián đoạn.
3. **Client Tracker & Thời lượng Thực tế ([learning-events-client.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/learning-events-client.ts), [LearningEventTracker.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/analytics/LearningEventTracker.tsx)):**
   - Bộ đếm `computeActiveElapsedDelta` chỉ tích lũy khi tab hiển thị (`visibilityState === 'visible'`) và người dùng thao tác trong vòng `60` giây (`IDLE_TIMEOUT_MS = 60_000`), gửi non-blocking bằng `navigator.sendBeacon` / `fetch(..., { keepalive: true })`.
4. **Điểm gắn kết trên `@shd/web` (ngoài 7 tệp phòng thi đóng băng):**
   - **Vòng đời thi ở Server:** [attempts/route.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/api/v1/attempts/route.ts) (`exam_started`), [attempts/[id]/submit/route.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/api/v1/attempts/%5Bid%5D/submit/route.ts) (`exam_submitted` kèm thời lượng làm bài).
   - **7 Chế độ & Bố cục Tự học:** Wrapper ngoài tại [chep-chinh-ta/[slug]/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/%28exam%29/chep-chinh-ta/%5Bslug%5D/page.tsx), [luyen-nghe/[slug]/lam-bai/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/%28exam%29/luyen-nghe/%5Bslug%5D/lam-bai/page.tsx), [luyen-doc/[slug]/lam-bai/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/%28exam%29/luyen-doc/%5Bslug%5D/lam-bai/page.tsx), [hoc-tap/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/%28public%29/hoc-tap/page.tsx), [bai-mau-schreiben/[slug]/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/%28public%29/bai-mau-schreiben/%5Bslug%5D/page.tsx), [bai-mau-sprechen/[slug]/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/app/%28public%29/bai-mau-sprechen/%5Bslug%5D/page.tsx), [WritingWorkspace.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/model-answers/writing/WritingWorkspace.tsx), [SpeakingPracticeWorkspace.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/model-answers/speaking/SpeakingPracticeWorkspace.tsx), [ShadowingWorkspace.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/diktat/ShadowingWorkspace.tsx), [LearningDetail.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/learning/LearningDetail.tsx), [ModelAnswerDetail.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/model-answers/ModelAnswerDetail.tsx), [ExamExplanationRoom.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/exam/ExamExplanationRoom.tsx), [ResultClient.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/results/ResultClient.tsx), [TopAnnouncementBar.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/layout/TopAnnouncementBar.tsx), [FloatingSupportBar.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/layout/FloatingSupportBar.tsx).

---

## 2. Tab `03. Hành vi học` & Nâng cấp Retention trên Tab `02. Học viên` (`@shd/admin`)

- **Backend Analytics ([dashboard-analytics.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/dashboard-analytics.ts), [dashboard-deep-analytics.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/dashboard-deep-analytics.ts), [kpi-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/kpi-service.ts)):**
  + Khóa RBAC: `engagementAnalytics` chỉ cấp cho `admin`, `teacher` (Zero-PII) và `auditor` (chỉ đọc); `advisor` và `dpo` nhận `engagementAnalytics: null`; `teacher` vẫn nhận `learnerAnalytics: null`.
  + Toàn bộ truy vấn sự kiện & audio đọc qua `v_staff_learning_event_analytics` và `v_staff_audio_usage_summary` (`0044`, bắt lỗi `42P01` tự hạ `N/A`), tuyệt đối không truy vấn trực tiếp `learning_events`, `visitors`, `attempt_audio_plays` hay `answer_keys`.
- **Tab `03. Hành vi học` ([LearningEngagementTab.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/LearningEngagementTab.tsx), [DashboardPreviewTabs.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/DashboardPreviewTabs.tsx)):**
  + **5 KPI cốt lõi:** `Tổng phiên học tập`, `Thời gian học thực tế` (loại chờ `>60s`), `Bài học bắt đầu / Hoàn thành`, `Lượt phát Audio` (tách tự học vs phòng thi), `Lượt hoàn thành Diktat` kèm so sánh kỳ trước.
  + **Phân bố 7 chế độ & Xu hướng ngày:** `DistributionBarChart` đủ 7 chế độ (`Online Test`, `Hören`, `Lesen`, `Diktat`, `Schreiben`, `Sprechen`, `Shadowing`) + `TrendComparisonChart` chuyển đổi `Phiên học` / `Phút học thực tế`.
  + **Khung giờ 24h GMT+7 & Tương tác sâu:** Biểu đồ SVG 24 cột (cột cao điểm tô `#DA2527`), `Lượt xem giải thích đáp án`, `Người học luyện lại (≥2 phiên)`, `Tỷ lệ bỏ dở bài thi thử`, `Lượt bấm CTA`, và bảng `DataTable` tỷ lệ rời bài từng nội dung tự học gắn cảnh báo `Mẫu nhỏ (<5)`.
- **Tab `02. Học viên` ([LearnerAnalyticsTab.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/LearnerAnalyticsTab.tsx)):**
  + Tự động chuyển từ trạng thái chờ `N/A` sang **DAU / WAU / MAU toàn nền tảng, Stickiness, Activation Rate, Tần suất học (ngày/tuần)** và **Cohort Retention `D1 / D7 / D30`** khi có `learning_events`.
  + Khi `eligibleCohortSize === 0`, giữ nguyên nhãn **`Chưa đủ chu kỳ quan sát`** (tuyệt đối không hiển thị `0%` sai lệch).

---

## 3. Cập nhật Mức độ Sẵn sàng Dữ liệu (`Data Readiness`)

- Trước Phase 3 (`05038cd`): `40 AVAILABLE / 14 PARTIAL / 6 NEED_TRACKING / 5 BLOCKED` (65 chỉ số).
- Sau Phase 3 (khi vận hành cùng Security Views `0044` và có sự kiện học tập thực): mở khóa **6/6 chỉ số nhóm `NEED_TRACKING`** (hành vi 7 chế độ, thời lượng học chủ động, DAU/WAU/MAU/Retention/Frequency toàn nền tảng, Audio tự học, Drop-off bài học, Khung giờ 24h & CTA click) → **`46 AVAILABLE / 14 PARTIAL / 0 NEED_TRACKING / 5 BLOCKED`** (5 chỉ số `BLOCKED` còn lại thuộc R2: One Center CRM thật, GA4/UTM và chi phí CPL/CAC; trên Neon DB đang giữ `0043`, các chỉ số đọc view `0044` trả `N/A` an toàn cho đến khi lên lịch áp dụng `0044`–`0045`).

---

## 4. Kết quả Kiểm định & Bằng chứng Thực tế

1. **Freeze Guard & Static Gates:**
   - `pnpm exec vitest run apps/web/tests/exam-ui-freeze-guard.test.ts` → **`9/9 PASS`**.
   - `pnpm lint` → Exit `0`.
   - `pnpm typecheck` → Exit `0` (`tsc -b`, `@shd/web`, `@shd/admin`).
   - `pnpm check:deps` → Exit `0` (`153` modules, `296` dependencies).
   - `pnpm check:secrets` → `778` tệp tracked đạt `0` vi phạm (kèm quét thủ công toàn bộ tệp untracked Phase 3 đạt `0` vi phạm).
   - `pnpm test` → **`50 passed | 1 skipped (51)` files · `287 passed | 2 skipped (289)` tests** ([phase3-learning-events.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/tests/phase3-learning-events.test.tsx) `5/5`, [phase03-engagement-retention.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/phase03-engagement-retention.test.tsx) `3/3`; `database.integration.test.ts` bỏ qua `2` test do không bật `SHD_RUN_DB_INTEGRATION=1`).
   - `pnpm --filter @shd/web build` & `pnpm --filter @shd/admin build` → Cả 2 build nối tiếp Exit `0`.
2. **Live Docker `shd_test` (`next start` với `shd_app` + `shd_staff_api LOGIN`, `0` lỗi `42501`):**
   - Kiểm thử end-to-end Phase 3: từ chối payload PII/giả mạo `400`, khử trùng lặp `eventId`, ghi đủ `13` sự kiện thật qua API + vòng đời thi (`exam_started`/`exam_submitted`) + beacon trình duyệt thật tại `/hoc-tap`, xác minh RBAC 5 vai trò, đối soát cohort chưa đủ ngày (`Chưa đủ chu kỳ quan sát`) lẫn cohort `D1 = 50%`, `D7 = 100%`, `D30 = Chưa đủ chu kỳ quan sát`, và kiểm tra `0px` tràn ngang trên `1366×768`, `1440×900`, `768×1024`, `390×844`.
   - `node scripts/verify-p2-runtime-flows.mjs` → **PASS (`0` lỗi `42501`, `events_count=22`)**, sau đó đã reset sạch `shd_test` về `baseline-8` bằng `node scripts/setup-test-db.mjs --reset --seed-baseline-8`.
3. **Neon `DATABASE_URL` vận hành:** `node scripts/verify-seed.mjs` (`31 exams, 1678 questions, 1678 answer keys`) & `node scripts/check-drift.mjs` (`52/52` bảng, `11/11` baseline views tại `0043`) đều **PASS**.
4. **Ảnh chụp Playwright Full-Page (`1366×768`, đã kiểm tra trực tiếp):**
   - **Tab `03. Hành vi học` — `admin`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase03-screenshots\phase3-engagement-admin-1366x768.png`
   - **Tab `03. Hành vi học` — `teacher`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase03-screenshots\phase3-engagement-teacher-1366x768.png`
   - **Tab `02. Học viên` (Cohort Retention `D1/D7` + `D30` chưa đủ chu kỳ) — `admin`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\phase03-screenshots\phase3-learners-retention-admin-1366x768.png`
