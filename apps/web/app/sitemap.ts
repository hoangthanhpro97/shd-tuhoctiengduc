import type { MetadataRoute } from 'next';
import { buildGoetheBookSets, examBookSets, sourceExamSlug } from '../data/exam-book-sets';
import { buildSitemapEntries } from '../lib/seo/sitemap-builder';
import { listPublicExams } from '../lib/server/catalog-service';
import { listNonPublishedExamSlugsFromDatabase } from '../lib/server/exam-service';
import {
  listNonPublishedLearningSlugsFromDatabase,
  listPublishedDiktatCatalog,
  listPublishedSkillExercises,
  listPublishedSpeakingTasks,
  listPublishedWritingTasks,
} from '../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [
    exams,
    diktat,
    writing,
    speaking,
    reading,
    listening,
    excludedExamSlugs,
    excludedLearningSlugs,
  ] = await Promise.all([
    listPublicExams(),
    listPublishedDiktatCatalog(),
    listPublishedWritingTasks(),
    listPublishedSpeakingTasks(),
    listPublishedSkillExercises('Lesen'),
    listPublishedSkillExercises('Hoeren'),
    listNonPublishedExamSlugsFromDatabase(),
    listNonPublishedLearningSlugsFromDatabase(),
  ]);

  const goetheB1Exams = exams.filter(
    (exam) =>
      exam.cefrLevel === 'B1' &&
      exam.providerFormat.toLowerCase().includes('goethe'),
  );
  const allBookSets = [
    ...examBookSets.map((set) => ({
      slug: set.slug,
      examSlugs: set.examSlugs.map(sourceExamSlug),
    })),
    ...buildGoetheBookSets(goetheB1Exams).map((set) => ({
      slug: set.slug,
      examSlugs: set.examSlugs,
    })),
  ];

  return buildSitemapEntries({
    exams,
    bookSets: allBookSets,
    diktat,
    writing,
    speaking,
    reading,
    listening,
    excludedExamSlugs,
    excludedLearningSlugs,
  });
}
