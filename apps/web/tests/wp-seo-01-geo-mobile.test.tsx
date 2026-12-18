import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import robots from '../app/robots';
import {
  EXAM_TRADEMARK_DISCLAIMER,
  buildPublicMetadata,
  getSiteUrl,
} from '../lib/seo/metadata';
import { buildSitemapEntries } from '../lib/seo/sitemap-builder';
import {
  buildBreadcrumbJsonLd,
  buildExamDetailFaqs,
  buildExamQuizJsonLd,
  buildFaqPageJsonLd,
  buildLearningResourceJsonLd,
  buildOrganizationAndWebsiteJsonLd,
  buildProviderFaqs,
  serializeJsonLd,
} from '../lib/seo/structured-data';
import { JsonLd } from '../components/seo/JsonLd';
import { SiteFooter } from '../components/SiteFooter';
import { ShadowingWorkspace } from '../components/diktat/ShadowingWorkspace';
import { DEFAULT_NAVIGATION_FOOTER_CONFIG } from '@shd/contracts';

vi.mock('../lib/server/catalog-service', () => ({
  listPublicExams: vi.fn(async () => [
    {
      examId: 'OSD-B1-01',
      slug: 'osd-b1-test-01',
      title: 'ÖSD B1 Modelltest 01',
      providerFormat: 'ÖSD Zertifikat',
      cefrLevel: 'B1',
      durationMinutes: 90,
      passPercentage: 60,
      questionCount: 40,
      sectionCount: 2,
    },
    {
      examId: 'OSD-B1-ARCH',
      slug: 'osd-b1-archived-static',
      title: 'ÖSD B1 Archived',
      providerFormat: 'ÖSD Zertifikat',
      cefrLevel: 'B1',
      durationMinutes: 90,
      passPercentage: 60,
      questionCount: 40,
      sectionCount: 2,
    },
  ]),
}));

vi.mock('../lib/server/exam-service', () => ({
  listNonPublishedExamSlugsFromDatabase: vi.fn(
    async () => new Set(['osd-b1-archived-static', 'osd-b1-draft-01']),
  ),
}));

vi.mock('../lib/server/learning-content-service', () => ({
  listPublishedDiktatCatalog: vi.fn(async () => [
    {
      slug: 'diktat-b1-alltag',
      title: 'Diktat B1 Alltag',
      level: 'B1',
      questions: 10,
      duration: '08:00',
      subtitle: 'Alltag',
      mode: 'diktat',
      displayOrder: 1,
    },
    {
      slug: 'diktat-b1-draft-hidden',
      title: 'Diktat Draft',
      level: 'B1',
      questions: 5,
      duration: '04:00',
      subtitle: 'Draft',
      mode: 'diktat',
      displayOrder: 2,
    },
  ]),
  listPublishedWritingTasks: vi.fn(async () => [{ slug: 'goethe-b1-schreiben-01' }]),
  listPublishedSpeakingTasks: vi.fn(async () => [{ slug: 'goethe-b1-sprechen-01' }]),
  listPublishedSkillExercises: vi.fn(async (skill: string) =>
    skill === 'Lesen' ? [{ slug: 'osd-b1-lesen-01' }] : [{ slug: 'osd-b1-hoeren-01' }],
  ),
  listNonPublishedLearningSlugsFromDatabase: vi.fn(
    async () => new Set(['diktat-b1-draft-hidden']),
  ),
}));

describe('WP-SEO-01: Technical SEO, GEO JSON-LD & Mobile-first guards', () => {
  it('robots.ts allows public routes, disallows private routes, and exposes sitemap', () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];
    const wildcard = rules.find((rule) => rule.userAgent === '*');
    expect(wildcard).toBeDefined();
    expect(wildcard?.allow).toBe('/');
    const disallow = Array.isArray(wildcard?.disallow)
      ? wildcard.disallow
      : wildcard?.disallow
        ? [wildcard.disallow]
        : [];
    expect(disallow).toEqual(
      expect.arrayContaining(['/api/', '/lam-bai/', '/ket-qua/', '/tai-khoan', '/hoc-tap']),
    );
    expect(config.sitemap).toBe(`${getSiteUrl()}/sitemap.xml`);
  });

  it('sitemap builder includes published routes and strictly excludes draft, archived, inactive, and private entries', () => {
    const entries = buildSitemapEntries({
      exams: [
        { slug: 'osd-b1-test-01', status: 'published', isActive: true },
        { slug: 'osd-b1-test-draft', status: 'draft', isActive: true },
        { slug: 'osd-b1-test-archived', status: 'archived', isActive: true },
        { slug: 'osd-b1-test-inactive', status: 'published', isActive: false },
        { slug: 'synthetic-demo-exam', status: 'published', isActive: true },
        { slug: 'osd-b1-static-archived-in-db' },
      ],
      bookSets: [
        { slug: 'osd-b1-set-published', examSlugs: ['osd-b1-test-01'] },
        { slug: 'osd-b1-set-all-draft', examSlugs: ['osd-b1-test-draft'] },
      ],
      diktat: [
        { slug: 'diktat-b1-live', status: 'published' },
        { slug: 'diktat-b1-archived', status: 'archived' },
      ],
      writing: [{ slug: 'schreiben-b1-live', status: 'published' }],
      speaking: [{ slug: 'sprechen-b1-live', status: 'published' }],
      reading: [{ slug: 'lesen-b1-draft', status: 'draft' }],
      listening: [{ slug: 'hoeren-b1-live', status: 'published' }],
      excludedExamSlugs: new Set(['osd-b1-static-archived-in-db']),
      excludedLearningSlugs: new Set(['diktat-b1-archived']),
    });

    const urls = entries.map((entry) => entry.url);
    expect(urls).toContain(getSiteUrl());
    expect(urls).toContain(`${getSiteUrl()}/de-thi/osd`);
    expect(urls).toContain(`${getSiteUrl()}/de-thi/osd-b1-test-01`);
    expect(urls).toContain(`${getSiteUrl()}/de-thi/osd-b1-set-published`);
    expect(urls).toContain(`${getSiteUrl()}/chep-chinh-ta/diktat-b1-live`);
    expect(urls).toContain(`${getSiteUrl()}/bai-mau-schreiben/schreiben-b1-live`);
    expect(urls).toContain(`${getSiteUrl()}/bai-mau-sprechen/sprechen-b1-live`);
    expect(urls).toContain(`${getSiteUrl()}/luyen-nghe/hoeren-b1-live`);

    for (const forbidden of [
      'osd-b1-test-draft',
      'osd-b1-test-archived',
      'osd-b1-test-inactive',
      'synthetic-demo-exam',
      'osd-b1-static-archived-in-db',
      'osd-b1-set-all-draft',
      'diktat-b1-archived',
      'lesen-b1-draft',
      '/api/',
      '/lam-bai/',
      '/ket-qua/',
      '/tai-khoan',
      '/hoc-tap',
      '/de-va-dap-an',
      '/giai-thich',
    ]) {
      expect(urls.some((url) => url.includes(forbidden))).toBe(false);
    }
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('dynamic sitemap.ts filters out DB draft/archived slugs even when returned from static fallback', async () => {
    const { default: sitemap } = await import('../app/sitemap');
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);
    expect(urls).toContain(`${getSiteUrl()}/de-thi/osd-b1-test-01`);
    expect(urls).toContain(`${getSiteUrl()}/chep-chinh-ta/diktat-b1-alltag`);
    expect(urls).not.toContain(`${getSiteUrl()}/de-thi/osd-b1-archived-static`);
    expect(urls).not.toContain(`${getSiteUrl()}/chep-chinh-ta/diktat-b1-draft-hidden`);
  });

  it('emits valid Organization, EducationalOrganization, WebSite, BreadcrumbList, FAQPage, and LearningResource JSON-LD', () => {
    const orgGraph = buildOrganizationAndWebsiteJsonLd() as {
      '@context': string;
      '@graph': Array<Record<string, unknown>>;
    };
    expect(orgGraph['@context']).toBe('https://schema.org');
    const types = orgGraph['@graph'].map((node) => node['@type']);
    expect(types).toEqual(
      expect.arrayContaining(['Organization', 'EducationalOrganization', 'WebSite']),
    );
    const website = orgGraph['@graph'].find((node) => node['@type'] === 'WebSite');
    expect(JSON.stringify(website)).toContain('/de-thi?q={search_term_string}');

    const breadcrumb = buildBreadcrumbJsonLd([
      { name: 'Trang chủ', path: '/' },
      { name: 'ÖSD Online-Test', path: '/de-thi/osd' },
    ]) as { '@type': string; itemListElement: Array<{ position: number; item: string }> };
    expect(breadcrumb['@type']).toBe('BreadcrumbList');
    expect(breadcrumb.itemListElement[0]?.position).toBe(1);
    expect(breadcrumb.itemListElement[1]?.item).toBe(`${getSiteUrl()}/de-thi/osd`);

    const faq = buildFaqPageJsonLd(buildProviderFaqs('osd', { b1Count: 4, b2Count: 4 })) as {
      '@type': string;
      mainEntity: Array<{ '@type': string }>;
    };
    expect(faq['@type']).toBe('FAQPage');
    expect(faq.mainEntity.length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(faq)).toContain('SHD Kontext-Methode');

    const telcFaqRaw = JSON.stringify(buildProviderFaqs('telc'));
    expect(telcFaqRaw).not.toMatch(/telc\s+(đã\s+)?đóng cửa hoàn toàn/i);
    expect(telcFaqRaw).toContain('ÖSD');

    const detailFaqRaw = JSON.stringify(
      buildExamDetailFaqs({
        title: 'ÖSD B1 Modelltest 01',
        providerName: 'ÖSD Zertifikat',
        cefrLevel: 'B1',
        durationMinutes: 90,
        questionCount: 40,
        passPercentage: 60,
      }),
    );
    expect(detailFaqRaw).toContain('Miễn trừ thương hiệu');

    const resource = buildLearningResourceJsonLd({
      path: '/chep-chinh-ta/diktat-b1-alltag',
      title: 'Diktat B1 Alltag',
      description: 'Luyện nghe chép chính tả',
      learningResourceType: 'Dictation Practice',
      cefrLevel: 'B1',
      durationMinutes: 12,
    });
    expect(resource['@type']).toBe('LearningResource');
    expect(resource.isAccessibleForFree).toBe(true);
    expect(resource.offers).toBeUndefined();
    expect(JSON.stringify(resource)).not.toMatch(/priceCurrency|299\.000|299000/i);
  });

  it('Quiz JSON-LD and serializeJsonLd escape </script> XSS and NEVER leak answer keys or locked explanations', () => {
    const poisonedInput = {
      path: '/de-thi/osd-b1-test-01',
      title: 'ÖSD B1 </script><script>alert("xss")</script>',
      description: 'Đề thi mô phỏng & kiểm tra năng lực',
      providerName: 'ÖSD Zertifikat',
      cefrLevel: 'B1',
      durationMinutes: 90,
      questionCount: 30,
      passPercentage: 60,
      serverGradingKeys: { q1: 'SECRET_KEY_A' },
      answer_key: 'SECRET_ANSWER_KEY',
      trapExplanationVi: 'SECRET_LOCKED_TRAP',
      sections: [
        {
          title: 'Lesen Teil 1',
          skill: 'Lesen',
          questionCount: 15,
          durationMinutes: 45,
          previewQuestions: [
            {
              prompt: 'Câu 1: Đọc đoạn văn sau',
              publicExplanation: 'Gợi ý mở công khai theo SHD Kontext-Methode.',
              correctOption: 'B',
              answer_key: 'B',
              trapExplanationVi: 'SECRET_TRAP_Q1',
            },
          ],
        },
      ],
    };

    const quiz = buildExamQuizJsonLd(poisonedInput as Parameters<typeof buildExamQuizJsonLd>[0]);
    const serialized = serializeJsonLd({
      ...quiz,
      serverGradingKeys: { q2: 'SECRET_ROOT_KEY' },
      lockedItem: { access: 'locked', text: 'SHOULD_NOT_APPEAR' },
      hiddenPreview: { isPublicPreview: false, text: 'SHOULD_NOT_APPEAR_2' },
    });

    expect(serialized).not.toContain('</script>');
    expect(serialized).not.toContain('<script>');
    expect(serialized).not.toContain('<');
    expect(serialized).not.toContain('>');
    expect(serialized).not.toContain('&');

    for (const secret of [
      'serverGradingKeys',
      'answer_key',
      'correctOption',
      'trapExplanationVi',
      'SECRET_KEY_A',
      'SECRET_ANSWER_KEY',
      'SECRET_LOCKED_TRAP',
      'SECRET_TRAP_Q1',
      'SECRET_ROOT_KEY',
      'SHOULD_NOT_APPEAR',
      'acceptedAnswer',
    ]) {
      expect(serialized).not.toContain(secret);
    }

    const parsed = JSON.parse(serialized) as Record<string, unknown>;
    expect(parsed['@type']).toBe('Quiz');
    expect(parsed.isAccessibleForFree).toBe(true);
    expect(JSON.stringify(parsed)).toContain('Gợi ý mở công khai theo SHD Kontext-Methode.');

    const rendered = renderToStaticMarkup(<JsonLd id="test-quiz" data={quiz} />);
    expect(rendered).toContain('type="application/ld+json"');
    expect(rendered.match(/<\/script>/gi)?.length).toBe(1);
  });

  it('buildPublicMetadata normalizes canonical, hreflang vi-VN, OG, Twitter, and noIndex', () => {
    const meta = buildPublicMetadata({
      title: 'ÖSD B1 Online-Test | SHD Tự học tiếng Đức',
      description: 'Luyện thi ÖSD B1 miễn phí.',
      path: '/de-thi/osd/',
    });
    expect(meta.title).toBe('ÖSD B1 Online-Test');
    expect(meta.alternates?.canonical).toBe(`${getSiteUrl()}/de-thi/osd`);
    expect(meta.alternates?.languages).toEqual({
      'vi-VN': `${getSiteUrl()}/de-thi/osd`,
      'x-default': `${getSiteUrl()}/de-thi/osd`,
    });
    expect((meta.twitter as { card?: string } | undefined)?.card).toBe('summary_large_image');

    const privateMeta = buildPublicMetadata({
      title: 'Không tìm thấy',
      description: 'Missing',
      path: '/de-thi/missing',
      noIndex: true,
    });
    expect(privateMeta.robots).toMatchObject({ index: false, follow: false });
  });

  it('SiteFooter displays transparent trademark disclaimer and ShadowingWorkspace renders accessible mobile structure', () => {
    const footerHtml = renderToStaticMarkup(
      <SiteFooter
        initialConfig={{
          ...DEFAULT_NAVIGATION_FOOTER_CONFIG,
          isActive: true,
        }}
      />,
    );
    expect(footerHtml).toContain(EXAM_TRADEMARK_DISCLAIMER);

    const shadowingHtml = renderToStaticMarkup(
      <ShadowingWorkspace sentences={[{ de: 'Guten Morgen!', vi: 'Chào buổi sáng!' }]} />,
    );
    expect(shadowingHtml).toContain('shadowing-panel');
    expect(shadowingHtml).toContain('lang="de"');
    expect(shadowingHtml).toContain('Guten Morgen!');
  });
});
