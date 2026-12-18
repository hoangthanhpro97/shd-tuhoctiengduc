# SHD TỰ HỌC TIẾNG ĐỨC — HANDOFF

- **Branch / HEAD:** `main` @ `acef231` (đồng bộ `origin/main`).
- **Database:** `0` migration mới. Docker `shd_test` & Neon cùng ở Migration `0048` (`54/54` bảng, `17/17` views).

## Trạng thái hiện tại: `WP-SEO-01` (Working tree — chờ PO duyệt)
- **Phạm vi:** Chỉ sửa `apps/web/**` + `docs/web/WP_SEO_01_GEO_MOBILE_REPORT.md` + `docs/HANDOFF.md`. Không chạm `apps/admin/**`, `packages/**`, hay 7 tệp phòng thi đóng băng.
- **SEO nền tảng:**
  - Thêm `apps/web/app/robots.ts` (chặn `/api/`, `/lam-bai/`, `/ket-qua/`, `/tai-khoan`, `/hoc-tap`).
  - Thêm `apps/web/app/sitemap.ts` (`force-dynamic`) + `apps/web/lib/seo/sitemap-builder.ts` sinh động từ DB/catalog thật, lọc bỏ `draft`/`archived`/`is_active=false` qua `listNonPublishedExamSlugsFromDatabase` & `listNonPublishedLearningSlugsFromDatabase`.
  - Thêm `apps/web/lib/seo/metadata.ts` (`canonical`, `hreflang="vi-VN"`, OG, Twitter, `NOINDEX_ROBOTS`, `OSD_STABILITY_NOTE`, `EXAM_TRADEMARK_DISCLAIMER`).
- **GEO / AI Search (JSON-LD — Zero Answer-Key Leak):**
  - Thêm `apps/web/lib/seo/structured-data.ts` & `apps/web/components/seo/JsonLd.tsx` (escape `</script>` XSS, allowlist-only + lọc khóa đáp án/lời giải khóa).
  - Nhúng `Organization`/`EducationalOrganization`/`WebSite`, `BreadcrumbList`, `Quiz` + `FAQPage` (ÖSD/Goethe/telc & `/de-thi/[slug]`), `Course`/`LearningResource` (`isAccessibleForFree: true`, không niêm yết giá).
  - Gắn `EXAM_TRADEMARK_DISCLAIMER` tại `SiteFooter.tsx` và `noindex` cho toàn bộ tuyến riêng tư/phòng thi/đáp án.
- **Mobile-first (`390×844`):**
  - Khóa `overflow-x-clip`, chuẩn hóa vùng chạm `>= 44px`, sửa sidebar `sticky` → `lg:sticky` trên `bai-mau-sprechen/[slug]`, gom bộ lọc di động (có bộ đếm), xếp `ExamSectionMatrix` 2 cột + CTA dính đáy trên `/de-thi/[slug]`, chỉnh `ShadowingWorkspace` & `.result-*` trong `globals.css`. Giữ nguyên desktop `1366×768`.

## Kiểm định đã PASS
- `git diff HEAD --name-only -- apps/admin packages`: rỗng.
- `exam-ui-freeze-guard.test.ts`: `9/9 PASS`; `wp-seo-01-geo-mobile.test.tsx`: `7/7 PASS`.
- `pnpm test`: `58 passed | 1 skipped (59)`, `319 passed | 2 skipped (321)`.
- `pnpm lint` (`0` lỗi), `pnpm typecheck`, `pnpm check:deps`, `pnpm check:secrets` + scan tệp mới (`0` vi phạm), `pnpm --filter @shd/web build`.
- Playwright trên Docker `shd_test` (`shd_app`, `0` fallback DB, `0` lỗi `42501`): `/robots.txt` `200`, `/sitemap.xml` `200` (`378` URL), 16/16 tuyến công khai `0px` tràn ngang (`390×844` & `1366×768`), JSON-LD/canonical/hreflang hợp lệ, 3/3 tuyến riêng tư có `noindex`.

## Việc tiếp theo
- Chờ PO duyệt báo cáo `docs/web/WP_SEO_01_GEO_MOBILE_REPORT.md` để chốt commit & push `WP-SEO-01` (không cần migrate Neon).
