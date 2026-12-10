import { encryptPhoneEnvelope } from '@shd/db';
import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudentsClient } from '../components/StudentsClient';
import { StudentDetailClient } from '../components/StudentDetailClient';
import { ADMIN_ROLE_DEFINITIONS, STAFF_ROLE_DEFINITIONS, type AnyAdminRole } from '../lib/roles';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';
import type { ListStudentsResult, StudentDetailResult } from '../lib/server/students-service';

vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/students',
}));

const PII_SECRET = 'test-wp09-pii-secret-32-chars-minimum-01';

function studentUuid(index: number): string {
  return `00000000-0000-4000-9000-${String(index).padStart(12, '0')}`;
}

interface MockLearnerRecord {
  id: string;
  full_name: string;
  phone_encrypted: string;
  email: string;
  age_group: 'student_under18' | 'university' | 'worker' | 'parent';
  is_under_18: boolean;
  phone_verified_at: Date | null;
  anonymized_at: Date | null;
  learning_goal_code: string | null;
  learning_goal_name: string | null;
  target_level_code: string | null;
  target_level_name: string | null;
  exam_timeline: string | null;
  academic_notes: string | null;
  goal_updated_at: Date | null;
  goal_updated_by: string | null;
  guardian_status: string | null;
  lead_temperature: 'hot' | 'warm' | 'nurture' | null;
  attempts_count: number;
  graded_count: number;
  latest_cefr_estimate: string | null;
  latest_percentage: number | null;
  latest_score: number | null;
  latest_max_score: number | null;
  last_attempt_at: Date | null;
  created_at: Date;
}

const GOAL_CATALOG = new Map<string, string>([
  ['ausbildung', 'Du học nghề Đức'],
  ['career_18b', 'Chương trình §18b'],
  ['intensive', 'Lớp Cấp tốc'],
  ['certificate', 'Chứng chỉ B1/B2'],
]);

const LEVEL_CATALOG = [
  { code: 'A1', name: 'CEFR A1', rank_order: 1 },
  { code: 'A2', name: 'CEFR A2', rank_order: 2 },
  { code: 'B1', name: 'CEFR B1', rank_order: 3 },
  { code: 'B2', name: 'CEFR B2', rank_order: 4 },
];

const mockLearners = new Map<string, MockLearnerRecord>();
const mockAuditRows: Array<{
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  metadata: Record<string, unknown>;
  created_at: Date;
}> = [];
const mockEventsByLearner = new Map<
  string,
  Array<{
    id: string;
    event_name: string;
    event_payload: Record<string, unknown>;
    created_at: Date;
    exam_title: string | null;
    version_number: number | null;
  }>
>();
const mockAttemptsByLearner = new Map<
  string,
  Array<{
    attempt_id: string;
    result_id: string | null;
    exam_id: string;
    exam_slug: string;
    exam_title: string;
    exam_standard_code: string;
    exam_level_code: string;
    version_id: string;
    version_number: number;
    version_status: string;
    mode: 'exam' | 'practice';
    section_filter: 'all' | 'lesen' | 'hoeren';
    status: 'in_progress' | 'submitted' | 'graded';
    started_at: Date;
    submitted_at: Date | null;
    graded_at: Date | null;
    total_score: number | null;
    max_possible_score: number | null;
    percentage: number | null;
    passing_percentage_snapshot: number | null;
    cefr_estimate_code: string | null;
    benchmark_status_code: 'pass' | 'near_pass' | 'not_pass' | null;
  }>
>();

const mockQuery = vi.fn(async (sql: string, params: unknown[] = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();

  if (normalized.includes('FROM learning_goals WHERE is_active = true')) {
    return {
      rows: [...GOAL_CATALOG.entries()].map(([code, name]) => ({ code, name })),
      rowCount: GOAL_CATALOG.size,
    };
  }

  if (normalized.includes('FROM levels WHERE is_active = true')) {
    return { rows: LEVEL_CATALOG, rowCount: LEVEL_CATALOG.length };
  }

  if (normalized.startsWith('SELECT count(*)::int AS total FROM v_staff_learners lr')) {
    const filtered = filterMockLearners(normalized, params);
    return { rows: [{ total: filtered.length }], rowCount: 1 };
  }

  if (normalized.startsWith('SELECT lr.id, lr.full_name, lr.phone_masked') && normalized.includes('LIMIT $')) {
    const limit = Number(params[params.length - 2] ?? 20);
    const offset = Number(params[params.length - 1] ?? 0);
    const filterParams = params.slice(0, params.length - 2);
    const filtered = filterMockLearners(normalized, filterParams);
    const pageRows = filtered.slice(offset, offset + limit);
    return { rows: pageRows, rowCount: pageRows.length };
  }

  if (normalized.startsWith('SELECT lr.id, lr.full_name, lr.phone_masked') && normalized.includes('WHERE lr.id = $1')) {
    const row = mockLearners.get(String(params[0] ?? ''));
    return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
  }

  if (normalized.startsWith('SELECT id, learning_goal_code, target_level_code, academic_notes FROM v_staff_learners WHERE id = $1')) {
    const row = mockLearners.get(String(params[0] ?? ''));
    return {
      rows: row
        ? [
            {
              id: row.id,
              learning_goal_code: row.learning_goal_code,
              target_level_code: row.target_level_code,
              academic_notes: row.academic_notes,
            },
          ]
        : [],
      rowCount: row ? 1 : 0,
    };
  }

  if (normalized.startsWith('SELECT update_learner_learning_goal(')) {
    const learnerId = String(params[0]);
    const goalCode = (params[1] as string | null) ?? null;
    const levelCode = (params[2] as string | null) ?? null;
    const notes = (params[3] as string | null) ?? null;
    const updatedBy = String(params[4] ?? 'admin@shd.edu.vn');
    const row = mockLearners.get(learnerId);
    if (!row) {
      const err = new Error('NOT_FOUND') as Error & { code: string };
      err.code = 'P0002';
      throw err;
    }
    if (goalCode && !GOAL_CATALOG.has(goalCode)) {
      const err = new Error('INVALID_ARGUMENT') as Error & { code: string };
      err.code = '22000';
      throw err;
    }
    const now = new Date();
    row.learning_goal_code = goalCode;
    row.learning_goal_name = goalCode ? (GOAL_CATALOG.get(goalCode) ?? null) : null;
    row.target_level_code = levelCode;
    row.target_level_name = levelCode ? `CEFR ${levelCode}` : null;
    row.academic_notes = notes;
    row.goal_updated_at = now;
    row.goal_updated_by = updatedBy;
    return { rows: [{ updated_at: now }], rowCount: 1 };
  }

  if (normalized.startsWith('INSERT INTO admin_audit_logs')) {
    const entry = {
      id: `audit-${mockAuditRows.length + 1}`,
      actor_email: String(params[0]),
      actor_role: String(params[1]),
      action: String(params[2]),
      target_type: String(params[3]),
      target_id: String(params[4]),
      metadata: JSON.parse(String(params[5] ?? '{}')) as Record<string, unknown>,
      created_at: new Date(),
    };
    mockAuditRows.unshift(entry);
    return { rows: [entry], rowCount: 1 };
  }

  if (normalized.includes('FROM exam_attempts ea JOIN exam_versions ev')) {
    const rows = mockAttemptsByLearner.get(String(params[0] ?? '')) ?? [];
    return { rows, rowCount: rows.length };
  }

  if (normalized.includes('FROM v_staff_learning_event_analytics le')) {
    const rows = mockEventsByLearner.get(String(params[0] ?? '')) ?? [];
    return { rows, rowCount: rows.length };
  }

  if (normalized.includes('FROM result_section_scores rss')) {
    const attempts = mockAttemptsByLearner.get(String(params[0] ?? '')) ?? [];
    const graded = attempts.filter((a) => a.result_id !== null);
    const rows = graded.flatMap((a) => [
      {
        result_id: a.result_id,
        section_id: `sec-lesen-${a.version_number}`,
        section_title: `Leseverstehen v${a.version_number}`,
        section_order: 1,
        skill_code: 'Lesen',
        skill_name: 'Đọc hiểu',
        score: a.version_number === 1 ? 11 : 12,
        max_score: 15,
        cefr_code: 'B1',
      },
      {
        result_id: a.result_id,
        section_id: `sec-hoeren-${a.version_number}`,
        section_title: `Hörverstehen v${a.version_number}`,
        section_order: 2,
        skill_code: 'Hoeren',
        skill_name: 'Nghe hiểu',
        score: 10,
        max_score: 15,
        cefr_code: 'B1',
      },
    ]);
    return { rows, rowCount: rows.length };
  }

  if (normalized.includes('FROM result_item_scores ris JOIN results r')) {
    const attempts = mockAttemptsByLearner.get(String(params[0] ?? '')) ?? [];
    const graded = attempts.filter((a) => a.result_id !== null);
    if (normalized.includes('ris.is_correct = false')) {
      const rows = graded.map((a) => ({
        result_id: a.result_id,
        question_id: `q-${a.attempt_id}-5`,
        source_question_id: `SRC-${a.version_number}-Q5`,
        question_order: 5,
        section_title: `Leseverstehen v${a.version_number}`,
        skill_code: 'Lesen',
        prompt_text: 'Welcher Termin passt laut Anzeige?',
        selected_option_label: 'C',
        earned_points: 0,
        max_points: 1,
      }));
      return { rows, rowCount: rows.length };
    }
    const rows = graded.map((a) => ({
      result_id: a.result_id,
      total_items: 30,
      incorrect_items: 9,
    }));
    return { rows, rowCount: rows.length };
  }

  if (normalized.includes('FROM admin_audit_logs WHERE target_type = \'learner\'')) {
    const targetId = String(params[0] ?? '');
    const rows = mockAuditRows.filter((r) => r.target_id === targetId);
    return { rows, rowCount: rows.length };
  }

  return { rows: [], rowCount: 0 };
});

function filterMockLearners(normalizedSql: string, params: unknown[]): MockLearnerRecord[] {
  let list = [...mockLearners.values()].sort(
    (a, b) => b.created_at.getTime() - a.created_at.getTime() || a.id.localeCompare(b.id),
  );
  let idx = 0;

  if (normalizedSql.includes('lr.full_name ILIKE')) {
    const needle = String(params[idx] ?? '').replace(/%/g, '').trim().toLowerCase();
    idx += 1;
    if (needle) {
      list = list.filter(
        (r) =>
          r.full_name.toLowerCase().includes(needle) ||
          r.id.toLowerCase().includes(needle) ||
          `hv-${r.id.replace(/-/g, '').slice(0, 8)}`.toLowerCase().includes(needle) ||
          (r.learning_goal_code ?? '').toLowerCase().includes(needle) ||
          (r.learning_goal_name ?? '').toLowerCase().includes(needle) ||
          (r.target_level_code ?? '').toLowerCase().includes(needle),
      );
    }
  }

  if (normalizedSql.includes('COALESCE(lr.learning_goal_code, ldg.code) =')) {
    const goal = String(params[idx] ?? '');
    idx += 1;
    list = list.filter((r) => r.learning_goal_code === goal);
  }

  if (normalizedSql.includes("upper(COALESCE(lr.target_level_code, '')) =")) {
    const level = String(params[idx] ?? '').toUpperCase();
    list = list.filter(
      (r) =>
        (r.target_level_code ?? '').toUpperCase() === level ||
        (r.latest_cefr_estimate ?? '').toUpperCase() === level,
    );
  }

  if (normalizedSql.includes('attempts_count, 0) > 0')) {
    list = list.filter((r) => r.attempts_count > 0);
  } else if (normalizedSql.includes('attempts_count, 0) = 0')) {
    list = list.filter((r) => r.attempts_count === 0);
  }

  return list;
}

vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: mockQuery,
  }),
}));

function buildCookieForRole(role: AnyAdminRole): string {
  const baseUser =
    role === 'super_admin' || role === 'teacher' || role === 'consultant'
      ? ADMIN_ROLE_DEFINITIONS[role].defaultUser
      : {
          email: `${role}@shd.edu.vn`,
          name: STAFF_ROLE_DEFINITIONS[role].label,
          role,
          authMode: 'demo' as const,
        };
  const token = createAdminSessionToken(baseUser, process.env.ADMIN_SESSION_SECRET!, 60_000);
  return `${ADMIN_SESSION_COOKIE}=${token}`;
}

function makeRequest(url: string, method: string, role: AnyAdminRole | null, body?: unknown): NextRequest {
  const headers: Record<string, string> = {};
  if (role) headers.cookie = buildCookieForRole(role);
  if (body !== undefined) headers['content-type'] = 'application/json';
  return new NextRequest(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function seed55MockLearners(): void {
  mockLearners.clear();
  mockAuditRows.length = 0;
  mockEventsByLearner.clear();
  mockAttemptsByLearner.clear();

  const baseTime = new Date('2026-12-01T10:00:00.000Z').getTime();
  for (let i = 1; i <= 55; i += 1) {
    const id = studentUuid(i);
    const hasGradedAttempt = i === 1;
    const isUnattempted = i === 55;
    const rawPhone = `0901234${String(100 + i).slice(-3)}`;
    mockLearners.set(id, {
      id,
      full_name: `Hoc Vien ${String(i).padStart(2, '0')} Nguyen`,
      phone_encrypted: encryptPhoneEnvelope(rawPhone, PII_SECRET),
      email: `hocvien${String(i).padStart(2, '0')}@example.com`,
      age_group: i % 3 === 0 ? 'student_under18' : 'university',
      is_under_18: i % 3 === 0,
      phone_verified_at: new Date(baseTime - i * 60_000),
      anonymized_at: null,
      learning_goal_code: i % 2 === 0 ? 'career_18b' : 'ausbildung',
      learning_goal_name: i % 2 === 0 ? 'Chương trình §18b' : 'Du học nghề Đức',
      target_level_code: i === 55 ? 'B2' : 'B1',
      target_level_name: i === 55 ? 'CEFR B2' : 'CEFR B1',
      exam_timeline: '1_3m',
      academic_notes: i === 1 ? 'Cần luyện thêm phần Nghe Teil 3.' : null,
      goal_updated_at: null,
      goal_updated_by: null,
      guardian_status: i % 3 === 0 ? 'pending' : null,
      lead_temperature: 'warm',
      attempts_count: hasGradedAttempt ? 2 : isUnattempted ? 0 : 1,
      graded_count: hasGradedAttempt ? 2 : 0,
      latest_cefr_estimate: hasGradedAttempt ? 'B1' : null,
      latest_percentage: hasGradedAttempt ? 76.67 : null,
      latest_score: hasGradedAttempt ? 23 : null,
      latest_max_score: hasGradedAttempt ? 30 : null,
      last_attempt_at: hasGradedAttempt ? new Date('2026-12-05T09:30:00.000Z') : null,
      created_at: new Date(baseTime - i * 60_000),
    });
  }

  // Seed historical v1 (archived after exam republished v2) + current v2 for learner #1
  const student1 = studentUuid(1);
  mockEventsByLearner.set(student1, [
    {
      id: 'ev-1',
      event_name: 'diktat_completed',
      event_payload: { slug: 'im-restaurant', title: 'Im Restaurant' },
      created_at: new Date('2026-12-04T08:00:00.000Z'),
      exam_title: null,
      version_number: null,
    },
  ]);
  mockAttemptsByLearner.set(student1, [
    {
      attempt_id: 'att-v2',
      result_id: 'res-v2',
      exam_id: 'exam-goethe-1',
      exam_slug: 'goethe-b1-test-01',
      exam_title: 'Goethe-Zertifikat B1 · Mock Test 01',
      exam_standard_code: 'goethe',
      exam_level_code: 'B1',
      version_id: 'ver-2',
      version_number: 2,
      version_status: 'published',
      mode: 'exam',
      section_filter: 'all',
      status: 'graded',
      started_at: new Date('2026-12-05T09:00:00.000Z'),
      submitted_at: new Date('2026-12-05T09:28:00.000Z'),
      graded_at: new Date('2026-12-05T09:30:00.000Z'),
      total_score: 23,
      max_possible_score: 30,
      percentage: 76.67,
      passing_percentage_snapshot: 60,
      cefr_estimate_code: 'B1',
      benchmark_status_code: 'pass',
    },
    {
      attempt_id: 'att-v1',
      result_id: 'res-v1',
      exam_id: 'exam-goethe-1',
      exam_slug: 'goethe-b1-test-01',
      exam_title: 'Goethe-Zertifikat B1 · Mock Test 01',
      exam_standard_code: 'goethe',
      exam_level_code: 'B1',
      version_id: 'ver-1',
      version_number: 1,
      version_status: 'archived',
      mode: 'exam',
      section_filter: 'all',
      status: 'graded',
      started_at: new Date('2026-12-02T09:00:00.000Z'),
      submitted_at: new Date('2026-12-02T09:29:00.000Z'),
      graded_at: new Date('2026-12-02T09:30:00.000Z'),
      total_score: 21,
      max_possible_score: 30,
      percentage: 70,
      passing_percentage_snapshot: 60,
      cefr_estimate_code: 'B1',
      benchmark_status_code: 'pass',
    },
  ]);
}

describe('@shd/admin WP09 M07 Students Management & PII RBAC', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (process.env as Record<string, string | undefined>).NODE_ENV = 'test';
    process.env.SHD_RUNTIME_STAGE = 'demo';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'true';
    process.env.SHD_DEMO_MODE = 'true';
    process.env.ADMIN_SESSION_SECRET = 'wp09-admin-session-secret-32-chars!';
    process.env.DATABASE_URL = 'postgresql://shd_staff_api:test@127.0.0.1:5432/shd_tuhoctiengduc';
    process.env.PII_ENCRYPTION_KEY = PII_SECRET;
    seed55MockLearners();
  });

  it('paginates >50 students from DB and searches records beyond offset 50 (M07.01)', async () => {
    const { GET: studentsGet } = await import('../app/api/v1/students/route');

    const page3Res = await studentsGet(
      makeRequest('http://localhost:3001/api/v1/students?page=3&pageSize=20', 'GET', 'admin'),
    );
    expect(page3Res.status).toBe(200);
    const page3Data = (await page3Res.json()) as ListStudentsResult;

    expect(page3Data.total).toBe(55);
    expect(page3Data.totalPages).toBe(3);
    expect(page3Data.page).toBe(3);
    expect(page3Data.items).toHaveLength(15);
    expect(page3Data.items.some((s) => s.id === studentUuid(55))).toBe(true);

    const search55Res = await studentsGet(
      makeRequest(
        'http://localhost:3001/api/v1/students?q=Hoc%20Vien%2055&page=1&pageSize=20',
        'GET',
        'admin',
      ),
    );
    expect(search55Res.status).toBe(200);
    const search55Data = (await search55Res.json()) as ListStudentsResult;
    expect(search55Data.total).toBe(1);
    expect(search55Data.items[0]?.id).toBe(studentUuid(55));
    expect(search55Data.items[0]?.phoneMasked).toBe('090****155');
    // Ensure list endpoint never batch-decrypts raw phone numbers
    expect(JSON.stringify(search55Data)).not.toContain('0901234155');
  });

  it('strictly hides phone, email, and encrypted payload from teacher on list and detail APIs', async () => {
    const { GET: studentsGet } = await import('../app/api/v1/students/route');
    const { GET: studentDetailGet } = await import('../app/api/v1/students/[id]/route');

    const listRes = await studentsGet(
      makeRequest('http://localhost:3001/api/v1/students?page=1&pageSize=20', 'GET', 'teacher'),
    );
    expect(listRes.status).toBe(200);
    const listText = await listRes.text();
    const listData = JSON.parse(listText) as ListStudentsResult;

    expect(listData.piiPolicy).toBe('teacher_academic_only');
    expect(listData.items[0]?.phoneMasked).toBeNull();
    expect(listData.items[0]?.email).toBeNull();
    expect(listText).not.toContain('0901234101');
    expect(listText).not.toContain('090****101');
    expect(listText).not.toContain('hocvien01@example.com');
    expect(listText).not.toContain('phone_encrypted');
    expect(listText).not.toContain('phoneEncrypted');

    const detailRes = await studentDetailGet(
      makeRequest(`http://localhost:3001/api/v1/students/${studentUuid(1)}`, 'GET', 'teacher'),
      { params: Promise.resolve({ id: studentUuid(1) }) },
    );
    expect(detailRes.status).toBe(200);
    const detailText = await detailRes.text();
    const detailData = JSON.parse(detailText) as StudentDetailResult;

    expect(detailData.student.phoneMasked).toBeNull();
    expect(detailData.student.email).toBeNull();
    expect(detailText).not.toContain('0901234101');
    expect(detailText).not.toContain('090****101');
    expect(detailText).not.toContain('hocvien01@example.com');
    expect(detailText).not.toContain('phone_encrypted');
    // Academic results still preserved for teacher
    expect(detailData.examResults).toHaveLength(2);
  });

  it('preserves immutable historical v1 exam results alongside v2 and DB learning timeline (M07.02, M07.03)', async () => {
    const { GET: studentDetailGet } = await import('../app/api/v1/students/[id]/route');

    const res = await studentDetailGet(
      makeRequest(`http://localhost:3001/api/v1/students/${studentUuid(1)}`, 'GET', 'admin'),
      { params: Promise.resolve({ id: studentUuid(1) }) },
    );
    expect(res.status).toBe(200);
    const detailText = await res.text();
    const detail = JSON.parse(detailText) as StudentDetailResult;

    expect(detail.timeline.some((t) => t.eventName === 'diktat_completed')).toBe(true);
    expect(detail.examResults).toHaveLength(2);

    const v1 = detail.examResults.find((r) => r.versionNumber === 1);
    const v2 = detail.examResults.find((r) => r.versionNumber === 2);
    expect(v1?.versionStatus).toBe('archived');
    expect(v1?.totalScore).toBe(21);
    expect(v1?.percentage).toBe(70);
    expect(v1?.sectionScores).toHaveLength(2);
    expect(v1?.incorrectItems[0]?.selectedOptionLabel).toBe('C');
    expect(v2?.versionStatus).toBe('published');
    expect(v2?.totalScore).toBe(23);
    // Ensure answer_keys are never leaked
    expect(detailText).not.toContain('correctOption');
    expect(detailText).not.toContain('answer_keys');
  });

  it('returns null/N/A progress for unattempted students, logs audit on goal PATCH, and blocks unauthorized roles (M07.04)', async () => {
    const { GET: studentDetailGet } = await import('../app/api/v1/students/[id]/route');
    const { PATCH: goalPatch } = await import('../app/api/v1/students/[id]/goal/route');

    const id55 = studentUuid(55);
    const emptyDetailRes = await studentDetailGet(
      makeRequest(`http://localhost:3001/api/v1/students/${id55}`, 'GET', 'admin'),
      { params: Promise.resolve({ id: id55 }) },
    );
    expect(emptyDetailRes.status).toBe(200);
    const emptyDetail = (await emptyDetailRes.json()) as StudentDetailResult;
    expect(emptyDetail.progress.hasVerifiedScoreData).toBe(false);
    expect(emptyDetail.progress.latestCefrEstimate).toBeNull();
    expect(emptyDetail.progress.latestPercentage).toBeNull();
    expect(emptyDetail.progress.progressPercent).toBeNull();
    expect(emptyDetail.progress.progressLabel).toBe('Chưa có dữ liệu');

    // Unauthenticated -> 401
    const unauthRes = await goalPatch(
      makeRequest(`http://localhost:3001/api/v1/students/${id55}/goal`, 'PATCH', null, {
        learningGoalCode: 'intensive',
        targetLevelCode: 'B2',
      }),
      { params: Promise.resolve({ id: id55 }) },
    );
    expect(unauthRes.status).toBe(401);

    // Auditor, teacher, advisor, dpo read-only on M07 -> 403
    for (const deniedRole of ['auditor', 'teacher', 'advisor', 'dpo'] as const) {
      const deniedRes = await goalPatch(
        makeRequest(`http://localhost:3001/api/v1/students/${id55}/goal`, 'PATCH', deniedRole, {
          learningGoalCode: 'intensive',
        }),
        { params: Promise.resolve({ id: id55 }) },
      );
      expect(deniedRes.status).toBe(403);
    }

    // Admin updates goal -> 200 + audit logged
    const patchRes = await goalPatch(
      makeRequest(`http://localhost:3001/api/v1/students/${id55}/goal`, 'PATCH', 'admin', {
        learningGoalCode: 'intensive',
        targetLevelCode: 'B2',
        academicNotes: 'Luyện cấp tốc giao tiếp & Đọc B2',
      }),
      { params: Promise.resolve({ id: id55 }) },
    );
    expect(patchRes.status).toBe(200);
    const patchData = (await patchRes.json()) as {
      learningGoalCode: string;
      targetLevelCode: string;
      auditLog: { action: string; targetId: string };
    };
    expect(patchData.learningGoalCode).toBe('intensive');
    expect(patchData.targetLevelCode).toBe('B2');
    expect(patchData.auditLog.action).toBe('UPDATE_LEARNER_GOAL');
    expect(patchData.auditLog.targetId).toBe(id55);
  });

  it('renders StudentsClient and StudentDetailClient cleanly honoring teacher PII hiding and N/A progress', async () => {
    const { listStudents, getStudentDetail } = await import('../lib/server/students-service');

    const teacherList = await listStudents({ page: 1, pageSize: 20 }, 'teacher');
    const teacherListHtml = renderToStaticMarkup(
      <StudentsClient initialData={teacherList} userRole="teacher" />,
    );
    expect(teacherListHtml).toContain('Ẩn theo quyền Giảng viên');
    expect(teacherListHtml).toContain('whitespace-nowrap');
    expect(teacherListHtml).not.toContain('PostgreSQL');
    expect(teacherListHtml).not.toContain('0901234101');
    expect(teacherListHtml).not.toContain('hocvien01@example.com');

    const emptyDetail = await getStudentDetail(studentUuid(55), 'teacher');
    expect(emptyDetail).not.toBeNull();
    const emptyGoalHtml = renderToStaticMarkup(
      <StudentDetailClient initialDetail={emptyDetail!} initialTab="goals" userRole="teacher" />,
    );
    expect(emptyGoalHtml).toContain('Chưa có dữ liệu / N/A');
    expect(emptyGoalHtml).toContain('Chỉ đọc (RBAC)');
    expect(emptyGoalHtml).not.toContain('0901234155');

    const adminResultsDetail = await getStudentDetail(studentUuid(1), 'admin');
    expect(adminResultsDetail).not.toBeNull();
    const resultsHtml = renderToStaticMarkup(
      <StudentDetailClient
        initialDetail={adminResultsDetail!}
        initialTab="results"
        userRole="admin"
      />,
    );
    expect(resultsHtml).toContain('lg:col-span-4');
    expect(resultsHtml).toContain('lg:col-span-8');
    expect(resultsHtml).toContain('Phiên bản v1 (archived)');
    expect(resultsHtml).toContain('Phiên bản v2 (published)');
    expect(resultsHtml).toContain('21/30đ');
  });
});
