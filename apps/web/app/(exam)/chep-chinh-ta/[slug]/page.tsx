import { notFound } from 'next/navigation';
import { LearningEventTracker } from '../../../../components/analytics/LearningEventTracker';
import { DiktatWorkspace } from '../../../../components/diktat/DiktatWorkspace';
import { getPublishedDiktatPackageBySlug } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const pkg = await getPublishedDiktatPackageBySlug(slug);
  if (pkg) {
    return {
      title: `${pkg.title} | Chép chính tả Diktat SHD`,
      description: `${pkg.subtitle} · ${pkg.questionCount} câu trình độ B1.`,
    };
  }
  return { title: 'Chép chính tả Diktat | SHD Tự học tiếng Đức' };
}

export default async function DiktatPracticeRoomPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const pkg = await getPublishedDiktatPackageBySlug(slug);
  if (!pkg) notFound();

  return (
    <LearningEventTracker
      module="diktat"
      lessonType="diktat"
      skill="diktat"
      slug={pkg.slug}
      levelCode={pkg.level}
      entryEventName="lesson_started"
      trackAudioElements
      trackDiktatActions
    >
      <DiktatWorkspace exercise={pkg} />
    </LearningEventTracker>
  );
}
