'use client';

import { Suspense, useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { captureAttributionFromLocation } from '../../lib/attribution-client';
import { sanitizePagePath } from '../../lib/attribution-shared';
import {
  generateClientEventId,
  resolveLearningSessionId,
  trackLearningEvent,
} from '../../lib/learning-events-client';

function AttributionRouteObserver() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams?.toString() ?? '';
  const lastTrackedKeyRef = useRef<string>('');

  useEffect(() => {
    const routeKey = `${pathname ?? '/'}?${searchKey}`;
    const attribution = captureAttributionFromLocation();
    if (lastTrackedKeyRef.current === routeKey) {
      return;
    }
    lastTrackedKeyRef.current = routeKey;

    const sessionId = resolveLearningSessionId();
    const cleanPath = sanitizePagePath(pathname ?? '/') ?? '/';

    trackLearningEvent({
      eventName: 'page_feature_opened',
      payload: {
        eventId: generateClientEventId(),
        sessionId,
        module: 'web_navigation',
        trackingEvent: 'page_view',
        pagePath: cleanPath,
        ...(attribution.triggerContentSlug ? { triggerContentSlug: attribution.triggerContentSlug } : {}),
        ...(attribution.channelGroup ? { channelGroup: attribution.channelGroup } : {}),
        ...(attribution.deviceType ? { deviceType: attribution.deviceType } : {}),
      },
    });
  }, [pathname, searchKey]);

  return null;
}

export function WebAttributionTracker() {
  return (
    <Suspense fallback={null}>
      <AttributionRouteObserver />
    </Suspense>
  );
}
