# Thiết kế Dashboard Riêng theo Vai trò, Action Center & Drill-down Map

- **Nguyên tắc thiết kế:** Không dùng chung một bố cục rồi ẩn khối trống. Mỗi vai trò nhận đúng không gian làm việc, thứ tự ưu tiên thông tin, tập tab phân tích và các nút hành động được phép theo [PERMISSION_MATRIX.md](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/docs/admin/PERMISSION_MATRIX.md) và `apps/admin/lib/permissions.ts`.
- **Ngôn ngữ giao diện:** 100% tiếng Việt nghiệp vụ thuần nhất (`QH-04` + `QH-04B`), tối giản bề mặt (`#FFFFFF`, `#FAFAFA`, `1px #E5E7EB`, `#DA2527` cho tối đa **1 CTA chính/khung nhìn**, font `Montserrat` + `tabular-nums`), không lộ tên bảng DB hoặc mã kỹ thuật `Mxx` trên giao diện.

---

## 1. Ma trận Quyền Truy cập 7 Khu vực theo 5 Vai trò

| Khu vực / Tab trong Dashboard (`/`) | Quản trị viên (`admin`) | Giảng viên (`teacher`) | Tư vấn viên (`advisor`) | Bảo mật Dữ liệu (`dpo`) | Kiểm toán (`auditor`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `01. Tổng quan điều hành` (`overview`) | Toàn nền tảng (4 trụ cột) | Trọng tâm Học thuật & Học liệu | Trọng tâm Phễu & Lead | Trọng tâm Tuân thủ & PII | Toàn nền tảng (Chỉ đọc) |
| `02. Phân tích học viên` (`learners`) | Đầy đủ | **Chỉ số tổng hợp ẩn danh** (0 PII) | Hồ sơ & xác thực SĐT | Xác minh `<18` & Yêu cầu ẩn danh | Chỉ đọc (Che ẩn PII) |
| `03. Hành vi học tập` (`engagement`) | Đầy đủ | Đầy đủ (ẩn danh) | Tóm tắt mức độ thi | **Ẩn** | Chỉ đọc |
| `04. Kết quả học thuật` (`academic`) | Đầy đủ | **Mặc định nổi bật** | Điểm theo chuẩn để tư vấn | **Ẩn** | Chỉ đọc |
| `05. Chất lượng học liệu` (`content`) | Đầy đủ | **Mặc định nổi bật** | **Ẩn** | **Ẩn** | Chỉ đọc |
| `06. Tăng trưởng & Lead` (`growth`) | Đầy đủ | **BỊ CHẶN (`conversion: null`)** | **Mặc định nổi bật** | Tập trung Consent & Opt-out | Chỉ đọc (Không mở khóa SĐT) |
| `07. Vận hành hệ thống` (`operations`) | Đầy đủ | **Ẩn** | **Ẩn** | Bảo mật PII, Audit & `data_requests` | Chỉ đọc |

---

## 2. Wireframe Chi tiết cho 3 Vai trò Cốt lõi (+ DPO & Auditor)

### 2.1. Quản trị viên (`admin`) — Tổng chỉ huy Toàn nền tảng
**Câu hỏi trả lời ngay khi mở trang:** Nền tảng có tăng trưởng học viên, tạo Lead hợp lệ, đảm bảo tiến độ 47 đề/300 audio và vận hành an toàn tuyệt đối không?

```text
+---------------------------------------------------------------------------------------------------+
| [Dải trạng thái mỏng nếu môi trường Demo]: Đang chạy chế độ Demo tách biệt · Kết nối Neon Live   |
+---------------------------------------------------------------------------------------------------+
| Dashboard Điều hành Toàn diện         [7 ngày | 30 ngày | 90 ngày | Toàn tg] [Chuẩn: Tất cả v]    |
| [Tổng quan]  Học viên  Hành vi học  Học thuật  Học liệu  Tăng trưởng & Lead  Vận hành hệ thống     |
|                                                                           [Mở hàng đợi duyệt đề]* |
+---------------------------------------------------------------------------------------------------+
| TRUNG TÂM HÀNH ĐỘNG (Action Center — chỉ hiện mục có số lượng > 0)                               |
| • [Khẩn] 5 bài nộp đang chờ chấm điểm bổ sung                                  [Kiểm tra ngay →] |
| • [Cảnh báo] 2 bản nháp đề thi tồn đọng > 48 giờ chưa xử lý                      [Mở duyệt đề →] |
| • [Nhắc] Kết nối One Center CRM thật chưa bật — tỷ lệ CRM giữ N/A (R2)           [Xem chi tiết →] |
+---------------------------------------------------------------------------------------------------+
| DẢI KPI CHIẾN LƯỢC (Stripe Metric Strip — 4 cột chia hairline 1px, có delta kỳ trước + sparkline) |
| Lượt làm bài (Kỳ)     | Người học thi duy nhất  | Lead đủ điều kiện CRM   | Tiến độ kho đề xuất bản|
| 9       (+N/A vs...)  | 4      (Chỉ phạm vi thi)| 0 / 1  (Chờ ĐK đầy đủ)  | 31 / 47 đề  (66.0%)  |
| [~~~~~~~]             | [~~~~~~~]               | [~~~~~~~]               | [=======---]         |
+---------------------------------------------------------------------------------------------------+
| [ Cột 7/12: Xu hướng Lượt thi & Lead mới theo ngày ] | [ Cột 5/12: Phễu Người học duy nhất ]     |
| (Biểu đồ đường nét liền kỳ này vs nét đứt kỳ trước)  | S1 Bắt đầu thi     [========] 4 HV (100%) |
| - Toggle: [Lượt thi] [Người học] [Lead mới]          | S2 Nộp bài         [====    ] 2 HV (50%)  |
| - Tooltip GMT+7: Ngày · Hiện tại · Kỳ trước · Delta  | S3 Lead định danh  [==      ] 1 HV (25%)  |
|                                                      | S4 Đủ ĐK chuyển CRM[        ] 0 HV (0%)   |
|                                                      | S5 Đồng bộ CRM thật  N/A (Chờ nối CRM)    |
+------------------------------------------------------+-------------------------------------------+
| [ Cột 6/12: So sánh Chuẩn thi & Mục tiêu Proposal ]  | [ Cột 6/12: Tình trạng Tuân thủ & Vận hành]|
| • ÖSD / Goethe / TELC / A1-A2 (Full Test vs Skill)   | • 6 chỉ số Consent tách bạch (SĐT, Học tập,|
| • Kết quả trung thực theo đề (không hạ cấp CEFR)     |   Tư vấn, Phụ huynh <18, Đủ ĐK, CRM N/A)  |
| • Nhận định tự động (chỉ bật khi đủ ngưỡng n >= 10)  | • Neon DB (ms) · R2 · Hàng đợi CRM · 429  |
+------------------------------------------------------+-------------------------------------------+
```
*(Ghi chú: `*` là duy nhất 1 nút CTA chính màu `#DA2527` ở thanh tiêu đề. Phần `Top câu hỏi hay sai nhất` và chi tiết `Tài nguyên R2` nằm gọn trong các tab chuyên sâu `Học thuật` và `Học liệu` để trang Tổng quan không bị kéo dài quá 2 màn hình.)*

---

### 2.2. Giảng viên (`teacher`) — Chất lượng Học thuật & Kho Học liệu (Zero-PII)
**Nguyên tắc bảo mật cứng:** Tab `Tăng trưởng & Lead` và `Vận hành hệ thống` biến mất hoàn toàn; payload API trả `conversion: null`; toàn bộ danh sách điểm/bài sai hiển thị dưới dạng **ẩn danh** (không có `phone_masked`, `email`, hay nút mở khóa SĐT).

```text
+---------------------------------------------------------------------------------------------------+
| Không gian Học thuật & Kho Đề thi      [7 ngày | 30 ngày | 90 ngày | Toàn tg] [Chuẩn: Tất cả v]   |
| [Tổng quan học thuật]  Học thuật chuyên sâu  Kho học liệu  Hành vi luyện tập                      |
|                                                                             [Mở hàng đợi duyệt]*  |
+---------------------------------------------------------------------------------------------------+
| VIỆC CẦN GIẢNG VIÊN XỬ LÝ NGAY                                                                    |
| • 1 bản nháp đã qua kiểm tra AI đang chờ Giảng viên phê duyệt                   [Duyệt ngay →]    |
| • 1 bản nháp thô đang soạn tồn > 48 giờ                                         [Tiếp tục soạn →] |
| • 5 bài nộp của học viên chưa có điểm chấm chi tiết                             [Xem danh sách →] |
+---------------------------------------------------------------------------------------------------+
| DẢI CHỈ SỐ HỌC THUẬT (4 cột phẳng hairline 1px)                                                   |
| Đề thi đã xuất bản   | Điểm TB (Full Test)     | Tỷ lệ đạt chuẩn       | Bản nháp chờ xử lý       |
| 31 / 47  (+32 bài học)| N/A (Chờ bài Full chấm)| 1.7% (Skill-only, n=1)| 2 bản nháp (>48h)        |
+---------------------------------------------------------------------------------------------------+
| [ Cột 6/12: Năng lực theo Kỹ năng & Teil ]          | [ Cột 6/12: Tiến độ Quy trình Duyệt 4 bước]|
| • Lesen: 1.7% (10 lượt section)                     | Bản nháp (1) → AI Check (1) → GV Duyệt (0)|
| • Hören: 0.0% (4 lượt section)                      | → Đã xuất bản (31)                        |
| • Phần thi yếu nhất cần rà soát đề                  | • Bài học theo loại: Diktat 11 · Sprechen |
+-----------------------------------------------------+ 9 · Schreiben 8 · Hören 2 · Lesen 2       |
| [ Toàn chiều ngang: Top Câu hỏi hay sai nhất (Mặc định Top 5 + Mở rộng) ]                         |
| Tên đề thi  | Kỹ năng · Câu | Lượt chấm (Badge 1 dòng "Mẫu nhỏ (<5)") | Tỷ lệ sai | Thao tác     |
| ...         | Lesen · Câu 4 | 2 lượt  [Mẫu nhỏ (<5)]                  | 100.0%    | [Sửa đề →]  |
+---------------------------------------------------------------------------------------------------+
```

---

### 2.3. Tư vấn viên (`advisor`) — Phễu Chuyển đổi & Chăm sóc Lead Không Bỏ Sót
**Câu hỏi trả lời ngay khi mở trang:** Hôm nay có bao nhiêu Lead mới, thuộc nhóm vòng đời nào, ai bị chặn vì thiếu xác nhận `<18` hoặc mất consent, và cần gọi ai trước?

```text
+---------------------------------------------------------------------------------------------------+
| Không gian Tuyển sinh & Vòng đời Lead  [7 ngày | 30 ngày | 90 ngày | Toàn tg]                     |
| [Tổng quan tuyển sinh]  Tăng trưởng & Phễu Lead  Hồ sơ học viên                                   |
|                                                                             [Mở danh sách Lead]*  |
+---------------------------------------------------------------------------------------------------+
| HÀNG ĐỢI TƯ VẤN & CHỐT PHÁP LÝ                                                                    |
| • 0 Lead Hot cần ưu tiên chăm sóc (Hiển thị danh sách ngay khi phát sinh)       [Lọc Lead Hot →]  |
| • 0 Hồ sơ < 18 tuổi đang chờ xác nhận phụ huynh (bị chặn chuyển CRM)            [Xem chờ duyệt →] |
| • 1 Lead chưa phân nhóm vòng đời rõ ràng — cần hoàn tất Discovery               [Bổ sung hồ sơ →] |
+---------------------------------------------------------------------------------------------------+
| DẢI CHỈ SỐ TUYỂN SINH (4 cột phẳng hairline 1px)                                                  |
| Tổng Lead thật       | Đã xác thực SĐT (OTP)   | Có Consent Tư vấn     | Đủ ĐK chuyển CRM thật    |
| 1                    | 1 / 4 HV                | 0 / 1  (Tách học tập) | 0 / 1  (CRM: N/A R2)     |
+---------------------------------------------------------------------------------------------------+
| [ Cột 7/12: 5 Nhóm Vòng đời Lead (Proposal v3.0) ]  | [ Cột 5/12: Ma trận 6 chỉ số Consent ]     |
| • Hạt giống <18 tuổi (seed_under18)      : 0        | 1. Đã xác thực SĐT               : 1      |
| • Sẵn sàng Ausbildung (ausbildung_ready) : 0        | 2. Consent học tập               : ...    |
| • Sinh viên ĐH §18b (university_18b)     : 0        | 3. Consent tư vấn (còn hiệu lực) : 0      |
| • Lao động có nghề §18b (skilled_18b)    : 0        | 4. Đủ 18t hoặc Phụ huynh đã duyệt: 1      |
| • Đại chúng / Referral (general_referral): 0        | 5. Đủ toàn bộ ĐK chuyển CRM      : 0      |
| • Chưa xác định (không tự suy diễn)      : 1        | 6. Đã đồng bộ One Center CRM     : N/A    |
+-----------------------------------------------------+-------------------------------------------+
| [ Toàn chiều ngang: Phễu chuyển đổi Unique Cohort + Chỉ số nhu cầu thi để tư vấn ]                |
| S1 Bắt đầu thi (4) → S2 Nộp bài (2) → S3 Lead (1) → S4 Đủ ĐK CRM (0) → S5 CRM thật (N/A)         |
+---------------------------------------------------------------------------------------------------+
```

---

### 2.4. Điều chỉnh cho Chuyên trách Bảo mật Dữ liệu (`dpo`) & Kiểm toán (`auditor`)
- **DPO (`dpo`):**
  - Màn hình mặc định tập trung vào **Tuân thủ Luật 91/2025/QH15**: 6 chỉ số Consent độc lập, tỷ lệ thu hồi Consent / Opt-out (`GR-06`), hàng đợi xác nhận phụ huynh `<18`, yêu cầu xuất/ẩn danh dữ liệu (`data_requests`), và nhật ký giám sát mở khóa SĐT (`VIEW_LEAD_PHONE`, `REVEAL_PHONE_RATE_LIMITED`).
  - Có tab `Vận hành hệ thống` ở chế độ xem giám sát bảo mật và nút đi tới `/leads?guardian=pending` hoặc `/staff`.
- **Kiểm toán viên (`auditor`):**
  - Nhìn được toàn bộ **7 tab** để đối chiếu chéo số liệu toàn hệ thống, **không hiển thị bất kỳ nút hành động đột biến nào** (ẩn nút tạo/duyệt/thu hồi/mở khóa SĐT), giữ SĐT dạng masked và hiển thị đầy đủ chuỗi đối soát nhật ký `admin_audit_logs`.

---

## 3. Bản đồ Action Center & Drill-down (Bấm số liệu → Xử lý trực tiếp)

Mọi nút điều hướng đều trỏ tới tuyến **đã tồn tại thật** trong `apps/admin/app/` (hoặc tham số lọc đề xuất bổ sung nhẹ ở Phase 1–2):

| Điểm chạm trên Dashboard `M01` | Quyền tối thiểu | Đích điều hướng (`apps/admin` route) | Hành động nghiệp vụ tại đích |
| :--- | :--- | :--- | :--- |
| Bản nháp AI Checked / Draft tồn `> 48h` | `exams:approve` (`admin`, `teacher`) | `/exams/reviews` | Mở bảng kiểm duyệt đề, xem AI report, Duyệt / Từ chối / Xuất bản. |
| Câu hỏi sai nhiều cần rà lại nội dung | `exams:edit` (`admin`, `teacher`) | `/exams/[id]/edit` | Sửa prompt, audio hoặc phương án câu hỏi và tạo phiên bản mới. |
| Đề thi bỏ dở cao / Chuẩn khảo thí | `exams:read` (`admin`, `teacher`) | `/exams` (kèm query lọc chuẩn) | Xem cấu trúc đề, kiểm tra độ dài/audio section. |
| Tài nguyên R2 mồ côi / lỗi tải lên | `media:read` (`admin`, `teacher`) | `/media` | Xóa file mồ côi hoặc gán vào đề thi / bài học. |
| Bài học chưa có audio chuẩn hóa (`audio_asset_id`) | `lessons:read` (`admin`, `teacher`) | `/lessons` | Liên kết asset audio MP3 chuẩn R2 cho bài Diktat/Hören/Sprechen. |
| Lead `Hot` / Chưa xác định vòng đời | `leads:read` (`admin`, `advisor`) | `/leads?tier=hot` hoặc `?lifecycleGroup=unclassified` | Phân tầng, gắn tín hiệu `lead_signals`, bổ sung nhóm vòng đời. |
| Hồ sơ `<18` chờ xác minh phụ huynh / Thiếu Consent | `leads:read` (`admin`, `advisor`, `dpo`) | `/leads?guardian=pending` hoặc `?consent=missing` | Xác nhận phụ huynh hoặc thu hồi consent tuân thủ. |
| Học viên nộp bài kẹt chưa chấm / Đạt điểm thấp | `students:read` (tất cả role; `teacher` ẩn PII) | `/students/[id]` | Xem lịch sử làm bài, mục tiêu CEFR (không lộ PII nếu là `teacher`). |
| Cảnh báo `429` Mở khóa SĐT bất thường | `audit:read` (`admin`, `dpo`, `auditor`) | `/staff` (kèm Audit Log drawer / tab Operations) | Kiểm tra nhân sự thao tác mở khóa SĐT bất thường và thu hồi phiên. |
| Yêu cầu quyền dữ liệu / Sắp tới màn hình DPO R2 | `compliance:read` (`admin`, `dpo`) | Tab `07. Vận hành hệ thống` (R1) → `/compliance` (R2 `M14`) | Xử lý yêu cầu xuất/ẩn danh dữ liệu cá nhân. |
