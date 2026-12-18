import type { Metadata } from 'next';
import { NOINDEX_ROBOTS } from '../../../lib/seo/metadata';

export const metadata: Metadata = {
  title: 'Tài khoản & Hồ sơ học viên',
  robots: NOINDEX_ROBOTS,
};

export default function AccountLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <>{children}</>;
}
