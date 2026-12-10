'use client';

import type { ClientEventRequestInput, ClientLearningEventName } from './learning-events-contract';

const IDLE_TIMEOUT_MS = 60_000;
const TICK_INTERVAL_MS = 1_000;

export function generateClientEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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
    const body = JSON.stringify({
      eventName: input.eventName,
      payload: {
        ...input.payload,
        eventId: input.payload.eventId ?? generateClientEventId(),
        deviceClass: input.payload.deviceClass ?? detectDeviceClass(),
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
