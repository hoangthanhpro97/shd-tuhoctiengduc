import type { ExamPublicPayload, ServerExamKeyPayload } from '@shd/contracts';

export type SeedExam = {
  fileName: string;
  publicPayload: ExamPublicPayload;
  serverPayload: ServerExamKeyPayload;
  contentHash: string;
};

export type SeedMode = 'draft' | 'published';

export type SeedProfile = 'full' | 'baseline-8';

export type SeedFixtureSummary = {
  exams: number;
  sections: number;
  questions: number;
  keys: number;
};

export type SeedFixtureOutcome = 'seeded' | 'skipped';

export type SeedRunOptions = {
  connectionString?: string;
  profile?: SeedProfile;
  mode?: SeedMode;
  replacePublished?: boolean;
  repositoryRoot?: string;
  silent?: boolean;
};

export type SeedRunResult = {
  profile: SeedProfile;
  mode: SeedMode;
  total: number;
  seeded: number;
  skippedUnchanged: number;
  summary: SeedFixtureSummary;
};
