# Báo cáo Triển khai `P2-01` — Role-Based Dashboard Foundation, Khắc phục 6 Lỗi UI Phase 1 & Thiết kế `P2-DB-VIEWS`

- **Mốc Commit Baseline Phase 1 (Local Commit độc lập, chưa `git push`):** `3af60d2d2eb2e82dee737cf251d12aedff5fb926` (`feat(admin): complete SHD Learning Intelligence Phase 1 executive overview, SVG charts and closeout docs`).
- **Trạng thái hiện tại của `P2-01`:** Giữ toàn bộ thay đổi ở **working tree (chưa commit, chưa push)** để Product Owner trực tiếp nghiệm thu. **Chưa triển khai `P2-02` → `P2-07`**, chưa tạo/chạy Migration `0044` (chỉ xuất bản tài liệu thiết kế [P2_DB_VIEWS_SECURITY_DESIGN.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_DB_VIEWS_SECURITY_DESIGN.md)).
- **Trạng thái nghiệm thu kỹ thuật:** Đạt yêu cầu kỹ thuật **P2-01 Investment Demo Technical Acceptance** *(chưa đánh dấu `UAT Passed` hay `Production Ready`)*.

---

## 1. Kiểm soát Phạm vi & Bất biến Bắt buộc

| Hạng mục kiểm soát | Kết quả thực tế |
| :--- | :--- |
| Thay đổi ngoài phạm vi (`apps/web/**`, `packages/**`, `packages/db/drizzle/*`) | **0 tệp** (`git diff --name-only -- apps/web packages` rỗng 100%) |
| Bảo toàn 7 tệp UI phòng thi đóng băng (`exam-ui-freeze-guard.test.ts`) | **9/9 PASS** |
| Parity dữ liệu Seed & Schema Neon (`verify-seed.mjs` + `check-drift.mjs`) | **31 exams, 1678 questions, 1678 answer keys** · `52/52` bảng · `11/11` views · `INV-34 PASS` · `INV-40 PASS` |
| Dữ liệu lịch sử Neon DB (gồm `5` lượt nộp thiếu `results`) | **Nguyên vẹn 100%** (không sửa, xóa hay chấm lại) |
| Thư viện biểu đồ npm mới | **0** (100% Native SVG nội bộ) |

---

## 2. Khắc phục Dứt điểm 6 Lỗi UI Phase 1

| # | Vấn đề ở Phase 1 | Cách xử lý đã triển khai & Kiểm chứng thực tế |
| :---: | :--- | :--- |
| **1** | Sidebar hiển thị chữ viết tắt avatar bị `N(` với `"Nguyễn Quản Trị (Admin)"` | Chuẩn hóa `getNameInitials` trong [InitialsAvatar.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/InitialsAvatar.tsx) để loại bỏ phần chú thích trong ngoặc `(...)` trước khi lấy ký tự đầu, đồng thời thay hàm cục bộ trong [AdminShell.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/AdminShell.tsx) bằng `<InitialsAvatar size="sm" />`. Kết quả DOM thực tế cho 5 tài khoản: `NT` (`admin`), `TV` (`teacher`), `LS` (`advisor`), `PL` (`dpo`), `ĐB` (`auditor`). |
| **2** | Thẻ KPI 1 dòng vs 2 dòng bị lệch đường chân chữ số | Thêm `min-h-[2.25rem]` và `line-clamp-2 leading-[1.125rem]` cho vùng tiêu đề thẻ trong [ExecutiveKpiCard.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/ExecutiveKpiCard.tsx). Đo Playwright thực tế `valueTops`: cả `6/6` thẻ `admin`/`auditor` và `4/4` thẻ `teacher`/`advisor`/`dpo` cùng ở tọa độ `387px` (`maxTopSpread = 0px`). |
| **3** | Pill `4 đầu việc` và nhãn CRM `Not Configured` bị gãy 2 dòng | Gắn `shrink-0 whitespace-nowrap` cho pill đếm đầu việc trong [DashboardActionCenterCard.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/DashboardActionCenterCard.tsx), inline pill số lượng cùng tiêu đề công việc, và đổi nhãn các ô `Trạng thái hệ thống` trong [AdminOverviewWorkspace.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/AdminOverviewWorkspace.tsx) sang tiếng Việt đồng bộ (`Đã kết nối`, `Chưa cấu hình`, `Đã cấu hình`, `Chưa kết nối` với `shrink-0 whitespace-nowrap`). Chiều cao đo DOM thực tế: `20px` (1 dòng gọn). |
| **4** | Nhãn `54/65 có dữ liệu Phase 1–2` dễ hiểu nhầm là trạng thái hiện tại | Đổi thành **`40 khả dụng đầy đủ · 14 có dữ liệu một phần`** trên khối `Mức độ sẵn sàng dữ liệu (65 chỉ số)` kèm badge nguồn **`Snapshot kiểm toán · 05038cd`**. |
| **5** | `teacher` / `advisor` / `dpo` nhìn thấy khối hạ tầng kỹ thuật (`Mức độ sẵn sàng dữ liệu` & `Trạng thái hệ thống`) | Khoanh vùng 2 khối hạ tầng kỹ thuật vào riêng [AdminOverviewWorkspace.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/AdminOverviewWorkspace.tsx) (`admin` & `auditor`). Đã kiểm chứng trên DOM thực tế: `hasDataReadiness = false` và `hasSystemStatus = false` với `teacher`, `advisor`, `dpo`. |
| **6** | Số liệu `22 bài học chưa gắn liên kết asset` vs `32 bài xuất bản` gây hiểu nhầm | Sửa câu chi tiết trong [kpi-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/kpi-service.ts) thành **`22 bài học âm thanh chưa gắn liên kết tài nguyên (trên tổng 32 bài xuất bản)`** (khớp 11 Diktat + 2 Hören + 9 Sprechen = 22 trên tổng 32 bài). |

---

## 3. Kiến trúc 5 Trung tâm theo Vai trò & Mở rộng Shared SVG Charts

### 3.1. Shared SVG Charts (`apps/admin/components/ui/charts/`)
- Tạo [chart-utils.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/chart-utils.ts) dùng chung `ChartValueFormat = 'integer' | 'percent' | 'decimal'`, hàm `formatChartValue`, `formatChartValueWithUnit` và `computeChartTicks`.
- Mở rộng `valueFormat?: ChartValueFormat` (mặc định `'integer'`, giữ 100% hành vi Phase 1) cho [TrendComparisonChart.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/TrendComparisonChart.tsx), [DistributionBarChart.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/DistributionBarChart.tsx) (mẫu số mặc định `100` khi `percent`) và [Sparkline.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/Sparkline.tsx).
- Xây dựng mới [ScoreHistogramChart.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/ScoreHistogramChart.tsx) kèm hàm chuẩn hóa liên tục không hở biên/trùng lặp (`[0, 20]`, `(20, 40]`, `(40, 60]`, `(60, 80]`, `(80, 100]` — nhãn `0–20%`, `>20–40%`, `>40–60%`, `>60–80%`, `>80–100%`) tại [dashboard-analytics.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/dashboard-analytics.ts), hỗ trợ đủ 4 trạng thái (`loading`, `empty`, `error`, `insufficient_data` kèm nhãn cảnh báo cỡ mẫu nhỏ `< 5` lượt), bàn phím `Tab/Focus/Escape` và xuất qua [charts/index.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/index.ts) + [ui/index.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/index.ts).

### 3.2. Phân tách 5 Vai trò Thực tế (API & UI)

| Vai trò | Tiêu đề Trung tâm & Tab được phép | Dữ liệu thật hiển thị | Kiểm soát RBAC / Zero-PII |
| :--- | :--- | :--- | :--- |
| **`admin`** | **Trung tâm điều hành** (`7` tab) | 6 KPI điều hành, Xu hướng theo ngày GMT+7, Donut chứng chỉ, Phễu Unique Cohort S1–S4 + 6 chỉ số Consent, Action Center 4 đầu việc, Data Readiness & System Status | Đầy đủ theo quyền `admin` |
| **`teacher`** | **Trung tâm học thuật** (`4` tab: `Tổng quan`, `Hành vi học`, `Học thuật`, `Học liệu`) | 4 KPI học thuật (`Đề chờ kiểm duyệt: 2`, `Bài học xuất bản: 32`, `Lượt thi đã chấm: 2` + cảnh báo đối soát `5`, `Học liệu cần rà soát: 139`), Điểm TB theo kỹ năng (`Hören 0%`, `Lesen 1,7%`), Histogram 5 dải điểm (`0–20%: 2`, cảnh báo mẫu `< 5`), Donut hiển thị rõ `31 đề thi · 32 bài học` (tổng `63` đơn vị xuất bản), Top 3 câu hay sai nhất & Hàng đợi học thuật | API trả **`conversion: null`**, `advisorWorkspace: null`, `dpoWorkspace: null`; 0 PII/Lead keys; ẩn tab `Tăng trưởng` & 2 khối hạ tầng |
| **`advisor`** | **Trung tâm tư vấn** (`3` tab: `Tổng quan`, `Học viên`, `Tăng trưởng`) | 4 KPI tư vấn (`Lead mới: 1`, `Hot Lead: 0`, `Lead đủ ĐK tư vấn: 0/1`, `Hồ sơ cần bổ sung: 1`), Phân tầng `Hot/Warm/Nurture`, 5 nhóm vòng đời (`unclassified: 1`), Phễu Unique Cohort + trạng thái `One Center CRM: Chưa kết nối`, Donut mục tiêu học (`1` hồ sơ hoạt động), Hàng đợi tư vấn 3 đầu việc | API trả **`teacherWorkspace: null`**, `dpoWorkspace: null`, `draftPipeline: null`; ẩn bài thi thiếu điểm & khối hạ tầng |
| **`dpo`** | **Trung tâm giám sát tuân thủ** (`4` tab: `Tổng quan`, `Học viên`, `Tăng trưởng`, `Vận hành`) | 4 KPI tuân thủ (`Hồ sơ Lead: 1`, `Consent tư vấn: 0` vs `Học tập: 1`, `Chờ PH <18: 0`, `Opt-out & Yêu cầu dữ liệu: 0`), Bảng 6 chỉ số Consent & PH `<18`, Action Center 3 hạng mục tuân thủ | API trả **`teacherWorkspace: null`**; ẩn khối đề thi/audio & 2 khối hạ tầng; ghi chú: API hiện vẫn cấp `advisorWorkspace` do role `dpo` giữ quyền `leads:read`, UI chỉ render không gian DPO |
| **`auditor`** | **Trung tâm điều hành · Giám sát** (`7` tab) | Toàn bộ góc nhìn điều hành + Data Readiness & System Status ở **chế độ chỉ đọc** (`Chế độ kiểm toán chỉ đọc`) | Không hiển thị nút CTA ghi dữ liệu màu `#DA2527` trên header |

---

## 4. Đối soát Parity Dữ liệu Thật (`SQL shd_staff_api → API → UI`)

Toàn bộ các truy vấn mới của `P2-01` đã chạy kiểm chứng trực tiếp trên Neon PostgreSQL trong giao dịch `BEGIN; SET LOCAL ROLE shd_staff_api; ... ROLLBACK;` (**8/8 PASS, 0 lỗi `42501`**):

| Chỉ số / Truy vấn | Kết quả SQL (`shd_staff_api`) | Payload `/api/v1/dashboard?range=all` | Hiển thị trên UI thực tế (Playwright) |
| :--- | :---: | :---: | :--- |
| Lượt thi / Đã nộp / Đã chấm | `9` / `7` / `2` | `9` / `7` / `2` | `9` / `7` / `2` + `Cần đối soát 5 lượt` (`admin`, `teacher`, `auditor`) |
| Đề đã xuất bản / Bài học xuất bản | `31` / `32` | `31` / `32` | `31` đề (`31/47` lộ trình) · `32` bài học (`63` đơn vị xuất bản trên Donut của `teacher`) |
| Bản nháp đề thi chờ xử lý | `2` | `2` | `2` (`1` nháp + `1` chờ GV duyệt, `2` quá 48h) |
| Bài học âm thanh chưa gắn liên kết tài nguyên | `22` | `22` | `22/32 bài âm thanh thiếu tài nguyên` (`teacher` + `admin` Action Center) |
| Điểm trung bình theo kỹ năng (`result_section_scores`) | `Hören`: `0.0%` (`4` phần), `Lesen`: `1.7%` (`10` phần) | Khớp `0.0%` / `1.7%` | `Hören: 0% · 4 phần thi · Mẫu nhỏ (<5)` · `Lesen: 1,7% · 10 phần thi` (`teacher`) |
| Phân bố điểm 5 dải (`results`) | `0–20%`: `2`; các dải còn lại `0` | `[2, 0, 0, 0, 0]` | Cột `0–20%` = `2` + cảnh báo `Cỡ mẫu nhỏ (2 lượt < 5) — chỉ mang tính tham khảo` (`teacher`) |
| Lead thật / Đủ ĐK / Hồ sơ chưa đủ thông tin (`v_staff_learners`) | `1` Lead (`warm`, `unclassified`) · `0` đủ ĐK · `1` hồ sơ active thiếu mục tiêu (`3` đã ẩn danh) | Khớp `1` Lead · `0` đủ ĐK · `1` thiếu mục tiêu | `Lead mới: 1` · `Warm Lead: 1/1` · `Chưa phân nhóm vòng đời: 1/1` · `Hồ sơ cần bổ sung: 1` (`advisor`) |

---

## 5. Kết quả Kiểm định & Bằng chứng Ảnh chụp Thực tế

### 5.1. Cổng Kiểm định Tự động (sau chỉnh sửa cuối cùng)
- `git diff --name-only -- apps/web packages` → **rỗng (0 tệp)**
- `pnpm check:deps` → **PASS** (`151 modules, 290 dependencies`)
- `pnpm check:secrets` → **PASS** (`740 tracked files scanned`, 0 vi phạm)
- `pnpm lint` → **PASS** (0 lỗi)
- `pnpm typecheck` → **PASS** (`tsc -b`, `@shd/web`, `@shd/admin`)
- `pnpm test` → **44 file passed | 1 file skipped (45)** · **266 tests passed | 2 tests skipped (268)**
  - Bao gồm [p2-01-role-dashboards.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/p2-01-role-dashboards.test.tsx) (**`5/5 PASS`** — gồm biên thập phân liên tục `0`, `20`, `20.5`, `40.1`, `60`, `80`, `80.5`, `100`, Donut `31 đề thi · 32 bài học`, zero Lead/PII cho `teacher` và chặn **`403 Forbidden` cho `auditor` trên toàn bộ `11` API ghi dữ liệu** `POST/PUT/PATCH/DELETE`), [phase01-learning-intelligence.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/phase01-learning-intelligence.test.tsx) (`4/4 PASS`), [wp05-kpi-dashboard.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/wp05-kpi-dashboard.test.tsx) (`4/4 PASS`), [navigation-shell-ui.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/navigation-shell-ui.test.tsx) (`8/8 PASS`), và `exam-ui-freeze-guard.test.ts` (**`9/9 PASS`**).
  - Bộ script tái chạy dài hạn được lưu chính thức tại [verify-p2-01-rbac-parity.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/verify-p2-01-rbac-parity.mjs) (không hard-code secret hay PII).
  - 2 test skipped ở [database.integration.test.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/packages/db/tests/integration/database.integration.test.ts) do không bật cờ `SHD_RUN_DB_INTEGRATION=1` và `TEST_DATABASE_URL` trong unit test run thông thường.
- `pnpm --filter @shd/admin build` → **PASS** (Exit 0, sau micro-polish; lưu ý trên Windows chạy ngoài sandbox do cơ chế tạo thư mục `.next` trong sandbox gặp `EPERM`).
- `pnpm --filter @shd/web build` → **PASS** (Exit 0, sau khi xác nhận `0` thay đổi trong `apps/web` và `packages`).
- `node scripts/verify-seed.mjs` & `node scripts/check-drift.mjs` → **PASS** (`31/1678/1678`, `52/52` bảng, `11/11` views, `INV-34 PASS`, `INV-40 PASS`).

### 5.2. Runtime Smoke & Playwright Thực tế (`next start` · Neon DB · `SHD_RUNTIME_STAGE=demo`)
- Chưa đăng nhập gọi `/api/v1/dashboard?range=all` → **`401 Unauthorized`**.
- Cả **5 vai trò** (`admin`, `teacher`, `advisor`, `dpo`, `auditor`) đăng nhập thật qua UI `/login`, điều hướng `/`, gọi `/api/v1/dashboard?range=all` trả **`200 OK`**, **`0` console errors**, **`0` page errors**, **`0` failed HTTP responses**, **`0px` tràn ngang (`overflowX = 0`)**.
- Mở và đóng bằng phím `Escape` hộp thoại đối soát `MissingResultsDrawer` ở phiên `teacher` hoạt động sạch, chứa **0** địa chỉ email/PII (`containsZeroEmailAt = true`).

### 5.3. Bộ Ảnh chụp Màn hình Thực tế (lưu ngoài git)

- `admin` Desktop `1366×768`: `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-01-screenshots\p2-01-admin-1366x768.png` (`scrollWidth = 1366`)
- `admin` Desktop `1440×900`: `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-01-screenshots\p2-01-admin-1440x900.png` (`scrollWidth = 1440`)
- `admin` Desktop `1920×1080`: `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-01-screenshots\p2-01-admin-1920x1080.png` (`scrollWidth = 1920`)
- `admin` Tablet `768×1024`: `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-01-screenshots\p2-01-admin-768x1024.png` (`scrollWidth = 768`)
- `admin` Mobile `390×844`: `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-01-screenshots\p2-01-admin-390x844.png` (`scrollWidth = 390`)
- `teacher` (`Trung tâm học thuật`) `1366×768`: `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-01-screenshots\p2-01-teacher-1366x768.png`
- `teacher` tab `Học thuật` `1366×768`: `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-01-screenshots\p2-01-teacher-academic-1366x768.png`
- `advisor` (`Trung tâm tư vấn`) `1366×768`: `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-01-screenshots\p2-01-advisor-1366x768.png`
- `dpo` (`Trung tâm giám sát tuân thủ`) `1366×768`: `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-01-screenshots\p2-01-dpo-1366x768.png`
- `auditor` (`Trung tâm điều hành · Giám sát`) `1366×768`: `C:\Users\Editer SHB\.gemini\antigravity\brain\80235b60-8480-4532-87dd-8c78b2b5ba72\p2-01-screenshots\p2-01-auditor-1366x768.png`

---

## 6. Danh sách Tệp Tác động & Đề xuất Tiếp theo

- **Sửa đổi (`15` tệp trong `apps/admin/**`):** [AdminShell.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/AdminShell.tsx), [DashboardClient.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/DashboardClient.tsx), [DashboardPreviewTabs.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/DashboardPreviewTabs.tsx), [ExecutiveKpiCard.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/ExecutiveKpiCard.tsx), [InitialsAvatar.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/InitialsAvatar.tsx), [DistributionBarChart.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/DistributionBarChart.tsx), [Sparkline.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/Sparkline.tsx), [TrendComparisonChart.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/TrendComparisonChart.tsx), [charts/index.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/index.ts), [ui/index.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/index.ts), [dashboard-analytics.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/dashboard-analytics.ts), [kpi-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/kpi-service.ts), [navigation-shell-ui.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/navigation-shell-ui.test.tsx), [phase01-learning-intelligence.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/phase01-learning-intelligence.test.tsx), [wp05-kpi-dashboard.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/wp05-kpi-dashboard.test.tsx).
- **Tạo mới (`11` tệp):** [AdminOverviewWorkspace.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/AdminOverviewWorkspace.tsx), [TeacherAcademicWorkspace.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/TeacherAcademicWorkspace.tsx), [AdvisorConsultingWorkspace.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/AdvisorConsultingWorkspace.tsx), [DpoComplianceWorkspace.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/DpoComplianceWorkspace.tsx), [DashboardActionCenterCard.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/DashboardActionCenterCard.tsx), [chart-utils.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/chart-utils.ts), [ScoreHistogramChart.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/ui/charts/ScoreHistogramChart.tsx), [p2-01-role-dashboards.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/p2-01-role-dashboards.test.tsx), [verify-p2-01-rbac-parity.mjs](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/scripts/verify-p2-01-rbac-parity.mjs), [P2_DB_VIEWS_SECURITY_DESIGN.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_DB_VIEWS_SECURITY_DESIGN.md), [P2_01_IMPLEMENTATION_REPORT.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_01_IMPLEMENTATION_REPORT.md).
- **Lệnh mở xem cục bộ cho Product Owner (KHÔNG tự mở trình duyệt / không thay đổi DB):**
  - Chạy `pnpm --filter @shd/admin start` (sau khi vừa build xong) và truy cập `http://localhost:3001/login` với các tài khoản Demo seed (`admin@shd.edu.vn`, `teacher@shd.edu.vn`, `advisor@shd.edu.vn`, `dpo@shd.edu.vn`, `auditor@shd.edu.vn` / mật khẩu mặc định từ `.env` hoặc `SEED_STAFF_DEFAULT_PASSWORD`).
- **Bước tiếp theo đề xuất sau khi PO duyệt `P2-01`:**
  1. Phê duyệt và commit cục bộ `P2-01`.
  2. Phê duyệt triển khai Migration `0044` theo [P2_DB_VIEWS_SECURITY_DESIGN.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/P2_DB_VIEWS_SECURITY_DESIGN.md) (`P2-DB-VIEWS`).
  3. Kích hoạt triển khai tuần tự **`P2-03` → `P2-04` → `P2-05` → `P2-02` → `P2-06` → `P2-07`**.
