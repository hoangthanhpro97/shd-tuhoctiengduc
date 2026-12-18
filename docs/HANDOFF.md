# SHD TỰ HỌC TIẾNG ĐỨC — HANDOFF

- **Branch / HEAD:** `main` @ `bafdc66` (`WP-ACAD-01A` đã áp dụng lên Neon & sẵn sàng đồng bộ `origin/main`).
- **Database (Neon & Docker `shd_test`):** Migration `0048` (`54/54` bảng, `17/17` views, `check-drift.mjs` PASS).
  + **Catalog đề thi:** `37/37` đề đã xuất bản (`37/1816/1816` questions & answer_keys, bổ sung `osd-b2-test-05..10`, bảo toàn `9` `exam_attempts` và `2` `results` trên Neon).
  + **Media R2 & Lessons:** `128/129` audio assets có đủ `file_size_bytes` / `mime_type` / `checksum` (`921,795,391` bytes; còn `1` file thiếu trên R2: `osd-b2/test-01-teil-1.mp3`); `2/22` bài học âm thanh đã nối `audio_asset_id` (`11` bài `diktat` chưa có asset `/audio/diktat/nam-*.mp3` trong bảng `assets`, `9` bài `sprechen` không có audio ref).

## Đã hoàn thành gần nhất (`WP-ACAD-01A`)
- Đồng bộ đủ `37/37` đề lên PostgreSQL (`seed-runner.ts --full`, `verify-seed.mjs --full`), tách rõ mốc `baseline-8` cho `shd_test`.
- Script idempotent `scripts/sync-r2-media-metadata.mjs` (`--dry-run` / `--apply`) đồng bộ R2 `HeadObject` và liên kết `audio_asset_id`.
- Báo cáo chi tiết: `docs/admin/WP_ACAD_01A_CATALOG_MEDIA_SYNC_REPORT.md`.

## Lưu ý cho chặng tiếp theo
- Tiền tồn tại: `OSD_B2_T6_L_Q01` & `Q02` trong `osd-b2-test-06.json` giữ nguyên theo phạm vi (không sửa ở `WP-ACAD-01A`).
- Bảo toàn 7 tệp phòng thi đóng băng (`exam-ui-freeze-guard.test.ts` `9/9 PASS`).
