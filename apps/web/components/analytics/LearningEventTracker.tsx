'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import type { ClientLearningEventName } from '../../lib/learning-events-contract';
import {
  computeActiveElapsedDelta,
  trackLearningEvent,
} from '../../lib/learning-events-client';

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

  useEffect(() => {
    trackLearningEvent({
      eventName: entryEventName,
      payload: {
        module,
        ...(lessonType ? { lessonType } : {}),
        ...(skill ? { skill } : {}),
        ...(slug ? { slug } : {}),
        ...(levelCode ? { levelCode } : {}),
        ...(standardCode ? { standardCode } : {}),
      },
    });
  }, [entryEventName, lessonType, levelCode, module, skill, slug, standardCode]);

  useEffect(() => {
    activeMsRef.current = 0;
    lastActivityMsRef.current = Date.now();
    diktatCompletedRef.current = false;

    const markActive = () => {
      lastActivityMsRef.current = Date.now();
    };

    const flushSessionDuration = () => {
      const durationSec = Math.floor(activeMsRef.current / 1000);
      if (durationSec < 1) return;
      activeMsRef.current = 0;
      trackLearningEvent({
        eventName: 'learning_session_ended',
        payload: {
          module,
          ...(lessonType ? { lessonType } : {}),
          ...(skill ? { skill } : {}),
          ...(slug ? { slug } : {}),
          ...(levelCode ? { levelCode } : {}),
          durationSec,
        },
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        markActive();
      } else {
        flushSessionDuration();
      }
    };

    const activityEvents = ['pointerdown', 'keydown', 'mousemove', 'scroll', 'touchstart'] as const;
    for (const evt of activityEvents) {
      window.addEventListener(evt, markActive, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushSessionDuration);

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
      window.removeEventListener('pagehide', flushSessionDuration);
      flushSessionDuration();
    };
  }, [lessonType, levelCode, module, skill, slug]);

  useEffect(() => {
    const container = rootRef.current;
    if (!container || (!trackAudioElements && !trackDiktatActions)) return;

    const onPlayCapture = () => {
      if (!trackAudioElements) return;
      lastActivityMsRef.current = Date.now();
      trackLearningEvent({
        eventName: 'audio_played',
        payload: {
          module,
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
        lastActivityMsRef.current = Date.now();
        trackLearningEvent({
          eventName: 'diktat_completed',
          payload: {
            module,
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

  return (
    <div ref={rootRef} style={{ display: 'contents' }}>
      {children}
    </div>
  );
}
