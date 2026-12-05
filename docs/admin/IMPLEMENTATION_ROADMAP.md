# SHD LEARNING OPERATIONS CENTER — IMPLEMENTATION ROADMAP (FND-02)

> **Mã tài liệu:** `FND-02 / IMPLEMENTATION_ROADMAP.md`  
> **Đối chiếu nguồn:** `KE HOACH THUC THI v1.0` (§03–§05), `BAO CAO RA SOAT v1.1` (§09–§10), `PROPOSAL V3.0` (§7–§8)  
> **Baseline Code:** Commit `6380fefd545c0805dbf6e8afeaec679f93c56a0f` (`main`)

---

## 1. Chiến lược Lộ trình & Đường Găng Rút gọn 5–7 Ngày tới Mốc `R1 (Investment Demo Ready)`

### 1.1. Hai nguyên tắc điều phối bắt buộc
1. **R1 trước, R2 & Khối bị chặn ngoài (External Blocked) sau:** Mục tiêu `R1 (Investment Demo Ready)` ưu tiên hoàn thành **`10` phân hệ (`M01`–`M08`, `M11`, `M13` = `43` ID)** chạy end-to-end trên dữ liệu thử nghiệm cô lập, kèm **toàn bộ chốt an toàn cốt lõi không thể thỏa hiệp ngay từ R1** (bỏ RAM fallback, tách demo khỏi số liệu thật, bỏ pre-check consent & kiểm soát `<18`, ẩn PII mặc định + Audit Log, gỡ giá `299.000đ` ở `/tai-khoan-pro`).
2. **Mỗi Work Package là một lát cắt dọc nhỏ:** Hoàn chỉnh từ `Schema/Query → API → UI → Unit/Integration Test → Freeze Regression`, tuyệt đối không tách code UI chạy bằng mock cứng trước rồi mới làm backend sau.

### 1.2. Đường Găng Rút gọn 5–7 Ngày đạt Mốc `R1 (Investment Demo Ready)`

| Ngày | Luồng Song song 1 (Admin Core / Auth / RBAC / Ops) | Luồng Song song 2 (Web Hardening / Học thuật / Growth) | Cổng Kiểm soát |
|---|---|---|---|
| **Ngày 1** | **WP02 (`FND-03`, `FND-04`):** Shared UI Kit, dọn menu `"Khóa"`/`404`, cấu trúc Sidebar theo Role. | **WP03 (`FND-05`, `FND-06`, `FND-07`):** Sửa `check-drift.mjs` (48+ bảng), dọn/tách `serverGradingKeys` khỏi public repo, chạy đủ integration DB test & Playwright smoke test phòng thi. | Tiến tới **G1** |
| **Ngày 2** | **WP04 (`M13.01`–`03`, `SEC-03`):** Auth thật từ `staff_users`, thống nhất tên vai trò, thu hồi session, fail-closed `PII_ENCRYPTION_KEY`/`ADMIN_AUTH_SECRET`/keyed HMAC SĐT. | **WP05 (`SEC-04`, `SEC-05`, `SEC-07`, `M01.01`–`04`):** Cấm RAM fallback `attempts/*`, bỏ consent pre-check, kiểm tra `birthYear < 18`, làm sạch Dashboard KPI tách hẳn `admin_demo_leads`. | Khóa lỗ hổng nội bộ (**G1 PASS**) |
| **Ngày 3** | **WP06 (`M02.01`–`05`, `M06.01`–`04`):** Master Catalog `/catalog` & Media Manager `/media` (`confirm-upload` R2, chặn xóa asset đang dùng, Ảnh/PDF). | **WP07 (`M03.01`–`04`, `M04.01`–`04`):** Đồng bộ Web `GET /api/v1/exams` với `catalog-service.ts`, optimistic locking bản nháp, Version History & Rollback, ghi `content_reviews`. | **G3 (Đề & Media)** |
| **Ngày 4** | **WP08 (`M05.01`–`05`):** CMS Bài học `/lessons` (`Diktat`, `Schreiben`, `Sprechen`, `Lesen/Hören`, Lộ trình CEFR) nối DB mà giữ nguyên 100% `DiktatWorkspace.tsx`. | **WP09 (`M07.01`–`04`):** Quản lý Học viên `/students` (hồ sơ ẩn PII theo role, dòng thời gian học, kết quả nhiều lần thi, mục tiêu). | **G3 + G4 (Academic + Learners)** |
| **Ngày 5** | **WP10 (`M08.01`–`05`):** Nâng cấp `/leads` phân trang DB, bỏ trộn demo, 5 nhánh vòng đời "Không Bỏ Sót", drawer `lead_signals`, badge consent/guardian & rate-limit mở khóa SĐT. | **WP11 (`M11.01`–`05`):** CMS Website `/settings` (Hero, CTA, Menu/Footer 4 miền, sửa `#shd-consult`, **gỡ giá `299.000đ` khỏi `/tai-khoan-pro`**). | **G5 + Website R1** |
| **Ngày 6–7** | **Kiểm thử & Chốt R1 (`E2E-01..04`, `07`, `08`, `10`, `11`, `13`):** Demo Script cô lập, gắn nhãn môi trường rõ ràng, rà soát Freeze phòng thi Đọc/Nghe/Diktat. | *(Tùy chọn mở rộng song song ngoài đường găng R1)* Chuẩn bị khung **WP12 (`M09` worker)** và phối hợp đối tác cho G6A / Zalo ZNS / Google OAuth. | **Đạt Gate G2A (Investment Demo Ready)** |

---

## 2. Lộ trình Sau R1 tới `R2 (Production MVP / Full Admin)` & Tích hợp Đối tác

| Đợt sau R1 | Work Package | Điều kiện mở khóa ngoài (External Dependencies) | Cổng đạt được |
|---|---|---|---|
| **Đợt 2A (Xác thực thật & Bảo mật R2)** | **WP12 (`SEC-01`, `SEC-02`, `SEC-06`):** Google OAuth2/PKCE thật, Zalo ZNS/SMS OTP Adapter thật, tách login roles PostgreSQL (`shd_app`/`shd_staff_api`/`shd_worker`/`shd_readonly`) & kiểm chứng hạ tầng PII VN. | Credentials Google Cloud + Zalo OA/ZNS template duyệt + DBA cấu hình Postgres roles. | **Gate G2B PASS** |
| **Đợt 2B (CRM Outbox & Worker)** | **WP13 (`M09.01`–`05`, `M10.01`–`03`):** Xây `apps/worker` (`SKIP LOCKED`, retry, DLQ, webhook HMAC), giao diện `/crm`, bật Gift Code atomic redemption & entitlement nếu PO mở M10. | Tài liệu API + Sandbox + HMAC Secret + Custom Fields từ One Center CRM (**G6A**). | **Gate G6B + G4 PASS** |
| **Đợt 2C (Tuân thủ PDPL & Marketing)** | **WP14 (`M14.01`–`04`, `M12.01`–`04`):** Giao diện Consent/Thu hồi, duyệt Guardian `<18`, quy trình Data Requests (export/anonymize), Audit Log Viewer, UTM & SEO/CTA analytics. | Pháp chế duyệt `consent_texts`, DPO sign-off quy trình 91/2025/QH15. | **Gate G7 PASS** |
| **Đợt 2D (Vận hành & Go-Live)** | **WP15 (`M15.01`–`05`):** Dashboard System Health/DB/R2 Storage/Error Monitoring (scrub PII) & Diễn tập Backup/Restore (`E2E-15`). | Hoàn tất cấu hình backup tự động & chính thức chuyển repo/env Prod. | **Gate G8 PASS (Go-Live)** |
| **Đợt 3 (Học liệu mở rộng độc lập)** | **WP16 (`ACADEMIC-PACK`):** Nạp đủ `47` đề B1/B2 chuẩn (`16` ÖSD B2 full test, `15` ÖSD B1, `16` Goethe B1) và nâng cấp giao diện 2 dạng bài B2 đặc thù trong luồng học liệu đã tách biệt. | Đội học thuật hoàn thiện JSON & MP3 chuẩn hóa không lỗi. | Khép kín mục tiêu `47` đề Proposal v3.0 |

---

## 3. Đặc tả Chi tiết Từng Work Package (Đủ 10 Thành phần Bắt buộc / WP)

> Lưu ý: **WP01 (`FND-01` + `FND-02`)** đã hoàn thành trong phạm vi tạo bộ `7` tài liệu `docs/admin/*.md` và **DỪNG CHỜ PO PHÊ DUYỆT** trước khi mở `WP02`.

---

### WP02 — Admin Shell, Điều hướng theo Role & Shared UI Kit (`Ngày 1`)
1. **Function IDs:** `FND-03`, `FND-04`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Dọn menu `"Khóa"` chết trong `AdminShell`, ẩn/hiện menu theo role + feature flag R1/R2, bổ sung server page guard `requireAdminPageAccess`, tạo bộ component dùng chung trong `apps/admin/components/ui/`.
   - *Ngoài phạm vi:* Không đổi route/UI `apps/web`, không tạo dữ liệu giả để lấp menu mới.
3. **File hiện hữu & Phụ thuộc:** `apps/admin/components/AdminShell.tsx`, `apps/admin/lib/roles.ts`, `apps/admin/lib/shell-context.ts`, `apps/admin/components/ForbiddenScreen.tsx`. Phụ thuộc `FND-02` sign-off.
4. **Đề xuất triển khai:** Chuẩn hóa cấu hình navigation có thuộc tính `requiredRoles` và `releaseFlag`; tạo `DataTable`, `FilterBar`, `StatusBadge`, `ConfirmModal`, `AuditHistoryDrawer`; link `"Mở Web Học Viên"` lấy từ `NEXT_PUBLIC_STUDENT_WEB_URL`.
5. **Tác động DB / API:** Không sửa DB hay migration; bảo đảm mọi route page gọi helper session server nhất quán.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* `super_admin` thấy đúng nhóm menu R1 đã bật; `teacher` chỉ thấy nhóm học thuật; click mọi link hiển thị đều HTTP `200`.
   - *Neg:* Nhập URL trực tiếp ngoài quyền trên trình duyệt → hiển thị `ForbiddenScreen` / status `403`, không render dữ liệu trang.
7. **Kiểm thử hồi quy:** `pnpm --filter @shd/admin typecheck && pnpm --filter @shd/admin test`; xác nhận `git diff apps/web` = 0 file thay đổi.
8. **Tiêu chí nghiệm thu:** `AC-FND-03`, `AC-FND-04`.
9. **Bằng chứng kỳ vọng:** Screenshot sidebar theo 3 role (`super_admin`, `teacher`, `consultant`), log unit test navigation & `ForbiddenScreen`.
10. **Kế hoạch hoàn tác:** Revert PR của `WP02`; chỉ ảnh hưởng layout shell Admin, không có thay đổi DB nên hoàn tác tức thì an toàn.

---

### WP03 — Vệ sinh Repo, Tách Đáp án Công khai & Test Integration Baseline (`Ngày 1`)
1. **Function IDs:** `FND-05`, `FND-06`, `FND-07`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Sửa `scripts/check-drift.mjs` kiểm đúng 48+ bảng & views; chuyển `serverGradingKeys` ra khỏi JSON công khai hoặc tách sang seed/private pipeline an toàn + mở rộng `scripts/check-secrets.mjs` cảnh báo rò đáp án trong `public/`/`content/`; bật chạy `packages/db/tests/integration/database.integration.test.ts` trên Test DB; thêm Playwright smoke suite cho phòng thi đóng băng.
   - *Ngoài phạm vi:* Chưa viết lại lịch sử Git commit cũ (Owner GitHub quyết định chuyển repo sang Private).
3. **File hiện hữu & Phụ thuộc:** `scripts/check-drift.mjs`, `scripts/check-secrets.mjs`, `content/exams/*.json`, `.github/workflows/ci.yml`, `packages/db/tests/integration/database.integration.test.ts`.
4. **Đề xuất triển khai:** Tách phần đáp án seed ra thư mục ignored/private hoặc encrypt trước khi đọc seed; đồng thời rà `GET /api/v1/exams/[slug]` không bao giờ phụ thuộc `serverGradingKeys` ở runtime web; sửa `check-drift.mjs` đọc schema tự động thay vì hardcode `43`.
5. **Tác động DB / API:** Không đổi schema; cần Test PostgreSQL URL cho bước CI chạy `database.integration.test.ts`.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* `pnpm check:drift`, `pnpm check:secrets`, `pnpm test` + integration DB tests pass 100% (0 skipped ngoài ý muốn).
   - *Neg:* Đặt 1 key `serverGradingKeys` vào bundle public build → script CI trả exit code `1`.
7. **Kiểm thử hồi quy:** Chạy full `osd-exam-integration.test.tsx`, `goethe-b1-integration.test.tsx`, `diktat-packages.test.ts` sau khi tách key file JSON để chắc chắn seeding & thi thử không gãy.
8. **Tiêu chí nghiệm thu:** `AC-FND-06`, `AC-FND-07` (+ yêu cầu xác nhận Repo Visibility từ Owner).
9. **Bằng chứng kỳ vọng:** Log GitHub Actions xanh toàn phần (kèm integration test count > 0, skipped = 0), báo cáo audit repo visibility.
10. **Kế hoạch hoàn tác:** Khôi phục đọc JSON seed qua script cấu hình nếu cần rollback staging; tuyệt đối không re-commit plaintext key nếu repo đang Public.

---

### WP04 — Auth Nhân sự Thật (`staff_users`), Thống nhất RBAC & Fail-closed Crypto (`Ngày 2`)
1. **Function IDs:** `M13.01`, `M13.02`, `M13.03`, `SEC-03`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Thêm migration nhỏ `0035+` (sau PO duyệt) bổ sung `password_hash`, `session_version` trên `staff_users`, thống nhất role constraint; dựng màn hình `/staff` (tạo/sửa/khóa nhân sự, đổi role, thu hồi phiên); thay `demo-login` ngoài môi trường demo bằng login thật; loại bỏ mọi fallback secret yếu trong `phone-envelope.ts`, `session.ts`, `apps/admin/lib/server/env.ts` và sửa SQL hash SĐT dùng keyed HMAC thay SHA-256 trực tiếp.
   - *Ngoài phạm vi:* Chưa tích hợp Google Workspace SSO doanh nghiệp nếu chưa có quyết định IT.
3. **File hiện hữu & Phụ thuộc:** `apps/admin/lib/roles.ts`, `apps/admin/lib/server/auth.ts`, `apps/admin/lib/server/session-token.ts`, `apps/admin/lib/server/env.ts`, `apps/admin/app/login/page.tsx`, `packages/db/src/phone-envelope.ts`, `packages/db/drizzle/0034_...`, `apps/web/lib/server/session.ts`.
4. **Đề xuất triển khai:** Dùng `node:crypto` `scrypt`/`argon2` hash mật khẩu nhân sự; cookie session mang `{ staffId, role, sessionVersion }` kiểm đối chiếu DB/cache khi xử lý API nhạy cảm; fail-closed khi `NODE_ENV=production` thiếu `PII_ENCRYPTION_KEY`, `VISITOR_TOKEN_PEPPER`, `ADMIN_AUTH_SECRET`, `PHONE_HASH_PEPPER`. Tạo script migration/backfill xóa các dòng PII placeholder `{"ct": "encrypted_envelope_payload"}` nếu còn.
5. **Tác động DB / API:** Migration mới `0035_staff_auth_and_hmac_pii.sql` (cột `staff_users.password_hash`, `session_version`, thống nhất `chk_staff_users_role`, sửa hàm `create_learner`/`upsert_learner_lead`); API mới `GET/POST/PATCH /api/v1/staff*`, `POST /api/auth/login`.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* Tạo `teacher` mới → login thật thành công → đổi mật khẩu/khóa hoặc đổi role từ `super_admin` → audit log ghi nhận.
   - *Neg:* Cookie phiên cũ replay sau khi khóa user trả `401` (`E2E-10`); khởi động server Prod thiếu `PII_ENCRYPTION_KEY` lập tức từ chối boot; cố tự khóa `super_admin` cuối cùng trả `400`.
7. **Kiểm thử hồi quy:** `auth-rbac.test.ts`, kiểm tra `reveal-phone` giải mã thành công dữ liệu thật sau chuẩn hóa HMAC.
8. **Tiêu chí nghiệm thu:** `AC-M13-01`..`03`, `AC-SEC-03`, `E2E-10`.
9. **Bằng chứng kỳ vọng:** Output test fail-closed env, bảng `staff_users` không còn `0` dòng tại staging, log `E2E-10`.
10. **Kế hoạch hoàn tác:** Backup snapshot trước migration `0035`; nếu lỗi auth, chỉ rollback app deployment + giữ tương thích đọc hash cũ tạm trên Staging (không bật `demo-login` lên Prod).

---

### WP05 — Cấm RAM Fallback, Vá Consent `<18` & Làm sạch Dashboard KPI (`Ngày 2`)
1. **Function IDs:** `SEC-04`, `SEC-05`, `SEC-07`, `M01.01`, `M01.02`, `M01.03`, `M01.04`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Loại bỏ nhánh `local-attempt-store.ts` khi chạy thật (`SEC-05`); sửa `LeadGateModal.tsx` bỏ pre-check consent, sửa `lead-gate-service.ts` nhận boolean thật từ request, sửa `packages/contracts/src/lead.ts` đối chiếu chéo `birthYear` vs `ageGroup`; viết lại `kpi-service.ts` loại bỏ `admin_demo_leads`, `+6`, `x4`, `25%` khỏi KPI thật và dựng 4 panel Dashboard + Cảnh báo trên `/`.
   - *Ngoài phạm vi:* Không chạm `ExamWorkspace.tsx` hay các component phòng thi Đọc/Nghe/Diktat; CAC/ROI thật chờ nối kế toán/CRM ở R2 (hiển thị `"Chưa kết nối"`).
3. **File hiện hữu & Phụ thuộc:** `apps/web/app/api/v1/attempts/**`, `apps/web/lib/server/local-attempt-store.ts`, `apps/web/components/lead-gate/LeadGateModal.tsx`, `apps/web/lib/server/lead-gate-service.ts`, `packages/contracts/src/lead.ts`, `apps/admin/lib/server/kpi-service.ts`, `apps/admin/components/DashboardClient.tsx`.
4. **Đề xuất triển khai:** Chỉ cho phép `local-attempt-store` khi `process.env.ALLOW_LOCAL_FALLBACK === 'true'` và `NODE_ENV !== 'production'`; tách `admin_demo_leads` vào flag demo tường minh (`?demo=1` chỉ khi demo env); thêm query thật đếm nháp chờ duyệt, lỗi outbox, lead `<18` chưa xác minh cho panel Cảnh báo `M01.04`.
5. **Tác động DB / API:** Không bắt buộc migration mới (tận dụng index có sẵn, có thể tạo index nhẹ nếu chậm); cập nhật payload `GET /api/v1/dashboard` tách `real` vs `demo` rõ ràng.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* Dashboard khớp `SELECT COUNT` DB 100%; nộp Lead với `consentShdEducation: false` vẫn lưu lựa chọn đúng hoặc yêu cầu xác nhận rõ ràng không tự tích.
   - *Neg:* Ngắt DB → `POST /api/v1/attempts` trả `503` không có `local-fixture` (`E2E-13`); nhập `birthYear = 2012` + `ageGroup = 'adult'` trả `400` (`E2E-11`).
7. **Kiểm thử hồi quy:** Toàn bộ `api-contracts.test.ts`, `osd-exam-integration.test.tsx`, `goethe-b1-integration.test.tsx` + xác nhận CSS phòng thi không thay đổi.
8. **Tiêu chí nghiệm thu:** `AC-SEC-04`, `AC-SEC-05`, `AC-SEC-07`, `AC-M01-01`..`04`, `E2E-11`, `E2E-13`.
9. **Bằng chứng kỳ vọng:** Diff `kpi-service.ts` sạch hệ số giả, trace HTTP `503` khi DB tắt, screenshot Dashboard mới.
10. **Kế hoạch hoàn tác:** Code rollback qua Git revert; không đổi dữ liệu DB nên hoàn tác an toàn 100%.

---

### WP06 — Master Catalog (`/catalog`) & Kho Tài nguyên R2 (`/media`) (`Ngày 3`)
1. **Function IDs:** `M02.01`, `M02.02`, `M02.03`, `M02.04`, `M02.05`, `M06.01`, `M06.02`, `M06.03`, `M06.04`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Dựng màn hình `/catalog` quản lý 5 danh mục CEFR/Chuẩn/Kỹ năng/Chủ đề/Dạng câu hỏi; dựng `/media` quản lý Audio, Ảnh, Tài liệu PDF với `confirm-upload` (`HeadObject` R2), chặn xóa asset đang gán vào `stimuli`, thống kê dung lượng & quét orphan.
   - *Ngoài phạm vi:* Không đổi luồng stream `/api/v1/media/stream` đang bảo vệ audio phòng thi.
3. **File hiện hữu & Phụ thuộc:** `apps/admin/lib/media-presign.ts`, `apps/admin/app/api/v1/media/presign-upload/route.ts`, `apps/admin/components/R2AudioDropzone.tsx`, `packages/db/src/schema/tables.ts` (`levels`, `exam_standards`, `tracks`, `skills`, `question_types`, `assets`, `stimuli`).
4. **Đề xuất triển khai:** Mở rộng bảng `assets` (migration `0036` sau PO duyệt): thêm `document_pdf` vào `asset_type`, thêm `upload_status`, `sha256_checksum`, `uploaded_by`; cân nhắc bổ sung `learning_topics` + `exam_topic_tags` cho `M02.04` (hoặc lưu chuẩn hóa trước khi cần FK); mở API `POST /api/v1/media/confirm-upload`, `GET/DELETE /api/v1/media`, `GET /api/v1/catalog/*`.
5. **Tác động DB / API:** Migration `0036_catalog_topics_and_media_integrity.sql` (cần duyệt); +`8` endpoints trong `apps/admin`.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* Upload MP3/PNG/PDF → `confirm-upload` xác nhận R2 thành công → gán vào đề thi/CMS.
   - *Neg:* Xóa `asset` đang dùng trong `stimuli` trả `409 Conflict` (`E2E-02`); xóa `level` có đề published trả `409`; giả lập `confirm-upload` khi file chưa lên R2 trả `404/400`.
7. **Kiểm thử hồi quy:** `media-stream-protection.test.ts` + kiểm tra phát audio tại bài thi Nghe/Diktat trên Web.
8. **Tiêu chí nghiệm thu:** `AC-M02-01`..`05`, `AC-M06-01`..`04`, `E2E-02`.
9. **Bằng chứng kỳ vọng:** Log `HeadObject` R2 thực tế, test xóa `409`, screenshot `/catalog` & `/media`.
10. **Kế hoạch hoàn tác:** Migration thêm cột `nullable`/mở rộng check constraint tương thích ngược hoàn toàn; rollback app deployment không làm hỏng `R2AudioDropzone` cũ.

---

### WP07 — Đồng bộ Catalog Web, Optimistic Locking & Version Rollback Đề thi (`Ngày 3`)
1. **Function IDs:** `M03.01`, `M03.02`, `M03.03`, `M03.04`, `M04.01`, `M04.02`, `M04.03`, `M04.04`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Đổi `apps/web/app/api/v1/exams/route.ts` dùng `catalog-service.ts` (đọc DB đồng bộ SSR `/de-thi`); bổ sung `expectedUpdatedAt` (Optimistic Lock `409`) cho `PATCH /drafts/[id]`; ghi `content_reviews` khi `ai-check`/`approve`/`reject`; dựng `/exams/reviews` & `/exams/[id]/versions` hỗ trợ so sánh & rollback version an toàn mà không gãy `exam_attempts` đang chạy; bổ sung `ai-check` kiểm tra asset tồn tại trên DB/R2.
   - *Ngoài phạm vi:* Chưa nạp bộ 16 đề ÖSD B2 mới hay sửa giao diện phòng thi B2 ở WP này.
3. **File hiện hữu & Phụ thuộc:** `apps/web/app/api/v1/exams/route.ts`, `apps/web/lib/server/catalog-service.ts`, `apps/admin/lib/server/exam-drafts-service.ts`, `apps/admin/lib/server/exam-workflow.ts`, `apps/admin/components/NoCodeExamEditor.tsx`.
4. **Đề xuất triển khai:** Tái sử dụng `exam_versions`, `content_reviews`, `record_content_review()`, `publish_exam_version()`; rollback hoạt động theo kiểu **clone version cũ thành `exam_version v+1` active mới** (tuyệt đối không xóa hay ghi đè `v` cũ mà học viên đang thi `exam_attempts.exam_version_id`).
5. **Tác động DB / API:** Không cần bảng mới; chỉ bổ sung/cập nhật `/api/v1/exams/[id]/versions`, `/api/v1/exams/drafts/[id]/reject`, cập nhật `GET /api/v1/exams` bên Web.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* Publish `v2` trong khi user A đang làm `v1` → user A nộp & chấm chuẩn `v1`, user B mới vào lấy `v2` (`E2E-07`); rollback khôi phục nội dung `v1` thành `v3`.
   - *Neg:* 2 giáo viên mở cùng draft cùng sửa và bấm Save → người lưu sau nhận `409 Conflict`; `teacher` bấm `reject` không nhập lý do trả `400`.
7. **Kiểm thử hồi quy:** Chạy full `hybrid-json-versioning-catalog.test.ts`, `cms-workflow-presign-giftcode.test.ts`, `catalog-db-sync.test.ts`.
8. **Tiêu chí nghiệm thu:** `AC-M03-01`..`04`, `AC-M04-01`..`04`, `E2E-01`, `E2E-07`.
9. **Bằng chứng kỳ vọng:** Trace E2E `v1` vs `v2`, test `409` concurrency, dòng mới trong `content_reviews` & `admin_audit_logs`.
10. **Kế hoạch hoàn tác:** Clone rollback bản thân đã là cơ chế an toàn phi phá hủy; code revert trong 1 commit nếu API gặp lỗi.

---

### WP08 — CMS Quản lý Bài học (`/lessons`) & Lộ trình CEFR (`Ngày 4`)
1. **Function IDs:** `M05.01`, `M05.02`, `M05.03`, `M05.04`, `M05.05`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Chuyển nguồn đọc Diktat (172 câu), Schreiben (8 bài), Sprechen (9 bài), Hören/Lesen skill exercises & Lộ trình `/hoc-tap` từ file `.ts` tĩnh sang DB (có seed giữ nguyên 100% nội dung hiện có); dựng `/lessons` + `/lessons/roadmap` tại `apps/admin` để giảng viên sửa/ẩn/xuất bản không cần deploy code.
   - *Ngoài phạm vi:* **Tuyệt đối bảo toàn 100% layout & behavior của `DiktatWorkspace.tsx` và các trang phòng luyện `(exam)`.**
3. **File hiện hữu & Phụ thuộc:** `apps/web/data/diktat-imported.ts`, `apps/web/data/writing-fixtures.ts`, `apps/web/data/speaking-fixtures.ts`, `apps/web/app/api/v1/learning/route.ts`, `apps/web/app/(public)/hoc-tap/page.tsx`.
4. **Đề xuất triển khai:** Trình PO duyệt schema gọn `0037_learning_lessons_cms.sql` (`learning_lessons` + `learning_lesson_versions` với payload Zod tái sử dụng `@shd/contracts` của `writing`, `speaking`, `diktat`, gắn `status: draft/published`, `skill_id`, `level_id`); Web `/api/v1/learning` đọc DB `published` ưu tiên (lỗi DB trả 503 ở Prod, không trộn draft).
5. **Tác động DB / API:** Migration `0037` + script seed idempotent từ `diktat/writing/speaking` hiện có; API mới `/api/v1/lessons*` (Admin) + cập nhật `/api/v1/learning` (Web).
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* Tạo/sửa 1 câu Diktat hoặc bài Schreiben trạng thái `published` → Web hiển thị ngay; bài `draft` không lộ ra Web.
   - *Neg:* Payload sai Zod schema `writing`/`speaking`/`diktat` bị chặn `422`; `consultant` gọi `/api/v1/lessons` trả `403`.
7. **Kiểm thử hồi quy:** `diktat-packages.test.ts`, `writing.test.ts`, `speaking.test.ts`, `speaking-fixtures.test.ts`, `skill-catalog.test.ts` + Smoke test giao diện `DiktatWorkspace`.
8. **Tiêu chí nghiệm thu:** `AC-M05-01`..`05`.
9. **Bằng chứng kỳ vọng:** Output seed 172 Diktat + 8 Schreiben + 9 Sprechen lên DB, ảnh chỉnh sửa bài học trên Admin hiện bên Web.
10. **Kế hoạch hoàn tác:** Giữ tạm feature flag `LEARNING_SOURCE=static` làm nút thoát khẩn cấp chỉ cho staging/hotfix; rollback PR dễ dàng.

---

### WP09 — Quản lý Học viên (`/students`: Hồ sơ, Lịch sử, Điểm thi, Mục tiêu) (`Ngày 4`)
1. **Function IDs:** `M07.01`, `M07.02`, `M07.03`, `M07.04`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Dựng màn hình `/students` & `/students/[id]` cho `super_admin`, `consultant` (ẩn PII mặc định), `teacher` (tuyệt đối chỉ thấy ID/tên hiển thị rút gọn, cấm xem PII), hiển thị dòng thời gian `learning_events`, kết quả tất cả các lần thi (`results`, `result_section_scores`, `v_attempt_item_scores`) và mục tiêu học tập.
   - *Ngoài phạm vi:* Không thêm cổng đăng nhập hay sửa luồng phòng thi Web.
3. **File hiện hữu & Phụ thuộc:** Bảng `learners`, `v_masked_learners`, `visitors`, `exam_attempts`, `results`, `result_section_scores`, `learning_events`, `leads`, `learning_goals`.
4. **Đề xuất triển khai:** Tái sử dụng 100% các bảng sẵn có; chỉ nếu cần lưu mục tiêu trực tiếp cho học viên chưa nộp Lead thì dùng cột nhẹ hoặc JSONB `learning_goals_meta` trên `learners` sau PO duyệt; viết query cursor/offset pagination chuẩn server.
5. **Tác động DB / API:** Không bắt buộc bảng mới; API mới `GET /api/v1/students`, `GET /api/v1/students/[id]/history|results`, `PATCH .../goals`.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* Học viên thi 3 lần → `/students/[id]?tab=results` hiện đủ 3 lần kèm phân tích kỹ năng; F5 giữ nguyên 100%.
   - *Neg:* `teacher` gọi `GET /api/v1/students` không nhận `phonePlain` / `phoneEncrypted` / `email`; `marketing` gọi bị `403`.
7. **Kiểm thử hồi quy:** Kiểm tra snapshot query `learners` & `v_masked_learners`, xác nhận `teacher` không thấy bất kỳ trường PII nào trong JSON response.
8. **Tiêu chí nghiệm thu:** `AC-M07-01`..`04`, `E2E-03`, `E2E-06`.
9. **Bằng chứng kỳ vọng:** JSON payload mask check cho `teacher`, screenshot chi tiết hồ sơ học viên 3 lần thi.
10. **Kế hoạch hoàn tác:** Gỡ route `/students` & API khỏi PR nếu có sự cố; không tác động bảng DB hiện hữu.

---

### WP10 — Lead Lifecycle "Không Bỏ Sót" (`/leads` Phân trang & Tín hiệu) (`Ngày 5`)
1. **Function IDs:** `M08.01`, `M08.02`, `M08.03`, `M08.04`, `M08.05`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Loại bỏ `admin_demo_leads` & `LIMIT 50` khỏi `/leads`; bổ sung phân trang DB, tìm kiếm, tab `Hot/Warm/Nurture`, bộ lọc **5 nhóm vòng đời** (kèm migration mở rộng 5 trường vòng đời trên `leads` + input tương ứng tại `LeadGateModal.tsx`), drawer đọc `lead_signals` + kết quả đề thi, badge Consent & Guardian `<18`, rate-limit giải mã `reveal-phone` (ví dụ tối đa 20 lần/15 phút/user).
   - *Ngoài phạm vi:* Chưa kích hoạt sync thật sang One Center (`sync-crm` ở R1 hoặc báo rõ chưa kết nối / đẩy hàng đợi chứ không ghi giả `'OC-DEMO-*'`).
3. **File hiện hữu & Phụ thuộc:** `apps/admin/lib/server/leads-service.ts`, `apps/admin/app/leads/page.tsx`, `apps/admin/components/LeadsClient.tsx`, `apps/web/components/lead-gate/LeadGateModal.tsx`, `packages/contracts/src/lead.ts`.
4. **Đề xuất triển khai:** Migration `0038_lead_lifecycle_zero_waste.sql` thêm cột nullable `graduation_year`, `current_grade`, `education_background`, `lifecycle_segment`, `has_relative_in_germany` trên `leads` + `'parent'` vào `admin_demo_leads` (chỉ nếu còn giữ bảng demo cho staging); thêm index `leads(lead_temperature, lifecycle_segment, created_at DESC)`.
5. **Tác động DB / API:** Migration `0038`; nâng cấp `GET /api/v1/leads` (pagination), thêm `GET /api/v1/leads/[id]/signals`, cập nhật `POST /api/v1/attempts/[id]/lead-gate`.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* Nộp Lead thuộc nhánh `Vượt tuổi §18b` hoặc `Lớp 12` từ Web → lên `/leads` lọc ra đúng nhóm & mở drawer thấy điểm từng phần trong `lead_signals`.
   - *Neg:* Gọi `reveal-phone` vượt ngưỡng rate-limit trả `429`; `teacher` gọi `/api/v1/leads*` trả `403`; Lead `<18` chưa xác minh phụ huynh hiển thị cảnh báo khóa đồng bộ (`E2E-11`).
7. **Kiểm thử hồi quy:** Test `LeadGateModal` submit adult vs `<18`, kiểm tra `E2E-04` trên staging.
8. **Tiêu chí nghiệm thu:** `AC-M08-01`..`05`, `E2E-04`, `E2E-11`.
9. **Bằng chứng kỳ vọng:** Query plan dùng index DB, test rate-limit `429`, ảnh drawer tín hiệu học thuật.
10. **Kế hoạch hoàn tác:** Các cột mới đều nullable, rollback an toàn ở tầng app & contract bằng backward-compatible Zod defaults.

---

### WP11 — Website CMS Toàn phần & Quy chuẩn Phi thương mại (`Ngày 5`)
1. **Function IDs:** `M11.01`, `M11.02`, `M11.03`, `M11.04`, `M11.05`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Mở rộng `/settings` thành 5 tab quản lý lưu `site_settings` (Trang chủ Hero, Top Banner, Floating Sidebar, CTA Blocks, Header/Footer 4 miền); **sửa `apps/web/app/(public)/tai-khoan-pro/page.tsx` gỡ giá `299.000đ` & đổi thành thông tin phi thương mại/trải nghiệm miễn phí theo Proposal §5.1**; sửa anchor chết `#shd-consult` ở `FloatingSupportBar.tsx` & `settings-service.ts`.
   - *Ngoài phạm vi:* **Không thay đổi CSS animation của `FloatingSupportBar` và tuyệt đối không đụng component `(exam)` phòng thi.**
3. **File hiện hữu & Phụ thuộc:** `apps/admin/lib/server/settings-service.ts`, `apps/admin/components/SettingsClient.tsx`, `apps/web/app/(public)/tai-khoan-pro/page.tsx`, `apps/web/components/layout/FloatingSupportBar.tsx`, `apps/web/app/api/v1/public/settings/route.ts`.
4. **Đề xuất triển khai:** Tạo Zod schemas chặt chẽ trong `@shd/contracts` cho `home_hero_config`, `cta_blocks`, `navigation_footer_config` với sanitizer URL (`http://`, `https://`, `/...` — chặn `javascript:`, `data:`); đồng bộ ISR/dynamic fetch tại Web Layout & Homepage.
5. **Tác động DB / API:** Tái sử dụng 100% bảng `site_settings` & `admin_audit_logs` (0 bảng mới!); mở rộng `GET/PUT /api/v1/settings` & `GET /api/v1/public/settings`.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* Cập nhật Hero/Menu/Floating Sidebar → Web hiển thị đúng + giữ animation (`E2E-08`); truy cập `/tai-khoan-pro` không thấy giá tiền thương mại.
   - *Neg:* Nhập `<script>` hoặc `javascript:alert(1)` vào URL CTA bị từ chối `400`; `consultant`/`teacher` gọi `PUT /api/v1/settings` trả `403`.
7. **Kiểm thử hồi quy:** `banner-visibility.test.ts` + UI smoke trang chủ, Mega-menu & Footer trên mobile/desktop.
8. **Tiêu chí nghiệm thu:** `AC-M11-01`..`05`, `E2E-08`.
9. **Bằng chứng kỳ vọng:** Screenshot before/after `/tai-khoan-pro`, test XSS URL sanitizer, trace `E2E-08`.
10. **Kế hoạch hoàn tác:** Bản ghi `site_settings` có fallback defaults an toàn trong code Web; nếu cấu hình lỗi chỉ cần revert hoặc deactivate key trong `site_settings`.

---

### WP12 — Xác thực Học viên Google OAuth, OTP ZNS Thật & Tách Quyền DB (`R2 / G2B`)
1. **Function IDs:** `SEC-01`, `SEC-02`, `SEC-06`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Triển khai OAuth2 + PKCE thật (`/api/auth/google` & callback) gắn `learners.google_sub` và khóa cứng đường mock khỏi Prod; triển khai `ZaloZnsAdapter` + rate-limit OTP + TTL + cấm log OTP; kích hoạt password & pool riêng cho `shd_app`, `shd_staff_api`, `shd_worker`, `shd_readonly` và **thu hồi quyền `SELECT ON answer_keys` thừa từ `0031.sql:104`** (chỉ giữ hàm `SECURITY DEFINER` khi publish/grade).
   - *Ngoài phạm vi:* Phụ thuộc Google Cloud OAuth credentials, Zalo OA/ZNS phê duyệt và DBA cấp DB login roles (Neon/VPS VN).
3. **File hiện hữu & Phụ thuộc:** `apps/web/app/api/auth/google/route.ts`, `packages/adapters/src/index.ts`, `apps/web/lib/server/lead-gate-service.ts`, `packages/db/src/client.ts`, `packages/db/drizzle/0031_...`, `scripts/verify-roles.mjs`.
4. **Đề xuất triển khai:** Chuẩn hóa `packages/adapters` interface `OtpSenderAdapter` (tách `ZaloZnsAdapter` cho Prod vs `SandboxOtpAdapter` chỉ chạy khi `ALLOW_MOCK_OTP=true` ngoài Prod); migration `0039_revoke_direct_answer_keys_and_google_sub.sql`.
5. **Tác động DB / API:** Migration `0039` (thêm unique `learners.google_sub`, thu hồi `SELECT ON answer_keys`); cấu hình 4+ DB env pool URI trên Vercel/VPS.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* Đăng nhập Google thật trên Trình duyệt A & xem lại bài thi trên Trình duyệt B (`E2E-06`); nhận OTP ZNS & mở khóa thành công; `verify-roles.mjs` báo 100% đúng ranh giới.
   - *Neg:* Gọi `/api/auth/google` không token trên Prod bị từ chối `400/403`; dùng connection `shd_app` chạy `SELECT * FROM answer_keys` bị PostgreSQL từ chối (`permission denied`); nhập sai OTP >5 lần bị khóa tạm (`429`).
7. **Kiểm thử hồi quy:** Toàn bộ luồng `attempts` + `grading` (`SECURITY DEFINER` functions vẫn hoạt động khi `shd_app` bị chặn đọc bảng gốc).
8. **Tiêu chí nghiệm thu:** `AC-SEC-01`, `AC-SEC-02`, `AC-SEC-06`, `E2E-06`.
9. **Bằng chứng kỳ vọng:** Log `verify-roles.mjs` pass từ DB staging/VPS VN, trace OAuth2 PKCE & ZNS response (đã che OTP).
10. **Kế hoạch hoàn tác:** Không bật lại mock OAuth trên Prod; fallback giữa nhà cung cấp OTP dự phòng (SMS backup) qua interface adapter.

---

### WP13 — `apps/worker`, One Center CRM Outbox/DLQ & Gift Codes Atomic (`R2 / G6A-G6B`)
1. **Function IDs:** `M09.01`, `M09.02`, `M09.03`, `M09.04`, `M09.05`, `M10.01`, `M10.02`, `M10.03`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Khởi tạo dịch vụ thực thi trong `apps/worker` (`FOR UPDATE SKIP LOCKED` trên `crm_outbox`, giải mã PII có ghi `audit_logs`, gọi REST One Center kèm `idempotency_key`, backoff retry, DLQ, endpoint nhận webhook HMAC ghi `crm_inbound_events`); thay fake `OC-DEMO-*` trong `leads-service.ts` bằng `enqueue_crm_event()`; dựng UI `/crm`; nếu PO duyệt mở `M10` ở Prod: thêm bảng `gift_code_redemptions` + entitlement gắn `learner_id`.
   - *Ngoài phạm vi:* Đồng bộ CRM thật **bị chặn (`BLOCKED`)** tới khi nhận tài liệu API & Sandbox từ One Center (`G6A`); ở nội bộ phát triển trước trên Mock HTTP Server đối tác mô phỏng 500/timeout/200.
3. **File hiện hữu & Phụ thuộc:** `apps/worker/README.md`, `apps/admin/lib/server/leads-service.ts`, `apps/web/app/api/v1/account/gift-code/route.ts`, `apps/admin/lib/server/gift-codes-service.ts`, bảng `crm_outbox`, `crm_links`, `crm_inbound_events`, `idempotency_keys`, `gift_codes`.
4. **Đề xuất triển khai:** `apps/worker` chạy pool `shd_worker` đọc view `v_worker_contactable_leads`; đảm bảo payload `crm_outbox` tuân thủ `chk_crm_outbox_payload_no_pii` (chỉ chứa `lead_id`, worker tự giải mã PII có audit ngay lúc gửi); Gift Code đổi mã bằng transaction `UPDATE gift_codes SET used_count = used_count + 1 WHERE code = $1 AND used_count < max_redemptions RETURNING *` + `INSERT gift_code_redemptions UNIQUE(code, learner_id)`.
5. **Tác động DB / API:** Migration `0040_gift_code_redemptions_and_entitlements.sql` (nếu mở M10); các API `/api/v1/crm/*`, `/api/webhooks/one-center`, `/api/v1/gift-codes/[code]/redemptions`.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* `E2E-05` nhận CRM ID thật từ sandbox & webhook; `E2E-09` bắn 10 request song song nhận đúng 1 mã cuối cùng (`used_count = 5/5`).
   - *Neg:* `E2E-14` CRM trả 503 3 lần → `dead_letter` → retry thủ công không tạo trùng Lead; webhook sai HMAC trả `401`.
7. **Kiểm thử hồi quy:** Kiểm tra tải song song 2 worker process cùng poll `crm_outbox` không xử lý trùng bản ghi.
8. **Tiêu chí nghiệm thu:** `AC-M09-01`..`05`, `AC-M10-01`..`03`, `E2E-05`, `E2E-09`, `E2E-14`.
9. **Bằng chứng kỳ vọng:** Log worker 2-instance + test `E2E-09` concurrency (9 fail / 1 pass) + trace Sandbox One Center.
10. **Kế hoạch hoàn tác:** Dừng cron/worker instance nếu đối tác One Center sự cố (event an toàn xếp hàng trong `crm_outbox` không mất dữ liệu); khóa gift code qua `is_active = false`.

---

### WP14 — Tuân thủ Luật 91/2025/QH15 (`/compliance`) & Chiến dịch Marketing (`/marketing`) (`R2 / G7`)
1. **Function IDs:** `M14.01`, `M14.02`, `M14.03`, `M14.04`, `M12.01`, `M12.02`, `M12.03`, `M12.04`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Dựng `/compliance` (Consents & Thu hồi, Duyệt Guardian `<18`, Hàng đợi `data_requests` xuất/ẩn danh `anonymize_learner()`, Audit Log bất biến Explorer cho `dpo` & `auditor`); dựng `/marketing` (UTM tracking từ `apps/web`, Landing pages config, CTA Metrics từ `learning_events`, SEO analytics gắn GA4/Search Console hoặc `N/A`).
   - *Ngoài phạm vi:* Không sửa đổi dữ liệu lịch sử `audit_logs` / `consents` (vốn bất biến theo trigger DB).
3. **File hiện hữu & Phụ thuộc:** Bảng `consents`, `consent_purposes`, `consent_texts`, `guardians`, `data_requests`, `audit_logs`, `admin_audit_logs`, `learning_events`, `leads`.
4. **Đề xuất triển khai:** Gọi trực tiếp hàm SQL `create_data_request()`, `complete_data_request()`, `anonymize_learner()` đã viết trong DB; thêm cột/metadata UTM (`utm_source`, `utm_medium`, `utm_campaign`) nếu mở `M12.01` (migration `0041`).
5. **Tác động DB / API:** Migration `0041_utm_marketing_and_compliance_views.sql` (nếu cần lưu UTM tách cột); API `/api/v1/compliance/*` & `/api/v1/marketing/*`.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* DPO thu hồi consent → `v_contactable_leads` lập tức loại bản ghi & chặn CRM (`E2E-12`); hoàn tất `data_request` ẩn danh thành công mà giữ được thống kê điểm không định danh.
   - *Neg:* Thử gọi API/SQL sửa hoặc xóa `audit_logs` bị trigger/DB chặn; `teacher`/`consultant`/`marketing` vào `/compliance/data-requests` trả `403`.
7. **Kiểm thử hồi quy:** Xác minh học viên đã ẩn danh không làm gãy FK bảng `results`/`exam_attempts`.
8. **Tiêu chí nghiệm thu:** `AC-M14-01`..`04`, `AC-M12-01`..`04`, `E2E-12`.
9. **Bằng chứng kỳ vọng:** Trace `E2E-12`, DPO audit log export mẫu không lộ PII sau ẩn danh.
10. **Kế hoạch hoàn tác:** Feature-flag ẩn `/marketing` độc lập với hệ thống thi; các thao tác ẩn danh là một chiều theo luật nên bắt buộc xác nhận 2 bước (`ConfirmModal`) trước khi thực thi.

---

### WP15 — Vận hành Hệ thống (`/system`), Structured Scrubbing & Diễn tập Phục hồi (`R2 / G8`)
1. **Function IDs:** `M15.01`, `M15.02`, `M15.03`, `M15.04`, `M15.05`
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Dựng `/system` (System Health Web/Admin/Worker, DB Migration Drift & Pool Status, R2 Storage Metrics, Backup Drill Log, Error Monitoring với PII log scrubber gắn `correlationId`); tổ chức diễn tập thực tế Backup & Restore toàn hệ thống (`DB + Cloudflare R2`).
   - *Ngoài phạm vi:* Không lộ `DATABASE_URL`, R2 secret hay stack trace ra API `/api/healthz` & `/readyz` public.
3. **File hiện hữu & Phụ thuộc:** `apps/web/app/api/healthz`, `apps/web/app/api/readyz`, `apps/admin/app/api/healthz`, `apps/admin/app/api/readyz`, `scripts/check-drift.mjs`, `scripts/verify-roles.mjs`.
4. **Đề xuất triển khai:** Tạo shared logger utility tự redact regex (`phone`, `otp`, `Authorization`, `Cookie`, `DATABASE_URL`) cho cả 3 apps; cấu hình cron backup snapshot DB + manifest R2 và script restore test tự động ở staging.
5. **Tác động DB / API:** API mới `/api/v1/system/*` (chỉ đọc metadata cho `super_admin`/`dpo`/`auditor`); không cần bảng phức tạp mới (lưu kết quả diễn tập backup vào bảng `app_settings` hoặc bảng log vận hành nhẹ nếu cần).
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* Thực hiện `E2E-15` restore DB + R2 sang môi trường sạch → thi thử, chấm điểm, giải mã PII & nghe audio hoạt động 100%.
   - *Neg:* Gây lỗi kết nối DB → `/api/readyz` trả `503` sạch (0 stack trace/secret); log giả lập có SĐT & OTP tự bị thay thành `[REDACTED]`.
7. **Kiểm thử hồi quy:** Toàn bộ `pnpm check:secrets`, `check:deps`, `check:drift`, `lint`, `typecheck`, `test`, và **full `E2E-01`–`E2E-15`**.
8. **Tiêu chí nghiệm thu:** `AC-M15-01`..`05`, `E2E-13`, `E2E-15`.
9. **Bằng chứng kỳ vọng:** Biên bản Restore Drill (`RPO`/`RTO`), mẫu log redacted `correlationId`, bảng kết quả `E2E-01..15` pass 100%.
10. **Kế hoạch hoàn tác:** Diễn tập thực hiện trên DB/bucket staging độc lập trước khi áp dụng lịch backup Prod nên rủi ro bằng 0.

---

### WP16 — Lộ trình Học liệu Mở rộng: Bộ 47 Đề Full Test & Dạng bài ÖSD B2 (`Tách Độc lập`)
1. **Function IDs:** Mở rộng học thuật ngoài Admin Core (liên kết `M03.01`–`04`, `M04.04`)
2. **Phạm vi & Ngoài phạm vi:**
   - *Phạm vi:* Thay thế 10 bản ÖSD B2 hiện có (`10–23` câu) bằng `16` đề ÖSD B2 Full Test chuẩn + nạp đủ `4` đề Goethe B1 còn thiếu (đạt mốc `47` đề trong Proposal v3.0); triển khai UI riêng cho 2 dạng bài ÖSD B2 đặc thù trong luồng phòng thi sau khi được phép mở khóa UI học liệu.
   - *Ngoài phạm vi:* **Bị cấm thực hiện trong WP01–WP11 (đang khóa UI phòng thi Đọc/Nghe/Diktat B1)**.
3. **File hiện hữu & Phụ thuộc:** `content/exams/`, `packages/contracts`, `packages/core`, `apps/web/components/exam/*`. Phụ thuộc `WP03` (bảo vệ đáp án), `WP07` (CMS versioning) & phê duyệt mở khóa room B2 riêng.
4. **Đề xuất triển khai:** Import toàn bộ JSON + audio sạch lên Neon & R2 qua quy trình CMS 4 bước (`M03`/`M04`) hoặc seeder bảo mật mới; bổ sung UI render từng dạng bài B2 kèm test tích hợp riêng.
5. **Tác động DB / API:** Tái sử dụng schema `0030` đã cài sẵn cho ÖSD B2 (`multiple_select`, `fill_in_blank`, `short_text`, điểm thập phân); cập nhật seed & UI exam renderer.
6. **Test Cases Dương tính & Âm tính:**
   - *Pos:* Toàn bộ `47` đề đủ câu, đủ audio R2, chấm đúng thập phân `0.25/0.5`.
   - *Neg:* Không làm gãy hiển thị hay điểm số của 27+ đề ÖSD B1 & Goethe B1 cũ.
7. **Kiểm thử hồi quy:** `osd-b2-contracts.test.ts`, `grading.test.ts`, `osd-exam-integration.test.tsx`, `goethe-b1-integration.test.tsx`.
8. **Tiêu chí nghiệm thu:** Đủ `47` đề `published` trên DB + chấm điểm chuẩn xác 100%.
9. **Bằng chứng kỳ vọng:** Bảng đếm DB `15` ÖSD B1 + `16` Goethe B1 + `16` ÖSD B2 (`= 47`), kết quả test B2 E2E.
10. **Kế hoạch hoàn tác:** Mỗi đề xuất bản theo `exam_versions` độc lập nên có thể archive/rollback từng đề ngay từ CMS (`/exams/[id]/versions`).
