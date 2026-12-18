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
  const item = await getPublishedSkillExercise('Lesen', slug);
  if (!item) {
    return buildPublicMetadata({
      title: 'Không tìm thấy bài luyện đọc',
      description: 'Bài luyện đọc Lesen bạn yêu cầu không tồn tại hoặc chưa được xuất bản.',
      path: `/luyen-doc/${slug}`,
      noIndex: true,
    });
  }
  return buildPublicMetadata({
    title: `${item.title} — Luyện đọc Lesen ${item.level}`,
    description: `${item.description} Luyện đọc ${item.provider} ${item.level} (${item.teil}, ${item.questions} câu) miễn phí kèm phân tích SHD Kontext-Methode.`,
    path: `/luyen-doc/${item.slug}`,
    keywords: [item.title, `${item.provider} ${item.level} Lesen`, item.teil, 'SHD Kontext-Methode'],
  });
}

export default async function ReadingDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const legacy = /^(osd|goethe)-(b1|b2)$/i.exec(slug);
  if (legacy) redirect(`/luyen-doc/${legacy[1].toLowerCase()}#${legacy[2].toLowerCase()}`);
  const item = await getPublishedSkillExercise('Lesen', slug);
  if (!item) notFound();
  return (
    <>
      <JsonLd
        id="shd-lesen-detail-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Luyện đọc Lesen', path: '/luyen-doc' },
            { name: item.title, path: `/luyen-doc/${item.slug}` },
          ]),
          buildLearningResourceJsonLd({
            path: `/luyen-doc/${item.slug}`,
            title: item.title,
            description: item.description,
            learningResourceType: `Lesen ${item.teil}`,
            cefrLevel: item.level,
            keywords: [`${item.provider} ${item.level}`, 'Lesen', item.teil],
          }),
        ]}
      />
      <LearningDetail exercise={item} />
    </>
  );
}
