import 'server-only';
import {
  LIFECYCLE_GROUP_LABELS,
  OFFICIAL_CEFR_PENDING_LABEL,
  resolveExamOutcomeDisplay,
  RevokeLeadConsentSchema,
  UpdateLeadLifecycleSchema,
  type ExamBenchmarkStatusCode,
  type LifecycleGroup,
  type LifecycleTier,
} from '@shd/contracts';
import { decryptPhoneEnvelope, parsePhoneEnvelope } from '@shd/db';
import { getRoleCapabilities, normalizeAdminRole, type AdminUser } from '../roles';
import { listAdminAuditLogs, recordAdminAuditLog, type AdminAuditRecord } from './audit';
import { getAdminPool } from './db';
import { getAdminEnv } from './env';
import {
  evaluatePqlCandidate,
  type PqlSegmentKey,
} from '../pql-scoring';
import {
  buildActiveCareerConsentSql,
  buildConfirmedRealCrmDeliverySql,
  buildCrmEligibleSql,
  buildLatestConsentSubquery,
  buildLatestOutboxStatusSubquery,
  evaluateLeadCrmAndCompliance,
  isRealOneCenterCrmConfigured,
  type AdminQueryExecutor,
  type CrmBlockReason,
  type LeadConsentStatus,
  type LeadCrmStatus,
  type LeadGuardianStatus,
} from './lead-reconciliation';

export type { LeadConsentStatus, LeadCrmStatus, LeadGuardianStatus, CrmBlockReason };

export interface AdminLeadItem {
  id: string;
  learnerId: string | null;
  studentCode: string;
  source: 'demo' | 'live';
  fullName: string;
  email: string | null;
  phoneMasked: string;
  phonePlain: string | null;
  audienceType: 'student_under18' | 'university' | 'worker' | 'parent';
  guardianStatus: LeadGuardianStatus;
  educationConsentStatus: LeadConsentStatus;
  marketingConsentStatus: LeadConsentStatus;
  marketingOptOutAt: string | null;
  crmEligible: boolean;
  crmBlockReason: CrmBlockReason;
  crmConfirmed: boolean;
  crmConfigured: boolean;
  lifecycleGroup: LifecycleGroup;
  lifecycleGroupLabel: string;
  lifecycleTier: LifecycleTier;
  leadTier: LifecycleTier;
  expectedGraduationYear: number | null;
  hasRelativesInGermany: boolean | null;
  targetProgram: string;
  examSlug: string;
  examVersionNumber: number | null;
  lesenScore: number | null;
  hoerenScore: number | null;
  totalAttemptsCount: number;
  crmSyncStatus: LeadCrmStatus;
  crmSyncedAt: string | null;
  tierUpdatedAt: string | null;
  createdAt: string;
  channelGroup?: string | null;
  firstUtmCampaign?: string | null;
  lastUtmCampaign?: string | null;
  triggerContentSlug?: string | null;
  deviceType?: string | null;
  dataOrigin?: string | null;
  pqlScore?: number;
  pqlSegment?: PqlSegmentKey;
  pqlSegmentLabel?: string;
  pqlRecommendedProgram?: string;
  pqlReasons?: string[];
  profileRichnessPercent?: number;
}

export interface ListLeadsQueryOptions {
  q?: string;
  program?: string;
  tier?: string;
  lifecycleGroup?: string;
  crmStatus?: string;
  consentStatus?: string;
  guardianStatus?: string;
  pqlSegment?: string;
  channel?: string;
  utmCampaign?: string;
  triggerSlug?: string;
  source?: 'live' | 'demo';
  page?: number;
  pageSize?: number;
}

export interface LeadsListResult {
  items: AdminLeadItem[];
  total: number;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  sourceMode: 'live' | 'demo';
  demoAvailable: boolean;
  auditLogs: AdminAuditRecord[];
}

export interface LeadSignalRecord {
  id: string;
  signalType: string;
  signalWeight: number;
  metadata: Record<string, unknown>;
  capturedAt: string;
}

export interface LeadSignalsDetailResult {
  leadId: string;
  studentCode: string;
  displayName: string;
  lifecycleGroup: LifecycleGroup;
  lifecycleGroupLabel: string;
  lifecycleTier: LifecycleTier;
  expectedGraduationYear: number | null;
  hasRelativesInGermany: boolean | null;
  guardianStatus: LeadGuardianStatus;
  marketingConsentStatus: LeadConsentStatus;
  signals: LeadSignalRecord[];
  latestExam: {
    attemptId: string;
    examTitle: string;
    examSlug: string;
    examLevelCode: string | null;
    versionNumber: number;
    cefrEstimateCode: string | null;
    benchmarkStatusCode: ExamBenchmarkStatusCode | null;
    examOutcomeLabel: string;
    officialCefrStatus: string;
    weakSkills: string[];
    totalScore: number | null;
    maxPossibleScore: number | null;
    percentage: number | null;
    gradedAt: string | null;
    sectionScores: Array<{
      skillCode: string;
      sectionTitle: string;
      score: number;
      maxScore: number;
      cefrCode: string;
    }>;
    incorrectItems: Array<{
      questionOrder: number;
      skillCode: string;
      sectionTitle: string;
      promptText: string;
      selectedOptionLabel: string | null;
    }>;
  } | null;
}

export class LeadServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'LeadServiceError';
  }
}

export const REVEAL_PHONE_LIMIT_COUNT = 10;
export const REVEAL_PHONE_WINDOW_MINUTES = 5;

const TARGET_PROGRAM_FROM_GOAL: Record<string, string> = {
  ausbildung: 'Du học nghề Đức',
  career_18b: 'Chương trình §18b',
  intensive: 'Lớp Cấp tốc',
  certificate: 'Chứng chỉ B1/B2',
};

function toIsoOrNull(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function maskName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return '***';
  return `${trimmed.slice(0, Math.min(2, trimmed.length))}***`;
}

function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const idx = email.indexOf('@');
  if (idx <= 0) return '***@***.***';
  return `${email[0] ?? '*'}***@${email.slice(idx + 1)}`;
}

function extractMaskedPhone(phoneEncrypted: string | null | undefined): string {
  if (!phoneEncrypted) return '09x****xxx';
  const envelope = parsePhoneEnvelope(phoneEncrypted);
  if (envelope?.masked) return envelope.masked;
  const digits = phoneEncrypted.replace(/\D/g, '');
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
  }
  return '09x****xxx';
}

function normalizeLifecycleGroup(raw: string | null | undefined): LifecycleGroup {
  if (
    raw === 'seed_under18' ||
    raw === 'ausbildung_ready' ||
    raw === 'university_18b' ||
    raw === 'skilled_worker_18b' ||
    raw === 'general_referral'
  ) {
    return raw;
  }
  return 'unclassified';
}

function normalizeLifecycleTier(raw: string | null | undefined): LifecycleTier {
  if (raw === 'hot' || raw === 'warm' || raw === 'nurture') return raw;
  return 'warm';
}

interface RawLeadRow {
  id: string;
  learner_id: string;
  full_name: string | null;
  email: string | null;
  phone_masked?: string | null;
  phone_encrypted?: string | null;
  phone_verified_at?: Date | string | null;
  age_group: string;
  is_under_18: boolean;
  guardian_status: string | null;
  latest_education_consent_action?: string | null;
  latest_career_consent_action: string | null;
  marketing_opt_out_at: Date | string | null;
  goal_code: string;
  lifecycle_group: string | null;
  lifecycle_tier: string | null;
  lead_temperature: 'hot' | 'warm' | 'nurture';
  expected_graduation_year: number | null;
  has_relatives_in_germany: boolean | null;
  total_attempts_count: number | null;
  exam_slug: string | null;
  exam_version_number: number | null;
  lesen_score: string | number | null;
  hoeren_score: string | number | null;
  one_center_student_id: string | null;
  crm_synced_at: Date | string | null;
  has_pending_outbox?: boolean | null;
  latest_outbox_status?: string | null;
  has_delivered_outbox?: boolean | null;
  tier_updated_at: Date | string | null;
  created_at: Date | string;
  channel_group?: string | null;
  first_utm_campaign?: string | null;
  last_utm_campaign?: string | null;
  trigger_content_slug?: string | null;
  device_type?: string | null;
  data_origin?: string | null;
  exam_level_code?: string | null;
  exam_score_pct?: string | number | null;
  lesen_max_score?: string | number | null;
  hoeren_max_score?: string | number | null;
  exam_timeline?: string | null;
  dropoff_attempts_count?: number | string | null;
  learning_events_count?: number | string | null;
}

const EDUCATION_CONSENT_ACTION_EXPR = buildLatestConsentSubquery('lr.id', 'shd_education');
const CONSENT_ACTION_EXPR = buildLatestConsentSubquery('lr.id', 'shd_career');
const ACTIVE_CAREER_CONSENT_SQL = buildActiveCareerConsentSql('ld', 'lr');
const CRM_ELIGIBLE_SQL = buildCrmEligibleSql('ld', 'lr', 'g');
const LATEST_OUTBOX_STATUS_SQL = buildLatestOutboxStatusSubquery('ld', 'lr');
const CONFIRMED_REAL_CRM_SQL = buildConfirmedRealCrmDeliverySql('ld', 'lr', 'cl');

async function queryLiveLeads(
  actor: AdminUser,
  options: ListLeadsQueryOptions,
  executor: AdminQueryExecutor = getAdminPool(),
): Promise<{ items: AdminLeadItem[]; total: number }> {
  const pool = executor;
  const crmConfigured = isRealOneCenterCrmConfigured();
  const canonicalRole = normalizeAdminRole(actor.role);
  const page = Math.max(1, Math.trunc(options.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(options.pageSize ?? 20)));
  const offset = (page - 1) * pageSize;

  const whereClauses: string[] = [];
  const params: unknown[] = [];

  const q = options.q?.trim();
  if (q) {
    params.push(`%${q}%`);
    const qIdx = params.length;
    whereClauses.push(
      `(
        lr.full_name ILIKE $${qIdx}
        OR COALESCE(lr.email, '') ILIKE $${qIdx}
        OR ('HV-' || upper(left(replace(lr.id::text, '-', ''), 8))) ILIKE $${qIdx}
        OR COALESCE(e.slug, '') ILIKE $${qIdx}
        OR COALESCE(lg.name, '') ILIKE $${qIdx}
      )`,
    );
  }

  if (options.program && options.program !== 'all') {
    const matchedGoalCode = Object.entries(TARGET_PROGRAM_FROM_GOAL).find(
      ([code, label]) => code === options.program || label === options.program,
    )?.[0];
    params.push(matchedGoalCode ?? options.program);
    whereClauses.push(`lg.code = $${params.length}`);
  }

  if (options.tier && options.tier !== 'all') {
    params.push(options.tier);
    whereClauses.push(`COALESCE(ld.lifecycle_tier, ld.lead_temperature) = $${params.length}`);
  }

  if (options.lifecycleGroup && options.lifecycleGroup !== 'all') {
    params.push(options.lifecycleGroup);
    whereClauses.push(`COALESCE(ld.lifecycle_group, 'unclassified') = $${params.length}`);
  }

  if (options.consentStatus === 'granted') {
    whereClauses.push(ACTIVE_CAREER_CONSENT_SQL);
  } else if (options.consentStatus === 'revoked') {
    whereClauses.push(`(ld.marketing_opt_out_at IS NOT NULL OR ${CONSENT_ACTION_EXPR} = 'revoked')`);
  } else if (options.consentStatus === 'not_granted') {
    whereClauses.push(`ld.marketing_opt_out_at IS NULL AND ${CONSENT_ACTION_EXPR} IS NULL`);
  }

  if (options.guardianStatus === 'approved') {
    whereClauses.push(`(lr.is_under_18 = true AND g.verification_status = 'approved')`);
  } else if (options.guardianStatus === 'pending') {
    whereClauses.push(`(lr.is_under_18 = true AND COALESCE(g.verification_status, 'pending') = 'pending')`);
  } else if (options.guardianStatus === 'rejected') {
    whereClauses.push(`(lr.is_under_18 = true AND g.verification_status IN ('rejected', 'expired'))`);
  } else if (options.guardianStatus === 'not_required') {
    whereClauses.push(`lr.is_under_18 = false`);
  }

  if (options.crmStatus === 'delivered' || options.crmStatus === 'synced') {
    whereClauses.push(crmConfigured ? CONFIRMED_REAL_CRM_SQL : '1 = 0');
  } else if (options.crmStatus === 'failed') {
    whereClauses.push(`${LATEST_OUTBOX_STATUS_SQL} IN ('failed', 'dead_letter')`);
  } else if (options.crmStatus === 'queued') {
    whereClauses.push(`${LATEST_OUTBOX_STATUS_SQL} IN ('pending', 'processing')`);
  } else if (options.crmStatus === 'blocked') {
    whereClauses.push(`NOT (${CRM_ELIGIBLE_SQL})`);
  } else if (options.crmStatus === 'pending') {
    whereClauses.push(
      crmConfigured
        ? `NOT (${CONFIRMED_REAL_CRM_SQL}) AND COALESCE(${LATEST_OUTBOX_STATUS_SQL}, '') NOT IN ('pending', 'processing', 'failed', 'dead_letter')`
        : '1 = 0',
    );
  } else if (options.crmStatus === 'not_configured') {
    whereClauses.push(
      crmConfigured
        ? '1 = 0'
        : `COALESCE(${LATEST_OUTBOX_STATUS_SQL}, '') NOT IN ('pending', 'processing', 'failed', 'dead_letter')`,
    );
  }

  if (options.channel && options.channel !== 'all') {
    if (options.channel === 'organic') {
      whereClauses.push(`COALESCE(ld.channel_group, 'direct') <> 'paid_ads'`);
    } else if (options.channel === 'paid') {
      whereClauses.push(`ld.channel_group = 'paid_ads'`);
    } else {
      params.push(options.channel);
      whereClauses.push(`ld.channel_group = $${params.length}`);
    }
  }

  if (options.utmCampaign && options.utmCampaign !== 'all') {
    params.push(options.utmCampaign);
    const cIdx = params.length;
    whereClauses.push(`(ld.last_utm_campaign = $${cIdx} OR ld.first_utm_campaign = $${cIdx})`);
  }

  if (options.triggerSlug && options.triggerSlug !== 'all') {
    params.push(options.triggerSlug);
    const sIdx = params.length;
    whereClauses.push(`COALESCE(NULLIF(ld.trigger_content_slug, ''), e.slug) = $${sIdx}`);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const sharedFrom = `
    FROM leads ld
    JOIN v_staff_learners lr ON lr.id = ld.learner_id
    JOIN learning_goals lg ON lg.id = ld.learning_goal_id
    LEFT JOIN v_masked_guardians g ON g.learner_id = lr.id
    LEFT JOIN exam_attempts ea ON ea.id = ld.latest_attempt_id
    LEFT JOIN exam_versions ev ON ev.id = ea.version_id
    LEFT JOIN exams e ON e.id = ev.exam_id
    LEFT JOIN levels lv_e ON lv_e.id = e.level_id
    LEFT JOIN results res_e ON res_e.attempt_id = ea.id
    LEFT JOIN crm_links cl ON cl.learner_id = lr.id
  `;

  const hasPqlFilter = Boolean(options.pqlSegment && options.pqlSegment !== 'all');
  const queryLimit = hasPqlFilter ? 500 : pageSize;
  const queryOffset = hasPqlFilter ? 0 : offset;

  const [countRes, listRes] = await Promise.all([
    pool.query<{ total: number | string }>(
      `SELECT count(*)::int AS total ${sharedFrom} ${whereSql}`,
      params,
    ),
    pool.query<RawLeadRow>(
      `SELECT
         ld.id,
         ld.learner_id,
         lr.full_name,
         lr.email,
         lr.phone_masked,
         lr.phone_verified_at,
         lr.age_group,
         lr.is_under_18,
         g.verification_status AS guardian_status,
         ${EDUCATION_CONSENT_ACTION_EXPR} AS latest_education_consent_action,
         ${CONSENT_ACTION_EXPR} AS latest_career_consent_action,
         ld.marketing_opt_out_at,
         lg.code AS goal_code,
         ld.lifecycle_group,
         ld.lifecycle_tier,
         ld.lead_temperature,
         ld.exam_timeline,
         ld.expected_graduation_year,
         ld.has_relatives_in_germany,
         ld.total_attempts_count,
         ld.channel_group,
         ld.first_utm_campaign,
         ld.last_utm_campaign,
         ld.trigger_content_slug,
         ld.device_type,
         ld.data_origin,
         e.slug AS exam_slug,
         ev.version_number AS exam_version_number,
         lv_e.code AS exam_level_code,
         res_e.percentage AS exam_score_pct,
         (
           SELECT SUM(rss.score)
           FROM results r
           JOIN result_section_scores rss ON rss.result_id = r.id
           JOIN sections s ON s.id = rss.section_id
           JOIN skills sk ON sk.id = s.skill_id
           WHERE r.attempt_id = ea.id AND lower(sk.code) = 'lesen'
         ) AS lesen_score,
         (
           SELECT SUM(rss.max_score)
           FROM results r
           JOIN result_section_scores rss ON rss.result_id = r.id
           JOIN sections s ON s.id = rss.section_id
           JOIN skills sk ON sk.id = s.skill_id
           WHERE r.attempt_id = ea.id AND lower(sk.code) = 'lesen'
         ) AS lesen_max_score,
         (
           SELECT SUM(rss.score)
           FROM results r
           JOIN result_section_scores rss ON rss.result_id = r.id
           JOIN sections s ON s.id = rss.section_id
           JOIN skills sk ON sk.id = s.skill_id
           WHERE r.attempt_id = ea.id AND lower(sk.code) = 'hoeren'
         ) AS hoeren_score,
         (
           SELECT SUM(rss.max_score)
           FROM results r
           JOIN result_section_scores rss ON rss.result_id = r.id
           JOIN sections s ON s.id = rss.section_id
           JOIN skills sk ON sk.id = s.skill_id
           WHERE r.attempt_id = ea.id AND lower(sk.code) = 'hoeren'
         ) AS hoeren_max_score,
         (
           SELECT COUNT(*)::int
           FROM exam_attempts ea_d
           WHERE ea_d.learner_id = lr.id
             AND ea_d.status = 'in_progress'
             AND ea_d.started_at < clock_timestamp() - interval '24 hours'
         ) AS dropoff_attempts_count,
         cl.one_center_student_id,
         cl.synced_at AS crm_synced_at,
         ${LATEST_OUTBOX_STATUS_SQL} AS latest_outbox_status,
         EXISTS (
           SELECT 1 FROM crm_outbox co_del
           WHERE (co_del.aggregate_id = ld.id OR co_del.aggregate_id = lr.id)
             AND co_del.status = 'delivered'
         ) AS has_delivered_outbox,
         EXISTS (
           SELECT 1 FROM crm_outbox co
           WHERE co.aggregate_id = ld.id AND co.status IN ('pending', 'processing')
         ) AS has_pending_outbox,
         ld.tier_updated_at,
         ld.created_at
       ${sharedFrom}
       ${whereSql}
       ORDER BY ld.created_at DESC, ld.id ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, queryLimit, queryOffset],
    ),
  ]);

  let total = Number(countRes.rows[0]?.total ?? 0);
  const mappedItems: AdminLeadItem[] = listRes.rows.map((row) => {
    const latestOutboxStatus =
      row.latest_outbox_status ?? (row.has_pending_outbox ? 'pending' : null);
    const phoneVerified =
      row.phone_verified_at === undefined ? true : Boolean(row.phone_verified_at);

    const evalResult = evaluateLeadCrmAndCompliance({
      crmConfigured,
      phoneVerified,
      isUnder18: Boolean(row.is_under_18),
      ageGroup: row.age_group,
      rawGuardianStatus: row.guardian_status,
      latestEducationConsentAction: row.latest_education_consent_action,
      latestCareerConsentAction: row.latest_career_consent_action,
      marketingOptOutAt: row.marketing_opt_out_at,
      crmStudentId: row.one_center_student_id,
      crmSyncedAt: row.crm_synced_at,
      latestOutboxStatus,
      hasDeliveredOutbox: Boolean(row.has_delivered_outbox),
    });

    const lifecycleGroup = normalizeLifecycleGroup(row.lifecycle_group);
    const lifecycleTier = normalizeLifecycleTier(row.lifecycle_tier ?? row.lead_temperature);
    const studentCode = `HV-${row.learner_id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

    const lesenScoreNum = row.lesen_score !== null ? Number(row.lesen_score) : null;
    const lesenMaxNum = row.lesen_max_score != null ? Number(row.lesen_max_score) : null;
    const hoerenScoreNum = row.hoeren_score !== null ? Number(row.hoeren_score) : null;
    const hoerenMaxNum = row.hoeren_max_score != null ? Number(row.hoeren_max_score) : null;
    const lesenPct =
      lesenScoreNum !== null && lesenMaxNum && lesenMaxNum > 0
        ? Math.round((lesenScoreNum / lesenMaxNum) * 100)
        : null;
    const hoerenPct =
      hoerenScoreNum !== null && hoerenMaxNum && hoerenMaxNum > 0
        ? Math.round((hoerenScoreNum / hoerenMaxNum) * 100)
        : null;
    const latestPct = row.exam_score_pct != null ? Number(row.exam_score_pct) : null;

    const pqlEval = evaluatePqlCandidate({
      learnerId: row.learner_id,
      ageGroup: row.age_group,
      isUnder18: Boolean(row.is_under_18),
      hasVerifiedPhone: phoneVerified,
      lifecycleGroup,
      leadTemperature: lifecycleTier,
      learningGoalCode: row.goal_code,
      examTimeline: row.exam_timeline,
      expectedGraduationYear: row.expected_graduation_year ?? null,
      hasRelativesInGermany:
        row.has_relatives_in_germany === null ? null : Boolean(row.has_relatives_in_germany),
      guardianStatus: evalResult.guardianStatus,
      marketingOptIn: evalResult.marketingConsentStatus === 'granted',
      totalAttemptsCount: Number(row.total_attempts_count ?? 1),
      completedAttemptsCount: latestPct !== null ? 1 : 0,
      dropoffAttemptsCount: Number(row.dropoff_attempts_count ?? 0),
      latestLevelCode: row.exam_level_code ?? null,
      latestScorePercent: latestPct,
      lesenScorePercent: lesenPct,
      hoerenScorePercent: hoerenPct,
    });

    return {
      id: row.id,
      learnerId: row.learner_id,
      studentCode,
      source: 'live',
      fullName:
        canonicalRole === 'auditor'
          ? maskName(row.full_name ?? 'Đã ẩn danh')
          : (row.full_name ?? `Đã ẩn danh · ${studentCode}`),
      email: canonicalRole === 'auditor' || canonicalRole === 'advisor' ? maskEmail(row.email) : row.email,
      phoneMasked: row.phone_masked ?? extractMaskedPhone(row.phone_encrypted),
      // Never batch-decrypt on GET /api/v1/leads; force explicit single-record reveal-phone with audit.
      phonePlain: null,
      audienceType:
        row.age_group === 'student_under18' ||
        row.age_group === 'university' ||
        row.age_group === 'worker' ||
        row.age_group === 'parent'
          ? row.age_group
          : 'university',
      guardianStatus: evalResult.guardianStatus,
      educationConsentStatus: evalResult.educationConsentStatus,
      marketingConsentStatus: evalResult.marketingConsentStatus,
      marketingOptOutAt: toIsoOrNull(row.marketing_opt_out_at),
      crmEligible: evalResult.crmEligible,
      crmBlockReason: evalResult.crmBlockReason,
      crmConfirmed: evalResult.crmConfirmed,
      crmConfigured,
      lifecycleGroup,
      lifecycleGroupLabel: LIFECYCLE_GROUP_LABELS[lifecycleGroup],
      lifecycleTier,
      leadTier: lifecycleTier,
      expectedGraduationYear: row.expected_graduation_year ?? null,
      hasRelativesInGermany:
        row.has_relatives_in_germany === null ? null : Boolean(row.has_relatives_in_germany),
      targetProgram: TARGET_PROGRAM_FROM_GOAL[row.goal_code] ?? 'Chứng chỉ B1/B2',
      examSlug: row.exam_slug ?? 'chua-gan-de',
      examVersionNumber: row.exam_version_number !== null ? Number(row.exam_version_number) : null,
      lesenScore: lesenScoreNum,
      hoerenScore: hoerenScoreNum,
      totalAttemptsCount: Number(row.total_attempts_count ?? 1),
      crmSyncStatus: evalResult.crmSyncStatus,
      crmSyncedAt: evalResult.crmSyncedAtIso,
      tierUpdatedAt: toIsoOrNull(row.tier_updated_at),
      createdAt: toIsoOrNull(row.created_at) ?? new Date().toISOString(),
      channelGroup: row.channel_group ?? 'direct',
      firstUtmCampaign: row.first_utm_campaign ?? null,
      lastUtmCampaign: row.last_utm_campaign ?? null,
      triggerContentSlug: row.trigger_content_slug ?? row.exam_slug ?? null,
      deviceType: row.device_type ?? null,
      dataOrigin: row.data_origin ?? null,
      pqlScore: pqlEval.pqlScore,
      pqlSegment: pqlEval.segment,
      pqlSegmentLabel: pqlEval.segmentLabel,
      pqlRecommendedProgram: pqlEval.recommendedProgram,
      pqlReasons: pqlEval.reasons,
      profileRichnessPercent: pqlEval.richness.richnessPercent,
    };
  });

  if (hasPqlFilter) {
    const filtered = mappedItems.filter((item) => item.pqlSegment === options.pqlSegment);
    total = filtered.length;
    return {
      items: filtered.slice(offset, offset + pageSize),
      total,
    };
  }

  return { items: mappedItems, total };
}

async function queryDemoLeadsOnly(
  options: ListLeadsQueryOptions,
): Promise<{ items: AdminLeadItem[]; total: number }> {
  const pool = getAdminPool();
  const page = Math.max(1, Math.trunc(options.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(options.pageSize ?? 20)));
  const res = await pool.query<{
    id: string;
    full_name: string;
    email: string | null;
    phone_masked: string;
    audience_type: 'student_under18' | 'university' | 'worker';
    guardian_status: 'not_required' | 'pending' | 'approved';
    target_program: string;
    exam_slug: string;
    lesen_score: string | null;
    hoeren_score: string | null;
    lead_tier: 'hot' | 'warm' | 'nurture';
    created_at: Date | string;
  }>(
    `SELECT id, full_name, email, phone_masked, audience_type,
            guardian_status, target_program, exam_slug, lesen_score, hoeren_score,
            lead_tier, created_at
       FROM admin_demo_leads
      ORDER BY created_at DESC`,
  );

  const mapped: AdminLeadItem[] = res.rows.map((row) => {
    const lifecycleGroup: LifecycleGroup =
      row.audience_type === 'student_under18'
        ? 'seed_under18'
        : row.audience_type === 'university'
          ? 'university_18b'
          : 'unclassified';
    return {
      id: row.id,
      learnerId: null,
      studentCode: `DEMO-${row.id.slice(0, 8).toUpperCase()}`,
      source: 'demo',
      fullName: row.full_name,
      email: maskEmail(row.email),
      phoneMasked: row.phone_masked,
      phonePlain: null,
      audienceType: row.audience_type,
      guardianStatus: row.guardian_status,
      educationConsentStatus: 'granted',
      marketingConsentStatus: 'granted',
      marketingOptOutAt: null,
      crmEligible: false,
      crmBlockReason: null,
      crmConfirmed: false,
      crmConfigured: false,
      lifecycleGroup,
      lifecycleGroupLabel: LIFECYCLE_GROUP_LABELS[lifecycleGroup],
      lifecycleTier: row.lead_tier,
      leadTier: row.lead_tier,
      expectedGraduationYear: null,
      hasRelativesInGermany: null,
      targetProgram: row.target_program,
      examSlug: row.exam_slug,
      examVersionNumber: null,
      lesenScore: row.lesen_score !== null ? Number(row.lesen_score) : null,
      hoerenScore: row.hoeren_score !== null ? Number(row.hoeren_score) : null,
      totalAttemptsCount: 1,
      crmSyncStatus: 'not_configured',
      crmSyncedAt: null,
      tierUpdatedAt: null,
      createdAt: toIsoOrNull(row.created_at) ?? new Date().toISOString(),
    };
  });

  const filtered = mapped.filter((item) => {
    if (options.q?.trim()) {
      const needle = options.q.trim().toLowerCase();
      if (
        !item.fullName.toLowerCase().includes(needle) &&
        !item.examSlug.toLowerCase().includes(needle)
      ) {
        return false;
      }
    }
    if (options.tier && options.tier !== 'all' && item.lifecycleTier !== options.tier) return false;
    return true;
  });

  const offset = (page - 1) * pageSize;
  return {
    items: filtered.slice(offset, offset + pageSize),
    total: filtered.length,
  };
}

export async function listAdminLeads(
  actor: AdminUser,
  options: ListLeadsQueryOptions = {},
  executor: AdminQueryExecutor = getAdminPool(),
): Promise<LeadsListResult> {
  const env = getAdminEnv();
  const isProd = env.runtimeStage === 'production';
  const demoAvailable = !isProd;
  const sourceMode: 'live' | 'demo' =
    !isProd && options.source === 'demo' ? 'demo' : 'live';
  const page = Math.max(1, Math.trunc(options.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(options.pageSize ?? 20)));

  const [leadResult, auditLogs] = await Promise.all([
    sourceMode === 'demo'
      ? queryDemoLeadsOnly(options)
      : queryLiveLeads(actor, options, executor),
    listAdminAuditLogs(25),
  ]);

  const totalPages = Math.max(1, Math.ceil(leadResult.total / pageSize));

  return {
    items: leadResult.items,
    total: leadResult.total,
    totalCount: leadResult.total,
    page,
    pageSize,
    totalPages,
    sourceMode,
    demoAvailable,
    auditLogs,
  };
}

export async function revealLeadPhoneNumber(
  leadId: string,
  actor: AdminUser,
): Promise<{ phonePlain: string; auditLog: AdminAuditRecord } | null> {
  const pool = getAdminPool();
  const env = getAdminEnv();
  const isProd = env.runtimeStage === 'production';

  // Server-side rolling rate limit from persistent admin_audit_logs (serverless safe).
  const rateRes = await pool.query<{ recent_count: number | string }>(
    `SELECT count(*)::int AS recent_count
       FROM admin_audit_logs
      WHERE actor_email = $1
        AND action = 'VIEW_LEAD_PHONE'
        AND created_at >= now() - interval '5 minutes'`,
    [actor.email],
  );
  const recentCount = Number(rateRes.rows[0]?.recent_count ?? 0);
  if (recentCount >= REVEAL_PHONE_LIMIT_COUNT) {
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'REVEAL_PHONE_RATE_LIMITED',
      targetType: 'leads',
      targetId: leadId,
      metadata: {
        limit: REVEAL_PHONE_LIMIT_COUNT,
        windowMinutes: REVEAL_PHONE_WINDOW_MINUTES,
        recentCount,
      },
    });
    throw new LeadServiceError(
      429,
      'RATE_LIMIT_EXCEEDED',
      `Vượt ngưỡng mở khóa SĐT tối đa ${REVEAL_PHONE_LIMIT_COUNT} hồ sơ / ${REVEAL_PHONE_WINDOW_MINUTES} phút. Vui lòng thử lại sau.`,
    );
  }

  let phonePlain: string | null = null;
  let targetType = 'leads';
  let fullName = 'Học viên';

  const liveRes = await pool.query<{ id: string; full_name: string; phone_encrypted: string }>(
    `SELECT lead_id AS id, full_name, phone_encrypted
       FROM get_lead_phone_envelope_for_reveal($1::uuid)`,
    [leadId],
  );
  if (liveRes.rows[0]) {
    fullName = liveRes.rows[0].full_name;
    const rawEncrypted = liveRes.rows[0].phone_encrypted;
    if (!rawEncrypted) {
      phonePlain = 'Hồ sơ đã ẩn danh theo quyền riêng tư';
    } else {
      const decrypted = decryptPhoneEnvelope(rawEncrypted);
      if (decrypted) {
        phonePlain = decrypted;
      } else if (rawEncrypted.startsWith('0')) {
        phonePlain = rawEncrypted;
      } else if (parsePhoneEnvelope(rawEncrypted)) {
        phonePlain = 'Không thể giải mã SĐT (lệch khóa PII)';
      } else {
        phonePlain = 'Hồ sơ cũ trước nâng cấp AES-256-GCM';
      }
    }
  } else if (!isProd) {
    const demoRes = await pool.query<{ id: string; full_name: string; phone_plain: string }>(
      `SELECT id, full_name, phone_plain FROM admin_demo_leads WHERE id = $1`,
      [leadId],
    );
    if (demoRes.rows[0]) {
      targetType = 'admin_demo_leads';
      fullName = demoRes.rows[0].full_name;
      phonePlain = demoRes.rows[0].phone_plain;
    }
  }

  if (!phonePlain) return null;

  const auditLog = await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'VIEW_LEAD_PHONE',
    targetType,
    targetId: leadId,
    metadata: { fullName },
  });

  return { phonePlain, auditLog };
}

export async function getLeadSignalsDetail(
  leadId: string,
  actor: AdminUser,
  executor: AdminQueryExecutor = getAdminPool(),
): Promise<LeadSignalsDetailResult | null> {
  const pool = executor;
  const canonicalRole = normalizeAdminRole(actor.role);
  const canRevealOrName = canonicalRole !== 'auditor';

  const leadRes = await pool.query<{
    lead_id: string;
    learner_id: string;
    full_name: string;
    phone_verified_at?: Date | string | null;
    is_under_18: boolean;
    age_group: string;
    guardian_status: string | null;
    latest_career_consent: string | null;
    marketing_opt_out_at: Date | string | null;
    lifecycle_group: string | null;
    lifecycle_tier: string | null;
    lead_temperature: 'hot' | 'warm' | 'nurture';
    expected_graduation_year: number | null;
    has_relatives_in_germany: boolean | null;
    latest_attempt_id: string | null;
  }>(
    `SELECT
       ld.id AS lead_id,
       ld.learner_id,
       lr.full_name,
       lr.phone_verified_at,
       lr.is_under_18,
       lr.age_group,
       g.verification_status AS guardian_status,
       ${CONSENT_ACTION_EXPR} AS latest_career_consent,
       ld.marketing_opt_out_at,
       ld.lifecycle_group,
       ld.lifecycle_tier,
       ld.lead_temperature,
       ld.expected_graduation_year,
       ld.has_relatives_in_germany,
       ld.latest_attempt_id
     FROM leads ld
     JOIN v_staff_learners lr ON lr.id = ld.learner_id
     LEFT JOIN v_masked_guardians g ON g.learner_id = lr.id
     WHERE ld.id = $1
     LIMIT 1`,
    [leadId],
  );

  const row = leadRes.rows[0];
  if (!row) return null;

  const evalSummary = evaluateLeadCrmAndCompliance({
    crmConfigured: isRealOneCenterCrmConfigured(),
    phoneVerified: row.phone_verified_at === undefined ? true : Boolean(row.phone_verified_at),
    isUnder18: Boolean(row.is_under_18),
    ageGroup: row.age_group,
    rawGuardianStatus: row.guardian_status,
    latestCareerConsentAction: row.latest_career_consent,
    marketingOptOutAt: row.marketing_opt_out_at,
  });
  const guardianStatus = evalSummary.guardianStatus;
  const marketingConsentStatus = evalSummary.marketingConsentStatus;

  const [signalsRes, attemptRes] = await Promise.all([
    pool.query<{
      id: string;
      signal_type: string;
      signal_weight: string | number;
      metadata: Record<string, unknown> | null;
      captured_at: Date | string;
    }>(
      `SELECT id, signal_type, signal_weight, metadata, captured_at
         FROM lead_signals
        WHERE lead_id = $1
        ORDER BY captured_at DESC`,
      [leadId],
    ),
    row.latest_attempt_id
      ? pool.query<{
          attempt_id: string;
          result_id: string | null;
          exam_title: string;
          exam_slug: string;
          exam_level_code?: string | null;
          version_number: number;
          cefr_estimate_code: string | null;
          benchmark_status_code?: ExamBenchmarkStatusCode | null;
          passing_percentage_snapshot?: string | number | null;
          total_score: string | number | null;
          max_possible_score: string | number | null;
          percentage: string | number | null;
          graded_at: Date | string | null;
        }>(
          `SELECT
             ea.id AS attempt_id,
             r.id AS result_id,
             e.title AS exam_title,
             e.slug AS exam_slug,
             lv.code AS exam_level_code,
             ev.version_number,
             r.cefr_estimate_code,
             r.benchmark_status_code,
             r.passing_percentage_snapshot,
             r.total_score,
             r.max_possible_score,
             r.percentage,
             r.graded_at
           FROM exam_attempts ea
           JOIN exam_versions ev ON ev.id = ea.version_id
           JOIN exams e ON e.id = ev.exam_id
           LEFT JOIN levels lv ON lv.id = e.level_id
           LEFT JOIN results r ON r.attempt_id = ea.id
           WHERE ea.id = $1
           LIMIT 1`,
          [row.latest_attempt_id],
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const attemptRow = attemptRes.rows[0] ?? null;
  let latestExam: LeadSignalsDetailResult['latestExam'] = null;

  if (attemptRow) {
    const [sectionRes, incorrectRes] = attemptRow.result_id
      ? await Promise.all([
          pool.query<{
            skill_code: string;
            section_title: string;
            score: string | number;
            max_score: string | number;
            cefr_code: string;
          }>(
            `SELECT sk.code AS skill_code, s.title AS section_title, rss.score, rss.max_score, rss.cefr_code
               FROM result_section_scores rss
               JOIN sections s ON s.id = rss.section_id
               JOIN skills sk ON sk.id = s.skill_id
              WHERE rss.result_id = $1
              ORDER BY s.section_order ASC`,
            [attemptRow.result_id],
          ),
          // Never query answer_keys!
          pool.query<{
            question_order: number;
            skill_code: string;
            section_title: string;
            prompt_text: string;
            selected_option_label: string | null;
          }>(
            `SELECT q.question_order, sk.code AS skill_code, s.title AS section_title,
                    q.prompt_text, aa.selected_option_label
               FROM result_item_scores ris
               JOIN questions q ON q.id = ris.question_id
               JOIN sections s ON s.id = q.section_id
               JOIN skills sk ON sk.id = s.skill_id
               LEFT JOIN attempt_answers aa
                 ON aa.attempt_id = $2 AND aa.question_id = ris.question_id
              WHERE ris.result_id = $1 AND ris.is_correct = false
              ORDER BY s.section_order ASC, q.question_order ASC
              LIMIT 10`,
            [attemptRow.result_id, attemptRow.attempt_id],
          ),
        ])
      : [{ rows: [] }, { rows: [] }];

    const pct = attemptRow.percentage !== null ? Number(attemptRow.percentage) : null;
    const passingSnapshot =
      attemptRow.passing_percentage_snapshot !== undefined &&
      attemptRow.passing_percentage_snapshot !== null
        ? Number(attemptRow.passing_percentage_snapshot)
        : 60;
    const inferredLevel =
      attemptRow.exam_level_code ??
      (/b2/i.test(attemptRow.exam_slug) ? 'B2' : /b1/i.test(attemptRow.exam_slug) ? 'B1' : null);
    const outcome = resolveExamOutcomeDisplay({
      examLevelCode: inferredLevel,
      benchmarkStatusCode: attemptRow.benchmark_status_code,
      percentage: pct,
      passingPercentage: passingSnapshot,
    });
    const weakSkills = sectionRes.rows
      .map((s) => {
        const score = Number(s.score);
        const maxScore = Number(s.max_score);
        const secPct = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
        return { skillCode: s.skill_code, secPct };
      })
      .filter((s) => s.secPct < passingSnapshot)
      .map((s) => `${s.skillCode} (${s.secPct}%)`);

    latestExam = {
      attemptId: attemptRow.attempt_id,
      examTitle: attemptRow.exam_title,
      examSlug: attemptRow.exam_slug,
      examLevelCode: outcome.examLevelCode,
      versionNumber: Number(attemptRow.version_number),
      cefrEstimateCode:
        outcome.benchmarkStatusCode === 'pass' ? outcome.examLevelCode : null,
      benchmarkStatusCode: outcome.benchmarkStatusCode,
      examOutcomeLabel:
        pct !== null ? `${outcome.examOutcomeLabel} (${Math.round(pct)}%)` : 'Chưa có dữ liệu',
      officialCefrStatus: OFFICIAL_CEFR_PENDING_LABEL,
      weakSkills,
      totalScore: attemptRow.total_score !== null ? Number(attemptRow.total_score) : null,
      maxPossibleScore:
        attemptRow.max_possible_score !== null ? Number(attemptRow.max_possible_score) : null,
      percentage: pct,
      gradedAt: toIsoOrNull(attemptRow.graded_at),
      sectionScores: sectionRes.rows.map((s) => ({
        skillCode: s.skill_code,
        sectionTitle: s.section_title,
        score: Number(s.score),
        maxScore: Number(s.max_score),
        cefrCode: s.cefr_code,
      })),
      incorrectItems: incorrectRes.rows.map((q) => ({
        questionOrder: Number(q.question_order),
        skillCode: q.skill_code,
        sectionTitle: q.section_title,
        promptText: q.prompt_text,
        selectedOptionLabel: q.selected_option_label,
      })),
    };
  }

  const lifecycleGroup = normalizeLifecycleGroup(row.lifecycle_group);
  const lifecycleTier = normalizeLifecycleTier(row.lifecycle_tier ?? row.lead_temperature);

  return {
    leadId: row.lead_id,
    studentCode: `HV-${row.learner_id.replace(/-/g, '').slice(0, 8).toUpperCase()}`,
    displayName: canRevealOrName ? row.full_name : maskName(row.full_name),
    lifecycleGroup,
    lifecycleGroupLabel: LIFECYCLE_GROUP_LABELS[lifecycleGroup],
    lifecycleTier,
    expectedGraduationYear: row.expected_graduation_year ?? null,
    hasRelativesInGermany:
      row.has_relatives_in_germany === null ? null : Boolean(row.has_relatives_in_germany),
    guardianStatus,
    marketingConsentStatus,
    signals: signalsRes.rows.map((sig) => ({
      id: sig.id,
      signalType: sig.signal_type,
      signalWeight: Number(sig.signal_weight),
      metadata: sig.metadata ?? {},
      capturedAt: toIsoOrNull(sig.captured_at) ?? new Date().toISOString(),
    })),
    latestExam,
  };
}

export async function updateLeadLifecycle(
  leadId: string,
  input: unknown,
  actor: AdminUser,
): Promise<{
  leadId: string;
  lifecycleTier: LifecycleTier;
  lifecycleGroup: LifecycleGroup;
  tierUpdatedAt: string;
  auditLog: AdminAuditRecord;
}> {
  const parsed = UpdateLeadLifecycleSchema.safeParse(input);
  if (!parsed.success) {
    throw new LeadServiceError(
      400,
      'VALIDATION_FAILED',
      parsed.error.issues[0]?.message ?? 'Dữ liệu phân tầng vòng đời Lead không hợp lệ.',
    );
  }

  const pool = getAdminPool();
  try {
    const res = await pool.query<{ updated_at: Date | string }>(
      `SELECT update_lead_lifecycle($1, $2, $3, $4, $5) AS updated_at`,
      [
        leadId,
        parsed.data.lifecycleTier,
        parsed.data.lifecycleGroup ?? null,
        parsed.data.reason,
        actor.email,
      ],
    );
    const updatedRow = await pool.query<{ lifecycle_group: string; lifecycle_tier: string }>(
      `SELECT lifecycle_group, lifecycle_tier FROM leads WHERE id = $1 LIMIT 1`,
      [leadId],
    );
    const finalGroup = normalizeLifecycleGroup(
      updatedRow.rows[0]?.lifecycle_group ?? parsed.data.lifecycleGroup,
    );
    const finalTier = normalizeLifecycleTier(
      updatedRow.rows[0]?.lifecycle_tier ?? parsed.data.lifecycleTier,
    );

    const auditLog = await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_LEAD_LIFECYCLE',
      targetType: 'leads',
      targetId: leadId,
      metadata: {
        lifecycleTier: finalTier,
        lifecycleGroup: finalGroup,
        reason: parsed.data.reason,
      },
    });

    return {
      leadId,
      lifecycleTier: finalTier,
      lifecycleGroup: finalGroup,
      tierUpdatedAt: toIsoOrNull(res.rows[0]?.updated_at) ?? new Date().toISOString(),
      auditLog,
    };
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
    const message = err instanceof Error ? err.message : '';
    if (code === 'P0002' || message.includes('NOT_FOUND')) {
      throw new LeadServiceError(404, 'NOT_FOUND', 'Không tìm thấy hồ sơ Lead.');
    }
    if (code === '22000' || message.includes('INVALID_ARGUMENT')) {
      throw new LeadServiceError(400, 'INVALID_ARGUMENT', 'Giá trị phân tầng hoặc nhóm vòng đời không hợp lệ.');
    }
    throw err;
  }
}

export async function revokeLeadMarketingConsent(
  leadId: string,
  input: unknown,
  actor: AdminUser,
): Promise<{
  leadId: string;
  marketingConsentStatus: 'revoked';
  marketingOptOutAt: string;
  auditLog: AdminAuditRecord;
}> {
  const parsed = RevokeLeadConsentSchema.safeParse(input);
  if (!parsed.success) {
    throw new LeadServiceError(
      400,
      'VALIDATION_FAILED',
      parsed.error.issues[0]?.message ?? 'Cần nhập lý do thu hồi Consent tiếp thị.',
    );
  }

  const pool = getAdminPool();
  try {
    const res = await pool.query<{ revoked_at: Date | string }>(
      `SELECT revoke_lead_marketing_consent($1, $2, $3) AS revoked_at`,
      [leadId, parsed.data.reason, actor.email],
    );
    const revokedAtIso = toIsoOrNull(res.rows[0]?.revoked_at) ?? new Date().toISOString();

    const auditLog = await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'REVOKE_LEAD_CONSENT',
      targetType: 'leads',
      targetId: leadId,
      metadata: {
        reason: parsed.data.reason,
        revokedAt: revokedAtIso,
      },
    });

    return {
      leadId,
      marketingConsentStatus: 'revoked',
      marketingOptOutAt: revokedAtIso,
      auditLog,
    };
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
    const message = err instanceof Error ? err.message : '';
    if (code === 'P0002' || message.includes('NOT_FOUND')) {
      throw new LeadServiceError(404, 'NOT_FOUND', 'Không tìm thấy hồ sơ Lead.');
    }
    throw err;
  }
}

export async function syncLeadToOneCenterCrm(
  leadId: string,
  actor: AdminUser,
): Promise<{
  crmSyncStatus: 'queued' | 'not_configured';
  crmConfigured: boolean;
  queuedOutboxId: string | null;
  detail: string;
  auditLog: AdminAuditRecord;
} | null> {
  const pool = getAdminPool();
  const liveRes = await pool.query<{
    id: string;
    learner_id: string;
    full_name: string;
    phone_verified_at?: Date | string | null;
    is_under_18: boolean;
    age_group: string;
    guardian_status: string | null;
    latest_career_consent: string | null;
    marketing_opt_out_at: Date | string | null;
  }>(
    `SELECT
       ld.id,
       ld.learner_id,
       lr.full_name,
       lr.phone_verified_at,
       lr.is_under_18,
       lr.age_group,
       g.verification_status AS guardian_status,
       ${CONSENT_ACTION_EXPR} AS latest_career_consent,
       ld.marketing_opt_out_at
     FROM leads ld
     JOIN v_staff_learners lr ON lr.id = ld.learner_id
     LEFT JOIN v_masked_guardians g ON g.learner_id = lr.id
     WHERE ld.id = $1`,
    [leadId],
  );

  const row = liveRes.rows[0];
  if (!row) {
    const env = getAdminEnv();
    if (env.runtimeStage !== 'production') {
      const demoCheck = await pool.query<{ id: string }>(
        `SELECT id FROM admin_demo_leads WHERE id = $1`,
        [leadId],
      );
      if (demoCheck.rows[0]) {
        throw new LeadServiceError(
          422,
          'DEMO_LEAD_READONLY',
          'Bản ghi Demo mẫu không được đồng bộ sang One Center CRM thật.',
        );
      }
    }
    return null;
  }

  const crmConfigured = isRealOneCenterCrmConfigured();
  const evalResult = evaluateLeadCrmAndCompliance({
    crmConfigured,
    phoneVerified: row.phone_verified_at === undefined ? true : Boolean(row.phone_verified_at),
    isUnder18: Boolean(row.is_under_18),
    ageGroup: row.age_group,
    rawGuardianStatus: row.guardian_status,
    latestCareerConsentAction: row.latest_career_consent,
    marketingOptOutAt: row.marketing_opt_out_at,
  });

  // Enforce Law 91/2025/QH15 consent, verified phone, and <18 guardian boundaries (E2E-11 & E2E-12).
  if (evalResult.crmBlockReason === 'phone_unverified') {
    throw new LeadServiceError(
      409,
      'CONSENT_OR_GUARDIAN_BLOCKED',
      'Học viên chưa hoàn tất xác thực SĐT (OTP); bị chặn đồng bộ CRM.',
    );
  }
  if (evalResult.crmBlockReason === 'under18_guardian_pending') {
    throw new LeadServiceError(
      409,
      'CONSENT_OR_GUARDIAN_BLOCKED',
      'Học viên dưới 18 tuổi chưa được xác nhận Phụ huynh (approved); bị chặn đồng bộ CRM.',
    );
  }
  if (evalResult.crmBlockReason === 'consent_missing_or_revoked') {
    throw new LeadServiceError(
      409,
      'CONSENT_OR_GUARDIAN_BLOCKED',
      'Học viên chưa cấp hoặc đã thu hồi Consent tiếp thị; bị chặn đồng bộ CRM.',
    );
  }

  // Never fabricate OC-DEMO-* or fake "delivered"/"synced" state while M09 One Center integration is unconfigured.
  let queuedOutboxId: string | null = null;
  const idempotencyKey = `lead-sync:${leadId}`;

  try {
    const outboxRes = await pool.query<{ enqueue_crm_event: string }>(
      `SELECT enqueue_crm_event('lead.sync_requested', $1::uuid, $2, $3::jsonb) AS enqueue_crm_event`,
      [leadId, idempotencyKey, JSON.stringify({ leadId, learnerId: row.learner_id })],
    );
    queuedOutboxId = outboxRes.rows[0]?.enqueue_crm_event ?? null;
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
    if (code === '23505') {
      const existingOutbox = await pool.query<{ id: string }>(
        `SELECT id FROM crm_outbox WHERE idempotency_key = $1 LIMIT 1`,
        [idempotencyKey],
      );
      queuedOutboxId = existingOutbox.rows[0]?.id ?? null;
    }
  }

  const auditLog = await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SYNC_LEAD_CRM',
    targetType: 'leads',
    targetId: leadId,
    metadata: {
      crm: 'One Center CRM',
      crmConfigured,
      status: queuedOutboxId ? 'queued' : 'not_configured',
      queuedOutboxId,
    },
  });

  return {
    crmSyncStatus: queuedOutboxId ? 'queued' : 'not_configured',
    crmConfigured,
    queuedOutboxId,
    detail: crmConfigured
      ? 'Đã đưa hồ sơ Lead hợp lệ vào hàng đợi đồng bộ One Center CRM.'
      : 'One Center CRM chưa cấu hình (M09 thuộc R2). Sự kiện hợp lệ đã ghi nhận vào hàng đợi chờ đồng bộ.',
    auditLog,
  };
}

export function getLeadRevealCapabilities(actor: AdminUser): { canViewDirect: boolean } {
  return {
    canViewDirect: getRoleCapabilities(actor.role).canViewFullPhoneDirectly,
  };
}
