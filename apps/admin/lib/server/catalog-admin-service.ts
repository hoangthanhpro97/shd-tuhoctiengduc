import 'server-only';
import { z } from 'zod';
import type { AdminUser } from '../roles';
import { recordAdminAuditLog, listAdminAuditLogs, type AdminAuditRecord } from './audit';
import { getAdminPool } from './db';

export const SUPPORTED_QUESTION_TYPE_CODES = [
  'single_choice',
  'multiple_choice',
  'binary',
  'matching',
  'multiple_select',
  'fill_in_blank',
  'short_text',
] as const;

export const SUPPORTED_SCORING_METHODS = [
  'exact_match',
  'multiple_select',
  'normalized_text',
] as const;

export type SupportedQuestionTypeCode = (typeof SUPPORTED_QUESTION_TYPE_CODES)[number];
export type SupportedScoringMethod = (typeof SUPPORTED_SCORING_METHODS)[number];

export interface CatalogLevelItem {
  id: string;
  code: string;
  name: string;
  rankOrder: number;
  isActive: boolean;
  description: string | null;
  examCount: number;
  updatedAt: string;
}

export interface CatalogTrackItem {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface CatalogStandardItem {
  id: string;
  trackId: string;
  trackCode: string;
  trackName: string;
  code: string;
  name: string;
  isActive: boolean;
  examCount: number;
  updatedAt: string;
}

export interface CatalogSkillItem {
  id: string;
  code: string;
  name: string;
  displayOrder: number;
  isActive: boolean;
  description: string | null;
  sectionCount: number;
  updatedAt: string;
}

export interface CatalogTopicItem {
  id: string;
  code: string;
  slug: string;
  name: string;
  description: string | null;
  displayOrder: number;
  isActive: boolean;
  examCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogQuestionTypeItem {
  id: string;
  code: string;
  name: string;
  scoringMethod: string;
  isActive: boolean;
  description: string | null;
  questionCount: number;
  isRuntimeSupported: boolean;
  updatedAt: string;
}

export interface CatalogExamTagSummary {
  id: string;
  slug: string;
  title: string;
  levelCode: string;
  standardCode: string;
  topicIds: string[];
}

export interface CatalogOverviewPayload {
  levels: CatalogLevelItem[];
  tracks: CatalogTrackItem[];
  standards: CatalogStandardItem[];
  skills: CatalogSkillItem[];
  topics: CatalogTopicItem[];
  questionTypes: CatalogQuestionTypeItem[];
  exams: CatalogExamTagSummary[];
  supportedQuestionTypeCodes: readonly string[];
  auditLogs: AdminAuditRecord[];
}

export class CatalogServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'CatalogServiceError';
  }
}

export function handleCatalogRouteError(err: unknown, fallbackMessage: string): Response {
  if (err instanceof z.ZodError) {
    return Response.json(
      {
        error: 'VALIDATION_FAILED',
        detail: err.issues[0]?.message ?? 'Dữ liệu danh mục không hợp lệ.',
        issues: err.issues,
      },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }
  if (err instanceof CatalogServiceError) {
    return Response.json(
      { error: err.code, detail: err.message, ...(err.details ?? {}) },
      { status: err.status, headers: { 'cache-control': 'no-store' } },
    );
  }
  return Response.json(
    { error: 'INTERNAL_ERROR', detail: fallbackMessage },
    { status: 500, headers: { 'cache-control': 'no-store' } },
  );
}

export const CreateLevelSchema = z
  .object({
    code: z
      .string()
      .trim()
      .transform((val) => val.toUpperCase())
      .refine((val) => /^[A-C][1-2](?:_[A-Z0-9]{1,8})?$/u.test(val), {
        message: 'Mã trình độ phải theo chuẩn CEFR (ví dụ A1, A2, B1, B2, C1, C2).',
      }),
    name: z.string().trim().min(2, 'Tên trình độ tối thiểu 2 ký tự.').max(64),
    rankOrder: z.number().int().min(1).max(99),
    isActive: z.boolean().optional().default(true),
    description: z.string().trim().max(400).optional().nullable(),
  })
  .strict();

export const UpdateLevelSchema = z
  .object({
    name: z.string().trim().min(2).max(64).optional(),
    rankOrder: z.number().int().min(1).max(99).optional(),
    isActive: z.boolean().optional(),
    description: z.string().trim().max(400).nullable().optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật trình độ.',
  });

export const CreateStandardSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_-]{2,32}$/u, 'Mã chuẩn thi chỉ chứa chữ thường, số, gạch dưới hoặc gạch ngang (2-32 ký tự).'),
    name: z.string().trim().min(2, 'Tên chuẩn thi tối thiểu 2 ký tự.').max(128),
    trackId: z.string().uuid().optional(),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const UpdateStandardSchema = z
  .object({
    name: z.string().trim().min(2).max(128).optional(),
    trackId: z.string().uuid().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật chuẩn khảo thí.',
  });

export const CreateSkillSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_-]{2,32}$/u, 'Mã kỹ năng chỉ gồm chữ thường, số, gạch ngang/gạch dưới.'),
    name: z.string().trim().min(2, 'Tên kỹ năng tối thiểu 2 ký tự.').max(64),
    displayOrder: z.number().int().min(1).max(99).optional().default(10),
    isActive: z.boolean().optional().default(true),
    description: z.string().trim().max(400).nullable().optional(),
  })
  .strict();

export const UpdateSkillSchema = z
  .object({
    name: z.string().trim().min(2).max(64).optional(),
    displayOrder: z.number().int().min(1).max(99).optional(),
    isActive: z.boolean().optional(),
    description: z.string().trim().max(400).nullable().optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật kỹ năng.',
  });

function slugifyTopic(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 96);
}

export const CreateTopicSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_-]{2,64}$/u, 'Mã chủ đề chỉ gồm a-z, 0-9, _ hoặc - (2-64 ký tự).'),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]{2,96}$/u, 'Slug chủ đề không hợp lệ.')
      .optional(),
    name: z.string().trim().min(2, 'Tên chủ đề tối thiểu 2 ký tự.').max(128),
    description: z.string().trim().max(500).nullable().optional(),
    displayOrder: z.number().int().min(1).max(999).optional().default(10),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const UpdateTopicSchema = z
  .object({
    name: z.string().trim().min(2).max(128).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    displayOrder: z.number().int().min(1).max(999).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật chủ đề.',
  });

export const ExamTopicTagsSchema = z
  .object({
    examId: z.string().uuid('ID đề thi không hợp lệ.'),
    topicIds: z.array(z.string().uuid('ID chủ đề không hợp lệ.')).max(20),
  })
  .strict();

export const UpsertQuestionTypeSchema = z
  .object({
    code: z.string().trim().toLowerCase().min(2).max(32),
    name: z.string().trim().min(2).max(64),
    scoringMethod: z.enum(SUPPORTED_SCORING_METHODS).default('exact_match'),
    isActive: z.boolean().optional().default(true),
    description: z.string().trim().max(400).nullable().optional(),
  })
  .strict();

export const UpdateQuestionTypeSchema = z
  .object({
    name: z.string().trim().min(2).max(64).optional(),
    scoringMethod: z.enum(SUPPORTED_SCORING_METHODS).optional(),
    isActive: z.boolean().optional(),
    description: z.string().trim().max(400).nullable().optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật dạng câu hỏi.',
  });

function mapPgCatalogError(err: unknown, duplicateMsg: string, conflictMsg: string): never {
  const pgCode = (err as { code?: string } | null)?.code;
  if (pgCode === '23505') {
    throw new CatalogServiceError(409, 'DUPLICATE_CATALOG_CODE', duplicateMsg);
  }
  if (pgCode === '23503') {
    throw new CatalogServiceError(409, 'CATALOG_ITEM_IN_USE', conflictMsg);
  }
  throw err;
}

function assertSupportedQuestionTypeCode(code: string): SupportedQuestionTypeCode {
  if (!(SUPPORTED_QUESTION_TYPE_CODES as readonly string[]).includes(code)) {
    throw new CatalogServiceError(
      422,
      'UNSUPPORTED_QUESTION_TYPE',
      `Dạng câu hỏi "${code}" chưa được bộ chấm điểm & renderer hiện tại hỗ trợ (${SUPPORTED_QUESTION_TYPE_CODES.join(', ')}).`,
    );
  }
  return code as SupportedQuestionTypeCode;
}

export async function getCatalogOverview(): Promise<CatalogOverviewPayload> {
  const pool = getAdminPool();
  const [
    levelsRes,
    tracksRes,
    standardsRes,
    skillsRes,
    topicsRes,
    questionTypesRes,
    examsRes,
    recentLogs,
  ] = await Promise.all([
    pool.query<{
      id: string;
      code: string;
      name: string;
      rank_order: number;
      is_active: boolean;
      description: string | null;
      exam_count: number;
      updated_at: Date | string;
    }>(
      `SELECT l.id, l.code, l.name, l.rank_order, l.is_active, l.description, l.updated_at,
              COUNT(e.id)::int AS exam_count
         FROM levels l
         LEFT JOIN exams e ON e.level_id = l.id
        GROUP BY l.id
        ORDER BY l.rank_order ASC, l.code ASC`,
    ),
    pool.query<{ id: string; code: string; name: string; is_active: boolean }>(
      `SELECT id, code, name, is_active FROM tracks ORDER BY name ASC`,
    ),
    pool.query<{
      id: string;
      track_id: string;
      track_code: string;
      track_name: string;
      code: string;
      name: string;
      is_active: boolean;
      exam_count: number;
      updated_at: Date | string;
    }>(
      `SELECT es.id, es.track_id, t.code AS track_code, t.name AS track_name,
              es.code, es.name, es.is_active, es.updated_at,
              COUNT(e.id)::int AS exam_count
         FROM exam_standards es
         JOIN tracks t ON t.id = es.track_id
         LEFT JOIN exams e ON e.standard_id = es.id
        GROUP BY es.id, t.code, t.name
        ORDER BY es.name ASC`,
    ),
    pool.query<{
      id: string;
      code: string;
      name: string;
      display_order: number;
      is_active: boolean;
      description: string | null;
      section_count: number;
      updated_at: Date | string;
    }>(
      `SELECT sk.id, sk.code, sk.name, sk.display_order, sk.is_active, sk.description, sk.updated_at,
              COUNT(s.id)::int AS section_count
         FROM skills sk
         LEFT JOIN sections s ON s.skill_id = sk.id
        GROUP BY sk.id
        ORDER BY sk.display_order ASC, sk.code ASC`,
    ),
    pool.query<{
      id: string;
      code: string;
      slug: string;
      name: string;
      description: string | null;
      display_order: number;
      is_active: boolean;
      exam_count: number;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `SELECT lt.id, lt.code, lt.slug, lt.name, lt.description, lt.display_order, lt.is_active,
              lt.created_at, lt.updated_at,
              COUNT(ett.id)::int AS exam_count
         FROM learning_topics lt
         LEFT JOIN exam_topic_tags ett ON ett.topic_id = lt.id
        GROUP BY lt.id
        ORDER BY lt.display_order ASC, lt.name ASC`,
    ),
    pool.query<{
      id: string;
      code: string;
      name: string;
      scoring_method: string;
      is_active: boolean;
      description: string | null;
      question_count: number;
      updated_at: Date | string;
    }>(
      `SELECT qt.id, qt.code, qt.name, qt.scoring_method, qt.is_active, qt.description, qt.updated_at,
              COUNT(q.id)::int AS question_count
         FROM question_types qt
         LEFT JOIN questions q ON q.type_id = qt.id
        GROUP BY qt.id
        ORDER BY qt.code ASC`,
    ),
    pool.query<{
      id: string;
      slug: string;
      title: string;
      level_code: string;
      standard_code: string;
      topic_ids: string[] | null;
    }>(
      `SELECT e.id, e.slug, e.title, l.code AS level_code, es.code AS standard_code,
              COALESCE(array_agg(ett.topic_id) FILTER (WHERE ett.topic_id IS NOT NULL), ARRAY[]::uuid[]) AS topic_ids
         FROM exams e
         JOIN levels l ON l.id = e.level_id
         JOIN exam_standards es ON es.id = e.standard_id
         LEFT JOIN exam_topic_tags ett ON ett.exam_id = e.id
        GROUP BY e.id, l.code, es.code
        ORDER BY e.slug ASC`,
    ),
    listAdminAuditLogs(40),
  ]);

  const catalogActions = new Set([
    'CREATE_CATALOG_ITEM',
    'UPDATE_CATALOG_ITEM',
    'DELETE_CATALOG_ITEM',
    'TAG_EXAM_TOPICS',
  ]);

  return {
    levels: levelsRes.rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      rankOrder: Number(r.rank_order),
      isActive: r.is_active,
      description: r.description,
      examCount: Number(r.exam_count ?? 0),
      updatedAt: new Date(r.updated_at).toISOString(),
    })),
    tracks: tracksRes.rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      isActive: r.is_active,
    })),
    standards: standardsRes.rows.map((r) => ({
      id: r.id,
      trackId: r.track_id,
      trackCode: r.track_code,
      trackName: r.track_name,
      code: r.code,
      name: r.name,
      isActive: r.is_active,
      examCount: Number(r.exam_count ?? 0),
      updatedAt: new Date(r.updated_at).toISOString(),
    })),
    skills: skillsRes.rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      displayOrder: Number(r.display_order ?? 10),
      isActive: r.is_active,
      description: r.description,
      sectionCount: Number(r.section_count ?? 0),
      updatedAt: new Date(r.updated_at).toISOString(),
    })),
    topics: topicsRes.rows.map((r) => ({
      id: r.id,
      code: r.code,
      slug: r.slug,
      name: r.name,
      description: r.description,
      displayOrder: Number(r.display_order ?? 10),
      isActive: r.is_active,
      examCount: Number(r.exam_count ?? 0),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    })),
    questionTypes: questionTypesRes.rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      scoringMethod: r.scoring_method,
      isActive: r.is_active,
      description: r.description,
      questionCount: Number(r.question_count ?? 0),
      isRuntimeSupported: (SUPPORTED_QUESTION_TYPE_CODES as readonly string[]).includes(r.code),
      updatedAt: new Date(r.updated_at).toISOString(),
    })),
    exams: examsRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      levelCode: r.level_code,
      standardCode: r.standard_code,
      topicIds: r.topic_ids ?? [],
    })),
    supportedQuestionTypeCodes: SUPPORTED_QUESTION_TYPE_CODES,
    auditLogs: recentLogs.filter((l) => catalogActions.has(l.action)),
  };
}

export async function createLevel(rawInput: unknown, actor: AdminUser): Promise<CatalogLevelItem> {
  const input = CreateLevelSchema.parse(rawInput);
  const pool = getAdminPool();
  try {
    const res = await pool.query<{
      id: string;
      code: string;
      name: string;
      rank_order: number;
      is_active: boolean;
      description: string | null;
      updated_at: Date | string;
    }>(
      `INSERT INTO levels (code, name, rank_order, is_active, description)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, code, name, rank_order, is_active, description, updated_at`,
      [input.code, input.name, input.rankOrder, input.isActive, input.description ?? null],
    );
    const row = res.rows[0]!;
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_CATALOG_ITEM',
      targetType: 'levels',
      targetId: row.id,
      metadata: { code: row.code, name: row.name, rankOrder: row.rank_order },
    });
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      rankOrder: Number(row.rank_order),
      isActive: row.is_active,
      description: row.description,
      examCount: 0,
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  } catch (err) {
    mapPgCatalogError(err, 'Mã hoặc thứ tự trình độ CEFR đã tồn tại.', 'Trình độ đang được sử dụng.');
  }
}

export async function updateLevel(id: string, rawInput: unknown, actor: AdminUser): Promise<CatalogLevelItem> {
  const input = UpdateLevelSchema.parse(rawInput);
  const pool = getAdminPool();
  try {
    const res = await pool.query<{
      id: string;
      code: string;
      name: string;
      rank_order: number;
      is_active: boolean;
      description: string | null;
      updated_at: Date | string;
    }>(
      `UPDATE levels
          SET name = COALESCE($2, name),
              rank_order = COALESCE($3, rank_order),
              is_active = COALESCE($4, is_active),
              description = CASE WHEN $5::boolean THEN $6 ELSE description END,
              updated_at = now()
        WHERE id = $1
        RETURNING id, code, name, rank_order, is_active, description, updated_at`,
      [
        id,
        input.name ?? null,
        input.rankOrder ?? null,
        input.isActive ?? null,
        input.description !== undefined,
        input.description ?? null,
      ],
    );
    const row = res.rows[0];
    if (!row) throw new CatalogServiceError(404, 'NOT_FOUND', 'Không tìm thấy trình độ CEFR.');
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_CATALOG_ITEM',
      targetType: 'levels',
      targetId: row.id,
      metadata: { code: row.code, changes: input },
    });
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      rankOrder: Number(row.rank_order),
      isActive: row.is_active,
      description: row.description,
      examCount: 0,
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  } catch (err) {
    if (err instanceof CatalogServiceError) throw err;
    mapPgCatalogError(err, 'Thứ tự trình độ bị trùng.', 'Không thể cập nhật trình độ.');
  }
}

export async function deleteLevel(id: string, actor: AdminUser): Promise<{ id: string; code: string }> {
  const pool = getAdminPool();
  const refRes = await pool.query<{ exam_count: number; code: string }>(
    `SELECT l.code, COUNT(e.id)::int AS exam_count
       FROM levels l
       LEFT JOIN exams e ON e.level_id = l.id
      WHERE l.id = $1
      GROUP BY l.id, l.code`,
    [id],
  );
  const target = refRes.rows[0];
  if (!target) throw new CatalogServiceError(404, 'NOT_FOUND', 'Không tìm thấy trình độ CEFR.');
  if (target.exam_count > 0) {
    throw new CatalogServiceError(
      409,
      'CATALOG_ITEM_IN_USE',
      `Không thể xóa trình độ ${target.code} vì đang được ${target.exam_count} đề thi tham chiếu.`,
      { referenceCount: target.exam_count },
    );
  }
  await pool.query(`DELETE FROM levels WHERE id = $1`, [id]);
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DELETE_CATALOG_ITEM',
    targetType: 'levels',
    targetId: id,
    metadata: { code: target.code },
  });
  return { id, code: target.code };
}

export async function createStandard(rawInput: unknown, actor: AdminUser): Promise<CatalogStandardItem> {
  const input = CreateStandardSchema.parse(rawInput);
  const pool = getAdminPool();

  let resolvedTrackId = input.trackId;
  if (!resolvedTrackId) {
    const trackRes = await pool.query<{ id: string }>(`SELECT id FROM tracks ORDER BY created_at ASC LIMIT 1`);
    resolvedTrackId = trackRes.rows[0]?.id;
    if (!resolvedTrackId) {
      const insertedTrack = await pool.query<{ id: string }>(
        `INSERT INTO tracks (code, name, is_active) VALUES ('exam_standard', 'Chuẩn khảo thí quốc tế', true)
         ON CONFLICT (code) DO UPDATE SET is_active = true RETURNING id`,
      );
      resolvedTrackId = insertedTrack.rows[0]!.id;
    }
  }

  try {
    const res = await pool.query<{
      id: string;
      track_id: string;
      code: string;
      name: string;
      is_active: boolean;
      updated_at: Date | string;
    }>(
      `INSERT INTO exam_standards (track_id, code, name, is_active)
       VALUES ($1, $2, $3, $4)
       RETURNING id, track_id, code, name, is_active, updated_at`,
      [resolvedTrackId, input.code, input.name, input.isActive],
    );
    const row = res.rows[0]!;
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_CATALOG_ITEM',
      targetType: 'exam_standards',
      targetId: row.id,
      metadata: { code: row.code, name: row.name },
    });
    return {
      id: row.id,
      trackId: row.track_id,
      trackCode: '',
      trackName: '',
      code: row.code,
      name: row.name,
      isActive: row.is_active,
      examCount: 0,
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  } catch (err) {
    mapPgCatalogError(err, 'Mã chuẩn khảo thí đã tồn tại.', 'Dữ liệu chuẩn khảo thí không hợp lệ.');
  }
}

export async function updateStandard(
  id: string,
  rawInput: unknown,
  actor: AdminUser,
): Promise<CatalogStandardItem> {
  const input = UpdateStandardSchema.parse(rawInput);
  const pool = getAdminPool();
  const res = await pool.query<{
    id: string;
    track_id: string;
    code: string;
    name: string;
    is_active: boolean;
    updated_at: Date | string;
  }>(
    `UPDATE exam_standards
        SET name = COALESCE($2, name),
            track_id = COALESCE($3, track_id),
            is_active = COALESCE($4, is_active),
            updated_at = now()
      WHERE id = $1
      RETURNING id, track_id, code, name, is_active, updated_at`,
    [id, input.name ?? null, input.trackId ?? null, input.isActive ?? null],
  );
  const row = res.rows[0];
  if (!row) throw new CatalogServiceError(404, 'NOT_FOUND', 'Không tìm thấy chuẩn khảo thí.');
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'UPDATE_CATALOG_ITEM',
    targetType: 'exam_standards',
    targetId: row.id,
    metadata: { code: row.code, changes: input },
  });
  return {
    id: row.id,
    trackId: row.track_id,
    trackCode: '',
    trackName: '',
    code: row.code,
    name: row.name,
    isActive: row.is_active,
    examCount: 0,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function deleteStandard(id: string, actor: AdminUser): Promise<{ id: string; code: string }> {
  const pool = getAdminPool();
  const refRes = await pool.query<{ exam_count: number; code: string }>(
    `SELECT es.code, COUNT(e.id)::int AS exam_count
       FROM exam_standards es
       LEFT JOIN exams e ON e.standard_id = es.id
      WHERE es.id = $1
      GROUP BY es.id, es.code`,
    [id],
  );
  const target = refRes.rows[0];
  if (!target) throw new CatalogServiceError(404, 'NOT_FOUND', 'Không tìm thấy chuẩn khảo thí.');
  if (target.exam_count > 0) {
    throw new CatalogServiceError(
      409,
      'CATALOG_ITEM_IN_USE',
      `Không thể xóa chuẩn khảo thí ${target.code} vì đang được ${target.exam_count} đề thi tham chiếu.`,
      { referenceCount: target.exam_count },
    );
  }
  await pool.query(`DELETE FROM exam_standards WHERE id = $1`, [id]);
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DELETE_CATALOG_ITEM',
    targetType: 'exam_standards',
    targetId: id,
    metadata: { code: target.code },
  });
  return { id, code: target.code };
}

export async function createSkill(rawInput: unknown, actor: AdminUser): Promise<CatalogSkillItem> {
  const input = CreateSkillSchema.parse(rawInput);
  const pool = getAdminPool();
  try {
    const res = await pool.query<{
      id: string;
      code: string;
      name: string;
      display_order: number;
      is_active: boolean;
      description: string | null;
      updated_at: Date | string;
    }>(
      `INSERT INTO skills (code, name, display_order, is_active, description)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, code, name, display_order, is_active, description, updated_at`,
      [input.code, input.name, input.displayOrder, input.isActive, input.description ?? null],
    );
    const row = res.rows[0]!;
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_CATALOG_ITEM',
      targetType: 'skills',
      targetId: row.id,
      metadata: { code: row.code, name: row.name },
    });
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      displayOrder: Number(row.display_order),
      isActive: row.is_active,
      description: row.description,
      sectionCount: 0,
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  } catch (err) {
    mapPgCatalogError(err, 'Mã kỹ năng đã tồn tại.', 'Kỹ năng đang được sử dụng.');
  }
}

export async function updateSkill(id: string, rawInput: unknown, actor: AdminUser): Promise<CatalogSkillItem> {
  const input = UpdateSkillSchema.parse(rawInput);
  const pool = getAdminPool();
  const res = await pool.query<{
    id: string;
    code: string;
    name: string;
    display_order: number;
    is_active: boolean;
    description: string | null;
    updated_at: Date | string;
  }>(
    `UPDATE skills
        SET name = COALESCE($2, name),
            display_order = COALESCE($3, display_order),
            is_active = COALESCE($4, is_active),
            description = CASE WHEN $5::boolean THEN $6 ELSE description END,
            updated_at = now()
      WHERE id = $1
      RETURNING id, code, name, display_order, is_active, description, updated_at`,
    [
      id,
      input.name ?? null,
      input.displayOrder ?? null,
      input.isActive ?? null,
      input.description !== undefined,
      input.description ?? null,
    ],
  );
  const row = res.rows[0];
  if (!row) throw new CatalogServiceError(404, 'NOT_FOUND', 'Không tìm thấy kỹ năng.');
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'UPDATE_CATALOG_ITEM',
    targetType: 'skills',
    targetId: row.id,
    metadata: { code: row.code, changes: input },
  });
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    displayOrder: Number(row.display_order),
    isActive: row.is_active,
    description: row.description,
    sectionCount: 0,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function deleteSkill(id: string, actor: AdminUser): Promise<{ id: string; code: string }> {
  const pool = getAdminPool();
  const refRes = await pool.query<{ section_count: number; code: string }>(
    `SELECT sk.code, COUNT(s.id)::int AS section_count
       FROM skills sk
       LEFT JOIN sections s ON s.skill_id = sk.id
      WHERE sk.id = $1
      GROUP BY sk.id, sk.code`,
    [id],
  );
  const target = refRes.rows[0];
  if (!target) throw new CatalogServiceError(404, 'NOT_FOUND', 'Không tìm thấy kỹ năng.');
  if (target.section_count > 0) {
    throw new CatalogServiceError(
      409,
      'CATALOG_ITEM_IN_USE',
      `Không thể xóa kỹ năng ${target.code} vì đang gắn với ${target.section_count} phần thi.`,
      { referenceCount: target.section_count },
    );
  }
  await pool.query(`DELETE FROM skills WHERE id = $1`, [id]);
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DELETE_CATALOG_ITEM',
    targetType: 'skills',
    targetId: id,
    metadata: { code: target.code },
  });
  return { id, code: target.code };
}

export async function createTopic(rawInput: unknown, actor: AdminUser): Promise<CatalogTopicItem> {
  const input = CreateTopicSchema.parse(rawInput);
  const pool = getAdminPool();
  const resolvedSlug = input.slug || slugifyTopic(input.code) || slugifyTopic(input.name);
  try {
    const res = await pool.query<{
      id: string;
      code: string;
      slug: string;
      name: string;
      description: string | null;
      display_order: number;
      is_active: boolean;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `INSERT INTO learning_topics (code, slug, name, description, display_order, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, code, slug, name, description, display_order, is_active, created_at, updated_at`,
      [input.code, resolvedSlug, input.name, input.description ?? null, input.displayOrder, input.isActive],
    );
    const row = res.rows[0]!;
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_CATALOG_ITEM',
      targetType: 'learning_topics',
      targetId: row.id,
      metadata: { code: row.code, slug: row.slug, name: row.name },
    });
    return {
      id: row.id,
      code: row.code,
      slug: row.slug,
      name: row.name,
      description: row.description,
      displayOrder: Number(row.display_order),
      isActive: row.is_active,
      examCount: 0,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  } catch (err) {
    mapPgCatalogError(err, 'Mã hoặc slug chủ đề đã tồn tại.', 'Chủ đề đang được sử dụng.');
  }
}

export async function updateTopic(id: string, rawInput: unknown, actor: AdminUser): Promise<CatalogTopicItem> {
  const input = UpdateTopicSchema.parse(rawInput);
  const pool = getAdminPool();
  const res = await pool.query<{
    id: string;
    code: string;
    slug: string;
    name: string;
    description: string | null;
    display_order: number;
    is_active: boolean;
    created_at: Date | string;
    updated_at: Date | string;
  }>(
    `UPDATE learning_topics
        SET name = COALESCE($2, name),
            description = CASE WHEN $3::boolean THEN $4 ELSE description END,
            display_order = COALESCE($5, display_order),
            is_active = COALESCE($6, is_active),
            updated_at = now()
      WHERE id = $1
      RETURNING id, code, slug, name, description, display_order, is_active, created_at, updated_at`,
    [
      id,
      input.name ?? null,
      input.description !== undefined,
      input.description ?? null,
      input.displayOrder ?? null,
      input.isActive ?? null,
    ],
  );
  const row = res.rows[0];
  if (!row) throw new CatalogServiceError(404, 'NOT_FOUND', 'Không tìm thấy chủ đề học tập.');
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'UPDATE_CATALOG_ITEM',
    targetType: 'learning_topics',
    targetId: row.id,
    metadata: { code: row.code, changes: input },
  });
  return {
    id: row.id,
    code: row.code,
    slug: row.slug,
    name: row.name,
    description: row.description,
    displayOrder: Number(row.display_order),
    isActive: row.is_active,
    examCount: 0,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function deleteTopic(id: string, actor: AdminUser): Promise<{ id: string; code: string }> {
  const pool = getAdminPool();
  const refRes = await pool.query<{ exam_count: number; code: string }>(
    `SELECT lt.code, COUNT(ett.id)::int AS exam_count
       FROM learning_topics lt
       LEFT JOIN exam_topic_tags ett ON ett.topic_id = lt.id
      WHERE lt.id = $1
      GROUP BY lt.id, lt.code`,
    [id],
  );
  const target = refRes.rows[0];
  if (!target) throw new CatalogServiceError(404, 'NOT_FOUND', 'Không tìm thấy chủ đề học tập.');
  if (target.exam_count > 0) {
    throw new CatalogServiceError(
      409,
      'CATALOG_ITEM_IN_USE',
      `Không thể xóa chủ đề "${target.code}" vì đang gắn với ${target.exam_count} đề thi.`,
      { referenceCount: target.exam_count },
    );
  }
  await pool.query(`DELETE FROM learning_topics WHERE id = $1`, [id]);
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DELETE_CATALOG_ITEM',
    targetType: 'learning_topics',
    targetId: id,
    metadata: { code: target.code },
  });
  return { id, code: target.code };
}

export async function setExamTopicTags(
  rawInput: unknown,
  actor: AdminUser,
): Promise<{ examId: string; topicIds: string[] }> {
  const input = ExamTopicTagsSchema.parse(rawInput);
  const uniqueTopicIds = [...new Set(input.topicIds)];
  const pool = getAdminPool();

  const examCheck = await pool.query<{ id: string; slug: string }>(
    `SELECT id, slug FROM exams WHERE id = $1 LIMIT 1`,
    [input.examId],
  );
  const exam = examCheck.rows[0];
  if (!exam) throw new CatalogServiceError(404, 'NOT_FOUND', 'Không tìm thấy đề thi cần gắn chủ đề.');

  await pool.query(`DELETE FROM exam_topic_tags WHERE exam_id = $1`, [input.examId]);
  if (uniqueTopicIds.length > 0) {
    await pool.query(
      `INSERT INTO exam_topic_tags (exam_id, topic_id)
       SELECT $1, tid FROM unnest($2::uuid[]) AS tid
       ON CONFLICT (topic_id, exam_id) DO NOTHING`,
      [input.examId, uniqueTopicIds],
    );
  }

  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'TAG_EXAM_TOPICS',
    targetType: 'exams',
    targetId: input.examId,
    metadata: { examSlug: exam.slug, topicIds: uniqueTopicIds },
  });

  return { examId: input.examId, topicIds: uniqueTopicIds };
}

export async function upsertQuestionType(
  rawInput: unknown,
  actor: AdminUser,
): Promise<CatalogQuestionTypeItem> {
  const input = UpsertQuestionTypeSchema.parse(rawInput);
  const supportedCode = assertSupportedQuestionTypeCode(input.code);
  const pool = getAdminPool();
  try {
    const res = await pool.query<{
      id: string;
      code: string;
      name: string;
      scoring_method: string;
      is_active: boolean;
      description: string | null;
      updated_at: Date | string;
    }>(
      `INSERT INTO question_types (code, name, scoring_method, is_active, description)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, code, name, scoring_method, is_active, description, updated_at`,
      [supportedCode, input.name, input.scoringMethod, input.isActive, input.description ?? null],
    );
    const row = res.rows[0]!;
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_CATALOG_ITEM',
      targetType: 'question_types',
      targetId: row.id,
      metadata: { code: row.code, scoringMethod: row.scoring_method },
    });
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      scoringMethod: row.scoring_method,
      isActive: row.is_active,
      description: row.description,
      questionCount: 0,
      isRuntimeSupported: true,
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  } catch (err) {
    mapPgCatalogError(err, 'Mã dạng câu hỏi đã tồn tại.', 'Dạng câu hỏi đang được sử dụng.');
  }
}

export async function updateQuestionType(
  id: string,
  rawInput: unknown,
  actor: AdminUser,
): Promise<CatalogQuestionTypeItem> {
  const input = UpdateQuestionTypeSchema.parse(rawInput);
  const pool = getAdminPool();
  const existingRes = await pool.query<{ code: string }>(`SELECT code FROM question_types WHERE id = $1 LIMIT 1`, [
    id,
  ]);
  const existing = existingRes.rows[0];
  if (!existing) throw new CatalogServiceError(404, 'NOT_FOUND', 'Không tìm thấy dạng câu hỏi.');
  assertSupportedQuestionTypeCode(existing.code);

  const res = await pool.query<{
    id: string;
    code: string;
    name: string;
    scoring_method: string;
    is_active: boolean;
    description: string | null;
    updated_at: Date | string;
  }>(
    `UPDATE question_types
        SET name = COALESCE($2, name),
            scoring_method = COALESCE($3, scoring_method),
            is_active = COALESCE($4, is_active),
            description = CASE WHEN $5::boolean THEN $6 ELSE description END,
            updated_at = now()
      WHERE id = $1
      RETURNING id, code, name, scoring_method, is_active, description, updated_at`,
    [
      id,
      input.name ?? null,
      input.scoringMethod ?? null,
      input.isActive ?? null,
      input.description !== undefined,
      input.description ?? null,
    ],
  );
  const row = res.rows[0]!;
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'UPDATE_CATALOG_ITEM',
    targetType: 'question_types',
    targetId: row.id,
    metadata: { code: row.code, changes: input },
  });
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    scoringMethod: row.scoring_method,
    isActive: row.is_active,
    description: row.description,
    questionCount: 0,
    isRuntimeSupported: true,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}
