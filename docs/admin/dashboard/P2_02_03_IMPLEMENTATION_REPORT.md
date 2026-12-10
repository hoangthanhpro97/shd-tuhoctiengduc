# Báo cáo Triển khai `P2-02` (Học viên) & `P2-03` (Học thuật) — SHD Learning Intelligence

- **Mốc Git Baseline (`P2-DB-HOTFIX`):** `4c4ab6547ed7cae82641fc3ee7dd4462360ecbdb` (commit cục bộ cho Migration `0045`; `origin/main` giữ nguyên `3ea1a57034098d9a0e36c90e7026e77b23ca3e8d`).
- **Trạng thái hiện tại:** Hoàn tất triển khai mã nguồn & kiểm định trên Docker `shd_test` (`P2-02` + `P2-03` **chưa commit, chưa `git push`** theo yêu cầu chờ Product Owner nghiệm thu giao diện 2 tab mới).
- **Bảo toàn phạm vi khóa cứng:**
  + **`0` thay đổi** trong `apps/web/**`, `packages/**`, 7 tệp phòng thi đóng băng (`exam-ui-freeze-guard.test.ts` đạt `9/9 PASS`), Migrations `0000`–`0045` (`git diff HEAD --name-only -- apps/web packages` rỗng 100%).
  + **Neon `DATABASE_URL` vận hành:** Không đụng chạm (chỉ kiểm tra read-only giữ nguyên `0043`, `31 exams, 1678 questions, 1678 answer keys`, `52/52` bảng, `11/11` baseline views).

---

## 1. Hạng mục Đã Triển khai (`apps/admin/**`)

### 1.1 `P2-02` — Tab `Học viên` ([LearnerAnalyticsTab.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/LearnerAnalyticsTab.tsx))
- **Tầng Backend ([dashboard-deep-analytics.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/dashboard-deep-analytics.ts)):**
  + Truy vấn hoàn toàn qua Security Barrier Views **`v_staff_visitor_analytics`** (`0044`) và **`v_staff_learners`** (chỉ chọn các trường ẩn danh tổng hợp, **tuyệt đối không đọc `full_name`, `email`, `phone_masked`** và không đọc trực tiếp `learners`, `guardians`, `visitors`, `learning_events`).
  + Bắt riêng `SQLSTATE 42P01` khi `v_staff_visitor_analytics` chưa có ở DB tiền-`0044` (trả `N/A` thay vì fallback sang bảng `visitors` gốc).
- **Tầng 1 (5 KPI Học viên + So sánh kỳ + Tooltip `?` công thức):**
  1. `Khách truy cập duy nhất` (từ `v_staff_visitor_analytics`, tích lũy + tỷ lệ truy cập đa ngày `≥ 2 ngày`, sparkline + delta `"Kỳ nền mới"` khi kỳ trước `= 0`).
  2. `Tổng học viên định danh` (tách biệt rõ hồ sơ hoạt động vs `anonymized_at IS NOT NULL`, kèm tỷ lệ OTP cho role được phép).
  3. `Học viên mới trong kỳ` (so sánh kỳ trước theo GMT+7).
  4. `Người bắt đầu thi (Phiên thi)` (ghi rõ phạm vi *Theo phiên thi*, `WAU`, `MAU`, số học viên thi lại `>= 2 lượt`).
  5. `Tỷ lệ quay lại D7` → **`N/A`** kèm nhãn rõ **`Chờ Phase 3 · Event Tracking`** và Tooltip công thức Cohort.
- **Tầng 2 & 3 (Shared SVG Charts + Drill-down):**
  + `TrendComparisonChart`: chuyển đổi mượt giữa `Khách truy cập mới` và `Học viên mới` theo ngày `Asia/Ho_Chi_Minh`.
  + Hai `DonutChart` cân đối: **Cơ cấu theo trình độ mục tiêu CEFR** (`A1`, `A2`, `B1`, `B2`, `Chưa cập nhật`) và **Cơ cấu theo mục tiêu học tập** (`Du học nghề`, `Thi chứng chỉ`, `Việc làm tại Đức`, `Học cấp tốc`, `Chưa cập nhật`).
  + `DistributionBarChart`: phân bố tham gia bài thi, thi lại `≥ 2` lượt, độ đầy đủ hồ sơ, thẻ nhóm đối tượng, và các nút drill-down sang [students/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/students/page.tsx) (`/students?hasAttempts=with_attempts`, `/students?hasAttempts=no_attempts`) kèm bảng trạng thái 3 chỉ số Retention/Activation chờ Phase 3.

### 1.2 `P2-03` — Tab `Học thuật` ([AcademicAnalyticsTab.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/AcademicAnalyticsTab.tsx))
- **Bộ lọc ngữ cảnh trên tab:** Kế thừa `range` & `standard` từ Header, bổ sung lọc động **Kỹ năng** (`Tất cả`, `Hören`, `Lesen`, `Schreiben`, `Sprechen`) và **Loại đề** (`Tất cả`, `Full Test`, `Kỹ năng đơn`) nối qua [api/v1/dashboard/route.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/api/v1/dashboard/route.ts).
- **Tầng 1 (5 KPI Học thuật tách bạch `Full Test` vs `Kỹ năng đơn`):**
  1. `Tổng lượt thi` (`Full Test` vs `Kỹ năng đơn`).
  2. `Tỷ lệ hoàn thành` (kèm số lượt nộp thiếu kết quả).
  3. `Điểm TB Full Test` (phân tách riêng khỏi `Kỹ năng đơn`).
  4. `Tỷ lệ đạt chuẩn` (theo ngưỡng chuẩn từng đề, tuyệt đối không hạ cấp CEFR, cảnh báo cỡ mẫu nhỏ `<5`).
  5. `Lượt nộp thiếu kết quả` (nút `Mở đối soát (0 PII)` bật thẳng `MissingResultsDrawer`).
- **Tầng 2 (Shared SVG Charts `valueFormat="percent"`):**
  + `ScoreHistogramChart` (5 khoảng liên tục `[0,20]`, `(20,40]`, `(40,60]`, `(60,80]`, `(80,100]` kèm cảnh báo cỡ mẫu nhỏ `<5`).
  + `TrendComparisonChart` (`Tỷ lệ đạt chuẩn` / `Điểm trung bình` theo các ngày có bài chấm thực tế, `insufficient_data` khi mới có 1 mốc ngày).
  + Hai khối `DistributionBarChart`: **Năng lực theo Kỹ năng** (hiển thị điểm % thực tế cho `Hören`/`Lesen` và **`N/A · Chưa chấm tự động`** minh bạch cho `Schreiben`/`Sprechen`) và **Phần thi (`Teil`) có tỷ lệ sai cao nhất** (gắn nhãn `Mẫu nhỏ (<5)`).
- **Tầng 3 (Bảng `Top câu hỏi hay sai nhất`):**
  + Giữ nguyên kiểm soát không lộ `answer_keys` và bổ sung bộ chuyển **`Hiển thị tất cả (kèm nhãn Mẫu nhỏ)`** vs **`Chỉ hiện câu đủ cỡ mẫu (≥ 5 lượt chấm)`**.

### 1.3 Kiểm soát RBAC 5 Vai trò ([kpi-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/kpi-service.ts), [DashboardClient.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/DashboardClient.tsx))
- **`admin`:** Đầy đủ cả tab `Học viên` và tab `Học thuật`.
- **`teacher`:** Truy cập tab `Học thuật` (Zero-PII); tab `Học viên` bị ẩn trong thanh tab, API trả `learnerAnalytics: null`, `conversion: null`; ngay cả component `LearnerAnalyticsTab` cũng có chốt bảo vệ `isTeacher` ẩn OTP/PII nếu được render trực tiếp.
- **`advisor` & `dpo`:** Truy cập tab `Học viên`; tab `Học thuật` bị ẩn hoàn toàn và API trả `academicAnalytics: null`.
- **`auditor`:** Xem cả hai tab ở chế độ **chỉ đọc** (không có nút CTA điều hướng thao tác sửa/quản trị).

---

## 2. Kết quả Kiểm định Thực tế Sau Chỉnh sửa Cuối

- **Kiểm tra khóa phạm vi (`git diff HEAD --name-only -- apps/web packages`):** Rỗng 100% (`0` tệp thay đổi ngoài `apps/admin/**` và tài liệu báo cáo).
- **Static Gates & Build:**
  + `pnpm lint` → Exit `0` (`0` lỗi).
  + `pnpm typecheck` → Exit `0` (`tsc -b` + `@shd/web` + `@shd/admin`).
  + `pnpm check:deps` → Exit `0` (`153` modules, `296` dependencies, `0` vi phạm).
  + `pnpm test` → **`47 passed | 1 skipped (48)` files · `275 passed | 2 skipped (277)` tests**, gồm [p2-02-03-learner-academic.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/p2-02-03-learner-academic.test.tsx) (`6/6 PASS`) và `exam-ui-freeze-guard.test.ts` (`9/9 PASS`); `2` tests skip là `database.integration.test.ts` vốn tắt khi không đặt `SHD_RUN_DB_INTEGRATION=1`.
  + `pnpm --filter @shd/admin build` & `pnpm --filter @shd/web build` → Cả 2 build nối tiếp exit `0`.
  + `pnpm check:secrets` + quét file untracked → `0` vi phạm.
- **Kiểm định Live trên Docker `shd_test` bằng `shd_staff_api LOGIN` thực (`rolsuper=false`, `rolbypassrls=false`):**
  + `node scripts/verify-p2-runtime-flows.mjs` → PASS toàn diện Web + Admin 5 vai trò + Playwright (`0` lỗi `42501`).
  + Playwright + SQL → API → UI Parity chuyên biệt cho `P2-02` & `P2-03` (trên dữ liệu thử nghiệm đa ngày trong `shd_test`, sau đó đã reset sạch bằng `setup-test-db.mjs --reset --seed-baseline-8`):
    * API parity khớp 100% dưới role `shd_staff_api` (`visitors_total=7`, `active_learners=7`, `anonymized_learners=1`, `total_attempts=12`, `hoeren_skill_only_attempts=6`, `graded_count=11`).
    * Kiểm thử tương tác trình duyệt: chuyển toggle `Học viên mới` / `Khách truy cập mới`, drill-down `/students?hasAttempts=with_attempts`, lọc `skill=hoeren` + `examScope=skill_only`, bật/tắt `Chỉ hiện câu đủ cỡ mẫu (≥ 5 lượt chấm)`, chuyển `Điểm trung bình` / `Tỷ lệ đạt chuẩn`.
    * Kiểm tra `0` lỗi `console.error`/`pageerror`, `0` lỗi HTTP `>=400`, `0` tràn ngang (`scrollWidth <= innerWidth + 2`) trên đủ 4 khung hình `1366×768`, `1440×900`, `768×1024`, `390×844`.
- **Neon DB vận hành:** `node scripts/verify-seed.mjs` (`31 exams, 1678 questions, 1678 answer keys`), `node scripts/check-drift.mjs` (`52/52` bảng, `11/11` baseline views tại `0043`).

---

## 3. Đường dẫn Ảnh chụp Thực tế (`1366×768`, Full-Page)

1. **Tab `Học viên` — `admin`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-02-03-screenshots\p2-02-learners-admin-1366x768.png`
2. **Tab `Học viên` — `advisor`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-02-03-screenshots\p2-02-learners-advisor-1366x768.png`
3. **Tab `Học thuật` — `admin`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-02-03-screenshots\p2-03-academic-admin-1366x768.png`
4. **Tab `Học thuật` — `teacher`:** `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-02-03-screenshots\p2-03-academic-teacher-1366x768.png`
