# SHD LEARNING OPERATIONS CENTER — ACCEPTANCE CRITERIA & E2E VERIFICATION SUITE

> **Mã tài liệu:** `FND-02 / ACCEPTANCE_CRITERIA.md`  
> **Đối chiếu nguồn:** `KE HOACH THUC THI v1.0` (§03, §05, §06), `BAO CAO RA SOAT v1.1` (§08, §10), `PROPOSAL V3.0` (§7–§8)  
> **Baseline Code:** Commit `6380fefd545c0805dbf6e8afeaec679f93c56a0f` (`main`)

---

## 1. Thang Trưởng thành M0–M4 & Bảng Tổng hợp Cổng Nghiệm thu (`Gate G1–G8`)

### 1.1. Quy tắc Đánh giá Trưởng thành
- `M0` — Chưa xây dựng (`MISSING` / chỉ có khung UI rỗng).
- `M1` — Demo/Mockup (`MOCK` — dữ liệu cứng, `demo-login`, fallback RAM).
- `M2` — **Investment Demo Ready (`R1`)**: Chạy thật end-to-end `UI → API → PostgreSQL` trên dữ liệu thử nghiệm cô lập, **đã thực thi chốt an toàn bắt buộc** (tách demo/real, không lộ PII, RBAC 403 thật, bảo toàn phòng thi đóng băng).
- `M3` — **Production MVP (`R2`)**: Auth thật hai đầu, OTP ZNS/SMS thật, không fallback RAM/secret yếu, đối soát CRM outbox/DLQ, đủ consent/guardian/data-requests & audit bất biến.
- `M4` — Vận hành hoàn chỉnh & giám sát/phục hồi thảm họa đã diễn tập thực tế.

### 1.2. Hiện trạng 8 Cổng Nghiệm thu (`G1–G8`) tại Thời điểm WP01

> **CHỐT CỔNG G1 HIỆN TẠI:** **CHƯA ĐẠT (`G1 NOT PASSED`).** WP01 mới hoàn tất **`FND-01` & `FND-02`** (7 tài liệu trong `docs/admin/`). Các hạng mục **`FND-03`–`FND-07`** và **PO Sign-off** chưa thực hiện; **tuyệt đối không tuyên bố G1 PASS**.

| Gate | Tên Cổng Kiểm soát | Điều kiện Vượt Cổng (Bắt buộc) | Trạng thái Hiện tại (WP01) |
|---|---|---|---|
| **G1** | **Foundation, Repo & Audit Baseline** | `FND-01` & `FND-02` được PO phê duyệt; hoàn tất `FND-03..07`; sửa `check-drift.mjs` (48+ bảng); gỡ/tách `serverGradingKeys` khỏi public tree & xác minh repo Private; chạy đủ test DB integration. | **NOT PASSED** *(mới xong `FND-01`, `FND-02` doc)* |
| **G2A** | **Investment Demo Ready (`R1`)** | Toàn bộ **`43` ID thuộc `10` phân hệ R1 (`M01`–`M08`, `M11`, `M13`)** đạt ≥ `M2` trên dữ liệu thử nghiệm cô lập; gắn nhãn rõ môi trường demo nếu chưa mở Prod; bảo toàn 100% UI phòng thi Đọc/Nghe/Diktat; pass test RBAC + tách `admin_demo_leads`. | **NOT PASSED** |
| **G2B** | **Security & Compliance Gate (`SEC-01..07`)** | Pass đủ `AC-SEC-01`..`07`: tắt mock Google OAuth, OTP ZNS/SMS thật, fail-closed `PII_ENCRYPTION_KEY`/`VISITOR_TOKEN_PEPPER` + keyed HMAC, bỏ consent pre-check, kiểm tra `<18` + `guardians`, cấm fallback RAM ở Prod, tách DB roles, chặn KPI heuristic & fake CRM. | **NOT PASSED** *(tồn tại `R01–R12`)* |
| **G3** | **Academic & Exam Bank Gate (`M02`–`M06`)** | `M02` danh mục đủ CRUD; `M03`/`M04` 4-bước & 4-mắt hoạt động + concurrency lock + version history; seed đủ kho đề chuẩn lên DB; `M05` Diktat/Writing/Speaking đọc DB; `M06` R2 `confirm-upload` & chặn xóa orphan. Pass `E2E-01`, `E2E-02`, `E2E-07`. | **PARTIAL** *(`M03/M04` có nền tảng; thiếu lock/M02/M05/M06 confirm)* |
| **G4** | **Learner Operations Gate (`M07`, `M10`)** | Hồ sơ, lịch sử, nhiều lần thi & mục tiêu học viên trên DB (`M07`); nếu mở `M10` ở Prod: redemption atomic + entitlement thật. Pass `E2E-03`, `E2E-06`, `E2E-09`. | **NOT PASSED** |
| **G5** | **Lead Lifecycle Gate (`M08`)** | `/leads` phân trang DB, tách demo, 5 nhánh vòng đời "Không Bỏ Sót", drawer `lead_signals`, badge consent/guardian, `reveal-phone` rate-limit + audit. Pass `E2E-04`, `E2E-11`. | **PARTIAL** *(có reveal audit, thiếu phân trang/vòng đời/signals)* |
| **G6A** | **One Center CRM Ready (`M09` External)** | Có tài liệu API, sandbox, HMAC key, schema custom fields & mapping từ đối tác One Center. | **BLOCKED** *(chưa có tài liệu/sandbox đối tác)* |
| **G6B** | **CRM Outbox, Worker & Marketing (`M09`, `M11`, `M12`)** | `apps/worker` chạy `SKIP LOCKED`, retry, DLQ, webhook đối soát thật (`0` fake `OC-DEMO-*`); Website CMS phi thương mại (đã gỡ giá `/tai-khoan-pro`); UTM & CTA tracking. Pass `E2E-05`, `E2E-08`, `E2E-14`. | **NOT PASSED** |
| **G7** | **PDPL / Luật 91/2025/QH15 & Least Privilege (`M13`, `M14`)** | RBAC `staff_users` thật + revocation; màn hình Consent, Guardian Verification, Data Requests (export/anonymize) & Audit Log bất biến; DB roles tách quyền; hạ tầng PII đặt tại VN. Pass `E2E-10`, `E2E-12`. | **NOT PASSED** |
| **G8** | **Production Go-Live Readiness (`M15`)** | Diễn tập Backup & Restore DB + R2 thành công (`E2E-15`); Health/Readiness/Storage/Error monitoring không rò secrets/OTP; pass toàn bộ **`E2E-01..15`** và zero regression phòng thi. | **NOT PASSED** |

---

## 2. Tiêu chí Nghiệm thu Chi tiết cho `FND-01..07` & `SEC-01..07`

| Mã AC | Phạm vi | Điều kiện PASS (Đo đếm được) | Điều kiện FAIL (Bị từ chối ngay) |
|---|---|---|---|
| **AC-FND-01** | `FND-01` Baseline | Manifest ghi đúng commit `HEAD`, thống kê đủ UI/API/DB/migrations từ nguồn thực tế; `pnpm check:secrets`, `check:deps`, `lint`, `typecheck`, `test` chạy sau lần đọc cuối không báo lỗi. | Suy đoán bảng/route; giấu lỗ hổng; đánh dấu pass test bị skip thành full pass. |
| **AC-FND-02** | `FND-02` Master Spec | Đủ 7 file `docs/admin/*.md`, khớp `64/64` ID `M01.01..M15.05`, `FND-01..07`, `SEC-01..07`, `E2E-01..15`; không chứa secret/PII; được PO phê duyệt trước khi sang `FND-03`. | Thiếu ID hoặc gộp ID mơ hồ; lộ key/mật khẩu; tự ý bắt đầu code khi PO chưa duyệt. |
| **AC-FND-03** | `FND-03` Admin Shell | 100% mục menu trên `AdminShell` chỉ hiện khi role được phép & feature flag bật; click bất kỳ mục hiển thị đều mở màn hình thật (0 link `404` / `"Khóa"` chết); truy cập URL trực tiếp sai role trả `403` trên server. | Menu dẫn đến `404`; chỉ ẩn ở client mà API/Page không chặn `403`; domain link cứng `localhost`. |
| **AC-FND-04** | `FND-04` Shared UI Kit | `DataTable`, `FilterBar`, `ConfirmModal`, `StatusBadge`, `AuditHistoryDrawer` dùng thống nhất ở các màn mới; không chỉnh sửa component phòng thi đóng băng ở `apps/web`. | Đụng CSS/layout phòng thi `(exam)` ở `apps/web`; copy-paste table logic rời rạc. |
| **AC-FND-05** | `FND-05` Demo Isolation | `NODE_ENV=production` khi thiếu `SHD_RUNTIME_STAGE=demo` luôn fail-closed theo Production (`0` suy diễn ngầm sang Demo); `SHD_DEMO_MODE=false` hoặc `SHD_RUNTIME_STAGE=production` tuyệt đối không query `admin_demo_leads`, không bật `demo-login`, không fallback RAM. Nếu chạy `SHD_RUNTIME_STAGE=demo` thì UI gắn thông báo cô lập rõ ràng. | Suy diễn ngầm Demo ở `NODE_ENV=production`, để dữ liệu demo rò vào KPI/Lead thật hoặc không phân biệt rõ ranh giới demo/real. |
| **AC-FND-06** | `FND-06` Repo & Answer Keys | 100% `serverGradingKeys` không nằm trong bundle public/repo public; CI `check-secrets`, `check-drift` (`52+` bảng, `INV-34`, `INV-40`) & `pnpm audit --prod --audit-level=high` đều exit `0`; xác nhận repo GitHub ở trạng thái Private. | Còn đáp án lộ trong public JSON/repo; `check-drift` báo lệch bảng/lỗi `INV-40` hoặc có CVE High/Critical runtime vẫn pass CI. |
| **AC-FND-07** | `FND-07` Tests & Freeze Guard | Unit + Contract + DB Integration Tests (không skip ngoài kiểm soát) + Playwright Smoke Test phòng thi đóng băng (`Đọc/Nghe/Diktat`) pass 100% sau mỗi WP. | Test chính bị skip/xóa; phòng thi học viên gãy layout/audio/chấm điểm. |
| **AC-SEC-01** | `SEC-01` Google OAuth | OAuth2 + PKCE thật tạo/liên kết `learners.google_sub`; ở Production gọi `/api/auth/google` không kèm token OAuth thật bị từ chối (`400/403`), **tuyệt đối không cấp cookie `mock-...`**. | Gọi GET `/api/auth/google` vẫn cấp phiên mock ở Production. |
| **AC-SEC-02** | `SEC-02` OTP Thật | Tích hợp adapter ZNS/SMS thật; mã OTP hash trong DB, TTL <= 5 phút, tối đa 5 lần nhập sai, rate-limit theo SĐT + IP; **không bao giờ `console.log(otp)` ở Prod**. | In mã OTP ra stdout/log Prod hoặc `MockZnsAdapter` chạy ở Prod. |
| **AC-SEC-03** | `SEC-03` Encryption & Keys | `ADMIN_SESSION_SECRET`, `VISITOR_TOKEN_PEPPER`, `PII_ENCRYPTION_KEY`, `PHONE_HASH_PEPPER` **tách bạch tuyệt đối & fail-closed** (tối thiểu `32` ký tự ở Production, **0 fallback chéo giữa các biến**); hàm SQL dùng keyed HMAC thay SHA-256 trực tiếp; `0` dòng giữ placeholder `{"ct": "encrypted_envelope_payload"}`. | Tồn tại fallback chuỗi cố định hoặc lấy nhầm secret khác (`PII_ENCRYPTION_KEY`, `DATABASE_URL`) trong bất kỳ code path Production nào. |
| **AC-SEC-04** | `SEC-04` Consent & `<18` | UI `LeadGateModal` bỏ tích sẵn `consentShdEducation`; API nhận chính xác boolean từ client; server đối chiếu `birthYear` với `ageGroup` (`currentYear - birthYear < 18` bắt buộc `guardians`); Lead `<18` chưa `approved` bị chặn đồng bộ CRM/tiếp thị. | Pre-check checkbox hoặc backend ghi đè `true`; cho phép học sinh `<18` tự xác nhận không qua phụ huynh. |
| **AC-SEC-05** | `SEC-05` No RAM Fallback | Mọi route `/api/v1/attempts/*` trên Production trả HTTP `503`/`500` Problem Details khi DB lỗi/timeout; **cấm rẽ nhánh `local-attempt-store.ts`** trừ `TEST_ALLOW_LOCAL_STORE` trong unit test cô lập. | Học viên làm xong bài trên Prod rồi F5 mất kết quả vì rớt xuống RAM. |
| **AC-SEC-06** | `SEC-06` Least Privilege DB | Production dùng role hạn quyền `shd_app` / `shd_staff_api` / `shd_worker` / `shd_readonly` (tuyệt đối không dùng DB Owner); `INV-34` & `INV-40` đạt PASS (`REVOKE SELECT ON learners, guardians`, admin đọc qua `v_staff_learners` / `v_masked_learners` & `SECURITY DEFINER`); kiểm soát chặt `answer_keys` (`--strict-sec06` WP12); `audit_logs` & `admin_audit_logs` cấm `UPDATE/DELETE`. | Role runtime đọc trực tiếp bảng `learners` / `guardians` / `answer_keys` hoặc login bằng DB superuser/owner trên Production. |
| **AC-SEC-07** | `SEC-07` Truthful KPI & CRM | KPI không chứa `+6`, `* 4`, `0.25`; chỉ số chưa có nguồn trả `null` / `N/A`; `POST /sync-crm` đẩy `crm_outbox` chứ **không tự ghi `OC-DEMO-*` hay `'synced'`**. | Hiển thị số liệu bịa trong bất kỳ màn Dashboard/CRM nào của R1 thật hoặc R2. |

---

## 3. Tiêu chí Nghiệm thu cho `15` Phân hệ / `64` Nhóm Chức năng (`M01.01`–`M15.05`)

> Mọi chức năng dưới đây chỉ đạt nghiệm thu khi đồng thời thỏa: **RBAC đúng ma trận**, **Dữ liệu bền vững DB thật**, **Audit Log các hành vi ghi nhạy cảm**, và **Không hồi quy phòng thi Web**.

- **M01 — Dashboard Điều hành (`AC-M01-01` .. `AC-M01-04`, chuẩn hóa `QH-01`):**
  - `AC-M01-01` (`M01.01` KPI học thuật): Số lượt thi/hoàn thành khớp `exam_attempts` theo `(range, standard)`; tách biệt rõ `Full Test` và `Skill-only Attempt` khi tính `averageScore` & `passRate`; tổng hợp động `exam_standards x levels`; top câu sai lấy từ `result_item_scores` kèm cảnh báo cỡ mẫu nhỏ `< 5` lượt chấm.
  - `AC-M01-02` (`M01.02` KPI chuyển đổi): Phễu chuyển đổi tính theo người học duy nhất (`visitor_id`/`learner_id`) trong cùng cohort lọc, tuần tự không quá 100%; tách 6 chỉ số Consent/Guardian (`phoneVerified`, `shd_education`, `shd_career`, `guardianVerifiedOrAdult`, `eligibleForCrm`, `crmConfirmed`); loại bỏ `OC-DEMO-*` và trả `null` (`N/A — Chưa kết nối CRM thật`) khi chưa nối One Center CRM thật; SEO/CAC/ROI trả `N/A`.
  - `AC-M01-03` (`M01.03` KPI vận hành): Hiển thị chính xác số nháp chờ duyệt, số asset lỗi/chưa confirm, số bản ghi `crm_outbox` đang lỗi.
  - `AC-M01-04` (`M01.04` Cảnh báo cần xử lý): Liệt kê đủ đề chờ duyệt >48h, lead `<18` chưa xác minh phụ huynh, outbox dead-letter kèm link bấm tới hàng đợi xử lý.
- **M02 — Danh mục Học tập (`AC-M02-01` .. `AC-M02-05`):**
  - `AC-M02-01` (`M02.01` Trình độ CEFR): CRUD `levels` lưu DB thật; chặn xóa/vô hiệu mục đang có đề `published` tham chiếu (`HTTP 409`).
  - `AC-M02-02` (`M02.02` Chuẩn khảo thí): CRUD `exam_standards` & `tracks` khớp bộ lọc Web `/de-thi/*`; chặn xóa chuẩn đang được đề tham chiếu (`HTTP 409`).
  - `AC-M02-03` (`M02.03` Kỹ năng): CRUD `skills` (`Lesen`, `Hören`, `Schreiben`, `Sprechen`, `Diktat`) đồng bộ tên/mô tả hiển thị; chặn xóa khi đang gắn đề/bài học.
  - `AC-M02-04` (`M02.04` Chủ đề): Tạo/sửa/gắn thẻ Chủ đề cho đề/bài học; lọc đề theo chủ đề trên Admin & Web khớp nhau.
  - `AC-M02-05` (`M02.05` Dạng câu hỏi): Hiển thị/kiểm tra `question_types` khớp 100% với validator trong `@shd/contracts` & grader `@shd/core`.
- **M03 — Ngân hàng Đề thi (`AC-M03-01` .. `AC-M03-04`):**
  - `AC-M03-01` (`M03.01` Danh sách đề thi): Phân trang/lọc server trên `/exams` khớp DB; **`GET /api/v1/exams` bên Web đọc chung nguồn `catalog-service.ts`** với SSR `/de-thi` (`0` đề bị sót khi publish mới).
  - `AC-M03-02` (`M03.02` No-Code Editor): Tạo/sửa đề B1 (60 câu) & B2 không mất dữ liệu; phát hiện xung đột ghi đồng thời qua `expectedUpdatedAt` (`HTTP 409` nếu có người khác vừa sửa).
  - `AC-M03-03` (`M03.03` Hybrid JSON Editor): Import JSON & chuyển tab Form ↔ JSON giữ nguyên 100% metadata (`isTrueFalseNotice`, `matchingPool`, `multiple_select`, `fill_in_blank`, `short_text`, điểm thập phân).
  - `AC-M03-04` (`M03.04` Phiên bản đề thi): Xem danh sách mọi phiên bản (`archived`/`published`) của một đề; rollback tạo phiên bản mới hoặc kích hoạt an toàn mà **không phá vỡ `exam_attempts` cũ đang gắn `exam_version_id` trước đó**.
- **M04 — Kiểm duyệt & Xuất bản 4 Bước (`AC-M04-01` .. `AC-M04-04`):**
  - `AC-M04-01` (`M04.01` Bản nháp): Tạo/lọc nháp theo trạng thái `draft`, `ai_checked`, `approved`, `rejected`, `published`; `teacher` bị chặn xóa nháp `published`.
  - `AC-M04-02` (`M04.02` Kiểm định kỹ thuật): `ai-check` kiểm tra schema `@shd/contracts`, kiểm tra đủ đáp án + giải thích tiếng Việt, kiểm tra `audioAssetUrl`/asset tồn tại, **ghi bản ghi vào `content_reviews`**.
  - `AC-M04-03` (`M04.03` Chờ giảng viên duyệt): `teacher`/`super_admin` bấm `approve` hoặc `reject` (bắt buộc nhập lý do khi reject) ghi `approved_by` + `content_reviews`.
  - `AC-M04-04` (`M04.04` Đã xuất bản): Chỉ `super_admin` bấm `publish`; transaction atomic ghi DB `exam_versions` mới + archive bản cũ + ghi `admin_audit_logs`; tuân thủ quy tắc 4 mắt nếu bật cấu hình.
- **M05 — Quản lý Bài học (`AC-M05-01` .. `AC-M05-05`):**
  - `AC-M05-01` (`M05.01` Hören & Lesen): Học thuật tạo/sửa/xuất bản bài luyện Đọc & Nghe lưu DB; `/api/v1/learning` chỉ trả bài `published`.
  - `AC-M05-02` (`M05.02` Schreiben): Quản lý bài mẫu/bài luyện Viết thay thế fixture tĩnh `writing-fixtures.ts` mà giữ nguyên schema `@shd/contracts`.
  - `AC-M05-03` (`M05.03` Sprechen): Quản lý bài mẫu/audio prompts Nói thay thế `speaking-fixtures.ts` và liên kết audio R2 từ `assets`.
  - `AC-M05-04` (`M05.04` Diktat & Shadowing): Quản lý gói/câu Diktat lưu DB thay cho `diktat-imported.ts`, **không sửa layout `DiktatWorkspace.tsx`**.
  - `AC-M05-05` (`M05.05` Lộ trình CEFR): Chỉnh thứ tự/mô tả Lộ trình CEFR `A1–B2` lưu DB & đồng bộ sang `/hoc-tap`.
- **M06 — Kho Tài nguyên (`AC-M06-01` .. `AC-M06-04`):**
  - `AC-M06-01` (`M06.01` Audio R2): Upload `.mp3` qua presigned PUT (`<= 600s`), gọi `confirm-upload` chạy `HeadObject` R2 xác nhận tồn tại mới bật `confirmed`; **trả `HTTP 409` nếu xóa asset đang được `stimuli` tham chiếu**.
  - `AC-M06-02` (`M06.02` Hình ảnh): Upload/duyệt `.png`/`.webp` vào `assets` phục vụ Banner CMS & đề thi; chặn MIME lạ.
  - `AC-M06-03` (`M06.03` Tài liệu): Upload/quản lý `.pdf` (sau migration mở rộng `assets.asset_type`) + kiểm tra giới hạn dung lượng.
  - `AC-M06-04` (`M06.04` Dung lượng & file lỗi): Báo cáo tổng dung lượng theo loại file, liệt kê asset orphan (không còn tham chiếu) hoặc broken URL.
- **M07 — Quản lý Học viên (`AC-M07-01` .. `AC-M07-04`):**
  - `AC-M07-01` (`M07.01` Hồ sơ): Danh sách học viên phân trang server; cột PII (SĐT/Email) tự động ẩn (`***`) với `teacher` & `consultant`.
  - `AC-M07-02` (`M07.02` Lịch sử học tập): Hiển thị dòng thời gian `learning_events` & `attempt_audio_plays` của học viên từ DB.
  - `AC-M07-03` (`M07.03` Kết quả thi): Xem toàn bộ các lần thi/điểm chi tiết từng kỹ năng (`results`, `result_section_scores`), persist 100% sau reload; hiển thị trung thực kết quả theo đề đã thi (`Đạt / Gần đạt / Chưa đạt chuẩn <Level>`) + kỹ năng yếu + `Chưa đánh giá chính thức (chờ chuẩn học thuật)` (tuyệt đối không gán `A1`/`A2` cho bài B1/B2 không đạt).
  - `AC-M07-04` (`M07.04` Mục tiêu học): Hiển thị và cập nhật mục tiêu trình độ/lịch thi của học viên có ghi log thay đổi; trả `null` / `Chưa có dữ liệu` khi học viên chưa có bài đã chấm.
- **M08 — Lead Lifecycle (`AC-M08-01` .. `AC-M08-05`, chuẩn hóa `QH-01`):**
  - `AC-M08-01` (`M08.01` Tất cả Lead): `/leads` phân trang DB server (`page`, `pageSize`, `search`), 0 `admin_demo_leads` trong chế độ Real; `"Mở khóa SĐT"` giải mã 1 hồ sơ + ghi `VIEW_LEAD_PHONE` + rate-limit; trạng thái CRM chuẩn 5 mức (`not_configured`, `pending`, `queued`, `delivered`, `failed`) thống nhất với `M01.02` (bỏ `OC-DEMO-*`).
  - `AC-M08-02` (`M08.02` Hot / Warm / Nurture): Bộ lọc nhiệt độ Lead khớp `leads.lead_temperature` / `lifecycle_tier` & ngưỡng điểm chuẩn.
  - `AC-M08-03` (`M08.03` Nhóm vòng đời): Lọc và hiển thị đủ **5 nhóm vòng đời "Không Bỏ Sót"** (`Cấp 2–3`, `Lớp 12`, `Sinh viên`, `Vượt tuổi §18b`, `>35t / Thân nhân Đức`) từ `LeadGateModal` không mất dữ liệu.
  - `AC-M08-04` (`M08.04` Tín hiệu học thuật): Drawer Lead hiển thị chi tiết bài thi gần nhất + kết quả theo đề (`Đạt / Gần đạt / Chưa đạt chuẩn`) + kỹ năng yếu từ `lead_signals`, không hạ cấp `A1`/`A2`.
  - `AC-M08-05` (`M08.05` Consent & phụ huynh): Tách biệt `shd_education` vs `shd_career` + `marketing_opt_out_at` + Trạng thái Phụ huynh (`<18`), tính cờ `crmEligible` đồng bộ 100% với `M01.02` và chặn sync khi chưa đủ điều kiện.
- **M09 — One Center CRM (`AC-M09-01` .. `AC-M09-05`, `R2 / BLOCKED External`):**
  - `AC-M09-01` (`M09.01` Hàng đợi đồng bộ): Bấm Sync/Lead hợp lệ tạo đúng 1 dòng `crm_outbox (pending, idempotency_key)`, tuân thủ `chk_crm_outbox_payload_no_pii`.
  - `AC-M09-02` (`M09.02` Thành công): `apps/worker` khóa `FOR UPDATE SKIP LOCKED`, giải mã PII có audit, ghi `delivered` + mã CRM thật vào `crm_links` (0 fake `OC-DEMO-*`).
  - `AC-M09-03` (`M09.03` Lỗi): Lỗi HTTP/timeout tăng `retry_count` theo exponential backoff & lưu `last_error`.
  - `AC-M09-04` (`M09.04` Retry & Dead Letter): Vượt ngưỡng chuyển `dead_letter` và cho phép manual retry giữ nguyên `idempotency_key` để không trùng CRM.
  - `AC-M09-05` (`M09.05` Đối soát CRM): Webhook từ One Center được verify chữ ký HMAC + lưu idempotent vào `crm_inbound_events`.
- **M10 — Gift Codes (`AC-M10-01` .. `AC-M10-03`, `R2 nâng cao`):**
  - `AC-M10-01` (`M10.01` Danh sách mã): Tạo/sửa/bật/tắt mã trong `gift_codes` với giới hạn lượt, hạn dùng, ghi audit log.
  - `AC-M10-02` (`M10.02` Lịch sử sử dụng): Khi có `N` request đổi mã cuối cùng đồng thời, transaction DB chỉ cho đúng **1 request** thành công và `N-1` nhận `409/400`; chặn 1 học viên dùng lặp cùng mã.
  - `AC-M10-03` (`M10.03` Quyền lợi học viên): Quyền lợi mở khóa ghi bền vững gắn `learner_id`, có hiệu lực trên toàn phiên đăng nhập.
- **M11 — CMS Website (`AC-M11-01` .. `AC-M11-05`):**
  - `AC-M11-01` (`M11.01` Trang chủ): **`/tai-khoan-pro` không còn giá `299.000đ` hay thông tin bán gói thương mại**; Hero trang chủ đọc `site_settings` + fallback an toàn.
  - `AC-M11-02` (`M11.02` Banner): Bật/tắt/sửa `top_announcement_bar` đồng bộ Web, kiểm tra link XSS.
  - `AC-M11-03` (`M11.03` Floating Sidebar): Sửa `floating_support_bar` giữ nguyên CSS animation mượt, bỏ anchor chết `#shd-consult`.
  - `AC-M11-04` (`M11.04` CTA): Quản lý khối CTA Web học viên & Landing SHD có whitelist URL an toàn.
  - `AC-M11-05` (`M11.05` Menu & Footer): Quản lý Header/Mega-menu & Footer định danh 4 miền từ `site_settings`.
- **M12 — Chiến dịch Marketing (`AC-M12-01` .. `AC-M12-04`, `R2`):**
  - `AC-M12-01` (`M12.01` UTM / Source Tracking): Đọc UTM parameters khi vào Web & gắn vào phiên/lead (tôn trọng opt-out tracking).
  - `AC-M12-02` (`M12.02` Landing Pages): Quản lý landing page config an toàn XSS & render theo slug.
  - `AC-M12-03` (`M12.03` Hiệu quả CTA): Đếm chuyển đổi CTA thật từ `learning_events` & `leads` quy kết đúng.
  - `AC-M12-04` (`M12.04` SEO Analytics): Hiển thị chỉ số từ Search Console/GA4 thật hoặc `Chưa kết nối / N/A` (cấm nhân hệ số `* 4`).
- **M13 — Nhân sự & Phân quyền (`AC-M13-01` .. `AC-M13-03`):**
  - `AC-M13-01` (`M13.01` Tài khoản nhân sự): Đăng nhập bằng tài khoản thật từ `staff_users`; `demo-login` bị khóa hoàn toàn trên Prod (`HTTP 404/403`).
  - `AC-M13-02` (`M13.02` Vai trò): Thống nhất danh sách role giữa UI/API & `staff_users`, chặn tự nâng quyền hoặc xóa `super_admin` cuối cùng.
  - `AC-M13-03` (`M13.03` Quyền truy cập): Set `is_active = false` hoặc đổi role + tăng `session_version` thu hồi phiên cookie cũ (`401`) ở request kế tiếp.
- **M14 — Bảo mật & Tuân thủ (`AC-M14-01` .. `AC-M14-04`):**
  - `AC-M14-01` (`M14.01` Consent): Xem & thu hồi consent (`revoked`) ngay lập tức loại Lead khỏi `v_contactable_leads` / `v_worker_contactable_leads` và chặn đẩy CRM.
  - `AC-M14-02` (`M14.02` Guardian Verification): Duyệt/từ chối `guardians`; chỉ `approved` + còn hiệu lực mới cho phép xử lý tiếp thị học viên `<18`.
  - `AC-M14-03` (`M14.03` Yêu cầu dữ liệu cá nhân): Tiếp nhận, xuất JSON & ẩn danh via `anonymize_learner()` trong `data_requests`, cập nhật SLA & Audit.
  - `AC-M14-04` (`M14.04` Audit Log): Tra cứu `admin_audit_logs` & `audit_logs`; API & DB role cấm mọi lệnh `UPDATE/DELETE` trên 2 bảng log.
- **M15 — Vận hành Hệ thống (`AC-M15-01` .. `AC-M15-05`):**
  - `AC-M15-01` (`M15.01` System Health): `/system` tổng hợp Web/Admin/Worker/Latency DB; `/api/healthz` & `/readyz` public không lộ connection string hay stack trace.
  - `AC-M15-02` (`M15.02` Database): Hiển thị migration status (`check-drift` pass, 0 bảng lệch) & kiểm chứng ranh giới role DB.
  - `AC-M15-03` (`M15.03` Storage): Đối soát kết nối Cloudflare R2, số object và dung lượng ước tính.
  - `AC-M15-04` (`M15.04` Backup): Có lịch backup tự động & log diễn tập restore định kỳ khớp `E2E-15` (RPO/RTO đạt mục tiêu).
  - `AC-M15-05` (`M15.05` Error Monitoring): Mọi log lỗi hệ thống tự động redact `phone`, `email`, `otp`, `token`, `cookie` và gán `correlationId`.

---

## 4. Đặc tả Đầy đủ 15 Kịch bản Kiểm thử Đầu-Cuối (`E2E-01` – `E2E-15`)

> **Trạng thái hiện tại của toàn bộ `E2E-01..15`:** Chưa chạy tự động end-to-end đầy đủ trong WP01 (`NOT_COVERED` / chỉ mới có unit test từng phần tại Vitest).

| ID | Tên Kịch bản & Cổng | Release | Điều kiện tiên quyết | Các bước thực thi | Kết quả PASS kỳ vọng | Kiểm thử Phủ định (Negative) | Bằng chứng & Chủ trì |
|---|---|---|---|---|---|---|---|
| **E2E-01** | Tạo đề mới → AI Check → Approve → Publish → Học viên làm trên Web *(G3)* | **R1** | Tài khoản `teacher` + `super_admin` tại Admin; R2 có audio test. | 1. `teacher` vào `/exams/new` tạo đề có Đọc/Nghe.<br>2. Lưu nháp → chạy `AI-Check` → bấm `Approve`.<br>3. `super_admin` bấm `Publish`.<br>4. Học viên mở `/de-thi` & `/api/v1/exams` rồi thi thử. | Đề mới hiển thị ở cả SSR `/de-thi` & API `/api/v1/exams`; học viên làm bài & nộp chấm điểm khớp `answer_keys`. | `teacher` gọi `POST /publish` bị **`403`**; `content_reviews` ghi đủ lịch sử duyệt. | Trace Playwright + row `exam_versions` + `content_reviews`. *(QA + BE)* |
| **E2E-02** | Import JSON + Upload Audio R2 → Chạy thật bài Nghe *(G3)* | **R1** | File JSON chuẩn B1/B2 & MP3 sạch; R2 bucket CORS hợp lệ. | 1. Mở `ImportJsonModal` nạp JSON + kéo thả MP3 qua `R2AudioDropzone`.<br>2. Chờ presign + PUT R2 + `confirm-upload`.<br>3. `AI-Check` → `Approve` → `Publish` → mở bài Nghe bên Web. | `HeadObject` trên R2 tồn tại; `assets` ghi `confirmed`; `<audio>` stream qua `/api/v1/media/stream` phát đủ thời lượng; JSON không mất trường B2. | Upload file sai định dạng / > giới hạn hoặc JSON thiếu key bị **`422`/`400`** ngay ở bước Validate; xóa audio đang gắn vào `stimuli` trả **`409`**. | Network trace PUT 200 + screenshot player Web. *(FE + Infra)* |
| **E2E-03** | Học viên làm full bài → Reload giữa chừng → Submit → DB lưu kết quả *(G2B/G4)* | **R1** | PostgreSQL bật; RAM fallback tắt; 1 đề `published`. | 1. Bắt đầu thi (`/api/v1/attempts`).<br>2. Chọn 15 câu, bấm Reload (`F5`) giữa bài.<br>3. Điền tiếp và Submit. | Câu trả lời trước khi `F5` vẫn còn nguyên từ DB (`attempt_answers`); sau Submit tạo đủ `results`, `result_section_scores`, `result_item_scores`. | Khi chưa `unlock_full_solution`, response `/result` & `/exams/[slug]` **không chứa** `correctOption`/`trapExplanationVi` (ngoài preview công khai). | DB query `attempt_answers` + `results` + API payload check. *(BE + QA)* |
| **E2E-04** | Lead Gate → OTP thật → Consent chưa tích sẵn → Mở khóa & Hiện đúng ở `/leads` *(G2B/G5)* | **R1** *(mock OTP cô lập)* / **R2** *(ZNS thật)* | Đã nộp bài ở E2E-03; adapter ZNS staging/prod. | 1. Mở `LeadGateModal` — xác nhận checkbox consent mặc định **trống (`false`)**.<br>2. Nhập thông tin (bao gồm nhóm vòng đời) + tích chọn consent → gửi OTP.<br>3. Nhập đúng OTP → mở khóa giải thích.<br>4. Vào Admin `/leads`. | `learners`, `leads`, `consents`, `otp_challenges`, `lead_signals` lưu đủ; Admin `/leads` hiện SĐT dạng masked `09x****123`; bấm Mở khóa mới thấy SĐT và ghi Audit. | Submit khi bỏ trống consent hoặc nhập sai OTP bị chặn (`400`); log server **không in OTP/SĐT thô**. | Screenshot `LeadGateModal`, DB `consents` & `admin_audit_logs`. *(FE + BE + Security)* |
| **E2E-05** | CRM Sync Outbox → `apps/worker` → One Center Sandbox → ID CRM thật *(G6B)* | **R2** *(Blocked chờ G6A)* | Tài liệu + sandbox One Center; Lead có consent & verified. | 1. Bấm Sync trên `/leads` (hoặc auto enqueue).<br>2. Kiểm tra bản ghi `crm_outbox (pending)`.<br>3. `apps/worker` poll `SKIP LOCKED` đẩy sang One Center Sandbox.<br>4. Nhận webhook đối soát. | `crm_outbox.status = 'delivered'`; `crm_links` lưu **ID thật do Sandbox trả về** (0 chuỗi `OC-DEMO-*`); `crm_inbound_events` nhận webhook hợp lệ. | Payload outbox chứa SĐT thô bị DB constraint `chk_crm_outbox_payload_no_pii` từ chối; webhook sai HMAC trả **`401/403`**. | Log worker + DB `crm_outbox` + response One Center Sandbox. *(BE + Partner)* |
| **E2E-06** | Đăng nhập Google OAuth thật → Học tiếp/Xem lại kết quả trên thiết bị/trình duyệt khác *(G2B/G4)* | **R2** *(R1 nếu OAuth Staging sẵn)* | Google OAuth2/PKCE Client ID; học viên đã làm bài ở Trình duyệt A. | 1. Trình duyệt A: đăng nhập Google OAuth thật, làm & nộp 1 bài thi.<br>2. Đăng xuất/mở Trình duyệt B (hoặc server restart), đăng nhập lại cùng Google account.<br>3. Mở `/tai-khoan` và Admin `/students`. | Phiên đăng nhập gắn `learners.google_sub`; Trình duyệt B thấy nguyên lịch sử & điểm bài thi; Admin `/students` hiển thị đủ. | Gọi `GET /api/auth/google` không qua callback OAuth ở Prod **không được cấp cookie `mock-...`**. | Video chuyển trình duyệt + kiểm cookie `Set-Cookie`. *(BE + QA)* |
| **E2E-07** | Học viên đang làm `exam_version v1` trong khi Admin Publish `v2` *(G3)* | **R1** | Đề `X` đang ở `v1`, học viên đã gọi `start_attempt`. | 1. Học viên mở đề `X` (`v1`) làm được 10 câu.<br>2. Admin publish phiên bản `v2` (thay đổi câu hỏi/đáp án) lên DB.<br>3. Học viên tiếp tục làm & Submit trên phiên `v1`.<br>4. Học viên mới mở đề `X` → nhận `v2`. | Phiên đang chạy vẫn tải đề & **chấm điểm theo đáp án `v1`** (`exam_attempts.exam_version_id = v1`); học viên mới làm theo `v2`. | Không có `attempt_answers` nào bị mismatch `question_id` hay lỗi khóa ngoại khi `v1` chuyển thành `archived`. | Log 2 phiên làm bài song song `v1` vs `v2`. *(BE + DB)* |
| **E2E-08** | CMS Website cập nhật Banner / Floating Sidebar / CTA + Gỡ giá Pro *(G6B)* | **R1** | Tài khoản `super_admin` (hoặc `marketing`); Web đang chạy. | 1. Admin vào `/settings` sửa nội dung Top Bar, link Floating Bar & CTA trang chủ.<br>2. Lưu cấu hình.<br>3. Mở Web reload và kiểm tra `/tai-khoan-pro`. | Web cập nhật đúng nội dung từ DB; `FloatingSupportBar` **vẫn giữ hiệu ứng animation**; `/tai-khoan-pro` không còn giá `299.000đ`. | Nhập URL `javascript:alert(1)` trong CMS bị reject **`400`**; `teacher`/`consultant` gọi `PUT /api/v1/settings` bị **`403`**. | Ảnh before/after Web + Network response `400/403`. *(FE + QA)* |
| **E2E-09** | Đổi Gift Code đồng thời (Concurrency Race Test) *(G4)* | **R2** | 1 Gift Code `max_redemptions = 5`, `used_count = 4` (còn đúng 1 lượt). | 1. Bắn đồng thời `10` request `POST /api/v1/account/gift-code` từ `10` phiên song song.<br>2. Thử dùng lại cùng mã trên 1 học viên đã dùng thành công. | Chính xác **1 request thành công (`200`)** (`used_count = 5`, ghi 1 `gift_code_redemptions`), **9 request còn lại thất bại (`409`/`400`)**; learner dùng lại lần 2 bị chặn. | `used_count` không bao giờ vượt `max_redemptions` (`5/5`). | Kết quả K6/Vitest concurrency + query `gift_codes`. *(BE + QA)* |
| **E2E-10** | Kiểm thử Phân quyền RBAC & Chặn 403 Phía Server *(G1/G7)* | **R1** | Đủ role `super_admin`, `teacher`, `consultant` (R2 thêm `marketing`, `dpo`, `auditor`). | 1. Dùng session `teacher` gọi trực tiếp API/URL `/leads`, `reveal-phone`, `/gift-codes`, `/settings`, `POST /exams/drafts/[id]/publish`.<br>2. Dùng session `consultant` gọi `/exams/drafts`, `presign-upload`.<br>3. Khóa tài khoản từ `/staff` rồi replay cookie cũ. | Mọi truy cập chéo role đều bị server từ chối **`HTTP 403`**; session bị khóa/hạ quyền bị từ chối **`HTTP 401`**; Audit ghi lại nỗ lực hoặc hành vi thay đổi quyền. | Sidebar không hiển thị menu ngoài quyền và truy cập URL thẳng cũng hiện màn hình cấm (`403`). | Automated RBAC integration test report. *(Security + BE)* |
| **E2E-11** | Học viên `<18` tuổi thiếu xác minh Phụ huynh bị chặn tiếp thị/CRM *(G2B/G5/G7)* | **R1** *(chặn logic)* / **R2** *(duyệt UI)* | Bảng `guardians`, `leads`, `v_contactable_leads`. | 1. Học viên chọn `birthYear = 2012` (`<18`) nhưng chọn `ageGroup = 'adult'` (giả mạo).<br>2. Học viên khai đúng `<18`, gửi thông tin phụ huynh (`guardians.verification_status = 'pending'`).<br>3. Kiểm tra `/leads`, `v_contactable_leads`, thử sync CRM. | Bước 1 bị chặn validation `400`; Bước 2 lưu Lead ở trạng thái chờ phụ huynh, bị ẩn khỏi `v_contactable_leads` và **chặn đẩy CRM**. Chỉ khi `guardian` được duyệt `approved` mới cho sync. | Không có Lead `<18` nào lọt vào `crm_outbox` với `guardian.verification_status !== 'approved'`. | Test contract `lead.ts` + query `v_contactable_leads`. *(BE + Pháp chế)* |
| **E2E-12** | Thu hồi Consent & Yêu cầu Xóa/Ẩn danh Dữ liệu (`Law 91/2025/QH15`) *(G7)* | **R2** | 1 Lead/Learner có `consents` đã cấp & `crm_outbox`. | 1. Học viên/DPO thực hiện `revoke` consent tiếp thị (`M14.01`).<br>2. Kiểm tra danh sách có thể liên hệ & thử sync CRM.<br>3. Tạo & hoàn tất `data_requests` xóa/ẩn danh (`anonymize_learner()`). | Immediately after revoke: Lead biến mất khỏi `v_contactable_leads`, lệnh đẩy CRM bị chặn; sau `anonymize`: SĐT/tên biến thành giá trị ẩn danh, lịch sử điểm học thuật vẫn bảo toàn cho thống kê không định danh; `audit_logs` giữ nguyên không bị xóa. | API không cho phép xóa bản ghi `audit_logs` hay `consents` (append-only trigger giữ nguyên). | SQL snapshot before/after + DPO audit export. *(DPO + BE)* |
| **E2E-13** | Sự cố PostgreSQL ở Production — Cấm Fallback RAM *(G2B/G8)* | **R1/R2** | `NODE_ENV=production` (hoặc Production guard bật). | 1. Ngắt kết nối DB hoặc đưa DB URL lỗi.<br>2. Gọi `POST /api/v1/attempts`, `GET /api/v1/dashboard`, `GET /api/readyz`. | `/api/v1/attempts` trả **`503 Service Unavailable`** (Problem Details), **tuyệt đối KHÔNG xuất hiện header `x-shd-runtime: local-fixture`**; `/api/readyz` trả `503`; không làm crash process. | Khôi phục kết nối DB → `/api/readyz` & phòng thi hoạt động bình thường trở lại ngay. | Log HTTP 503 + verification absence of RAM store header. *(BE + SRE)* |
| **E2E-14** | CRM Đối tác Timeout / Lỗi 500 → Retry Backoff → Dead Letter Queue không trùng *(G6B)* | **R2** | `apps/worker` kết nối Mock/Faulty CRM endpoint trả 504/500. | 1. Đưa 1 Lead vào `crm_outbox`.<br>2. Bật chế độ CRM trả HTTP `503` cho 3 lần liên tiếp.<br>3. Chuyển CRM về `200 OK` rồi bấm **Manual Retry** từ `/crm?tab=dead-letter`. | Worker tăng `retry_count` đúng theo backoff; sang ngưỡng tối đa đưa vào `dead_letter` + hiện cảnh báo; khi Retry thành công gửi cùng `idempotency_key` → CRM chỉ có đúng **1 Lead** (không trùng). | Không mất sự kiện trong `crm_outbox` và worker không bị deadlock dù chạy song song 2 instance. | Worker logs + bảng `crm_outbox` & `idempotency_keys`. *(BE + Worker)* |
| **E2E-15** | Diễn tập Backup & Restore Toàn hệ thống (`DB + Cloudflare R2`) *(G8)* | **R2** | Bản snapshot DB (`pg_dump`/Neon branch) & danh sách R2 audio/media test. | 1. Ghi nhận số dòng benchmark (`exams`, `leads`, `results`, `assets`).<br>2. Thực hiện restore snapshot sang database/environment staging sạch & kiểm tra ánh xạ key R2.<br>3. Chạy smoke test đăng nhập, làm bài, chấm điểm, giải mã PII & nghe audio. | Khôi phục 100% số dòng & khóa ngoại; giải mã SĐT thành công bằng `PII_ENCRYPTION_KEY`; phát Audio R2 thông suốt; thời gian thực hiện (RTO) nằm trong ngưỡng cam kết. | Bản backup bị thiếu/sai `PII_ENCRYPTION_KEY` phải bị phát hiện ngay trong báo cáo diễn tập. | Biên bản Restore Drill + checksum verification log. *(DBA + SRE)* |

---

## 5. Bộ Kiểm thử Hồi quy Bảo vệ Phòng thi Đóng băng (Mandatory Freeze Guard)

Bất kỳ Work Package nào trong `FND` hoặc `R1/R2` đụng vào `apps/web`, `packages/contracts`, `packages/core` hoặc `packages/db` bắt buộc phải pass đủ `5` chốt sau trước khi merge:
1. `git diff --name-only` xác nhận **KHÔNG chỉnh sửa trái phép** UI/CSS của `ExamWorkspace.tsx`, `ReadingPassagePane.tsx`, `ListeningAudioPane.tsx`, `DiktatWorkspace.tsx`, `QuestionRenderer.tsx`, `ExamBottomPagination.tsx`.
2. `pnpm check:deps` (`depcruise`): `0` vi phạm phụ thuộc giữa `apps/admin`, `apps/web`, `apps/worker` và `packages/*`.
3. `pnpm typecheck && pnpm lint && pnpm test`: 100% pass (báo cáo rõ số integration tests nếu chạy kèm test DB).
4. `osd-exam-integration.test.tsx`, `goethe-b1-integration.test.tsx`, `diktat-packages.test.ts`: 100% pass.
5. Smoke test trực tiếp trên trình duyệt (ở R1/G3/G8): học viên mở được đề Đọc, đề Nghe (play audio mượt), Diktat và Submit chấm điểm thành công.
