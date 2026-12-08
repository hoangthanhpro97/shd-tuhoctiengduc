# SHD ADMIN — KPI DEFINITION MATRIX (`QH-01`)

> **Phạm vi áp dụng:** `M01` (Dashboard `/`, `GET /api/v1/dashboard`), `M07` (Học viên `/students`, `GET /api/v1/students*`), `M08` (Lead Lifecycle `/leads`, `GET /api/v1/leads*`), và công thức chấm điểm cốt lõi `@shd/core` / `@shd/contracts`.  
> **Nguồn chuẩn hóa:** [lead-reconciliation.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/lead-reconciliation.ts), [kpi-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/kpi-service.ts), [leads-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/leads-service.ts), [students-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/students-service.ts), [scoring.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/core/src/grading/scoring.ts), [grading.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/contracts/src/grading.ts).

---

## 1. Quy tắc Bộ lọc Chung (`range` & `standard`)

- **`range` (`7d` | `30d` | `all`, mặc định `'all'`):**
  - Chuyển đổi thành mốc `cutoff` (`now() - 7 days` / `now() - 30 days` / `NULL`).
  - Áp dụng đồng bộ trên trường **`exam_attempts.started_at >= cutoff`** cho toàn bộ Khối Học thuật (`totalAttempts`, `completedAttempts`, `fullTest`, `skillOnly`, `distribution`, `topWrongQuestions`), Phễu Cohort Duy nhất (`S1..S5`), và dùng **`COALESCE(ea.started_at, ld.created_at) >= cutoff`** cho thống kê Lead Compliance M01.02 để không lệch cohort khi Lead nộp sau lúc bắt đầu thi.
- **`standard` (`all` | `osd` | `goethe` | `<exam_standards.code>`):**
  - Join động `exams.standard_id -> exam_standards.id`.
  - Hỗ trợ bí danh `'osd' <-> 'oesd'` (và fallback slug `osd-*` / `goethe-*`) và cho phép mọi chuẩn mới phát sinh từ `exam_standards`.
- **Cô lập Demo (`FND-05` / `SEC-07`):** Tuyệt đối KHÔNG cộng `admin_demo_leads` vào bất kỳ KPI thật nào; ở `SHD_RUNTIME_STAGE = 'production'` không truy vấn bảng demo.

---

## 2. Nhóm KPI Học thuật (`M01.01`)

| Tên KPI / Field API | Bảng nguồn | Công thức & Điều kiện | Mẫu số | Quy tắc chống trùng | Điều kiện `null` / `N/A` |
|---|---|---|---|---|---|
| `academic.totalAttempts` | `exam_attempts` | `COUNT(DISTINCT ea.id)` thỏa `(range, standard)` | — | `DISTINCT ea.id` | Không (`0` nếu rỗng) |
| `academic.completedAttempts` | `exam_attempts` | `COUNT(DISTINCT ea.id) FILTER (WHERE ea.status IN ('submitted', 'graded'))` | — | `DISTINCT ea.id` | Không (`0` nếu rỗng) |
| `academic.completionRatePct` | `exam_attempts` | `ROUND((completedAttempts / totalAttempts) * 100)` | `totalAttempts` | `DISTINCT ea.id` | `null` (`N/A`) khi `totalAttempts = 0` |
| `academic.fullTest.averageScorePct` / `academic.averageScorePct` | `results`, `exam_attempts` | `ROUND(AVG(r.percentage) FILTER (WHERE COALESCE(ea.section_filter, 'all') = 'all'), 1)` | `fullTest.gradedCount` | `DISTINCT r.id` (`1` result / `1` attempt) | `null` (`N/A`) khi `fullTest.gradedCount = 0` |
| `academic.fullTest.passRatePct` / `academic.passRatePct` | `results`, `exam_attempts` | `ROUND((fullTestPassed / fullTestGraded) * 100)` với `r.benchmark_status_code = 'pass'` | `fullTest.gradedCount` | `DISTINCT r.id` | `null` (`N/A`) khi `fullTest.gradedCount = 0` |
| `academic.skillOnly.*` | `results`, `exam_attempts` | Tương tự nhưng lọc `COALESCE(ea.section_filter, 'all') <> 'all'` — tách biệt hoàn toàn khỏi chỉ số `Full Test` | `skillOnly.gradedCount` | `DISTINCT ea.id` / `DISTINCT r.id` | `null` (`N/A`) khi mẫu số bằng `0` |
| `academic.distribution[]` | `exam_standards`, `levels`, `exams`, `exam_versions`, `exam_attempts` | Gom nhóm động theo `(es.code, lv.code)` sắp xếp theo `lv.rank_order, es.name`; `sharePct = ROUND((attempts / SUM(attempts)) * 100)` | Tổng lượt thi của các nhóm hiển thị | `DISTINCT e.id` (published) & `DISTINCT ea.id` | `sharePct = null` (`N/A`) nếu tổng lượt thi = `0` |
| `academic.topWrongQuestions[]` | `result_item_scores`, `results`, `exam_attempts`, `questions`, `sections`, `skills` | `wrongCount = COUNT(*) FILTER (WHERE NOT ris.is_correct)`, `attemptCount = COUNT(*)`, `wrongRatePct = ROUND((wrongCount / attemptCount) * 100)`. Gắn cờ `isSmallSample = attemptCount < 5` | `attemptCount` của từng câu hỏi | Nhóm theo `q.id` (1 item score / question / result) | Không (chỉ hiện câu có `wrongCount > 0`) |

---

## 3. Phễu Chuyển đổi theo Người học Duy nhất (`M01.02` Unique Cohort Funnel)

- **Định danh người học duy nhất trong cohort (`actor_key`):**
  ```sql
  COALESCE(
    fa.learner_id::text,
    vtl.learner_id::text, -- ánh xạ qua lịch sử visitor_id -> learner_id mới nhất
    'visitor:' || fa.visitor_id::text
  )
  ```
  Bảo đảm:
  - Một `visitor_id` làm `N` lượt thi chưa định danh chỉ tính **`1` người học**.
  - Một `visitor_id` có lượt làm bài chưa gắn `learner_id` và một lượt đã gắn cùng `learner_id` qua OTP chỉ tính **`1` người học**.
  - Mọi bước tuân thủ bất biến đơn điệu: **`S1 >= S2 >= S3 >= S4 >= S5`**, không bước nào vượt `100%`.

| Bước | Key & Nhãn UI | Công thức | Mẫu số `stepConversionPct` | Mẫu số `cohortConversionPct` | Điều kiện `null` / `N/A` |
|---:|---|---|---|---|---|
| **1** | `started` · Người học bắt đầu thi (duy nhất) | `COUNT(*)` trên `cohort_actors` | `S1` (`100%` nếu `> 0`) | `S1` (`100%` nếu `> 0`) | `null` (`N/A`) khi `S1 = 0` |
| **2** | `submitted` · Người học nộp bài | `COUNT(*) FILTER (WHERE has_submitted)` | `S1` | `S1` | `null` (`N/A`) khi `S1 = 0` |
| **3** | `lead` · Lead định danh (trong cohort) | `COUNT(*) FILTER (WHERE has_submitted AND ld.id IS NOT NULL)` | `S2` | `S1` | `null` (`N/A`) khi `S2 = 0` (hoặc `S1 = 0` cho cohort) |
| **4** | `eligible_crm` · Đủ điều kiện chuyển CRM | `COUNT(*) FILTER (WHERE S3 AND isCrmEligibleSql)` | `S3` | `S1` | `null` (`N/A`) khi `S3 = 0` |
| **5** | `confirmed_crm` · Đã đồng bộ One Center CRM thật | Nếu `crmConfigured = false` -> `null`; nếu `true` -> `COUNT(*) FILTER (WHERE S4 AND confirmedRealCrmSql)` | `S4` | `S1` | `null` (`N/A`, nhãn `"Chưa kết nối CRM thật"`) khi `crmConfigured = false` hoặc mẫu số = `0` |

---

## 4. Tách bạch 6 Chỉ số Consent & Trạng thái CRM (`Q01` + `Q02`)

### 4.1. Quy tắc Hợp nhất Consent & Guardian (`evaluateLeadCrmAndCompliance`)

1. **`phoneVerified`**: `learners.phone_verified_at IS NOT NULL`.
2. **`educationConsentStatus`**: Lấy bản ghi mới nhất từ `v_masked_consents` (`ORDER BY recorded_at DESC, id DESC LIMIT 1`) theo `consent_purposes.code = 'shd_education'`. **Không** dùng làm điều kiện cho phép tiếp thị / đẩy CRM.
3. **`marketingConsentStatus`**: Nếu `leads.marketing_opt_out_at IS NOT NULL` hoặc bản ghi mới nhất cho `consent_purposes.code = 'shd_career'` có `action = 'revoked'` => `'revoked'`; chỉ `'granted'` khi không opt-out và bản ghi mới nhất `shd_career` là `'granted'`.
4. **`guardianVerifiedOrAdult`**: `NOT (learners.is_under_18 = true OR age_group = 'student_under18')` **HOẶC** `v_masked_guardians.verification_status = 'approved'`.
5. **`crmEligible`**: Đúng khi và chỉ khi thỏa đồng thời `(1) AND (3) AND (4)`.

### 4.2. 6 Chỉ số Tách biệt trên `M01.02`

| # | Field API (`conversion.*`) | Định nghĩa chính xác | Điều kiện `null` / `N/A` |
|---:|---|---|---|
| 1 | `phoneVerifiedCount` | Số Lead có `learners.phone_verified_at IS NOT NULL` | `0` nếu chưa có |
| 2 | `educationConsentCount` | Số Lead có bản ghi mới nhất `shd_education = 'granted'` | `0` nếu chưa có |
| 3 | `careerMarketingConsentCount` | Số Lead có `marketing_opt_out_at IS NULL` AND bản ghi mới nhất `shd_career = 'granted'` | `0` nếu chưa có |
| 4 | `guardianVerifiedOrAdultCount` | Số Lead đủ 18+ hoặc `<18` đã có `guardians.verification_status = 'approved'` | `0` nếu chưa có |
| 5 | `eligibleForCrmCount` | Số Lead thỏa đồng thời `phoneVerified` + `shd_career` active + `guardianVerifiedOrAdult` | `0` nếu chưa có |
| 6 | `crmConfirmedCount` & `crmSyncRatePct` | Số Lead có đồng bộ CRM thật được xác nhận (`crmConfirmed = true`); tỷ lệ `crmConfirmedCount / eligibleForCrmCount` | **`null` (`N/A` + `"Chưa kết nối CRM thật"`)** nếu `!crmConfigured` hoặc `eligibleForCrmCount = 0` |

### 4.3. Quy tắc 5 Trạng thái CRM (`LeadCrmStatus`)

| Trạng thái | Điều kiện xác định (thống nhất giữa `M01` và `M08`) |
|---|---|
| `delivered` | `crmConfigured = true` **AND** có `crm_links` thật (`synced_at IS NOT NULL`, `one_center_student_id NOT LIKE 'OC-DEMO-%'`) **AND** `crm_outbox` có bản ghi `status = 'delivered'` cho Lead/Learner đó |
| `failed` | Không đạt `delivered`, bản ghi `crm_outbox` mới nhất có `status IN ('failed', 'dead_letter')` |
| `queued` | Không đạt `delivered`, bản ghi `crm_outbox` mới nhất có `status IN ('pending', 'processing')` |
| `not_configured` | `crmConfigured = false` (chưa cấu hình `ONE_CENTER_CRM_WEBHOOK_URL` hợp lệ) và không có hàng đợi outbox `queued`/`failed` (mọi dòng `OC-DEMO-*` bị loại hoàn toàn) |
| `pending` | `crmConfigured = true`, chưa có `delivered` hợp lệ và chưa xếp hàng `queued`/`failed` |

- **Chỉ số chờ nguồn ngoài (luôn `N/A` ở R1):** `seoVisits`, `cac`, `roi`.

---

## 5. Nhãn Kết quả Thi & CEFR (`M07`, `M08`, `@shd/core`)

- **Công thức chấm điểm gốc (`packages/core/src/grading/scoring.ts`):** Giữ nguyên `percentage = ROUND((totalScore / maxPossibleScore) * 100, 2)` và kiểm tra từng kỹ năng đạt `minPassingScorePerSkill`.
- **Không hạ cấp trình độ sai (`cefrEstimateCode`):**
  - `scoreAttempt` chỉ gán `input.levelCode` khi `isPassed = true`; khi `near_pass` hoặc `not_pass`, trả `'unassessed'` (tuyệt đối không gán `'A1'`/`'A2'`).
- **Hiển thị trên Admin (`M07` / `M08` via `resolveExamOutcomeDisplay`):**
  - Dù bản ghi DB cũ lưu `results.cefr_estimate_code` là `'A1'` hoặc `'A2'`, tầng Service & UI luôn trình bày theo **Cấp độ đề thi thực tế (`levels.code`) + Trạng thái benchmark**:
    * `Đạt chuẩn B2` (`pass`) / `Gần đạt chuẩn B2` (`near_pass`) / `Chưa đạt chuẩn B2` (`not_pass`) kèm `%` điểm & danh sách `weakSkills` dưới ngưỡng đạt.
    * Cột/nhãn **Đánh giá CEFR chính thức** luôn cố định là: **`Chưa đánh giá chính thức (chờ chuẩn học thuật)`**.
  - Với học viên chưa có bài đã chấm (`gradedCount = 0`), trả `hasVerifiedScoreData = false`, `latestPercentage = null`, `progressLabel = 'Chưa có dữ liệu'`.
