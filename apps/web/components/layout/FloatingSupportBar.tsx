'use client';

import { ArrowUp, Star } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { shouldShowPromoBanners } from '../../lib/banner-visibility';
import {
  DEFAULT_FLOATING_SUPPORT,
  fetchPublicSiteSettings,
  type FloatingSupportConfig,
} from '../../lib/public-site-settings';

type RailModuleConfig = {
  id: string;
  href: string;
  label: string;
  lines: string[];
  bobDelay: string;
  frontClass: string;
  rimClass: string;
  boxClass: string;
  textClass: string;
  renderPeek: () => ReactNode;
};

function ReviewScorePeek() {
  return (
    <>
      <div className="shd-rail-peek is-left flex h-[23px] w-[18px] flex-col items-center justify-start rounded-t-md border border-slate-200/90 bg-white pt-0.5 shadow-sm sm:h-[37px] sm:w-[27px] sm:rounded-t-lg sm:pt-1">
        <span className="text-[4px] font-bold tracking-tight text-slate-500 sm:text-[5.5px]">ÖSD</span>
        <span className="mt-0.5 text-[6px] font-black leading-none text-[#da2527] sm:text-[8.5px]">B1</span>
      </div>
      <div className="shd-rail-peek is-center z-[1] flex h-[26px] w-[16px] flex-col items-center justify-start gap-0.5 rounded-t-md border border-slate-200/90 bg-white pt-1 shadow-sm sm:h-[40px] sm:w-[24px] sm:rounded-t-lg sm:pt-1">
        {[0, 1, 2].map((starIdx) => (
          <Star
            key={starIdx}
            className="h-1.5 w-1.5 fill-amber-400 text-amber-400 sm:h-2 sm:w-2"
            aria-hidden="true"
          />
        ))}
      </div>
      <div className="shd-rail-peek is-right flex h-[23px] w-[18px] flex-col items-center justify-start rounded-t-md border border-slate-200/90 bg-white pt-0.5 shadow-sm sm:h-[37px] sm:w-[27px] sm:rounded-t-lg sm:pt-1">
        <span className="text-[4px] font-bold tracking-tight text-slate-500 sm:text-[5.5px]">Goethe</span>
        <span className="mt-0.5 text-[6px] font-black leading-none text-[#da2527] sm:text-[8.5px]">B2</span>
      </div>
    </>
  );
}

function VocationalCareerPeek() {
  return (
    <>
      <div className="shd-rail-peek is-left flex h-[22px] w-[17px] flex-col overflow-hidden rounded-t border border-slate-200 bg-white p-0.5 shadow-sm sm:h-[36px] sm:w-[26px] sm:rounded-t-md sm:p-1">
        <div className="flex h-[1.5px] w-full overflow-hidden rounded-full sm:h-[2px]">
          <span className="flex-1 bg-slate-900" />
          <span className="flex-1 bg-[#da2527]" />
          <span className="flex-1 bg-amber-400" />
        </div>
        <span className="mt-0.5 text-[3.5px] font-black tracking-tight text-slate-700 sm:mt-1 sm:text-[5px]">DE</span>
        <span className="mt-0.5 block h-[1.5px] w-2.5 rounded bg-slate-300 sm:w-3.5" />
      </div>
      <div className="shd-rail-peek is-center z-[1] flex h-[25px] w-[21px] flex-col items-center justify-start rounded-t border border-amber-200 bg-gradient-to-b from-amber-50 to-white pt-0.5 shadow-sm sm:h-[40px] sm:w-[30px] sm:rounded-t-md sm:pt-1">
        <span className="text-[6px] font-black leading-none text-emerald-700 sm:text-[8.5px]">€</span>
        <span className="mt-0.5 text-[3.5px] font-extrabold uppercase tracking-tight text-amber-800 sm:text-[5px]">
          Lương
        </span>
        <span className="mt-0.5 block h-[1.5px] w-3 rounded bg-emerald-600/35 sm:w-4" />
      </div>
      <div className="shd-rail-peek is-right flex h-[22px] w-[17px] flex-col items-center justify-start rounded-t border border-emerald-200 bg-emerald-50/90 p-0.5 pt-1 shadow-sm sm:h-[36px] sm:w-[26px] sm:rounded-t-md sm:p-1">
        <span className="text-[4px] font-black text-emerald-800 sm:text-[5.5px]">B1</span>
        <span className="mt-0.5 block h-[1.5px] w-2.5 rounded bg-emerald-600/40 sm:mt-1 sm:w-3.5" />
        <span className="mt-0.5 block h-[1.5px] w-2 rounded bg-emerald-500/30 sm:w-2.5" />
      </div>
    </>
  );
}

function RecognitionDiplomaPeek() {
  return (
    <>
      <div className="shd-rail-peek is-left flex h-[23px] w-[17px] flex-col overflow-hidden rounded-t-sm border border-slate-200 bg-[#fffdf9] shadow-sm sm:h-[36px] sm:w-[26px]">
        <div className="flex h-[2px] w-full sm:h-[2.5px]">
          <span className="flex-1 bg-slate-900" />
          <span className="flex-1 bg-[#da2527]" />
          <span className="flex-1 bg-amber-400" />
        </div>
        <div className="flex-1 p-0.5 sm:p-1">
          <span className="block h-[1.5px] w-2.5 rounded bg-slate-400 sm:w-3.5" />
          <span className="mt-0.5 block h-[1.5px] w-2 rounded bg-slate-200 sm:w-2.5" />
        </div>
      </div>
      <div className="shd-rail-peek is-center z-[1] flex h-[26px] w-[21px] flex-col items-center overflow-hidden rounded-t-sm border border-indigo-200 bg-gradient-to-b from-indigo-50/70 to-white p-0.5 shadow-sm sm:h-[40px] sm:w-[30px] sm:p-1">
        <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-amber-400 ring-1 ring-amber-200 sm:h-2.5 sm:w-2.5" />
        <span className="mt-0.5 text-[3.5px] font-black uppercase tracking-tight text-indigo-800 sm:text-[4.5px]">
          Văn bằng
        </span>
        <span className="mt-0.5 block h-[1.5px] w-3 rounded bg-indigo-300 sm:w-4" />
      </div>
      <div className="shd-rail-peek is-right flex h-[23px] w-[17px] flex-col items-center justify-start rounded-t-sm border border-violet-200 bg-violet-50/80 p-0.5 pt-1 shadow-sm sm:h-[36px] sm:w-[26px] sm:p-1">
        <span className="text-[4px] font-black text-violet-800 sm:text-[5.5px]">DE</span>
        <span className="mt-0.5 block h-[1.5px] w-2.5 rounded bg-violet-400/50 sm:mt-1 sm:w-3.5" />
        <span className="mt-0.5 block h-[1.5px] w-2 rounded bg-violet-300/60 sm:w-2.5" />
      </div>
    </>
  );
}

function MessengerIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current sm:h-[19px] sm:w-[19px]" aria-hidden="true">
      <path d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.14.26.35.27.57l.05 1.78c.02.57.61.94 1.13.71l1.98-.88c.17-.08.36-.1.54-.05.91.25 1.88.39 2.89.39 5.64 0 10-4.13 10-9.7C22 6.13 17.64 2 12 2Zm1.02 12.97-2.55-2.72-4.97 2.72 5.47-5.8 2.61 2.72 4.91-2.72-5.47 5.8Z" />
    </svg>
  );
}

const railModules: RailModuleConfig[] = [
  {
    id: 'rail-review',
    href: '/de-thi',
    label: 'Điểm & Review',
    lines: ['Điểm &', 'Review'],
    bobDelay: '0s',
    frontClass: 'bg-gradient-to-br from-emerald-600 to-emerald-700',
    rimClass: 'border-emerald-500/45',
    boxClass: 'min-h-[40px] w-[74px] sm:min-h-[56px] sm:w-[98px]',
    textClass: 'text-[12.5px] sm:text-[15px]',
    renderPeek: () => <ReviewScorePeek />,
  },
  {
    id: 'rail-vocational',
    href: '#shd-consult',
    label: 'Du Học Nghề có Lương',
    lines: ['Du Học Nghề', 'có Lương'],
    bobDelay: '-1.8s',
    frontClass: 'bg-gradient-to-br from-[#da2527] to-[#b81e20]',
    rimClass: 'border-[#da2527]/45',
    boxClass: 'min-h-[38px] w-[74px] sm:min-h-[54px] sm:w-[98px]',
    textClass: 'text-[8.8px] sm:text-[11px]',
    renderPeek: () => <VocationalCareerPeek />,
  },
  {
    id: 'rail-recognition',
    href: '/de-thi',
    label: 'Tốt Nghiệp ở Việt Nam Làm việc tại Đức',
    lines: ['Tốt Nghiệp', 'ở Việt Nam', 'Làm việc', 'tại Đức'],
    bobDelay: '-3.5s',
    frontClass: 'bg-gradient-to-br from-indigo-600 to-violet-700',
    rimClass: 'border-indigo-500/45',
    boxClass: 'min-h-[54px] w-[74px] sm:min-h-[74px] sm:w-[98px]',
    textClass: 'text-[9.5px] sm:text-[12px]',
    renderPeek: () => <RecognitionDiplomaPeek />,
  },
];

function splitLabelLines(label: string, defaultLines: string[]): string[] {
  const defaultJoined = defaultLines.join(' ');
  if (label.trim() === defaultJoined) return defaultLines;
  const words = label.trim().split(/\s+/u);
  if (words.length <= 2) return [label.trim()];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}

export function FloatingSupportBar() {
  const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const pathname = usePathname();
  const router = useRouter();
  const [config, setConfig] = useState<FloatingSupportConfig>(DEFAULT_FLOATING_SUPPORT);
  const allowed = shouldShowPromoBanners(pathname);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    void fetchPublicSiteSettings().then((settings) => {
      if (active) {
        setConfig(settings.floatingSupportBar);
      }
    });
    return () => {
      active = false;
    };
  }, [allowed, pathname]);

  if (!allowed || !config.isActive) return null;

  const dynamicModules = railModules.map((mod) => {
    if (mod.id === 'rail-review') {
      return { ...mod, label: config.primaryLabel, href: config.primaryHref, lines: splitLabelLines(config.primaryLabel, mod.lines) };
    }
    if (mod.id === 'rail-vocational') {
      return { ...mod, label: config.secondaryLabel, href: config.secondaryHref, lines: splitLabelLines(config.secondaryLabel, mod.lines) };
    }
    return { ...mod, label: config.tertiaryLabel, href: config.tertiaryHref, lines: splitLabelLines(config.tertiaryLabel, mod.lines) };
  });

  return (
    <aside aria-label="Hỗ trợ học viên trực tuyến" className="select-none">
      {/* Upper Feature Rail: Docked on Right Margin */}
      {config.showModules && (
        <div className="fixed bottom-[152px] right-0 z-40 flex flex-col items-end gap-1.5 sm:bottom-auto sm:top-[29%] sm:gap-3">
          {dynamicModules.map((mod) => (
            <Link
              key={mod.id}
              href={mod.href}
              aria-label={mod.label}
              onClick={(event) => {
                if (!mod.href.startsWith('#')) return;
                event.preventDefault();
                const target = document.getElementById(mod.href.slice(1));
                if (target) {
                  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                } else {
                  router.push('/tai-khoan-pro');
                }
              }}
              className="shd-rail-card shd-rail-bob group relative block pt-2 focus:outline-none sm:pt-5"
              style={{ animationDelay: mod.bobDelay }}
            >
              {/* Fanned mini preview cards peeking behind the main front block */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-1 top-0 z-0 flex h-[26px] items-end justify-center -space-x-1 sm:h-[42px]"
              >
                {mod.renderPeek()}
              </div>

              {/* Colored outer rim + crisp white tray creating stacked card depth */}
              <div className="relative z-10">
                <div
                  aria-hidden="true"
                  className={`shd-rail-rim pointer-events-none absolute inset-0 rounded-l-[10px] rounded-r-none border bg-white/75 sm:rounded-l-[15px] ${mod.rimClass}`}
                />
                <div className="shd-rail-tray relative rounded-l-[9px] bg-white p-[2.5px] pr-0.5 shadow-[0_8px_18px_-6px_rgba(15,23,42,0.18)] ring-1 ring-slate-200/80 sm:rounded-l-[14px] sm:p-[4px] sm:pr-0.5">
                  <span
                    className={`flex flex-col items-center justify-center rounded-l-[7px] rounded-r px-1 py-1 text-center font-extrabold leading-[1.18] tracking-[-0.01em] text-white shadow-inner sm:rounded-l-[10px] sm:rounded-r-md sm:px-1.5 sm:py-1.5 ${mod.boxClass} ${mod.frontClass} ${mod.textClass}`}
                  >
                    {mod.lines.map((line) => (
                      <span key={line} className="whitespace-nowrap">
                        {line}
                      </span>
                    ))}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Bottom-Right Contact & Scroll Utility Cluster */}
      <div className="fixed bottom-24 right-2 z-40 flex flex-row items-center gap-1.5 sm:bottom-6 sm:right-3 sm:flex-col sm:items-end sm:gap-2.5">
        {config.showMessenger && (
          <a
            href={config.messengerHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-tr from-[#006AFF] to-[#00B2FF] text-white shadow-[0_6px_18px_-4px_rgba(0,106,255,0.48)] ring-2 ring-white transition-all duration-200 hover:scale-105 sm:h-10 sm:w-10"
            title="Chat Messenger với SHD"
            aria-label="Chat Messenger với SHD"
          >
            <MessengerIcon />
          </a>
        )}
        {config.showZalo && (
          <a
            href={config.zaloHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-[9px] font-black text-white shadow-[0_6px_16px_-4px_rgba(37,99,235,0.45)] ring-2 ring-white transition-all duration-200 hover:scale-105 hover:bg-blue-700 sm:h-10 sm:w-10 sm:text-[11px]"
            title="Chat Zalo với Cố vấn Học thuật SHD"
          >
            Zalo
          </a>
        )}
        <button
          type="button"
          onClick={scrollToTop}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/90 bg-white/95 text-slate-700 shadow-[0_6px_16px_-4px_rgba(15,23,42,0.14)] backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50 sm:h-10 sm:w-10"
          title="Lên đầu trang"
          aria-label="Lên đầu trang"
        >
          <ArrowUp className="h-3.5 w-3.5 sm:h-[18px] sm:w-[18px]" strokeWidth={2.3} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}