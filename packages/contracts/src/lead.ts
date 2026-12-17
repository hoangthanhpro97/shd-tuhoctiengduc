import { z } from 'zod';

export const VietnamesePhoneNumberSchema = z
  .string()
  .regex(/^(03|05|07|08|09)\d{8}$/, 'Phone number must be a valid 10-digit Vietnamese mobile number');

const OptionalVietnamesePhoneNumberSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  VietnamesePhoneNumberSchema.optional(),
);

export const AgeGroupSchema = z.enum(['student_under18', 'university', 'worker', 'parent']);

export const MIN_ADULT_AGE = 18;

export function getLearnerAgeAtYear(
  birthYear: number,
  referenceYear: number = new Date().getFullYear(),
): number {
  return referenceYear - birthYear;
}

export const ATTRIBUTION_CHANNEL_GROUPS = [
  'organic_seo',
  'organic_geo',
  'paid_ads',
  'social_organic',
  'referral',
  'direct',
] as const;

export type AttributionChannelGroup = (typeof ATTRIBUTION_CHANNEL_GROUPS)[number];

export const ATTRIBUTION_DEVICE_TYPES = ['mobile', 'desktop', 'tablet'] as const;

export type AttributionDeviceType = (typeof ATTRIBUTION_DEVICE_TYPES)[number];

export const AttributionChannelGroupSchema = z.enum(ATTRIBUTION_CHANNEL_GROUPS);
export const AttributionDeviceTypeSchema = z.enum(ATTRIBUTION_DEVICE_TYPES);

export const AttributionSnapshotSchema = z
  .object({
    firstUtmSource: z.string().trim().max(128).nullable().optional(),
    firstUtmMedium: z.string().trim().max(128).nullable().optional(),
    firstUtmCampaign: z.string().trim().max(128).nullable().optional(),
    firstUtmContent: z.string().trim().max(128).nullable().optional(),
    firstLandingPage: z.string().trim().max(255).nullable().optional(),
    lastUtmSource: z.string().trim().max(128).nullable().optional(),
    lastUtmMedium: z.string().trim().max(128).nullable().optional(),
    lastUtmCampaign: z.string().trim().max(128).nullable().optional(),
    triggerContentSlug: z.string().trim().max(128).nullable().optional(),
    channelGroup: AttributionChannelGroupSchema.optional(),
    deviceType: AttributionDeviceTypeSchema.nullable().optional(),
  })
  .strict();

export type AttributionSnapshot = z.infer<typeof AttributionSnapshotSchema>;

export const UnlockResultPayloadSchema = z
  .object({
    fullName: z.string().trim().min(1),
    phoneNumber: VietnamesePhoneNumberSchema,
    birthYear: z.number().int().min(1900).max(new Date().getFullYear()),
    ageGroup: AgeGroupSchema,
    learningTarget: z.string().trim().min(1),
    parentPhoneNumber: OptionalVietnamesePhoneNumberSchema,
    expectedGraduationYear: z.number().int().min(1980).max(2100).optional(),
    hasRelativesInGermany: z.boolean().optional(),
    attribution: AttributionSnapshotSchema.optional(),
  })
  .strict()
  .superRefine((payload, context) => {
    const calculatedAge = getLearnerAgeAtYear(payload.birthYear);
    if (calculatedAge < MIN_ADULT_AGE && payload.ageGroup !== 'student_under18') {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ageGroup'],
        message: 'Learners under 18 based on birthYear must use student_under18 ageGroup',
      });
    }
    if ((calculatedAge < MIN_ADULT_AGE || payload.ageGroup === 'student_under18') && !payload.parentPhoneNumber) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['parentPhoneNumber'],
        message: 'parentPhoneNumber is required for learners under 18',
      });
    }
  });

export const GranularConsentSchema = z
  .object({
    consentShdEducation: z.literal(true),
    consentShdCareer: z.boolean().default(false),
  })
  .strict();

export const LeadGatePayloadSchema = UnlockResultPayloadSchema.and(GranularConsentSchema);

export const IssueOtpPayloadSchema = z
  .object({
    phoneNumber: VietnamesePhoneNumberSchema,
    channel: z.enum(['sms', 'zalo_zns']).default('sms'),
  })
  .strict();

export const IssueOtpResponseSchema = z
  .object({
    challengeId: z.string().uuid(),
    maskedPhoneNumber: z.string().min(1),
    expiresAt: z.string().datetime(),
  })
  .strict();

export const VerifyOtpPayloadSchema = z
  .object({
    challengeId: z.string().uuid(),
    code: z.string().regex(/^\d{6}$/u),
    consentShdEducation: z.boolean().default(false),
    consentShdCareer: z.boolean().default(false),
  })
  .strict();

export const UnlockResponseSchema = z
  .object({
    unlocked: z.literal(true),
    review: z.unknown(),
  })
  .strict();

export type VietnamesePhoneNumber = z.infer<typeof VietnamesePhoneNumberSchema>;
export type AgeGroup = z.infer<typeof AgeGroupSchema>;
export type UnlockResultPayload = z.infer<typeof UnlockResultPayloadSchema>;
export type GranularConsent = z.infer<typeof GranularConsentSchema>;
export type LeadGatePayload = z.infer<typeof LeadGatePayloadSchema>;
export type IssueOtpPayload = z.infer<typeof IssueOtpPayloadSchema>;
export type IssueOtpResponse = z.infer<typeof IssueOtpResponseSchema>;
export type VerifyOtpPayload = z.infer<typeof VerifyOtpPayloadSchema>;
export type UnlockResponse = z.infer<typeof UnlockResponseSchema>;
