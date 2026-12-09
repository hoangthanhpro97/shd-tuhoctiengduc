# SHD Learning Intelligence Dashboard — Đặc tả Sản phẩm & Kiến trúc Tổng thể (`M01`)

- **Phạm vi tài liệu:** Thiết kế sản phẩm & kiến trúc cho bản nâng cấp phân hệ `M01` (`/` trên `@shd/admin`) thành **SHD Learning Intelligence Dashboard** — chỉ thiết kế, không chỉnh sửa mã nguồn hay schema DB.
- **Mốc mã nguồn tham chiếu:** `05038cda47d6d164b15fd95b312e9843206f54a6` (`main`, sau `QH-01`, `QH-02` migration `0043`, khôi phục `apps/web` `6380fef`, `QH-04` và `QH-04B`).
- **Tài liệu chuẩn bắt buộc bảo toàn:**
  - [KPI_DEFINITION_MATRIX.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/KPI_DEFINITION_MATRIX.md) (`QH-01`: Unique Cohort Funnel, 6 chỉ số Consent độc lập, CRM `N/A`, không hạ cấp CEFR)
  - [SECURITY_DEPENDENCY_AUDIT.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/SECURITY_DEPENDENCY_AUDIT.md) (`QH-02`: cô lập Demo vs Production, `INV-34` & `INV-40`, zero-PII cho `teacher`)
  - [MASTER_SITEMAP.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/MASTER_SITEMAP.md), [PERMISSION_MATRIX.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/PERMISSION_MATRIX.md), [FUNCTION_MATRIX.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/FUNCTION_MATRIX.md)

---

## 1. Tầm nhìn Sản phẩm: 4 Trụ cột · 6 Câu hỏi Điều hành Cốt lõi

Nâng cấp trang Dashboard `/` (`M01`) từ một màn hình liệt kê số liệu tổng hợp thành trung tâm **SHD Learning Intelligence** phục vụ Ban Giám đốc, Giảng viên và Tư vấn viên dựa trên **4 trụ cột phân tích**:

| Trụ cột | Bản chất phân tích | Câu hỏi điều hành cốt lõi cần trả lời |
| :--- | :--- | :--- |
| **1. Learner Intelligence** | Ai đang học, họ quay lại ra sao, mục tiêu là gì | (Q1) Có bao nhiêu người học thật sự đang hoạt động (DAU/WAU/MAU) và nhóm độ tuổi/mục tiêu nào chiếm tỷ trọng chính? |
| **2. Academic Intelligence** | Họ học và làm bài thế nào, yếu kỹ năng/Teil nào | (Q2) Học viên đang mạnh/yếu ở chuẩn khảo thí (`ÖSD`, `Goethe`, `TELC`), kỹ năng (`Lesen`, `Hören`, ...) và dạng bài nào; có bài nộp kẹt hoặc câu hỏi sai bất thường không? <br>(Q3) Kho 47 đề & học liệu 7 chế độ đang tiến độ ra sao, nội dung nào bị bỏ dở hoặc tồn đọng duyệt? |
| **3. Growth Intelligence** | Hành trình từ học thử → Lead → Consent → Tư vấn CRM | (Q4) Tỷ lệ chuyển đổi theo từng **Người học duy nhất** từ lúc bắt đầu thi → nộp bài → để lại định danh → đủ điều kiện pháp lý (`shd_career` + phụ huynh `<18`) là bao nhiêu? <br>(Q5) Lead phân bố thế nào qua **5 nhóm vòng đời Proposal v3.0** (`seed_under18`, `ausbildung_ready`, `university_18b`, `skilled_worker_18b`, `general_referral`) và tỷ lệ mất/thu hồi consent ra sao? |
| **4. Operational Intelligence** | Nền tảng có sạch, an toàn và sẵn sàng vận hành không | (Q6) Hệ thống DB Neon, Cloudflare R2, luồng kiểm duyệt đề 4 bước, giới hạn mở khóa SĐT (`rate-limit`) và cầu nối One Center CRM (khi tích hợp) có đang ổn định với **0 sự cố bảo mật/pháp lý**? |

---

## 2. Kiến trúc Điều hướng 7 Khu vực (Bảo toàn 15 Phân hệ Master Sitemap)

Dashboard nâng cấp **không tạo thêm mục mới trên Sidebar**, không phá vỡ 15 phân hệ R1/R2 đã duyệt, mà tổ chức không gian bên trong tuyến `/` (`M01`) theo **mô hình 1 màn hình mặc định gọn + 6 tab phân tích chuyên sâu**:

1. **`01. Executive Overview` (`/?tab=overview`, mặc định):** Gọn trong ~1.5–2 màn hình cuộn Desktop. Gồm 1 thanh tiêu đề + bộ lọc toàn cục, Action Center ưu tiên, Dải KPI chiến lược có **Period Comparison**, Xu hướng học & Lead theo thời gian, Phễu tóm tắt + Smart Insights (khi đủ ngưỡng mẫu).
2. **`02. Learner Analytics` (`/?tab=learners`):** Tổng học viên định danh, khách truy cập, tăng trưởng người học mới, DAU/WAU/MAU, Retention D1/D7/D30 (Phase 3+), cơ cấu độ tuổi (`<18` vs người lớn), mục tiêu học & trình độ mục tiêu, học viên quay lại làm nhiều đề.
3. **`03. Learning Engagement` (`/?tab=engagement`):** Mức độ sử dụng 7 chế độ học (`Online Test`, `Hören`, `Lesen`, `Schreiben`, `Sprechen`, `Diktat`, `Shadowing`), thời lượng làm bài, thời gian dừng từng câu, lượt phát & hoàn thành Audio, heatmap khung giờ học (`Asia/Ho_Chi_Minh`), tỷ lệ bỏ dở bài thi và mở khóa đáp án.
4. **`04. Academic Analytics` (`/?tab=academic`):** Phân bố điểm thang 100 (`Full Test` tách riêng `Skill-only`), xu hướng tỷ lệ đạt chuẩn, kết quả trung thực theo chuẩn thi (tuyệt đối không hạ cấp CEFR), bản đồ điểm yếu theo `Kỹ năng → Teil`, xu hướng cải thiện khi làm lại và **báo cáo con Top câu hỏi hay sai nhất** (được đẩy từ trang chủ vào đây để giảm tải màn hình đầu, giữ nguyên huy hiệu `Mẫu nhỏ (<5)`).
5. **`05. Content Intelligence` (`/?tab=content`):** Sức khỏe kho 47 đề mục tiêu, quy trình 4 bước (`draft` → `ai_checked` → `teacher_approved` → `published`), cảnh báo bản nháp tồn đọng `> 48h`, kho bài học (`32` bài hiện tại), nội dung chưa có lượt dùng, đề thi có tỷ lệ bỏ dở cao, kiểm kê tài nguyên Audio R2 & file mồ côi.
6. **`06. Growth Analytics` (`/?tab=growth`):** Phễu chuyển đổi `Unique Cohort Funnel` (S1→S5), phân rã **6 chỉ số Consent & Phụ huynh `<18` độc lập**, phân bố **5 nhóm vòng đời Lead** & phân tầng `Hot/Warm/Nurture`, lịch sử `lead_signals`, tỷ lệ thu hồi consent/opt-out, hiệu quả CTA/Banner (Phase 3+) và khu vực minh bạch trạng thái `Chờ tích hợp R2` cho One Center CRM (`M09`) & GA4/UTM (`M12`).
7. **`07. System Operations` (`/?tab=operations`):** Trạng thái kết nối thật (Neon PostgreSQL latency, Cloudflare R2 config, One Center CRM readiness, GA4 readiness), dải kiểm soát cô lập `Demo vs Production`, hàng đợi `crm_outbox`, thống kê bảo mật mở khóa SĐT & `429` rate-limit, kiểm kê dung lượng R2, `data_requests`, Gift Code Demo R1 và phiên nhân sự hoạt động.

> [!NOTE]
> **Quy tắc hiển thị tab theo RBAC:** Hệ thống không chỉ ẩn khung rỗng; API `/api/v1/dashboard` và thanh tab tự động chỉ cấp **các tab hợp lệ với vai trò** (chi tiết xem [ROLE_BASED_DASHBOARD.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/ROLE_BASED_DASHBOARD.md)):
> - `admin` & `auditor`: toàn bộ 7 tab (riêng `auditor` ở chế độ chỉ đọc, không hiện nút thao tác đột biến).
> - `teacher`: chỉ 4 tab (`Executive Overview`, `Academic Analytics`, `Content Intelligence`, `Learning Engagement` ẩn mọi trường định danh/PII). Tab `Growth Analytics` bị ẩn khỏi UI và bị strip khỏi API payload (`conversion: null`).
> - `advisor`: 3 tab trọng tâm (`Executive Overview`, `Growth Analytics`, `Learner Analytics` tập trung hồ sơ tư vấn & xác thực SĐT) + khối tóm tắt nhu cầu thi để gọi tư vấn (không hiển thị tab `Content Intelligence` / quản trị `System Operations`).
> - `dpo`: 4 tab trọng tâm (`Executive Overview`, `Growth Analytics` tập trung Consent/Phụ huynh `<18`/Opt-out, `Learner Analytics` trạng thái `anonymized` & xác minh `<18`, `System Operations` tập trung `data_requests` & audit truy cập PII).

---

## 3. Ngôn ngữ Thẩm mỹ & Tiêu chuẩn Trực quan hóa (Minimal Enterprise Analytics)

Kế thừa nghiêm ngặt chuẩn **QH-04B (`Linear Shell + Stripe Dashboard + Directus/HubSpot`)** kết hợp chuẩn phân tích của **Stripe Dashboard, Amplitude, Mixpanel và Moodle Analytics**:

### 3.1. Kỷ luật Màu sắc & Kiểu chữ 90 / 8 / 2
- **90% Bề mặt sạch:** Nền nội dung `#FFFFFF`, nền phụ/header bảng `#FAFAFA`, đường kẻ hairline `1px solid #E5E7EB`, bo góc `rounded-lg` (`8px`), **0 `shadow-md`/`shadow-lg`**, không lồng thẻ nhiều lớp.
- **8% Chữ & Phân cấp (Font `Montserrat`):** Tiêu đề `#111827`, thân bài `#374151`, nhãn phụ `#6B7280`. Bắt buộc gắn lớp **`tabular-nums`** trên 100% KPI số, phần trăm, delta so sánh kỳ, trục biểu đồ và bảng số liệu.
- **2% Điểm nhấn SHD `#DA2527`:** Chỉ dùng cho **duy nhất 1 nút CTA chính/mỗi ngữ cảnh**, đường active tab/chart series chính và cảnh báo khẩn cấp (`critical`).
- **Bảng màu dữ liệu có kiểm soát (tối đa 4 sắc thái trong 1 biểu đồ):**
  - Chuỗi chính / mục tiêu đạt: `#DA2527` (SHD Red) hoặc `#111827` (Slate 900)
  - Chuỗi so sánh kỳ trước / đường nền: `#9CA3AF` (nét đứt `strokeDasharray="4 4"`)
  - Tích cực / Đạt chuẩn / Đã xác minh: `#059669` (`emerald-600`)
  - Cảnh báo / Chờ xử lý / Mẫu nhỏ: `#D97706` (`amber-600`)
  - Trung tính / Thiếu dữ liệu / `N/A`: `#CBD5E1` / `#6B7280`
- **Thuần tiếng Việt nghiệp vụ:** Tuyệt đối **không hiển thị** tên bảng/cột DB (`exam_attempts`, `v_staff_learners`, `admin_demo_leads`, `crm_outbox`, `learning_events`), mã kỹ thuật (`M01`–`M15`, `INV-34`) hay tên hàm trong giao diện người dùng cuối.

### 3.2. Lựa chọn Thư viện Biểu đồ (Chart Technology Decision)

**Kiểm tra hiện trạng gói `@shd/admin`:** `apps/admin/package.json` hiện chỉ dùng `next ^15.1.0` (`15.5.29`), `react ^19.0.0`, `lucide-react ^0.468.0`, `tailwindcss ^3.4.17`, `zod ^4.6.7`; **chưa cài bất kỳ thư viện biểu đồ nào**.

**Quyết định kiến trúc: Tự xây bộ Shared SVG Analytics Primitives nội bộ (`apps/admin/components/ui/charts/`) bằng React 19 + TypeScript + Tailwind CSS (0 thư viện ngoài nặng cho Phase 1–5).**

| Tiêu chí đánh giá | Giải pháp 1: Native React 19 SVG Charts (Đề xuất) | Giải pháp 2: Cài `recharts` / `chart.js` |
| :--- | :--- | :--- |
| **Tương thích React 19 + Next 15 App Router** | 100% tương thích, zero peer-dependency warnings trên `pnpm` (`React 19`). | `recharts` v2 thường vướng peer-dep với React 19 (`react-is`), tăng rủi ro lỗi build hoặc client-only wrapper. |
| **Hiệu năng Bundle & SSR/Vitest** | `< 8 KB` gzip cho toàn bộ 6 loại chart; render đồng bộ bằng `renderToStaticMarkup` trong Vitest không cần DOM/ResizeObserver mock. | Thêm `80–200 KB` JS, phụ thuộc `ResizeObserver` dễ gãy snapshot/SSR test. |
| **Thẩm mỹ Stripe / Amplitude / Mixpanel** | Kiểm soát tuyệt đối từng nét kẻ `1px #E5E7EB`, đường nét đứt kỳ trước, `tabular-nums`, hover crosshair và drill-down click handler từng cột/chấm. | CSS mặc định cồng kềnh, khó đồng nhất hoàn toàn với `MetricStrip` và `DataTable`. |
| **Khả năng mở rộng** | Đủ 6 mẫu biểu đồ đặc thù (Trend Line/Area, Horizontal Funnel, Score Histogram, Retention Cohort Grid, Hourly Heatmap Grid, Stacked Segment Bar). | Linh hoạt hơn cho scatter/zoom phức tạp (chỉ cân nhắc sau R2 nếu thật sự cần). |

**Quy chuẩn 6 Component Chart sẽ xây dựng trong `apps/admin/components/ui/charts/`:**
1. `<KpiMetricCard />` / mở rộng `<MetricStrip />`: hiển thị số chính `tabular-nums`, badge delta kỳ trước (`▲ +12.4%` / `▼ -3.1%` / `N/A`), **sparkline 7–14 điểm** mảnh `1.5px` không trục rườm rà, hỗ trợ `onClick` drill-down.
2. `<TrendComparisonChart />`: biểu đồ đường/vùng SVG kép (kỳ hiện tại nét liền `#DA2527` hoặc `#111827`, kỳ trước nét đứt `#9CA3AF`), grid ngang `1px` mờ, tooltip hover theo điểm ngày (`dd/MM`).
3. `<CohortFunnelChart />`: phễu ngang phong cách **Amplitude/Mixpanel** với thanh tỷ lệ `0–100%`, hiển thị số người học duy nhất + `% so với bước đầu` + **`% drop-off` giữa 2 bước liền kề**; bấm vào từng thanh để chuyển tới danh sách tương ứng.
4. `<DistributionBarChart />`: thanh ngang hoặc histogram dọc cho phân bố điểm `0–100`, 5 nhóm vòng đời Lead, kỹ năng/Teil, trạng thái duyệt.
5. `<RetentionCohortMatrix />` (Phase 4): bảng lưới cohort `Ngày/Tuần gia nhập × D1 / D7 / D30` tô màu theo cường độ `0% → 100%` (kèm ô `Chưa đủ ngày` màu xám thay vì hiển thị `0%` sai lệch).
6. `<HourlyHeatmapGrid />` (Phase 4): lưới `7 ngày trong tuần (T2–CN) × 24 giờ (00h–23h)` theo múi giờ `Asia/Ho_Chi_Minh`.

---

## 4. Năm Năng lực Thông minh Cốt lõi (Deterministic, Không Hard-code)

### 4.1. Bộ lọc Thời gian Toàn cục & So sánh Kỳ (`Period Comparison`)
- Thanh điều khiển thống nhất trên Dashboard hỗ trợ 4 khung thời gian chuẩn (`Asia/Ho_Chi_Minh`):
  - `7d`: 7 ngày gần nhất (từ `00:00` ngày `T-6` đến hiện tại) **so với** 7 ngày liền trước (`T-13` đến `T-7`).
  - `30d`: 30 ngày gần nhất **so với** 30 ngày liền trước (`T-59` đến `T-30`).
  - `90d`: 90 ngày gần nhất **so với** 90 ngày liền trước.
  - `all`: Toàn thời gian — **`comparison` trả về `null`** (`Hiển thị "Không áp dụng so sánh kỳ cho Toàn thời gian"` — không bịa delta).
- **Quy tắc tính Delta trung thực:**
  - Nếu `previous === 0` và `current > 0`: trả `deltaType: 'new_baseline'` (nhãn `"Mới phát sinh"` thay vì chia `0` hoặc `∞%`).
  - Nếu `previous === 0` và `current === 0`: trả `deltaPct: 0` (nhãn `"Không đổi (0)"`).
  - Nếu `current === null` hoặc `previous === null` (chỉ số `BLOCKED` / thiếu dữ liệu): `deltaPct: null` (`"N/A"`).
  - Các chỉ số dạng phần trăm (`Tỷ lệ đạt chuẩn`, `Tỷ lệ hoàn thành`) hiển thị **chênh lệch điểm phần trăm (`pp`)**, ví dụ `+4.2 đpt`, kèm chú thích để không gây nhầm lẫn với tăng trưởng tương đối `%`.

### 4.2. Trung tâm Hành động (`Action Center`)
- Không liệt kê cảnh báo thụ động; mọi cảnh báo đều xuất phát từ truy vấn thật trên DB và **bắt buộc gắn đường dẫn hành động 1 chạm** tới hàng đợi xử lý cụ thể (lọc theo quyền vai trò):
  - Bài nộp kẹt chưa có kết quả (`exam_attempts.status = 'submitted'` thiếu `results`) → mở modal/danh sách kiểm tra hoặc truy vết học viên (`/students`).
  - Bản nháp đề thi tồn đọng `> 48h` → mở `/exams/reviews?workflowStatus=ai_checked` (hoặc `draft`).
  - Học viên `<18` tuổi chưa xác nhận phụ huynh (`guardians.verification_status = 'pending'`) → mở `/leads?guardian=pending` (chỉ cho `admin`, `advisor`, `dpo`).
  - Lead `Hot` chưa có cập nhật tín hiệu gần đây → mở `/leads?tier=hot` (chỉ cho `admin`, `advisor`).
  - Tài nguyên Audio R2 mồ côi chưa gắn vào stimulus/bài học hoặc lỗi upload → mở `/media?status=orphan`.
  - Môi trường cấu hình bất thường (`ALLOW_ADMIN_DEMO_LOGIN=true` trên Production) → dải cảnh báo khẩn cấp màu `#DA2527` cho `admin`/`dpo`.

### 4.3. Phân tích Chiều sâu (`Drill-down Analytics`)
- Mọi thành phần số liệu trực quan hỗ trợ điều hướng ngữ cảnh qua query params chuẩn của trang đích (không tạo trang trùng lặp):
  - Bấm vào bước phễu **Lead định danh** / cột **Nhóm vòng đời** → `/leads?lifecycleGroup=...`
  - Bấm vào thẻ **Thiếu phụ huynh `<18`** / **Chưa có consent tư vấn** → `/leads?guardian=pending` / `/leads?consent=missing`
  - Bấm vào cột **Bản nháp chờ duyệt** → `/exams/reviews`
  - Bấm vào mục **Đề thi có tỷ lệ bỏ dở cao** hoặc **Chuẩn khảo thí** → `/exams?standard=...`
  - Bấm vào dòng **Học viên nổi bật / cần hỗ trợ** → `/students/[id]` (phiên bản không PII cho `teacher`, đầy đủ cho `admin`/`advisor`).

### 4.4. Nhận định Tự động (`Smart Insights` — Quy tắc Thống kê Xác định)
- **Nguyên tắc chống bịa đặt:** Không dùng LLM bịa nhận định và **tuyệt đối không hard-code câu mẫu**. Mọi thẻ Insight chỉ được sinh bởi hàm thuần deterministic khi dữ liệu thật vượt ngưỡng tin cậy (`n >= sampleMin`):
  1. **Điểm nghẽn học thuật theo kỹ năng (`n >= 10` bài chấm/kỹ năng):** Nếu chênh lệch điểm TB giữa `Lesen` và `Hören` ≥ `15 điểm %` → sinh Insight chỉ rõ kỹ năng yếu hơn + phần trăm chênh lệch + link tới `/exams` / Top câu sai.
  2. **Điểm rơi lớn trên Phễu (`S1 >= 20` người học):** Nếu tỷ lệ rơi giữa `S1 → S2` (bắt đầu thi → nộp bài) > `40%` hoặc `S2 → S3` (nộp bài → để lại Lead) > `60%` → chỉ rõ bước nghẽn nhất và số người học rơi rụng tuyệt đối.
  3. **Tồn đọng duyệt đề (`staleDrafts >= 1`):** Nếu có bản nháp dừng ở `draft`/`ai_checked` > `48h` → nêu rõ số lượng và thời gian chờ lâu nhất.
  4. **Độ trễ xác nhận `<18` (`under18Pending >= 1`):** Nhắc số lượng hồ sơ dưới 18 tuổi đang bị chặn chuyển CRM vì thiếu xác nhận phụ huynh.
  5. **Khi chưa đủ ngưỡng mẫu (`gradedCount < 10` hoặc `S1 < 20`):** Hệ thống hiển thị trạng thái trung thực: *"Chưa đủ cỡ mẫu thống kê tối thiểu (cần ≥ 10 lượt chấm / ≥ 20 người học) để tự động phát hiện xu hướng."* — **tuyệt đối không sinh Insight giả**.

### 4.5. Theo dõi Mục tiêu Proposal V3.0 (`Target Tracking`)
Đối chiếu trực tiếp KPI thực tế với các mốc định lượng trong [PROPOSAL V3.0.txt](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/references/PROPOSAL%20V3.0.txt) (Mục 3, Mục 8.2):

| Mốc mục tiêu trong Proposal v3.0 | Chỉ số đối chiếu trên Dashboard | Trạng thái đo lường hiện tại |
| :--- | :--- | :--- |
| **47 đề Full Test** hoàn thiện lộ trình | Số đề Full Test trạng thái `published` trong `exams` / `exam_versions` (`OV-09`, `CT-01`) | `AVAILABLE` (hiện `31/47` đề) |
| **300 file MP3 / 885.75 MB** học liệu Audio | Số asset `audio_mp3` verified (`117/300`) và tổng dung lượng (`OP-05`, `CT-07`) | `PARTIAL` (đếm số file `AVAILABLE`, dung lượng byte `PARTIAL` do seed = `0`) |
| **15.000 – 30.000+ lượt/tháng** lưu lượng | Lượt làm bài (`OV-01`) + Lượt truy cập GA4 (`GR-08`) | `PARTIAL` (chỉ có lượt thi; traffic GA4 `BLOCKED` chờ `M12`) |
| **350 – 700+ Leads/tháng** (tiến tới **1.200–2.500**) | Lead mới trong 30 ngày (`OV-05`, lọc sạch `admin_demo_leads`) | `AVAILABLE` |
| **100% đúng SLA (`15 phút` / `2–4h`)** | Tỷ lệ Lead phản hồi đúng SLA (`OV-08`) | `BLOCKED` (chờ `M09` One Center CRM / log phản hồi) |
| **30–50 → 120–200+ buổi Test 1-1/tháng** & **05–10 → 15–30 HV đóng phí/tháng** | Chuyển đổi Test 1-1 & Học viên đóng phí (`GR-09`) | `BLOCKED` (chờ `M09` webhook từ One Center CRM) |
| **Giảm ≥ 25% → ≥ 40% CAC** toàn phễu | `CAC` và hiệu quả chi phí (`GR-10`) | `BLOCKED` (chờ `M12` Ad spend + `M09` CRM) |
| **0 sự cố tuyệt đối** (lộ đáp án / PII / pháp lý) | Cảnh báo bảo mật, `VIEW_LEAD_PHONE` 429, `INV-34`/`INV-40` (`OV-10`, `OP-04`) | `AVAILABLE` |

---

## 5. Ma trận Khả dụng KPI Tổng hợp (65 Chỉ số · 7 Khu vực)

Chi tiết công thức, mẫu số, điều kiện `N/A` và nguồn bảng của từng chỉ số xem tại [KPI_DEFINITION_MATRIX.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/KPI_DEFINITION_MATRIX.md) và [DATA_SOURCE_MAPPING.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/dashboard/DATA_SOURCE_MAPPING.md).

| Khu vực phân tích | Tổng KPI | `AVAILABLE` (Làm ngay Phase 1–2) | `PARTIAL` (Làm phần có thật, ghi rõ giới hạn) | `NEED_TRACKING` (Phase 3 Web Tracking) | `BLOCKED` (Chờ R2 CRM / GA4) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `01. Executive Overview` | **10** | 6 | 2 | 0 | 2 |
| `02. Learner Analytics` | **10** | 6 | 3 | 1 | 0 |
| `03. Learning Engagement` | **10** | 1 | 5 | 4 | 0 |
| `04. Academic Analytics` | **9** | 9 | 0 | 0 | 0 |
| `05. Content Intelligence` | **8** | 6 | 2 | 0 | 0 |
| `06. Growth Analytics` | **10** | 6 | 0 | 1 | 3 |
| `07. System Operations` | **8** | 6 | 2 | 0 | 0 |
| **Tổng cộng** | **65** | **40 (`61.5%`)** | **14 (`21.5%`)** | **6 (`9.2%`)** | **5 (`7.7%`)** |

**Kết luận kiến trúc:** Có thể triển khai ngay **54 / 65 chỉ số (`83.1%`)** (gồm `40 AVAILABLE` và `14 PARTIAL` có ghi chú phạm vi trung thực) trong **Phase 1 & Phase 2 hoàn toàn trên `@shd/admin`**, **0% chạm vào `apps/web`** và bảo toàn nguyên vẹn 7 file phòng thi đóng băng.
