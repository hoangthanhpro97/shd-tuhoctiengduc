# SHD ADMIN — DATA RECONCILIATION REPORT (`QH-01`)

> **Mục tiêu:** Đối soát 100% số liệu thực tế đang lưu trên Neon PostgreSQL tại mốc commit `b487356` (Before) so với chuẩn hóa nghiệp vụ `QH-01` (After).  
> **Nguyên tắc dữ liệu:** Thực hiện kiểm định bằng truy vấn thật không làm thay đổi dữ liệu lịch sử (`31` đề thi, `1,678` câu hỏi, `1,678` đáp án kín và `32` bài học CMS giữ nguyên 100%).

---

## 1. Snapshot Dữ liệu Gốc trên Neon PostgreSQL (Đã kiểm chứng trực tiếp)

| Bảng | Số dòng thực tế | Ghi chú dữ liệu lịch sử |
|---|---:|---|
| `exams` / `published_versions` | `31` / `31` | `15` ÖSD B1 · `12` Goethe B1 *(cần lưu ý phân bổ DB thực tế theo `exam_standards x levels`)* · `4` ÖSD B2 (`1,678` questions & `1,678` answer_keys) |
| `exam_attempts` | `9` | Thuộc **`4` `visitor_id` duy nhất** (`ade12f79` = `5` lượt; `2a0824c4` = `2` lượt trong đó `1` lượt gắn `learner_id = cba6186b`; `465516ef` = `1`; `f8fd0c02` = `1`). Theo loại phiên: `7` Full Test (`section_filter = 'all'`) + `2` Skill-only (`lesen`, `hoeren`). |
| `results` | `2` | Chỉ có `2` lượt đã chấm điểm: `b535520a` (`goethe-b1-test-01`, **`section_filter = 'lesen'`**, `0.00/30.00 = 0.00%`, `cefr_estimate_code = 'A1'`, `not_pass`) và `d60d597c` (`osd-b1-mock-01`, **`section_filter = 'all'`**, `1.00/60.00 = 1.67%`, `cefr_estimate_code = 'A1'`, `not_pass`). |
| `learners` | `4` | Duy nhất `HV-CBA6186B` (`cba6186b-1743-4f60-b62c-9e05f895fc1c`) có lượt thi & Lead; `3` learner còn lại (`HV-DD8E139E`, `HV-E375251C`, `HV-6ACC1782`) chưa có lượt thi gắn `learner_id`. |
| `leads` | `1` | `e131a3f8-1c7c-4fa1-b2f9-35c2fa570249` gắn với `HV-CBA6186B` (`university`, `is_under_18 = false`, `phone_verified_at` đã xác thực). |
| `consents` | `5` | Của `3` learner: riêng Lead `HV-CBA6186B` chỉ có **`1` dòng `shd_education = 'granted'`**, hoàn toàn **không có `shd_career`**. |
| `crm_links` | `1` | Bản ghi mô phỏng cũ từ `03/12/2026`: `one_center_student_id = 'OC-DEMO-E131A3F8'`, `synced_at = 2026-12-03T01:46:26.326Z`. |
| `crm_outbox` | `0` | Trống (`0` bản ghi xếp hàng / delivered / failed). Biến `ONE_CENTER_CRM_WEBHOOK_URL` chưa cấu hình (`crmConfigured = false`). |

---

## 2. Giải trình Nguồn gốc các Bất nhất Trước `QH-01` & Đối soát Before vs After

### 2.1. Nguồn gốc con số `Điểm trung bình = 0.8%`
- **Before (`618314e` / `b487356`):** Truy vấn `AVG(r.percentage)` gộp chung `results` của mọi loại lượt làm bài gồm:
  1. `b535520a` (`goethe-b1-test-01` · **`section_filter = 'lesen'`**): `0.00%` (luyện tập 1 kỹ năng, tối đa `30.00`).
  2. `d60d597c` (`osd-b1-mock-01` · **`section_filter = 'all'`**): `1.67%` (Full Test, `1.00 / 60.00`).
  - Trung bình cộng `(0.00 + 1.67) / 2 = 0.835`, `ROUND(0.835, 1)` sinh ra **`0.8%`**, khiến lượt luyện 1 kỹ năng kéo tụt điểm trung bình Full Test đi một nửa.
- **After (`QH-01`):**
  - Tách bạch hoàn toàn hai khối:
    * **`Full Test`:** `7` lượt bắt đầu · `6` lượt nộp (`86%`) · `1` lượt chấm · Điểm trung bình **`1.7%`** · Tỷ lệ đạt **`0%`**.
    * **`Skill-only Attempt`:** `2` lượt bắt đầu · `1` lượt nộp (`50%`) · `1` lượt chấm (`goethe-b1-test-01` `lesen`) · Điểm trung bình **`0%`** · Tỷ lệ đạt **`0%`**.
  - Toàn bộ `8` câu trong `Top câu hỏi hay sai nhất` đều có `attemptCount = 1 < 5`, được gắn cờ `isSmallSample = true` và badge **`Mẫu nhỏ (<5)`** trên UI để tránh kết luận học thuật sai lệch.

### 2.2. Đối soát Trạng thái CRM `crm_links ('OC-DEMO-*')` & Tỷ lệ đồng bộ `100%`
- **Before:**
  - `M01` đếm `COUNT(DISTINCT cl.id)` từ `crm_links` nên đếm luôn bản ghi thử nghiệm cũ `'OC-DEMO-E131A3F8'` thành `syncedCrmCount = 1`, `crmConversionRatePct = ROUND(1/1 * 100) = 100%` dù biến tích hợp One Center CRM chưa bật và `crm_outbox = 0`.
  - Trong khi đó cùng Lead này trên `M08` (`/leads`) có `marketingConsentStatus = 'not_granted'` và `crmSyncStatus = 'blocked'`.
- **After (`QH-01`):**
  - Thống nhất quy tắc tại `lead-reconciliation.ts`: loại bỏ hoàn toàn bản ghi `OC-DEMO-*`, đồng thời khi `crmConfigured = false` tuyệt đối không tính là `delivered`.
  - **`M01`:** `crmConfirmedCount = null`, `crmSyncRatePct = null`, hiển thị **`N/A`** cùng nhãn **`"Chưa kết nối CRM thật"`**.
  - **`M08`:** Lead `HV-CBA6186B` hiển thị `crmEligible = false` (**`Chưa đủ ĐK chuyển CRM`**) và `crmSyncStatus = 'not_configured'` (**`CRM: Chưa kết nối thật`**).

### 2.3. Đối soát Consent (`shd_education` vs `shd_career`) giữa `M01` và `M08`
- **Before:** `kpi-service.ts` lọc `cp.code = 'shd_education'` thay cho `'shd_career'`, làm Lead `HV-CBA6186B` (chỉ tích đồng ý học tập `shd_education`, không tích đồng ý tư vấn/tiếp thị `shd_career`) bị đếm nhầm thành `validConsentLeads = 1 (100%)` trên Dashboard `M01`, mâu thuẫn với `Consent: Chưa cấp` trên `M08`.
- **After (`QH-01`):** Tách rõ **6 chỉ số độc lập** trên M01 dùng chung biểu thức `v_masked_consents` + `v_masked_guardians` + `marketing_opt_out_at` với M08:
  1. `phoneVerifiedCount`: **`1`** (`/ 1` Lead)
  2. `educationConsentCount` (`shd_education`): **`1`**
  3. `careerMarketingConsentCount` (`shd_career` hợp lệ chưa thu hồi/opt-out): **`0`**
  4. `guardianVerifiedOrAdultCount`: **`1`** (`under18PendingGuardianLeads = 0`)
  5. `eligibleForCrmCount`: **`0`**
  6. `crmConfirmedCount`: **`null`** (`N/A — Chưa kết nối CRM thật`)

### 2.4. Phễu Chuyển đổi: Trộn đơn vị & Lệch bộ lọc -> Unique Cohort Funnel
- **Before:** Phễu `M01` đặt `9` lượt thi (đơn vị lượt) làm bước 1 và `1` Lead (`leads.created_at`) làm bước 3..5 (`9 -> 7 -> 1 -> 1 -> 1`), vừa trộn đơn vị vừa lệch trường thời gian (`ea.started_at` vs `ld.created_at`), còn `visitor_id = 2a0824c4` (có `1` attempt gắn `learner cba6186b` và `1` attempt `learner_id = NULL`) nếu gộp thô bằng `COALESCE` sẽ bị đếm đúp thành `5`.
- **After (`QH-01`):**
  - `visitor_to_learner` ánh xạ cả `visitor_id = 2a0824c4` về `cba6186b`, thu được **đúng `4` người học duy nhất**:
    1. Người học bắt đầu thi (duy nhất): **`4`** (`100%`)
    2. Người học nộp bài: **`3`** (`75%` của bước trước · `75%` cohort)
    3. Lead định danh (trong cohort): **`1`** (`33%` của bước nộp · `25%` cohort)
    4. Đủ điều kiện chuyển CRM: **`0`** (`0%`)
    5. Đã đồng bộ CRM thật: **`null` (`N/A` · `"Chưa kết nối CRM thật"`)**

### 2.5. Nhãn Trình độ CEFR trên Hồ sơ Học viên (`M07`) & Tín hiệu (`M08`)
- **Before:** Hai dòng `results` lịch sử (và `packages/core/src/grading/scoring.ts:94`) tự hạ cấp bài thi không đạt hoặc cận đạt (ví dụ bài B1/B2 đạt `0%` hoặc `55%`) thành `cefr_estimate_code = 'A1'` hoặc `'A2'`. Trên Neon DB, học viên `HV-CBA6186B` thi đề B1 đạt `0%` bị hiển thị nhãn `A1 · 0%`.
- **After (`QH-01`):**
  - `packages/core/src/grading/scoring.ts` trả `'unassessed'` khi `!isPassed` (giữ nguyên `levelCode` khi `pass`).
  - `M07` (`/students`, `/students/[id]`) và `M08` (Signals Drawer) dùng chung `resolveExamOutcomeDisplay` từ `@shd/contracts`: `HV-CBA6186B` hiển thị **`Chưa đạt chuẩn B1 · 0%`**, còn trạng thái CEFR chính thức ghi rõ **`Chưa đánh giá chính thức (chờ chuẩn học thuật)`** — loại bỏ hoàn toàn nhãn `'A1'`/`'A2'` sai lệch kể cả với dữ liệu lịch sử đã lưu trên Neon.
