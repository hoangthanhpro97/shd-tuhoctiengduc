import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { validateExamFixture, type ParsedExamFixture } from '@shd/contracts';
import type { SeedExam, SeedFixtureSummary, SeedProfile } from './seed-types.js';

export function getExamFixturesDirectory(repositoryRoot = process.cwd()): string {
  return resolve(repositoryRoot, 'content', 'exams');
}

export const BASELINE_8_SEED_FILES: ReadonlySet<string> = new Set([
  'b1-osd-mock-01.json',
  'osd-b1-test-02.json',
  'osd-b1-test-03.json',
  'osd-b1-test-04.json',
  'b2-osd-mock-01.json',
  'osd-b2-test-02.json',
  'osd-b2-test-03.json',
  'osd-b2-test-04.json',
]);

export const FULL_CATALOG_SEED_FILES: ReadonlySet<string> = new Set([
  // 15 ÖSD B1 exams (60 questions each)
  'b1-osd-mock-01.json',
  ...Array.from({ length: 14 }, (_, index) => `osd-b1-test-${String(index + 2).padStart(2, '0')}.json`),
  // 12 Goethe B1 exams (60 questions each)
  ...Array.from({ length: 12 }, (_, index) => `goethe-b1-test-${String(index + 1).padStart(2, '0')}.json`),
  // 10 ÖSD B2 exams (mock-01 + test-02..10; WP-ACAD-01A adds test-05..10)
  'b2-osd-mock-01.json',
  ...Array.from({ length: 9 }, (_, index) => `osd-b2-test-${String(index + 2).padStart(2, '0')}.json`),
]);

export const CANONICAL_SEED_FILES = FULL_CATALOG_SEED_FILES;

export function getSeedFileSet(profile: SeedProfile = 'full'): ReadonlySet<string> {
  return profile === 'baseline-8' ? BASELINE_8_SEED_FILES : FULL_CATALOG_SEED_FILES;
}

export function discoverExamFixtureFiles(
  repositoryRoot = process.cwd(),
  profile: SeedProfile = 'full',
): string[] {
  const allowed = getSeedFileSet(profile);
  const directory = getExamFixturesDirectory(repositoryRoot);
  return readdirSync(directory)
    .filter((fileName) => allowed.has(fileName))
    .sort()
    .map((fileName) => join(directory, fileName));
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(value);
}

function assertPointPolicy(parsed: ParsedExamFixture, fileName: string): void {
  const keys = new Map(parsed.serverPayload.keys.map((key) => [key.questionId, key.points]));
  for (const skill of ['Lesen', 'Hoeren'] as const) {
    const actual = parsed.publicPayload.sections
      .filter((section) => section.skill === skill)
      .flatMap((section) => section.questions)
      .reduce((sum, question) => sum + (keys.get(question.id) ?? 0), 0);
    const expected =
      skill === 'Lesen'
        ? parsed.publicPayload.examMetadata.scoringPolicy.lesenMaxPoints
        : parsed.publicPayload.examMetadata.scoringPolicy.hoerenMaxPoints;
    if (Math.abs(actual - expected) > 0.001) {
      throw new Error(
        `${fileName}: ${skill} points ${actual.toFixed(2)} do not match policy ${expected.toFixed(2)}`,
      );
    }
  }
}

function assertPublicGate(parsed: ParsedExamFixture, fileName: string): void {
  for (const skill of ['Lesen', 'Hoeren'] as const) {
    const questions = parsed.publicPayload.sections
      .filter((section) => section.skill === skill)
      .flatMap((section) => section.questions);
    const publicIds = questions
      .filter((question) => question.publicExplanation !== undefined)
      .map((question) => question.id);
    const expected = questions.slice(0, Math.min(2, questions.length)).map((question) => question.id);
    if (JSON.stringify(publicIds) !== JSON.stringify(expected)) {
      throw new Error(`${fileName}: public explanations must cover the first two questions of each skill`);
    }
  }
}

export function parseSeedFixture(filePath: string): SeedExam {
  const fileName = filePath.split(/[\\/]/).at(-1) ?? filePath;
  const input = JSON.parse(readFileSync(filePath, 'utf8')) as unknown;
  const parsed = validateExamFixture(input);
  assertPointPolicy(parsed, fileName);
  assertPublicGate(parsed, fileName);
  const contentHash = createHash('sha256').update(canonicalJson(input)).digest('hex');
  return {
    fileName,
    publicPayload: parsed.publicPayload,
    serverPayload: parsed.serverPayload,
    contentHash,
  };
}

export function loadSeedFixtures(
  repositoryRoot = process.cwd(),
  profile: SeedProfile = 'full',
): SeedExam[] {
  const fixtures = discoverExamFixtureFiles(repositoryRoot, profile).map(parseSeedFixture);
  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const fixture of fixtures) {
    const { examId, slug } = fixture.publicPayload.examMetadata;
    if (ids.has(examId)) throw new Error(`Duplicate examId in seed fixtures: ${examId}`);
    if (slugs.has(slug)) throw new Error(`Duplicate slug in seed fixtures: ${slug}`);
    ids.add(examId);
    slugs.add(slug);
  }
  return fixtures;
}

export function summarizeSeedFixtures(fixtures: readonly SeedExam[]): SeedFixtureSummary {
  return fixtures.reduce<SeedFixtureSummary>(
    (acc, fixture) => {
      acc.exams += 1;
      acc.sections += fixture.publicPayload.sections.length;
      acc.questions += fixture.publicPayload.sections.reduce(
        (sum, section) => sum + section.questions.length,
        0,
      );
      acc.keys += fixture.serverPayload.keys.length;
      return acc;
    },
    { exams: 0, sections: 0, questions: 0, keys: 0 },
  );
}
