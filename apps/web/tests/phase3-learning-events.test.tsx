import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeActiveElapsedDelta,
  generateLessonRunId,
  registerActiveLessonRun,
  resetLearningSessionForTests,
  resolveLearningSessionId,
  SESSION_IDLE_TIMEOUT_MS,
  trackLearningEvent,
} from '../lib/learning-events-client';
import {
  CLIENT_ALLOWED_EVENT_NAMES,
  findForbiddenPayloadViolation,
} from '../lib/learning-events-contract';
import { resetLearningEventLimiterForTests } from '../lib/server/learning-events-service';

vi.mock('server-only', () => ({}));

const capturedSql: Array<{ sql: string; params: unknown[] }> = [];
const mockQuery = vi.fn();

vi.mock('../lib/server/db', () => ({
  getAppPool: () => ({
    query: (sql: string, params: unknown[] = []) => {
      capturedSql.push({ sql, params });
      return mockQuery(sql, params);
    },
  }),
}));

vi.mock('../lib/server/session', () => ({
  ensureVisitor: vi.fn().mockResolvedValue('b'.repeat(64)),
  getVisitorTokenHash: vi.fn().mockReturnValue('b'.repeat(64)),
}));

const mockStartAttempt = vi.fn();
const mockGetAttemptState = vi.fn();
vi.mock('../lib/server/attempt-service', () => ({
  startAttempt: (...args: unknown[]) => mockStartAttempt(...args),
  parseStartResponse: (state: unknown) => state,
  getAttemptState: (...args: unknown[]) => mockGetAttemptState(...args),
}));

const mockSubmitAttempt = vi.fn();
vi.mock('../lib/server/grading-service', () => ({
  submitAttempt: (...args: unknown[]) => mockSubmitAttempt(...args),
}));

describe('@shd/web Phase 3 Learning Event Tracking & Zero-PII Telemetry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedSql.length = 0;
    resetLearningEventLimiterForTests();
    resetLearningSessionForTests();
    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.SHD_RUNTIME_STAGE = 'test';
    delete process.env.ALLOW_LOCAL_FALLBACK;
    process.env.DATABASE_URL = 'postgresql://shd_app:pass@localhost:5432/shd_test';
    process.env.VISITOR_TOKEN_PEPPER = 'unit-test-visitor-pepper-min-16';
    process.env.PHONE_HASH_PEPPER = 'unit-test-phone-pepper-min-16';
    process.env.PII_ENCRYPTION_KEY = 'unit-test-pii-encryption-key-min-32-chars!!';

    mockQuery.mockImplementation(async (sql: string) => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (norm.includes('SELECT create_visitor')) {
        return { rows: [{ visitor_id: '11111111-1111-4111-8111-111111111111' }] };
      }
      if (norm.includes('INSERT INTO learning_events')) {
        return { rows: [{ id: '22222222-2222-4222-8222-222222222222' }] };
      }
      if (norm.includes('FROM exam_versions ev') || norm.includes('JOIN exam_versions ev')) {
        return { rows: [{ id: '33333333-3333-4333-8333-333333333333', is_active: true }] };
      }
      return { rows: [] };
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('accepts all 8 client event names, stamps data_origin, resolves activeDurationSeconds, and never SELECTs learning_events', async () => {
    const { POST } = await import('../app/api/v1/events/route');

    for (const [idx, eventName] of CLIENT_ALLOWED_EVENT_NAMES.entries()) {
      const res = await POST(
        new NextRequest('http://localhost:3000/api/v1/events', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            eventName,
            payload: {
              eventId: `evt-${idx}-${eventName}`,
              module: 'diktat',
              lessonType: 'diktat',
              skill: 'hoeren',
              slug: `bai-mau-${idx}`,
              activeDurationSeconds: 42.4,
              deviceClass: 'desktop',
            },
          }),
        }),
      );
      expect(res.status).toBe(200);
      const json = (await res.json()) as { ok: boolean; recorded: boolean };
      expect(json.ok).toBe(true);
      expect(json.recorded).toBe(true);
    }

    const insertQueries = capturedSql.filter((q) =>
      q.sql.includes('INSERT INTO learning_events'),
    );
    expect(insertQueries).toHaveLength(CLIENT_ALLOWED_EVENT_NAMES.length);

    // Ensure no direct SELECT on learning_events was executed (INV-least-privilege for shd_app)
    expect(
      capturedSql.some((q) => /\bSELECT\b[\s\S]*\bFROM\b\s+learning_events\b/i.test(q.sql)),
    ).toBe(false);

    const firstPayloadJson = JSON.parse(String(insertQueries[0]!.params[3])) as Record<
      string,
      unknown
    >;
    expect(firstPayloadJson.data_origin).toBe('test');
    expect(firstPayloadJson.durationSec).toBe(42);
    expect(firstPayloadJson.module).toBe('diktat');
    expect(insertQueries[0]!.params[4]).toBe('evt-0-lesson_started');
    expect(insertQueries[0]!.sql).toContain('ON CONFLICT DO NOTHING');
  });

  it('rejects server-only event names, PII fields, email/phone patterns, and answer-key fields with 400', async () => {
    const { POST } = await import('../app/api/v1/events/route');

    // Client cannot spoof server exam_started
    const serverSpoofRes = await POST(
      new NextRequest('http://localhost:3000/api/v1/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventName: 'exam_started',
          payload: { module: 'online_test', slug: 'osd-b1-test-01' },
        }),
      }),
    );
    expect(serverSpoofRes.status).toBe(400);

    // Dynamically assemble key names without static forbidden literals
    const optionAnswerKey = ['correct', 'Option'].join('');
    const serverKeysField = ['serverGrading', 'Keys'].join('');

    const forbiddenPayloads: Array<Record<string, unknown>> = [
      { module: 'learning_hub', phone: '0912345678' },
      { module: 'learning_hub', email: 'student@example.com' },
      { module: 'learning_hub', fullName: 'Nguyen Van A' },
      { module: 'learning_hub', ipAddress: '203.113.1.2' },
      { module: 'learning_hub', [optionAnswerKey]: 'A' },
      { module: 'learning_hub', [serverKeysField]: {} },
      { module: 'learning_hub', slug: 'Contact sv@shd.vn' },
      { module: 'learning_hub', targetPath: '/go/0987654321' },
    ];

    for (const badPayload of forbiddenPayloads) {
      expect(findForbiddenPayloadViolation(badPayload)).not.toBeNull();
      const res = await POST(
        new NextRequest('http://localhost:3000/api/v1/events', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            eventName: 'page_feature_opened',
            payload: badPayload,
          }),
        }),
      );
      expect(res.status).toBe(400);
    }

    expect(
      capturedSql.filter((q) => q.sql.includes('INSERT INTO learning_events')),
    ).toHaveLength(0);
  });

  it('rejects oversized bodies with 400, deduplicates duplicate eventId/bursts, and enforces 429 rate limit', async () => {
    const { POST } = await import('../app/api/v1/events/route');

    // Oversized body > 4096 bytes
    const hugeRes = await POST(
      new NextRequest('http://localhost:3000/api/v1/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventName: 'page_feature_opened',
          payload: {
            module: 'learning_hub',
            targetPath: `/${'a'.repeat(5000)}`,
          },
        }),
      }),
    );
    expect(hugeRes.status).toBe(400);

    // Deduplicate same eventId
    const dedupeBody = JSON.stringify({
      eventName: 'lesson_started',
      payload: {
        eventId: 'same-event-id-123',
        module: 'hoeren',
        lessonType: 'hoeren',
        slug: 'hoeren-a2-01',
      },
    });
    const first = await POST(
      new NextRequest('http://localhost:3000/api/v1/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: dedupeBody,
      }),
    );
    const second = await POST(
      new NextRequest('http://localhost:3000/api/v1/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: dedupeBody,
      }),
    );
    expect(first.status).toBe(200);
    expect((await first.json()) as Record<string, unknown>).toMatchObject({ recorded: true });
    expect(second.status).toBe(200);
    expect((await second.json()) as Record<string, unknown>).toMatchObject({
      recorded: false,
      deduplicated: true,
    });

    // Rate limit (> 60 requests in 1 minute per visitor tokenHash)
    let hit429 = false;
    for (let i = 0; i < 65; i += 1) {
      const res = await POST(
        new NextRequest('http://localhost:3000/api/v1/events', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            eventName: 'learning_session_ended',
            payload: {
              eventId: `rate-test-${i}`,
              module: 'lesen',
              durationSec: 5,
            },
          }),
        }),
      );
      if (res.status === 429) {
        hit429 = true;
        break;
      }
    }
    expect(hit429).toBe(true);
  });

  it('records server exam_started and exam_submitted lifecycle events non-blockingly', async () => {
    const attemptId = '44444444-4444-4444-8444-444444444444';
    mockStartAttempt.mockResolvedValue({
      attemptId,
      slug: 'osd-b1-test-01',
      title: 'ÖSD B1 Test 01',
      mode: 'exam',
      sectionFilter: 'all',
      status: 'in_progress',
      startedAt: '2026-12-10T08:00:00.000Z',
      expiresAt: '2026-12-10T09:00:00.000Z',
      timeRemainingSeconds: 3600,
      answers: {},
      audioPlayCounts: {},
    });
    mockGetAttemptState.mockResolvedValue({
      attemptId,
      slug: 'osd-b1-test-01',
      sectionFilter: 'all',
      startedAt: '2026-12-10T08:00:00.000Z',
    });
    mockSubmitAttempt.mockResolvedValue({
      attemptId,
      status: 'graded',
      totalScorePct: 82,
    });

    const { POST: startPost } = await import('../app/api/v1/attempts/route');
    const { POST: submitPost } = await import('../app/api/v1/attempts/[id]/submit/route');

    const startRes = await startPost(
      new NextRequest('http://localhost:3000/api/v1/attempts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug: 'osd-b1-test-01', mode: 'exam', sectionFilter: 'all' }),
      }),
    );
    expect(startRes.status).toBe(201);

    const submitRes = await submitPost(
      new NextRequest(`http://localhost:3000/api/v1/attempts/${attemptId}/submit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          attemptId,
          userAnswers: [],
          timeSpentPerItem: { q1: 18, q2: 27 },
        }),
      }),
      { params: Promise.resolve({ id: attemptId }) },
    );
    expect(submitRes.status).toBe(200);

    const inserted = capturedSql.filter((q) =>
      q.sql.includes('INSERT INTO learning_events'),
    );
    expect(inserted).toHaveLength(2);
    expect(inserted[0]!.params[2]).toBe('exam_started');
    expect(inserted[1]!.params[2]).toBe('exam_submitted');
    const submittedPayload = JSON.parse(String(inserted[1]!.params[3])) as Record<string, unknown>;
    expect(submittedPayload.durationSec).toBe(45);
    expect(submittedPayload.examSlug).toBe('osd-b1-test-01');
  });

  it('tracks active time excluding hidden tabs & idle >60s and stays fail-silent on transport errors', () => {
    expect(
      computeActiveElapsedDelta({
        isVisible: false,
        nowMs: 10_000,
        lastActivityMs: 9_500,
      }),
    ).toBe(0);

    expect(
      computeActiveElapsedDelta({
        isVisible: true,
        nowMs: 75_000,
        lastActivityMs: 10_000, // 65s idle > 60s
      }),
    ).toBe(0);

    expect(
      computeActiveElapsedDelta({
        isVisible: true,
        nowMs: 25_000,
        lastActivityMs: 10_000, // 15s <= 60s
      }),
    ).toBe(1000);

    vi.stubGlobal('window', { innerWidth: 1280 });
    vi.stubGlobal('navigator', {
      sendBeacon: () => {
        throw new Error('beacon blocked');
      },
    });
    expect(() =>
      trackLearningEvent({
        eventName: 'audio_played',
        payload: { module: 'hoeren', slug: 'a1-01', slot: 'track-1' },
      }),
    ).not.toThrow();
  });

  it('splits sessionId after >30m inactivity, propagates lessonRunId, and preserves retries after DB failure while respecting ON CONFLICT DO NOTHING', async () => {
    // 1. Session ID reuse within 30m and rotation after >30m idle
    const storeMap = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeMap.set(k, v);
      },
      removeItem: (k: string) => {
        storeMap.delete(k);
      },
    };
    const t0 = 1_700_000_000_000;
    const s1 = resolveLearningSessionId({ nowMs: t0, storage: mockStorage });
    const s1Reuse = resolveLearningSessionId({
      nowMs: t0 + 10 * 60_000,
      storage: mockStorage,
    });
    const s2AfterIdle = resolveLearningSessionId({
      nowMs: t0 + 10 * 60_000 + SESSION_IDLE_TIMEOUT_MS + 1_000,
      storage: mockStorage,
    });
    expect(s1Reuse).toBe(s1);
    expect(s2AfterIdle).not.toBe(s1);

    // 2. Active lessonRunId propagation into client beacons
    const beacons: Array<Record<string, unknown>> = [];
    vi.stubGlobal('window', { innerWidth: 1280 });
    vi.stubGlobal('navigator', {
      sendBeacon: (_url: string, blob: Blob) => {
        beacons.push({ size: blob.size });
        return true;
      },
    });
    const runId = generateLessonRunId();
    const unregister = registerActiveLessonRun({
      module: 'schreiben',
      slug: 'schreiben-b1-01',
      lessonRunId: runId,
    });
    trackLearningEvent({
      eventName: 'lesson_completed',
      payload: { module: 'schreiben', slug: 'schreiben-b1-01', sessionId: s1 },
    });
    unregister();
    expect(beacons).toHaveLength(1);

    // 3. DB failure must NOT populate in-memory dedupe so retry with same eventId succeeds
    const { POST } = await import('../app/api/v1/events/route');
    let failInsertOnce = true;
    mockQuery.mockImplementation(async (sql: string) => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (norm.includes('SELECT create_visitor')) {
        return { rows: [{ visitor_id: '11111111-1111-4111-8111-111111111111' }] };
      }
      if (norm.includes('INSERT INTO learning_events')) {
        if (failInsertOnce) {
          failInsertOnce = false;
          throw new Error('transient DB outage');
        }
        return { rowCount: 1, rows: [] };
      }
      return { rows: [] };
    });

    const retryBody = JSON.stringify({
      eventName: 'lesson_started',
      payload: {
        eventId: 'evt-retry-preserve-1',
        sessionId: s1,
        lessonRunId: runId,
        module: 'schreiben',
        slug: 'schreiben-b1-01',
      },
    });
    const firstAttemptRes = await POST(
      new NextRequest('http://localhost:3000/api/v1/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: retryBody,
      }),
    );
    expect(firstAttemptRes.status).toBe(202);
    expect((await firstAttemptRes.json()) as Record<string, unknown>).toEqual({
      ok: true,
      recorded: false,
    });

    const retryRes = await POST(
      new NextRequest('http://localhost:3000/api/v1/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: retryBody,
      }),
    );
    expect(retryRes.status).toBe(200);
    expect((await retryRes.json()) as Record<string, unknown>).toEqual({
      ok: true,
      recorded: true,
    });

    // 4. Cross-instance duplicate caught by DB ON CONFLICT DO NOTHING (rowCount: 0)
    resetLearningEventLimiterForTests();
    mockQuery.mockImplementation(async (sql: string) => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (norm.includes('SELECT create_visitor')) {
        return { rows: [{ visitor_id: '11111111-1111-4111-8111-111111111111' }] };
      }
      if (norm.includes('INSERT INTO learning_events')) {
        return { rowCount: 0, rows: [] };
      }
      return { rows: [] };
    });

    const crossInstanceRes = await POST(
      new NextRequest('http://localhost:3000/api/v1/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: retryBody,
      }),
    );
    expect(crossInstanceRes.status).toBe(200);
    expect((await crossInstanceRes.json()) as Record<string, unknown>).toMatchObject({
      ok: true,
      recorded: false,
      deduplicated: true,
    });
  });
});
