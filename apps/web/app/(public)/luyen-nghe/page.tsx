import { SkillCatalogLayout } from '../../../components/learning/SkillCatalogLayout';
import { listPublishedSkillExercises } from '../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata = {
  title: 'Luyện Hören chuẩn Goethe & ÖSD miễn phí | SHD Tự Học Tiếng Đức',
  description: 'Goethe & ÖSD Modelltests Hören miễn phí tại SHD Tự Học Tiếng Đức: đề thi, audio, transcript, answer key, giải thích chi tiết từ vựng đi kèm và trải nghiệm làm bài thi thử như trên máy.',
};

export default async function ListeningPage() {
  return <SkillCatalogLayout skill="Hoeren" exercises={await listPublishedSkillExercises('Hoeren')} />;
}
