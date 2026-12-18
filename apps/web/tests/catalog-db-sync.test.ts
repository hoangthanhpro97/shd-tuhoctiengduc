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

vi.mock('../lib/server/session', () => ({
  ensureVisitor: vi.fn().mockResolvedValue('a'.repeat(64)),
  getVisitorTokenHash: vi.fn().mockReturnValue('a'.repeat(64)),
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

  it('WP-ACAD-01A: never falls back to static JSON when an exam exists in DB (published, archived, or inactive)', async () => {
    const loader = await import('../lib/server/exam-content-loader');
    const getExamSpy = vi.spyOn(loader, 'getExamBySlug');
    const { getPublicExamBySlug } = await import('../lib/server/exam-service');

    // 1. Catalog excludes DB non-published slug instead of resurrecting static JSON
    dbQuery.mockResolvedValueOnce({
      rows: [
        {
          exam_code: 'osd-b2-test-05',
          slug: 'osd-b2-test-05',
          title: 'ÖSD B2 Test 05 (Archived in DB)',
          provider_format: 'ÖSD',
          cefr_level: 'B2',
          duration_minutes: 90,
          pass_percentage: 60,
          source: null,
          is_published: false,
          section_count: 0,
          question_count: 0,
        },
      ],
    });
    const catalog = await listPublicExams();
    expect(catalog.some((item) => item.slug === 'osd-b2-test-05')).toBe(false);

    // 2. Detail query returns null for archived/inactive DB exam without reading static JSON
    dbQuery.mockResolvedValueOnce({
      rows: [
        {
          exam_id: 'id-archived',
          exam_code: 'osd-b2-test-05',
          slug: 'osd-b2-test-05',
          title: 'Archived B2',
          provider_format: 'ÖSD',
          cefr_level: 'B2',
          disclaimer: 'test',
          is_active: false,
          is_published: false,
          total_duration_minutes: 90,
          pass_percentage: 60,
          scoring_policy: { lesenMaxPoints: 20, hoerenMaxPoints: 20, minPassingScorePerSkill: 12 },
          sections: [
            {
              sectionId: 'lesen-1',
              skill: 'Lesen',
              title: 'Aufgabe 1',
              durationMinutes: 45,
              totalQuestions: 1,
              questions: [
                {
                  id: 'Q1',
                  order: 1,
                  part: 1,
                  prompt: 'Frage 1',
                  questionType: 'multiple_choice',
                  options: [{ id: 'A', text: 'Antwort A' }, { id: 'B', text: 'Antwort B' }],
                },
              ],
            },
          ],
        },
      ],
    });
    const detailArchived = await getPublicExamBySlug('osd-b2-test-05');
    expect(detailArchived).toBeNull();
    expect(getExamSpy).not.toHaveBeenCalled();

    // 3. Detail query returns DB payload directly for published DB exam without reading static JSON
    dbQuery.mockResolvedValueOnce({
      rows: [
        {
          exam_id: 'id-live',
          exam_code: 'osd-b2-test-05',
          slug: 'osd-b2-test-05',
          title: 'ÖSD B2 Test 05 (DB Authoritative)',
          provider_format: 'ÖSD',
          cefr_level: 'B2',
          disclaimer: 'DB authoritative payload',
          is_active: true,
          is_published: true,
          total_duration_minutes: 90,
          pass_percentage: 60,
          scoring_policy: { lesenMaxPoints: 20, hoerenMaxPoints: 20, minPassingScorePerSkill: 12 },
          sections: [
            {
              sectionId: 'lesen-1',
              skill: 'Lesen',
              title: 'Aufgabe 1',
              durationMinutes: 45,
              totalQuestions: 1,
              questions: [
                {
                  id: 'Q1',
                  order: 1,
                  part: 1,
                  prompt: 'Frage 1',
                  questionType: 'multiple_choice',
                  options: [{ id: 'A', text: 'Antwort A' }, { id: 'B', text: 'Antwort B' }],
                },
              ],
            },
          ],
        },
      ],
    });
    const detailLive = await getPublicExamBySlug('osd-b2-test-05');
    expect(detailLive?.examMetadata.title).toBe('ÖSD B2 Test 05 (DB Authoritative)');
    expect(getExamSpy).not.toHaveBeenCalled();

    // 4. When DB row is present but malformed, throw instead of silently falling back to static JSON
    dbQuery.mockResolvedValueOnce({
      rows: [
        {
          exam_id: 'id-bad',
          exam_code: 'osd-b2-test-05',
          slug: 'osd-b2-test-05',
          title: 'Broken DB row',
          provider_format: 'ÖSD',
          cefr_level: 'INVALID_LEVEL',
          disclaimer: 'bad',
          is_active: true,
          is_published: true,
          total_duration_minutes: 90,
          pass_percentage: 60,
          scoring_policy: {},
          sections: [],
        },
      ],
    });
    await expect(getPublicExamBySlug('osd-b2-test-05')).rejects.toThrow();
    expect(getExamSpy).not.toHaveBeenCalled();
    getExamSpy.mockRestore();
  });

  it('WP-ACAD-01A: POST /api/v1/attempts refuses RAM fallback when exam exists in DB as inactive/unpublished even with ALLOW_LOCAL_FALLBACK=true', async () => {
    const prevAllow = process.env.ALLOW_LOCAL_FALLBACK;
    const prevStage = process.env.SHD_RUNTIME_STAGE;
    process.env.ALLOW_LOCAL_FALLBACK = 'true';
    process.env.SHD_RUNTIME_STAGE = 'test';
    try {
      dbQuery.mockResolvedValueOnce({ rows: [{ id: null, is_active: false }] });
      const { NextRequest } = await import('next/server');
      const { POST } = await import('../app/api/v1/attempts/route');
      const res = await POST(
        new NextRequest('http://localhost:3000/api/v1/attempts', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ slug: 'osd-b2-test-05', mode: 'exam', sectionFilter: 'all' }),
        }),
      );
      expect(res.status).toBe(404);
      expect(res.headers.get('x-shd-runtime')).toBeNull();
    } finally {
      if (prevAllow === undefined) delete process.env.ALLOW_LOCAL_FALLBACK;
      else process.env.ALLOW_LOCAL_FALLBACK = prevAllow;
      if (prevStage === undefined) delete process.env.SHD_RUNTIME_STAGE;
      else process.env.SHD_RUNTIME_STAGE = prevStage;
    }
  });
});
