import 'server-only';
import { getAppPool } from './db';
import { getServerEnv } from './env';
import {
  ClientEventRequestSchema,
  findForbiddenPayloadViolation,
  MAX_EVENT_PAYLOAD_BYTES,
  sanitizeStoredEventPayload,
  type LearningEventOrigin,
  type ServerLearningEventName,
} from '../learning-events-contract';

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_EVENTS = 60;
const EVENT_ID_DEDUPE_MS = 5 * 60_000;
const BURST_DEDUPE_MS = 5_000;
const MAX_CACHE_ENTRIES = 10_000;

const visitorRateBuckets = new Map<string, { windowStartMs: number; count: number }>();
const recentEventKeys = new Map<string, number>();

export function resetLearningEventLimiterForTests(): void {
  visitorRateBuckets.clear();
  recentEventKeys.clear();
}

export function resolveLearningEventOrigin(): LearningEventOrigin {
  const stage = getServerEnv().runtimeStage;
  if (stage === 'production') return 'production';
  if (stage === 'demo') return 'demo';
  return 'test';
}

function pruneBoundedMap<V>(map: Map<string, V>): void {
  if (map.size <= MAX_CACHE_ENTRIES) return;
  const toDelete = Math.ceil(map.size * 0.25);
  let i = 0;
  for (const key of map.keys()) {
    map.delete(key);
    i += 1;
    if (i >= toDelete) break;
  }
}

function checkRateLimit(tokenHash: string, nowMs: number): boolean {
  pruneBoundedMap(visitorRateBuckets);
  const existing = visitorRateBuckets.get(tokenHash);
  if (!existing || nowMs - existing.windowStartMs >= RATE_LIMIT_WINDOW_MS) {
    visitorRateBuckets.set(tokenHash, { windowStartMs: nowMs, count: 1 });
    return true;
  }
  if (existing.count >= RATE_LIMIT_MAX_EVENTS) {
    return false;
  }
  existing.count += 1;
  return true;
}

function buildDedupeKeys(input: {
  tokenHash: string;
  eventName: string;
  module: string;
  slug?: string;
  slot?: string;
  sessionId?: string;
  lessonRunId?: string;
  eventId?: string;
}): { idKey: string | null; burstKey: string | null } {
  const idKey = input.eventId ? `id:${input.tokenHash}:${input.eventId}` : null;
  const burstKey =
    input.eventName !== 'learning_session_ended'
      ? `burst:${input.tokenHash}:${input.eventName}:${input.sessionId ?? ''}:${input.lessonRunId ?? ''}:${input.module}:${input.slug ?? ''}:${input.slot ?? ''}`
      : null;
  return { idKey, burstKey };
}

function isRecentConfirmedDuplicate(input: {
  tokenHash: string;
  eventName: string;
  module: string;
  slug?: string;
  slot?: string;
  sessionId?: string;
  lessonRunId?: string;
  eventId?: string;
  nowMs: number;
}): boolean {
  for (const [key, exp] of recentEventKeys) {
    if (exp <= input.nowMs) recentEventKeys.delete(key);
    else break;
  }

  const { idKey, burstKey } = buildDedupeKeys(input);
  if (idKey) {
    const existingExp = recentEventKeys.get(idKey);
    if (existingExp && existingExp > input.nowMs) {
      return true;
    }
  }
  if (burstKey) {
    const existingExp = recentEventKeys.get(burstKey);
    if (existingExp && existingExp > input.nowMs) {
      return true;
    }
  }
  return false;
}

/**
 * Only records dedupe keys AFTER PostgreSQL INSERT succeeds (`rowCount > 0`),
 * so failed DB writes never swallow client retries.
 */
function rememberSuccessfulDedupe(input: {
  tokenHash: string;
  eventName: string;
  module: string;
  slug?: string;
  slot?: string;
  sessionId?: string;
  lessonRunId?: string;
  eventId?: string;
  nowMs: number;
}): void {
  pruneBoundedMap(recentEventKeys);
  const { idKey, burstKey } = buildDedupeKeys(input);
  if (idKey) {
    recentEventKeys.set(idKey, input.nowMs + EVENT_ID_DEDUPE_MS);
  }
  if (burstKey) {
    const windowMs = input.eventName === 'audio_played' ? 3_000 : BURST_DEDUPE_MS;
    recentEventKeys.set(burstKey, input.nowMs + windowMs);
  }
}

export async function resolveOrCreateVisitorUuid(
  tokenHash: string,
  userAgent: string | null = null,
): Promise<string | null> {
  const res = await getAppPool().query<{ visitor_id: string }>(
    `SELECT create_visitor($1, $2, $3) AS visitor_id`,
    [tokenHash, userAgent, null],
  );
  return res.rows[0]?.visitor_id ?? null;
}

export interface RecordEventResult {
  ok: true;
  recorded: boolean;
  deduplicated?: boolean;
}

export async function recordClientLearningEvent(input: {
  tokenHash: string;
  rawBody: unknown;
  userAgent?: string | null;
  nowMs?: number;
}): Promise<
  | { status: 200; body: RecordEventResult }
  | { status: 400; code: 'VALIDATION_FAILED'; detail: string }
  | { status: 429; code: 'RATE_LIMITED'; detail: string }
> {
  const nowMs = input.nowMs ?? Date.now();
  const forbidden = findForbiddenPayloadViolation(input.rawBody);
  if (forbidden) {
    return {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: `Forbidden PII or answer-key field detected (${forbidden}).`,
    };
  }

  const parsed = ClientEventRequestSchema.safeParse(input.rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'Invalid learning event schema.',
    };
  }

  const dataOrigin = resolveLearningEventOrigin();
  const storedPayload = sanitizeStoredEventPayload({
    payload: parsed.data.payload,
    dataOrigin,
  });
  const payloadBytes = Buffer.byteLength(JSON.stringify(storedPayload), 'utf8');
  if (payloadBytes > MAX_EVENT_PAYLOAD_BYTES) {
    return {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'Event payload exceeds maximum 2 KB size.',
    };
  }

  if (!checkRateLimit(input.tokenHash, nowMs)) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      detail: 'Learning event rate limit exceeded.',
    };
  }

  const dedupeMeta = {
    tokenHash: input.tokenHash,
    eventName: parsed.data.eventName,
    module: String(storedPayload.module ?? 'learning_hub'),
    slug: typeof storedPayload.slug === 'string' ? storedPayload.slug : undefined,
    slot: typeof storedPayload.slot === 'string' ? storedPayload.slot : undefined,
    sessionId: parsed.data.payload.sessionId,
    lessonRunId: parsed.data.payload.lessonRunId,
    eventId: parsed.data.payload.eventId,
    nowMs,
  };

  if (isRecentConfirmedDuplicate(dedupeMeta)) {
    return {
      status: 200,
      body: { ok: true, recorded: false, deduplicated: true },
    };
  }

  const visitorId = await resolveOrCreateVisitorUuid(input.tokenHash, input.userAgent ?? null);
  if (!visitorId) {
    return { status: 200, body: { ok: true, recorded: false } };
  }

  // Note: attemptId from untrusted client beacons is ignored for FK safety unless recorded server-side
  // (`exam_started` / `exam_submitted`); slug/module metadata captures client learning context cleanly.
  // Durable DB dedupe via `uq_learning_events_event_id` + `ON CONFLICT DO NOTHING` works across all
  // serverless instances without granting `SELECT` on `learning_events` to `shd_app`.
  const eventId = parsed.data.payload.eventId ?? null;
  const insertRes = await getAppPool().query(
    `INSERT INTO learning_events (attempt_id, visitor_id, event_name, event_payload, event_id)
     VALUES ($1, $2, $3, $4::jsonb, $5)
     ON CONFLICT DO NOTHING`,
    [null, visitorId, parsed.data.eventName, JSON.stringify(storedPayload), eventId],
  );

  const inserted = typeof insertRes.rowCount === 'number' ? insertRes.rowCount > 0 : true;
  if (!inserted) {
    rememberSuccessfulDedupe(dedupeMeta);
    return {
      status: 200,
      body: { ok: true, recorded: false, deduplicated: true },
    };
  }

  rememberSuccessfulDedupe(dedupeMeta);
  return { status: 200, body: { ok: true, recorded: true } };
}

/**
 * Server-side non-throwing telemetry helper for exam lifecycle events (`exam_started`, `exam_submitted`).
 * Executes strictly under `shd_app` (`create_visitor` + `INSERT INTO learning_events`) without touching UI.
 */
export async function recordServerLearningEvent(input: {
  tokenHash: string;
  attemptId: string | null;
  eventName: ServerLearningEventName;
  payload: Record<string, unknown>;
  userAgent?: string | null;
}): Promise<boolean> {
  try {
    const forbidden = findForbiddenPayloadViolation(input.payload);
    if (forbidden) return false;
    const dataOrigin = resolveLearningEventOrigin();
    const safePayload: Record<string, unknown> = {
      ...input.payload,
      data_origin: dataOrigin,
    };
    const visitorId = await resolveOrCreateVisitorUuid(input.tokenHash, input.userAgent ?? null);
    if (!visitorId) return false;

    const rawEventId =
      typeof input.payload.eventId === 'string' && input.payload.eventId.trim()
        ? input.payload.eventId.trim().slice(0, 64)
        : input.attemptId
          ? `srv:${input.eventName}:${input.attemptId}`.slice(0, 64)
          : null;

    await getAppPool().query(
      `INSERT INTO learning_events (attempt_id, visitor_id, event_name, event_payload, event_id)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT DO NOTHING`,
      [input.attemptId, visitorId, input.eventName, JSON.stringify(safePayload), rawEventId],
    );
    return true;
  } catch (err) {
    console.warn(
      'learning event telemetry skipped:',
      err instanceof Error ? err.message : 'unknown error',
    );
    return false;
  }
}
