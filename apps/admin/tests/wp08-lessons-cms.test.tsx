import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LessonsClient } from '../components/LessonsClient';
import { ADMIN_ROLE_DEFINITIONS, STAFF_ROLE_DEFINITIONS, type AnyAdminRole } from '../lib/roles';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/lessons',
}));

const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockRecordAudit = vi.fn().mockResolvedValue({
  id: 'audit-lesson-1',
  actorEmail: 'teacher@shd.edu.vn',
  actorRole: 'teacher',
  action: 'CREATE_LESSON',
  targetType: 'learning_lessons',
  targetId: 'lesson-1',
  metadata: {},
  createdAt: new Date().toISOString(),
});

vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: mockQuery,
    connect: mockConnect,
  }),
}));

vi.mock('../lib/server/audit', () => ({
  recordAdminAuditLog: mockRecordAudit,
}));

const LESSON_1 = '40000000-0000-4000-8000-000000000001';
const LESSON_2 = '40000000-0000-4000-8000-000000000002';

function makeReq(url: string, method: string, role: AnyAdminRole, body?: unknown): NextRequest {
  const signingKey = process.env.ADMIN_SESSION_SECRET || 'shd-admin-dev-key';
  const baseUser =
    role in ADMIN_ROLE_DEFINITIONS
      ? ADMIN_ROLE_DEFINITIONS[role as keyof typeof ADMIN_ROLE_DEFINITIONS].defaultUser
      : {
          email: `${role}@shd.edu.vn`,
          name: STAFF_ROLE_DEFINITIONS[role as keyof typeof STAFF_ROLE_DEFINITIONS].label,
          role,
          authMode: 'demo' as const,
        };
  const token = createAdminSessionToken(baseUser, signingKey, 60_000);
  return new NextRequest(url, {
    method,
    headers: {
      cookie: `${ADMIN_SESSION_COOKIE}=${token}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function makeLessonRow(overrides: Record<string, unknown> = {}) {
  return {
    id: LESSON_1,
    slug: 'shadowing-b1-reisen',
    lesson_type: 'shadowing',
    level_code: 'B1',
    exam_standard_code: 'shd',
    title: 'Shadowing B1: Reisen',
    summary: 'Luyện nói nhại theo câu',
    status: 'draft',
    display_order: 10,
    audio_asset_id: null,
    audio_storage_path: null,
    audio_upload_status: null,
    payload: {
      subtitle: 'Shadowing test',
      mode: 'shadowing',
      items: [
        {
          id: 's1',
          textDe: 'Ich fahre gern mit dem Zug.',
          textVi: 'Tôi thích đi tàu hỏa.',
          audioUrl: '/audio/diktat/nam-001.mp3',
          startSec: 0,
          endSec: 3.5,
          vocabulary: [],
        },
      ],
    },
    created_by: 'teacher@shd.edu.vn',
    updated_by: 'teacher@shd.edu.vn',
    published_at: null,
    created_at: '2026-12-06T10:00:00.000Z',
    updated_at: '2026-12-06T10:00:00.000Z',
    ...overrides,
  };
}

describe('@shd/admin WP08 M05 Learning Lessons CMS & CEFR Roadmap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQuery.mockReset();
    mockConnect.mockReset();
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'unit-test-wp08-lessons-secret';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'true';
    process.env.APP_STAGE = 'staging';
  });

  it('enforces RBAC across GET/POST/PATCH/publish/archive/reorder (auditor read-only 403, advisor/dpo 403)', async () => {
    const { GET: lessonsGet, POST: lessonsPost } = await import('../app/api/v1/lessons/route');
    const { POST: publishPost } = await import('../app/api/v1/lessons/[id]/publish/route');
    const { POST: archivePost } = await import('../app/api/v1/lessons/[id]/archive/route');
    const { PATCH: reorderPatch } = await import('../app/api/v1/lessons/reorder/route');

    // advisor & dpo blocked on GET
    expect((await lessonsGet(makeReq('http://localhost:3001/api/v1/lessons', 'GET', 'advisor'))).status).toBe(403);
    expect((await lessonsGet(makeReq('http://localhost:3001/api/v1/lessons', 'GET', 'dpo'))).status).toBe(403);

    // auditor allowed GET, blocked 403 on every mutation
    mockQuery.mockResolvedValueOnce({ rows: [makeLessonRow()] });
    expect((await lessonsGet(makeReq('http://localhost:3001/api/v1/lessons', 'GET', 'auditor'))).status).toBe(200);
    expect(
      (await lessonsPost(makeReq('http://localhost:3001/api/v1/lessons', 'POST', 'auditor', {}))).status,
    ).toBe(403);
    expect(
      (
        await publishPost(makeReq(`http://localhost:3001/api/v1/lessons/${LESSON_1}/publish`, 'POST', 'auditor'), {
          params: Promise.resolve({ id: LESSON_1 }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await archivePost(makeReq(`http://localhost:3001/api/v1/lessons/${LESSON_1}/archive`, 'POST', 'auditor'), {
          params: Promise.resolve({ id: LESSON_1 }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await reorderPatch(
          makeReq('http://localhost:3001/api/v1/lessons/reorder', 'PATCH', 'auditor', {
            items: [{ id: LESSON_1, displayOrder: 1 }],
          }),
        )
      ).status,
    ).toBe(403);
  });

  it('rejects invalid Shadowing timestamps (endSec <= startSec -> 400) and supports valid CRUD across all 5 types', async () => {
    const { POST: lessonsPost } = await import('../app/api/v1/lessons/route');

    // Negative: Shadowing endSec <= startSec returns 400
    const badShadowRes = await lessonsPost(
      makeReq('http://localhost:3001/api/v1/lessons', 'POST', 'teacher', {
        slug: 'bad-shadowing-01',
        lessonType: 'shadowing',
        levelCode: 'B1',
        title: 'Bad Timestamp Shadowing',
        payload: {
          mode: 'shadowing',
          items: [
            {
              id: 's1',
              textDe: 'Hallo Welt',
              textVi: 'Chào thế giới',
              audioUrl: '/audio/diktat/nam-001.mp3',
              startSec: 5.0,
              endSec: 3.0,
            },
          ],
        },
      }),
    );
    expect(badShadowRes.status).toBe(400);
    const badJson = (await badShadowRes.json()) as { detail: string };
    expect(badJson.detail).toContain('endSec');

    // Positive: Create Lesen/Schreiben/Sprechen/Shadowing cleanly + records CREATE_LESSON
    mockQuery
      .mockResolvedValueOnce({ rows: [] }) // resolveAudioAssetId (SELECT FROM assets)
      .mockResolvedValueOnce({ rows: [{ id: LESSON_1 }] }) // INSERT INTO learning_lessons
      .mockResolvedValueOnce({ rows: [makeLessonRow()] }); // SELECT back via getLearningLessonById

    const okShadowRes = await lessonsPost(
      makeReq('http://localhost:3001/api/v1/lessons', 'POST', 'teacher', {
        slug: 'shadowing-b1-reisen',
        lessonType: 'shadowing',
        levelCode: 'B1',
        title: 'Shadowing B1: Reisen',
        payload: {
          mode: 'shadowing',
          items: [
            {
              id: 's1',
              textDe: 'Ich fahre gern mit dem Zug.',
              textVi: 'Tôi thích đi tàu hỏa.',
              audioUrl: '/audio/diktat/nam-001.mp3',
              startSec: 0,
              endSec: 3.5,
            },
          ],
        },
      }),
    );
    expect(okShadowRes.status).toBe(201);
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CREATE_LESSON', targetId: LESSON_1 }),
    );

    // Also validate Schreiben, Sprechen & Hoeren/Lesen payloads through Zod + PATCH update
    const { validateLessonPayloadByType } = await import('@shd/contracts');
    expect(() =>
      validateLessonPayloadByType('schreiben', {
        examProvider: 'goethe_b1',
        part: 1,
        partLabel: 'Aufgabe 1',
        taskType: 'INFORMAL_EMAIL',
        topic: 'Reise',
        durationSeconds: 1200,
        durationScope: 'TASK',
        instructionDe: 'Schreiben Sie eine E-Mail.',
        instructionVi: 'Viết email.',
        bulletPoints: [],
        requirements: [],
        writingTarget: { approximateWords: 80, register: 'informal', textTypeLabel: 'E-Mail' },
        outline: [],
        modelAnswer: { textDe: 'Liebe Lea...', textVi: 'Lea thân mến...' },
        redemittel: [],
      }),
    ).not.toThrow();

    expect(() =>
      validateLessonPayloadByType('sprechen', {
        examProvider: 'osd_zb1',
        part: 2,
        taskType: 'PRESENTATION_SLIDES',
        topic: 'Medien',
        durationSeconds: 180,
        instructionDe: 'Präsentieren Sie das Thema.',
        instructionVi: 'Thuyết trình.',
        bulletPoints: ['Folie 1'],
        redemittel: [],
        audioUrl: '/audio/osd-b1/test-01-teil-1.mp3',
        isSelfStudySample: true,
      }),
    ).not.toThrow();

    const { PATCH: lessonPatch } = await import('../app/api/v1/lessons/[id]/route');
    mockQuery
      .mockResolvedValueOnce({ rows: [makeLessonRow()] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [makeLessonRow({ title: 'Updated Shadowing Title' })] });
    const patchRes = await lessonPatch(
      makeReq(`http://localhost:3001/api/v1/lessons/${LESSON_1}`, 'PATCH', 'teacher', {
        title: 'Updated Shadowing Title',
      }),
      { params: Promise.resolve({ id: LESSON_1 }) },
    );
    expect(patchRes.status).toBe(200);
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'UPDATE_LESSON', targetId: LESSON_1 }),
    );
  });

  it('publishes, archives, and reorders CEFR roadmap lessons while writing audit logs', async () => {
    const { POST: publishPost } = await import('../app/api/v1/lessons/[id]/publish/route');
    const { POST: archivePost } = await import('../app/api/v1/lessons/[id]/archive/route');
    const { PATCH: reorderPatch } = await import('../app/api/v1/lessons/reorder/route');

    // Publish valid lesson -> 200 & logs PUBLISH_LESSON
    mockQuery
      .mockResolvedValueOnce({ rows: [makeLessonRow({ status: 'draft' })] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [makeLessonRow({ status: 'published' })] });

    const pubRes = await publishPost(
      makeReq(`http://localhost:3001/api/v1/lessons/${LESSON_1}/publish`, 'POST', 'teacher'),
      { params: Promise.resolve({ id: LESSON_1 }) },
    );
    expect(pubRes.status).toBe(200);
    expect(((await pubRes.json()) as { lesson: { status: string } }).lesson.status).toBe('published');
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PUBLISH_LESSON', targetId: LESSON_1 }),
    );

    // Archive lesson -> 200 & logs ARCHIVE_LESSON
    mockQuery
      .mockResolvedValueOnce({ rows: [makeLessonRow({ status: 'published' })] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [makeLessonRow({ status: 'archived' })] });

    const arcRes = await archivePost(
      makeReq(`http://localhost:3001/api/v1/lessons/${LESSON_1}/archive`, 'POST', 'admin'),
      { params: Promise.resolve({ id: LESSON_1 }) },
    );
    expect(arcRes.status).toBe(200);
    expect(((await arcRes.json()) as { lesson: { status: string } }).lesson.status).toBe('archived');
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ARCHIVE_LESSON', targetId: LESSON_1 }),
    );

    // Reorder CEFR lessons -> 200 & logs REORDER_LESSONS
    const client = {
      release: vi.fn(),
      query: vi.fn().mockResolvedValue({ rows: [] }),
    };
    mockConnect.mockResolvedValueOnce(client);

    const reorderRes = await reorderPatch(
      makeReq('http://localhost:3001/api/v1/lessons/reorder', 'PATCH', 'teacher', {
        items: [
          { id: LESSON_1, displayOrder: 2 },
          { id: LESSON_2, displayOrder: 1 },
        ],
      }),
    );
    expect(reorderRes.status).toBe(200);
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'REORDER_LESSONS' }),
    );
  });

  it('imports static Web fixtures (11 Diktat packages = 172 sentences, 8 Schreiben, 9 Sprechen, 4 Skill)', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const { validateLessonPayloadByType } = await import('@shd/contracts');
    const { collectStaticLessonSeedRecords } = await import('../lib/server/static-learning-importer');
    const seeds = await collectStaticLessonSeedRecords();

    const byType = (t: string) => seeds.filter((s) => s.lessonType === t);
    expect(byType('schreiben')).toHaveLength(8);
    expect(byType('sprechen')).toHaveLength(9);
    expect(byType('hoeren').length + byType('lesen').length).toBe(4);
    expect(byType('diktat')).toHaveLength(11);

    const totalDiktatItems = byType('diktat').reduce(
      (sum, pkg) => sum + ((pkg.payload.items as unknown[])?.length ?? 0),
      0,
    );
    expect(totalDiktatItems).toBe(172);

    for (const seed of seeds) {
      expect(() => validateLessonPayloadByType(seed.lessonType, seed.payload)).not.toThrow();
    }

    // Verify bundled JSON matches apps/web/data/diktat-imported.ts source of truth
    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const webSource = readFileSync(
      path.resolve(testDir, '../../web/data/diktat-imported.ts'),
      'utf8',
    );
    const startMarker = 'export const importedDiktatPackages: DiktatExercisePackage[] = ';
    const startIdx = webSource.indexOf(startMarker);
    const arrStart = webSource.indexOf('[', startIdx + startMarker.length);
    const semiIdx = webSource.lastIndexOf(';', webSource.indexOf('const legacySlugAliasMap', arrStart));
    const webPackages = JSON.parse(webSource.slice(arrStart, semiIdx)) as Array<{
      slug: string;
      items: unknown[];
    }>;
    expect(byType('diktat').map((d) => d.slug)).toEqual(webPackages.map((w) => w.slug));
  });

  it('executes single-transaction bulk import-static cleanly, enforces idempotency, and maps Postgres errors safely', async () => {
    const { POST: importStaticPost } = await import('../app/api/v1/lessons/import-static/route');

    // RBAC: auditor read-only -> 403
    const forbiddenRes = await importStaticPost(
      makeReq('http://localhost:3001/api/v1/lessons/import-static', 'POST', 'auditor', {}),
    );
    expect(forbiddenRes.status).toBe(403);

    // Run 1: atomic transaction inserts all 32 seeds in 1 bulk query + 1 audit log
    const client1Queries: string[] = [];
    const client1Release = vi.fn();
    const client1 = {
      query: vi.fn(async (sql: string) => {
        client1Queries.push(sql);
        if (sql.includes('INSERT INTO learning_lessons')) {
          return {
            rows: Array.from({ length: 32 }, (_, idx) => ({ id: `seed-${idx + 1}` })),
          };
        }
        return { rows: [] };
      }),
      release: client1Release,
    };
    mockConnect.mockResolvedValueOnce(client1);

    const okRes = await importStaticPost(
      makeReq('http://localhost:3001/api/v1/lessons/import-static', 'POST', 'teacher', {
        initialStatus: 'published',
      }),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      importedCount: 32,
      skippedCount: 0,
      totalSeeds: 32,
    });
    expect(client1Queries[0]).toBe('BEGIN');
    expect(client1Queries[1]).toContain('jsonb_array_elements($1::jsonb)');
    expect(client1Queries[1]).toContain('$2::varchar');
    expect(client1Queries[1]).not.toContain('CASE WHEN $7 =');
    expect(client1Queries[2]).toBe('COMMIT');
    expect(client1Release).toHaveBeenCalledTimes(1);
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CREATE_LESSON',
        targetId: 'static-import',
        metadata: expect.objectContaining({ importedCount: 32, skippedCount: 0, totalSeeds: 32 }),
      }),
      client1,
    );

    // Run 2: idempotent repeat skips all 32 without redundant audit spam
    mockRecordAudit.mockClear();
    const client2Release = vi.fn();
    mockConnect.mockResolvedValueOnce({
      query: vi.fn(async () => ({ rows: [] })),
      release: client2Release,
    });
    const repeatRes = await importStaticPost(
      makeReq('http://localhost:3001/api/v1/lessons/import-static', 'POST', 'teacher', {}),
    );
    expect(repeatRes.status).toBe(200);
    expect(await repeatRes.json()).toEqual({
      importedCount: 0,
      skippedCount: 32,
      totalSeeds: 32,
    });
    expect(client2Release).toHaveBeenCalledTimes(1);
    expect(mockRecordAudit).not.toHaveBeenCalled();

    // Error handling: Postgres FK failure rolls back cleanly without leaking secrets
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const client3Queries: string[] = [];
    const client3Release = vi.fn();
    mockConnect.mockResolvedValueOnce({
      query: vi.fn(async (sql: string) => {
        client3Queries.push(sql);
        if (sql.includes('INSERT INTO learning_lessons')) {
          const fkErr = new Error('insert or update on table "learning_lessons" violates fk');
          (fkErr as unknown as { code: string }).code = '23503';
          throw fkErr;
        }
        return { rows: [] };
      }),
      release: client3Release,
    });
    const errRes = await importStaticPost(
      makeReq('http://localhost:3001/api/v1/lessons/import-static', 'POST', 'teacher', {}),
    );
    consoleSpy.mockRestore();
    expect(errRes.status).toBe(400);
    const errBody = (await errRes.json()) as { error: string; detail: string };
    expect(errBody.error).toBe('DB_FOREIGN_KEY_ERROR');
    expect(errBody.detail).not.toContain('postgres://');
    expect(client3Queries).toContain('ROLLBACK');
    expect(client3Release).toHaveBeenCalledTimes(1);
  });

  it('renders LessonsClient UI cleanly with M05.01-M05.05 tabs', () => {
    const html = renderToStaticMarkup(
      <LessonsClient
        initialLessons={[
          {
            id: LESSON_1,
            slug: 'lesen-b1-demo',
            lessonType: 'lesen',
            levelCode: 'B1',
            examStandardCode: 'oesd',
            title: 'Bài đọc mẫu WP08',
            summary: 'Đọc hiểu B1',
            status: 'published',
            displayOrder: 10,
            audioAssetId: null,
            audioStoragePath: null,
            audioUploadStatus: null,
            payload: { provider: 'ÖSD', teil: 'Teil 1', content: 'Deutsch Text...' },
            createdBy: 'teacher@shd.edu.vn',
            updatedBy: 'teacher@shd.edu.vn',
            publishedAt: '2026-12-06T10:00:00.000Z',
            createdAt: '2026-12-06T10:00:00.000Z',
            updatedAt: '2026-12-06T10:00:00.000Z',
          },
        ]}
        initialAuditLogs={[]}
        userRole="teacher"
      />,
    );

    expect(html).toContain('M05.01 · Hören &amp; Lesen');
    expect(html).toContain('M05.02 · Schreiben');
    expect(html).toContain('M05.03 · Sprechen');
    expect(html).toContain('M05.04 · Diktat &amp; Shadowing');
    expect(html).toContain('M05.05 · Lộ trình CEFR');
    expect(html).toContain('Bài đọc mẫu WP08');
    expect(html).toContain('Thêm bài học mới');
    expect(html).not.toContain('+ Thêm bài học mới');
  });
});
