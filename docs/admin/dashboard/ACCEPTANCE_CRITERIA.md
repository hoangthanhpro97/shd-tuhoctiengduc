# Tiêu chí Nghiệm thu Kiểm chứng Được (`AC-LI-P1` → `AC-LI-P7`)

- **Nguyên tắc kiểm định:** Mọi tiêu chí dưới đây **không dùng số liệu hard-code**; toàn bộ phải được chứng minh bằng unit test tự động, kiểm thử tích hợp trên transaction `BEGIN ... ROLLBACK` của PostgreSQL thật, kiểm thử RBAC negative, và các cổng CI bắt buộc của monorepo.

---

## 1. Tiêu chí theo Từng Phase

### Phase 1 (`AC-LI-P1`: Executive Overview, SVG Charts & Period Comparison)
| Mã | Tiêu chí kiểm chứng cụ thể | Phương pháp xác minh |
| :--- | :--- | :--- |
| `AC-LI-P1.01` | **Phạm vi đóng băng Web & DB:** `git diff --name-only -- apps/web packages` **rỗng 100%**; `0` migration mới; `exam-ui-freeze-guard.test.ts` PASS `9/9`. | CI diff check + Vitest guard. |
| `AC-LI-P1.02` | **So sánh kỳ trung thực (`Asia/Ho_Chi_Minh`):** Với 1 bản ghi phát sinh lúc `2026-12-01 23:30 UTC` (`2026-12-02 06:30 GMT+7`), hàm tổng hợp phải xếp vào ngày `2026-12-02`. Khi kỳ trước = `0` và kỳ này > `0`, trả `deltaType = 'new_baseline'` (không chia 0). Khi `range = 'all'`, `comparison = null`. | Unit test + SQL rollback integration test. |
| `AC-LI-P1.03` | **Smart Insights không hard-code:** Khi `gradedCount < 10` hoặc `S1 < 20`, danh sách insight tự động không chứa nhận định so sánh kỹ năng hay tỷ lệ rơi phễu, mà hiển thị thông báo thiếu cỡ mẫu. Khi seed `>= 10` bài trong transaction có chênh lệch `Lesen` vs `Hören >= 15%`, sinh đúng 1 insight khớp chênh lệch thật. | Vitest unit test + SQL rollback test. |
| `AC-LI-P1.04` | **Action Center theo quyền:** Mục cảnh báo `Hồ sơ <18 chờ phụ huynh` hoặc `Lead Hot` xuất hiện với `admin`/`advisor`/`dpo` và **tuyệt đối không xuất hiện** trong payload của `teacher`. Mọi mục Action Center `count > 0` có link hợp lệ trong `apps/admin`. | API RBAC test (`/api/v1/dashboard`). |

### Phase 2 (`AC-LI-P2`: Deep-dive Tabs, QH-01 Accuracy & Least Privilege)
| Mã | Tiêu chí kiểm chứng cụ thể | Phương pháp xác minh |
| :--- | :--- | :--- |
| `AC-LI-P2.01` | **Bảo toàn toàn bộ bất biến `QH-01`:** (1) `S1 >= S2 >= S3 >= S4 >= S5`; (2) `crm_links` có `OC-DEMO-%` bị loại khỏi `crmConfirmedCount`; (3) `crmSyncRatePct === null` khi chưa cấu hình CRM; (4) 6 chỉ số Consent độc lập không trộn `shd_education` vào `eligibleForCrmCount`; (5) Điểm B2 thấp không bị gán `A1`/`A2`. | Kế thừa & mở rộng `qh01-data-reconciliation.test.tsx`. |
| `AC-LI-P2.02` | **Tất cả KPI `NEED_TRACKING` & `BLOCKED` hiển thị `N/A` trung thực:** Khi `learning_events = 0` và chưa nối CRM/GA4, các KPI `LR-06`, `EN-01`, `EN-02`, `EN-04`, `EN-05`, `GR-07`, `OV-07`, `OV-08`, `GR-08`, `GR-09`, `GR-10` trả `null` / nhãn `N/A` kèm giải thích trạng thái, **0** số liệu giả. | API response schema validation test. |
| `AC-LI-P2.03` | **Kiểm soát PII tuyệt đối (`INV-34` & `INV-40`):** `teacher` gọi `GET /api/v1/dashboard?tab=growth` hoặc `overview` nhận `conversion: null`, không chứa bất kỳ SĐT/email/tên Lead nào; `auditor` nhận dữ liệu đầy đủ ở chế độ đọc không có nút đột biến. `check-drift.mjs` đạt EXIT `0`. | RBAC test + `node scripts/check-drift.mjs`. |
| `AC-LI-P2.04` | **Tách sạch Demo khỏi Production:** Trong `SHD_RUNTIME_STAGE=production`, `admin_demo_leads` không được truy vấn và không ảnh hưởng bộ đếm thật; trong `demo`, bộ đếm Demo tách riêng khỏi tỷ lệ phễu/Lead thật. | Env isolation test. |
| `AC-LI-P2.05` | **Thuần tiếng Việt nghiệp vụ & Minimal UI:** Không xuất hiện tên bảng DB (`exam_attempts`, `v_staff_learners`, `admin_demo_leads`, `crm_outbox`, `learning_events`) hay tiền tố `M01` trên HTML render cho người dùng; số liệu dùng `tabular-nums`; mỗi khung nhìn chỉ có tối đa 1 nút CTA chính màu `#DA2527`. | SSR markup test (`renderToStaticMarkup`). |

### Phase 3 (`AC-LI-P3`: Web Learning Event Tracking & Backfill)
| Mã | Tiêu chí kiểm chứng cụ thể | Phương pháp xác minh |
| :--- | :--- | :--- |
| `AC-LI-P3.01` | **Khóa cứng 7 file UI phòng thi đóng băng:** SHA-256 của cả 7 file trong `apps/web/tests/exam-ui-freeze-guard.test.ts` khớp 100% (`9/9 PASS`). | `pnpm test` (`exam-ui-freeze-guard`). |
| `AC-LI-P3.02` | **Chống rò rỉ PII & Đáp án ở `POST /api/v1/events`:** Gửi payload chứa `phone`, `email`, `fullName`, `otp`, `answerKey`, `selectedOption` bị từ chối với `HTTP 400`; payload hợp lệ `lesson_viewed` / `cta_clicked` ghi đúng vào `learning_events` qua `SECURITY DEFINER`. | API negative & integration tests (`@shd/web`). |
| `AC-LI-P3.03` | **Nối lại Audio & Timer RPC + Backfill sạch:** Phát audio trong bài thi ghi nhận dòng tăng `play_count` trong `attempt_audio_plays`; lưu đáp án kèm `time_spent_seconds` ghi đúng vào `attempt_answers`; `assets` sau backfill có `file_size_bytes > 0` mà không sửa đổi nội dung đáp án/câu hỏi (`verify-seed.mjs` vẫn giữ nguyên `31 exams, 1678 questions, 1678 answer keys`). | Integration test + `node scripts/verify-seed.mjs`. |

### Phase 4 (`AC-LI-P4`: Engagement, Cohort Retention & Heatmap)
| Mã | Tiêu chí kiểm chứng cụ thể | Phương pháp xác minh |
| :--- | :--- | :--- |
| `AC-LI-P4.01` | **Retention Cohort không bịa `0%` cho tương lai:** Cohort gia nhập cách thời điểm xem `< 7` ngày hoặc `< 30` ngày bắt buộc hiển thị trạng thái `Chưa đủ ngày` ở cột `D7` / `D30` thay vì `0%`. | Unit test logic cohort date cutoff (`GMT+7`). |
| `AC-LI-P4.02` | **Heatmap khớp dữ liệu thật theo múi giờ Việt Nam:** Tổng giá trị mọi ô trên lưới `7 × 24` khớp bằng đúng tổng lượt hoạt động trong kỳ lọc. | SQL aggregation equality test. |

### Phase 5 (`AC-LI-P5`: Academic Mastery Matrix & Export)
| Mã | Tiêu chí kiểm chứng cụ thể | Phương pháp xác minh |
| :--- | :--- | :--- |
| `AC-LI-P5.01` | **Tính nhất quán `Teil` & `Item Difficulty`:** Câu hỏi có `n < 10` lượt chấm không được lọt vào xếp hạng "Quá khó/Quá dễ"; xuất CSV ghi nhận sự kiện vào `admin_audit_logs` và bị chặn (`403`) với role không có quyền xuất dữ liệu định danh. | Unit test + Audit verification. |

### Phase 6 (`AC-LI-P6`: Proposal V3.0 Targets & Threshold Tuning)
| Mã | Tiêu chí kiểm chứng cụ thể | Phương pháp xác minh |
| :--- | :--- | :--- |
| `AC-LI-P6.01` | **Đối chiếu đúng mốc Proposal:** Số tiến độ `published / 47` và `Leads 30d / 350` khớp chính xác truy vấn DB; thay đổi ngưỡng cảnh báo chỉ cho phép `admin`, từ chối `403` với `teacher`/`advisor`/`auditor`. | RBAC + DB state assertion. |

### Phase 7 (`AC-LI-P7`: Tích hợp R2 `M09` CRM & `M12` GA4)
| Mã | Tiêu chí kiểm chứng cụ thể | Phương pháp xác minh |
| :--- | :--- | :--- |
| `AC-LI-P7.01` | **CRM Thật vs Legacy Demo:** Khi `M09` hoạt động, chỉ bản ghi xác nhận thật (`crm_outbox.status = 'delivered'` và `crm_links` không bắt đầu bằng `OC-DEMO-`) mới đẩy được bước `S5` lên `> 0`; sự kiện webhook trùng `external_event_id` bị chống trùng idempotent. | Integration & idempotency test. |

---

## 2. Cổng Kiểm định Bắt buộc Sau Mọi Phase Code

Không phase thực thi mã nguồn nào được coi là hoàn tất nếu chưa chạy và đạt 100% các lệnh kiểm định sau lần chỉnh sửa cuối cùng:

```powershell
node scripts/verify-seed.mjs
node scripts/check-drift.mjs
pnpm lint
pnpm typecheck
pnpm check:deps
pnpm check:secrets
pnpm test
pnpm --filter @shd/web build
pnpm --filter @shd/admin build
```
- **Điều kiện đạt thêm cho `check-drift.mjs`:** Phải trả Exit Code `0`, xác nhận `INV-34` (Zero-Direct-Write trên 14 bảng bảo mật) và `INV-40` (Zero direct `SELECT` trên `learners` / `guardians` cho `shd_staff_api`) đều **PASS**.
- **Điều kiện đạt thêm trên Neon Live / `next start` Smoke Test:** Đăng nhập bằng tài khoản nhân sự thật qua `/login`, kiểm chứng `GET /api/v1/dashboard` trả HTTP `200` cho cả 5 vai trò với payload phân tách đúng quyền (`401` khi chưa đăng nhập), không phát sinh lỗi `500` hoặc lỗi quyền PostgreSQL `42501`.
