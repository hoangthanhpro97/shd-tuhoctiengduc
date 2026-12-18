/* global process, console */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabasePool, loadLocalEnv } from '../packages/db/dist/client.js';
import {
  loadSeedFixtures,
  summarizeSeedFixtures,
} from '../packages/db/dist/seed/seed-preflight.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
loadLocalEnv(root);

const useTestDatabase = process.argv.includes('--test');
const profile = process.argv.includes('--full')
  ? 'full'
  : process.argv.includes('--baseline-8') || process.env.SHD_SEED_BASELINE_8 === '1'
    ? 'baseline-8'
    : 'full';

const envKey = useTestDatabase ? 'TEST_DATABASE_URL' : 'MIGRATOR_DATABASE_URL';
const connectionString =
  process.env[envKey] || (!useTestDatabase ? process.env.DATABASE_URL : undefined);
if (!connectionString) {
  throw new Error(`${envKey} (or DATABASE_URL) is required to verify seed parity`);
}

const pool = createDatabasePool(connectionString);
const client = await pool.connect();
try {
  const fixtures = loadSeedFixtures(root, profile);
  const expected = summarizeSeedFixtures(fixtures);

  const row = (
    await client.query(`
      SELECT
        (SELECT count(*)::int FROM exams WHERE is_active = true) AS active_exams,
        (SELECT count(*)::int FROM exams) AS total_exams,
        (SELECT count(*)::int FROM exam_versions WHERE status = 'published') AS published_versions,
        (SELECT count(*)::int FROM questions q JOIN exam_versions ev ON ev.id = q.version_id WHERE ev.status = 'published') AS published_questions,
        (SELECT count(*)::int FROM answer_keys ak JOIN questions q ON q.id = ak.question_id JOIN exam_versions ev ON ev.id = q.version_id WHERE ev.status = 'published') AS published_keys,
        (SELECT count(*)::int FROM questions) AS total_questions,
        (SELECT count(*)::int FROM answer_keys) AS total_keys
    `)
  ).rows[0];

  const actualPublished = {
    exams: Number(row.active_exams),
    publishedVersions: Number(row.published_versions),
    questions: Number(row.published_questions),
    keys: Number(row.published_keys),
  };
  const expectedPublished = {
    exams: expected.exams,
    publishedVersions: expected.exams,
    questions: expected.questions,
    keys: expected.keys,
  };

  if (JSON.stringify(expectedPublished) !== JSON.stringify(actualPublished)) {
    throw new Error(
      `Seed parity failed [${profile}]: expected ${JSON.stringify(expectedPublished)}, got ${JSON.stringify(actualPublished)} (totals: exams=${row.total_exams}, questions=${row.total_questions}, keys=${row.total_keys})`,
    );
  }

  console.log(
    `Seed parity passed [${profile}]: ${actualPublished.exams} exams (${actualPublished.publishedVersions} published versions), ${actualPublished.questions} questions, ${actualPublished.keys} answer keys (totals: ${row.total_exams}/${row.total_questions}/${row.total_keys}).`,
  );
} finally {
  client.release();
  await pool.end();
}
