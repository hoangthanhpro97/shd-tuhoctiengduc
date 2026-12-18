import { describe, expect, it } from 'vitest';
import pg from 'pg';
import { loadLocalEnv } from '../../src/client.js';
import { loadSeedFixtures, summarizeSeedFixtures } from '../../src/seed/seed-preflight.js';
import type { SeedProfile } from '../../src/seed/seed-types.js';

loadLocalEnv();
const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = process.env.SHD_RUN_DB_INTEGRATION === '1';
const profile: SeedProfile = process.env.SHD_SEED_PROFILE === 'full' ? 'full' : 'baseline-8';

describe.skipIf(!integration || !databaseUrl)('PostgreSQL Bước 2 integration', () => {
  it('contains the canonical seed counts', async () => {
    const expectedSummary = summarizeSeedFixtures(loadSeedFixtures(process.cwd(), profile));
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      const result = await client.query(`
        SELECT
          (SELECT count(*)::int FROM exams WHERE is_active = true) AS exams,
          (SELECT count(*)::int FROM questions q JOIN exam_versions ev ON ev.id = q.version_id WHERE ev.status = 'published') AS questions,
          (SELECT count(*)::int FROM answer_keys ak JOIN questions q ON q.id = ak.question_id JOIN exam_versions ev ON ev.id = q.version_id WHERE ev.status = 'published') AS answer_keys
      `);
      expect(result.rows[0]).toEqual({
        exams: expectedSummary.exams,
        questions: expectedSummary.questions,
        answer_keys: expectedSummary.keys,
      });
    } finally {
      await client.end();
    }
  });

  it('rejects direct answer key reads from the app role', async () => {
    const appUrl = process.env.DATABASE_URL;
    if (!appUrl) return;
    const client = new pg.Client({ connectionString: appUrl });
    await client.connect();
    try {
      await expect(client.query('SELECT * FROM answer_keys LIMIT 1')).rejects.toThrow(/permission denied/u);
    } finally {
      await client.end();
    }
  });
});
