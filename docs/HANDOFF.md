# SHD TỰ HỌC TIẾNG ĐỨC — HANDOFF

- **Branch / HEAD:** `main` @ `b675fba` (`WP-SEO-01` đã chốt commit, chuẩn bị push `origin/main`).
- **Database:** `0` migration mới. Docker `shd_test` & Neon cùng ở Migration `0048` (`54/54` bảng, `17/17` views).

## Mốc gần nhất: `WP-SEO-01` (`b675fba`)
- **Phạm vi:** Chỉ `apps/web/**` + `docs/web/WP_SEO_01_GEO_MOBILE_REPORT.md` + `docs/HANDOFF.md`. Không chạm `apps/admin/**`, `packages/**`, hay 7 tệp phòng thi đóng băng.
- **SEO nền tảng:** `apps/web/app/robots.ts`, `apps/web/app/sitemap.ts` (`force-dynamic`, lọc bỏ `draft`/`archived`/`is_active=false`), `apps/web/lib/seo/metadata.ts` (`canonical`, `hreflang="vi-VN"`, OG/Twitter, `NOINDEX_ROBOTS` cho tuyến riêng tư/phòng thi/đáp án).
- **GEO / AI Search:** `apps/web/lib/seo/structured-data.ts` & `apps/web/components/seo/JsonLd.tsx` (escape `</script>` XSS, zero answer-key leak, `Organization`/`EducationalOrganization`/`WebSite`, `BreadcrumbList`, `Quiz` + `FAQPage`, `Course`/`LearningResource` miễn phí 100%, `EXAM_TRADEMARK_DISCLAIMER`).
- **Mobile-first (`390×844`):** `0px` tràn ngang trên 16/16 tuyến công khai & 3/3 tuyến riêng tư (`Playwright` + `shd_test`), vùng chạm `>= 44px`, giữ nguyên Desktop `1366×768`.

## Kiểm định đã PASS
- `exam-ui-freeze-guard.test.ts`: `9/9 PASS`; `wp-seo-01-geo-mobile.test.tsx`: `7/7 PASS`; `pnpm test`: `58 passed | 1 skipped (59)`.
- `pnpm lint`, `pnpm typecheck`, `pnpm check:deps`, `pnpm check:secrets`, `pnpm --filter @shd/web build`: PASS.
