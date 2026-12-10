import { notFound } from 'next/navigation';
import { LearningEventTracker } from '../../../../../components/analytics/LearningEventTracker';
import { getPublicExamBySlug } from '../../../../../lib/server/exam-service';
import { getPublishedSkillExercise } from '../../../../../lib/server/learning-content-service';
import { ExamWorkstationCore } from '../../../../../components/exam-room/core/ExamWorkstationCore';
import { convertSkillExerciseToWorkstationPayload } from '../../../../../components/exam-room/core/payloadConverter';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = await getPublishedSkillExercise('Hoeren', slug);
  return {
    title: item ? `Luyện nghe: ${item.title} | SHD Tự học tiếng Đức` : 'Luyện nghe Hören',
  };
}

export default async function PracticeListeningPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = await getPublishedSkillExercise('Hoeren', slug);
  if (!item) notFound();

  const sourceExam = item.sourceExamSlug ? await getPublicExamBySlug(item.sourceExamSlug) : null;
  const payload = convertSkillExerciseToWorkstationPayload(item, sourceExam);

  return (
    <LearningEventTracker
      module="hoeren"
      lessonType="hoeren"
      skill="hoeren"
      slug={slug}
      levelCode={item.level}
      entryEventName="lesson_started"
      trackAudioElements
    >
      <ExamWorkstationCore initialPayload={payload} />
    </LearningEventTracker>
  );
}
