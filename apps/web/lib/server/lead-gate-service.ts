import 'server-only';
import {
  detectDeviceTypeFromUserAgent,
  normalizeChannelGroup,
  parseAttributionCookieHeader,
  sanitizeAttributionSnapshot,
} from '../attribution-shared';
import { resolveLearningEventOrigin } from './learning-events-service';
import {
  getLearnerAgeAtYear,
  GranularConsentSchema,
  IssueOtpPayloadSchema,
  LeadGatePayloadSchema,
  MIN_ADULT_AGE,
  VerifyOtpPayloadSchema,
} from '@shd/contracts';
import { encryptPhoneEnvelope, hmacPhoneNumber } from '@shd/db';
import { getAppPool } from './db';
import { getServerEnv } from './env';

function hashPhone(phone: string): string {
  return hmacPhoneNumber(phone);
}

function maskPhone(phone: string): string {
  return `${phone.slice(0, 3)}****${phone.slice(-3)}`;
}

export async function createLeadGate(
  tokenHash: string,
  attemptId: string,
  input: unknown,
  serverContext?: {
    cookieHeader?: string | null;
    userAgent?: string | null;
  },
) {
  const payload = LeadGatePayloadSchema.parse(input);
  const age = getLearnerAgeAtYear(payload.birthYear);
  const isUnder18 = age < MIN_ADULT_AGE || payload.ageGroup === 'student_under18';
  const resolvedAgeGroup = isUnder18 ? 'student_under18' : payload.ageGroup;
  const encryptedPhone = encryptPhoneEnvelope(payload.phoneNumber);
  const hashedPhone = hashPhone(payload.phoneNumber);
  const learner = await getAppPool().query<{ create_learner: string }>(
    `SELECT create_learner($1, $2, $3, NULL, $4, $5, $6) AS create_learner`,
    [tokenHash, payload.fullName, payload.phoneNumber, resolvedAgeGroup, encryptedPhone, hashedPhone],
  );
  const learnerId = learner.rows[0]?.create_learner;
  if (!learnerId) throw new Error('Unable to create learner');
  await getAppPool().query(`SELECT attach_learner_to_attempt($1, $2, $3)`, [tokenHash, attemptId, learnerId]);
  const leadUpsertResult = await getAppPool().query<{ upsert_learner_lead: string }>(
    `SELECT upsert_learner_lead($1, $2, $3, $4, $5, $6, $7) AS upsert_learner_lead`,
    [
      tokenHash,
      attemptId,
      learnerId,
      payload.learningTarget,
      payload.birthYear,
      payload.expectedGraduationYear ?? null,
      payload.hasRelativesInGermany ?? null,
    ],
  );
  const leadId = leadUpsertResult.rows[0]?.upsert_learner_lead;
  if (leadId) {
    const cookieAttribution = parseAttributionCookieHeader(serverContext?.cookieHeader);
    const bodyAttribution = sanitizeAttributionSnapshot(payload.attribution);
    const uaDevice = serverContext?.userAgent ? detectDeviceTypeFromUserAgent(serverContext.userAgent) : undefined;
    const mergedAttribution = sanitizeAttributionSnapshot({
      firstUtmSource: bodyAttribution.firstUtmSource ?? cookieAttribution.firstUtmSource ?? null,
      firstUtmMedium: bodyAttribution.firstUtmMedium ?? cookieAttribution.firstUtmMedium ?? null,
      firstUtmCampaign: bodyAttribution.firstUtmCampaign ?? cookieAttribution.firstUtmCampaign ?? null,
      firstUtmContent: bodyAttribution.firstUtmContent ?? cookieAttribution.firstUtmContent ?? null,
      firstLandingPage: bodyAttribution.firstLandingPage ?? cookieAttribution.firstLandingPage ?? null,
      lastUtmSource: bodyAttribution.lastUtmSource ?? cookieAttribution.lastUtmSource ?? null,
      lastUtmMedium: bodyAttribution.lastUtmMedium ?? cookieAttribution.lastUtmMedium ?? null,
      lastUtmCampaign: bodyAttribution.lastUtmCampaign ?? cookieAttribution.lastUtmCampaign ?? null,
      triggerContentSlug: bodyAttribution.triggerContentSlug ?? cookieAttribution.triggerContentSlug ?? null,
      channelGroup: normalizeChannelGroup(
        bodyAttribution.channelGroup ?? cookieAttribution.channelGroup ?? 'direct'
      ),
      deviceType: bodyAttribution.deviceType ?? cookieAttribution.deviceType ?? uaDevice ?? null,
    });
    const dataOrigin = resolveLearningEventOrigin();
    try {
      await getAppPool().query(
        `SELECT record_lead_attribution($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          tokenHash,
          leadId,
          dataOrigin,
          mergedAttribution.firstUtmSource ?? null,
          mergedAttribution.firstUtmMedium ?? null,
          mergedAttribution.firstUtmCampaign ?? null,
          mergedAttribution.firstUtmContent ?? null,
          mergedAttribution.firstLandingPage ?? null,
          mergedAttribution.lastUtmSource ?? null,
          mergedAttribution.lastUtmMedium ?? null,
          mergedAttribution.lastUtmCampaign ?? null,
          mergedAttribution.triggerContentSlug ?? null,
          mergedAttribution.channelGroup ?? 'direct',
          mergedAttribution.deviceType ?? null,
        ],
      );
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== '42883' && code !== '42703') {
        throw error;
      }
    }
  }
  if (isUnder18 && payload.parentPhoneNumber) {
    await getAppPool().query(
      `SELECT create_guardian($1, $2, $3, $4, 'parent')`,
      [tokenHash, learnerId, hashPhone(payload.parentPhoneNumber), encryptPhoneEnvelope(payload.parentPhoneNumber)],
    );
  }
  const otpInput = IssueOtpPayloadSchema.parse({ phoneNumber: payload.phoneNumber, channel: 'sms' });
  const challenge = await getAppPool().query<{ issue_otp: { challenge_id: string; otp_code: string } }>(
    `SELECT issue_otp($1, $2, $3, $4, $5) AS issue_otp`,
    [tokenHash, attemptId, otpInput.phoneNumber, otpInput.channel, hashedPhone],
  );
  const value = challenge.rows[0]?.issue_otp;
  if (!value) throw new Error('Unable to issue OTP');
  if (getServerEnv().OTP_PROVIDER === 'mock') console.info(`mock OTP issued for challenge ${value.challenge_id}: ${value.otp_code}`);
  return {
    challengeId: value.challenge_id,
    maskedPhoneNumber: maskPhone(payload.phoneNumber),
    expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    guardianVerificationRequired: isUnder18,
    guardianVerificationStatus: isUnder18 ? 'pending' : 'not_required',
    marketingOptInRecorded: isUnder18 ? false : payload.consentShdCareer,
  };
}

export async function verifyOtp(tokenHash: string, input: unknown) {
  const payload = VerifyOtpPayloadSchema.parse(input);
  const verified = await getAppPool().query<{ verify_otp: boolean }>(
    `SELECT verify_otp($1, $2, $3) AS verify_otp`,
    [tokenHash, payload.challengeId, payload.code],
  );
  if (!verified.rows[0]?.verify_otp) throw new Error('OTP_INVALID: OTP is invalid');
  const learner = await getAppPool().query<{ get_verified_otp_learner: string }>(
    `SELECT get_verified_otp_learner($1, $2) AS get_verified_otp_learner`,
    [tokenHash, payload.challengeId],
  );
  const learnerId = learner.rows[0]?.get_verified_otp_learner;
  return {
    verified: true,
    learnerId,
    challengeId: payload.challengeId,
    consentShdEducation: payload.consentShdEducation,
    consentShdCareer: payload.consentShdCareer,
  };
}

export async function recordConsent(
  tokenHash: string,
  learnerId: string,
  attemptId: string,
  challengeId: string,
  consentInput: { consentShdEducation: boolean; consentShdCareer: boolean },
) {
  await getAppPool().query(`SELECT mark_phone_verified($1, $2, $3, $4)`, [tokenHash, learnerId, challengeId, attemptId]);
  const text = await getAppPool().query<{ id: string; code: string }>(
    `SELECT ct.id, cp.code FROM consent_texts ct JOIN consent_purposes cp ON cp.id = ct.purpose_id WHERE cp.code IN ('shd_education', 'shd_career') AND ct.version_number = 1 AND ct.target_audience = 'learner' ORDER BY cp.code`,
  );
  const educationTextId = text.rows.find((row) => row.code === 'shd_education')?.id;
  const careerTextId = text.rows.find((row) => row.code === 'shd_career')?.id;
  if (!educationTextId) throw new Error('CONSENT_REQUIRED: Education consent text is not configured');

  const consent = GranularConsentSchema.safeParse({
    consentShdEducation: consentInput.consentShdEducation,
    consentShdCareer: consentInput.consentShdCareer,
  });
  if (!consent.success) {
    throw new Error('CONSENT_REQUIRED: Education consent is required');
  }

  await getAppPool().query(`SELECT record_consent($1, $2, $3, 'granted', 'web', NULL)`, [tokenHash, learnerId, educationTextId]);

  if (consent.data.consentShdCareer && careerTextId) {
    const eligibilityRes = await getAppPool().query<{
      eligibility: {
        eligible: boolean;
        approvedGuardianId: string | null;
      } | null;
    }>(
      `SELECT check_learner_career_consent_eligibility($1, $2, $3) AS eligibility`,
      [tokenHash, learnerId, attemptId],
    );
    const eligibility = eligibilityRes.rows[0]?.eligibility;
    if (eligibility?.eligible) {
      await getAppPool().query(
        `SELECT record_consent($1, $2, $3, 'granted', 'web', $4)`,
        [tokenHash, learnerId, careerTextId, eligibility.approvedGuardianId ?? null],
      );
    }
  }
}

export async function unlockAttempt(tokenHash: string, attemptId: string, challengeId: string) {
  await getAppPool().query(`SELECT unlock_full_solution($1, $2, $3)`, [tokenHash, attemptId, challengeId]);
  const review = await getAppPool().query<{ get_attempt_review: unknown }>(`SELECT get_attempt_review($1, $2) AS get_attempt_review`, [tokenHash, attemptId]);
  return { unlocked: true, review: review.rows[0]?.get_attempt_review ?? null };
}
