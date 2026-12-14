# Báo cáo Triển khai `LI-QA-01` — Chuẩn hóa Độ chính xác Analytics & Tracking Bền vững

- **Trạng thái:** Đã hoàn tất mã nguồn & kiểm định toàn diện trên **Docker `shd_test` (`Migration 0046`)**; giữ tại working tree (**chưa `git commit`, chưa `git push`, chưa chạy `0046` lên Neon vận hành**).
- **Bảo toàn phạm vi khóa cứng:** `0` sửa đổi trên 7 tệp phòng thi đóng băng (`exam-ui-freeze-guard.test.ts` **`9/9 PASS`**), `0` sửa migrations lịch sử `0000`–`0045`, không chạm R2/Phase 4–7.

---

## 1. Thay đổi Kiến trúc & Database (`Migration 0046`)

1. **P0 — Cô lập `data_origin` & Chống trùng bền vững ở tầng DB ([0046_li_qa_01_analytics_integrity.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0046_li_qa_01_analytics_integrity.sql), [rollback](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/rollback/0046_li_qa_01_analytics_integrity.down.sql)):**
   - Thêm cột `event_id varchar(64)` + ràng buộc `UNIQUE uq_learning_events_event_id` trên `learning_events` (cho phép `NULL` với dòng cũ, `ON CONFLICT DO NOTHING` không cần cấp `SELECT` cho `shd_app`).
   - Nâng cấp `v_staff_learning_event_analytics` (giữ `security_barrier = true`, owner `shd_analytics_owner`, không lộ raw `event_payload`, không cấp lại `CREATE ON SCHEMA public`): bổ sung `data_origin` (`production | demo | test | legacy_unclassified` — bản ghi thiếu/sai nhãn rơi về `legacy_unclassified`), `session_id`, `lesson_run_id`, `event_id`.
   - [learning-events-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/server/learning-events-service.ts): chỉ ghi `recentEventKeys` sau khi `INSERT ... ON CONFLICT DO NOTHING` thành công (`rowCount > 0`), bảo toàn retry khi DB lỗi; `burstKey` tách theo `sessionId` + `lessonRunId`.
   - [kpi-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/kpi-service.ts) & [route.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/api/v1/dashboard/route.ts): `SHD_RUNTIME_STAGE=production` khóa cứng `dataOrigin = 'production'` (bỏ qua mọi tham số `demo/test/legacy`); môi trường Demo/Dev mặc định cô lập `demo`/`test` và cho phép chọn xem riêng từng nguồn; tự hạ `N/A` nếu gặp SQLSTATE `42703` (DB chưa nâng `0046`).

---

## 2. So sánh Trước / Sau Công thức KPI & Data Readiness

| Hạng mục | Trước (`Phase 3 · 798b596`) | Sau (`LI-QA-01`) |
| :--- | :--- | :--- |
| **Nguồn dữ liệu (`data_origin`)** | View `0044` không xuất `data_origin`; KPI gộp chung mọi sự kiện. | View `0046` phân loại 4 nhóm; Production khóa cứng `'production'`, không trộn `demo`/`test`/`legacy_unclassified`. |
| **Dedupe `event_id`** | Chỉ `Map` in-memory trước `INSERT` (mất dedupe khi khác instance Vercel, mất retry nếu DB lỗi). | `UNIQUE (event_id)` + `INSERT ... ON CONFLICT DO NOTHING`; chỉ cache sau khi DB ghi thành công. |
| **Số phiên học** | `COUNT(DISTINCT visitor_id \| ngày \| module)` → gộp nhiều phiên cùng ngày/module. | [learning-events-client.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/lib/learning-events-client.ts) + [LearningEventTracker.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/web/components/analytics/LearningEventTracker.tsx) cấp `sessionId` (tách mới khi nghỉ `> 30` phút hoặc phiên mới); đếm `DISTINCT session_id` trên sự kiện học thật. |
| **Hoàn thành bài học** | Chia tổng `lesson_completed / lesson_started` rời rạc → lệch khi học qua ngày hoặc gửi trùng. | Nối cặp `started ↔ completed` theo `lessonRunId` qua `paired_lesson_runs` CTE (học qua ngày tính `1/1 = 100%`, gửi trùng chỉ tính `1`). |
| **DAU / WAU / MAU** | Đếm cả `cta_clicked` và `page_feature_opened` vào người học hoạt động. | Tách **Learning Active Users** (`lesson_*`, `diktat_completed`, `audio_played`, `explanation_viewed`, `learning_session_ended`, `exam_*`) khỏi **Platform Active Visitors**. |
| **Cohort Retention (`D1/D7/D30`)** | Cho phép ngày hiện tại chưa kết thúc vào `D0 + offset`, chỉ có phạm vi Visitor. | Loại ngày hôm nay chưa kết thúc (`GMT+7`); hiển thị cả **Visitor** vs **Identified Learner**; giữ `Chưa đủ chu kỳ quan sát` khi mẫu số `= 0`. |
| **Data Readiness** | Snapshot cũ `05038cd` (`40 / 14 / 6 / 5`). | `Snapshot sau Phase 3 · LI-QA-01`: **`40`** đã có dữ liệu · **`12`** đã triển khai chờ chu kỳ/`0046` · **`8`** một phần/thiếu R2 · **`5`** chờ tích hợp R2 (không nâng khống `60/65`). |

---

## 3. Kết quả Kiểm định Thực tế (Docker `shd_test` + Synthetic Fixture)

1. **Migration & Rollback Round-trip:**
   - `migrate.mjs --test` (`0046`) → `check-drift.mjs --test --require-0044 --require-0045 --require-0046` → **PASS**.
   - Rollback `0046 → 0045` (xóa cột `event_id`, khôi phục view 10 cột `0044`, giữ nguyên `shd_analytics_owner` `CREATE=false`) → `check-drift.mjs --test --require-0044 --require-0045` → Re-apply `0046` → **PASS**.
   - `verify-p2-db-views.mjs --with-rollback-reapply` → **PASS**; `SHD_RUN_DB_INTEGRATION=1` (`database.integration.test.ts`) → **`2/2 PASS`**.
   - `verify-p2-runtime-flows.mjs` (`@shd/web` + `@shd/admin` trên 5 role, `shd_app` + `shd_worker` + `shd_staff_api LOGIN`) → **PASS (`0` lỗi `42501`)**.
2. **Kiểm định Fixture Tổng hợp `SQL → API → UI` (`shd_app LOGIN` + `shd_staff_api LOGIN`, `0` lỗi `42501`):**
   - **4 nhóm `data_origin`:** `v_staff_learning_event_analytics` phân tách chính xác `production=5`, `demo=9`, `test=3`, `legacy_unclassified=2` (bản ghi không nhãn/nhãn lạ vào `legacy_unclassified`).
   - **Khóa Production:** API `SHD_RUNTIME_STAGE=production` khi gọi `?dataOrigin=demo|test|legacy_unclassified` vẫn khóa `filters.dataOrigin='production'`, không hiện bộ chọn nguồn trên UI.
   - **1 học viên học 3 phiên cùng ngày (`demo`):** `POST /api/v1/events` → `totalLearningSessions = 3`, `lessonsStarted = 3`, `lessonsCompleted = 1` (`33%`), `durationSec = 540`.
   - **1 bài học qua ngày + trùng `lessonRunId` (`production`):** `started` hôm qua `23:50 GMT+7` + `completed` hôm nay `00:10 GMT+7` (+ duplicate `lesson_completed`) → `1/1 = 100%` (tổng cộng cùng cohort `= 2/2`, `100%`).
   - **Trùng `event_id`:** HTTP duplicate trả `{ ok: true, recorded: false, deduplicated: true }`; insert trực tiếp cross-instance dưới `shd_app` với `ON CONFLICT DO NOTHING` trả `rowCount = 0`.
   - **DAU Split & Retention GMT+7:** `learningDau = 1` vs `platformDau = 2` (1 khách chỉ bấm CTA/hub); cohort `D0 = hôm qua` bị loại khỏi D1 (ngày hôm nay chưa kết thúc), `D7/D30` hiển thị `Chưa đủ chu kỳ quan sát`.

---

## 4. Checklist UAT Live trên Vercel (Sau khi Product Owner Duyệt & Chạy `0046` lên Neon)

- [ ] Duyệt diff working tree và chạy Migration `0046` lên Neon DB (`pnpm db:migrate` với `DATABASE_URL` Neon).
- [ ] Kiểm tra Neon post-migrate: `node scripts/check-drift.mjs --require-0044 --require-0045 --require-0046` và `node scripts/verify-seed.mjs` (`31/1678/1678`).
- [ ] Commit & push để Vercel deploy `@shd/web` và `@shd/admin`.
- [ ] Trên `@shd/web` live: mở `/hoc-tap`, `/chep-chinh-ta/[slug]`, `/bai-mau-schreiben/[slug]`; kiểm tra Network `POST /api/v1/events` mang đủ `sessionId` và `lessonRunId` (200 OK).
- [ ] Trên `@shd/admin` live (đủ 5 vai trò `admin`, `teacher`, `advisor`, `dpo`, `auditor` và 7 tab): kiểm tra `Snapshot sau Phase 3 · LI-QA-01`, tách `Learning Active` vs `Platform Active`, Retention 2 phạm vi + `Chưa đủ chu kỳ quan sát`, cô lập `data_origin` theo biến môi trường.
