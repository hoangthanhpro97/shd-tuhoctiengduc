import { validateExamFixture } from '@shd/contracts';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  draftPayloadToEditorState,
  mergeFormIntoCanonicalPayload,
} from '../lib/exam-editor-mapper';
import { runAiTechnicalCheck } from '../lib/exam-workflow';
import { ADMIN_ROLE_DEFINITIONS, type AdminRole } from '../lib/roles';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';

vi.mock('server-only', () => ({}));

const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockRecordAudit = vi.fn().mockResolvedValue({});

vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: mockQuery,
    connect: mockConnect,
  }),
}));

vi.mock('../lib/server/audit', () => ({
  recordAdminAuditLog: mockRecordAudit,
}));

function buildRequest(url: string, method: string, role: AdminRole, body?: unknown): NextRequest {
  const signingKey = process.env.ADMIN_SESSION_SECRET || 'shd-admin-dev-key';
  const token = createAdminSessionToken(ADMIN_ROLE_DEFINITIONS[role].defaultUser, signingKey, 60_000);
  return new NextRequest(url, {
    method,
    headers: {
      cookie: `${ADMIN_SESSION_COOKIE}=${token}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined
      ? { body: typeof body === 'string' ? body : JSON.stringify(body) }
      : {}),
  });
}

function buildCanonicalB2Fixture() {
  return {
    examMetadata: {
      examId: 'osd-b2-lossless-01',
      slug: 'osd-b2-lossless-01',
      title: 'ÖSD B2 Modelltest Lossless Original',
      cefrLevel: 'B2',
      providerFormat: 'ÖSD B2 Modelltest',
      disclaimer: 'Đề chuẩn kiểm thử bảo toàn dữ liệu.',
      totalDurationMinutes: 120,
      passPercentage: 60,
      scoringPolicy: {
        lesenMaxPoints: 2,
        hoerenMaxPoints: 2,
        minPassingScorePerSkill: 1,
      },
    },
    sections: [
      {
        sectionId: 'sec-lesen',
        skill: 'Lesen',
        title: 'Lesen · Teil 1 & 2',
        durationMinutes: 90,
        totalQuestions: 2,
        parts: [
          {
            part: 1,
            title: 'Teil 1: Überschriften zuordnen',
            durationMinutes: 45,
            totalQuestions: 1,
            tableMatrix: {
              columns: ['Text 1', 'Text 2'],
              rows: [{ label: 'Frage 1', questionIds: ['Q_L_1'] }],
            },
            stimulus: {
              type: 'text',
              title: 'Bildung im Wandel',
              content: 'Viele Universitäten digitalisieren ihre Bibliotheken.',
              annotations: { source: 'Wien Magazin 2025' },
            },
            questions: [
              {
                id: 'Q_L_1',
                order: 1,
                part: 1,
                questionType: 'matching',
                taskType: 'matching',
                sourcePage: 12,
                prompt: 'Ordnen Sie die passende Überschrift zu.',
                options: [
                  { id: 'A', text: 'Digitale Hochschulen' },
                  { id: 'B', text: 'Sport am Morgen' },
                  { id: 'C', text: 'Reisen per Bahn' },
                  { id: 'D', text: 'Kochen zu Hause' },
                ],
                publicExplanation: 'SEO Câu 1 phần đọc.',
                tableRowLabel: 'Person A',
                entityColumn: 'Text 1',
                exampleAnswer: 'Beispiel: Z',
              },
            ],
          },
          {
            part: 2,
            title: 'Teil 2: Kurzantworten',
            durationMinutes: 45,
            totalQuestions: 1,
            stimulus: {
              type: 'text',
              title: 'Sprachkurse online',
              content: 'Seit Januar kosten Onlinekurse 190 Euro.',
            },
            questions: [
              {
                id: 'Q_L_2',
                order: 2,
                part: 2,
                questionType: 'short_text',
                prompt: 'Wie hoch ist der Kurspreis?',
                options: [],
                maxLength: 60,
                displayMode: 'suffix',
                publicExplanation: 'SEO Câu 2 phần đọc.',
              },
            ],
          },
        ],
      },
      {
        sectionId: 'sec-hoeren',
        skill: 'Hoeren',
        title: 'Hören · Interview',
        durationMinutes: 30,
        totalQuestions: 2,
        stimulus: {
          type: 'audio',
          title: 'Radio Interview Wien',
          audioUrl: '/audio/osd-b2/test-01-teil-1.mp3',
          audioIncludesRepetition: true,
          dialogueTranscript: [
            {
              speakerId: 'S1',
              roleSide: 'Left',
              speakerName: 'Moderatorin',
              textDe: 'Guten Tag und herzlich willkommen!',
              textVi: 'Xin chào và nhiệt liệt chào mừng!',
              timestampStart: 0,
              timestampEnd: 3.5,
            },
          ],
          annotations: { speakerCount: 2 },
        },
        questions: [
          {
            id: 'Q_H_1',
            order: 1,
            part: 1,
            questionType: 'multiple_choice',
            prompt: 'Worüber spricht die Moderatorin?',
            options: [
              { id: 'A', text: 'Neue Studie' },
              { id: 'B', text: 'Wetterbericht' },
              { id: 'C', text: 'Bahnstreik' },
            ],
            publicExplanation: 'SEO Câu 1 phần nghe.',
          },
          {
            id: 'Q_H_2',
            order: 2,
            part: 1,
            questionType: 'fill_in_blank',
            prompt: 'Das Studio befindet sich in ____.',
            options: [],
            maxLength: 40,
            displayMode: 'inline',
            publicExplanation: 'SEO Câu 2 phần nghe.',
          },
        ],
      },
    ],
    serverGradingKeys: [
      {
        questionId: 'Q_L_1',
        correctOption: 'A',
        points: 1,
        citation: 'Viele Universitäten digitalisieren ihre Bibliotheken.',
        trapExplanationVi: 'Từ khóa Universitäten + digitalisieren.',
        tags: ['Lesen', 'matching', 'B2'],
      },
      {
        questionId: 'Q_L_2',
        correctOption: '190 Euro',
        acceptedAnswers: ['190 Euro', '190 EUR', '190 €'],
        normalizeRule: { trimWhitespace: true, caseInsensitive: true },
        points: 1,
        citation: 'Seit Januar kosten Onlinekurse 190 Euro.',
        trapExplanationVi: 'Chi tiết giá 190 Euro.',
        tags: ['Lesen', 'short_text'],
      },
      {
        questionId: 'Q_H_1',
        correctOption: 'A',
        points: 1,
        citation: 'Guten Tag und herzlich willkommen!',
        trapExplanationVi: 'Mở đầu phỏng vấn.',
        tags: ['Hoeren', 'B2'],
      },
      {
        questionId: 'Q_H_2',
        correctOption: 'Wien',
        acceptedAnswers: ['Wien', 'Wien Mitte'],
        normalizeRule: { trimWhitespace: true, caseInsensitive: true },
        points: 1,
        citation: 'Wien Radio',
        trapExplanationVi: 'Địa điểm Wien.',
        tags: ['Hoeren', 'fill_in_blank'],
      },
    ],
  };
}

describe('@shd/admin Lệnh 6: Lossless Merge, JSON Validate & Version Archive', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'unit-test-secret-l6';
  });

  it('preserves parts[], dialogueTranscript, tableMatrix, annotations, short_text and metadata during Form round-trip merge', () => {
    const basePayload = buildCanonicalB2Fixture();
    const editorState = draftPayloadToEditorState({
      examCode: 'osd-b2-lossless-01',
      slug: 'osd-b2-lossless-01',
      title: basePayload.examMetadata.title,
      cefrLevel: 'B2',
      providerFormat: 'ÖSD',
      payload: basePayload,
    });

    // Chỉnh sửa tiêu đề ở Form + câu hỏi đầu tiên
    const editedState = {
      ...editorState,
      title: 'ÖSD B2 Modelltest Edited In Form',
      sections: editorState.sections.map((sec, idx) =>
        idx === 0
          ? {
              ...sec,
              questions: sec.questions.map((q, qIdx) =>
                qIdx === 0 ? { ...q, prompt: 'Updated prompt from visual Form' } : q,
              ),
            }
          : sec,
      ),
    };

    const merged = mergeFormIntoCanonicalPayload(basePayload, editedState) as {
      examMetadata: { title: string; providerFormat: string };
      sections: Array<{
        parts?: Array<{
          tableMatrix?: unknown;
          stimulus: { annotations?: unknown };
          questions: Array<Record<string, unknown>>;
        }>;
        stimulus?: { dialogueTranscript?: unknown; annotations?: unknown };
        questions?: Array<Record<string, unknown>>;
      }>;
      serverGradingKeys: Array<Record<string, unknown>>;
    };

    expect(merged.examMetadata.title).toBe('ÖSD B2 Modelltest Edited In Form');
    expect(merged.examMetadata.providerFormat).toBe('ÖSD B2 Modelltest');
    expect(merged.sections[0]?.parts).toHaveLength(2);
    expect(merged.sections[0]?.parts?.[0]?.tableMatrix).toEqual(basePayload.sections[0]?.parts?.[0]?.tableMatrix);
    expect(merged.sections[0]?.parts?.[0]?.stimulus.annotations).toEqual({ source: 'Wien Magazin 2025' });
    expect(merged.sections[0]?.parts?.[0]?.questions[0]?.prompt).toBe('Updated prompt from visual Form');
    expect(merged.sections[0]?.parts?.[0]?.questions[0]?.sourcePage).toBe(12);
    expect(merged.sections[0]?.parts?.[0]?.questions[0]?.tableRowLabel).toBe('Person A');
    expect(merged.sections[0]?.parts?.[0]?.questions[0]?.entityColumn).toBe('Text 1');
    expect(merged.sections[0]?.parts?.[0]?.questions[0]?.exampleAnswer).toBe('Beispiel: Z');
    expect(merged.sections[0]?.parts?.[1]?.questions[0]?.questionType).toBe('short_text');
    expect(merged.sections[1]?.stimulus?.dialogueTranscript).toEqual(
      basePayload.sections[1]?.stimulus?.dialogueTranscript,
    );
    expect(merged.sections[1]?.stimulus?.annotations).toEqual({ speakerCount: 2 });
    expect(merged.serverGradingKeys[1]?.acceptedAnswers).toEqual(['190 Euro', '190 EUR', '190 €']);
    expect(merged.serverGradingKeys[0]?.tags).toEqual(['Lesen', 'matching', 'B2']);

    // Validate strict @shd/contracts & AI-Check passing
    expect(() => validateExamFixture(merged)).not.toThrow();
    const report = runAiTechnicalCheck(merged);
    expect(report.passed).toBe(true);
    expect(report.summary.totalQuestions).toBe(4);
  });

  it('validates raw JSON via POST /api/v1/exams/drafts/validate-json with RBAC and exact Zod field paths', async () => {
    const { POST } = await import('../app/api/v1/exams/drafts/validate-json/route');

    const consultantRes = await POST(
      buildRequest('http://localhost:3001/api/v1/exams/drafts/validate-json', 'POST', 'consultant', {
        rawJson: JSON.stringify(buildCanonicalB2Fixture()),
      }),
    );
    expect(consultantRes.status).toBe(403);

    const syntaxRes = await POST(
      buildRequest('http://localhost:3001/api/v1/exams/drafts/validate-json', 'POST', 'teacher', {
        rawJson: '{ "examMetadata": ',
      }),
    );
    expect(syntaxRes.status).toBe(400);
    const syntaxData = (await syntaxRes.json()) as {
      valid: boolean;
      errors: Array<{ path: string; message: string }>;
    };
    expect(syntaxData.valid).toBe(false);
    expect(syntaxData.errors[0]?.path).toBe('(syntax)');

    // Break nested field to confirm exact path diagnostic
    const brokenPayload = buildCanonicalB2Fixture();
    brokenPayload.sections[1]!.questions![0]!.prompt = '';
    const invalidRes = await POST(
      buildRequest('http://localhost:3001/api/v1/exams/drafts/validate-json', 'POST', 'teacher', {
        rawJson: JSON.stringify(brokenPayload),
      }),
    );
    expect(invalidRes.status).toBe(200);
    const invalidData = (await invalidRes.json()) as {
      valid: boolean;
      errors: Array<{ path: string; message: string }>;
    };
    expect(invalidData.valid).toBe(false);
    expect(invalidData.errors.some((e) => e.path === 'sections.1.questions.0.prompt')).toBe(true);

    // Valid fixture
    const validRes = await POST(
      buildRequest('http://localhost:3001/api/v1/exams/drafts/validate-json', 'POST', 'teacher', {
        rawJson: JSON.stringify(buildCanonicalB2Fixture()),
      }),
    );
    expect(validRes.status).toBe(200);
    const validData = (await validRes.json()) as {
      valid: boolean;
      errors: unknown[];
      metadata: { slug: string; cefrLevel: string } | null;
      report: { passed: boolean };
    };
    expect(validData.valid).toBe(true);
    expect(validData.errors).toEqual([]);
    expect(validData.metadata?.slug).toBe('osd-b2-lossless-01');
    expect(validData.report.passed).toBe(true);
  });

  it('archives prior published exam versions and logs previousVersionIds when publishing a replacement version', async () => {
    const clientQueries: Array<{ text: string; values?: unknown[] }> = [];
    const client = {
      release: vi.fn(),
      query: vi.fn(async (text: string, values?: unknown[]) => {
        clientQueries.push({ text, values });
        if (text === 'BEGIN' || text === 'COMMIT' || text === 'ROLLBACK') {
          return { rows: [] };
        }
        if (text.includes('FROM admin_exam_drafts') && text.includes('FOR UPDATE')) {
          return {
            rows: [
              {
                id: 'draft-uuid-1',
                exam_code: 'osd-b2-lossless-01',
                slug: 'osd-b2-lossless-01',
                title: 'ÖSD B2 Modelltest V2',
                cefr_level: 'B2',
                provider_format: 'ÖSD',
                workflow_status: 'teacher_approved',
                payload: buildCanonicalB2Fixture(),
                seo_public_question_orders: [1, 2],
                ai_check_report: {},
                review_notes: 'OK',
                published_exam_id: null,
                published_version_id: null,
                created_by: 'teacher@shd.vn',
                updated_by: 'teacher@shd.vn',
                approved_by: 'teacher@shd.vn',
                published_at: null,
                created_at: new Date(),
                updated_at: new Date(),
              },
            ],
          };
        }
        if (text.includes('SELECT id, code, slug FROM exams WHERE slug = $1')) {
          return {
            rows: [{ id: 'existing-exam-uuid', code: 'osd-b2-lossless-01', slug: 'osd-b2-lossless-01' }],
          };
        }
        if (text.includes('SELECT id, code, slug FROM exams WHERE code = $1')) {
          return {
            rows: [{ id: 'existing-exam-uuid', code: 'osd-b2-lossless-01', slug: 'osd-b2-lossless-01' }],
          };
        }
        if (text.includes('INSERT INTO tracks')) return { rows: [{ id: 'track-1' }] };
        if (text.includes('INSERT INTO exam_standards')) return { rows: [{ id: 'std-1' }] };
        if (text.includes('INSERT INTO levels')) return { rows: [{ id: 'lvl-1' }] };
        if (text.includes('UPDATE exams')) return { rows: [{ id: 'existing-exam-uuid' }] };
        if (text.includes("UPDATE exam_versions") && text.includes("status = 'archived'")) {
          return { rows: [{ id: 'old-v1-uuid', version_number: 1 }] };
        }
        if (text.includes('COALESCE(MAX(version_number), 0)::int + 1')) {
          return { rows: [{ next_ver: 2 }] };
        }
        if (text.includes('INSERT INTO exam_versions')) return { rows: [{ id: 'new-v2-uuid' }] };
        if (text.includes('INSERT INTO skills')) return { rows: [{ id: 'skill-1' }] };
        if (text.includes('INSERT INTO sections')) return { rows: [{ id: 'sec-1' }] };
        if (text.includes('INSERT INTO assets')) return { rows: [{ id: 'asset-1' }] };
        if (text.includes('INSERT INTO stimuli')) return { rows: [{ id: 'stim-1' }] };
        if (text.includes('INSERT INTO question_types')) return { rows: [{ id: 'qt-1' }] };
        if (text.includes('INSERT INTO questions')) return { rows: [{ id: 'q-1' }] };
        if (text.includes('UPDATE admin_exam_drafts')) {
          return {
            rows: [
              {
                id: 'draft-uuid-1',
                exam_code: 'osd-b2-lossless-01',
                slug: 'osd-b2-lossless-01',
                title: 'ÖSD B2 Modelltest V2',
                cefr_level: 'B2',
                provider_format: 'ÖSD',
                workflow_status: 'published',
                payload: buildCanonicalB2Fixture(),
                seo_public_question_orders: [1, 2],
                ai_check_report: {},
                review_notes: 'OK',
                published_exam_id: 'existing-exam-uuid',
                published_version_id: 'new-v2-uuid',
                created_by: 'teacher@shd.vn',
                updated_by: 'admin@shd.vn',
                approved_by: 'teacher@shd.vn',
                published_at: new Date(),
                created_at: new Date(),
                updated_at: new Date(),
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };
    mockConnect.mockResolvedValueOnce(client);

    const { publishAdminExamDraft } = await import('../lib/server/exam-drafts-service');
    const published = await publishAdminExamDraft('draft-uuid-1', ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser);

    expect(published.publishedExamId).toBe('existing-exam-uuid');
    expect(published.publishedVersionId).toBe('new-v2-uuid');
    expect(published.workflowStatus).toBe('published');

    const auditInsert = clientQueries.find((q) => q.text.includes('PUBLISH_EXAM_DRAFT'));
    expect(auditInsert).toBeTruthy();
    const auditMeta = JSON.parse(String(auditInsert?.values?.[3] ?? '{}')) as {
      examId: string;
      versionId: string;
      newVersionNumber: number;
      previousVersionIds: string[];
      archivedCount: number;
    };
    expect(auditMeta.examId).toBe('existing-exam-uuid');
    expect(auditMeta.versionId).toBe('new-v2-uuid');
    expect(auditMeta.newVersionNumber).toBe(2);
    expect(auditMeta.previousVersionIds).toEqual(['old-v1-uuid']);
    expect(auditMeta.archivedCount).toBe(1);
  });
});
