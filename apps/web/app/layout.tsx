import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { FloatingSupportBar } from '../components/layout/FloatingSupportBar';
import { WebAttributionTracker } from '../components/analytics/WebAttributionTracker';
import {
  DEFAULT_OG_IMAGE,
  SITE_DEFAULT_DESCRIPTION,
  SITE_DEFAULT_TITLE,
  SITE_NAME,
  getSiteUrl,
  toAbsoluteUrl,
} from '../lib/seo/metadata';

const montserrat = localFont({
  src: [
    { path: './fonts/montserrat/montserrat-400.ttf', weight: '400', style: 'normal' },
    { path: './fonts/montserrat/montserrat-500.ttf', weight: '500', style: 'normal' },
    { path: './fonts/montserrat/montserrat-600.ttf', weight: '600', style: 'normal' },
    { path: './fonts/montserrat/montserrat-700.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-montserrat',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: SITE_DEFAULT_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DEFAULT_DESCRIPTION,
  applicationName: SITE_NAME,
  alternates: {
    canonical: getSiteUrl(),
    languages: {
      'vi-VN': getSiteUrl(),
      'x-default': getSiteUrl(),
    },
  },
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    siteName: SITE_NAME,
    title: SITE_DEFAULT_TITLE,
    description: SITE_DEFAULT_DESCRIPTION,
    url: getSiteUrl(),
    images: [{ url: toAbsoluteUrl(DEFAULT_OG_IMAGE), alt: SITE_NAME }],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_DEFAULT_TITLE,
    description: SITE_DEFAULT_DESCRIPTION,
    images: [toAbsoluteUrl(DEFAULT_OG_IMAGE)],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi" className={montserrat.variable}>
      <body className="font-sans antialiased bg-slate-50 text-slate-900"><WebAttributionTracker />{children}<FloatingSupportBar /></body>
    </html>
  );
}
