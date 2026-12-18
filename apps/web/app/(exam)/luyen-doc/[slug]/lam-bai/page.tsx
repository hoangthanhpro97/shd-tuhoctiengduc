import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LearningEventTracker } from '../../../../../components/analytics/LearningEventTracker';
import { NOINDEX_ROBOTS } from '../../../../../lib/seo/metadata';
import { getPublicExamBySlug } from '../../../../../lib/server/exam-service';
import { getPublishedSkillExercise } from '../../../../../lib/server/learning-content-service';
import { ExamWorkstationCore } from '../../../../../components/exam-room/core/ExamWorkstationCore';
import { convertSkillExerciseToWorkstationPayload } from '../../../../../components/exam-room/core/payloadConverter';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const item = await getPublishedSkillExercise('Lesen', slug);
  return {
    title: item ? `Luyện đọc: ${item.title}` : 'Luyện đọc Lesen',
    robots: NOINDEX_ROBOTS,
  };
}

export default async function PracticeReadingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = await getPublishedSkillExercise('Lesen', slug);
  if (!item) notFound();

  const sourceExam = item.sourceExamSlug ? await getPublicExamBySlug(item.sourceExamSlug) : null;
  const payload = convertSkillExerciseToWorkstationPayload(item, sourceExam);

  return (
    <LearningEventTracker
      module="lesen"
      lessonType="lesen"
      skill="lesen"
      slug={slug}
      levelCode={item.level}
      entryEventName="lesson_started"
    >
      <ExamWorkstationCore initialPayload={payload} />
    </LearningEventTracker>
  );
}
