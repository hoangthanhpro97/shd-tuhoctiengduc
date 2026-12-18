# WP-ACAD-01A — Báo cáo Đồng bộ 37/37 Đề & Metadata Audio R2

- **Mốc Bước 0 (`WP-SEO-01`):** Đã commit & push sẵn lên `origin/main` ở lượt trước (`b675fba` code + `03e2961` Handoff, `acef231..03e2961`).
- **Trạng thái `WP-ACAD-01A`:** Dừng ở working tree (chưa commit, chưa push, chưa chạy seed `37` đề hay `--apply` lên Neon DB). `0` migration DB mới.
- **7 tệp phòng thi đóng băng:** Giữ nguyên 100% (`exam-ui-freeze-guard.test.ts` `9/9 PASS`).

## 1. Kiểm kê & Bổ sung `6` đề mới (`31 → 37` đề)

Tất cả `6` đề nằm ngoài tập `31` đề seed cũ trong `content/exams/` đều thuộc chuẩn **ÖSD B2** (tổng cộng `+6` đề, `+138` câu hỏi / khóa đáp án, `+12` tệp audio):

| Tệp JSON | Slug / Exam ID | Sections | Câu / Key | Policy điểm | Audio (2 tệp/đề) | Vấn đề `seed-preflight` trước khi bổ sung |
|---|---|---:|---:|---|---|---|
| `osd-b2-test-05.json` | `osd-b2-test-05` | 6 | 23 / 23 | L:20 / H:20 | `test-05-aufgabe-1..2.mp3` | Thiếu 3 `publicExplanation` (`L_Q02`, `H_Q01`, `H_Q02`) |
| `osd-b2-test-06.json` | `osd-b2-test-06` | 6 | 23 / 23 | L:20 / H:20 | `test-06-aufgabe-1..2.mp3` | Thiếu 2 `publicExplanation` (`H_Q01`, `H_Q02`) *(xem lưu ý dưới)* |
| `osd-b2-test-07.json` | `osd-b2-test-07` | 6 | 23 / 23 | L:20 / H:20 | `test-07-aufgabe-1..2.mp3` | Thiếu 2 `publicExplanation` (`H_Q01`, `H_Q02`) |
| `osd-b2-test-08.json` | `osd-b2-test-08` | 6 | 23 / 23 | L:20 / H:20 | `test-08-aufgabe-1..2.mp3` | Thiếu 2 `publicExplanation` (`H_Q01`, `H_Q02`) |
| `osd-b2-test-09.json` | `osd-b2-test-09` | 6 | 23 / 23 | L:20 / H:20 | `test-09-aufgabe-1..2.mp3` | Thiếu 2 `publicExplanation` (`H_Q01`, `H_Q02`) |
| `osd-b2-test-10.json` | `osd-b2-test-10` | 6 | 23 / 23 | L:20 / H:20 | `test-10-aufgabe-1..2.mp3` | Thiếu 2 `publicExplanation` (`H_Q01`, `H_Q02`) |

- **Đã xử lý:** Điền `13` `publicExplanation` mẫu còn thiếu trong `osd-b2-test-05..10.json` khớp chính xác với `serverGradingKeys` (`correctOption`, `citation`, `trapExplanationVi`), giữ nguyên 100% SHA-256 của `31` đề cũ.
- **Lưu ý học thuật (cần QA riêng, chưa sửa key):** Trong `osd-b2-test-06.json`, `publicExplanation` có sẵn trên `OSD_B2_T6_L_Q01` ghi đáp án `C` nhưng `serverGradingKeys` là `B`; `OSD_B2_T6_L_Q02` ghi `B` nhưng `serverGradingKeys` là `A`. Không tự ý sửa `serverGradingKeys` khi chưa đối chiếu sách gốc.
- **Cập nhật seed & verify:**
  - Tách rõ `SeedProfile = 'baseline-8' | 'full'` tại `packages/db/src/seed/seed-types.ts` và `seed-preflight.ts` (`BASELINE_8_SEED_FILES`: `8` đề / `298` câu; `FULL_CATALOG_SEED_FILES`: `37` đề / `1816` câu), bổ sung kiểm tra trùng `slug`.
  - Cập nhật `packages/db/src/seed/seed-runner.ts` (`--baseline-8` / `--full`, trả kết quả `seeded` / `skippedUnchanged`, bảo toàn `mime_type` / `file_size_bytes` khi re-seed).
  - Cập nhật `scripts/verify-seed.mjs` (hỗ trợ `--test`, `--baseline-8`, `--full`), `scripts/setup-test-db.mjs` và `packages/db/tests/integration/database.integration.test.ts` (mặc định `baseline-8`, hỗ trợ `SHD_SEED_PROFILE=full`).

## 2. Đồng bộ Metadata Audio R2 & Liên kết `learning_lessons.audio_asset_id`

- **Tạo mới `scripts/sync-r2-media-metadata.mjs`** (idempotent, mặc định `--dry-run`, hỗ trợ `--apply`, `--test`, `--concurrency=N`, `--force-head`, `--mark-missing`, `--create-missing-assets`, `--no-dotenv`):
  - **Pha 1 (`assets`):** Gọi S3 `HeadObject` tới R2 (tự bật `forcePathStyle` cho endpoint `127.0.0.1`/`localhost`) để cập nhật `file_size_bytes`, `mime_type`, `sha256_checksum` (giữ nguyên SHA-256 64 ký tự nếu đã có, chỉ điền ETag khi `NULL`) và `upload_status = 'verified'`. Khi thiếu credentials → trả `skipped_no_r2_creds`, `updatedCount = 0`, tuyệt đối không bịa số.
  - **Pha 2 (`learning_lessons`):** Đối chiếu `audioUrl` / `storage_key` / `audioUrlMale` / `audioUrlFemale` / `/api/v1/media/stream?path=...` cho 4 loại `hoeren`, `diktat`, `shadowing`, `sprechen` đang `audio_asset_id IS NULL`.
- **Tình trạng `117` audio R2 & `22/32` bài học âm thanh (Trước / Sau):**
  - **Kiểm chứng thực thi trên Docker `shd_test` (mock S3 responder cục bộ, `128` audio của `37` đề + `2` tệp thử nghiệm + `4` bài học thử nghiệm):**
    - Không có R2 creds (`--no-dotenv --dry-run`): `skipped_no_r2_creds`, `candidatesCount: 128`, `updatedCount: 0`.
    - Mock S3 `--dry-run`: `130` audio candidates → `wouldUpdate: 129`, `notFound: 1`, `updated: 0`; `4` bài học → `wouldLink: 3`, `noAudioRef: 1`, `linked: 0`.
    - Mock S3 `--apply` lần 1: `audioMissingSize` giảm **`130 → 1`** (`129` tệp có byte, `1` tệp 404 giữ nguyên `NULL`); `audioLessonsMissingFk` giảm **`4 → 1`** (liên kết `hoeren`, `diktat`, `shadowing`; `sprechen` không có `audioUrl` giữ `NULL`).
    - Mock S3 `--apply` lần 2: `updated: 0`, `linked: 0` (idempotent tuyệt đối).
    - Truy vấn đối soát dưới `shd_staff_api`: `lessons_missing_fk: 1`, `audio_missing_size: 1`, `audio_with_size: 129` (`0` lỗi `42501`).
  - **Kiểm kê tĩnh đối chiếu Neon (Neon CHƯA bị chỉnh sửa trong gói này):**
    - Mốc Neon trước đồng bộ: `117` tệp audio thiếu `file_size_bytes` (sau khi seed đủ `37` đề sẽ thành `128` tệp audio đề thi từ `content/exams/`). Biến `R2_*` đã có mặt trong `.env` cục bộ.
    - Mốc `22/32` bài học âm thanh (`apps/admin/lib/server/static-learning-importer.ts`): gồm `2` `hoeren` (có sẵn path khớp `assets` đề thi → liên kết ngay bằng `--apply`), `11` `diktat` (trỏ `/audio/diktat/*.mp3`, nằm ngoài `assets` đề thi → liên kết bằng `--create-missing-assets --apply` khi R2 `HeadObject` xác nhận tồn tại), và `9` `sprechen` (`0` `audioUrl` trong payload → báo trung thực `noAudioReferenceInPayload`, giữ `NULL` cho tới khi nạp MP3).
- **Cải thiện `@shd/admin` & `@shd/web`:**
  - `apps/admin/lib/server/dashboard-deep-analytics.ts`: bổ sung `'shadowing'` vào bộ đếm `audio_lessons_missing_fk` và `missing_audio_fk_cnt`.
  - `apps/admin/components/dashboard/ContentIntelligenceTab.tsx`: giữ hiển thị số bài thiếu liên kết FK ngay cả khi `audioMissingSizeCount === 0`.
  - `apps/admin/lib/server/lessons-service.ts`: mở rộng `extractAudioUrlFromPayload` / `resolveAudioAssetId` (hỗ trợ `storageKey`/`storage_key`/`audioUrlMale`/`audioUrlFemale`/`/api/v1/media/stream`).
  - `apps/admin/lib/server/media-service.ts`: tính thêm tham chiếu `learning_lessons.audio_asset_id` trong `listMediaVault` để `orphanCount` khớp với dashboard.
  - `apps/web/lib/server/exam-service.ts`, `catalog-service.ts`, `exam-answer-key-loader.ts`, `apps/web/app/api/v1/attempts/route.ts`: khi đề đã có trong DB (dù `published`, `draft`/`archived` hay `is_active = false`), DB là nguồn duy nhất — không rơi về static JSON và không rơi về RAM fallback kể cả khi `ALLOW_LOCAL_FALLBACK=true`.

## 3. Kết quả kiểm định

| Hạng mục | Kết quả |
|---|---|
| `exam-ui-freeze-guard.test.ts` | **9/9 PASS** |
| `pnpm test` | **59 passed \| 1 skipped (60)** · **325 passed \| 2 skipped (327)** |
| `pnpm lint` / `pnpm typecheck` / `pnpm check:deps` | **PASS** (`0` lỗi; `164` modules) |
| `pnpm check:secrets` + scan tệp mới | **PASS** (`837` tracked files + tệp mới, `0` vi phạm) |
| `pnpm --filter @shd/web build` & `@shd/admin build` | **PASS** (Exit `0`) |
| Docker `shd_test` seed `37/37` + idempotent | **PASS** (`37/1816/1816`, lần 2 `0 written, 37 unchanged skipped`; bảo toàn nguyên vẹn `104` `exam_attempts` và `68` `results`) |
| Docker `shd_test` `check-drift.mjs --test` | **PASS** (`54/54` bảng, `17/17` views, `0044..0048`) |
| `SHD_RUN_DB_INTEGRATION=1 SHD_SEED_PROFILE=full` | **2/2 PASS** |

- **Trạng thái DB hiện tại:** Docker `shd_test` đang ở Migration `0048` với `37/37` đề (`104` attempts / `68` results được bảo toàn; chạy `node scripts/setup-test-db.mjs --reset --seed-baseline-8` nếu muốn đưa về `baseline-8` sạch). Neon DB **chưa chạm** (giữ nguyên `0048`, `31/1678/1678`).
