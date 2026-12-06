import { z } from 'zod';

export const LIFECYCLE_GROUP_VALUES = [
  'seed_under18',
  'ausbildung_ready',
  'university_18b',
  'skilled_worker_18b',
  'general_referral',
  'unclassified',
] as const;

export const LifecycleGroupSchema = z.enum(LIFECYCLE_GROUP_VALUES);
export type LifecycleGroup = z.infer<typeof LifecycleGroupSchema>;

export const LIFECYCLE_TIER_VALUES = ['hot', 'warm', 'nurture'] as const;
export const LifecycleTierSchema = z.enum(LIFECYCLE_TIER_VALUES);
export type LifecycleTier = z.infer<typeof LifecycleTierSchema>;

export const LIFECYCLE_GROUP_LABELS: Record<LifecycleGroup, string> = {
  seed_under18: 'Ươm mầm <18t (THCS / Lớp 10–11)',
  ausbildung_ready: 'Ausbildung (Lớp 12 & 18–24t)',
  university_18b: 'Sinh viên ĐH (Lộ trình §18b)',
  skilled_worker_18b: 'Lao động có bằng cấp (>25–35t · §18b)',
  general_referral: 'Đại chúng / Gia đình (>35t · Đoàn tụ/Referral)',
  unclassified: 'Chưa xác định (Thiếu dữ liệu)',
};

export interface LifecycleGroupClassificationInput {
  ageGroup?: string | null;
  birthYear?: number | null;
  expectedGraduationYear?: number | null;
  referenceYear?: number;
}

/**
 * Pure deterministic classifier for the 5 Proposal v3.0 lifecycle cohorts.
 * Never guesses when age/cohort data is missing -> strictly returns `unclassified`.
 */
export function classifyLifecycleGroup(input: LifecycleGroupClassificationInput): LifecycleGroup {
  const refYear = input.referenceYear ?? new Date().getFullYear();
  const ageGroup = input.ageGroup ?? null;
  const birthYear = input.birthYear ?? null;

  const calculatedAge =
    typeof birthYear === 'number' &&
    Number.isInteger(birthYear) &&
    birthYear >= 1900 &&
    birthYear <= refYear
      ? refYear - birthYear
      : null;

  if (ageGroup === 'student_under18' || (calculatedAge !== null && calculatedAge < 18)) {
    return 'seed_under18';
  }

  // Strictly require concrete age when cohort cannot be determined without guessing.
  if (calculatedAge === null) {
    return 'unclassified';
  }

  if (calculatedAge > 35 || ageGroup === 'parent') {
    return 'general_referral';
  }

  if (ageGroup === 'university') {
    return 'university_18b';
  }

  if (calculatedAge >= 18 && calculatedAge <= 24) {
    return 'ausbildung_ready';
  }

  if (calculatedAge >= 25 && calculatedAge <= 35) {
    return 'skilled_worker_18b';
  }

  return 'unclassified';
}

export interface LeadTierClassificationInput {
  lifecycleGroup: LifecycleGroup;
  has1on1TestSignal?: boolean;
  examTimeline?: string | null;
  attemptsLast7DaysBelow60Count?: number;
  hasCompletedExam?: boolean;
  universityStudyYear?: number | null;
  explicitNurture?: boolean;
}

/**
 * Pure deterministic classifier for lead priority tiers (`hot` | `warm` | `nurture`).
 */
export function classifyLeadTier(input: LeadTierClassificationInput): LifecycleTier {
  const below60Count = input.attemptsLast7DaysBelow60Count ?? 0;

  if (input.has1on1TestSignal || input.examTimeline === '1m' || below60Count >= 3) {
    return 'hot';
  }

  if (
    input.explicitNurture ||
    input.lifecycleGroup === 'seed_under18' ||
    input.examTimeline === 'gt6m' ||
    (input.lifecycleGroup === 'university_18b' && input.universityStudyYear === 1)
  ) {
    return 'nurture';
  }

  if (
    input.hasCompletedExam ||
    input.lifecycleGroup === 'ausbildung_ready' ||
    input.lifecycleGroup === 'skilled_worker_18b'
  ) {
    return 'warm';
  }

  return 'warm';
}

export const UpdateLeadLifecycleSchema = z
  .object({
    lifecycleTier: LifecycleTierSchema,
    lifecycleGroup: LifecycleGroupSchema.optional(),
    reason: z.string().trim().min(3, 'Vui lòng nhập lý do điều chỉnh tối thiểu 3 ký tự.').max(500),
  })
  .strict();

export const RevokeLeadConsentSchema = z
  .object({
    reason: z.string().trim().min(3, 'Vui lòng nhập lý do thu hồi consent.').max(500),
  })
  .strict();

export type UpdateLeadLifecycleInput = z.infer<typeof UpdateLeadLifecycleSchema>;
export type RevokeLeadConsentInput = z.infer<typeof RevokeLeadConsentSchema>;
