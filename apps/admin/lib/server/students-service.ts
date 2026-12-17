import 'server-only';
import { OFFICIAL_CEFR_PENDING_LABEL, resolveExamOutcomeDisplay } from '@shd/contracts';
import { parsePhoneEnvelope } from '@shd/db';
import { z } from 'zod';
import { evaluatePqlCandidate, type PqlSegmentKey } from '../pql-scoring';
import { normalizeAdminRole, type AdminUser, type AnyAdminRole, type StaffCanonicalRole } from '../roles';
import { recordAdminAuditLog, type AdminAuditRecord } from './audit';
import { getAdminPool } from './db';
import type { AdminQueryExecutor } from './lead-reconciliation';

export type StudentPiiPolicy =
  | 'teacher_academic_only'
  | 'auditor_masked_readonly'
  | 'advisor_masked'
  | 'dpo_oversight_masked'
  | 'admin_masked_default';

export interface StudentGoalOption {
  code: string;
  name: string;
}

export interface StudentLevelOption {
  code: string;
  name: string;
  rankOrder: number;
}

export interface StudentListItem {
  id: string;
  studentCode: string;
  displayName: string;
  phoneMasked: string | null;
  email: string | null;
  piiPolicy: StudentPiiPolicy;
  ageGroup: 'student_under18' | 'university' | 'worker' | 'parent';
  isUnder18: boolean;
  isAnonymized: boolean;
  phoneVerifiedAt: string | null;
  learningGoalCode: string | null;
  learningGoalName: string | null;
  targetLevelCode: string | null;
  targetLevelName: string | null;
  examTimeline: string | null;
  attemptsCount: number;
  gradedCount: number;
  latestExamLevelCode: string | null;
  latestCefrEstimate: string | null;
  examOutcomeLabel: string;
  officialCefrStatus: string;
  latestPercentage: number | null;
  latestScore: number | null;
  latestMaxScore: number | null;
  hasVerifiedScoreData: boolean;
  progressLabel: string;
  lastAttemptAt: string | null;
  createdAt: string;
  pqlScore?: number;
  pqlSegment?: PqlSegmentKey;
  pqlSegmentLabel?: string;
  pqlRecommendedProgram?: string;
  pqlReasons?: string[];
  profileRichnessPercent?: number;
}

export interface ListStudentsQueryOptions {
  q?: string;
  goal?: string;
  level?: string;
  hasAttempts?: 'all' | 'with_attempts' | 'no_attempts';
  minScore?: number;
  goalScope?: 'all' | 'ausbildung_18b';
  pqlSegment?: string;
  page?: number;
  pageSize?: number;
}

export interface ListStudentsResult {
  items: StudentListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  piiPolicy: StudentPiiPolicy;
  goalOptions: StudentGoalOption[];
  levelOptions: StudentLevelOption[];
}

export interface StudentTimelineItem {
  id: string;
  source: 'learning_event' | 'exam_attempt' | 'audio_play';
  eventName: string;
  title: string;
  detail: string | null;
  examTitle: string | null;
  examVersionNumber: number | null;
  occurredAt: string;
  metadata: Record<string, unknown>;
}

export interface StudentSectionScoreItem {
  sectionId: string;
  sectionTitle: string;
  sectionOrder: number;
  skillCode: string;
  skillName: string;
  score: number;
  maxScore: number;
  cefrCode: string;
}

export interface StudentIncorrectQuestionItem {
  questionId: string;
  sourceQuestionId: string;
  questionOrder: number;
  sectionTitle: string;
  skillCode: string;
  promptText: string;
  selectedOptionLabel: string | null;
  earnedPoints: number;
  maxPoints: number;
}

export interface StudentAttemptResultItem {
  attemptId: string;
  resultId: string | null;
  examId: string;
  examSlug: string;
  examTitle: string;
  examStandardCode: string | null;
  examLevelCode: string | null;
  versionId: string;
  versionNumber: number;
  versionStatus: string;
  mode: 'exam' | 'practice';
  sectionFilter: 'all' | 'lesen' | 'hoeren';
  status: 'in_progress' | 'submitted' | 'graded';
  startedAt: string;
  submittedAt: string | null;
  gradedAt: string | null;
  totalScore: number | null;
  maxPossibleScore: number | null;
  percentage: number | null;
  passingPercentageSnapshot: number | null;
  cefrEstimateCode: string | null;
  benchmarkStatusCode: 'pass' | 'near_pass' | 'not_pass' | null;
  examOutcomeLabel: string;
  officialCefrStatus: string;
  weakSkills: string[];
  sectionScores: StudentSectionScoreItem[];
  incorrectItems: StudentIncorrectQuestionItem[];
  totalItemCount: number;
  incorrectCount: number;
}

export interface StudentProgressSummary {
  attemptsCount: number;
  gradedCount: number;
  passCount: number;
  latestExamLevelCode: string | null;
  latestCefrEstimate: string | null;
  examOutcomeLabel: string;
  officialCefrStatus: string;
  weakSkills: string[];
  latestPercentage: number | null;
  averagePercentage: number | null;
  progressPercent: number | null;
  hasVerifiedScoreData: boolean;
  progressLabel: string;
}

export interface StudentDetailResult {
  student: StudentListItem & {
    academicNotes: string | null;
    goalUpdatedAt: string | null;
    goalUpdatedBy: string | null;
    guardianStatus: string | null;
    leadTemperature: 'hot' | 'warm' | 'nurture' | null;
  };
  progress: StudentProgressSummary;
  timeline: StudentTimelineItem[];
  examResults: StudentAttemptResultItem[];
  auditLogs: AdminAuditRecord[];
  goalOptions: StudentGoalOption[];
  levelOptions: StudentLevelOption[];
}

export class StudentServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'StudentServiceError';
  }
}

export const UpdateStudentGoalSchema = z
  .object({
    learningGoalCode: z.string().trim().max(32).nullable().optional(),
    targetLevelCode: z.string().trim().max(16).nullable().optional(),
    academicNotes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.learningGoalCode !== undefined ||
      v.targetLevelCode !== undefined ||
      v.academicNotes !== undefined,
    { message: 'Cần cung cấp ít nhất một trường mục tiêu hoặc ghi chú để cập nhật.' },
  );

const ROLE_PII_POLICY: Record<StaffCanonicalRole, StudentPiiPolicy> = {
  teacher: 'teacher_academic_only',
  auditor: 'auditor_masked_readonly',
  advisor: 'advisor_masked',
  dpo: 'dpo_oversight_masked',
  admin: 'admin_masked_default',
};

export function getStudentPiiPolicy(role: AnyAdminRole): StudentPiiPolicy {
  return ROLE_PII_POLICY[normalizeAdminRole(role)];
}

export function buildStudentCode(learnerId: string): string {
  return `HV-${learnerId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

function maskPhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
  }
  return '09x****xxx';
}

function extractMaskedPhone(phoneEncrypted: string | null | undefined): string {
  if (!phoneEncrypted) return '09x****xxx';
  const envelope = parsePhoneEnvelope(phoneEncrypted);
  if (envelope?.masked) {
    return envelope.masked;
  }
  if (/^\+?\d[\d\s.-]{6,}$/.test(phoneEncrypted)) {
    return maskPhoneDigits(phoneEncrypted);
  }
  return '09x****xxx';
}

function maskEmailAddress(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '***@***.***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  return `${local[0] ?? '*'}***@${domain}`;
}

function maskDisplayNameShort(fullName: string | null | undefined, studentCode: string, isAnonymized: boolean): string {
  if (isAnonymized || !fullName) return `Đã ẩn danh · ${studentCode}`;
  const trimmed = fullName.trim();
  if (!trimmed) return studentCode;
  const prefix = trimmed.slice(0, Math.min(2, trimmed.length));
  return `${prefix}*** · ${studentCode}`;
}

interface RawLearnerRow {
  id: string;
  full_name: string | null;
  phone_masked?: string | null;
  phone_encrypted?: string | null;
  email: string | null;
  age_group: 'student_under18' | 'university' | 'worker' | 'parent';
  is_under_18: boolean;
  phone_verified_at: Date | string | null;
  anonymized_at: Date | string | null;
  learning_goal_code: string | null;
  learning_goal_name: string | null;
  target_level_code: string | null;
  target_level_name: string | null;
  exam_timeline: string | null;
  academic_notes?: string | null;
  goal_updated_at?: Date | string | null;
  goal_updated_by?: string | null;
  guardian_status?: string | null;
  lead_temperature?: 'hot' | 'warm' | 'nurture' | null;
  attempts_count: number | string;
  graded_count: number | string;
  completed_attempts_count?: number | string | null;
  dropoff_attempts_count?: number | string | null;
  recent_7d_attempts_count?: number | string | null;
  latest_exam_level_code?: string | null;
  latest_benchmark_status_code?: 'pass' | 'near_pass' | 'not_pass' | null;
  latest_passing_percentage?: string | number | null;
  latest_cefr_estimate: string | null;
  latest_percentage: string | number | null;
  latest_score: string | number | null;
  latest_max_score: string | number | null;
  lesen_pct?: string | number | null;
  hoeren_pct?: string | number | null;
  days_since_last_active?: number | string | null;
  lifecycle_group?: string | null;
  last_attempt_at: Date | string | null;
  created_at: Date | string;
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function toNumOrNull(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function projectStudentPii(
  row: RawLearnerRow,
  role: AnyAdminRole,
): {
  studentCode: string;
  displayName: string;
  phoneMasked: string | null;
  email: string | null;
  piiPolicy: StudentPiiPolicy;
} {
  const canonical = normalizeAdminRole(role);
  const policy = ROLE_PII_POLICY[canonical];
  const studentCode = buildStudentCode(row.id);
  const isAnonymized = Boolean(row.anonymized_at);

  if (canonical === 'teacher') {
    // Teacher MUST NEVER receive phone digits, phone_encrypted, or raw email.
    return {
      studentCode,
      displayName: maskDisplayNameShort(row.full_name, studentCode, isAnonymized),
      phoneMasked: null,
      email: null,
      piiPolicy: policy,
    };
  }

  if (canonical === 'auditor') {
    return {
      studentCode,
      displayName: maskDisplayNameShort(row.full_name, studentCode, isAnonymized),
      phoneMasked: isAnonymized ? null : (row.phone_masked ?? extractMaskedPhone(row.phone_encrypted)),
      email: isAnonymized ? null : maskEmailAddress(row.email),
      piiPolicy: policy,
    };
  }

  if (canonical === 'advisor') {
    return {
      studentCode,
      displayName: isAnonymized ? `Đã ẩn danh · ${studentCode}` : (row.full_name ?? studentCode),
      phoneMasked: isAnonymized ? null : (row.phone_masked ?? extractMaskedPhone(row.phone_encrypted)),
      email: isAnonymized ? null : maskEmailAddress(row.email),
      piiPolicy: policy,
    };
  }

  // admin & dpo: masked phone by default (no batch decryption), email visible unless anonymized.
  return {
    studentCode,
    displayName: isAnonymized ? `Đã ẩn danh · ${studentCode}` : (row.full_name ?? studentCode),
    phoneMasked: isAnonymized ? null : (row.phone_masked ?? extractMaskedPhone(row.phone_encrypted)),
    email: isAnonymized ? null : row.email,
    piiPolicy: policy,
  };
}

function mapStudentListItem(row: RawLearnerRow, role: AnyAdminRole): StudentListItem {
  const canonicalRole = normalizeAdminRole(role);
  const pii = projectStudentPii(row, role);
  const attemptsCount = Number(row.attempts_count ?? 0);
  const gradedCount = Number(row.graded_count ?? 0);
  const latestPercentage = gradedCount > 0 ? toNumOrNull(row.latest_percentage) : null;
  const hasVerifiedScoreData = gradedCount > 0 && latestPercentage !== null;
  const fallbackLevel =
    row.latest_exam_level_code ??
    (row.latest_cefr_estimate && row.latest_cefr_estimate !== 'unassessed'
      ? row.latest_cefr_estimate
      : row.target_level_code);
  const outcome = hasVerifiedScoreData
    ? resolveExamOutcomeDisplay({
        examLevelCode: fallbackLevel,
        benchmarkStatusCode: row.latest_benchmark_status_code ?? null,
        percentage: latestPercentage,
        passingPercentage: toNumOrNull(row.latest_passing_percentage) ?? 60,
      })
    : null;
  // Never emit A1/A2 for non-passing or unassessed attempts.
  const latestCefrEstimate =
    hasVerifiedScoreData && outcome?.benchmarkStatusCode === 'pass' ? outcome.examLevelCode : null;

  const pqlEval = evaluatePqlCandidate({
    learnerId: row.id,
    ageGroup: row.age_group,
    isUnder18: Boolean(row.is_under_18),
    hasVerifiedPhone: Boolean(row.phone_verified_at),
    lifecycleGroup: canonicalRole === 'teacher' ? null : row.lifecycle_group ?? null,
    leadTemperature: canonicalRole === 'teacher' ? null : row.lead_temperature ?? null,
    learningGoalCode: row.learning_goal_code,
    examTimeline: row.exam_timeline,
    totalAttemptsCount: attemptsCount,
    completedAttemptsCount: Number(row.completed_attempts_count ?? gradedCount),
    dropoffAttemptsCount: Number(row.dropoff_attempts_count ?? 0),
    recent7dAttemptsCount: Number(row.recent_7d_attempts_count ?? 0),
    latestLevelCode: outcome?.examLevelCode ?? row.latest_exam_level_code ?? null,
    latestScorePercent: latestPercentage,
    lesenScorePercent: toNumOrNull(row.lesen_pct),
    hoerenScorePercent: toNumOrNull(row.hoeren_pct),
    daysSinceLastActive: toNumOrNull(row.days_since_last_active),
  });

  return {
    id: row.id,
    ...pii,
    ageGroup: row.age_group,
    isUnder18: Boolean(row.is_under_18),
    isAnonymized: Boolean(row.anonymized_at),
    phoneVerifiedAt: toIsoOrNull(row.phone_verified_at),
    learningGoalCode: row.learning_goal_code,
    learningGoalName: row.learning_goal_name,
    targetLevelCode: row.target_level_code,
    targetLevelName: row.target_level_name,
    examTimeline: row.exam_timeline,
    attemptsCount,
    gradedCount,
    latestExamLevelCode: outcome?.examLevelCode ?? null,
    latestCefrEstimate,
    examOutcomeLabel: outcome ? outcome.examOutcomeLabel : 'Chưa có dữ liệu',
    officialCefrStatus: OFFICIAL_CEFR_PENDING_LABEL,
    latestPercentage,
    latestScore: gradedCount > 0 ? toNumOrNull(row.latest_score) : null,
    latestMaxScore: gradedCount > 0 ? toNumOrNull(row.latest_max_score) : null,
    hasVerifiedScoreData,
    progressLabel: hasVerifiedScoreData && outcome
      ? `${outcome.examOutcomeLabel} · ${Math.round(latestPercentage)}%`
      : 'Chưa có dữ liệu',
    lastAttemptAt: toIsoOrNull(row.last_attempt_at),
    createdAt: toIsoOrNull(row.created_at) ?? new Date().toISOString(),
    pqlScore: pqlEval.pqlScore,
    pqlSegment: pqlEval.segment,
    pqlSegmentLabel: pqlEval.segmentLabel,
    pqlRecommendedProgram: pqlEval.recommendedProgram,
    pqlReasons: pqlEval.reasons,
    profileRichnessPercent: pqlEval.richness.richnessPercent,
  };
}

async function loadFilterOptions(executor: AdminQueryExecutor = getAdminPool()): Promise<{
  goalOptions: StudentGoalOption[];
  levelOptions: StudentLevelOption[];
}> {
  const pool = executor;
  const [goalsRes, levelsRes] = await Promise.all([
    pool.query<{ code: string; name: string }>(
      `SELECT code, name FROM learning_goals WHERE is_active = true ORDER BY name ASC`,
    ),
    pool.query<{ code: string; name: string; rank_order: number }>(
      `SELECT code, name, rank_order FROM levels WHERE is_active = true ORDER BY rank_order ASC, code ASC`,
    ),
  ]);
  return {
    goalOptions: goalsRes.rows,
    levelOptions: levelsRes.rows.map((r) => ({
      code: r.code,
      name: r.name,
      rankOrder: Number(r.rank_order),
    })),
  };
}

export async function listStudents(
  options: ListStudentsQueryOptions,
  role: AnyAdminRole,
  executor: AdminQueryExecutor = getAdminPool(),
): Promise<ListStudentsResult> {
  const pool = executor;
  const page = Math.max(1, Math.trunc(options.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(options.pageSize ?? 20)));
  const offset = (page - 1) * pageSize;

  const whereClauses: string[] = [];
  const params: unknown[] = [];

  const trimmedQuery = options.q?.trim();
  if (trimmedQuery) {
    params.push(`%${trimmedQuery}%`);
    const pIdx = params.length;
    whereClauses.push(
      `(
        lr.full_name ILIKE $${pIdx}
        OR ('HV-' || upper(left(replace(lr.id::text, '-', ''), 8))) ILIKE $${pIdx}
        OR lr.id::text ILIKE $${pIdx}
        OR COALESCE(lr.learning_goal_code, ldg.code, '') ILIKE $${pIdx}
        OR COALESCE(lg.name, ldg.name, '') ILIKE $${pIdx}
        OR COALESCE(lr.target_level_code, '') ILIKE $${pIdx}
      )`,
    );
  }

  if (options.goal && options.goal !== 'all') {
    params.push(options.goal.trim());
    whereClauses.push(`COALESCE(lr.learning_goal_code, ldg.code) = $${params.length}`);
  }

  if (options.level && options.level !== 'all') {
    params.push(options.level.trim().toUpperCase());
    const lIdx = params.length;
    whereClauses.push(
      `(upper(COALESCE(lr.target_level_code, '')) = $${lIdx} OR (latest_res.benchmark_status_code = 'pass' AND upper(COALESCE(latest_res.exam_level_code, latest_res.cefr_estimate_code, '')) = $${lIdx}))`,
    );
  }

  if (options.hasAttempts === 'with_attempts') {
    whereClauses.push(`COALESCE(att_stats.attempts_count, 0) > 0`);
  } else if (options.hasAttempts === 'no_attempts') {
    whereClauses.push(`COALESCE(att_stats.attempts_count, 0) = 0`);
  }

  if (options.goalScope === 'ausbildung_18b') {
    whereClauses.push(
      `(COALESCE(lr.learning_goal_code, ldg.code) IN ('ausbildung', 'career_18b') OR ld.lifecycle_group IN ('ausbildung_ready', 'university_18b', 'skilled_worker_18b'))`,
    );
  }

  if (
    typeof options.minScore === 'number' &&
    Number.isFinite(options.minScore) &&
    options.minScore > 0
  ) {
    params.push(Math.min(100, Math.max(0, options.minScore)));
    const minScoreIdx = params.length;
    whereClauses.push(
      `EXISTS (SELECT 1 FROM exam_attempts ea_ms JOIN results r_ms ON r_ms.attempt_id = ea_ms.id WHERE ea_ms.learner_id = lr.id AND r_ms.percentage >= $${minScoreIdx})`,
    );
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const sharedFrom = `
    FROM v_staff_learners lr
    LEFT JOIN leads ld ON ld.learner_id = lr.id
    LEFT JOIN learning_goals lg ON lg.code = lr.learning_goal_code
    LEFT JOIN learning_goals ldg ON ldg.id = ld.learning_goal_id
    LEFT JOIN levels lv ON lv.code = lr.target_level_code
    LEFT JOIN LATERAL (
      SELECT
        count(ea.id)::int AS attempts_count,
        count(r.id)::int AS graded_count,
        count(ea.id) FILTER (WHERE ea.status IN ('submitted', 'graded'))::int AS completed_attempts_count,
        count(ea.id) FILTER (WHERE ea.status = 'in_progress' AND ea.started_at < clock_timestamp() - interval '24 hours')::int AS dropoff_attempts_count,
        count(ea.id) FILTER (WHERE ea.started_at >= clock_timestamp() - interval '7 days')::int AS recent_7d_attempts_count,
        GREATEST(0, EXTRACT(DAY FROM (clock_timestamp() - max(ea.started_at)))::int) AS days_since_last_active,
        max(ea.started_at) AS last_attempt_at
      FROM exam_attempts ea
      LEFT JOIN results r ON r.attempt_id = ea.id
      WHERE ea.learner_id = lr.id
    ) att_stats ON true
    LEFT JOIN LATERAL (
      SELECT
        lv_res.code AS exam_level_code,
        r.benchmark_status_code,
        r.passing_percentage_snapshot,
        r.cefr_estimate_code,
        r.percentage,
        r.total_score,
        r.max_possible_score,
        (
          SELECT MAX(CASE WHEN lower(sk.code) = 'lesen' AND rss.max_score > 0 THEN ROUND((rss.score::numeric / rss.max_score) * 100, 1) END)
          FROM result_section_scores rss
          JOIN sections sec ON sec.id = rss.section_id
          JOIN skills sk ON sk.id = sec.skill_id
          WHERE rss.result_id = r.id
        ) AS lesen_pct,
        (
          SELECT MAX(CASE WHEN lower(sk.code) = 'hoeren' AND rss.max_score > 0 THEN ROUND((rss.score::numeric / rss.max_score) * 100, 1) END)
          FROM result_section_scores rss
          JOIN sections sec ON sec.id = rss.section_id
          JOIN skills sk ON sk.id = sec.skill_id
          WHERE rss.result_id = r.id
        ) AS hoeren_pct
      FROM exam_attempts ea
      JOIN exam_versions ev_res ON ev_res.id = ea.version_id
      JOIN exams e_res ON e_res.id = ev_res.exam_id
      LEFT JOIN levels lv_res ON lv_res.id = e_res.level_id
      JOIN results r ON r.attempt_id = ea.id
      WHERE ea.learner_id = lr.id
      ORDER BY r.graded_at DESC, ea.started_at DESC
      LIMIT 1
    ) latest_res ON true
  `;

  const hasPqlFilter = Boolean(options.pqlSegment && options.pqlSegment !== 'all');
  const queryLimit = hasPqlFilter ? 500 : pageSize;
  const queryOffset = hasPqlFilter ? 0 : offset;

  const [countRes, rowsRes, filterOpts] = await Promise.all([
    pool.query<{ total: string | number }>(
      `SELECT count(*)::int AS total ${sharedFrom} ${whereSql}`,
      params,
    ),
    pool.query<RawLearnerRow>(
      `SELECT
         lr.id,
         lr.full_name,
         lr.phone_masked,
         lr.email,
         lr.age_group,
         lr.is_under_18,
         lr.phone_verified_at,
         lr.anonymized_at,
         COALESCE(lr.learning_goal_code, ldg.code) AS learning_goal_code,
         COALESCE(lg.name, ldg.name) AS learning_goal_name,
         lr.target_level_code,
         lv.name AS target_level_name,
         ld.exam_timeline,
         ld.lifecycle_group,
         ld.lead_temperature,
         COALESCE(att_stats.attempts_count, 0) AS attempts_count,
         COALESCE(att_stats.graded_count, 0) AS graded_count,
         COALESCE(att_stats.completed_attempts_count, 0) AS completed_attempts_count,
         COALESCE(att_stats.dropoff_attempts_count, 0) AS dropoff_attempts_count,
         COALESCE(att_stats.recent_7d_attempts_count, 0) AS recent_7d_attempts_count,
         att_stats.days_since_last_active,
         latest_res.exam_level_code AS latest_exam_level_code,
         latest_res.benchmark_status_code AS latest_benchmark_status_code,
         latest_res.passing_percentage_snapshot AS latest_passing_percentage,
         latest_res.cefr_estimate_code AS latest_cefr_estimate,
         latest_res.percentage AS latest_percentage,
         latest_res.total_score AS latest_score,
         latest_res.max_possible_score AS latest_max_score,
         latest_res.lesen_pct,
         latest_res.hoeren_pct,
         att_stats.last_attempt_at,
         lr.created_at
       ${sharedFrom}
       ${whereSql}
       ORDER BY lr.created_at DESC, lr.id ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, queryLimit, queryOffset],
    ),
    loadFilterOptions(pool),
  ]);

  const mappedItems = rowsRes.rows.map((row) => mapStudentListItem(row, role));
  if (hasPqlFilter) {
    const filtered = mappedItems.filter((item) => item.pqlSegment === options.pqlSegment);
    const total = filtered.length;
    return {
      items: filtered.slice(offset, offset + pageSize),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      piiPolicy: getStudentPiiPolicy(role),
      goalOptions: filterOpts.goalOptions,
      levelOptions: filterOpts.levelOptions,
    };
  }

  const total = Number(countRes.rows[0]?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return {
    items: mappedItems,
    total,
    page,
    pageSize,
    totalPages,
    piiPolicy: getStudentPiiPolicy(role),
    goalOptions: filterOpts.goalOptions,
    levelOptions: filterOpts.levelOptions,
  };
}

function summarizeLearningEventTitle(eventName: string, payload: Record<string, unknown>): {
  title: string;
  detail: string | null;
} {
  const slug = typeof payload.slug === 'string' ? payload.slug : null;
  const skill = typeof payload.skill === 'string' ? payload.skill : null;
  const lessonTitle = typeof payload.title === 'string' ? payload.title : null;
  switch (eventName) {
    case 'diktat_completed':
      return {
        title: `Hoàn thành Diktat${lessonTitle ? `: ${lessonTitle}` : ''}`,
        detail: slug ? `Gói luyện: ${slug}` : null,
      };
    case 'attempt_submitted':
      return {
        title: 'Nộp bài thi mô phỏng',
        detail: slug ? `Đề: ${slug}` : null,
      };
    case 'attempt_started':
      return {
        title: 'Bắt đầu phiên luyện/thi',
        detail: slug ? `Đề: ${slug}` : null,
      };
    default:
      return {
        title: lessonTitle ? `${eventName}: ${lessonTitle}` : `Sự kiện học tập (${eventName})`,
        detail: [skill ? `Kỹ năng: ${skill}` : null, slug ? `Slug: ${slug}` : null]
          .filter(Boolean)
          .join(' · ') || null,
      };
  }
}

export async function getStudentDetail(
  id: string,
  role: AnyAdminRole,
  executor: AdminQueryExecutor = getAdminPool(),
): Promise<StudentDetailResult | null> {
  const pool = executor;
  const profileRes = await pool.query<RawLearnerRow>(
    `SELECT
       lr.id,
       lr.full_name,
       lr.phone_masked,
       lr.email,
       lr.age_group,
       lr.is_under_18,
       lr.phone_verified_at,
       lr.anonymized_at,
       COALESCE(lr.learning_goal_code, ldg.code) AS learning_goal_code,
       COALESCE(lg.name, ldg.name) AS learning_goal_name,
       lr.target_level_code,
       lv.name AS target_level_name,
       ld.exam_timeline,
       lr.academic_notes,
       lr.goal_updated_at,
       lr.goal_updated_by,
       g.verification_status AS guardian_status,
       ld.lead_temperature,
       (SELECT count(*)::int FROM exam_attempts ea WHERE ea.learner_id = lr.id) AS attempts_count,
       (
         SELECT count(*)::int
         FROM exam_attempts ea
         JOIN results r ON r.attempt_id = ea.id
         WHERE ea.learner_id = lr.id
       ) AS graded_count,
       (
         SELECT lv_r.code
         FROM exam_attempts ea
         JOIN exam_versions ev_r ON ev_r.id = ea.version_id
         JOIN exams e_r ON e_r.id = ev_r.exam_id
         JOIN levels lv_r ON lv_r.id = e_r.level_id
         JOIN results r ON r.attempt_id = ea.id
         WHERE ea.learner_id = lr.id
         ORDER BY r.graded_at DESC, ea.started_at DESC
         LIMIT 1
       ) AS latest_exam_level_code,
       (
         SELECT r.benchmark_status_code
         FROM exam_attempts ea
         JOIN results r ON r.attempt_id = ea.id
         WHERE ea.learner_id = lr.id
         ORDER BY r.graded_at DESC, ea.started_at DESC
         LIMIT 1
       ) AS latest_benchmark_status_code,
       (
         SELECT r.passing_percentage_snapshot
         FROM exam_attempts ea
         JOIN results r ON r.attempt_id = ea.id
         WHERE ea.learner_id = lr.id
         ORDER BY r.graded_at DESC, ea.started_at DESC
         LIMIT 1
       ) AS latest_passing_percentage,
       (
         SELECT r.cefr_estimate_code
         FROM exam_attempts ea
         JOIN results r ON r.attempt_id = ea.id
         WHERE ea.learner_id = lr.id
         ORDER BY r.graded_at DESC, ea.started_at DESC
         LIMIT 1
       ) AS latest_cefr_estimate,
       (
         SELECT r.percentage
         FROM exam_attempts ea
         JOIN results r ON r.attempt_id = ea.id
         WHERE ea.learner_id = lr.id
         ORDER BY r.graded_at DESC, ea.started_at DESC
         LIMIT 1
       ) AS latest_percentage,
       (
         SELECT r.total_score
         FROM exam_attempts ea
         JOIN results r ON r.attempt_id = ea.id
         WHERE ea.learner_id = lr.id
         ORDER BY r.graded_at DESC, ea.started_at DESC
         LIMIT 1
       ) AS latest_score,
       (
         SELECT r.max_possible_score
         FROM exam_attempts ea
         JOIN results r ON r.attempt_id = ea.id
         WHERE ea.learner_id = lr.id
         ORDER BY r.graded_at DESC, ea.started_at DESC
         LIMIT 1
       ) AS latest_max_score,
       (SELECT max(ea.started_at) FROM exam_attempts ea WHERE ea.learner_id = lr.id) AS last_attempt_at,
       lr.created_at
     FROM v_staff_learners lr
     LEFT JOIN leads ld ON ld.learner_id = lr.id
     LEFT JOIN learning_goals lg ON lg.code = lr.learning_goal_code
     LEFT JOIN learning_goals ldg ON ldg.id = ld.learning_goal_id
     LEFT JOIN levels lv ON lv.code = lr.target_level_code
     LEFT JOIN v_masked_guardians g ON g.learner_id = lr.id
     WHERE lr.id = $1
     LIMIT 1`,
    [id],
  );

  const row = profileRes.rows[0];
  if (!row) return null;

  const baseStudent = mapStudentListItem(row, role);
  const [attemptsRes, eventsRes, sectionScoresRes, incorrectItemsRes, totalItemsRes, auditRes, filterOpts] =
    await Promise.all([
      pool.query<{
        attempt_id: string;
        result_id: string | null;
        exam_id: string;
        exam_slug: string;
        exam_title: string;
        exam_standard_code: string | null;
        exam_level_code: string | null;
        version_id: string;
        version_number: number;
        version_status: string;
        mode: 'exam' | 'practice';
        section_filter: 'all' | 'lesen' | 'hoeren';
        status: 'in_progress' | 'submitted' | 'graded';
        started_at: Date | string;
        submitted_at: Date | string | null;
        graded_at: Date | string | null;
        total_score: string | number | null;
        max_possible_score: string | number | null;
        percentage: string | number | null;
        passing_percentage_snapshot: string | number | null;
        cefr_estimate_code: string | null;
        benchmark_status_code: 'pass' | 'near_pass' | 'not_pass' | null;
      }>(
        `SELECT
           ea.id AS attempt_id,
           r.id AS result_id,
           e.id AS exam_id,
           e.slug AS exam_slug,
           e.title AS exam_title,
           es.code AS exam_standard_code,
           lv.code AS exam_level_code,
           ev.id AS version_id,
           ev.version_number,
           ev.status AS version_status,
           ea.mode,
           ea.section_filter,
           ea.status,
           ea.started_at,
           ea.submitted_at,
           r.graded_at,
           r.total_score,
           r.max_possible_score,
           r.percentage,
           r.passing_percentage_snapshot,
           r.cefr_estimate_code,
           r.benchmark_status_code
         FROM exam_attempts ea
         JOIN exam_versions ev ON ev.id = ea.version_id
         JOIN exams e ON e.id = ev.exam_id
         LEFT JOIN exam_standards es ON es.id = e.standard_id
         LEFT JOIN levels lv ON lv.id = e.level_id
         LEFT JOIN results r ON r.attempt_id = ea.id
         WHERE ea.learner_id = $1
         ORDER BY ea.started_at DESC`,
        [id],
      ),
      pool.query<{
        id: string;
        event_name: string;
        event_payload: Record<string, unknown> | null;
        created_at: Date | string;
        exam_title: string | null;
        version_number: number | null;
      }>(
        `SELECT
           le.id,
           le.event_name,
           jsonb_strip_nulls(
             jsonb_build_object(
               'module', le.module_key,
               'lessonType', le.lesson_type,
               'skill', le.skill_code,
               'slug', le.exam_slug,
               'examSlug', le.exam_slug,
               'durationSec', le.duration_sec
             )
           ) AS event_payload,
           le.created_at,
           e.title AS exam_title,
           ev.version_number
         FROM v_staff_learning_event_analytics le
         LEFT JOIN exam_attempts ea ON ea.id = le.attempt_id
         LEFT JOIN exam_versions ev ON ev.id = ea.version_id
         LEFT JOIN exams e ON e.id = ev.exam_id
         WHERE le.attempt_id IN (SELECT id FROM exam_attempts WHERE learner_id = $1)
            OR le.visitor_id IN (SELECT DISTINCT visitor_id FROM exam_attempts WHERE learner_id = $1)
         ORDER BY le.created_at DESC
         LIMIT 100`,
        [id],
      ),
      pool.query<{
        result_id: string;
        section_id: string;
        section_title: string;
        section_order: number;
        skill_code: string;
        skill_name: string;
        score: string | number;
        max_score: string | number;
        cefr_code: string;
      }>(
        `SELECT
           rss.result_id,
           rss.section_id,
           s.title AS section_title,
           s.section_order,
           sk.code AS skill_code,
           sk.name AS skill_name,
           rss.score,
           rss.max_score,
           rss.cefr_code
         FROM result_section_scores rss
         JOIN results r ON r.id = rss.result_id
         JOIN exam_attempts ea ON ea.id = r.attempt_id
         JOIN sections s ON s.id = rss.section_id
         JOIN skills sk ON sk.id = s.skill_id
         WHERE ea.learner_id = $1
         ORDER BY s.section_order ASC`,
        [id],
      ),
      // Never join answer_keys here; read only item outcome + question prompt + student's selected label.
      pool.query<{
        result_id: string;
        question_id: string;
        source_question_id: string;
        question_order: number;
        section_title: string;
        skill_code: string;
        prompt_text: string;
        selected_option_label: string | null;
        earned_points: string | number;
        max_points: string | number;
      }>(
        `SELECT
           ris.result_id,
           ris.question_id,
           q.source_question_id,
           q.question_order,
           s.title AS section_title,
           sk.code AS skill_code,
           q.prompt_text,
           aa.selected_option_label,
           ris.earned_points,
           q.points AS max_points
         FROM result_item_scores ris
         JOIN results r ON r.id = ris.result_id
         JOIN exam_attempts ea ON ea.id = r.attempt_id
         JOIN questions q ON q.id = ris.question_id
         JOIN sections s ON s.id = q.section_id
         JOIN skills sk ON sk.id = s.skill_id
         LEFT JOIN attempt_answers aa
           ON aa.attempt_id = r.attempt_id AND aa.question_id = ris.question_id
         WHERE ea.learner_id = $1 AND ris.is_correct = false
         ORDER BY s.section_order ASC, q.question_order ASC`,
        [id],
      ),
      pool.query<{
        result_id: string;
        total_items: number | string;
        incorrect_items: number | string;
      }>(
        `SELECT
           ris.result_id,
           count(*)::int AS total_items,
           count(*) FILTER (WHERE ris.is_correct = false)::int AS incorrect_items
         FROM result_item_scores ris
         JOIN results r ON r.id = ris.result_id
         JOIN exam_attempts ea ON ea.id = r.attempt_id
         WHERE ea.learner_id = $1
         GROUP BY ris.result_id`,
        [id],
      ),
      pool.query<{
        id: string;
        actor_email: string;
        actor_role: AdminAuditRecord['actorRole'];
        action: AdminAuditRecord['action'];
        target_type: string;
        target_id: string;
        metadata: Record<string, unknown>;
        created_at: Date | string;
      }>(
        `SELECT id, actor_email, actor_role, action, target_type, target_id, metadata, created_at
         FROM admin_audit_logs
         WHERE target_type = 'learner' AND target_id = $1
         ORDER BY created_at DESC
         LIMIT 30`,
        [id],
      ),
      loadFilterOptions(pool),
    ]);

  const sectionsByResult = new Map<string, StudentSectionScoreItem[]>();
  for (const s of sectionScoresRes.rows) {
    const list = sectionsByResult.get(s.result_id) ?? [];
    list.push({
      sectionId: s.section_id,
      sectionTitle: s.section_title,
      sectionOrder: Number(s.section_order),
      skillCode: s.skill_code,
      skillName: s.skill_name,
      score: Number(s.score),
      maxScore: Number(s.max_score),
      cefrCode: s.cefr_code,
    });
    sectionsByResult.set(s.result_id, list);
  }

  const incorrectByResult = new Map<string, StudentIncorrectQuestionItem[]>();
  for (const q of incorrectItemsRes.rows) {
    const list = incorrectByResult.get(q.result_id) ?? [];
    list.push({
      questionId: q.question_id,
      sourceQuestionId: q.source_question_id,
      questionOrder: Number(q.question_order),
      sectionTitle: q.section_title,
      skillCode: q.skill_code,
      promptText: q.prompt_text,
      selectedOptionLabel: q.selected_option_label,
      earnedPoints: Number(q.earned_points),
      maxPoints: Number(q.max_points),
    });
    incorrectByResult.set(q.result_id, list);
  }

  const countsByResult = new Map<string, { total: number; incorrect: number }>();
  for (const c of totalItemsRes.rows) {
    countsByResult.set(c.result_id, {
      total: Number(c.total_items),
      incorrect: Number(c.incorrect_items),
    });
  }

  const examResults: StudentAttemptResultItem[] = attemptsRes.rows.map((a) => {
    const counts = a.result_id ? countsByResult.get(a.result_id) : undefined;
    const incorrectList = a.result_id ? (incorrectByResult.get(a.result_id) ?? []) : [];
    const sections = a.result_id ? (sectionsByResult.get(a.result_id) ?? []) : [];
    const pct = toNumOrNull(a.percentage);
    const passingSnapshot = toNumOrNull(a.passing_percentage_snapshot) ?? 60;
    const isGraded = Boolean(a.result_id) && pct !== null;
    const outcome = isGraded
      ? resolveExamOutcomeDisplay({
          examLevelCode: a.exam_level_code,
          benchmarkStatusCode: a.benchmark_status_code,
          percentage: pct,
          passingPercentage: passingSnapshot,
        })
      : null;
    const weakSkills = sections
      .map((sec) => ({
        skillCode: sec.skillCode,
        pct: sec.maxScore > 0 ? Math.round((sec.score / sec.maxScore) * 100) : 0,
      }))
      .filter((sec) => sec.pct < passingSnapshot)
      .map((sec) => `${sec.skillCode} (${sec.pct}%)`);

    return {
      attemptId: a.attempt_id,
      resultId: a.result_id,
      examId: a.exam_id,
      examSlug: a.exam_slug,
      examTitle: a.exam_title,
      examStandardCode: a.exam_standard_code,
      examLevelCode: a.exam_level_code,
      versionId: a.version_id,
      versionNumber: Number(a.version_number),
      versionStatus: a.version_status,
      mode: a.mode,
      sectionFilter: a.section_filter,
      status: a.status,
      startedAt: toIsoOrNull(a.started_at) ?? new Date().toISOString(),
      submittedAt: toIsoOrNull(a.submitted_at),
      gradedAt: toIsoOrNull(a.graded_at),
      totalScore: toNumOrNull(a.total_score),
      maxPossibleScore: toNumOrNull(a.max_possible_score),
      percentage: pct,
      passingPercentageSnapshot: toNumOrNull(a.passing_percentage_snapshot),
      cefrEstimateCode:
        isGraded && outcome?.benchmarkStatusCode === 'pass' ? outcome.examLevelCode : null,
      benchmarkStatusCode: outcome?.benchmarkStatusCode ?? a.benchmark_status_code,
      examOutcomeLabel: outcome ? outcome.examOutcomeLabel : 'Chưa chấm điểm',
      officialCefrStatus: OFFICIAL_CEFR_PENDING_LABEL,
      weakSkills,
      sectionScores: sections,
      incorrectItems: incorrectList,
      totalItemCount: counts?.total ?? 0,
      incorrectCount: counts?.incorrect ?? incorrectList.length,
    };
  });

  const timeline: StudentTimelineItem[] = [];
  for (const ev of eventsRes.rows) {
    const payload = ev.event_payload ?? {};
    const { title, detail } = summarizeLearningEventTitle(ev.event_name, payload);
    timeline.push({
      id: `event-${ev.id}`,
      source: 'learning_event',
      eventName: ev.event_name,
      title,
      detail,
      examTitle: ev.exam_title,
      examVersionNumber: ev.version_number !== null ? Number(ev.version_number) : null,
      occurredAt: toIsoOrNull(ev.created_at) ?? new Date().toISOString(),
      metadata: payload,
    });
  }

  for (const a of examResults) {
    timeline.push({
      id: `attempt-${a.attemptId}`,
      source: 'exam_attempt',
      eventName: a.status === 'graded' ? 'exam_graded' : a.status === 'submitted' ? 'exam_submitted' : 'exam_started',
      title: `${a.mode === 'practice' ? 'Luyện tập' : 'Thi thử'}: ${a.examTitle} (v${a.versionNumber})`,
      detail:
        a.status === 'graded' && a.percentage !== null
          ? `Điểm: ${a.totalScore}/${a.maxPossibleScore} (${Math.round(a.percentage)}%) · ${a.examOutcomeLabel}`
          : `Trạng thái: ${a.status}`,
      examTitle: a.examTitle,
      examVersionNumber: a.versionNumber,
      occurredAt: a.gradedAt ?? a.submittedAt ?? a.startedAt,
      metadata: {
        attemptId: a.attemptId,
        versionNumber: a.versionNumber,
        sectionFilter: a.sectionFilter,
      },
    });
  }

  timeline.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());

  const gradedResults = examResults.filter((r) => r.resultId !== null && r.percentage !== null);
  const gradedCount = gradedResults.length;
  const passCount = gradedResults.filter((r) => r.benchmarkStatusCode === 'pass').length;
  const latestGraded = gradedResults[0] ?? null;
  const avgPct =
    gradedCount > 0
      ? Number(
          (gradedResults.reduce((acc, item) => acc + (item.percentage ?? 0), 0) / gradedCount).toFixed(2),
        )
      : null;

  const progress: StudentProgressSummary =
    gradedCount > 0 && latestGraded && latestGraded.percentage !== null
      ? {
          attemptsCount: examResults.length,
          gradedCount,
          passCount,
          latestExamLevelCode: latestGraded.examLevelCode,
          latestCefrEstimate: latestGraded.cefrEstimateCode,
          examOutcomeLabel: latestGraded.examOutcomeLabel,
          officialCefrStatus: OFFICIAL_CEFR_PENDING_LABEL,
          weakSkills: latestGraded.weakSkills,
          latestPercentage: latestGraded.percentage,
          averagePercentage: avgPct,
          progressPercent: Math.round(latestGraded.percentage),
          hasVerifiedScoreData: true,
          progressLabel: `${latestGraded.examOutcomeLabel} · ${Math.round(latestGraded.percentage)}%`,
        }
      : {
          attemptsCount: examResults.length,
          gradedCount: 0,
          passCount: 0,
          latestExamLevelCode: null,
          latestCefrEstimate: null,
          examOutcomeLabel: 'Chưa có dữ liệu',
          officialCefrStatus: OFFICIAL_CEFR_PENDING_LABEL,
          weakSkills: [],
          latestPercentage: null,
          averagePercentage: null,
          progressPercent: null,
          hasVerifiedScoreData: false,
          progressLabel: 'Chưa có dữ liệu',
        };

  return {
    student: {
      ...baseStudent,
      academicNotes: row.academic_notes ?? null,
      goalUpdatedAt: toIsoOrNull(row.goal_updated_at),
      goalUpdatedBy: row.goal_updated_by ?? null,
      guardianStatus: row.guardian_status ?? null,
      leadTemperature: row.lead_temperature ?? null,
    },
    progress,
    timeline,
    examResults,
    auditLogs: auditRes.rows.map((a) => ({
      id: a.id,
      actorEmail: a.actor_email,
      actorRole: a.actor_role,
      action: a.action,
      targetType: a.target_type,
      targetId: a.target_id,
      metadata: a.metadata ?? {},
      createdAt: toIsoOrNull(a.created_at) ?? new Date().toISOString(),
    })),
    goalOptions: filterOpts.goalOptions,
    levelOptions: filterOpts.levelOptions,
  };
}

export async function updateStudentGoal(
  learnerId: string,
  input: unknown,
  actor: AdminUser,
): Promise<{
  learnerId: string;
  learningGoalCode: string | null;
  targetLevelCode: string | null;
  academicNotes: string | null;
  goalUpdatedAt: string;
  goalUpdatedBy: string;
  auditLog: AdminAuditRecord;
}> {
  const parsed = UpdateStudentGoalSchema.safeParse(input);
  if (!parsed.success) {
    throw new StudentServiceError(
      400,
      'VALIDATION_FAILED',
      parsed.error.issues[0]?.message ?? 'Dữ liệu cập nhật mục tiêu học không hợp lệ.',
    );
  }

  const pool = getAdminPool();
  const existingRes = await pool.query<{
    id: string;
    learning_goal_code: string | null;
    target_level_code: string | null;
    academic_notes: string | null;
  }>(
    `SELECT id, learning_goal_code, target_level_code, academic_notes
     FROM v_staff_learners
     WHERE id = $1
     LIMIT 1`,
    [learnerId],
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    throw new StudentServiceError(404, 'STUDENT_NOT_FOUND', 'Không tìm thấy hồ sơ học viên.');
  }

  const normalizeNullable = (val: string | null | undefined, fallback: string | null): string | null => {
    if (val === undefined) return fallback;
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed === '' ? null : trimmed;
  };

  const nextGoalCode = normalizeNullable(parsed.data.learningGoalCode, existing.learning_goal_code);
  const nextLevelCode = normalizeNullable(
    parsed.data.targetLevelCode,
    existing.target_level_code,
  )?.toUpperCase() ?? null;
  const nextNotes = normalizeNullable(parsed.data.academicNotes, existing.academic_notes);

  try {
    const updateRes = await pool.query<{ updated_at: Date | string }>(
      `SELECT update_learner_learning_goal($1, $2, $3, $4, $5) AS updated_at`,
      [learnerId, nextGoalCode, nextLevelCode, nextNotes, actor.email],
    );
    const updatedAtIso =
      toIsoOrNull(updateRes.rows[0]?.updated_at) ?? new Date().toISOString();

    const auditLog = await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_LEARNER_GOAL',
      targetType: 'learner',
      targetId: learnerId,
      metadata: {
        learningGoalCode: nextGoalCode,
        targetLevelCode: nextLevelCode,
        hasNotes: Boolean(nextNotes),
      },
    });

    return {
      learnerId,
      learningGoalCode: nextGoalCode,
      targetLevelCode: nextLevelCode,
      academicNotes: nextNotes,
      goalUpdatedAt: updatedAtIso,
      goalUpdatedBy: actor.email,
      auditLog,
    };
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
    const message = err instanceof Error ? err.message : '';
    if (code === 'P0002' || message.includes('NOT_FOUND')) {
      throw new StudentServiceError(404, 'STUDENT_NOT_FOUND', 'Không tìm thấy hồ sơ học viên.');
    }
    if (code === '22000' || code === '23503' || message.includes('INVALID_ARGUMENT')) {
      throw new StudentServiceError(
        400,
        'INVALID_REFERENCE_CODE',
        'Mã mục tiêu học tập hoặc trình độ CEFR không tồn tại trong danh mục.',
      );
    }
    throw err;
  }
}
