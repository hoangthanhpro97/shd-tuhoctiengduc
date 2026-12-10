'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { shouldShowGlobalAnnouncementBar, shouldShowHeroAnnouncementBar } from '../../lib/banner-visibility';
import {
  DEFAULT_TOP_ANNOUNCEMENT,
  evaluateAnnouncementSchedule,
  fetchPublicSiteSettings,
  sanitizePublicHref,
  type TopAnnouncementConfig,
} from '../../lib/public-site-settings';
import { trackLearningEvent } from '../../lib/learning-events-client';

const DISMISS_STORAGE_KEY = 'shd-top-announcement-dismissed-at';
const DEFAULT_BANNER_AVATAR =
  'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=120&q=80';

export function TopAnnouncementBar({ placement = 'global' }: { placement?: 'global' | 'hero' }) {
  const pathname = usePathname();
  const [isVisible, setIsVisible] = useState(false);
  const [config, setConfig] = useState<TopAnnouncementConfig>(DEFAULT_TOP_ANNOUNCEMENT);

  const allowed =
    placement === 'hero'
      ? shouldShowHeroAnnouncementBar(pathname)
      : shouldShowGlobalAnnouncementBar(pathname);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    void fetchPublicSiteSettings().then((settings) => {
      if (!active) return;
      const nextConfig = settings.topAnnouncementBar;
      setConfig(nextConfig);
      const schedule = evaluateAnnouncementSchedule(nextConfig.isActive, nextConfig);
      if (!nextConfig.isActive || !schedule.currentlyVisible) {
        setIsVisible(false);
        return;
      }
      try {
        const dismissedAt = window.sessionStorage.getItem(DISMISS_STORAGE_KEY);
        if (dismissedAt && nextConfig.updatedAt && dismissedAt === nextConfig.updatedAt) {
          setIsVisible(false);
          return;
        }
        if (dismissedAt && nextConfig.updatedAt && dismissedAt !== nextConfig.updatedAt) {
          window.sessionStorage.removeItem(DISMISS_STORAGE_KEY);
        }
      } catch {
        // Session storage unavailable
      }
      setIsVisible(true);
    });
    return () => {
      active = false;
    };
  }, [allowed, pathname]);

  const scheduleCheck = evaluateAnnouncementSchedule(config.isActive, config);
  if (!allowed || !config.isActive || !scheduleCheck.currentlyVisible) return null;

  const safeHref = sanitizePublicHref(config.ctaHref, '/de-thi');
  const safeAvatar = config.avatarUrl
    ? sanitizePublicHref(config.avatarUrl, DEFAULT_BANNER_AVATAR)
    : DEFAULT_BANNER_AVATAR;

  const handleDismiss = () => {
    setIsVisible(false);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, config.updatedAt ?? 'dismissed');
    } catch {
      // Ignore storage error
    }
  };

  return (
    <div
      className={
        placement === 'hero'
          ? 'pointer-events-none absolute inset-x-0 top-0 z-20'
          : 'announcement-overlay pointer-events-none'
      }
      data-testid="announcement-slot"
    >
      <aside
        aria-hidden={!isVisible}
        aria-label="Thông báo tuyển sinh khóa học"
        className={`w-full transition-opacity duration-300 ${
          isVisible ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        style={{ backgroundColor: config.backgroundColor }}
        data-testid="announcement-bar"
      >
        <div className="mx-auto flex items-center justify-between px-4 py-2.5 text-xs sm:py-3 sm:text-sm lg:px-8">
          <div className="mx-auto flex min-w-0 items-center gap-2.5">
            <div className="relative shrink-0">
              <img
                src={safeAvatar}
                alt="Giáo viên SHD"
                className="h-11 w-11 shrink-0 rounded-full object-cover shadow-xs ring-2 ring-orange-200/80 sm:h-12 sm:w-12"
              />
              <span className="absolute -bottom-0.5 -right-0.5 text-[10px]">
                {config.badgeEmoji}
              </span>
            </div>
            <div className="truncate font-medium" style={{ color: config.textColor }}>
              <span>{config.text} </span>
              {safeHref.startsWith('https://') ? (
                <a
                  className="ml-1.5 inline-flex items-center gap-1 font-bold hover:underline"
                  style={{ color: config.accentColor }}
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackLearningEvent({
                      eventName: 'cta_clicked',
                      payload: {
                        module: 'growth_cta',
                        campaignKey: 'top_announcement_bar',
                        trackingEvent: 'top_announcement_cta',
                        targetPath: safeHref,
                        slot: 'top_announcement_bar',
                      },
                    })
                  }
                >
                  <span>{config.ctaLabel}</span>
                  <span>→</span>
                </a>
              ) : (
                <Link
                  className="ml-1.5 inline-flex items-center gap-1 font-bold hover:underline"
                  style={{ color: config.accentColor }}
                  href={safeHref}
                  onClick={() =>
                    trackLearningEvent({
                      eventName: 'cta_clicked',
                      payload: {
                        module: 'growth_cta',
                        campaignKey: 'top_announcement_bar',
                        trackingEvent: 'top_announcement_cta',
                        targetPath: safeHref,
                        slot: 'top_announcement_bar',
                      },
                    })
                  }
                >
                  <span>{config.ctaLabel}</span>
                  <span>→</span>
                </Link>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            className="ml-2 shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:text-slate-700"
            aria-label="Đóng thông báo"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18 18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
      </aside>
    </div>
  );
}
