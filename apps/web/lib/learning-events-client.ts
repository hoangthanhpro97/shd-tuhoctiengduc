'use client';

import type { ClientEventRequestInput, ClientLearningEventName } from './learning-events-contract';
import { getClientAttributionSnapshot } from './attribution-client';
import { sanitizePagePath } from './attribution-shared';

const IDLE_TIMEOUT_MS = 60_000;
const TICK_INTERVAL_MS = 1_000;
export const SESSION_IDLE_TIMEOUT_MS = 30 * 60_000;
const SESSION_STORAGE_KEY = 'shd_learning_session_v1';
const PHONE_PATTERN_GUARD = /(?:\+?84|0)[35789]\d{8,9}/u;

interface StoredSessionState {
  id: string;
  lastActivityMs: number;
}

let memorySessionState: StoredSessionState | null = null;
const activeLessonRuns = new Map<string, string>();

function generateSafePrefixedId(prefix: 'evt' | 'sess' | 'run'): string {
  for (let i = 0; i < 4; i += 1) {
    const raw =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `${prefix}-${crypto.randomUUID()}`
        : `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    if (!PHONE_PATTERN_GUARD.test(raw)) {
      return raw.slice(0, 64);
    }
  }
  return `${prefix}-${Date.now().toString(36)}-safe`.slice(0, 64);
}

export function generateClientEventId(): string {
  return generateSafePrefixedId('evt');
}

export function generateLessonRunId(): string {
  return generateSafePrefixedId('run');
}

export function resetLearningSessionForTests(): void {
  memorySessionState = null;
  activeLessonRuns.clear();
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors in restricted environments
  }
}

function getDefaultSessionStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // sessionStorage can be blocked in private/sandboxed browsers
  }
  return null;
}

/**
 * Resolves the active learning session ID using `sessionStorage` with a 30-minute inactivity split:
 * - Same browser tab session within <= 30 minutes reuses the same `sessionId`.
 * - New browser tab/session, explicit `forceNew`, or idle gap > 30 minutes rotates to a new `sessionId`.
 */
export function resolveLearningSessionId(options?: {
  nowMs?: number;
  forceNew?: boolean;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
}): string {
  const nowMs = options?.nowMs ?? Date.now();
  const forceNew = Boolean(options?.forceNew);
  const storage = options?.storage === undefined ? getDefaultSessionStorage() : options.storage;

  let current: StoredSessionState | null = null;
  if (!forceNew) {
    if (storage) {
      try {
        const raw = storage.getItem(SESSION_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<StoredSessionState>;
          if (
            typeof parsed.id === 'string' &&
            parsed.id.length > 0 &&
            parsed.id.length <= 64 &&
            typeof parsed.lastActivityMs === 'number' &&
            Number.isFinite(parsed.lastActivityMs)
          ) {
            current = { id: parsed.id, lastActivityMs: parsed.lastActivityMs };
          }
        }
      } catch {
        current = null;
      }
    }
    if (!current && !storage) {
      current = memorySessionState;
    }
  }

  const nextState: StoredSessionState =
    !current || forceNew || nowMs - current.lastActivityMs > SESSION_IDLE_TIMEOUT_MS || nowMs < current.lastActivityMs
      ? { id: generateSafePrefixedId('sess'), lastActivityMs: nowMs }
      : { id: current.id, lastActivityMs: nowMs };

  memorySessionState = nextState;
  if (storage) {
    try {
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextState));
    } catch {
      // ignore storage quota errors
    }
  }

  return nextState.id;
}

function buildLessonRunKey(module: string, slug?: string): string {
  return `${module}::${slug ?? ''}`;
}

export function registerActiveLessonRun(input: {
  module: string;
  slug?: string;
  lessonRunId: string;
}): () => void {
  const exactKey = buildLessonRunKey(input.module, input.slug);
  const moduleFallbackKey = buildLessonRunKey(input.module);
  activeLessonRuns.set(exactKey, input.lessonRunId);
  activeLessonRuns.set(moduleFallbackKey, input.lessonRunId);
  return () => {
    if (activeLessonRuns.get(exactKey) === input.lessonRunId) {
      activeLessonRuns.delete(exactKey);
    }
    if (activeLessonRuns.get(moduleFallbackKey) === input.lessonRunId) {
      activeLessonRuns.delete(moduleFallbackKey);
    }
  };
}

function lookupActiveLessonRunId(payload: ClientEventRequestInput['payload']): string | undefined {
  const moduleKey = payload.module ?? 'learning_hub';
  const slug = payload.examSlug ?? payload.lessonSlug ?? payload.slug;
  if (slug) {
    const exact = activeLessonRuns.get(buildLessonRunKey(moduleKey, slug));
    if (exact) return exact;
  }
  return activeLessonRuns.get(buildLessonRunKey(moduleKey));
}

export function detectDeviceClass(): 'desktop' | 'tablet' | 'mobile' {
  if (typeof window === 'undefined') return 'desktop';
  const width = window.innerWidth;
  if (width < 640) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
}

/**
 * Pure active-time accumulator enforcing Phase 3 rules:
 * - Only ticks when `document.visibilityState === 'visible'`
 * - Excludes idle intervals > 60 seconds since last user interaction
 */
export function computeActiveElapsedDelta(input: {
  isVisible: boolean;
  nowMs: number;
  lastActivityMs: number;
  tickMs?: number;
}): number {
  if (!input.isVisible) return 0;
  if (input.nowMs - input.lastActivityMs > IDLE_TIMEOUT_MS) return 0;
  return input.tickMs ?? TICK_INTERVAL_MS;
}

/**
 * Fail-silent non-blocking learning event sender (`navigator.sendBeacon` + `fetch(..., { keepalive: true })`).
 * Never throws or disrupts student UX even when offline.
 */
export function trackLearningEvent(input: {
  eventName: ClientLearningEventName;
  payload: ClientEventRequestInput['payload'];
}): void {
  if (typeof window === 'undefined') return;
  try {
    const sessionId = input.payload.sessionId ?? resolveLearningSessionId();
    const inheritedRunId =
      input.payload.lessonRunId ??
      (input.eventName !== 'cta_clicked' && input.eventName !== 'page_feature_opened'
        ? lookupActiveLessonRunId(input.payload)
        : undefined);

    const slug = input.payload.examSlug ?? input.payload.lessonSlug ?? input.payload.slug;
    let attribution: ReturnType<typeof getClientAttributionSnapshot> = {};
    try {
      attribution = getClientAttributionSnapshot(slug);
    } catch {
      attribution = {};
    }
    const currentPagePath = sanitizePagePath(window.location?.pathname) ?? undefined;
    const resolvedDevice =
      input.payload.deviceType ??
      attribution.deviceType ??
      input.payload.deviceClass ??
      detectDeviceClass();

    const body = JSON.stringify({
      eventName: input.eventName,
      payload: {
        ...input.payload,
        eventId: input.payload.eventId ?? generateClientEventId(),
        sessionId,
        ...(inheritedRunId ? { lessonRunId: inheritedRunId } : {}),
        deviceClass: input.payload.deviceClass ?? resolvedDevice,
        deviceType: resolvedDevice,
        ...(currentPagePath && !input.payload.pagePath ? { pagePath: currentPagePath } : {}),
        ...(attribution.firstUtmSource ? { firstUtmSource: attribution.firstUtmSource } : {}),
        ...(attribution.firstUtmMedium ? { firstUtmMedium: attribution.firstUtmMedium } : {}),
        ...(attribution.firstUtmCampaign ? { firstUtmCampaign: attribution.firstUtmCampaign } : {}),
        ...(attribution.firstUtmContent ? { firstUtmContent: attribution.firstUtmContent } : {}),
        ...(attribution.firstLandingPage ? { firstLandingPage: attribution.firstLandingPage } : {}),
        ...(attribution.lastUtmSource ? { lastUtmSource: attribution.lastUtmSource } : {}),
        ...(attribution.lastUtmMedium ? { lastUtmMedium: attribution.lastUtmMedium } : {}),
        ...(attribution.lastUtmCampaign ? { lastUtmCampaign: attribution.lastUtmCampaign } : {}),
        ...(attribution.triggerContentSlug ?? slug
          ? { triggerContentSlug: input.payload.triggerContentSlug ?? attribution.triggerContentSlug ?? slug }
          : {}),
        ...(attribution.channelGroup ? { channelGroup: attribution.channelGroup } : {}),
      },
    });

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const sent = navigator.sendBeacon(
        '/api/v1/events',
        new Blob([body], { type: 'application/json' }),
      );
      if (sent) return;
    }

    if (typeof fetch === 'function') {
      void fetch('/api/v1/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => undefined);
    }
  } catch {
    // Telemetry must stay 100% fail-silent on client
  }
}
