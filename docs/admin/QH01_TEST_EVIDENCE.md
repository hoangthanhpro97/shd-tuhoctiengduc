# QH-01 TEST & VERIFICATION EVIDENCE (`M01`, `M07`, `M08`)

> **Trạng thái gói công việc:** Pre-Review (`R1 Quality Hardening · QH-01`) — **CHƯA commit / CHƯA push**.  
> **Baseline commit trước QH-01:** `b487356` (`b4873565591a10492c05c126cac36847f99a3e55`).  
> **Nguyên tắc an toàn dữ liệu:** Không chạy migration phá hủy, không sửa 7 file phòng thi đóng băng, không sửa/xóa dữ liệu lịch sử trên Neon DB.

---

## 1. Bảng đối chiếu Unit & Integration Tests (Vitest)

Lệnh thực thi: `pnpm test` (`vitest run`)

| Bộ test | Phạm vi xác minh QH-01 | Số test | Kết quả |
| --- | --- | --- | --- |
| `packages/core/tests/grading.test.ts` | `scoreAttempt` / `evaluateAttemptUseCase` giữ nguyên thang chấm `%` và trả `cefrEstimateCode = 'unassessed'` cho `near_pass` (55%) / `not_pass` (35%, 79.38% trượt kỹ năng) trên đề B2 (không hạ nhầm về `A1`/`A2`) | 9 / 9 | PASS |
| `apps/admin/tests/qh01-data-reconciliation.test.tsx` | 8 kịch bản QH-01: CRM chưa cấu hình & `OC-DEMO-*` (`not_configured`, `N/A`), outbox `delivered`/`failed`, tách `shd_education` vs `shd_career` + revoke/opt-out + `<18` guardian, Unique Cohort Funnel đơn điệu `S1 ≥ S2 ≥ S3 ≥ S4 ≥ S5`, tách `Full Test` vs `Skill-only` & cờ mẫu nhỏ `< 5`, ẩn `A1`/`A2` lịch sử trên `M07` & `M08` | 4 / 4 | PASS |
| `apps/admin/tests/wp05-kpi-dashboard.test.tsx` | `KPI Dashboard` `/` (`M01`): đọc dữ liệu tách 3 cột Học thuật / Vận hành & Consent / Unique Cohort Funnel, dùng đúng `admin_exam_drafts.workflow_status` | 4 / 4 | PASS |
| `apps/admin/tests/wp09-students.test.tsx` | `Học viên` (`/students`, `/students/[id]`, `M07`): bộ lọc, chi tiết kết quả theo phiên bản, `weakSkills` & cập nhật mục tiêu học | 5 / 5 | PASS |
| `apps/admin/tests/wp10-lead-lifecycle.test.tsx` | `Lead Lifecycle` (`/leads`, `M08`): 5 nhóm vòng đời, tín hiệu học thuật Drawer, thu hồi consent, rate-limit mở khóa SĐT & chặn CRM | 6 / 6 | PASS |
| `apps/web/tests/exam-ui-freeze-guard.test.ts` | Bảo vệ checksum SHA-256 nguyên vẹn của **7/7** file phòng thi đóng băng (`apps/web/components/exam-room/*`, `apps/web/components/diktat/*`) | 9 / 9 | PASS |
| **Toàn bộ workspace (`pnpm test`)** | **41/42 file** hoạt động (`packages/db/tests/integration/database.integration.test.ts` bỏ qua do không truyền `TEST_DATABASE_URL`) | **255 passed \| 2 skipped (257)** | **PASS** |

---

## 2. Xác minh SQL Transaction `BEGIN ... ROLLBACK` trên Live Neon PostgreSQL

Để kiểm chứng các truy vấn SQL thật của `kpi-service.ts`, `leads-service.ts`, `students-service.ts`, `lead-reconciliation.ts` và các view bảo mật DB (`v_masked_consents`, `v_masked_guardians`) trên schema Neon thật mà không làm bẩn dữ liệu, kịch bản kiểm thử ngoài repo (`scratch/qh01-neon-rollback-verify.mjs`) chạy toàn bộ **9 kịch bản trong một `BEGIN ... ROLLBACK` transaction duy nhất**:

### 2.1. Kiểm tra tính toàn vẹn dữ liệu trước & sau `ROLLBACK`

| Bảng dữ liệu Neon DB | Trước `BEGIN` | Sau `ROLLBACK` | Chênh lệch |
| --- | ---: | ---: | ---: |
| `exam_attempts` | 9 | 9 | 0 |
| `results` | 2 | 2 | 0 |
| `learners` | 4 | 4 | 0 |
| `leads` | 1 | 1 | 0 |
| `consents` | 5 | 5 | 0 |
| `crm_links` | 1 (`OC-DEMO-E131A3F8`) | 1 | 0 |
| `crm_outbox` | 0 | 0 | 0 |

Seed parity ngân hàng đề (`node scripts/verify-seed.mjs`): `31 exams, 1678 questions, 1678 answer keys` — **PASS**.

### 2.2. Kết quả 9 kịch bản trên Live Neon DB (`NEON_SQL_TRANSACTION_ASSERTIONS_PASSED`)

| # | Kịch bản kiểm thử SQL | Trạng thái / Giá trị quan sát trực tiếp | Kết quả |
| --- | --- | --- | --- |
| S1 | Live CRM khi chưa cấu hình webhook (`ONE_CENTER_CRM_WEBHOOK_URL` rỗng) và có `OC-DEMO-E131A3F8` | `crmConfigured: false`, `crmStatusLabel: "Chưa kết nối CRM thật"`, `crmSyncRatePct: null`, `crmConfirmedCount: null`, Lead `HV-CBA6186B` trả `crmSyncStatus: "not_configured"` | PASS |
| S2 | Cấu hình webhook thật + chèn `crm_outbox.status = 'delivered'` (bản ghi giả lập trong transaction) | Lead chuyển `crmSyncStatus: "delivered"`, `crmConfirmed: true` | PASS |
| S3 | Giao dịch đẩy CRM thất bại (`crm_outbox.status = 'failed'`) | Lead chuyển `crmSyncStatus: "failed"`, `crmConfirmed: false` | PASS |
| S4 | Học viên có `shd_education = 'granted'` nhưng KHÔNG có `shd_career` (như Lead live `HV-CBA6186B`) | `educationConsentCount = 1`, `careerMarketingConsentCount = 0`, `eligibleForCrmCount = 0`, `educationConsentStatus = "granted"`, `marketingConsentStatus = "not_granted"`, `crmEligible = false` | PASS |
| S5 | Thu hồi / Opt-out tiếp thị (`revoked` / `marketing_opt_out_at`) | `marketingConsentStatus = "revoked"`, `crmEligible = false` | PASS |
| S6 | Học viên `< 18 tuổi` chưa có phụ huynh xác thực (`guardianStatus != 'approved'`) | `guardianStatus = "pending"`, `crmEligible = false` | PASS |
| S7 | Học viên chưa từng làm bài (`0` attempt / `0` graded result — `HV-DD8E139E`, `HV-E375251C`, `HV-6ACC1782`) | `attemptsCount: 0`, `gradedCount: 0`, `latestCefrEstimate: null`, `examOutcomeLabel: "Chưa có dữ liệu"`, `progressLabel: "Chưa có dữ liệu"` | PASS |
| S8 | Kết quả B2 đạt `55%` (`near_pass`) hoặc `30%` (`not_pass`) kể cả khi DB lịch sử từng ghi `'A1'`/`'A2'` | `latestCefrEstimate: null`, `examOutcomeLabel: "Gần đạt chuẩn B2"` / `"Chưa đạt chuẩn B2"`, `officialCefrStatus: "Chưa đánh giá chính thức (chờ chuẩn học thuật)"` | PASS |
| S9 | Unique Cohort Funnel (`visitors` + `visitor_to_learner` + `learners`) & tách `Full Test` vs `Skill-only` | Cohort thực: `started=4` -> `submitted=3` -> `lead=1` -> `eligible_crm=0` -> `confirmed_crm=null` (đơn điệu `S1 ≥ S2 ≥ S3 ≥ S4 ≥ S5`); Full Test `1.7%` tách biệt Skill-only `0.0%`; phân bổ động `Goethe B1 (4) / ÖSD B1 (2) / ÖSD B2 (3)`; Top Wrong gắn `isSmallSample: true` vì `< 5` lượt | PASS |

---

## 3. Kết quả chuỗi Cổng kiểm tra CI (Chạy sau lần chỉnh sửa cuối)

Toàn bộ các lệnh dưới đây được thực thi lại **sau khi hoàn tất file `QH01_TEST_EVIDENCE.md`**:

- `pnpm lint` — **PASS** (`0` errors)
- `pnpm typecheck` — **PASS** (`tsc -b` + `@shd/web` + `@shd/admin`)
- `pnpm check:deps` — **PASS** (`151 modules, 290 dependencies cruised`, `0` violations)
- `pnpm check:secrets` — **PASS** (`tracked files scanned`, `0` secrets or answer-key leaks)
- `pnpm test` — **PASS** (`41 passed | 1 skipped (42)` files, `255 passed | 2 skipped (257)` tests; `exam-ui-freeze-guard.test.ts` `9/9 PASS`)
- `pnpm --filter @shd/admin build` — **PASS** (`next build` production bundle thành công)
- `pnpm --filter @shd/web build` — **PASS** (`next build` production bundle thành công)
- `node scripts/verify-seed.mjs` — **PASS** (`Seed parity passed: 31 exams, 1678 questions, 1678 answer keys.`)
- `SCRATCH` cleanup & git boundary check — **PASS** (chỉ có script nháp ngoài repo trong `<appDataDir>/brain/.../scratch/`; không có file phòng thi đóng băng nào thay đổi; chưa `git commit`, chưa `git push`)
