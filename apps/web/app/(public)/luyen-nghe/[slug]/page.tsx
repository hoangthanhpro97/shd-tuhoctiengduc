import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { LearningDetail } from '../../../../components/learning/LearningDetail';
import { JsonLd } from '../../../../components/seo/JsonLd';
import { buildPublicMetadata } from '../../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildLearningResourceJsonLd,
} from '../../../../lib/seo/structured-data';
import { getPublishedSkillExercise } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const item = await getPublishedSkillExercise('Hoeren', slug);
  if (!item) {
    return buildPublicMetadata({
      title: 'Không tìm thấy bài luyện nghe',
      description: 'Bài luyện nghe Hören bạn yêu cầu không tồn tại hoặc chưa được xuất bản.',
      path: `/luyen-nghe/${slug}`,
      noIndex: true,
    });
  }
  return buildPublicMetadata({
    title: `${item.title} — Luyện nghe Hören ${item.level}`,
    description: `${item.description} Luyện nghe ${item.provider} ${item.level} (${item.teil}, ${item.questions} câu) miễn phí kèm audio, transcript và SHD Kontext-Methode.`,
    path: `/luyen-nghe/${item.slug}`,
    keywords: [item.title, `${item.provider} ${item.level} Hören`, item.teil, 'SHD Kontext-Methode'],
  });
}

export default async function ListeningDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const legacy = /^(osd|goethe)-(b1|b2)$/i.exec(slug);
  if (legacy) redirect(`/luyen-nghe/${legacy[1].toLowerCase()}#${legacy[2].toLowerCase()}`);
  const item = await getPublishedSkillExercise('Hoeren', slug);
  if (!item) notFound();
  return (
    <>
      <JsonLd
        id="shd-hoeren-detail-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Luyện nghe Hören', path: '/luyen-nghe' },
            { name: item.title, path: `/luyen-nghe/${item.slug}` },
          ]),
          buildLearningResourceJsonLd({
            path: `/luyen-nghe/${item.slug}`,
            title: item.title,
            description: item.description,
            learningResourceType: `Hören ${item.teil}`,
            cefrLevel: item.level,
            keywords: [`${item.provider} ${item.level}`, 'Hören', item.teil],
          }),
        ]}
      />
      <LearningDetail exercise={item} />
    </>
  );
}
