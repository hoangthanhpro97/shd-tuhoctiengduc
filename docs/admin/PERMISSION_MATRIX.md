# SHD LEARNING OPERATIONS CENTER — PERMISSION & SECURITY MATRIX

> **Mã tài liệu:** `FND-02 / PERMISSION_MATRIX.md`  
> **Căn cứ mã nguồn hiện hành:** [roles.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/roles.ts), [auth.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/auth.ts), [tables.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/src/schema/tables.ts#L131-L148), [0008.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0008_grading_security_functions.sql), [0031.sql](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/drizzle/0031_admin_cms_workflow_giftcodes.sql).

---

## 1. Thống nhất Mô hình Vai trò (AS-IS Code vs Schema `staff_users` vs TO-BE)

### 1.1. Độ lệch hiện tại cần chuẩn hóa tại Sprint 2 (`M13.02`)

| Hệ thống | Vai trò đang khai báo | Ghi chú kiểm chứng |
|---|---|---|
| **Ứng dụng `apps/admin` (`roles.ts:1`)** | `super_admin`, `teacher`, `consultant` | Đang cấp session qua `demo-login`; API route kiểm tra bằng `requireAdminApiAccess(req, [...])`. |
| **Database `staff_users` (`tables.ts:145`)** | `admin`, `teacher`, `advisor`, `dpo`, `auditor` | Ràng buộc `chk_staff_users_role`; hiện Live Neon DB có **`0` bản ghi**. |
| **`admin_audit_logs` (`tables.ts:886`)** | `super_admin`, `teacher`, `consultant`, `system` | Ghi nhận actor thực hiện hành vi Admin. |

### 1.2. Ánh xạ & Chuẩn hóa Đề xuất (Không tự sửa schema trong WP01)

| Mã vai trò TO-BE (Đề xuất thống nhất) | Ánh xạ App AS-IS | Ánh xạ DB `staff_users` | Phạm vi Release | Trách nhiệm nghiệp vụ cốt lõi |
|---|---|---|---|---|
| **`super_admin`** *(hoặc `admin`)* | `super_admin` | `admin` | **R1** | Toàn quyền điều hành: KPI, Nhân sự/RBAC, Xuất bản đề (`Publish`), Xem/Mở khóa SĐT, Cấu hình Website CMS, Quản lý Gift Code, Vận hành & Audit. |
| **`teacher`** | `teacher` | `teacher` | **R1** | Quản trị Học thuật: Danh mục (`M02`), Ngân hàng Đề (`M03`), Soạn/Import JSON/AI-Check/Approve (`M04` trừ Publish cuối nếu tách 4 mắt), Bài học (`M05`), Audio/Ảnh Media (`M06`), Học viên không PII (`M07`). **Cấm tuyệt đối PII Lead / CRM / Gift Code / CMS Website / Staff Auth.** |
| **`consultant`** *(hoặc `advisor`)* | `consultant` | `advisor` | **R1** | Tuyển sinh & Tăng trưởng: Xem KPI phễu, Xem danh sách Lead (SĐT che mặc định), Mở khóa SĐT từng hồ sơ có ghi Audit (`VIEW_LEAD_PHONE`), Đẩy CRM (`M08`/`M09`), Tra cứu mã Gift Code (`M10.01`). **Cấm sửa đề/học liệu, cấm CMS Website, cấm xem hàng loạt SĐT.** |
| **`marketing`** *(Đề xuất bổ sung R1/R2)* | *(chưa có — tạm giao `super_admin`)* | *(cần PO duyệt)* | **R1/R2** | Chỉ quản trị Marketing & Website (`M11` CMS Website, `M12` Chiến dịch/UTM/SEO Analytics) và xem KPI chuyển đổi tổng hợp (không xem SĐT thô học viên). |
| **`dpo`** *(Data Protection Officer)* | *(chưa có)* | `dpo` | **R2** *(kiểm soát bởi `super_admin` ở R1)* | Quản trị Bảo mật & Tuân thủ (`M14`): Consent, Duyệt xác minh Phụ huynh, Xử lý `data_requests` (xuất/xóa/ẩn danh dữ liệu theo Luật 91/2025/QH15), Audit Log toàn hệ thống. |
| **`auditor`** *(Kiểm toán chỉ-đọc)* | *(chưa có)* | `auditor` | **R2** | Chỉ-đọc (`READ-ONLY`) trên Audit Logs, KPI, Compliance, Lịch sử xuất bản & System Health; không có quyền ghi/sửa/xóa hoặc giải mã SĐT thô. |

> **Khuyến nghị kỹ thuật M13.02:** Khi triển khai Work Package Staff Auth, dùng một bảng ánh xạ tường minh hoặc thống nhất check constraint `staff_users.role` sau khi được PM/IT phê duyệt để tránh hai hệ tên vai trò song song; không bao giờ cấp quyền dựa trên ẩn nút UI.

---

## 2. Ma trận Phân quyền Chi tiết theo Chức năng & Route (RBAC Matrix)

> Ký hiệu: `R` = Đọc/Xem · `W` = Tạo/Sửa · `A` = Phê duyệt/Xác nhận · `P` = Xuất bản/Thực thi nhạy cảm · `X` = Bị chặn (**HTTP 403 Forbidden** tại API & ẩn/chặn tại Page) · `R*` = Chỉ xem dữ liệu đã che/ẩn PII (`masked`).

| Nhóm / Phân hệ | Route / API Mục tiêu | `super_admin` | `teacher` | `consultant` | `marketing` *(R2)* | `dpo` *(R2)* | `auditor` *(R2)* | Ghi chú Bảo mật / Audit |
|---|---|---:|---:|---:|---:|---:|---:|---|
| **Auth** (`/login`, `/api/auth/session`, `/logout`) | Page + Auth API | `R/W` | `R/W` | `R/W` | `R/W` | `R/W` | `R/W` | Ngoài Demo cô lập: tắt `demo-login`; xác thực từ `staff_users` + `is_active = true`. |
| **M01 — Dashboard KPI** (`/`, `/api/v1/dashboard`) | M01.01 Học thuật | `R` | `R` | `R` | `R` | `R` | `R` | Tách `demoTotal`; `teacher` chỉ thấy chỉ số học thuật/top câu sai. |
| | M01.02 Chuyển đổi & KPI Lead/CRM | `R` | `X` *(hoặc R tổng)* | `R` | `R` | `R` | `R` | Không lộ PII cá nhân trong payload Dashboard. |
| | M01.03–04 Vận hành & Cảnh báo | `R/W` | `R` *(cảnh báo đề)* | `R` *(cảnh báo lead)* | `X` | `R` *(tuân thủ)* | `R` | Cảnh báo chỉ trỏ tới đối tượng mà role được quyền xử lý. |
| **M02 — Danh mục** (`/catalog`, `/api/v1/catalog/*`) `[NEW]` | M02.01–05 CEFR/Chuẩn/Kỹ năng/Chủ đề/Dạng | `R/W` | `R/W` | `X` | `X` | `X` | `R` | Chặn xóa danh mục đang được `exams`/`questions` tham chiếu; log khi đổi dạng câu hỏi. |
| **M03 — Ngân hàng Đề** (`/exams`, `/exams/new`, `/exams/[id]/edit`) | M03.01 Danh sách đề (`/api/v1/exams`) | `R` | `R` | `X` | `X` | `X` | `R` | `consultant` bị chặn (`403` thực tế đã verify ở `cms-workflow` tests). |
| | M03.02–03 No-Code & JSON Import / `validate-json` | `R/W` | `R/W` | `X` | `X` | `X` | `X` | Không cho phép `teacher`/`admin` tùy tiện xem đáp án bên Web học viên trước khi nộp bài. |
| | M03.04 Phiên bản đề & Lịch sử | `R/W` | `R` | `X` | `X` | `X` | `R` | Chỉ `super_admin` thực hiện rollback/re-publish bản mới thay thế. |
| **M04 — Kiểm duyệt 4 bước** (`/api/v1/exams/drafts/*`) | M04.01–02 Bản nháp & `ai-check` | `R/W` | `R/W` | `X` | `X` | `X` | `R` | Xóa nháp đã `published` chỉ cho `super_admin` (`exam-drafts-service.ts:256`). |
| | M04.03 Giảng viên duyệt (`approve`) | `A` | `A` | `X` | `X` | `X` | `X` | Ghi `approved_by` & Audit `APPROVE_EXAM_DRAFT`. |
| | M04.04 Xuất bản chính thức (`publish`) | `P` | `X` *(403)* | `X` *(403)* | `X` | `X` | `X` | **Quy tắc 4 mắt:** `teacher` duyệt → `super_admin` Publish; transaction atomic + Audit. |
| **M05 — Quản lý Bài học** (`/lessons`, `/api/v1/lessons/*`) `[NEW]` | M05.01–05 Hören/Lesen, Schreiben, Sprechen, Diktat, Lộ trình | `R/W/P` | `R/W/A` | `X` | `X` | `X` | `R` | Draft bài học không được xuất hiện trên Web học viên (`apps/web`). |
| **M06 — Kho Tài nguyên** (`/media`, `/api/v1/media/*`) | M06.01–03 Presign R2, Confirm, Ảnh, Tài liệu | `R/W` | `R/W` *(upload)* | `X` | `R/W` *(ảnh CMS)* | `X` | `R` | Xóa asset đang tham chiếu bởi `stimuli` bị chặn (`409`). |
| | M06.04 Dung lượng & File lỗi | `R/W` | `R` | `X` | `X` | `X` | `R` | Cảnh báo vượt quota; không lộ S3 Secret Key. |
| **M07 — Học viên** (`/students`, `/api/v1/students/*`) `[NEW]` | M07.01–04 Hồ sơ, Lịch sử, Kết quả, Mục tiêu | `R/W` | `R*` *(ẩn PII)* | `R*` | `X` | `R` | `R*` | `teacher` **chỉ thấy tên hiển thị rút gọn/ID học thuật & điểm**, cấm xem SĐT/Email thô. |
| **M08 — Lead Lifecycle** (`/leads`, `/api/v1/leads*`) | M08.01–04 Xem Lead, Tín hiệu học thuật | `R` | `X` *(403)* | `R*` | `X` | `R*` | `R*` | `leads-service.ts:65`: `consultant` nhận `phonePlain = null`, mặc định masked `09x****123`. |
| | M08.01/05 **Mở khóa SĐT** (`reveal-phone`) | `R` + Audit | `X` *(403)* | `R` + Audit | `X` | `R` + Audit | `X` | Mỗi lần mở 1 bản ghi bắt buộc ghi `VIEW_LEAD_PHONE` vào `admin_audit_logs`; rate-limit chống giải mã hàng loạt! |
| **M09 — One Center CRM** (`/crm`, `/api/v1/crm/*`) `[NEW]` | M09.01–05 Outbox, Lỗi, DLQ, Retry, Đối soát | `R/W/P` | `X` | `R/P` *(sync)* | `X` | `R` *(chặn export)* | `R` | Chỉ đồng bộ khi có consent & guardian hợp lệ (`M08.05`); không chứa PII trong `crm_outbox.payload`. |
| **M10 — Gift Codes** (`/gift-codes`, `/api/v1/gift-codes*`) | M10.01–03 Tạo/Sửa/Khóa mã & Quyền lợi | `R/W` | `X` *(403)* | `R` *(chỉ đọc mã)* | `X` | `X` | `R` | `GET /api/v1/gift-codes`: `super_admin, consultant`; `POST/PATCH`: chỉ `super_admin`. |
| **M11 — CMS Website** (`/settings`, `/api/v1/settings*`) | M11.01–05 Trang chủ, Banner, Floating, CTA, Menu | `R/W/P` | `X` *(403)* | `X` *(403)* | `R/W/P` | `X` | `R` | Mọi link CTA phải qua validator an toàn (chống `javascript:`/`data:` XSS). |
| **M12 — Chiến dịch Marketing** (`/marketing`, `/api/v1/marketing/*`) `[NEW]` | M12.01–04 UTM, Landing Pages, CTA Metrics, SEO | `R/W/P` | `X` | `R` *(UTM read)* | `R/W/P` | `R` *(consent check)* | `R` | UTM không được ghi PII; tracking tôn trọng opt-out consent. |
| **M13 — Nhân sự & Phân quyền** (`/staff`, `/api/v1/staff/*`) `[NEW]` | M13.01–03 Staff Accounts, Roles, Permissions | `R/W/A` | `X` | `X` | `X` | `R` | `R` | Đổi role hoặc khóa tài khoản bắt buộc ghi Audit Log; chặn tự nâng quyền hoặc tự xóa admin cuối cùng. |
| **M14 — Bảo mật & Tuân thủ** (`/compliance`, `/api/v1/compliance/*`) `[NEW]` | M14.01–03 Consent, Guardian, Data Requests | `R/W/A` | `X` | `R` *(xem status <18)* | `X` | `R/W/A` | `R` | Thực thi export/ẩn danh `data_requests` & duyệt `guardians` có Audit Log bất biến. |
| | M14.04 Audit Log (`/compliance?tab=audit`) | `R` | `X` | `X` | `X` | `R` | `R` | **Không role nào (kể cả `super_admin`) được UPDATE/DELETE `admin_audit_logs` / `audit_logs` từ ứng dụng.** |
| **M15 — Vận hành Hệ thống** (`/system`, `/api/v1/system/*`) `[NEW]` | M15.01–05 Health, DB, Storage, Backup, Errors | `R/W` | `X` | `X` | `X` | `R` | `R` | `/api/healthz` & `/api/readyz` công khai chỉ trả `{ ok, service, database }`, không lộ chuỗi kết nối/env. |

---

## 3. Phân quyền Lớp Database (PostgreSQL Least Privilege Boundary)

Hiện tại trên Neon PostgreSQL, cả Web và Admin đều kết nối qua `shd-tuhoctiengduc_owner` (toàn quyền) do 5 login role (`shd_app`, `shd_staff_api`, `shd_worker`, `shd_migrator`, `shd_readonly`) chưa được kích hoạt `LOGIN` password riêng (`rolcanlogin = false`). Khi chuyển sang Staging / VPS Việt Nam (`SEC-06`), hệ thống phải thực thi nghiêm ranh giới PostgreSQL sau:

| DB Role | Ứng dụng sử dụng | Quyền Được Phép | Ràng buộc Cấm Tuyệt đối |
|---|---|---|---|
| **`shd_app`** | `apps/web` (Học viên & Public API) | `EXECUTE` các hàm `SECURITY DEFINER` (`start_attempt`, `save_attempt_answer`, `submit_attempt`, `get_attempt_state`, `get_attempt_review`, `create_learner`, `issue_otp`, `verify_otp`, `record_consent`, `unlock_full_solution`); `SELECT` nội dung `published` & `site_settings`; `UPDATE(used_count, updated_at)` trên `gift_codes`. | **CẤM `SELECT` trực tiếp `answer_keys`**, **CẤM `SELECT` thô `learners`/`guardians`/`otp_challenges`/`audit_logs`**, **CẤM xóa/sửa bảng kết quả**. |
| **`shd_staff_api`** | `apps/admin` (Cổng điều hành) | `SELECT/INSERT/UPDATE/DELETE` trên `admin_exam_drafts`, `site_settings`, `gift_codes`, `crm_links`; `SELECT` trên `leads`, `learners`, `v_masked_*`, `exam_attempts`, `results`; `INSERT` `admin_audit_logs` & xuất bản qua quy trình an toàn. | **CẤM `UPDATE/DELETE` trên `admin_audit_logs`/`audit_logs`**; cần thu hồi lại quyền `SELECT` tùy tiện trên `answer_keys` mà migration `0031:104` đã cấp (chỉ giữ hàm/role Publish chuyên biệt nếu tách quyền) và **chặn giải mã SĐT hàng loạt ngoài hàm/API có audit**. |
| **`shd_worker`** | `apps/worker` (CRM Outbox & ZNS) | `SELECT/UPDATE` `crm_outbox` (`SKIP LOCKED`), `INSERT/UPDATE` `crm_links`, `crm_inbound_events`; đọc `v_worker_contactable_leads` (đã lọc consent & guardian); ghi audit giải mã PII phục vụ sync CRM. | **CẤM sửa đề thi, đáp án hoặc cấu hình nhân sự (`staff_users`)**. |
| **`shd_grader`** | Role nội bộ (`NOLOGIN`, chạy qua `SECURITY DEFINER` `load_grading_snapshot` / `persist_grading_result`) | Đọc `answer_keys`, ghi `results`, `result_section_scores`, `result_item_scores`. | Không mở login từ Internet. |
| **`shd_readonly`** | BI / Kiểm toán / Superset | `SELECT` trên các bảng học thuật & **`v_masked_*`** (`v_masked_learners`, `v_masked_leads`, `v_masked_guardians`, `v_readonly_contactable_leads`). | **CẤM `SELECT` PII chưa che, CẤM `SELECT` `answer_keys`, CẤM ghi**. |
| **`shd_migrator`** | CI / Quy trình chạy Migration | Chạy DDL qua `scripts/migrate.mjs`. | Không dùng cho traffic Web/Admin runtime. |

---

## 4. Chính sách Kiểm soát Truy cập PII & Negative Test Bắt buộc

1. **Che ẩn SĐT mặc định:** Mọi API trả danh sách (`GET /api/v1/leads`, `GET /api/v1/students`) **CHỈ** trả `phoneMasked` (`090****123`) trừ khi `canViewFullPhoneDirectly` và chính sách PII cho phép, tuyệt đối không xuất SĐT thô toàn bảng ra JSON/CSV nếu thiếu quyền DPO/Super Admin + Audit.
2. **Audit mọi thao tác nhạy cảm:** `VIEW_LEAD_PHONE`, `SYNC_LEAD_CRM`, `UPDATE_SITE_SETTING`, `ADMIN_LOGIN`, `PRESIGN_MEDIA_UPLOAD`, `CREATE/UPDATE/DELETE/AI_CHECK/APPROVE/PUBLISH_EXAM_DRAFT`, `CREATE/UPDATE_GIFT_CODE`, *(và bổ sung cho R2:)* `STAFF_ROLE_CHANGE`, `DATA_REQUEST_PROCESS`, `GUARDIAN_VERIFY`, `CONSENT_REVOKE`.
3. **Negative RBAC Tests bắt buộc qua CI:**
   - Unauthenticated request tới mọi `/api/v1/*` trong `apps/admin` → **HTTP 401**.
   - `teacher` gọi `GET/POST /api/v1/leads*`, `/api/v1/gift-codes*`, `/api/v1/settings*`, hoặc `POST /api/v1/exams/drafts/[id]/publish` → **HTTP 403** (`E2E-10`).
   - `consultant` gọi `/api/v1/exams*`, `/api/v1/media/presign-upload`, `/api/v1/settings`, hoặc `POST/PATCH /api/v1/gift-codes` → **HTTP 403**.
   - Học viên chưa unlock (`attempt_entitlements.full_solution_unlocked = false`) gọi `GET /api/v1/attempts/[id]/result` hoặc `GET /api/v1/exams/[slug]` → **KHÔNG chứa** `correctOption`, `trapExplanationVi`, `serverGradingKeys` (trừ SEO preview công khai ở câu 1–2 `is_public_preview = true`).
