import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExamReviewsClient } from '../components/ExamReviewsClient';
import { ExamVersionsClient } from '../components/ExamVersionsClient';
import { ADMIN_ROLE_DEFINITIONS, STAFF_ROLE_DEFINITIONS, type AnyAdminRole } from '../lib/roles';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/exams/reviews',
}));

const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockRecordAudit = vi.fn().mockResolvedValue({
  id: 'audit-1',
  actorEmail: 'admin@shd.edu.vn',
  actorRole: 'admin',
  action: 'REJECT_EXAM_DRAFT',
  targetType: 'admin_exam_drafts',
  targetId: 'draft-1',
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

const DRAFT_ID = '30000000-0000-4000-8000-000000000001';
const EXAM_ID = '30000000-0000-4000-8000-000000000010';
const V1_ID = '30000000-0000-4000-8000-000000000101';
const V2_ID = '30000000-0000-4000-8000-000000000102';

function makeRequest(url: string, method: string, role: AnyAdminRole, body?: unknown): NextRequest {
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

function buildValidAudioDraftPayload(audioUrl = '/audio/osd-b2/verified-01.mp3') {
  return {
    examMetadata: {
      examId: 'wp07-b2-01',
      slug: 'wp07-b2-01',
      title: 'ÖSD B2 WP07 Kiểm thử',
      cefrLevel: 'B2',
      providerFormat: 'ÖSD B2',
      disclaimer: 'Test fixture',
      totalDurationMinutes: 60,
      passPercentage: 60,
      scoringPolicy: { lesenMaxPoints: 1, hoerenMaxPoints: 1, minPassingScorePerSkill: 1 },
    },
    sections: [
      {
        sectionId: 'sec-lesen',
        skill: 'Lesen',
        title: 'Lesen Teil 1',
        durationMinutes: 30,
        totalQuestions: 1,
        stimulus: { type: 'text', content: 'Deutsch Text Beispiel' },
        questions: [
          {
            id: 'Q_L1',
            order: 1,
            part: 1,
            questionType: 'multiple_choice',
            prompt: 'Frage Lesen 1',
            options: [
              { id: 'A', text: 'A' },
              { id: 'B', text: 'B' },
            ],
            publicExplanation: 'SEO Lesen 1',
          },
        ],
      },
      {
        sectionId: 'sec-hoeren',
        skill: 'Hoeren',
        title: 'Hören Teil 1',
        durationMinutes: 30,
        totalQuestions: 1,
        stimulus: { type: 'audio', audioUrl },
        questions: [
          {
            id: 'Q_H1',
            order: 1,
            part: 1,
            questionType: 'binary',
            prompt: 'Richtig oder Falsch?',
            options: [
              { id: 'R', text: 'Richtig' },
              { id: 'F', text: 'Falsch' },
            ],
            publicExplanation: 'SEO Hören 1',
          },
        ],
      },
    ],
    serverGradingKeys: [
      {
        questionId: 'Q_L1',
        correctOption: 'A',
        points: 1,
        citation: 'Text Zeile 1',
        trapExplanationVi: 'Bẫy A',
        tags: ['Lesen'],
      },
      {
        questionId: 'Q_H1',
        correctOption: 'R',
        points: 1,
        citation: 'Audio 0:12',
        trapExplanationVi: 'Bẫy H',
        tags: ['Hoeren'],
      },
    ],
  };
}

function makeDraftRow(overrides: Record<string, unknown> = {}) {
  return {
    id: DRAFT_ID,
    exam_code: 'wp07-b2-01',
    slug: 'wp07-b2-01',
    title: 'ÖSD B2 WP07 Kiểm thử',
    cefr_level: 'B2',
    provider_format: 'ÖSD',
    workflow_status: 'ai_checked',
    payload: buildValidAudioDraftPayload(),
    seo_public_question_orders: [1, 2],
    ai_check_report: { passed: true, errors: [], warnings: [], checks: [] },
    review_notes: null,
    published_exam_id: null,
    published_version_id: null,
    created_by: 'giangvien@shd.edu.vn',
    updated_by: 'giangvien@shd.edu.vn',
    approved_by: null,
    published_at: null,
    created_at: '2026-12-05T10:00:00.000Z',
    updated_at: '2026-12-05T12:00:00.000Z',
    ...overrides,
  };
}

describe('@shd/admin WP07 Exam Catalog, Optimistic Lock, Reviews & Safe Versioning', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'unit-test-wp07-secret';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'true';
    process.env.APP_STAGE = 'staging';
  });

  it('filters & paginates GET /api/v1/exams on server and blocks advisor with 403 (M03.01)', async () => {
    const { GET } = await import('../app/api/v1/exams/route');

    const advisorRes = await GET(makeRequest('http://localhost:3001/api/v1/exams', 'GET', 'advisor'));
    expect(advisorRes.status).toBe(403);

    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: EXAM_ID,
          code: 'OSD-B2-LIVE',
          slug: 'osd-b2-live',
          title: 'ÖSD B2 Live DB',
          provider_format: 'ÖSD B2',
          cefr_level: 'B2',
          duration_minutes: 90,
          published_version_id: V2_ID,
          published_version_number: 2,
          latest_version_id: V2_ID,
          latest_version_number: 2,
          version_count: 2,
          published_at: '2026-12-05T12:00:00.000Z',
          created_at: '2026-12-01T12:00:00.000Z',
          lesen_count: 20,
          hoeren_count: 20,
        },
      ],
    });

    const teacherRes = await GET(
      makeRequest(
        'http://localhost:3001/api/v1/exams?storage=Seeded+DB&level=B2&page=1&pageSize=1',
        'GET',
        'teacher',
      ),
    );
    expect(teacherRes.status).toBe(200);
    const data = (await teacherRes.json()) as {
      items: Array<{ slug: string; publishedVersionNumber: number; versionCount: number }>;
      totalFiltered: number;
      seededCount: number;
    };
    expect(data.seededCount).toBe(1);
    expect(data.totalFiltered).toBe(1);
    expect(data.items[0]?.slug).toBe('osd-b2-live');
    expect(data.items[0]?.publishedVersionNumber).toBe(2);
    expect(data.items[0]?.versionCount).toBe(2);
  });

  it('enforces expectedUpdatedAt Optimistic Locking (409 Conflict) and resets approved status on edit (M04.01)', async () => {
    const { PATCH } = await import('../app/api/v1/exams/drafts/[id]/route');

    // Stale expectedUpdatedAt -> 409 OPTIMISTIC_LOCK_CONFLICT
    mockQuery.mockResolvedValueOnce({
      rows: [makeDraftRow({ workflow_status: 'teacher_approved', updated_at: '2026-12-05T12:05:00.000Z' })],
    });
    const staleRes = await PATCH(
      makeRequest(`http://localhost:3001/api/v1/exams/drafts/${DRAFT_ID}`, 'PATCH', 'teacher', {
        title: 'Edited concurrently',
        expectedUpdatedAt: '2026-12-05T12:00:00.000Z',
      }),
      { params: Promise.resolve({ id: DRAFT_ID }) },
    );
    expect(staleRes.status).toBe(409);
    const staleJson = (await staleRes.json()) as { error: string };
    expect(staleJson.error).toBe('OPTIMISTIC_LOCK_CONFLICT');

    // Matching expectedUpdatedAt -> 200 & resets status to draft
    mockQuery
      .mockResolvedValueOnce({
        rows: [makeDraftRow({ workflow_status: 'teacher_approved', approved_by: 'gv@shd.edu.vn' })],
      })
      .mockResolvedValueOnce({
        rows: [makeDraftRow({ title: 'Updated cleanly', workflow_status: 'draft', approved_by: null })],
      });
    const okRes = await PATCH(
      makeRequest(`http://localhost:3001/api/v1/exams/drafts/${DRAFT_ID}`, 'PATCH', 'teacher', {
        title: 'Updated cleanly',
        expectedUpdatedAt: '2026-12-05T12:00:00.000Z',
      }),
      { params: Promise.resolve({ id: DRAFT_ID }) },
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { draft: { workflowStatus: string; approvedBy: string | null } };
    expect(okJson.draft.workflowStatus).toBe('draft');
    expect(okJson.draft.approvedBy).toBeNull();
  });

  it('cross-checks audio assets in DB during AI-Check and records content_reviews row (M04.02)', async () => {
    const { POST } = await import('../app/api/v1/exams/drafts/[id]/ai-check/route');

    // Missing audio asset status in DB -> AI-Check fails cleanly
    mockQuery
      .mockResolvedValueOnce({ rows: [makeDraftRow({ workflow_status: 'draft' })] })
      .mockResolvedValueOnce({ rows: [{ storage_path: '/audio/osd-b2/verified-01.mp3', upload_status: 'missing' }] })
      .mockResolvedValueOnce({ rows: [makeDraftRow({ workflow_status: 'draft' })] })
      .mockResolvedValueOnce({ rows: [{ record_draft_content_review: 'rev-1' }] });

    const blockedRes = await POST(
      makeRequest(`http://localhost:3001/api/v1/exams/drafts/${DRAFT_ID}/ai-check`, 'POST', 'teacher'),
      { params: Promise.resolve({ id: DRAFT_ID }) },
    );
    expect(blockedRes.status).toBe(200);
    const blockedData = (await blockedRes.json()) as { report: { passed: boolean; errors: string[] } };
    expect(blockedData.report.passed).toBe(false);
    expect(blockedData.report.errors.some((e) => e.includes('missing'))).toBe(true);
    expect(
      mockQuery.mock.calls.some((call) => String(call[0]).includes('record_draft_content_review')),
    ).toBe(true);

    // Verified audio asset -> AI-Check passes and transitions to ai_checked
    mockQuery
      .mockResolvedValueOnce({ rows: [makeDraftRow({ workflow_status: 'draft' })] })
      .mockResolvedValueOnce({ rows: [{ storage_path: '/audio/osd-b2/verified-01.mp3', upload_status: 'verified' }] })
      .mockResolvedValueOnce({ rows: [makeDraftRow({ workflow_status: 'ai_checked' })] })
      .mockResolvedValueOnce({ rows: [{ record_draft_content_review: 'rev-2' }] });

    const passRes = await POST(
      makeRequest(`http://localhost:3001/api/v1/exams/drafts/${DRAFT_ID}/ai-check`, 'POST', 'teacher'),
      { params: Promise.resolve({ id: DRAFT_ID }) },
    );
    expect(passRes.status).toBe(200);
    const passData = (await passRes.json()) as { draft: { workflowStatus: string }; report: { passed: boolean } };
    expect(passData.report.passed).toBe(true);
    expect(passData.draft.workflowStatus).toBe('ai_checked');
  });

  it('requires non-empty reason for POST /reject (400 if empty), enforces RBAC, and records content_reviews + audit (M04.03)', async () => {
    const { POST } = await import('../app/api/v1/exams/drafts/[id]/reject/route');

    // Auditor & advisor blocked (403)
    const auditorRes = await POST(
      makeRequest(`http://localhost:3001/api/v1/exams/drafts/${DRAFT_ID}/reject`, 'POST', 'auditor', {
        reason: 'Lý do hợp lệ',
      }),
      { params: Promise.resolve({ id: DRAFT_ID }) },
    );
    expect(auditorRes.status).toBe(403);

    // Teacher omitting reason -> 400
    const emptyRes = await POST(
      makeRequest(`http://localhost:3001/api/v1/exams/drafts/${DRAFT_ID}/reject`, 'POST', 'teacher', {
        reason: '   ',
      }),
      { params: Promise.resolve({ id: DRAFT_ID }) },
    );
    expect(emptyRes.status).toBe(400);

    // Teacher with reason -> 200, resets status to draft, stores review_notes & records review
    mockQuery
      .mockResolvedValueOnce({ rows: [makeDraftRow({ workflow_status: 'ai_checked' })] })
      .mockResolvedValueOnce({
        rows: [
          makeDraftRow({
            workflow_status: 'draft',
            approved_by: null,
            review_notes: 'Thiếu citation cho câu số 2.',
          }),
        ],
      })
      .mockResolvedValueOnce({ rows: [{ record_draft_content_review: 'rev-reject' }] });

    const okRes = await POST(
      makeRequest(`http://localhost:3001/api/v1/exams/drafts/${DRAFT_ID}/reject`, 'POST', 'teacher', {
        reason: 'Thiếu citation cho câu số 2.',
      }),
      { params: Promise.resolve({ id: DRAFT_ID }) },
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as { draft: { workflowStatus: string; reviewNotes: string } };
    expect(body.draft.workflowStatus).toBe('draft');
    expect(body.draft.reviewNotes).toBe('Thiếu citation cho câu số 2.');
    expect(
      mockQuery.mock.calls.some(
        (c) => String(c[0]).includes('record_draft_content_review') && c[1]?.[5] === 'rejected',
      ),
    ).toBe(true);
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'REJECT_EXAM_DRAFT', targetId: DRAFT_ID }),
    );
  });

  it('performs non-destructive Clone-to-New-Version Rollback v1->v3 & Unpublish for admin only (M03.04 / E2E-07)', async () => {
    const { POST: rollbackPost } = await import(
      '../app/api/v1/exams/[id]/versions/[versionId]/rollback/route'
    );
    const { POST: unpublishPost } = await import('../app/api/v1/exams/[id]/unpublish/route');

    // Negative RBAC: teacher cannot rollback or unpublish
    expect(
      (
        await rollbackPost(
          makeRequest(
            `http://localhost:3001/api/v1/exams/${EXAM_ID}/versions/${V1_ID}/rollback`,
            'POST',
            'teacher',
            {},
          ),
          { params: Promise.resolve({ id: EXAM_ID, versionId: V1_ID }) },
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await unpublishPost(
          makeRequest(`http://localhost:3001/api/v1/exams/${EXAM_ID}/unpublish`, 'POST', 'auditor', {
            reason: 'Test',
          }),
          { params: Promise.resolve({ id: EXAM_ID }) },
        )
      ).status,
    ).toBe(403);

    // Clone-to-new-version rollback transaction mock
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const client = {
      release: vi.fn(),
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        queries.push({ sql, params });
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
        if (sql.includes('FROM exams WHERE id = $1 FOR UPDATE')) {
          return { rows: [{ id: EXAM_ID, code: 'wp07-b2-01', slug: 'wp07-b2-01', title: 'ÖSD B2' }] };
        }
        if (sql.includes('FROM exam_versions') && sql.includes('FOR UPDATE')) {
          return {
            rows: [{ id: V1_ID, exam_id: EXAM_ID, version_number: 1, status: 'archived', content_hash: 'h1' }],
          };
        }
        if (sql.includes("UPDATE exam_versions") && sql.includes("status = 'archived'")) {
          return { rows: [{ id: V2_ID, version_number: 2 }] };
        }
        if (sql.includes('MAX(version_number)')) return { rows: [{ next_ver: 3 }] };
        if (sql.includes('INSERT INTO exam_versions')) {
          return { rows: [{ id: '30000000-0000-4000-8000-000000000103' }] };
        }
        if (sql.includes('FROM sections')) {
          return {
            rows: [
              {
                id: 'old-sec-1',
                skill_id: 'skill-lesen',
                source_section_id: 'sec-lesen',
                section_order: 1,
                title: 'Lesen',
                instructions: null,
                time_limit_seconds: 1800,
              },
            ],
          };
        }
        if (sql.includes('INSERT INTO sections')) return { rows: [{ id: 'new-sec-1' }] };
        if (sql.includes('FROM stimuli')) return { rows: [] };
        if (sql.includes('FROM questions')) {
          return {
            rows: [
              {
                id: 'old-q-1',
                section_id: 'old-sec-1',
                source_question_id: 'Q1',
                stimulus_id: null,
                type_id: 'qt-mc',
                question_order: 1,
                part_number: 1,
                prompt_text: 'Frage v1',
                points: '1.00',
                metadata: {},
              },
            ],
          };
        }
        if (sql.includes('INSERT INTO questions')) return { rows: [{ id: 'new-q-1' }] };
        return { rows: [] };
      }),
    };
    mockConnect.mockResolvedValueOnce(client);

    const rbRes = await rollbackPost(
      makeRequest(
        `http://localhost:3001/api/v1/exams/${EXAM_ID}/versions/${V1_ID}/rollback`,
        'POST',
        'admin',
        { reason: 'Khôi phục đề v1 ổn định' },
      ),
      { params: Promise.resolve({ id: EXAM_ID, versionId: V1_ID }) },
    );
    expect(rbRes.status).toBe(200);
    const rbJson = (await rbRes.json()) as {
      rollback: { sourceVersionNumber: number; newVersionNumber: number; archivedVersionIds: string[]; clonedQuestionCount: number };
    };
    expect(rbJson.rollback.sourceVersionNumber).toBe(1);
    expect(rbJson.rollback.newVersionNumber).toBe(3);
    expect(rbJson.rollback.archivedVersionIds).toEqual([V2_ID]);
    expect(rbJson.rollback.clonedQuestionCount).toBe(1);
    expect(queries.some((q) => q.sql.includes('ROLLBACK_EXAM_VERSION'))).toBe(true);
    // Ensure zero DELETE statements against historical v1/v2 data
    expect(queries.some((q) => /\bDELETE\b/iu.test(q.sql))).toBe(false);

    // Unpublish requires non-empty reason
    const emptyUnpub = await unpublishPost(
      makeRequest(`http://localhost:3001/api/v1/exams/${EXAM_ID}/unpublish`, 'POST', 'admin', {
        reason: '',
      }),
      { params: Promise.resolve({ id: EXAM_ID }) },
    );
    expect(emptyUnpub.status).toBe(400);
  });

  it('renders ExamReviewsClient and ExamVersionsClient smoke markup cleanly without runtime errors', () => {
    const reviewsHtml = renderToStaticMarkup(
      <ExamReviewsClient
        initialDrafts={[
          {
            id: DRAFT_ID,
            examCode: 'wp07-b2-01',
            slug: 'wp07-b2-01',
            title: 'ÖSD B2 Review Demo',
            cefrLevel: 'B2',
            providerFormat: 'ÖSD',
            workflowStatus: 'ai_checked',
            payload: buildValidAudioDraftPayload(),
            seoPublicQuestionOrders: [1, 2],
            aiCheckReport: {},
            reviewNotes: 'Thiếu citation câu 2',
            publishedExamId: EXAM_ID,
            publishedVersionId: V2_ID,
            createdBy: 'teacher@shd.edu.vn',
            updatedBy: 'teacher@shd.edu.vn',
            approvedBy: null,
            publishedAt: null,
            createdAt: '2026-12-05T10:00:00.000Z',
            updatedAt: '2026-12-05T12:00:00.000Z',
          },
        ]}
        initialAuditLogs={[]}
        userRole="teacher"
      />,
    );
    expect(reviewsHtml).toContain('Kiểm duyệt &amp; Xuất bản Đề thi');
    expect(reviewsHtml).toContain('ÖSD B2 Review Demo');
    expect(reviewsHtml).toContain('Từ chối');

    const versionsHtml = renderToStaticMarkup(
      <ExamVersionsClient
        initialData={{
          exam: {
            id: EXAM_ID,
            code: 'wp07-b2-01',
            slug: 'wp07-b2-01',
            title: 'ÖSD B2 Versioned',
            providerFormat: 'ÖSD B2',
            cefrLevel: 'B2',
            durationMinutes: 60,
            passingPercentage: 60,
            isActive: true,
            linkedDraftId: DRAFT_ID,
          },
          versions: [
            {
              id: V2_ID,
              examId: EXAM_ID,
              versionNumber: 2,
              status: 'published',
              contentHash: 'hashv2',
              publishedAt: '2026-12-05T12:00:00.000Z',
              createdAt: '2026-12-05T12:00:00.000Z',
              sectionCount: 2,
              lesenCount: 1,
              hoerenCount: 1,
              totalQuestions: 2,
              totalPoints: 2,
              totalAttempts: 3,
              inProgressAttempts: 1,
              latestReview: null,
              sections: [],
            },
            {
              id: V1_ID,
              examId: EXAM_ID,
              versionNumber: 1,
              status: 'archived',
              contentHash: 'hashv1',
              publishedAt: '2026-12-01T12:00:00.000Z',
              createdAt: '2026-12-01T12:00:00.000Z',
              sectionCount: 2,
              lesenCount: 1,
              hoerenCount: 1,
              totalQuestions: 2,
              totalPoints: 2,
              totalAttempts: 10,
              inProgressAttempts: 2,
              latestReview: null,
              sections: [],
            },
          ],
          auditLogs: [],
        }}
        userRole="admin"
      />,
    );
    expect(versionsHtml).toContain('Bảo toàn phiên làm bài E2E-07');
    expect(versionsHtml).toContain('Rollback về bản này');
    expect(versionsHtml).toContain('Gỡ xuất bản (Unpublish)');
  });
});
