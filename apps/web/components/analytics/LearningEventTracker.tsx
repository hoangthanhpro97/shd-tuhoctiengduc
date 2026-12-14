'use client';

import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import type { ClientLearningEventName } from '../../lib/learning-events-contract';
import {
  computeActiveElapsedDelta,
  generateLessonRunId,
  registerActiveLessonRun,
  resolveLearningSessionId,
  SESSION_IDLE_TIMEOUT_MS,
  trackLearningEvent,
} from '../../lib/learning-events-client';

interface LearningTrackerContextValue {
  getSessionId: () => string;
  getLessonRunId: () => string | undefined;
}

const LearningTrackerContext = createContext<LearningTrackerContextValue | null>(null);

export function useLearningTrackerIds(): LearningTrackerContextValue | null {
  return useContext(LearningTrackerContext);
}

export interface LearningEventTrackerProps {
  module: string;
  lessonType?: string;
  skill?: string;
  slug?: string;
  levelCode?: string;
  standardCode?: string;
  entryEventName?: ClientLearningEventName;
  trackAudioElements?: boolean;
  trackDiktatActions?: boolean;
  children?: ReactNode;
}

export function LearningEventTracker({
  module,
  lessonType,
  skill,
  slug,
  levelCode,
  standardCode,
  entryEventName = 'lesson_started',
  trackAudioElements = false,
  trackDiktatActions = false,
  children,
}: LearningEventTrackerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const activeMsRef = useRef(0);
  const lastActivityMsRef = useRef(Date.now());
  const diktatCompletedRef = useRef(false);
  const sessionIdRef = useRef<string>('');
  const lessonRunIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const nowMs = Date.now();
    const sessionId = resolveLearningSessionId({ nowMs });
    sessionIdRef.current = sessionId;

    const lessonRunId = entryEventName === 'lesson_started' ? generateLessonRunId() : undefined;
    lessonRunIdRef.current = lessonRunId;
    const unregisterRun = lessonRunId
      ? registerActiveLessonRun({ module, slug, lessonRunId })
      : undefined;

    trackLearningEvent({
      eventName: entryEventName,
      payload: {
        module,
        sessionId,
        ...(lessonRunId ? { lessonRunId } : {}),
        ...(lessonType ? { lessonType } : {}),
        ...(skill ? { skill } : {}),
        ...(slug ? { slug } : {}),
        ...(levelCode ? { levelCode } : {}),
        ...(standardCode ? { standardCode } : {}),
      },
    });

    return () => {
      unregisterRun?.();
    };
  }, [entryEventName, lessonType, levelCode, module, skill, slug, standardCode]);

  useEffect(() => {
    activeMsRef.current = 0;
    lastActivityMsRef.current = Date.now();
    diktatCompletedRef.current = false;

    const flushSessionDuration = (explicitSessionId?: string) => {
      const durationSec = Math.floor(activeMsRef.current / 1000);
      if (durationSec < 1) return;
      activeMsRef.current = 0;
      const targetSessionId =
        explicitSessionId || sessionIdRef.current || resolveLearningSessionId();
      trackLearningEvent({
        eventName: 'learning_session_ended',
        payload: {
          module,
          sessionId: targetSessionId,
          ...(lessonRunIdRef.current ? { lessonRunId: lessonRunIdRef.current } : {}),
          ...(lessonType ? { lessonType } : {}),
          ...(skill ? { skill } : {}),
          ...(slug ? { slug } : {}),
          ...(levelCode ? { levelCode } : {}),
          durationSec,
        },
      });
    };

    const markActive = () => {
      const now = Date.now();
      const idleElapsed = now - lastActivityMsRef.current;
      if (idleElapsed > SESSION_IDLE_TIMEOUT_MS) {
        // Flush any accumulated active seconds under the expiring session before rotating
        flushSessionDuration(sessionIdRef.current);
        sessionIdRef.current = resolveLearningSessionId({ nowMs: now, forceNew: true });
      } else {
        sessionIdRef.current = resolveLearningSessionId({ nowMs: now });
      }
      lastActivityMsRef.current = now;
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        markActive();
      } else {
        flushSessionDuration();
      }
    };

    const onPageHide = () => {
      flushSessionDuration();
    };

    const activityEvents = ['pointerdown', 'keydown', 'mousemove', 'scroll', 'touchstart'] as const;
    for (const evt of activityEvents) {
      window.addEventListener(evt, markActive, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);

    const interval = window.setInterval(() => {
      const delta = computeActiveElapsedDelta({
        isVisible: document.visibilityState === 'visible',
        nowMs: Date.now(),
        lastActivityMs: lastActivityMsRef.current,
      });
      if (delta > 0) {
        activeMsRef.current += delta;
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
      for (const evt of activityEvents) {
        window.removeEventListener(evt, markActive);
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      flushSessionDuration();
    };
  }, [lessonType, levelCode, module, skill, slug]);

  useEffect(() => {
    const container = rootRef.current;
    if (!container || (!trackAudioElements && !trackDiktatActions)) return;

    const resolveCurrentIds = () => {
      const now = Date.now();
      if (!sessionIdRef.current || now - lastActivityMsRef.current > SESSION_IDLE_TIMEOUT_MS) {
        sessionIdRef.current = resolveLearningSessionId({
          nowMs: now,
          forceNew: Boolean(sessionIdRef.current && now - lastActivityMsRef.current > SESSION_IDLE_TIMEOUT_MS),
        });
      }
      lastActivityMsRef.current = now;
      return {
        sessionId: sessionIdRef.current,
        lessonRunId: lessonRunIdRef.current,
      };
    };

    const onPlayCapture = () => {
      if (!trackAudioElements) return;
      const { sessionId, lessonRunId } = resolveCurrentIds();
      trackLearningEvent({
        eventName: 'audio_played',
        payload: {
          module,
          sessionId,
          ...(lessonRunId ? { lessonRunId } : {}),
          ...(lessonType ? { lessonType } : {}),
          ...(skill ? { skill } : {}),
          ...(slug ? { slug } : {}),
          ...(levelCode ? { levelCode } : {}),
        },
      });
    };

    const onClickCapture = (event: MouseEvent) => {
      if (!trackDiktatActions) return;
      const target = event.target instanceof HTMLElement ? event.target.closest('button') : null;
      if (!target) return;
      const text = (target.textContent ?? '').trim().toLowerCase();
      if (text.includes('kiểm tra') || text.includes('hoàn thành')) {
        const { sessionId, lessonRunId } = resolveCurrentIds();
        trackLearningEvent({
          eventName: 'diktat_completed',
          payload: {
            module,
            sessionId,
            ...(lessonRunId ? { lessonRunId } : {}),
            lessonType: lessonType ?? 'diktat',
            skill: skill ?? 'diktat',
            ...(slug ? { slug } : {}),
            ...(levelCode ? { levelCode } : {}),
            completedCheck: true,
          },
        });
        if (!diktatCompletedRef.current) {
          diktatCompletedRef.current = true;
          trackLearningEvent({
            eventName: 'lesson_completed',
            payload: {
              module,
              sessionId,
              ...(lessonRunId ? { lessonRunId } : {}),
              lessonType: lessonType ?? 'diktat',
              skill: skill ?? 'diktat',
              ...(slug ? { slug } : {}),
              ...(levelCode ? { levelCode } : {}),
            },
          });
        }
      }
    };

    if (trackAudioElements) {
      container.addEventListener('play', onPlayCapture, true);
    }
    if (trackDiktatActions) {
      container.addEventListener('click', onClickCapture, true);
    }

    return () => {
      if (trackAudioElements) {
        container.removeEventListener('play', onPlayCapture, true);
      }
      if (trackDiktatActions) {
        container.removeEventListener('click', onClickCapture, true);
      }
    };
  }, [lessonType, levelCode, module, skill, slug, trackAudioElements, trackDiktatActions]);

  const contextValueRef = useRef<LearningTrackerContextValue>({
    getSessionId: () => sessionIdRef.current || resolveLearningSessionId(),
    getLessonRunId: () => lessonRunIdRef.current,
  });

  return (
    <LearningTrackerContext.Provider value={contextValueRef.current}>
      <div ref={rootRef} style={{ display: 'contents' }}>
        {children}
      </div>
    </LearningTrackerContext.Provider>
  );
}
