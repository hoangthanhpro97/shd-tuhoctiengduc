import type { Metadata } from 'next';
import { NOINDEX_ROBOTS } from '../../../../lib/seo/metadata';

export const metadata: Metadata = {
  title: 'Phòng thi trực tuyến',
  robots: NOINDEX_ROBOTS,
};

export default function AttemptLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <>{children}</>;
}
