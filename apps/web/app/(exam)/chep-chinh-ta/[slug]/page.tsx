import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LearningEventTracker } from '../../../../components/analytics/LearningEventTracker';
import { DiktatWorkspace } from '../../../../components/diktat/DiktatWorkspace';
import { JsonLd } from '../../../../components/seo/JsonLd';
import { buildPublicMetadata } from '../../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildLearningResourceJsonLd,
} from '../../../../lib/seo/structured-data';
import { getPublishedDiktatPackageBySlug } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const pkg = await getPublishedDiktatPackageBySlug(slug);
  if (pkg) {
    return buildPublicMetadata({
      title: `${pkg.title} — Chép chính tả Diktat ${pkg.level}`,
      description: `${pkg.subtitle} · ${pkg.questionCount} câu luyện nghe chép chính tả Diktat & Shadowing trình độ ${pkg.level} miễn phí tại SHD.`,
      path: `/chep-chinh-ta/${pkg.slug}`,
      keywords: [`Diktat ${pkg.level}`, pkg.title, 'chép chính tả tiếng Đức', 'Shadowing'],
    });
  }
  return buildPublicMetadata({
    title: 'Không tìm thấy bài chép chính tả Diktat',
    description: 'Bài luyện chép chính tả bạn tìm không tồn tại hoặc chưa được xuất bản.',
    path: `/chep-chinh-ta/${slug}`,
    noIndex: true,
  });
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
    <>
      <JsonLd
        id="shd-diktat-detail-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Chép chính tả Diktat', path: '/chep-chinh-ta' },
            { name: pkg.title, path: `/chep-chinh-ta/${pkg.slug}` },
          ]),
          buildLearningResourceJsonLd({
            path: `/chep-chinh-ta/${pkg.slug}`,
            title: pkg.title,
            description: `${pkg.subtitle}. Gồm ${pkg.questionCount} câu luyện nghe chép chính tả Diktat trình độ ${pkg.level}.`,
            learningResourceType: 'Dictation Practice',
            cefrLevel: pkg.level,
            durationMinutes: Math.max(5, Math.ceil(pkg.questionCount * 0.75)),
            keywords: [`Diktat ${pkg.level}`, 'chép chính tả tiếng Đức', 'Shadowing'],
          }),
        ]}
      />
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
    </>
  );
}
