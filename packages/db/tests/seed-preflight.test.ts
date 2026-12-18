import { describe, expect, it, vi } from 'vitest';
import {
  BASELINE_8_SEED_FILES,
  FULL_CATALOG_SEED_FILES,
  discoverExamFixtureFiles,
  loadSeedFixtures,
  summarizeSeedFixtures,
} from '../src/seed/seed-preflight.js';
import { seedFixture } from '../src/seed/seed-runner.js';

describe('seed preflight', () => {
  it('discovers all 37 full-catalog fixtures including osd-b2-test-05..10 and separates baseline-8', () => {
    const fullFiles = discoverExamFixtureFiles(process.cwd(), 'full');
    const baselineFiles = discoverExamFixtureFiles(process.cwd(), 'baseline-8');

    expect(FULL_CATALOG_SEED_FILES.size).toBe(37);
    expect(BASELINE_8_SEED_FILES.size).toBe(8);
    expect(fullFiles).toHaveLength(37);
    expect(baselineFiles).toHaveLength(8);

    const fullNames = new Set(fullFiles.map((filePath) => filePath.split(/[\\/]/).at(-1)));
    for (let num = 5; num <= 10; num += 1) {
      expect(fullNames.has(`osd-b2-test-${String(num).padStart(2, '0')}.json`)).toBe(true);
    }
  });

  it('loads all 37 full-catalog and 8 baseline fixtures with policy-aligned points, public gates, and unique IDs/slugs', () => {
    const fullFixtures = loadSeedFixtures(process.cwd(), 'full');
    const fullSummary = summarizeSeedFixtures(fullFixtures);
    expect(fullFixtures).toHaveLength(37);
    expect(fullSummary.exams).toBe(37);
    expect(fullSummary.questions).toBe(1816);
    expect(fullSummary.keys).toBe(1816);

    const slugs = new Set(fullFixtures.map((f) => f.publicPayload.examMetadata.slug));
    const ids = new Set(fullFixtures.map((f) => f.publicPayload.examMetadata.examId));
    expect(slugs.size).toBe(37);
    expect(ids.size).toBe(37);

    const baselineFixtures = loadSeedFixtures(process.cwd(), 'baseline-8');
    const baselineSummary = summarizeSeedFixtures(baselineFixtures);
    expect(baselineSummary.exams).toBe(8);
    expect(baselineSummary.questions).toBe(298);
    expect(baselineSummary.keys).toBe(298);
  });

  it('skips rewriting sections/questions when published content_hash is unchanged (idempotent)', async () => {
    const fixture = loadSeedFixtures(process.cwd(), 'baseline-8')[0]!;
    const executedSql: string[] = [];
    const mockClient = {
      query: vi.fn(async (sql: string) => {
        const norm = sql.replace(/\s+/g, ' ').trim();
        executedSql.push(norm);
        if (norm.startsWith('INSERT INTO tracks')) return { rows: [{ id: 'track-1' }] };
        if (norm.startsWith('INSERT INTO exam_standards')) return { rows: [{ id: 'std-1' }] };
        if (norm.startsWith('INSERT INTO levels')) return { rows: [{ id: 'lvl-1' }] };
        if (norm.startsWith('INSERT INTO exams')) return { rows: [{ id: 'exam-1' }] };
        if (norm.startsWith('SELECT id, version_number, status, content_hash FROM exam_versions')) {
          return {
            rows: [
              {
                id: 'ver-1',
                version_number: 1,
                status: 'published',
                content_hash: fixture.contentHash,
              },
            ],
          };
        }
        throw new Error(`Unexpected SQL during unchanged idempotent skip: ${norm}`);
      }),
    };

    const outcome = await seedFixture(mockClient as unknown as Parameters<typeof seedFixture>[0], fixture);
    expect(outcome).toBe('skipped');
    expect(executedSql.some((s) => s.includes('INSERT INTO exam_versions'))).toBe(false);
    expect(executedSql.some((s) => s.includes('INSERT INTO questions'))).toBe(false);
    expect(executedSql.some((s) => s.includes('DELETE FROM'))).toBe(false);
  });
});
