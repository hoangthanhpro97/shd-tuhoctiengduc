# SHD TỰ HỌC TIẾNG ĐỨC — HANDOFF

- **Branch / HEAD:** `main` @ `03e2961` (`WP-SEO-01` đã push: `b675fba` code + `03e2961` Handoff).
- **Database:** `0` migration mới. Docker `shd_test` ở `0048` (`37/1816/1816`, bảo toàn `104` attempts / `68` results). Neon DB **chưa chạm** (`0048`, `31/1678/1678`).

## Trạng thái hiện tại: `WP-ACAD-01A` (Working tree — chờ PO duyệt)
- **Seed `37/37` đề:** Bổ sung `6` đề ÖSD B2 (`osd-b2-test-05..10.json`, `+138` câu → `1816` câu/key), điền `13` `publicExplanation` mẫu thiếu (khớp `serverGradingKeys`, không đổi SHA-256 của `31` đề cũ). Tách mốc `baseline-8` (`8/298/298`) và `full` (`37/1816/1816`) trong `packages/db/src/seed/seed-preflight.ts`, `seed-runner.ts`, `scripts/verify-seed.mjs`, `scripts/setup-test-db.mjs` và `database.integration.test.ts` (`SHD_SEED_PROFILE`).
- **Lưu ý học thuật:** `osd-b2-test-06.json` có sẵn lệch `publicExplanation` vs `serverGradingKeys` tại `L_Q01` (`C` vs `B`) và `L_Q02` (`B` vs `A`) — cần QA sách gốc trước khi sửa.
- **Đồng bộ R2 & `audio_asset_id`:** Tạo `scripts/sync-r2-media-metadata.mjs` (`--dry-run` / `--apply`, `--no-dotenv`, `--create-missing-assets`, trả `skipped_no_r2_creds` khi thiếu creds, không bịa byte). Trên `22/32` bài học âm thanh tĩnh: `2` `hoeren` khớp `assets`, `11` `diktat` cần `--create-missing-assets`, `9` `sprechen` chưa có `audioUrl`.
- **Admin & Web:**
  - `dashboard-deep-analytics.ts`: thêm `'shadowing'` vào đếm `audio_lessons_missing_fk`.
  - `ContentIntelligenceTab.tsx`: giữ hiển thị số bài thiếu FK sau khi đủ metadata byte.
  - `lessons-service.ts` & `media-service.ts`: mở rộng match URL audio và tính `learning_lessons` vào tham chiếu `listMediaVault`.
  - `apps/web` (`exam-service.ts`, `catalog-service.ts`, `exam-answer-key-loader.ts`, `api/v1/attempts/route.ts`): bỏ fallback JSON/RAM khi đề đã tồn tại trong DB (kể cả `archived`/`inactive`).

## Kiểm định đã PASS
- `exam-ui-freeze-guard.test.ts`: `9/9 PASS`; `pnpm test`: `59 passed | 1 skipped (60)`, `325 passed | 2 skipped (327)`.
- `pnpm lint`, `pnpm typecheck`, `pnpm check:deps`, `pnpm check:secrets` + scan tệp mới, `@shd/web build`, `@shd/admin build`: PASS.
- Docker `shd_test`: seed `37/37` + re-seed idempotent (`0 written, 37 unchanged skipped`), `verify-seed --full`, `sync-r2-media-metadata` (`skipped_no_r2_creds` + mock S3 `dry-run`/`apply` x2), `check-drift --test` (`54/54` bảng, `17/17` views), `SHD_RUN_DB_INTEGRATION=1 SHD_SEED_PROFILE=full` (`2/2 PASS`).

## Việc tiếp theo
- Chờ PO duyệt báo cáo `docs/admin/WP_ACAD_01A_CATALOG_MEDIA_SYNC_REPORT.md` để commit/push `WP-ACAD-01A` và chạy seed `37/37` + `sync-r2-media-metadata.mjs --apply` lên Neon.
