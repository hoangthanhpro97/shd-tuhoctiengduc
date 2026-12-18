# WP-SEO-01 — Báo cáo SEO, GEO (AI Search) & Mobile-First (`@shd/web`)

- **Phạm vi:** Chỉ trong `apps/web/**` (`0` thay đổi tại `apps/admin/**`, `packages/**`, `0` migration DB mới).
- **Trạng thái Git:** Dừng ở working tree (base HEAD `acef231`, chưa commit, chưa push, chưa chạm Neon DB).
- **7 tệp phòng thi đóng băng:** Giữ nguyên 100% (`exam-ui-freeze-guard.test.ts` `9/9 PASS`).

## 1. Hạng mục đã triển khai

### 1.1. Tầng kỹ thuật SEO nền tảng
- `apps/web/lib/seo/metadata.ts`: Chuẩn hóa `getSiteUrl()`, `toAbsoluteUrl()`, `buildPublicMetadata()` (`title`, `description`, `canonical`, `alternates.languages['vi-VN' | 'x-default']`, `OpenGraph`, `Twitter summary_large_image`), `NOINDEX_ROBOTS`, thông điệp ổn định kỳ thi ÖSD (`OSD_STABILITY_NOTE`, không khẳng định telc đóng cửa hoàn toàn) và `EXAM_TRADEMARK_DISCLAIMER`.
- `apps/web/app/robots.ts`: Cho phép `/` và chặn `/api/`, `/lam-bai/`, `/ket-qua/`, `/tai-khoan`, `/hoc-tap`; trỏ `sitemap` tới `/sitemap.xml`.
- `apps/web/lib/seo/sitemap-builder.ts` & `apps/web/app/sitemap.ts` (`force-dynamic`): Sinh động từ `listPublicExams()`, `listPublishedDiktatCatalog()`, `listPublishedWritingTasks()`, `listPublishedSpeakingTasks()`, `listPublishedSkillExercises('Lesen' | 'Hoeren')` và `examBookSets`/`buildGoetheBookSets()`.
- Bổ sung `listNonPublishedExamSlugsFromDatabase()` (`apps/web/lib/server/exam-service.ts`) và `listNonPublishedLearningSlugsFromDatabase()` (`apps/web/lib/server/learning-content-service.ts`) để loại trừ tuyệt đối bản ghi `draft`, `archived`, `is_active = false` (kể cả khi tồn tại trong JSON tĩnh) và slug `synthetic`/`demo` khỏi sitemap.
- Cập nhật `apps/web/app/layout.tsx` (`metadataBase`, `title.template`, OG/Twitter/hreflang) và áp dụng `NOINDEX_ROBOTS` cho `/hoc-tap`, `/tai-khoan` (qua `apps/web/app/(public)/tai-khoan/layout.tsx`), `/ket-qua/[attemptId]`, `/lam-bai/[attemptId]`, `/de-thi/[slug]/de-va-dap-an`, `/de-thi/[slug]/giai-thich`, `/luyen-doc/[slug]/lam-bai`, `/luyen-nghe/[slug]/lam-bai`.

### 1.2. Động cơ GEO / AI Search (JSON-LD — Zero Answer-Key Leak)
- `apps/web/lib/seo/structured-data.ts` & `apps/web/components/seo/JsonLd.tsx`:
  - `serializeJsonLd()` lọc đệ quy các khóa đáp án/lời giải khóa (`serverGradingKeys`, `answer_key`, `correctOption`, `trapExplanationVi`, `access: 'locked'`, `isPublicPreview: false`) và escape `<`, `>`, `&`, `U+2028`, `U+2029` chống XSS `</script>`.
  - `buildOrganizationAndWebsiteJsonLd()` (`Organization` + `EducationalOrganization` + `WebSite` kèm `SearchAction` `/de-thi?q={search_term_string}`) nhúng tại `apps/web/app/(public)/layout.tsx`.
  - `buildExamQuizJsonLd()` (`Quiz`, `isAccessibleForFree: true`, chỉ allowlist `publicExplanation` tối đa 2 câu mẫu mở mỗi phần, không có `acceptedAnswer`) + `buildFaqPageJsonLd()` (`FAQPage`) nhúng trên `/de-thi/osd`, `/de-thi/goethe`, `/de-thi/telc` và `/de-thi/[slug]`.
  - `buildBreadcrumbJsonLd()` & `buildLearningResourceJsonLd()` (`Course` / `LearningResource`, `isAccessibleForFree: true`, không niêm yết giá thương mại) nhúng trên `/`, `/de-thi`, `/de-thi/a1-a2`, `/chep-chinh-ta`, `/chep-chinh-ta/[slug]` (chỉ bọc ngoài `DiktatWorkspace`), `/luyen-doc/**`, `/luyen-nghe/**`, `/bai-mau/**`, `/bai-mau-schreiben/**`, `/bai-mau-sprechen/**`.
- Hiển thị `EXAM_TRADEMARK_DISCLAIMER` tại `apps/web/components/SiteFooter.tsx` và `OSD_STABILITY_NOTE` cân bằng tại `ExamProviderSummary.tsx` (trang `/de-thi/telc`).

### 1.3. Tối ưu Mobile-first (`390×844`, giữ nguyên Desktop `1366×768`)
- Khóa tràn ngang (`overflow-x-clip`) và bố cục thích ứng tại `HomePage.tsx`, `ExamCatalog.tsx`, `OsdAcademicPage.tsx`, `GoetheAcademicPage.tsx`, `ExamProviderSummary.tsx`, `ExamDetailView.tsx`, `SkillCatalogLayout.tsx`, `DiktatCatalogView.tsx`, `ModelAnswersHub.tsx`, `LearningDetail.tsx`, `ResultClient.tsx`, `bai-mau-schreiben/[slug]/page.tsx`, `bai-mau-sprechen/[slug]/page.tsx` (sửa 2 sidebar `sticky` → `lg:sticky`).
- Đảm bảo vùng chạm `>= 44px` trên mobile (`< 760px` / `< 1024px`) cho `.menu-button`, `.header-icon-button`, `.header-login`, `MobileNavigation.tsx`, nút Share/PDF & CTA dính đáy `ExamDetailView.tsx`, thanh lọc ngang cuộn được (`ExamCatalog`, `OsdAcademicPage`), phân trang (`SkillPagination`, `ModelAnswersHub`), `ExamSectionMatrix.tsx` (xếp `grid-cols-2` gọn trên mobile), `ShadowingWorkspace.tsx` (ngắt dòng câu tiếng Đức, nút nghe/thu `>= 44px`) và khối `.result-*` / `.review-*` / `.provider-summary-*` trong `apps/web/app/globals.css`.
- Thu gọn hộp bộ lọc trên mobile (`< lg`) có nút bật/tắt kèm bộ đếm tại `SkillFilterSidebar.tsx`, `DiktatCatalogView.tsx`, `ModelAnswersHub.tsx` (desktop giữ nguyên cột trái cố định).

## 2. Kết quả kiểm định

| Hạng mục | Lệnh / Phạm vi | Kết quả |
|---|---|---|
| Scope boundary | `git diff HEAD --name-only -- apps/admin packages` | Rỗng (`0` tệp) |
| Freeze guard | `pnpm exec vitest run apps/web/tests/exam-ui-freeze-guard.test.ts` | **9/9 PASS** |
| Unit test SEO/GEO | `pnpm exec vitest run apps/web/tests/wp-seo-01-geo-mobile.test.tsx` | **7/7 PASS** |
| Toàn bộ unit test | `pnpm test` | **58 passed \| 1 skipped (59)** · **319 passed \| 2 skipped (321)** |
| Lint | `pnpm lint` | **PASS** (`0` lỗi, `0` cảnh báo) |
| Typecheck | `pnpm typecheck` & `pnpm --filter @shd/web exec tsc --noEmit -p tsconfig.typecheck.json` | **PASS** (Exit `0`) |
| Dependency cruiser | `pnpm check:deps` | **PASS** (`161` modules, `0` vi phạm) |
| Secrets scan | `pnpm check:secrets` + `scanContentForSecrets` trên 8 tệp mới + báo cáo | **PASS** (`0` vi phạm) |
| Build `@shd/web` | `pnpm --filter @shd/web build` | **PASS** (Exit `0`, `/robots.txt` static, `/sitemap.xml` dynamic) |
| Playwright + Docker `shd_test` | Kết nối trực tiếp `shd_app@shd_test` (`0` fallback DB, `0` lỗi `42501`), `390×844` & `1366×768` | **PASS** (`0` lỗi): `/robots.txt` `200`, `/sitemap.xml` `200` (`378` URL, `0` URL cấm), **16/16** tuyến công khai `200 OK` · **`0px` tràn ngang** · JSON-LD hợp lệ · `canonical` & `hreflang="vi-VN"` đầy đủ · `.menu-button` `44×44px`; **3/3** tuyến riêng tư (`/hoc-tap`, `/tai-khoan`, `/ket-qua/...`) có `noindex` & `0px` tràn ngang |

## 3. Phân biệt trạng thái DB / Runtime
- **Docker `shd_test`:** Đã kiểm thử runtime thật dưới `shd_app` (`8` đề xuất bản, `0` non-published, `0` lỗi `42501`, `0` fallback tĩnh); vẫn ở Migration `0048`.
- **Neon DB:** Chưa chạm (giữ nguyên Migration `0048`, `54/54` bảng, `17/17` views).
- **Working tree:** Sẵn sàng chờ Product Owner duyệt trước khi commit và push.
