import { z } from 'zod';

export const CLIENT_ALLOWED_EVENT_NAMES = [
  'lesson_started',
  'lesson_completed',
  'diktat_completed',
  'audio_played',
  'explanation_viewed',
  'learning_session_ended',
  'cta_clicked',
  'page_feature_opened',
] as const;

export const SERVER_ALLOWED_EVENT_NAMES = [
  'exam_started',
  'exam_submitted',
  ...CLIENT_ALLOWED_EVENT_NAMES,
] as const;

export type ClientLearningEventName = (typeof CLIENT_ALLOWED_EVENT_NAMES)[number];
export type ServerLearningEventName = (typeof SERVER_ALLOWED_EVENT_NAMES)[number];

export type LearningEventOrigin = 'production' | 'demo' | 'test';

export const MAX_EVENT_PAYLOAD_BYTES = 2048;

const FORBIDDEN_NORMALIZED_KEYS = new Set([
  'phone',
  'phonenumber',
  'email',
  'fullname',
  'name',
  'firstname',
  'lastname',
  'otp',
  'otpcode',
  'birthyear',
  'guardianphone',
  'guardianname',
  'ip',
  'ipaddress',
  'useragent',
  'answerkey',
  'answerkeys',
  'correctoption',
  'correctanswer',
  'selectedoption',
  'selectedtext',
  'transcriptanswer',
  'servergradingkeys',
  'password',
  'token',
  'secret',
]);

const EMAIL_VALUE_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu;
const PHONE_VALUE_REGEX = /(?:\+?84|0)[35789]\d{8,9}/u;

export function findForbiddenPayloadViolation(
  value: unknown,
  path = 'payload',
  depth = 0,
): string | null {
  if (depth > 5) return 'PAYLOAD_TOO_DEEP';
  if (value === null || value === undefined) return null;

  if (typeof value === 'string') {
    if (EMAIL_VALUE_REGEX.test(value)) return `${path}:email_pattern_forbidden`;
    if (PHONE_VALUE_REGEX.test(value)) return `${path}:phone_pattern_forbidden`;
    return null;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = findForbiddenPayloadViolation(value[i], `${path}[${i}]`, depth + 1);
      if (hit) return hit;
    }
    return null;
  }

  if (typeof value === 'object') {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (FORBIDDEN_NORMALIZED_KEYS.has(normalizedKey)) {
        return `${path}.${key}`;
      }
      const nestedHit = findForbiddenPayloadViolation(nested, `${path}.${key}`, depth + 1);
      if (nestedHit) return nestedHit;
    }
  }

  return null;
}

const SafeShortSlug = z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9._:/-]+$/u);
const SafeCodeString = z.string().trim().min(1).max(32).regex(/^[a-zA-Z0-9._-]+$/u);
const SafeTrackingId = z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9._:-]+$/u);
const SafeAttributionString = z.string().trim().min(1).max(128);
const SafePathString = z.string().trim().min(1).max(255);

export const LearningEventPayloadSchema = z
  .object({
    eventId: SafeTrackingId.optional(),
    sessionId: SafeTrackingId.optional(),
    lessonRunId: SafeTrackingId.optional(),
    module: z.string().trim().min(1).max(64).default('learning_hub'),
    lessonType: SafeCodeString.optional(),
    skill: SafeCodeString.optional(),
    slug: SafeShortSlug.optional(),
    examSlug: SafeShortSlug.optional(),
    lessonSlug: SafeShortSlug.optional(),
    levelCode: SafeCodeString.optional(),
    standardCode: SafeCodeString.optional(),
    mode: SafeCodeString.optional(),
    sectionFilter: SafeCodeString.optional(),
    pathGroup: z.string().trim().min(1).max(64).optional(),
    campaignKey: z.string().trim().min(1).max(64).optional(),
    trackingEvent: z.string().trim().min(1).max(64).optional(),
    targetPath: z.string().trim().min(1).max(160).optional(),
    slot: z.string().trim().min(1).max(48).optional(),
    contextMode: z.string().trim().min(1).max(48).optional(),
    deviceClass: z.enum(['desktop', 'tablet', 'mobile']).optional(),
    deviceType: z.enum(['desktop', 'tablet', 'mobile']).nullable().optional(),
    pagePath: SafePathString.nullable().optional(),
    firstUtmSource: SafeAttributionString.nullable().optional(),
    firstUtmMedium: SafeAttributionString.nullable().optional(),
    firstUtmCampaign: SafeAttributionString.nullable().optional(),
    firstUtmContent: SafeAttributionString.nullable().optional(),
    firstLandingPage: SafePathString.nullable().optional(),
    lastUtmSource: SafeAttributionString.nullable().optional(),
    lastUtmMedium: SafeAttributionString.nullable().optional(),
    lastUtmCampaign: SafeAttributionString.nullable().optional(),
    triggerContentSlug: SafeAttributionString.nullable().optional(),
    channelGroup: z
      .enum(['organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct'])
      .optional(),
    durationSec: z.number().finite().min(0).max(86400).optional(),
    activeDurationSeconds: z.number().finite().min(0).max(86400).optional(),
    active_duration_seconds: z.number().finite().min(0).max(86400).optional(),
    replayCount: z.number().int().min(0).max(1000).optional(),
    answeredCount: z.number().int().min(0).max(500).optional(),
    flaggedCount: z.number().int().min(0).max(500).optional(),
    completedCheck: z.boolean().optional(),
  })
  .strict();

export const ClientEventRequestSchema = z
  .object({
    eventName: z.enum(CLIENT_ALLOWED_EVENT_NAMES),
    attemptId: z.string().uuid().optional(),
    payload: LearningEventPayloadSchema.default({ module: 'learning_hub' }),
  })
  .strict();

export type ClientEventRequestInput = z.infer<typeof ClientEventRequestSchema>;

export function sanitizeStoredEventPayload(input: {
  payload: z.infer<typeof LearningEventPayloadSchema>;
  dataOrigin: LearningEventOrigin;
}): Record<string, unknown> {
  const { payload, dataOrigin } = input;
  const resolvedDuration =
    payload.durationSec ?? payload.activeDurationSeconds ?? payload.active_duration_seconds;
  const normalizedDuration =
    typeof resolvedDuration === 'number' && Number.isFinite(resolvedDuration)
      ? Math.max(0, Math.min(86400, Math.round(resolvedDuration)))
      : undefined;

  const resolvedSlug = payload.examSlug ?? payload.lessonSlug ?? payload.slug;

  const stored: Record<string, unknown> = {
    module: payload.module,
    data_origin: dataOrigin,
  };

  if (payload.eventId) stored.eventId = payload.eventId;
  if (payload.sessionId) stored.sessionId = payload.sessionId;
  if (payload.lessonRunId) stored.lessonRunId = payload.lessonRunId;
  if (payload.lessonType) stored.lessonType = payload.lessonType;
  if (payload.skill) stored.skill = payload.skill;
  if (resolvedSlug) stored.slug = resolvedSlug;
  if (payload.examSlug) stored.examSlug = payload.examSlug;
  if (payload.levelCode) stored.levelCode = payload.levelCode;
  if (payload.standardCode) stored.standardCode = payload.standardCode;
  if (payload.mode) stored.mode = payload.mode;
  if (payload.sectionFilter) stored.sectionFilter = payload.sectionFilter;
  if (payload.pathGroup) stored.pathGroup = payload.pathGroup;
  if (payload.campaignKey) stored.campaignKey = payload.campaignKey;
  if (payload.trackingEvent) stored.trackingEvent = payload.trackingEvent;
  if (payload.targetPath) stored.targetPath = payload.targetPath;
  if (payload.slot) stored.slot = payload.slot;
  if (payload.contextMode) stored.contextMode = payload.contextMode;
  if (payload.deviceClass) stored.deviceClass = payload.deviceClass;
  if (payload.deviceType) stored.deviceType = payload.deviceType;
  if (payload.pagePath) stored.pagePath = payload.pagePath;
  if (payload.firstUtmSource) stored.firstUtmSource = payload.firstUtmSource;
  if (payload.firstUtmMedium) stored.firstUtmMedium = payload.firstUtmMedium;
  if (payload.firstUtmCampaign) stored.firstUtmCampaign = payload.firstUtmCampaign;
  if (payload.firstUtmContent) stored.firstUtmContent = payload.firstUtmContent;
  if (payload.firstLandingPage) stored.firstLandingPage = payload.firstLandingPage;
  if (payload.lastUtmSource) stored.lastUtmSource = payload.lastUtmSource;
  if (payload.lastUtmMedium) stored.lastUtmMedium = payload.lastUtmMedium;
  if (payload.lastUtmCampaign) stored.lastUtmCampaign = payload.lastUtmCampaign;
  if (payload.triggerContentSlug) stored.triggerContentSlug = payload.triggerContentSlug;
  if (payload.channelGroup) stored.channelGroup = payload.channelGroup;
  if (normalizedDuration !== undefined) stored.durationSec = normalizedDuration;
  if (payload.replayCount !== undefined) stored.replayCount = payload.replayCount;
  if (payload.answeredCount !== undefined) stored.answeredCount = payload.answeredCount;
  if (payload.flaggedCount !== undefined) stored.flaggedCount = payload.flaggedCount;
  if (payload.completedCheck !== undefined) stored.completedCheck = payload.completedCheck;

  return stored;
}
