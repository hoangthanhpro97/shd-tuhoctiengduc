# Báo cáo Triển khai `LI-BIZ-01A` — Chuẩn hóa Luồng Giao diện Admin & Executive Growth Console

- **Trạng thái:** Đã hoàn tất trong phạm vi `apps/admin/**`, kiểm định toàn diện trên **Docker `shd_test`** (`0046`); giữ tại working tree (**chưa `git commit`, chưa `git push`, không sửa `apps/web/**`, không sửa `packages/**`, `0` migration DB mới**).
- **Bảo toàn phạm vi khóa cứng:** `git diff HEAD --name-only -- apps/web packages` rỗng `100%`; `Neon DB` (`0046`) không bị chạm dữ liệu.

---

## 1. Kiến trúc Luồng Giao diện & Phân khu 7 Tab mới

1. **Tái sắp xếp 7 Tab theo trục kinh doanh** ([dashboard-analytics.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/dashboard-analytics.ts), [DashboardClient.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/DashboardClient.tsx)):
   - Thứ tự chuẩn: **`01. Tổng quan` → `02. Tăng trưởng` → `03. Học viên` → `04. Hành vi học` → `05. Học thuật` → `06. Học liệu` → `07. Vận hành`**.
   - **Khóa RBAC 5 vai trò giữ nguyên:** `admin` & `auditor` thấy 7 tab (`auditor` chỉ đọc, `403` mọi API ghi); `teacher` ẩn 100% `Tăng trưởng`, `Học viên`, `Vận hành` (Zero-PII); `advisor` & `dpo` chỉ thấy `01. Tổng quan → 02. Tăng trưởng → 03. Học viên`.
2. **Mặt tiền `01. Tổng quan` 4 tầng kinh doanh** ([AdminOverviewWorkspace.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/AdminOverviewWorkspace.tsx), [ExecutiveKpiCard.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/ExecutiveKpiCard.tsx), [kpi-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/kpi-service.ts)):
   - **Tầng 0:** Thanh mục tiêu Proposal V4.1 (60 ngày) gọn 1 dòng (`Visits / 2.000`, `Lead đủ ĐK / 160`, `Đề xuất bản 31/47`) + badge `Đạt chuẩn` / `Cần đẩy mạnh` + nút **`Xuất CSV`** toàn cục.
   - **Tầng 1 (6 thẻ KPI Meta + Stripe):** Giá trị chính + `% so kỳ trước` + `Sparkline` + 1 dòng phân rã con + nút mũi tên `>` drill-down:
     1. `Khách truy cập duy nhất` (`>` sang `03. Học viên`)
     2. `Người học hoạt động (Learning Active)` — phân rã `Mới / Quay lại` (`>` sang `04. Hành vi học`)
     3. `Lead định danh` — kèm tỷ lệ `Học → Lead` & `OTP` (`>` `/leads`)
     4. `Lead đủ ĐK & Hot Lead` — phân rã `Hot / Chờ xử lý / Chờ PH <18` (`>` `/leads?tier=hot` hoặc `/leads?consentStatus=granted`)
     5. `Tài sản Consent ròng` (`Cấp mới - Thu hồi`, `>` `/leads?consentStatus=granted`)
     6. `Hiệu quả Chi phí & Pipeline` — hiển thị trung thực `N/A` · `Chờ UTM & Sổ chi phí · LI-BIZ-01B` (`>` sang `02. Tăng trưởng`).
   - **Tầng 2 (8 : 4):** Trái `TrendComparisonChart` chuyển nhanh `Người học hoạt động | Lead | Lượt làm bài` + nút `Xuất CSV` riêng ở góc biểu đồ; Phải **`Ưu tiên Kinh doanh hôm nay`** chỉ giữ 3 đầu việc sinh tiền/tuân thủ (`Hot Lead chưa xử lý`, `Lead <18 chờ phụ huynh`, `Học viên đạt ≥65% tiềm năng Ausbildung/§18b`), gỡ bỏ 100% đầu việc IT/metadata.
   - **Tầng 3 (6 : 6):** Trái `Phễu chuyển đổi Unique Cohort` + `Cơ cấu 5 nhóm Vòng đời`; Phải `Top nội dung/đề thi kéo tương tác & Lead` + link `Xem chi tiết >`.
3. **Tách khối kỹ thuật & giáo vụ về đúng tab chuyên môn:**
   - `Mức độ sẵn sàng dữ liệu (65 chỉ số)` và `4 dịch vụ hạ tầng` chỉ hiển thị tại `07. Vận hành` ([SystemOperationsTab.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/SystemOperationsTab.tsx)).
   - `Audio thiếu metadata (117)` & `Đề chờ duyệt` giữ tại `06. Học liệu` ([ContentIntelligenceTab.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/ContentIntelligenceTab.tsx)) và không gian riêng của `teacher` ([TeacherAcademicWorkspace.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/TeacherAcademicWorkspace.tsx)).
   - `Bài thi thiếu kết quả (5)` (`MissingResultsDrawer`) giữ tại `05. Học thuật` ([AcademicAnalyticsTab.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/dashboard/AcademicAnalyticsTab.tsx)) và không gian riêng của `teacher`.
4. **Drill-down URL & Export CSV UTF-8 BOM:**
   - [leads/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/leads/page.tsx) & [LeadsClient.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/LeadsClient.tsx) đọc và đồng bộ URL params (`tier`, `lifecycleGroup`, `consentStatus`, `guardianStatus`, `crmStatus`, `q`, `source`).
   - [students/page.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/students/page.tsx), [api/v1/students/route.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/app/api/v1/students/route.ts), [students-service.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/server/students-service.ts) & [StudentsClient.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/components/StudentsClient.tsx) hỗ trợ lọc `minScore=65&goalScope=ausbildung_18b`.
   - [csv-export.ts](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/lib/csv-export.ts) xuất chuẩn **UTF-8 BOM** (`\uFEFF`), chống CSV formula injection, tự động cắt bỏ cột/dòng Lead & PII khi `actorRole === 'teacher'` và chạy chỉ đọc ở client cho `auditor`.

---

## 2. Kết quả Kiểm định & Ảnh chụp Playwright (Docker `shd_test`)

- **Kiểm tra phạm vi:** `git diff HEAD --name-only -- apps/web packages` → rỗng hoàn toàn.
- **Static & Unit Tests:** `pnpm lint`, `pnpm typecheck`, `pnpm check:deps`, `pnpm check:secrets`, `pnpm --filter @shd/admin build` **PASS (`0` lỗi)**; Bộ test `@shd/admin` (bao gồm [li-biz-01a-executive-console.test.tsx](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/apps/admin/tests/li-biz-01a-executive-console.test.tsx)): **21 files / 97 tests PASS**.
- **Playwright Full-Page (`1366×768`) & Responsive (`0px` tràn ngang trên `1440×900`, `768×1024`, `390×844`) — 0 lỗi `42501`:**
  - `admin` `01. Tổng quan`: [li-biz-01a-admin-overview.png](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/screenshots/desktop/li-biz-01a-admin-overview.png) (`overflowPx = 0` cả 3 viewport)
  - `teacher` `01. Tổng quan`: [li-biz-01a-teacher-overview.png](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/screenshots/desktop/li-biz-01a-teacher-overview.png) (`overflowPx = 0` cả 3 viewport, Zero-PII)
  - `advisor` `01. Tổng quan`: [li-biz-01a-advisor-overview.png](file:///c:/Users/Editer%20SHB/shd-tuhoctiengduc/screenshots/desktop/li-biz-01a-advisor-overview.png) (`overflowPx = 0` cả 3 viewport)
  - Đã kiểm tra live download CSV chứa UTF-8 BOM (`EF BB BF`) và drill-down `/leads?tier=hot`, `/students?minScore=65&goalScope=ausbildung_18b`.
