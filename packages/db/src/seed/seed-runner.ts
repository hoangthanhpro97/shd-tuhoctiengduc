import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createDatabasePool, loadLocalEnv } from '../client.js';
import { loadSeedFixtures, summarizeSeedFixtures } from './seed-preflight.js';
import {
  getQuestionPoints,
  getQuestionTypeCode,
  getSkillName,
  getStandardCode,
  getStimulusAssetPath,
  getStimulusContent,
  getTrackCode,
} from './seed-mappings.js';
import type {
  SeedExam,
  SeedFixtureOutcome,
  SeedMode,
  SeedProfile,
  SeedRunOptions,
  SeedRunResult,
} from './seed-types.js';

const defaultRepositoryRoot = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));

type QueryableClient = Pick<pg.PoolClient, 'query'>;

function resolveCliConnectionString(useTestDatabase: boolean): string {
  const envKey = useTestDatabase ? 'TEST_DATABASE_URL' : 'MIGRATOR_DATABASE_URL';
  const value = process.env[envKey] || (!useTestDatabase ? process.env.DATABASE_URL : undefined);
  if (!value) throw new Error(`${envKey} (or DATABASE_URL) is required to seed the database`);
  return value;
}

export function resolveSeedProfileFromArgs(
  argv: readonly string[] = process.argv,
  env: NodeJS.ProcessEnv = process.env,
): SeedProfile {
  if (argv.includes('--full')) return 'full';
  if (argv.includes('--baseline-8') || env.SHD_SEED_BASELINE_8 === '1' || env.SHD_SEED_PROFILE === 'baseline-8') {
    return 'baseline-8';
  }
  return 'full';
}

async function one<T extends pg.QueryResultRow>(
  client: QueryableClient,
  text: string,
  values: unknown[],
): Promise<T> {
  const result = await client.query<T>(text, values);
  if (!result.rows[0]) throw new Error(`Expected one row from query: ${text}`);
  return result.rows[0];
}

export async function seedFixture(
  client: QueryableClient,
  fixture: SeedExam,
  options: { mode?: SeedMode; replacePublished?: boolean } = {},
): Promise<SeedFixtureOutcome> {
  const mode: SeedMode = options.mode ?? 'published';
  const replacePublished = Boolean(options.replacePublished);
  const metadata = fixture.publicPayload.examMetadata;
  const policy = metadata.scoringPolicy;

  const track = await one<{ id: string }>(
    client,
    `INSERT INTO tracks (code, name) VALUES ($1, $2) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [getTrackCode(), 'German'],
  );
  const standard = await one<{ id: string }>(
    client,
    `INSERT INTO exam_standards (track_id, code, name) VALUES ($1, $2, $3) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [track.id, getStandardCode(metadata.providerFormat), metadata.providerFormat],
  );
  const level = await one<{ id: string }>(
    client,
    `INSERT INTO levels (code, name, rank_order) VALUES ($1, $2, $3) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [
      metadata.cefrLevel,
      `CEFR ${metadata.cefrLevel}`,
      { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5 }[metadata.cefrLevel],
    ],
  );
  const exam = await one<{ id: string }>(
    client,
    `INSERT INTO exams (standard_id, level_id, code, slug, provider_format, title, description, time_limit_seconds, passing_percentage, benchmark_scale_config, audio_pause_allowed, audio_max_plays, public_explanation_count)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, false, 2, 2)
     ON CONFLICT (code) DO UPDATE SET standard_id = EXCLUDED.standard_id, level_id = EXCLUDED.level_id, slug = EXCLUDED.slug, provider_format = EXCLUDED.provider_format, title = EXCLUDED.title, description = EXCLUDED.description, time_limit_seconds = EXCLUDED.time_limit_seconds, passing_percentage = EXCLUDED.passing_percentage, benchmark_scale_config = EXCLUDED.benchmark_scale_config
     RETURNING id`,
    [
      standard.id,
      level.id,
      metadata.examId,
      metadata.slug,
      metadata.providerFormat,
      metadata.title,
      metadata.disclaimer,
      metadata.totalDurationMinutes * 60,
      metadata.passPercentage,
      JSON.stringify({
        cefrLevel: metadata.cefrLevel,
        providerFormat: metadata.providerFormat,
        slug: metadata.slug,
        scoringPolicy: { ...policy, passPercentage: metadata.passPercentage },
        sourceFile: fixture.fileName,
      }),
    ],
  );

  const versionsRes = await client.query<{
    id: string;
    version_number: number;
    status: string;
    content_hash: string | null;
  }>(
    `SELECT id, version_number, status, content_hash FROM exam_versions WHERE exam_id = $1 ORDER BY version_number DESC`,
    [exam.id],
  );
  const publishedVersion = versionsRes.rows.find((row) => row.status === 'published');
  if (publishedVersion?.content_hash === fixture.contentHash) {
    return 'skipped';
  }
  if (publishedVersion && publishedVersion.content_hash !== fixture.contentHash) {
    if (!replacePublished) {
      throw new Error(`${fixture.fileName}: published version hash changed; create a new version instead`);
    }
    await client.query(`UPDATE exam_versions SET status = 'archived' WHERE id = $1`, [publishedVersion.id]);
  }

  const draftVersion = versionsRes.rows.find((row) => row.status === 'draft');
  const nextVersionNumber = draftVersion
    ? draftVersion.version_number
    : (versionsRes.rows[0]?.version_number ?? 0) + 1;
  const version = await one<{ id: string }>(
    client,
    `INSERT INTO exam_versions (exam_id, version_number, status, content_hash)
     VALUES ($1, $2, 'draft', $3)
     ON CONFLICT (exam_id, version_number) DO UPDATE SET content_hash = EXCLUDED.content_hash
     RETURNING id`,
    [exam.id, nextVersionNumber, fixture.contentHash],
  );

  const skillIds = new Map<string, string>();
  const questionTypes = new Map<string, string>();
  const keyMap = new Map(fixture.serverPayload.keys.map((key) => [key.questionId, key]));

  for (const [sectionIndex, section] of fixture.publicPayload.sections.entries()) {
    const skillCode = section.skill;
    const existingSkill =
      skillIds.get(skillCode) ??
      (
        await one<{ id: string }>(
          client,
          `INSERT INTO skills (code, name) VALUES ($1, $2) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
          [skillCode, getSkillName(section.skill)],
        )
      ).id;
    skillIds.set(skillCode, existingSkill);

    const sectionRow = await one<{ id: string }>(
      client,
      `INSERT INTO sections (version_id, skill_id, source_section_id, section_order, title, instructions, time_limit_seconds) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (version_id, source_section_id) DO UPDATE SET skill_id = EXCLUDED.skill_id, section_order = EXCLUDED.section_order, title = EXCLUDED.title, instructions = EXCLUDED.instructions, time_limit_seconds = EXCLUDED.time_limit_seconds RETURNING id`,
      [
        version.id,
        existingSkill,
        section.sectionId,
        sectionIndex + 1,
        section.title,
        null,
        section.durationMinutes * 60,
      ],
    );

    const effectiveTableMatrix = section.stimulus?.tableMatrix ?? section.tableMatrix;
    let stimulusId: string | null = null;
    if (section.stimulus || effectiveTableMatrix) {
      let assetId: string | null = null;
      const assetPath = getStimulusAssetPath(section.stimulus);
      if (assetPath) {
        assetId = (
          await one<{ id: string }>(
            client,
            `INSERT INTO assets (asset_type, storage_path, mime_type) VALUES ('audio_mp3', $1, 'audio/mpeg')
             ON CONFLICT (storage_path) DO UPDATE SET mime_type = COALESCE(assets.mime_type, EXCLUDED.mime_type)
             RETURNING id`,
            [assetPath],
          )
        ).id;
      }
      const stimulusMetadata = {
        ...(section.stimulus?.audioIncludesRepetition !== undefined
          ? { audioIncludesRepetition: section.stimulus.audioIncludesRepetition }
          : {}),
        ...(effectiveTableMatrix !== undefined ? { tableMatrix: effectiveTableMatrix } : {}),
      };
      stimulusId = (
        await one<{ id: string }>(
          client,
          `INSERT INTO stimuli (section_id, part_number, stimulus_type, title, content_text, asset_id, dialogue_transcript, metadata) VALUES ($1, 1, $2, $3, $4, $5, $6, $7::jsonb)
           ON CONFLICT (section_id, part_number) DO UPDATE SET stimulus_type = EXCLUDED.stimulus_type, title = EXCLUDED.title, content_text = EXCLUDED.content_text, asset_id = EXCLUDED.asset_id, dialogue_transcript = EXCLUDED.dialogue_transcript, metadata = EXCLUDED.metadata RETURNING id`,
          [
            sectionRow.id,
            section.stimulus?.type ?? 'passage',
            section.stimulus?.title ?? null,
            getStimulusContent(section.stimulus),
            assetId,
            section.stimulus?.dialogueTranscript ? JSON.stringify(section.stimulus.dialogueTranscript) : null,
            JSON.stringify(stimulusMetadata),
          ],
        )
      ).id;
    }

    for (const question of section.questions) {
      const typeCode = getQuestionTypeCode(question);
      const typeId =
        questionTypes.get(typeCode) ??
        (
          await one<{ id: string }>(
            client,
            `INSERT INTO question_types (code, name) VALUES ($1, $2) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
            [typeCode, typeCode],
          )
        ).id;
      questionTypes.set(typeCode, typeId);

      const key = keyMap.get(question.id);
      if (!key) throw new Error(`${fixture.fileName}: missing key for ${question.id}`);

      const questionMetadata = {
        ...(question.maxLength !== undefined ? { maxLength: question.maxLength } : {}),
        ...(question.displayMode !== undefined ? { displayMode: question.displayMode } : {}),
        ...(question.tableRowLabel !== undefined ? { tableRowLabel: question.tableRowLabel } : {}),
        ...(question.entityColumn !== undefined ? { entityColumn: question.entityColumn } : {}),
        ...(question.exampleAnswer !== undefined ? { exampleAnswer: question.exampleAnswer } : {}),
      };
      const questionRow = await one<{ id: string }>(
        client,
        `INSERT INTO questions (version_id, section_id, source_question_id, stimulus_id, type_id, question_order, part_number, prompt_text, points, metadata) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
         ON CONFLICT (version_id, source_question_id) DO UPDATE SET section_id = EXCLUDED.section_id, stimulus_id = EXCLUDED.stimulus_id, type_id = EXCLUDED.type_id, question_order = EXCLUDED.question_order, part_number = EXCLUDED.part_number, prompt_text = EXCLUDED.prompt_text, points = EXCLUDED.points, metadata = EXCLUDED.metadata RETURNING id`,
        [
          version.id,
          sectionRow.id,
          question.id,
          stimulusId,
          typeId,
          question.order,
          question.part,
          question.prompt,
          getQuestionPoints(key),
          JSON.stringify(questionMetadata),
        ],
      );

      const optionLabels = question.options.map((option) => option.id);
      if (optionLabels.length === 0) {
        await client.query(`DELETE FROM question_options WHERE question_id = $1`, [questionRow.id]);
      } else {
        await client.query(
          `DELETE FROM question_options WHERE question_id = $1 AND NOT (option_label = ANY($2::text[]))`,
          [questionRow.id, optionLabels],
        );
      }
      for (const [optionIndex, option] of question.options.entries()) {
        await client.query(
          `INSERT INTO question_options (question_id, option_label, content_text, option_order) VALUES ($1, $2, $3, $4)
           ON CONFLICT (question_id, option_label) DO UPDATE SET content_text = EXCLUDED.content_text, option_order = EXCLUDED.option_order`,
          [questionRow.id, option.id, option.text, optionIndex + 1],
        );
      }

      await client.query(
        `INSERT INTO answer_keys (question_id, correct_option_label, accepted_answers, normalize_rule, scoring_notes, citation, trap_explanation_vi, tags) VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, $7, $8)
         ON CONFLICT (question_id) DO UPDATE SET correct_option_label = EXCLUDED.correct_option_label, accepted_answers = EXCLUDED.accepted_answers, normalize_rule = EXCLUDED.normalize_rule, scoring_notes = EXCLUDED.scoring_notes, citation = EXCLUDED.citation, trap_explanation_vi = EXCLUDED.trap_explanation_vi, tags = EXCLUDED.tags`,
        [
          questionRow.id,
          key.correctOption,
          JSON.stringify(key.acceptedAnswers ?? []),
          JSON.stringify(key.normalizeRule ?? {}),
          key.trapExplanationVi,
          key.citation,
          key.trapExplanationVi,
          JSON.stringify(key.tags),
        ],
      );

      if (question.publicExplanation) {
        await client.query(
          `INSERT INTO explanations (question_id, explanation_text, is_public_preview) VALUES ($1, $2, true)
           ON CONFLICT (question_id) DO UPDATE SET explanation_text = EXCLUDED.explanation_text, is_public_preview = true`,
          [questionRow.id, question.publicExplanation],
        );
      }
    }
  }

  if (mode === 'published') {
    await client.query(
      `UPDATE exam_versions SET status = 'published', published_at = COALESCE(published_at, clock_timestamp()) WHERE id = $1`,
      [version.id],
    );
  }
  return 'seeded';
}

export async function runSeed(options: SeedRunOptions = {}): Promise<SeedRunResult> {
  const repositoryRoot = options.repositoryRoot ?? defaultRepositoryRoot;
  loadLocalEnv(repositoryRoot);

  const useTestDatabase = process.argv.includes('--test');
  const profile: SeedProfile = options.profile ?? resolveSeedProfileFromArgs();
  const mode: SeedMode = options.mode ?? (process.argv.includes('--draft') ? 'draft' : 'published');
  const replacePublished = options.replacePublished ?? process.argv.includes('--replace-published');
  const connStr = options.connectionString ?? resolveCliConnectionString(useTestDatabase);

  const fixtures = loadSeedFixtures(repositoryRoot, profile);
  const summary = summarizeSeedFixtures(fixtures);
  const pool = createDatabasePool(connStr);
  const client = await pool.connect();
  let seeded = 0;
  let skippedUnchanged = 0;

  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['shd-tuhoctiengduc-seed']);
    for (const fixture of fixtures) {
      const outcome = await seedFixture(client, fixture, { mode, replacePublished });
      if (outcome === 'seeded') seeded += 1;
      else skippedUnchanged += 1;
    }
    await client.query('COMMIT');
    const result: SeedRunResult = {
      profile,
      mode,
      total: fixtures.length,
      seeded,
      skippedUnchanged,
      summary,
    };
    if (!options.silent) {
      console.log(
        `Seeded profile [${profile}] (${mode}): ${result.total} fixtures (${seeded} written, ${skippedUnchanged} unchanged skipped) — ${summary.questions} questions, ${summary.keys} answer keys.`,
      );
    }
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  runSeed().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
