import 'server-only';
import type { getAdminPool } from './db';

export type AdminQueryExecutor = Pick<ReturnType<typeof getAdminPool>, 'query'>;

export type LeadGuardianStatus = 'not_required' | 'pending' | 'approved' | 'rejected' | 'expired';
export type LeadConsentStatus = 'granted' | 'revoked' | 'not_granted';
export type LeadCrmStatus = 'not_configured' | 'pending' | 'queued' | 'delivered' | 'failed';
export type CrmBlockReason =
  | 'phone_unverified'
  | 'under18_guardian_pending'
  | 'consent_missing_or_revoked'
  | null;

export const CRM_NOT_CONFIGURED_REASON = 'Chưa kết nối CRM thật';

/**
 * Checks whether real One Center CRM integration is configured.
 * Placeholder/blank values always evaluate to false to prevent synthetic synced metrics.
 */
export function isRealOneCenterCrmConfigured(): boolean {
  const url = process.env.ONE_CENTER_CRM_WEBHOOK_URL?.trim() ?? '';
  if (!url) return false;
  if (!/^https?:\/\//i.test(url)) return false;
  if (/placeholder|example\.invalid|mock/i.test(url)) return false;
  return true;
}

export function isSimulatedDemoCrmId(crmStudentId: string | null | undefined): boolean {
  if (!crmStudentId) return true;
  return crmStudentId.trim().startsWith('OC-DEMO-');
}

export function normalizeGuardianStatus(input: {
  isUnder18: boolean;
  ageGroup?: string | null;
  rawGuardianStatus?: string | null;
}): { isUnder18: boolean; guardianStatus: LeadGuardianStatus } {
  const isUnder18 = Boolean(input.isUnder18) || input.ageGroup === 'student_under18';
  if (!isUnder18) {
    return { isUnder18: false, guardianStatus: 'not_required' };
  }
  const raw = input.rawGuardianStatus;
  if (raw === 'approved' || raw === 'pending' || raw === 'rejected' || raw === 'expired') {
    return { isUnder18: true, guardianStatus: raw };
  }
  return { isUnder18: true, guardianStatus: 'pending' };
}

export function resolveConsentActionStatus(input: {
  latestAction?: string | null;
  marketingOptOutAt?: Date | string | null;
  respectOptOut: boolean;
}): LeadConsentStatus {
  if (input.respectOptOut && input.marketingOptOutAt) {
    return 'revoked';
  }
  if (input.latestAction === 'revoked') {
    return 'revoked';
  }
  if (input.latestAction === 'granted') {
    return 'granted';
  }
  return 'not_granted';
}

export interface LeadCrmEvaluationInput {
  crmConfigured: boolean;
  phoneVerified: boolean;
  isUnder18: boolean;
  ageGroup?: string | null;
  rawGuardianStatus?: string | null;
  latestEducationConsentAction?: string | null;
  latestCareerConsentAction?: string | null;
  marketingOptOutAt?: Date | string | null;
  crmStudentId?: string | null;
  crmSyncedAt?: Date | string | null;
  latestOutboxStatus?: string | null;
  hasDeliveredOutbox?: boolean;
}

export interface LeadCrmEvaluationResult {
  isUnder18: boolean;
  guardianStatus: LeadGuardianStatus;
  educationConsentStatus: LeadConsentStatus;
  marketingConsentStatus: LeadConsentStatus;
  guardianVerifiedOrAdult: boolean;
  crmEligible: boolean;
  crmBlockReason: CrmBlockReason;
  crmConfirmed: boolean;
  crmSyncStatus: LeadCrmStatus;
  crmSyncedAtIso: string | null;
}

/**
 * Unified Q01/Q02 business rule shared between M01 (Dashboard) and M08 (Leads).
 * - Never substitutes `shd_education` for `shd_career`.
 * - Ignores historical simulated `OC-DEMO-*` rows in `crm_links`.
 * - Requires both `crmConfigured`, real `crm_links`, and confirmed `crm_outbox.status = 'delivered'` for `delivered`.
 */
export function evaluateLeadCrmAndCompliance(input: LeadCrmEvaluationInput): LeadCrmEvaluationResult {
  const { isUnder18, guardianStatus } = normalizeGuardianStatus({
    isUnder18: input.isUnder18,
    ageGroup: input.ageGroup,
    rawGuardianStatus: input.rawGuardianStatus,
  });

  const educationConsentStatus = resolveConsentActionStatus({
    latestAction: input.latestEducationConsentAction,
    marketingOptOutAt: null,
    respectOptOut: false,
  });

  const marketingConsentStatus = resolveConsentActionStatus({
    latestAction: input.latestCareerConsentAction,
    marketingOptOutAt: input.marketingOptOutAt,
    respectOptOut: true,
  });

  const guardianVerifiedOrAdult = !isUnder18 || guardianStatus === 'approved';

  let crmBlockReason: CrmBlockReason = null;
  if (!input.phoneVerified) {
    crmBlockReason = 'phone_unverified';
  } else if (!guardianVerifiedOrAdult) {
    crmBlockReason = 'under18_guardian_pending';
  } else if (marketingConsentStatus !== 'granted') {
    crmBlockReason = 'consent_missing_or_revoked';
  }

  const crmEligible = crmBlockReason === null;

  const hasRealCrmLink =
    Boolean(input.crmSyncedAt) &&
    Boolean(input.crmStudentId) &&
    !isSimulatedDemoCrmId(input.crmStudentId);

  const hasDeliveredOutbox =
    Boolean(input.hasDeliveredOutbox) || input.latestOutboxStatus === 'delivered';

  const crmConfirmed = input.crmConfigured && hasRealCrmLink && hasDeliveredOutbox;

  let crmSyncStatus: LeadCrmStatus;
  if (crmConfirmed) {
    crmSyncStatus = 'delivered';
  } else if (input.latestOutboxStatus === 'failed' || input.latestOutboxStatus === 'dead_letter') {
    crmSyncStatus = 'failed';
  } else if (input.latestOutboxStatus === 'pending' || input.latestOutboxStatus === 'processing') {
    crmSyncStatus = 'queued';
  } else if (!input.crmConfigured) {
    crmSyncStatus = 'not_configured';
  } else {
    crmSyncStatus = 'pending';
  }

  let crmSyncedAtIso: string | null = null;
  if (crmConfirmed && input.crmSyncedAt) {
    const parsed = new Date(input.crmSyncedAt);
    crmSyncedAtIso = Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  return {
    isUnder18,
    guardianStatus,
    educationConsentStatus,
    marketingConsentStatus,
    guardianVerifiedOrAdult,
    crmEligible,
    crmBlockReason,
    crmConfirmed,
    crmSyncStatus,
    crmSyncedAtIso,
  };
}

export function buildLatestConsentSubquery(
  learnerIdExpr: string,
  purposeCode: 'shd_education' | 'shd_career',
): string {
  return `(
    SELECT mc.action
    FROM v_masked_consents mc
    JOIN consent_texts ct ON ct.id = mc.consent_text_id
    JOIN consent_purposes cp ON cp.id = ct.purpose_id
    WHERE mc.learner_id = ${learnerIdExpr} AND cp.code = '${purposeCode}'
    ORDER BY mc.recorded_at DESC, mc.id DESC
    LIMIT 1
  )`;
}

export function buildActiveCareerConsentSql(leadAlias: string, learnerAlias: string): string {
  return `(${leadAlias}.marketing_opt_out_at IS NULL AND COALESCE(${buildLatestConsentSubquery(`${learnerAlias}.id`, 'shd_career')}, 'not_granted') = 'granted')`;
}

export function buildActiveEducationConsentSql(learnerAlias: string): string {
  return `(COALESCE(${buildLatestConsentSubquery(`${learnerAlias}.id`, 'shd_education')}, 'not_granted') = 'granted')`;
}

export function buildGuardianVerifiedOrAdultSql(learnerAlias: string, guardianAlias: string): string {
  return `(NOT (COALESCE(${learnerAlias}.is_under_18, false) = true OR ${learnerAlias}.age_group = 'student_under18') OR COALESCE(${guardianAlias}.verification_status, 'pending') = 'approved')`;
}

export function buildCrmEligibleSql(
  leadAlias: string,
  learnerAlias: string,
  guardianAlias: string,
): string {
  return `(${learnerAlias}.phone_verified_at IS NOT NULL AND ${buildActiveCareerConsentSql(leadAlias, learnerAlias)} AND ${buildGuardianVerifiedOrAdultSql(learnerAlias, guardianAlias)})`;
}

export function buildLatestOutboxStatusSubquery(leadAlias: string, learnerAlias: string): string {
  return `(
    SELECT co.status
    FROM crm_outbox co
    WHERE co.aggregate_id = ${leadAlias}.id OR co.aggregate_id = ${learnerAlias}.id
    ORDER BY co.created_at DESC, co.id DESC
    LIMIT 1
  )`;
}

export function buildConfirmedRealCrmDeliverySql(
  leadAlias: string,
  learnerAlias: string,
  crmLinkAlias: string,
): string {
  return `(
    ${crmLinkAlias}.synced_at IS NOT NULL
    AND ${crmLinkAlias}.one_center_student_id IS NOT NULL
    AND ${crmLinkAlias}.one_center_student_id NOT LIKE 'OC-DEMO-%'
    AND EXISTS (
      SELECT 1
      FROM crm_outbox co_del
      WHERE (co_del.aggregate_id = ${leadAlias}.id OR co_del.aggregate_id = ${learnerAlias}.id)
        AND co_del.status = 'delivered'
    )
  )`;
}
