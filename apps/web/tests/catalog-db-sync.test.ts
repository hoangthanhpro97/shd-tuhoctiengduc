import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listPublicExams,
  listPublicExamsByProviderLevel,
} from '../lib/server/catalog-service';

vi.mock('server-only', () => ({}));

const dbQuery = vi.fn();
vi.mock('../lib/server/db', () => ({
  getAppPool: () => ({ query: dbQuery }),
}));

describe('@shd/web DB-synced exam catalog', () => {
  beforeEach(() => {
    dbQuery.mockReset();
  });

  it('merges published Neon DB exams over static JSON by slug and exposes CMS-published TELC exams', async () => {
    dbQuery.mockResolvedValue({
      rows: [
        {
          exam_code: 'OSD-B2-T02-V2',
          slug: 'osd-b2-test-02',
          title: 'ÖSD B2 Modelltest 02 (Updated CMS v2)',
          provider_format: 'ÖSD B2',
          cefr_level: 'B2',
          duration_minutes: 120,
          pass_percentage: 60,
          source: 'cms_admin',
          section_count: 4,
          question_count: 40,
        },
        {
          exam_code: 'TELC-B2-CMS-01',
          slug: 'telc-b2-cms-01',
          title: 'telc Deutsch B2 Modelltest CMS 01',
          provider_format: 'TELC B2',
          cefr_level: 'B2',
          duration_minutes: 110,
          pass_percentage: 60,
          source: 'cms_admin',
          section_count: 2,
          question_count: 45,
        },
      ],
    });

    const catalog = await listPublicExams();
    const updatedOsd = catalog.find((item) => item.slug === 'osd-b2-test-02');
    expect(updatedOsd?.title).toBe('ÖSD B2 Modelltest 02 (Updated CMS v2)');
    expect(updatedOsd?.questionCount).toBe(40);

    const telcB2 = await listPublicExamsByProviderLevel('telc', 'B2');
    expect(telcB2).toHaveLength(1);
    expect(telcB2[0]?.slug).toBe('telc-b2-cms-01');
  });

  it('falls back gracefully to static catalog when Neon query fails', async () => {
    dbQuery.mockRejectedValue(new Error('DB offline during build'));
    const catalog = await listPublicExams();
    expect(catalog.some((item) => item.slug === 'osd-b1-mock-01')).toBe(true);
    expect(catalog.some((item) => item.slug === 'goethe-b1-test-01')).toBe(true);
  });

  it('serves DB-synced published exams from GET /api/v1/exams with no-store cache header (AC-M03-01)', async () => {
    dbQuery.mockResolvedValue({
      rows: [
        {
          exam_code: 'TELC-B2-LIVE-01',
          slug: 'telc-b2-live-01',
          title: 'telc B2 Live Published via CMS',
          provider_format: 'TELC B2',
          cefr_level: 'B2',
          duration_minutes: 95,
          pass_percentage: 60,
          source: 'cms_admin',
          section_count: 2,
          question_count: 30,
        },
      ],
    });

    const { GET } = await import('../app/api/v1/exams/route');
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as { items: Array<{ slug: string; title: string }> };
    expect(body.items.some((item) => item.slug === 'telc-b2-live-01')).toBe(true);
    expect(body.items.some((item) => item.slug === 'osd-b1-mock-01')).toBe(true);
  });
});
