# SHD LEARNING OPERATIONS CENTER — MASTER SITEMAP (TO-BE)

> **Mã tài liệu:** `FND-02 / MASTER_SITEMAP.md`  
> **Đối chiếu nguồn:** `KE HOACH THUC THI v1.0` (§02) & `BAO CAO RA SOAT v1.1` (§09.1–09.2)  
> **Baseline Code:** `6380fefd545c0805dbf6e8afeaec679f93c56a0f` (`apps/admin`)

---

## 1. Kiến trúc Thông tin Tổng thể (5 Nhóm · 15 Phân hệ · 64 Nhóm chức năng)

### Nguyên tắc điều hướng & Tương thích ngược
1. **Bảo toàn 100% 5 route Admin chính hiện hữu** (`/`, `/leads`, `/exams`, `/gift-codes`, `/settings`) cùng 3 route hỗ trợ hiện có (`/login`, `/exams/new`, `/exams/[id]/edit`).
2. **Phân biệt rõ Route đang tồn tại vs Route đề xuất `[NEW]`**: Route `[NEW]` chỉ được kích hoạt trên Sidebar khi đã hoàn tất chiều dọc `UI → API → DB → Test`; các menu chưa triển khai hoặc ngoài quyền của role phải **ẩn hoàn toàn hoặc hiển thị theo feature flag**, tuyệt đối không tạo link `404` hay trang placeholder mock (khắc phục điểm `AdminShell.tsx:127-131` hiện chỉ gắn nhãn `"Khóa"` mà vẫn cho bấm vào).
3. **Phân kỳ phát hành:**
   - **R1 — Investment Demo Ready:** `10` phân hệ ưu tiên (`M01`–`M08`, `M11`, `M13`) = **`43` nhóm chức năng** (hiển thị demo ở mức M2+ trên dữ liệu thử nghiệm cô lập, nhưng **bắt buộc thực thi kiểm soát an toàn của M14 & M15 ngay từ R1**).
   - **R2 — Full Admin / Production MVP:** Đủ **`15` phân hệ / `64` nhóm chức năng** (`+M09`, `+M10` nâng cao, `+M12`, `+M14`, `+M15`).

---

## 2. Cây Sitemap Chi tiết & Bảng Phân bổ Phân hệ

| Nhóm Quản trị | Mã | Tên Phân hệ TO-BE | Hướng | Số ID | Route Gốc (Hiện có vs `[NEW]`) | Release chính | Ưu tiên |
|---|---|---|---|---:|---|---|---|
| **01. Tổng quan** | **M01** | Dashboard điều hành | Mở rộng | 4 | `/` *(Hiện có)* + sub-tabs/sections | **R1** (cơ bản) → **R2** (4 tầng) | P0/P1 |
| **02. Quản trị Học thuật** | **M02** | Danh mục học tập | Bổ sung | 5 | `/catalog` **`[NEW]`** | **R1** | P1 |
| | **M03** | Ngân hàng đề thi | Mở rộng | 4 | `/exams`, `/exams/new`, `/exams/[id]/edit` *(Hiện có)* | **R1** | P0 |
| | **M04** | Kiểm duyệt & xuất bản | Mở rộng | 4 | `/exams/reviews` **`[NEW]`** *(hoặc tab `/exams` hiện có)* | **R1** | P0 |
| | **M05** | Quản lý bài học | Bổ sung | 5 | `/lessons` **`[NEW]`** | **R1** (cơ bản) | P1 |
| | **M06** | Kho tài nguyên | Mở rộng | 4 | `/media` **`[NEW]`** *(hiện chỉ là `R2AudioDropzone` trong editor)* | **R1** (Audio/Img) → **R2** (Full quota/docs) | P0/P1 |
| **03. Học viên & Tăng trưởng** | **M07** | Quản lý học viên | Bổ sung | 4 | `/students` **`[NEW]`** | **R1** (cơ bản) | P1 |
| | **M08** | Lead Lifecycle | Mở rộng | 5 | `/leads` *(Hiện có)* | **R1** | P0 |
| | **M09** | One Center CRM | Bổ sung | 5 | `/crm` **`[NEW]`** | **R2** *(Blocked thiếu API CRM)* | P0 (MVP) |
| | **M10** | Gift Codes | Mở rộng | 3 | `/gift-codes` *(Hiện có)* | **R2** *(M10.01 giữ DB CRUD hiện có; M10.02–03 P0 nếu bật cấp quyền)* | P1* |
| **04. Marketing & Website** | **M11** | CMS Website | Mở rộng | 5 | `/settings` *(Hiện có — giữ `/settings` cho Banner/CMS tổng)* | **R1** (cơ bản) → **R2** (Full) | P1 |
| | **M12** | Chiến dịch Marketing | Bổ sung | 4 | `/marketing` **`[NEW]`** | **R2** | P1/P2 |
| **05. Quản trị Hệ thống** | **M13** | Nhân sự & phân quyền | Mở rộng | 3 | `/staff` **`[NEW]`**, `/login` *(Hiện có)* | **R1** | P0 |
| | **M14** | Bảo mật & tuân thủ | Bổ sung | 4 | `/compliance` **`[NEW]`** *(+ audit block tại `/leads`)* | **R2** *(Safety controls bắt buộc từ **R1**)* | P0 |
| | **M15** | Vận hành hệ thống | Bổ sung | 5 | `/system` **`[NEW]`** | **R2** *(Safety controls bắt buộc từ **R1**)* | P0/P2 |
| **Tổng cộng** | **15** | **15 Phân hệ** | **8 MR / 7 BS** | **64** | **8 Existing · 8 Proposed Root Sections** | **R1: 10 phân hệ (43) · R2: 15 (64)** | |

---

## 3. Cấu trúc Menu Cha – Con Toàn phần (64 ID Nhóm Chức năng)

> **Lưu ý kiến trúc:** 64 ID là danh mục phạm vi chức năng mục tiêu, không bắt buộc sinh 64 URL độc lập; nhiều ID dùng chung màn hình (qua tab/drawer/panel) nhằm giữ UX gọn và tận dụng tốt UI đã xây dựng.

```text
SHD Learning Operations Center (`apps/admin`)
├── [Auth] /login                              [EXIST] (R1: thay bằng staff_users auth thật ngoài demo)
│
├── 01. TỔNG QUAN
│   └── M01 Dashboard điều hành                [EXIST: /]
│       ├── M01.01 KPI học thuật               [EXIST: / section]         (R1: real-only tách demo)
│       ├── M01.02 KPI chuyển đổi              [PARTIAL→EXTEND: /]        (R1: demo/NA · R2: CRM+CAC)
│       ├── M01.03 KPI vận hành                [NEW section: /]           (R1: cơ bản · R2: full)
│       └── M01.04 Cảnh báo cần xử lý          [NEW section: /]           (R1: pending drafts/guardian)
│
├── 02. QUẢN TRỊ HỌC THUẬT
│   ├── M02 Danh mục học tập                   [NEW: /catalog]
│   │   ├── M02.01 Trình độ CEFR               [NEW: /catalog?tab=levels]         (R1)
│   │   ├── M02.02 Chuẩn khảo thí              [NEW: /catalog?tab=standards]      (R1)
│   │   ├── M02.03 Kỹ năng                     [NEW: /catalog?tab=skills]         (R1)
│   │   ├── M02.04 Chủ đề                      [NEW: /catalog?tab=topics]         (R1)
│   │   └── M02.05 Dạng câu hỏi                [NEW: /catalog?tab=question-types] (R1)
│   ├── M03 Ngân hàng đề thi                   [EXIST: /exams]
│   │   ├── M03.01 Danh sách đề thi            [EXIST: /exams (tab catalog)]      (R1)
│   │   ├── M03.02 No-Code Editor              [EXIST: /exams/new, /exams/[id]/edit] (R1)
│   │   ├── M03.03 Hybrid JSON Editor          [EXIST: ImportJsonModal + JSON tab]   (R1)
│   │   └── M03.04 Phiên bản đề thi            [EXTEND: /exams/[id]/versions NEW] (R1)
│   ├── M04 Kiểm duyệt & xuất bản              [EXIST: /exams (tab drafts) + NEW /exams/reviews]
│   │   ├── M04.01 Bản nháp                    [EXIST: /exams (tab drafts)]       (R1)
│   │   ├── M04.02 Kiểm định kỹ thuật          [EXIST: nút AI-Check & panel]      (R1)
│   │   ├── M04.03 Chờ giảng viên duyệt        [EXIST: nút Approve / NEW queue]   (R1)
│   │   └── M04.04 Đã xuất bản                 [EXIST: nút Publish + NEW history] (R1)
│   ├── M05 Quản lý bài học                    [NEW: /lessons]
│   │   ├── M05.01 Hören & Lesen               [NEW: /lessons?skill=lesen-hoeren] (R1)
│   │   ├── M05.02 Schreiben                   [NEW: /lessons?skill=schreiben]    (R1)
│   │   ├── M05.03 Sprechen                    [NEW: /lessons?skill=sprechen]     (R1)
│   │   ├── M05.04 Diktat & Shadowing          [NEW: /lessons?skill=diktat]       (R1)
│   │   └── M05.05 Lộ trình CEFR               [NEW: /lessons/roadmap]            (R1)
│   └── M06 Kho tài nguyên                     [NEW: /media] (mở rộng từ R2AudioDropzone)
│       ├── M06.01 Audio R2                    [EXTEND: /media?type=audio]        (R1)
│       ├── M06.02 Hình ảnh                    [NEW: /media?type=image]           (R1)
│       ├── M06.03 Tài liệu                    [NEW: /media?type=document]        (R2 / hoặc R1 nếu cần PDF)
│       └── M06.04 Dung lượng & file lỗi       [NEW: /media?tab=quota-health]     (R2 / audit cơ bản R1)
│
├── 03. HỌC VIÊN & TĂNG TRƯỞNG
│   ├── M07 Quản lý học viên                   [NEW: /students]
│   │   ├── M07.01 Hồ sơ                       [NEW: /students]                   (R1)
│   │   ├── M07.02 Lịch sử học tập             [NEW: /students/[id]?tab=history]  (R1)
│   │   ├── M07.03 Kết quả thi                 [NEW: /students/[id]?tab=results]  (R1)
│   │   └── M07.04 Mục tiêu học                [NEW: /students/[id]?tab=goals]    (R1)
│   ├── M08 Lead Lifecycle                     [EXIST: /leads]
│   │   ├── M08.01 Tất cả Lead                 [EXIST: /leads]                    (R1 — phân trang DB)
│   │   ├── M08.02 Hot / Warm / Nurture        [EXTEND: /leads?tier=...]          (R1)
│   │   ├── M08.03 Nhóm vòng đời               [EXTEND: /leads?segment=...]       (R1)
│   │   ├── M08.04 Tín hiệu học thuật          [NEW drawer: /leads/[id]/signals]  (R1)
│   │   └── M08.05 Consent & phụ huynh         [EXTEND: /leads (badge + filter)]  (R1)
│   ├── M09 One Center CRM                     [NEW: /crm] (R2 — Blocked API đối tác)
│   │   ├── M09.01 Hàng đợi đồng bộ            [NEW: /crm?tab=outbox]             (R2)
│   │   ├── M09.02 Thành công                  [NEW: /crm?tab=delivered]          (R2)
│   │   ├── M09.03 Lỗi                         [NEW: /crm?tab=failed]             (R2)
│   │   ├── M09.04 Retry & Dead Letter         [NEW: /crm?tab=dead-letter]        (R2)
│   │   └── M09.05 Đối soát CRM                [NEW: /crm?tab=reconcile]          (R2)
│   └── M10 Gift Codes                         [EXIST: /gift-codes] (R2 nâng cao; R1 giữ CRUD hoặc flag)
│       ├── M10.01 Danh sách mã                [EXIST: /gift-codes]               (R1 giữ cơ bản / R2)
│       ├── M10.02 Lịch sử sử dụng             [NEW: /gift-codes?tab=redemptions] (R2)
│       └── M10.03 Quyền lợi học viên          [NEW: /gift-codes?tab=entitlement] (R2)
│
├── 04. MARKETING & WEBSITE
│   ├── M11 CMS Website                        [EXIST: /settings]
│   │   ├── M11.01 Trang chủ                   [NEW tab: /settings?tab=homepage]  (R1)
│   │   ├── M11.02 Banner                      [EXIST: /settings]                 (R1)
│   │   ├── M11.03 Floating Sidebar            [EXIST: /settings]                 (R1)
│   │   ├── M11.04 CTA                         [NEW/EXTEND: /settings?tab=cta]    (R1)
│   │   └── M11.05 Menu & Footer               [NEW tab: /settings?tab=navigation](R1)
│   └── M12 Chiến dịch Marketing               [NEW: /marketing] (R2)
│       ├── M12.01 UTM / Source Tracking       [NEW: /marketing?tab=utm]          (R2)
│       ├── M12.02 Landing Pages               [NEW: /marketing?tab=landing-pages](R2)
│       ├── M12.03 Hiệu quả CTA                [NEW: /marketing?tab=cta-metrics]  (R2)
│       └── M12.04 SEO Analytics               [NEW: /marketing?tab=seo]          (R2)
│
└── 05. QUẢN TRỊ HỆ THỐNG
    ├── M13 Nhân sự & phân quyền               [EXIST login + NEW /staff]
    │   ├── M13.01 Tài khoản nhân sự           [NEW: /staff]                      (R1)
    │   ├── M13.02 Vai trò                     [NEW: /staff?tab=roles]            (R1)
    │   └── M13.03 Quyền truy cập              [NEW: /staff?tab=permissions]      (R1)
    ├── M14 Bảo mật & tuân thủ                 [NEW: /compliance] (Controls P0 từ R1, UI R2)
    │   ├── M14.01 Consent                     [NEW: /compliance?tab=consents]    (R2 / control R1)
    │   ├── M14.02 Guardian Verification       [NEW: /compliance?tab=guardians]   (R2 / control R1)
    │   ├── M14.03 Yêu cầu dữ liệu cá nhân     [NEW: /compliance?tab=data-requests](R2)
    │   └── M14.04 Audit Log                   [NEW: /compliance?tab=audit-logs]  (R2 / embed tại /leads R1)
    └── M15 Vận hành hệ thống                  [NEW: /system] (Controls P0 từ R1, UI R2)
        ├── M15.01 System Health               [NEW: /system?tab=health]          (R2 / /api/healthz,/readyz R1)
        ├── M15.02 Database                    [NEW: /system?tab=database]        (R2 / no-RAM-fallback R1)
        ├── M15.03 Storage                     [NEW: /system?tab=storage]         (R2)
        ├── M15.04 Backup                      [NEW: /system?tab=backup]          (R2)
        └── M15.05 Error Monitoring            [NEW: /system?tab=errors]          (R2 / safe logging R1)
```

---

## 4. Quy tắc Hiển thị Sidebar Theo Vai trò & Feature Flag (`FND-03`)

1. **Menu ẩn theo vai trò:**
   - `admin` / `super_admin`: Thấy toàn bộ các mục đã bật cho phiên bản R1/R2 hiện tại.
   - `teacher`: Thấy `Dashboard KPI học thuật`, `Danh mục học tập`, `Ngân hàng đề thi`, `Kiểm duyệt & xuất bản`, `Quản lý bài học`, `Kho tài nguyên`, `Học viên (hồ sơ học thuật ẩn PII)` — **ẩn hoàn toàn** `Leads`, `CRM`, `Gift Codes`, `Marketing CMS`, `Hệ thống PII/Auth`.
   - `advisor` / `consultant`: Thấy `Dashboard KPI`, `Học viên` (theo quyền), `Lead Lifecycle`, `One Center CRM` (R2), `Gift Codes` (chỉ đọc mã/lịch sử khi được phép) — **ẩn hoàn toàn** `Học thuật soạn/publish đề`, `CMS Website`, `Quản trị Hệ thống`.
2. **Bảo vệ ở cả Server Layout & API:** Ẩn link trên `AdminShell` chỉ là cải thiện UX; mọi `page.tsx` và `route.ts` phải cưỡng chế kiểm tra quyền ở server (`requireAdminPageAccess` / `requireAdminApiAccess`) và trả HTTP `401`/`403` cho truy cập trái quyền.
3. **Nút chuyển nhanh giữa Web & Admin:** Nút `"Mở Web Học Viên"` trong `AdminShell` luôn trỏ qua `NEXT_PUBLIC_STUDENT_WEB_URL` được cấu hình từ server context, không hardcode domain.
