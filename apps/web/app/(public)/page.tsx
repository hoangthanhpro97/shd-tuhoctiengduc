import type { Metadata } from 'next';
import { HomePage } from '../../components/HomePage';
import { JsonLd } from '../../components/seo/JsonLd';
import {
  SITE_DEFAULT_DESCRIPTION,
  SITE_DEFAULT_TITLE,
  buildPublicMetadata,
} from '../../lib/seo/metadata';
import { buildLearningResourceJsonLd } from '../../lib/seo/structured-data';

export const metadata: Metadata = buildPublicMetadata({
  title: SITE_DEFAULT_TITLE,
  description: SITE_DEFAULT_DESCRIPTION,
  path: '/',
  useAbsoluteTitle: true,
  keywords: [
    'SHD Tự học tiếng Đức',
    'ÖSD B1',
    'ÖSD B2',
    'Goethe-Zertifikat B1',
    'telc Deutsch',
    'Diktat B1',
    'SHD Kontext-Methode',
    'tự học tiếng Đức miễn phí',
  ],
});

export default function Page() {
  return (
    <>
      <JsonLd
        id="shd-home-course-jsonld"
        data={buildLearningResourceJsonLd({
          path: '/',
          title: 'Chương trình tự học tiếng Đức 4 kỹ năng miễn phí (CEFR A1–B2)',
          description: SITE_DEFAULT_DESCRIPTION,
          resourceType: 'Course',
          learningResourceType: 'Self-study Platform',
          cefrLevel: 'A1-B2',
          keywords: ['ÖSD B1', 'ÖSD B2', 'Goethe B1', 'Diktat B1', 'SHD Kontext-Methode'],
          about: ['ÖSD Zertifikat', 'Goethe-Zertifikat', 'Diktat', 'Lesen', 'Hören', 'Schreiben', 'Sprechen'],
        })}
      />
      <HomePage />
    </>
  );
}
