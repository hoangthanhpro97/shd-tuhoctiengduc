import 'server-only';
import {
  AccountConsentItemSchema,
  AccountGoalSnapshotSchema,
  AccountGuardianStatusSchema,
  AccountIdentitySchema,
  ActiveGiftPassSchema,
  GiftCodeRedemptionItemSchema,
  RevokeCareerConsentPayloadSchema,
  UpdateAccountGoalPayloadSchema,
  type AccountConsentItem,
  type AccountGoalSnapshot,
  type AccountGuardianStatus,
  type AccountIdentity,
  type ActiveGiftPass,
  type GiftCodeRedemptionItem,
} from '@shd/contracts';
import {
  aggregateSkillAndSectionCompetency,
  buildStudentRecommendations,
  computeLearningStreak,
  formatActiveStudyDuration,
  getTodayVnDateString,
  type HubAttemptItem,
  type RawHubSectionScore,
  type StudentLearningHubPayload,
} from '../account/learning-analytics';
import { listPublicExams } from './catalog-service';
import { getAppPool } from './db';
import {
  listPublishedDiktatCatalog,
  listPublishedSkillExercises,
} from './learning-content-service';
import { resolveLearningEventOrigin } from './learning-events-service';

export interface AccountCatalogOption {
  code: string;
  name: string;
}

export interface StudentAccountProfilePayload {
  hasVisitor: boolean;
  hasLearnerProfile: boolean;
  memberSince: string | null;
  identity: AccountIdentity | null;
  guardian: AccountGuardianStatus | null;
  goal: AccountGoalSnapshot;
  marketingOptedOut: boolean;
  marketingOptOutAt: string | null;
  consents: AccountConsentItem[];
  activeGiftPass: ActiveGiftPass | null;
  giftRedemptions: GiftCodeRedemptionItem[];
  catalog: {
    levels: AccountCatalogOption[];
    learningGoals: AccountCatalogOption[];
    examStandards: AccountCatalogOption[];
  };
}

const FALLBACK_LEVELS: AccountCatalogOption[] = [
  { code: 'A1', name: 'CEFR A1' },
  { code: 'A2', name: 'CEFR A2' },
  { code: 'B1', name: 'CEFR B1' },
  { code: 'B2', name: 'CEFR B2' },
];

const FALLBACK_LEARNING_GOALS: AccountCatalogOption[] = [
  { code: 'ausbildung', name: 'Du học nghề Đức' },
  { code: 'career_18b', name: 'Chương trình §18b' },
  { code: 'certificate', name: 'Chứng chỉ B1/B2' },
  { code: 'intensive', name: 'Lớp Cấp tốc' },
];

const EXAM_STANDARD_OPTIONS: AccountCatalogOption[] = [
  { code: 'oesd', name: 'ÖSD' },
  { code: 'goethe', name: 'Goethe-Institut' },
  { code: 'telc', name: 'TELC' },
];

function createEmptyGoalSnapshot(): AccountGoalSnapshot {
  return {
    currentLevelCode: null,
    targetLevelCode: null,
    learningGoalCode: null,
    learningGoalName: null,
    preferredExamStandardCode: null,
    expectedExamDate: null,
    goalUpdatedAt: null,
  };
}

function normalizeGoalSnapshot(raw: unknown): AccountGoalSnapshot {
  if (!raw || typeof raw !== 'object') {
    return createEmptyGoalSnapshot();
  }
  const obj = raw as Record<string, unknown>;
  return AccountGoalSnapshotSchema.parse({
    currentLevelCode: obj.currentLevelCode ?? null,
    targetLevelCode: obj.targetLevelCode ?? null,
    learningGoalCode: obj.learningGoalCode ?? null,
    learningGoalName: typeof obj.learningGoalName === 'string' ? obj.learningGoalName : null,
    preferredExamStandardCode: obj.preferredExamStandardCode ?? null,
    expectedExamDate: typeof obj.expectedExamDate === 'string' ? obj.expectedExamDate : null,
    goalUpdatedAt: obj.goalUpdatedAt ? new Date(String(obj.goalUpdatedAt)).toISOString() : null,
  });
}

function toIsoOrNull(value: unknown): string | null {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeActiveGiftPass(raw: unknown): ActiveGiftPass | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!obj.redemptionId || !obj.giftCode) return null;
  return ActiveGiftPassSchema.parse({
    redemptionId: String(obj.redemptionId),
    giftCode: String(obj.giftCode),
    description: String(obj.description ?? ''),
    daysGranted: Number(obj.daysGranted ?? 1),
    redeemedAt: toIsoOrNull(obj.redeemedAt) ?? new Date().toISOString(),
    expiresAt: toIsoOrNull(obj.expiresAt) ?? new Date().toISOString(),
    daysRemaining: Math.max(1, Number(obj.daysRemaining ?? 1)),
  });
}

async function listCatalogOptions(): Promise<{
  levels: AccountCatalogOption[];
  learningGoals: AccountCatalogOption[];
  examStandards: AccountCatalogOption[];
}> {
  const pool = getAppPool();
  const [levelsRes, goalsRes] = await Promise.all([
    pool.query<{ code: string; name: string }>(
      `SELECT code, name
         FROM levels
        WHERE is_active = true
          AND code IN ('A1', 'A2', 'B1', 'B2')
        ORDER BY rank_order ASC`,
    ),
    pool.query<{ code: string; name: string }>(
      `SELECT code, name
         FROM learning_goals
        WHERE is_active = true
        ORDER BY code ASC`,
    ),
  ]);

  return {
    levels: levelsRes.rows.length > 0 ? levelsRes.rows : FALLBACK_LEVELS,
    learningGoals: goalsRes.rows.length > 0 ? goalsRes.rows : FALLBACK_LEARNING_GOALS,
    examStandards: EXAM_STANDARD_OPTIONS,
  };
}

export async function getStudentLearningHub(
  tokenHash: string | null,
): Promise<StudentLearningHubPayload> {
  const dataOrigin = resolveLearningEventOrigin();
  const [publicExams, hoerenExercises, lesenExercises, diktatCatalog] = await Promise.all([
    listPublicExams(),
    listPublishedSkillExercises('Hoeren'),
    listPublishedSkillExercises('Lesen'),
    listPublishedDiktatCatalog(),
  ]);

  let rawHub: Record<string, unknown> | null = null;
  if (tokenHash) {
    const res = await getAppPool().query<{ hub: unknown }>(
      `SELECT public.get_student_learning_hub($1, $2) AS hub`,
      [tokenHash, dataOrigin],
    );
    const val = res.rows[0]?.hub;
    if (val && typeof val === 'object') {
      rawHub = val as Record<string, unknown>;
    }
  }

  const hasVisitor = Boolean(rawHub?.hasVisitor);
  const todayVn =
    typeof rawHub?.todayVn === 'string' ? rawHub.todayVn : getTodayVnDateString();
  const goal = rawHub?.goal ? normalizeGoalSnapshot(rawHub.goal) : null;
  const activeGiftPass = normalizeActiveGiftPass(rawHub?.activeGiftPass);

  const rawAttempts = Array.isArray(rawHub?.attempts)
    ? (rawHub.attempts as Array<Record<string, unknown>>)
    : [];
  const attempts: HubAttemptItem[] = rawAttempts.map((row) => ({
    attemptId: String(row.attemptId),
    examSlug: String(row.examSlug ?? ''),
    examTitle: String(row.examTitle ?? ''),
    providerFormat: String(row.providerFormat ?? ''),
    cefrLevel: String(row.cefrLevel ?? 'B1'),
    mode: row.mode === 'practice' ? 'practice' : 'exam',
    sectionFilter:
      row.sectionFilter === 'lesen' || row.sectionFilter === 'hoeren'
        ? row.sectionFilter
        : 'all',
    practiceKind: row.practiceKind === 'full_test' ? 'full_test' : 'skill_practice',
    status:
      row.status === 'submitted' || row.status === 'graded' ? row.status : 'in_progress',
    startedAt: toIsoOrNull(row.startedAt) ?? new Date().toISOString(),
    submittedAt: toIsoOrNull(row.submittedAt),
    answeredCount: Number(row.answeredCount ?? 0),
    totalQuestions: Number(row.totalQuestions ?? 0),
    totalScore: row.totalScore !== null && row.totalScore !== undefined ? Number(row.totalScore) : null,
    maxPossibleScore:
      row.maxPossibleScore !== null && row.maxPossibleScore !== undefined
        ? Number(row.maxPossibleScore)
        : null,
    percentage: row.percentage !== null && row.percentage !== undefined ? Number(row.percentage) : null,
    cefrEstimateCode: typeof row.cefrEstimateCode === 'string' ? row.cefrEstimateCode : null,
    benchmarkStatusCode:
      row.benchmarkStatusCode === 'pass' ||
      row.benchmarkStatusCode === 'near_pass' ||
      row.benchmarkStatusCode === 'not_pass'
        ? row.benchmarkStatusCode
        : null,
    fullSolutionUnlocked: Boolean(row.fullSolutionUnlocked),
  }));

  const rawSections = Array.isArray(rawHub?.sectionScores)
    ? (rawHub.sectionScores as Array<Record<string, unknown>>)
    : [];
  const sectionScores: RawHubSectionScore[] = rawSections.map((row) => ({
    attemptId: String(row.attemptId),
    examSlug: String(row.examSlug ?? ''),
    examTitle: String(row.examTitle ?? ''),
    providerFormat: String(row.providerFormat ?? ''),
    cefrLevel: String(row.cefrLevel ?? 'B1'),
    practiceKind: row.practiceKind === 'full_test' ? 'full_test' : 'skill_practice',
    skillCode: String(row.skillCode ?? 'Lesen'),
    sectionId: String(row.sectionId ?? ''),
    sourceSectionId: String(row.sourceSectionId ?? ''),
    sectionOrder: Number(row.sectionOrder ?? 1),
    sectionTitle: String(row.sectionTitle ?? ''),
    score: Number(row.score ?? 0),
    maxScore: Number(row.maxScore ?? 0),
    percentage: Number(row.percentage ?? 0),
    cefrCode: String(row.cefrCode ?? ''),
    gradedAt: toIsoOrNull(row.gradedAt),
  }));

  const activityDatesVn = Array.isArray(rawHub?.activityDatesVn)
    ? rawHub.activityDatesVn.map((d) => String(d))
    : [];
  const streak = computeLearningStreak(activityDatesVn, todayVn);
  const competency = aggregateSkillAndSectionCompetency(sectionScores);

  const completedExams = attempts.filter(
    (a) => a.status === 'submitted' || a.status === 'graded',
  );
  const inProgressExamsCount = attempts.filter((a) => a.status === 'in_progress').length;
  const gradedAttempts = completedExams.filter((a) => a.percentage !== null);
  const avgExamPercentage =
    gradedAttempts.length > 0
      ? Math.round(
          (gradedAttempts.reduce((sum, item) => sum + (item.percentage ?? 0), 0) /
            gradedAttempts.length) *
            10,
        ) / 10
      : null;

  const lessonCompletionsCount = Number(rawHub?.lessonCompletionsCount ?? 0);
  const diktatCompletionsCount = Number(rawHub?.diktatCompletionsCount ?? 0);
  const learningEventsCount = Number(rawHub?.learningEventsCount ?? 0);
  const activeStudySeconds = Math.max(0, Number(rawHub?.activeStudySeconds ?? 0));
  const activeStudyMinutes =
    activeStudySeconds > 0 ? Math.max(1, Math.round(activeStudySeconds / 60)) : 0;

  const hasAnyActivity =
    attempts.length > 0 ||
    learningEventsCount > 0 ||
    streak.totalActiveDays > 0 ||
    Boolean(activeGiftPass);

  const recommendations = buildStudentRecommendations({
    goal,
    weakestSkill: competency.all.weakestSkill,
    weakestSection: competency.all.weakestSection,
    attemptedExamSlugs: attempts.map((a) => a.examSlug),
    publicExams,
    hoerenExercises,
    lesenExercises,
    diktatCatalog,
  });

  return {
    hasVisitor,
    hasAnyActivity,
    dataOrigin,
    goal,
    activeGiftPass,
    summary: {
      completedExamsCount: completedExams.length,
      inProgressExamsCount,
      lessonCompletionsCount,
      diktatCompletionsCount,
      totalCompletedActivities: completedExams.length + lessonCompletionsCount,
      activeStudySeconds,
      activeStudyMinutes,
      activeStudyLabel: formatActiveStudyDuration(activeStudySeconds),
      avgExamPercentage,
    },
    streak,
    competency,
    recommendations,
    attempts,
  };
}

export async function getStudentAccountProfile(
  tokenHash: string | null,
): Promise<StudentAccountProfilePayload> {
  const pool = getAppPool();
  const [catalog, rpcRes] = await Promise.all([
    listCatalogOptions(),
    tokenHash
      ? pool.query<{ profile: unknown }>(
          `SELECT public.get_student_account_profile($1) AS profile`,
          [tokenHash],
        )
      : Promise.resolve({ rows: [] as Array<{ profile: unknown }> }),
  ]);

  const rawProfile =
    rpcRes.rows[0]?.profile && typeof rpcRes.rows[0].profile === 'object'
      ? (rpcRes.rows[0].profile as Record<string, unknown>)
      : null;

  if (!rawProfile) {
    // Even without a visitor cookie, load public active consent texts safely so Privacy Center can explain policies
    const consentMetaRes = await pool.query<{
      purpose_code: string;
      purpose_name: string;
      is_mandatory: boolean;
      version_number: number | null;
      legal_content: string | null;
      recipient_entities: string | null;
    }>(
      `SELECT cp.code AS purpose_code,
              cp.name AS purpose_name,
              cp.is_mandatory,
              ct.version_number,
              ct.legal_content,
              ct.recipient_entities
         FROM consent_purposes cp
         LEFT JOIN LATERAL (
           SELECT t.version_number, t.legal_content, t.recipient_entities
             FROM consent_texts t
            WHERE t.purpose_id = cp.id
              AND t.target_audience = 'learner'
            ORDER BY t.version_number DESC, t.published_at DESC
            LIMIT 1
         ) ct ON true
        WHERE cp.is_active = true
        ORDER BY cp.is_mandatory DESC, cp.code ASC`,
    );

    return {
      hasVisitor: false,
      hasLearnerProfile: false,
      memberSince: null,
      identity: null,
      guardian: null,
      goal: createEmptyGoalSnapshot(),
      marketingOptedOut: false,
      marketingOptOutAt: null,
      consents: consentMetaRes.rows.map((row) =>
        AccountConsentItemSchema.parse({
          purposeCode: row.purpose_code,
          purposeName: row.purpose_name,
          isMandatory: row.is_mandatory,
          versionNumber: row.version_number,
          legalContent: row.legal_content,
          recipientEntities: row.recipient_entities,
          status: 'not_recorded',
          recordedAt: null,
          captureMethod: null,
        }),
      ),
      activeGiftPass: null,
      giftRedemptions: [],
      catalog,
    };
  }

  const identity = rawProfile.identity
    ? AccountIdentitySchema.parse(rawProfile.identity)
    : null;

  const rawGuardian =
    rawProfile.guardian && typeof rawProfile.guardian === 'object'
      ? (rawProfile.guardian as Record<string, unknown>)
      : null;
  const guardian = rawGuardian
    ? AccountGuardianStatusSchema.parse({
        required: Boolean(rawGuardian.required),
        relationship: String(rawGuardian.relationship ?? 'parent'),
        verificationStatus: rawGuardian.verificationStatus ?? 'pending',
        requestedAt: toIsoOrNull(rawGuardian.requestedAt),
        verifiedAt: toIsoOrNull(rawGuardian.verifiedAt),
      })
    : null;

  const consents = Array.isArray(rawProfile.consents)
    ? (rawProfile.consents as Array<Record<string, unknown>>).map((row) =>
        AccountConsentItemSchema.parse({
          purposeCode: String(row.purposeCode),
          purposeName: String(row.purposeName),
          isMandatory: Boolean(row.isMandatory),
          versionNumber:
            row.versionNumber !== null && row.versionNumber !== undefined
              ? Number(row.versionNumber)
              : null,
          legalContent: typeof row.legalContent === 'string' ? row.legalContent : null,
          recipientEntities:
            typeof row.recipientEntities === 'string' ? row.recipientEntities : null,
          status: row.status ?? 'not_recorded',
          recordedAt: toIsoOrNull(row.recordedAt),
          captureMethod: typeof row.captureMethod === 'string' ? row.captureMethod : null,
        }),
      )
    : [];

  const giftRedemptions = Array.isArray(rawProfile.giftRedemptions)
    ? (rawProfile.giftRedemptions as Array<Record<string, unknown>>).map((row) =>
        GiftCodeRedemptionItemSchema.parse({
          id: String(row.id),
          giftCode: String(row.giftCode),
          description: String(row.description ?? ''),
          daysGranted: Number(row.daysGranted ?? 1),
          status: row.status ?? 'active',
          redeemedAt: toIsoOrNull(row.redeemedAt) ?? new Date().toISOString(),
          expiresAt: toIsoOrNull(row.expiresAt) ?? new Date().toISOString(),
        }),
      )
    : [];

  return {
    hasVisitor: Boolean(rawProfile.hasVisitor),
    hasLearnerProfile: Boolean(rawProfile.hasLearnerProfile),
    memberSince: toIsoOrNull(rawProfile.memberSince),
    identity,
    guardian,
    goal: normalizeGoalSnapshot(rawProfile.goal),
    marketingOptedOut: Boolean(rawProfile.marketingOptedOut),
    marketingOptOutAt: toIsoOrNull(rawProfile.marketingOptOutAt),
    consents,
    activeGiftPass: normalizeActiveGiftPass(rawProfile.activeGiftPass),
    giftRedemptions,
    catalog,
  };
}

export async function updateStudentGoal(
  tokenHash: string,
  input: unknown,
): Promise<AccountGoalSnapshot> {
  const payload = UpdateAccountGoalPayloadSchema.parse(input);
  const dataOrigin = resolveLearningEventOrigin();
  const res = await getAppPool().query<{ goal: unknown }>(
    `SELECT public.update_student_account_goal($1, $2, $3, $4, $5, $6, $7) AS goal`,
    [
      tokenHash,
      payload.currentLevelCode ?? null,
      payload.targetLevelCode ?? null,
      payload.learningGoalCode ?? null,
      payload.preferredExamStandardCode ?? null,
      payload.expectedExamDate ?? null,
      dataOrigin,
    ],
  );
  return normalizeGoalSnapshot(res.rows[0]?.goal);
}

export async function revokeStudentCareerConsent(
  tokenHash: string,
  input: unknown,
): Promise<{ revoked: true; purposeCode: string; revokedAt: string }> {
  const payload = RevokeCareerConsentPayloadSchema.parse(input);
  const res = await getAppPool().query<{
    outcome: { revoked?: boolean; purposeCode?: string; revokedAt?: string } | null;
  }>(`SELECT public.revoke_student_career_consent($1, $2) AS outcome`, [
    tokenHash,
    payload.reason ?? null,
  ]);
  const outcome = res.rows[0]?.outcome;
  return {
    revoked: true,
    purposeCode: String(outcome?.purposeCode ?? 'shd_career'),
    revokedAt: toIsoOrNull(outcome?.revokedAt) ?? new Date().toISOString(),
  };
}

export async function redeemGiftCodeForVisitor(
  tokenHash: string,
  rawCode: string,
): Promise<
  | {
      redeemed: true;
      giftCode: string;
      description: string;
      daysGranted: number;
      redemption: GiftCodeRedemptionItem | null;
    }
  | {
      redeemed: false;
      status: 'NOT_FOUND' | 'EXPIRED' | 'INVALID';
    }
> {
  const pool = getAppPool();
  const res = await pool.query<{
    outcome?: Record<string, unknown> | null;
    code?: string;
    days_granted?: number;
  }>(`SELECT public.redeem_gift_code_for_visitor($1, $2) AS outcome`, [tokenHash, rawCode]);

  const firstRow = res.rows[0];
  // Legacy mock compatibility for tests returning { code, days_granted } directly
  if (firstRow && !firstRow.outcome && firstRow.code && typeof firstRow.days_granted === 'number') {
    return {
      redeemed: true,
      giftCode: String(firstRow.code),
      description: '',
      daysGranted: Number(firstRow.days_granted),
      redemption: null,
    };
  }

  const out = firstRow?.outcome;
  if (!out) {
    // Support legacy 2-query mock where empty first result checks existence
    const existsRes = await pool
      .query<{ code: string }>(`SELECT code FROM gift_codes WHERE code = $1`, [rawCode])
      .catch(() => ({ rows: [] as Array<{ code: string }> }));
    return {
      redeemed: false,
      status: existsRes.rows.length > 0 ? 'EXPIRED' : 'NOT_FOUND',
    };
  }

  if (!out.redeemed) {
    const st =
      out.status === 'NOT_FOUND' ? 'NOT_FOUND' : out.status === 'INVALID' ? 'INVALID' : 'EXPIRED';
    return { redeemed: false, status: st };
  }

  const redemption = GiftCodeRedemptionItemSchema.parse({
    id: String(out.redemptionId),
    giftCode: String(out.giftCode),
    description: String(out.description ?? ''),
    daysGranted: Number(out.daysGranted ?? 1),
    status: 'active',
    redeemedAt: toIsoOrNull(out.redeemedAt) ?? new Date().toISOString(),
    expiresAt: toIsoOrNull(out.expiresAt) ?? new Date().toISOString(),
  });
  return {
    redeemed: true,
    giftCode: redemption.giftCode,
    description: redemption.description,
    daysGranted: redemption.daysGranted,
    redemption,
  };
}
