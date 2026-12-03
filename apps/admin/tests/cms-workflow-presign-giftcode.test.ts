import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAdminSessionToken, ADMIN_SESSION_COOKIE } from '../lib/server/session-token';
import { runAiTechnicalCheck } from '../lib/exam-workflow';
import {
  buildR2StorageKey,
  PresignAudioUploadSchema,
  slugifyAudioFileName,
} from '../lib/media-presign';
import { CreateGiftCodeSchema, isGiftCodeUsable } from '../lib/gift-codes';
import { ADMIN_ROLE_DEFINITIONS, type AdminRole } from '../lib/roles';

vi.mock('server-only', () => ({}));

const mockAdminQuery = vi.fn();
const mockAppQuery = vi.fn();
const mockRecordAudit = vi.fn().mockResolvedValue({});

vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: mockAdminQuery,
  }),
}));

vi.mock('../lib/server/audit', () => ({
  recordAdminAuditLog: mockRecordAudit,
}));

vi.mock('../../web/lib/server/db', () => ({
  getAppPool: () => ({
    query: mockAppQuery,
  }),
}));

function buildAdminRequest(url: string, method: string, role: AdminRole, body?: unknown): NextRequest {
  const signingKey = process.env.ADMIN_SESSION_SECRET || 'shd-admin-dev-key';
  const token = createAdminSessionToken(ADMIN_ROLE_DEFINITIONS[role].defaultUser, signingKey, 60_000);
  return new NextRequest(url, {
    method,
    headers: {
      cookie: `${ADMIN_SESSION_COOKIE}=${token}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('@shd/admin Phase 2 RBAC, Presigned R2, AI-Check B1/B2 & Gift Codes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'unit-test-admin-secret-key';
    process.env.NEXT_PUBLIC_STUDENT_WEB_URL = 'http://localhost:3000';
  });

  it('validates audio filenames securely and rejects path traversal for R2 presign', () => {
    expect(slugifyAudioFileName('Bài Nghe ÖSD B2 #01!.mp3')).toBe('bai-nghe-osd-b2-01.mp3');
    expect(buildR2StorageKey('osd-b2', 'Teil 01.mp3')).toBe('osd-b2/teil-01.mp3');

    expect(
      PresignAudioUploadSchema.safeParse({
        fileName: '../../secret.mp3',
        contentType: 'audio/mpeg',
        fileSizeBytes: 1024,
        folder: 'osd-b2',
      }).success,
    ).toBe(false);

    expect(
      PresignAudioUploadSchema.safeParse({
        fileName: 'audio.wav',
        contentType: 'audio/mpeg',
        fileSizeBytes: 1024,
        folder: 'osd-b2',
      }).success,
    ).toBe(false);
  });

  it('enforces RBAC and returns structured 503 when R2 env vars are missing on presign-upload', async () => {
    const mediaPresignModule = await import('../lib/media-presign');
    const spy = vi.spyOn(mediaPresignModule, 'readR2EnvConfig').mockReturnValue({
      ok: false,
      missing: ['R2_S3_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'],
    });

    const { POST } = await import('../app/api/v1/media/presign-upload/route');

    const consultantRes = await POST(
      buildAdminRequest('http://localhost:3001/api/v1/media/presign-upload', 'POST', 'consultant', {
        fileName: 'test.mp3',
        contentType: 'audio/mpeg',
        fileSizeBytes: 2048,
        folder: 'osd-b2',
      }),
    );
    expect(consultantRes.status).toBe(403);

    const badInputRes = await POST(
      buildAdminRequest('http://localhost:3001/api/v1/media/presign-upload', 'POST', 'teacher', {
        fileName: '../bad.mp3',
        contentType: 'audio/mpeg',
        fileSizeBytes: 2048,
        folder: 'osd-b2',
      }),
    );
    expect(badInputRes.status).toBe(400);

    const missingEnvRes = await POST(
      buildAdminRequest('http://localhost:3001/api/v1/media/presign-upload', 'POST', 'teacher', {
        fileName: 'osd-b2-test.mp3',
        contentType: 'audio/mpeg',
        fileSizeBytes: 2048,
        folder: 'osd-b2',
      }),
    );
    expect(missingEnvRes.status).toBe(503);
    const missingJson = (await missingEnvRes.json()) as { error: string; missingVars: string[] };
    expect(missingJson.error).toBe('R2_NOT_CONFIGURED');
    expect(missingJson.missingVars).toContain('R2_S3_ENDPOINT');

    spy.mockRestore();
  });

  it('enforces RBAC on /api/v1/gift-codes for super_admin, consultant, and teacher', async () => {
    const { GET, POST } = await import('../app/api/v1/gift-codes/route');

    const teacherGet = await GET(
      buildAdminRequest('http://localhost:3001/api/v1/gift-codes', 'GET', 'teacher'),
    );
    expect(teacherGet.status).toBe(403);

    mockAdminQuery.mockResolvedValueOnce({
      rows: [
        {
          code: 'SHD-DEMO-2026',
          description: 'Demo',
          days_granted: 7,
          max_uses: 500,
          used_count: 1,
          expires_at: '2027-12-31T00:00:00.000Z',
          is_active: true,
          created_by: 'admin@shd.edu.vn',
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    const consultantGet = await GET(
      buildAdminRequest('http://localhost:3001/api/v1/gift-codes', 'GET', 'consultant'),
    );
    expect(consultantGet.status).toBe(200);

    const consultantPost = await POST(
      buildAdminRequest('http://localhost:3001/api/v1/gift-codes', 'POST', 'consultant', {
        code: 'NEW-2026',
        daysGranted: 7,
      }),
    );
    expect(consultantPost.status).toBe(403);

    mockAdminQuery.mockResolvedValueOnce({
      rows: [
        {
          code: 'SHD-NEW-2026',
          description: 'New Campaign',
          days_granted: 14,
          max_uses: 50,
          used_count: 0,
          expires_at: null,
          is_active: true,
          created_by: 'admin@shd.edu.vn',
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    const adminPost = await POST(
      buildAdminRequest('http://localhost:3001/api/v1/gift-codes', 'POST', 'super_admin', {
        code: 'shd-new-2026',
        description: 'New Campaign',
        daysGranted: 14,
        maxUses: 50,
      }),
    );
    expect(adminPost.status).toBe(201);
    const json = (await adminPost.json()) as { item: { code: string } };
    expect(json.item.code).toBe('SHD-NEW-2026');
  });

  it('blocks teacher from calling publish route (super_admin only)', async () => {
    const { POST } = await import('../app/api/v1/exams/drafts/[id]/publish/route');
    const teacherPublish = await POST(
      buildAdminRequest(
        'http://localhost:3001/api/v1/exams/drafts/20000000-0000-4000-8000-000000000001/publish',
        'POST',
        'teacher',
      ),
      { params: Promise.resolve({ id: '20000000-0000-4000-8000-000000000001' }) },
    );
    expect(teacherPublish.status).toBe(403);
  });

  it('validates B1 and ÖSD B2 drafts accurately with runAiTechnicalCheck', () => {
    const b1Report = runAiTechnicalCheck({
      examMetadata: {
        examId: 'b1-check-01',
        slug: 'b1-check-01',
        title: 'B1 Test',
        cefrLevel: 'B1',
        providerFormat: 'ÖSD B1',
        disclaimer: 'Test',
        totalDurationMinutes: 105,
        passPercentage: 60,
        scoringPolicy: { lesenMaxPoints: 30, hoerenMaxPoints: 30, minPassingScorePerSkill: 18 },
      },
      sections: [
        {
          sectionId: 'lesen-b1',
          skill: 'Lesen',
          title: 'Lesen B1',
          durationMinutes: 65,
          totalQuestions: 2,
          stimulus: { type: 'text', content: 'Deutsch Text...' },
          questions: [
            {
              id: 'B1_Q1',
              order: 1,
              part: 1,
              questionType: 'multiple_choice',
              prompt: 'Frage 1',
              options: [
                { id: 'A', text: 'A' },
                { id: 'B', text: 'B' },
              ],
              publicExplanation: 'SEO Q1',
            },
            {
              id: 'B1_Q2',
              order: 2,
              part: 1,
              questionType: 'multiple_choice',
              prompt: 'Frage 2',
              options: [
                { id: 'A', text: 'A' },
                { id: 'B', text: 'B' },
              ],
              publicExplanation: 'SEO Q2',
            },
          ],
        },
        {
          sectionId: 'hoeren-b1',
          skill: 'Hoeren',
          title: 'Hören B1',
          durationMinutes: 40,
          totalQuestions: 1,
          stimulus: { type: 'audio', audioUrl: '/audio/osd-b1/test-01-teil-1.mp3' },
          questions: [
            {
              id: 'B1_H1',
              order: 1,
              part: 1,
              questionType: 'binary',
              prompt: 'Richtig/Falsch',
              options: [
                { id: 'R', text: 'Richtig' },
                { id: 'F', text: 'Falsch' },
              ],
              publicExplanation: 'SEO H1',
            },
          ],
        },
      ],
      serverGradingKeys: [
        { questionId: 'B1_Q1', correctOption: 'A', points: 15, citation: '1', trapExplanationVi: 't1', tags: ['Lesen'] },
        { questionId: 'B1_Q2', correctOption: 'B', points: 15, citation: '2', trapExplanationVi: 't2', tags: ['Lesen'] },
        { questionId: 'B1_H1', correctOption: 'R', points: 30, citation: '3', trapExplanationVi: 't3', tags: ['Hoeren'] },
      ],
    });
    expect(b1Report.passed).toBe(true);
    expect(b1Report.errors).toEqual([]);
    expect(b1Report.warnings).toEqual([]);

    const b2PartialReport = runAiTechnicalCheck({
      examMetadata: {
        examId: 'osd-b2-cms-check',
        slug: 'osd-b2-cms-check',
        title: 'ÖSD B2 CMS Check',
        cefrLevel: 'B2',
        providerFormat: 'ÖSD B2',
        disclaimer: 'Test B2',
        totalDurationMinutes: 120,
        passPercentage: 60,
        scoringPolicy: { lesenMaxPoints: 20, hoerenMaxPoints: 20, minPassingScorePerSkill: 12 },
      },
      sections: [
        {
          sectionId: 'lesen-b2',
          skill: 'Lesen',
          title: 'Lesen B2',
          durationMinutes: 90,
          totalQuestions: 2,
          stimulus: { type: 'text', content: 'Berufsbildung...' },
          questions: [
            {
              id: 'B2_L1',
              order: 1,
              part: 3,
              questionType: 'fill_in_blank',
              displayMode: 'suffix',
              maxLength: 3,
              prompt: 'Ausbild___',
              options: [],
              publicExplanation: 'Hau to -ung',
            },
            {
              id: 'B2_L2',
              order: 2,
              part: 4,
              questionType: 'fill_in_blank',
              displayMode: 'inline',
              maxLength: 20,
              prompt: '___ Durchschnitt',
              options: [],
              publicExplanation: 'im / pro',
            },
          ],
        },
      ],
      serverGradingKeys: [
        {
          questionId: 'B2_L1',
          correctOption: 'ung',
          normalizeRule: { trimHyphen: true, caseInsensitive: true },
          points: 0.25,
          citation: '1',
          trapExplanationVi: 'suffix',
          tags: ['Lesen'],
        },
        {
          questionId: 'B2_L2',
          correctOption: 'im',
          acceptedAnswers: ['im', 'pro'],
          normalizeRule: { caseInsensitive: true },
          points: 0.5,
          citation: '2',
          trapExplanationVi: 'acceptedAnswers',
          tags: ['Lesen'],
        },
      ],
    });
    expect(b2PartialReport.passed).toBe(true);
    expect(b2PartialReport.summary.fillInBlankCount).toBe(2);
    expect(b2PartialReport.warnings.length).toBeGreaterThan(0);

    const missingAudioReport = runAiTechnicalCheck({
      examMetadata: {
        examId: 'missing-audio',
        slug: 'missing-audio',
        title: 'Missing Audio',
        cefrLevel: 'B2',
        providerFormat: 'ÖSD B2',
        disclaimer: 'Test',
        totalDurationMinutes: 30,
        passPercentage: 60,
        scoringPolicy: { lesenMaxPoints: 0, hoerenMaxPoints: 10, minPassingScorePerSkill: 6 },
      },
      sections: [
        {
          sectionId: 'h1',
          skill: 'Hoeren',
          title: 'Hören thiếu audio',
          durationMinutes: 30,
          totalQuestions: 1,
          stimulus: { type: 'audio', dialogueTranscript: [{ speaker: 'A', text: 'Hallo' }] },
          questions: [
            {
              id: 'H_1',
              order: 1,
              part: 1,
              questionType: 'multiple_select',
              prompt: 'Chọn 2',
              options: [
                { id: 'A', text: 'A' },
                { id: 'C', text: 'C' },
              ],
              publicExplanation: 'preview',
            },
          ],
        },
      ],
      serverGradingKeys: [
        { questionId: 'H_1', correctOption: 'A,C', points: 10, citation: '1', trapExplanationVi: '2 opts', tags: ['Hoeren'] },
      ],
    });
    expect(missingAudioReport.passed).toBe(false);
    expect(missingAudioReport.errors.some((e) => e.includes('audioUrl'))).toBe(true);
  });

  it('normalizes Gift Code inputs, checks usability, and exercises web DB route statuses', async () => {
    expect(CreateGiftCodeSchema.parse({ code: ' shd-tet-2026 ', daysGranted: 30 }).code).toBe(
      'SHD-TET-2026',
    );
    expect(
      isGiftCodeUsable({
        isActive: true,
        expiresAt: '2025-01-01T00:00:00.000Z',
        usedCount: 0,
        maxUses: 10,
      }),
    ).toBe(false);

    const { POST: webGiftCodePost } = await import('../../web/app/api/v1/account/gift-code/route');

    // Valid code -> 200 + daysGranted
    mockAppQuery.mockResolvedValueOnce({
      rows: [{ code: 'SHD-DEMO-2026', days_granted: 7 }],
    });
    const okReq = new NextRequest('http://localhost:3000/api/v1/account/gift-code', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'shd_visitor=test-visitor-cookie-value',
      },
      body: JSON.stringify({ code: 'shd-demo-2026' }),
    });
    const okRes = await webGiftCodePost(okReq);
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      redeemed: true,
      code: 'GIFT_CODE_REDEEMED',
      giftCode: 'SHD-DEMO-2026',
      daysGranted: 7,
    });

    // Expired/exhausted code -> 410
    mockAppQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ code: 'SHD-EXPIRED' }] });
    const expiredReq = new NextRequest('http://localhost:3000/api/v1/account/gift-code', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'shd_visitor=test-visitor-cookie-value',
      },
      body: JSON.stringify({ code: 'SHD-EXPIRED' }),
    });
    const expiredRes = await webGiftCodePost(expiredReq);
    expect(expiredRes.status).toBe(410);

    // Non-existent code -> 404
    mockAppQuery.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
    const missingReq = new NextRequest('http://localhost:3000/api/v1/account/gift-code', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'shd_visitor=test-visitor-cookie-value',
      },
      body: JSON.stringify({ code: 'DOES-NOT-EXIST' }),
    });
    const missingRes = await webGiftCodePost(missingReq);
    expect(missingRes.status).toBe(404);

    // Google Demo auth session without prior shd_visitor cookie -> auto-issues shd_visitor & redeems (200)
    mockAppQuery
      .mockResolvedValueOnce({ rows: [{ create_visitor: 'vis-google-demo' }] })
      .mockResolvedValueOnce({ rows: [{ code: 'SHD-GOOGLE-2026', days_granted: 14 }] });
    const googleOnlyReq = new NextRequest('http://localhost:3000/api/v1/account/gift-code', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'shd_auth_session=mock-demo-uuid',
      },
      body: JSON.stringify({ code: 'shd-google-2026' }),
    });
    const googleOnlyRes = await webGiftCodePost(googleOnlyReq);
    expect(googleOnlyRes.status).toBe(200);
    expect(googleOnlyRes.headers.get('set-cookie')).toContain('shd_visitor=');
    expect(await googleOnlyRes.json()).toEqual({
      redeemed: true,
      code: 'GIFT_CODE_REDEEMED',
      giftCode: 'SHD-GOOGLE-2026',
      daysGranted: 14,
    });
  });
});
