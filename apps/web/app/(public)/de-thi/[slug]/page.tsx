import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getPublicExamBySlug } from '../../../../lib/server/exam-service';
import { listPublicExamsByProviderLevel } from '../../../../lib/server/catalog-service';
import { ComingSoonPlaceholder, getComingSoonExam } from '../../../../components/exam/ComingSoonPlaceholder';
import { ExamDetailView } from '../../../../components/exam/ExamDetailView';
import { JsonLd } from '../../../../components/seo/JsonLd';
import { buildGoetheBookSets, examBookSets, getBookSetExamSlugs, getExamBookSet } from '../../../../data/exam-book-sets';
import { buildPublicMetadata, toAbsoluteUrl } from '../../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildExamDetailFaqs,
  buildExamQuizJsonLd,
  buildFaqPageJsonLd,
} from '../../../../lib/seo/structured-data';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const legacyProviderLevelSlugs = {
  'goethe-b1': { provider: 'goethe', level: 'b1' },
  'goethe-b2': { provider: 'goethe', level: 'b2' },
  'osd-b1': { provider: 'osd', level: 'b1' },
  'osd-b2': { provider: 'osd', level: 'b2' },
  'telc-b1': { provider: 'telc', level: 'b1' },
  'telc-b2': { provider: 'telc', level: 'b2' },
} as const;

function getLegacyProviderLevel(slug: string) {
  return legacyProviderLevelSlugs[slug as keyof typeof legacyProviderLevelSlugs] ?? null;
}

function resolveProviderMeta(providerFormat: string, bookSetProvider?: 'osd' | 'goethe' | 'telc') {
  const lower = providerFormat.toLowerCase();
  const key = bookSetProvider ?? (lower.includes('goethe') ? 'goethe' : lower.includes('telc') ? 'telc' : 'osd');
  if (key === 'goethe') {
    return { key, name: 'Goethe-Zertifikat', hubLabel: 'Goethe Online-Test', hubPath: '/de-thi/goethe' };
  }
  if (key === 'telc') {
    return { key, name: 'telc Deutsch', hubLabel: 'telc Online-Test', hubPath: '/de-thi/telc' };
  }
  return { key, name: 'ÖSD Zertifikat', hubLabel: 'ÖSD Online-Test', hubPath: '/de-thi/osd' };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const goetheBookSets = buildGoetheBookSets(await listPublicExamsByProviderLevel('goethe', 'B1'));
  const bookSet = getExamBookSet(slug, goetheBookSets);
  if (bookSet && slug === bookSet.slug) {
    const providerMeta = resolveProviderMeta(bookSet.provider, bookSet.provider);
    return buildPublicMetadata({
      title: `${bookSet.title} — Đề thi thử ${providerMeta.name} ${bookSet.level} miễn phí`,
      description: `${bookSet.description} Luyện Lesen & Hören tính giờ thực tế, chấm điểm máy chủ và lời giải SHD Kontext-Methode miễn phí 100%.`,
      path: `/de-thi/${bookSet.slug}`,
      keywords: [bookSet.title, `${providerMeta.name} ${bookSet.level}`, 'SHD Kontext-Methode', 'đề thi tiếng Đức miễn phí'],
    });
  }
  const legacyProviderLevel = getLegacyProviderLevel(slug);
  if (legacyProviderLevel) {
    return {
      title: `${legacyProviderLevel.provider.toUpperCase()} ${legacyProviderLevel.level.toUpperCase()}`,
      alternates: { canonical: toAbsoluteUrl(`/de-thi/${legacyProviderLevel.provider}`) },
    };
  }
  const exam = await getPublicExamBySlug(slug);
  if (exam) {
    const providerMeta = resolveProviderMeta(exam.examMetadata.providerFormat, bookSet?.provider);
    return buildPublicMetadata({
      title: `${exam.examMetadata.title} — Đề thi thử ${providerMeta.name} ${exam.examMetadata.cefrLevel}`,
      description: `Luyện đề ${exam.examMetadata.title} (${exam.examMetadata.cefrLevel}, ${exam.examMetadata.totalDurationMinutes} phút) miễn phí chuẩn ${providerMeta.name}. Chấm điểm máy chủ và giải thích bẫy tư duy SHD Kontext-Methode.`,
      path: `/de-thi/${slug}`,
      keywords: [
        exam.examMetadata.title,
        `${providerMeta.name} ${exam.examMetadata.cefrLevel}`,
        'SHD Kontext-Methode',
        'Lesen',
        'Hören',
      ],
    });
  }
  const comingSoon = getComingSoonExam(slug);
  if (comingSoon) {
    return buildPublicMetadata({
      title: comingSoon.title,
      description: comingSoon.description,
      path: `/de-thi/${slug}`,
    });
  }
  return buildPublicMetadata({
    title: 'Không tìm thấy đề thi',
    description: 'Đề thi bạn yêu cầu không tồn tại hoặc chưa được xuất bản.',
    path: `/de-thi/${slug}`,
    noIndex: true,
  });
}

export default async function ExamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const legacyProviderLevel = getLegacyProviderLevel(slug);
  if (legacyProviderLevel) redirect(`/de-thi/${legacyProviderLevel.provider}#${legacyProviderLevel.level}`);
  const goetheBookSets = buildGoetheBookSets(await listPublicExamsByProviderLevel('goethe', 'B1'));
  const bookSet = getExamBookSet(slug, goetheBookSets);
  const bookSetExam = bookSet && bookSet.examSlugs.includes(slug)
    ? getBookSetExamSlugs(bookSet).find((item) => item.canonicalSlug === slug)
    : null;
  const firstSlug = bookSetExam?.sourceSlug ?? (bookSet ? getBookSetExamSlugs(bookSet)[0]?.sourceSlug : slug);
  const exam = await getPublicExamBySlug(firstSlug ?? slug);
  if (exam) {
    const set = bookSet ?? getExamBookSet(exam.examMetadata.slug, goetheBookSets);
    const providerMeta = resolveProviderMeta(exam.examMetadata.providerFormat, set?.provider);
    const isGoethe = providerMeta.key === 'goethe';
    const relatedBookSets = isGoethe ? goetheBookSets : examBookSets;
    const testSlugs = set ? getBookSetExamSlugs(set) : [{ canonicalSlug: slug, sourceSlug: exam.examMetadata.slug }];
    const tests = await Promise.all(testSlugs.map(async ({ canonicalSlug, sourceSlug }) => {
      const payload = canonicalSlug === slug || sourceSlug === exam.examMetadata.slug ? exam : await getPublicExamBySlug(sourceSlug);
      return payload ? { canonicalSlug, exam: payload } : null;
    }));
    const validTests = tests.filter((test): test is { canonicalSlug: string; exam: NonNullable<typeof exam> } => Boolean(test));
    const displayTitle = set && slug === set.slug ? set.title : exam.examMetadata.title;
    const totalQuestions = exam.sections.reduce((sum, section) => sum + section.totalQuestions, 0);
    const publicDescription =
      set && slug === set.slug
        ? set.description
        : exam.examMetadata.disclaimer ||
          `Đề thi mô phỏng ${exam.examMetadata.title} chuẩn ${providerMeta.name} ${exam.examMetadata.cefrLevel} miễn phí kèm lời giải SHD Kontext-Methode.`;

    const jsonLdBlocks = [
      buildBreadcrumbJsonLd([
        { name: 'Trang chủ', path: '/' },
        { name: 'Kho đề thi thử', path: '/de-thi' },
        { name: providerMeta.hubLabel, path: providerMeta.hubPath },
        { name: displayTitle, path: `/de-thi/${slug}` },
      ]),
      buildExamQuizJsonLd({
        path: `/de-thi/${slug}`,
        title: displayTitle,
        description: publicDescription,
        providerName: providerMeta.name,
        cefrLevel: exam.examMetadata.cefrLevel,
        durationMinutes: exam.examMetadata.totalDurationMinutes,
        questionCount: totalQuestions,
        passPercentage: exam.examMetadata.passPercentage,
        sections: exam.sections.map((section) => ({
          title: section.title,
          skill: section.skill,
          questionCount: section.totalQuestions,
          durationMinutes: section.durationMinutes,
          // Strictly allowlist only public preview explanations; never emit answer keys or locked text.
          previewQuestions: section.questions
            .filter((question) => typeof question.publicExplanation === 'string' && question.publicExplanation.trim().length > 0)
            .slice(0, 2)
            .map((question) => ({
              prompt: question.prompt,
              publicExplanation: question.publicExplanation ?? null,
            })),
        })),
      }),
      buildFaqPageJsonLd(
        buildExamDetailFaqs({
          title: displayTitle,
          providerName: providerMeta.name,
          cefrLevel: exam.examMetadata.cefrLevel,
          durationMinutes: exam.examMetadata.totalDurationMinutes,
          questionCount: totalQuestions,
          passPercentage: exam.examMetadata.passPercentage,
          testCount: validTests.length || set?.examSlugs.length || 1,
        }),
      ),
    ];

    return (
      <>
        <JsonLd id="shd-exam-detail-jsonld" data={jsonLdBlocks} />
        <ExamDetailView exam={exam} requestedSlug={slug} bookSet={set} relatedBookSets={relatedBookSets} tests={validTests} />
      </>
    );
  }
  const comingSoon = getComingSoonExam(slug);
  if (comingSoon) return <ComingSoonPlaceholder exam={comingSoon} />;
  notFound();
}
