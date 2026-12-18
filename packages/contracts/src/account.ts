import { z } from 'zod';

export const ACCOUNT_CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2'] as const;
export const AccountCefrLevelSchema = z.enum(ACCOUNT_CEFR_LEVELS);
export type AccountCefrLevel = z.infer<typeof AccountCefrLevelSchema>;

export const ACCOUNT_LEARNING_GOAL_CODES = [
  'ausbildung',
  'career_18b',
  'certificate',
  'intensive',
] as const;
export const AccountLearningGoalCodeSchema = z.enum(ACCOUNT_LEARNING_GOAL_CODES);
export type AccountLearningGoalCode = z.infer<typeof AccountLearningGoalCodeSchema>;

export const ACCOUNT_EXAM_STANDARD_CODES = ['oesd', 'goethe', 'telc'] as const;
export const AccountExamStandardCodeSchema = z.enum(ACCOUNT_EXAM_STANDARD_CODES);
export type AccountExamStandardCode = z.infer<typeof AccountExamStandardCodeSchema>;

export const AccountGoalSnapshotSchema = z
  .object({
    currentLevelCode: AccountCefrLevelSchema.nullable(),
    targetLevelCode: AccountCefrLevelSchema.nullable(),
    learningGoalCode: AccountLearningGoalCodeSchema.nullable(),
    learningGoalName: z.string().nullable().optional(),
    preferredExamStandardCode: AccountExamStandardCodeSchema.nullable(),
    expectedExamDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).nullable(),
    goalUpdatedAt: z.string().nullable(),
  })
  .strict();

export type AccountGoalSnapshot = z.infer<typeof AccountGoalSnapshotSchema>;

export function isValidAccountExamDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d || y < 2020 || y > 2040) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

export const UpdateAccountGoalPayloadSchema = z
  .object({
    currentLevelCode: AccountCefrLevelSchema.nullable().optional(),
    targetLevelCode: AccountCefrLevelSchema.nullable().optional(),
    learningGoalCode: AccountLearningGoalCodeSchema.nullable().optional(),
    preferredExamStandardCode: AccountExamStandardCodeSchema.nullable().optional(),
    expectedExamDate: z
      .string()
      .trim()
      .refine(isValidAccountExamDateString, 'Ngày dự kiến thi không hợp lệ (YYYY-MM-DD, 2020–2040).')
      .nullable()
      .optional(),
  })
  .strict();

export type UpdateAccountGoalPayload = z.infer<typeof UpdateAccountGoalPayloadSchema>;

export const RevokeCareerConsentPayloadSchema = z
  .object({
    action: z.literal('revoke_career_consent').default('revoke_career_consent'),
    reason: z
      .string()
      .trim()
      .min(3, 'Vui lòng nhập lý do tối thiểu 3 ký tự.')
      .max(500)
      .optional(),
  })
  .strict();

export type RevokeCareerConsentPayload = z.infer<typeof RevokeCareerConsentPayloadSchema>;

export const GiftCodeRedemptionItemSchema = z
  .object({
    id: z.string().uuid(),
    giftCode: z.string().min(1),
    description: z.string(),
    daysGranted: z.number().int().positive(),
    status: z.enum(['active', 'expired', 'revoked']),
    redeemedAt: z.string(),
    expiresAt: z.string(),
  })
  .strict();

export type GiftCodeRedemptionItem = z.infer<typeof GiftCodeRedemptionItemSchema>;

export const ActiveGiftPassSchema = z
  .object({
    redemptionId: z.string().uuid(),
    giftCode: z.string().min(1),
    description: z.string(),
    daysGranted: z.number().int().positive(),
    redeemedAt: z.string(),
    expiresAt: z.string(),
    daysRemaining: z.number().int().positive(),
  })
  .strict();

export type ActiveGiftPass = z.infer<typeof ActiveGiftPassSchema>;

export const AccountConsentItemSchema = z
  .object({
    purposeCode: z.string().min(1),
    purposeName: z.string().min(1),
    isMandatory: z.boolean(),
    versionNumber: z.number().int().positive().nullable(),
    legalContent: z.string().nullable(),
    recipientEntities: z.string().nullable(),
    status: z.enum(['granted', 'revoked', 'not_recorded']),
    recordedAt: z.string().nullable(),
    captureMethod: z.string().nullable(),
  })
  .strict();

export type AccountConsentItem = z.infer<typeof AccountConsentItemSchema>;

export const AccountIdentitySchema = z
  .object({
    fullNameMasked: z.string().min(1),
    emailMasked: z.string().nullable(),
    phoneMasked: z.string().nullable(),
    phoneVerified: z.boolean(),
    ageGroup: z.enum(['student_under18', 'university', 'worker', 'parent']),
    isUnder18: z.boolean(),
  })
  .strict();

export type AccountIdentity = z.infer<typeof AccountIdentitySchema>;

export const AccountGuardianStatusSchema = z
  .object({
    required: z.boolean(),
    relationship: z.string(),
    verificationStatus: z.enum(['pending', 'approved', 'rejected', 'expired']),
    requestedAt: z.string().nullable(),
    verifiedAt: z.string().nullable(),
  })
  .strict();

export type AccountGuardianStatus = z.infer<typeof AccountGuardianStatusSchema>;
