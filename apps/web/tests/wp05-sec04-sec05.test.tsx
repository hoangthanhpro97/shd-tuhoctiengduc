import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LeadGateModal } from '../components/lead-gate/LeadGateModal';
import { isLocalFallbackAllowed } from '../lib/server/local-attempt-store';

vi.mock('server-only', () => ({}));

const mockQuery = vi.fn();

vi.mock('../lib/server/db', () => ({
  getAppPool: () => ({
    query: mockQuery,
  }),
}));

vi.mock('../lib/server/session', () => ({
  ensureVisitor: vi.fn().mockResolvedValue('a'.repeat(64)),
  getVisitorTokenHash: vi.fn().mockReturnValue('a'.repeat(64)),
}));

describe('@shd/web WP05 SEC-05 (No RAM Fallback) & SEC-04 (Consent + Under-18)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.SHD_RUNTIME_STAGE = 'test';
    delete process.env.ALLOW_LOCAL_FALLBACK;
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb';
    process.env.VISITOR_TOKEN_PEPPER = 'unit-test-visitor-pepper-min-16';
    process.env.PHONE_HASH_PEPPER = 'unit-test-phone-pepper-min-16';
    process.env.PII_ENCRYPTION_KEY = 'unit-test-pii-encryption-key-min-32-chars!!';
    process.env.OTP_PROVIDER = 'mock';
  });

  it('SEC-05 (E2E-13): returns RFC 7807 503 SERVICE_UNAVAILABLE and never falls back to RAM in production or default env', async () => {
    expect(isLocalFallbackAllowed()).toBe(false);

    process.env.ALLOW_LOCAL_FALLBACK = 'true';
    expect(isLocalFallbackAllowed()).toBe(true);

    Reflect.set(process.env, 'NODE_ENV', 'production');
    expect(isLocalFallbackAllowed()).toBe(false);

    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.SHD_RUNTIME_STAGE = 'production';
    expect(isLocalFallbackAllowed()).toBe(false);

    mockQuery.mockRejectedValue(Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' }));

    const { POST: startPost, GET: historyGet } = await import('../app/api/v1/attempts/route');
    const { GET: stateGet } = await import('../app/api/v1/attempts/[id]/route');
    const { PUT: answersPut } = await import('../app/api/v1/attempts/[id]/answers/route');
    const { POST: submitPost } = await import('../app/api/v1/attempts/[id]/submit/route');

    const postRes = await startPost(
      new NextRequest('http://localhost:3000/api/v1/attempts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug: 'osd-b1-test-01', mode: 'exam', sectionFilter: 'all' }),
      }),
    );

    expect(postRes.status).toBe(503);
    expect(postRes.headers.get('x-shd-runtime')).toBeNull();
    expect(postRes.headers.get('content-type')).toContain('application/problem+json');
    const problemJson = (await postRes.json()) as { status: number; code: string; detail?: string };
    expect(problemJson.status).toBe(503);
    expect(problemJson.code).toBe('SERVICE_UNAVAILABLE');
    expect(problemJson.detail ?? '').not.toContain('postgres://');

    const getRes = await historyGet(new NextRequest('http://localhost:3000/api/v1/attempts', { method: 'GET' }));
    expect(getRes.status).toBe(503);
    expect(getRes.headers.get('x-shd-runtime')).toBeNull();

    const localId = 'local-osd-b1-test-01-exam-all-1700000000-abcdef';
    expect(
      (await stateGet(new Request(`http://localhost:3000/api/v1/attempts/${localId}`), {
        params: Promise.resolve({ id: localId }),
      })).status,
    ).toBe(404);
    expect(
      (await answersPut(
        new NextRequest(`http://localhost:3000/api/v1/attempts/${localId}/answers`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ questionId: 'q-1', selectedOption: 'A', revision: 0 }),
        }),
        { params: Promise.resolve({ id: localId }) },
      )).status,
    ).toBe(404);
    expect(
      (await submitPost(
        new NextRequest(`http://localhost:3000/api/v1/attempts/${localId}/submit`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({}),
        }),
        { params: Promise.resolve({ id: localId }) },
      )).status,
    ).toBe(404);
  });

  it('SEC-04 (E2E-11): LeadGateModal renders consent unchecked by default and omits marketing opt-in / parent prefill violations', () => {
    const html = renderToStaticMarkup(
      <LeadGateModal attemptId="00000000-0000-4000-8000-000000000001" onClose={() => undefined} onUnlocked={() => undefined} />,
    );

    const checkboxMatches = [...html.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)].map((m) => m[0]);
    expect(checkboxMatches).toHaveLength(2);
    for (const checkboxTag of checkboxMatches) {
      expect(checkboxTag).not.toContain('checked=""');
    }
    expect(html).toContain('Nhận mã OTP');
  });

  it('SEC-04 (E2E-11): rejects under-18 spoofing adult ageGroup, handles >= 18 without parentPhoneNumber, and never forces consentShdEducation=true', async () => {
    const attemptId = '00000000-0000-4000-8000-000000000111';
    const learnerId = '00000000-0000-4000-8000-000000000222';
    const challengeId = '00000000-0000-4000-8000-000000000333';

    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT create_learner')) return { rows: [{ create_learner: learnerId }] };
      if (sql.includes('SELECT issue_otp')) {
        return { rows: [{ issue_otp: { challenge_id: challengeId, otp_code: '123456' } }] };
      }
      if (sql.includes('SELECT verify_otp')) return { rows: [{ verify_otp: true }] };
      if (sql.includes('SELECT get_verified_otp_learner')) {
        return { rows: [{ get_verified_otp_learner: learnerId }] };
      }
      if (sql.includes('FROM consent_texts ct')) {
        return {
          rows: [
            { id: '00000000-0000-4000-8000-000000000444', code: 'shd_education' },
            { id: '00000000-0000-4000-8000-000000000555', code: 'shd_career' },
          ],
        };
      }
      if (sql.includes('check_learner_career_consent_eligibility')) {
        return {
          rows: [
            {
              eligibility: {
                eligible: false,
                isUnder18: true,
                guardianApproved: false,
                approvedGuardianId: null,
                consentRevoked: false,
                marketingOptedOut: false,
              },
            },
          ],
        };
      }
      return { rows: [] };
    });

    const { POST: leadGatePost } = await import('../app/api/v1/attempts/[id]/lead-gate/route');
    const { POST: verifyPost } = await import('../app/api/v1/attempts/[id]/otp/verify/route');

    // 1. Under-18 birthYear (2012) trying to claim university -> 400
    const spoofedRes = await leadGatePost(
      new NextRequest(`http://localhost:3000/api/v1/attempts/${attemptId}/lead-gate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Minor Spoofer',
          phoneNumber: '0912345678',
          birthYear: 2012,
          ageGroup: 'university',
          learningTarget: 'B1',
          consentShdEducation: true,
        }),
      }),
      { params: Promise.resolve({ id: attemptId }) },
    );
    expect(spoofedRes.status).toBe(400);

    // 2. Unchecked consentShdEducation -> 400 at lead-gate
    const missingConsentRes = await leadGatePost(
      new NextRequest(`http://localhost:3000/api/v1/attempts/${attemptId}/lead-gate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Adult Learner',
          phoneNumber: '0912345678',
          birthYear: 2000,
          ageGroup: 'university',
          learningTarget: 'B1',
          consentShdEducation: false,
          consentShdCareer: false,
        }),
      }),
      { params: Promise.resolve({ id: attemptId }) },
    );
    expect(missingConsentRes.status).toBe(400);

    // 3. Valid >= 18 adult WITHOUT parentPhoneNumber -> 201 and no create_guardian call
    mockQuery.mockClear();
    const adultRes = await leadGatePost(
      new NextRequest(`http://localhost:3000/api/v1/attempts/${attemptId}/lead-gate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Adult Learner',
          phoneNumber: '0912345678',
          birthYear: 2000,
          ageGroup: 'university',
          learningTarget: 'B1',
          consentShdEducation: true,
          consentShdCareer: false,
        }),
      }),
      { params: Promise.resolve({ id: attemptId }) },
    );
    expect(adultRes.status).toBe(201);
    const adultJson = (await adultRes.json()) as { guardianVerificationRequired: boolean };
    expect(adultJson.guardianVerificationRequired).toBe(false);
    expect(mockQuery.mock.calls.some(([sql]) => String(sql).includes('create_guardian'))).toBe(false);

    // 4. OTP verify WITHOUT consentShdEducation: true -> must fail 422 CONSENT_REQUIRED & NEVER grant consent
    mockQuery.mockClear();
    const noConsentVerifyRes = await verifyPost(
      new NextRequest(`http://localhost:3000/api/v1/attempts/${attemptId}/otp/verify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          code: '123456',
          consentShdEducation: false,
          consentShdCareer: false,
        }),
      }),
      { params: Promise.resolve({ id: attemptId }) },
    );
    expect(noConsentVerifyRes.status).toBe(422);
    expect(mockQuery.mock.calls.some(([sql]) => String(sql).includes('SELECT record_consent'))).toBe(false);

    // 5. Under-18 with approved=false attempting consentShdCareer=true -> education recorded, marketing blocked!
    mockQuery.mockClear();
    const minorVerifyRes = await verifyPost(
      new NextRequest(`http://localhost:3000/api/v1/attempts/${attemptId}/otp/verify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          code: '123456',
          consentShdEducation: true,
          consentShdCareer: true,
        }),
      }),
      { params: Promise.resolve({ id: attemptId }) },
    );
    expect(minorVerifyRes.status).toBe(200);
    const consentCalls = mockQuery.mock.calls.filter(([sql]) => String(sql).includes('SELECT record_consent'));
    expect(consentCalls).toHaveLength(1);
    expect(consentCalls[0]?.[1]?.[2]).toBe('00000000-0000-4000-8000-000000000444');
  });
});
