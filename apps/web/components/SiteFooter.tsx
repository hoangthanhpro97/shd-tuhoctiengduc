'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  DEFAULT_NAVIGATION_FOOTER,
  fetchPublicSiteSettings,
  sanitizeContactHref,
  type NavigationFooterClientConfig,
} from '../lib/public-site-settings';
import { EXAM_TRADEMARK_DISCLAIMER } from '../lib/seo/metadata';

export function SiteFooter({
  defaultHotline,
  defaultAddress,
  initialConfig,
}: {
  defaultHotline?: string;
  defaultAddress?: string;
  initialConfig?: NavigationFooterClientConfig;
} = {}) {
  const [navFooter, setNavFooter] = useState<NavigationFooterClientConfig>(
    initialConfig ?? DEFAULT_NAVIGATION_FOOTER,
  );

  useEffect(() => {
    if (initialConfig) return;
    let active = true;
    void fetchPublicSiteSettings().then((settings) => {
      if (active) {
        setNavFooter(settings.navigationFooterConfig);
      }
    });
    return () => {
      active = false;
    };
  }, [initialConfig]);

  const activeConfig = navFooter.isActive ? navFooter : DEFAULT_NAVIGATION_FOOTER;
  const hotline = activeConfig.hotline.trim() || defaultHotline || '';
  const address = activeConfig.address.trim() || defaultAddress || '';
  const contactEmail = activeConfig.contactEmail.trim();
  const visibleEcosystem = activeConfig.ecosystemLinks.filter((item) => item.isVisible);
  const privacyHref = sanitizeContactHref(activeConfig.privacyHref, '/de-thi');
  const termsHref = sanitizeContactHref(activeConfig.termsHref, '/tai-khoan');

  return (
    <footer className="mt-20 border-t border-slate-800/80 bg-[#0f172a] text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-lg font-black tracking-tight text-white"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#da2527] text-xs font-black text-white">
                SHD
              </span>
              <span>SHD Tự học tiếng Đức</span>
            </Link>
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-slate-400 sm:text-sm">
              {activeConfig.footerTagline}
            </p>
            {hotline && <p className="mt-3 text-xs text-slate-400">Hotline: {hotline}</p>}
            {contactEmail && (
              <p className="mt-1 text-xs text-slate-400">
                Email:{' '}
                <a
                  href={sanitizeContactHref(`mailto:${contactEmail}`, '/')}
                  className="hover:text-white"
                >
                  {contactEmail}
                </a>
              </p>
            )}
            {address && <p className="mt-1 text-xs text-slate-400">Địa chỉ: {address}</p>}
            {visibleEcosystem.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                {visibleEcosystem.map((eco) => {
                  const safeHref = sanitizeContactHref(eco.href, 'https://shdeducation.vn');
                  const isExternal = safeHref.startsWith('https://');
                  return isExternal ? (
                    <a
                      key={eco.id}
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="transition-colors hover:text-white"
                    >
                      {eco.label}
                    </a>
                  ) : (
                    <Link key={eco.id} href={safeHref} className="transition-colors hover:text-white">
                      {eco.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
              Luyện thi chuẩn Đức – Áo
            </h3>
            <ul className="mt-4 space-y-2.5 text-xs text-slate-400">
              <li>
                <Link href="/de-thi" className="transition-colors hover:text-white">
                  Kho đề ÖSD &amp; Goethe Online-Test
                </Link>
              </li>
              <li>
                <Link href="/de-thi/goethe" className="transition-colors hover:text-white">
                  Goethe-Zertifikat B1
                </Link>
              </li>
              <li>
                <Link href="/de-thi/osd" className="transition-colors hover:text-white">
                  ÖSD Zertifikat B1 &amp; B2
                </Link>
              </li>
              <li>
                <Link href="/de-thi/telc" className="transition-colors hover:text-white">
                  telc Deutsch (A1–B2)
                </Link>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
              Rèn 4 kỹ năng
            </h3>
            <ul className="mt-4 space-y-2.5 text-xs text-slate-400">
              <li>
                <Link href="/luyen-nghe" className="transition-colors hover:text-white">
                  Luyện nghe Hören
                </Link>
              </li>
              <li>
                <Link href="/luyen-doc" className="transition-colors hover:text-white">
                  Luyện đọc Lesen
                </Link>
              </li>
              <li>
                <Link href="/chep-chinh-ta" className="transition-colors hover:text-white">
                  Nghe chép Diktat
                </Link>
              </li>
              <li>
                <Link href="/bai-mau" className="transition-colors hover:text-white">
                  Bài mẫu Schreiben &amp; Sprechen
                </Link>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
              Học tập &amp; Tài khoản
            </h3>
            <ul className="mt-4 space-y-2.5 text-xs text-slate-400">
              <li>
                <Link href="/hoc-tap" className="transition-colors hover:text-white">
                  Không gian học tập
                </Link>
              </li>
              <li>
                <Link href="/tai-khoan" className="transition-colors hover:text-white">
                  Tiến độ &amp; Lịch sử
                </Link>
              </li>
              <li>
                <Link href="/tai-khoan-pro" className="transition-colors hover:text-white">
                  Gia hạn miễn phí
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <p className="mt-10 border-t border-slate-800/80 pt-5 text-[11px] leading-relaxed text-slate-400">
          {EXAM_TRADEMARK_DISCLAIMER}
        </p>

        <div className="mt-5 flex flex-col items-start justify-between gap-3 border-t border-slate-800 pt-5 text-[11px] text-slate-500 sm:flex-row sm:items-center">
          <span>{activeConfig.copyrightText}</span>
          <div className="flex items-center gap-4">
            <Link href={privacyHref} className="hover:text-slate-300">
              {activeConfig.privacyLabel}
            </Link>
            <Link href={termsHref} className="hover:text-slate-300">
              {activeConfig.termsLabel}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
