import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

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
  title: 'SHD Admin Portal · Quản trị Tự học tiếng Đức',
  description: 'Cổng quản trị độc lập SHD Education (KPI, Lead CRM, Audit Log & Cấu hình Banner).',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi" className={montserrat.variable}>
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased">{children}</body>
    </html>
  );
}
