# Báo cáo Nghiệm thu Kỹ thuật: LI-BIZ-01B — UTM Dual-Touch Attribution, Sổ Chi phí 3 tầng CPL & Bộ chấm điểm PQL

**Trạng thái:** Đã triển khai và kiểm định đầy đủ trên working tree + Docker `shd_test` (chưa commit, chưa push, chưa chạy Migration `0047` trên Neon).  
**Phạm vi DB:** Migration `0047_li_biz_01b_attribution_cost_pql.sql` + Rollback `0047_li_biz_01b_attribution_cost_pql.down.sql`.

## 1. Kiến trúc Cơ sở dữ liệu & An toàn Bảo mật (Migration 0047)
- **Dual-Touch Attribution (`M12.01`):** Mở rộng 12 cột bổ sung (additive-only) trên `visitors` và `leads`:
  - `first_utm_source`, `first_utm_medium`, `first_utm_campaign`, `first_utm_content`, `first_landing_page`
  - `last_utm_source`, `last_utm_medium`, `last_utm_campaign`, `trigger_content_slug`
  - `channel_group` (`organic_seo | organic_geo | paid_ads | social_organic | referral | direct`)
  - `device_type` (`mobile | desktop | tablet`)
  - `data_origin` (`production | demo | test | legacy_unclassified`)
- **Security Barrier Views (`shd_analytics_owner`, `CREATE=false`):** Mở rộng `v_staff_visitor_analytics` và `v_staff_learning_event_analytics` (thêm các trường attribution & `page_path`) mà tuyệt đối không lộ `visitor_token_hash`, `ip_hash`, `user_agent` hay `event_payload` thô.
- **Sổ Chi phí (`marketing_cost_ledger` — `INV-34` & `INV-40`):**
  - Bảng thuộc sở hữu `shd_ledger_admin`; `shd_staff_api` và `shd_readonly` chỉ có `SELECT`, chặn ghi trực tiếp (`42501`).
  - Ghi/sửa/xóa qua RPC `SECURITY DEFINER`: `upsert_marketing_cost_entry` và `delete_marketing_cost_entry` (cấp `EXECUTE` cho `shd_staff_api`), ghi `admin_audit_logs` với 3 action mới (`CREATE_MARKETING_COST`, `UPDATE_MARKETING_COST`, `DELETE_MARKETING_COST`).
  - Ghi nhận attribution phía web qua RPC `SECURITY DEFINER`: `record_visitor_attribution`, `upsert_learner_lead`, `record_lead_attribution`.

## 2. Thu thập Attribution & Độ sâu phiên trên `@shd/web`
- **Không chạm 7 tệp phòng thi đóng băng** (`exam-ui-freeze-guard.test.ts` đạt `9/9 PASS`).
- `apps/web/lib/attribution-shared.ts` & `attribution-client.ts`: Tự động nhận diện `utm_*`, click IDs (`gclid`, `fbclid`, `ttclid`, ...), `referrer` host (SEO / AI Answer Engine `GEO` / Social / Referral / Direct), `device_type` và `trigger_content_slug`; chặn Zero-PII (loại bỏ email/SĐT) và giữ First-Touch bất biến qua cookie `shd_attr_v1` + `localStorage`.
- `apps/web/components/analytics/WebAttributionTracker.tsx` gắn tại `RootLayout` (trong `<Suspense>`) ghi nhận điều hướng trang vào `learning_events` theo `sessionId` đã chuẩn hóa idle `30` phút (`LI-QA-01`), giúp tính chính xác `pages_per_session`.
- `LeadGateModal.tsx`, `StartExamButton.tsx`, `learning-events-service.ts`, `lead-gate-service.ts` và các API route `/api/v1/events`, `/api/v1/attempts`, `/submit`, `/lead-gate` đều kế thừa cookie `shd_attr_v1` và đẩy vào `visitors`, `learning_events`, `leads`.

## 3. Phân hệ `@shd/admin`: Sổ Chi phí 3 tầng CPL, PQL & Content-to-Lead
- **RBAC Sổ Chi phí (`/api/v1/marketing/costs`, `/api/v1/marketing/costs/[id]`):**
  - `admin` (`marketing:manage`): Tạo / sửa / xóa qua RPC `shd_ledger_admin` + ghi Audit Log.
  - `auditor` (`marketing:read`): Chỉ đọc (`GET 200`), bị chặn `403` khi `POST`/`PATCH`/`DELETE`.
  - `teacher`: Bị chặn `403` cả `GET` lẫn `POST`/`PATCH`/`DELETE`; Zero-PII trên `06. Học liệu` và `/students`.
- **Dashboard & Báo cáo Thực:**
  - **Ô #6 (`01. Tổng quan`) & `02. Tăng trưởng`:** Tách đôi `Tự nhiên (Organic/GEO)` vs `Trả phí (Paid/Ads)` trên KPI, biểu đồ xu hướng và phễu; 3 tầng CPL (`Media CPL / CPQL`, `Blended CPL`, `Fully-Loaded CPL`) + biểu đồ xu hướng giảm CPL theo quy mô; **Giá trị Pipeline** theo 4 nhóm (`Vãng lai`, `Online A1–A2`, `Ausbildung`, `§18b`) gắn nhãn rõ ***Ước tính nội bộ***; **Campaign Scorecard** theo `utm_campaign`.
  - **`03. Học viên` & Drill-down `/students`, `/leads`:** Đo **Độ giàu hồ sơ 4 lớp** (Nhân khẩu học · Năng lực điểm thi · Mục tiêu · Hành vi học) và **Bộ chấm điểm PQL tự động (Rule-based, giải thích được)** cho 4 nhóm (`Lệch kỹ năng → Khóa Cấp tốc`, `Học cấp tốc sát thi → Ôn nước rút`, `Đạt ≥65% B1 → Du học nghề/§18b`, `Rời bỏ/Nản → Lộ trình có giáo viên`) với URL lọc `?pqlSegment=...`, `?channel=...`, `?utmCampaign=...`, `?triggerSlug=...`.
  - **`06. Học liệu`:** KPI động 3 định dạng (`Thi Online | Diktat | Bài mẫu`) và **Content-to-Lead Leaderboard** theo `trigger_content_slug` (ẩn cột Lead đối với `teacher`).

## 4. Bằng chứng Kiểm định Thực tế trên Docker `shd_test`
- Migration cycle: Apply `0047` → Rollback `0047 → 0046` → Re-apply `0047` thành công `0` lỗi; `node scripts/check-drift.mjs --test --require-0046 --require-0047` đạt `53/53` bảng, `17/17` views, bảo toàn `INV-34` & `INV-40`.
- `SHD_RUN_DB_INTEGRATION=1` (`database.integration.test.ts`): `2/2 PASS`.
- E2E `node scripts/verify-li-biz-01b.mjs` dưới role thật `shd_app LOGIN` + `shd_staff_api LOGIN` (`0` lỗi `42501`): nạp đủ traffic Organic + `2` chiến dịch Paid UTM + cô lập `4` nhóm `data_origin` + Sổ chi phí (xác nhận `42501` khi ghi trực tiếp bảng, `403` cho `teacher`/`auditor` khi ghi) + đối soát `SQL === API === UI` cho 3 tầng CPL, Campaign Scorecard, PQL 4 nhóm và Content-to-Lead.
