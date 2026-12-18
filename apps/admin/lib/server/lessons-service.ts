import 'server-only';
import {
  CreateLearningLessonSchema,
  ReorderLearningLessonsSchema,
  UpdateLearningLessonSchema,
  validateLessonPayloadByType,
  type LearningLessonLevelCode,
  type LearningLessonStatus,
  type LearningLessonType,
} from '@shd/contracts';
import type { AdminUser } from '../roles';
import { recordAdminAuditLog, type AdminAuditRecord } from './audit';
import { getAdminPool } from './db';
import { collectStaticLessonSeedRecords } from './static-learning-importer';

export interface LearningLessonRecord {
  id: string;
  slug: string;
  lessonType: LearningLessonType;
  levelCode: LearningLessonLevelCode;
  examStandardCode: string | null;
  title: string;
  summary: string;
  status: LearningLessonStatus;
  displayOrder: number;
  audioAssetId: string | null;
  audioStoragePath: string | null;
  audioUploadStatus: string | null;
  payload: Record<string, unknown>;
  createdBy: string;
  updatedBy: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListLearningLessonsFilter {
  type?: string;
  level?: string;
  status?: string;
  q?: string;
}

export class LessonServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'LessonServiceError';
  }
}

interface LessonRow {
  id: string;
  slug: string;
  lesson_type: LearningLessonType;
  level_code: LearningLessonLevelCode;
  exam_standard_code: string | null;
  title: string;
  summary: string;
  status: LearningLessonStatus;
  display_order: number;
  audio_asset_id: string | null;
  audio_storage_path?: string | null;
  audio_upload_status?: string | null;
  payload: Record<string, unknown>;
  created_by: string;
  updated_by: string;
  published_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapLessonRow(row: LessonRow): LearningLessonRecord {
  return {
    id: row.id,
    slug: row.slug,
    lessonType: row.lesson_type,
    levelCode: row.level_code,
    examStandardCode: row.exam_standard_code,
    title: row.title,
    summary: row.summary ?? '',
    status: row.status,
    displayOrder: Number(row.display_order ?? 10),
    audioAssetId: row.audio_asset_id,
    audioStoragePath: row.audio_storage_path ?? null,
    audioUploadStatus: row.audio_upload_status ?? null,
    payload: row.payload ?? {},
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function extractAudioUrlFromPayload(payload: Record<string, unknown>): string | null {
  for (const key of ['audioUrl', 'audio_url', 'storagePath', 'storage_path', 'storageKey', 'storage_key']) {
    const val = payload[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  if (Array.isArray(payload.items)) {
    for (const item of payload.items as Array<Record<string, unknown>>) {
      for (const field of ['audioUrl', 'audioUrlMale', 'audioUrlFemale', 'storageKey', 'storage_key']) {
        const val = item?.[field];
        if (typeof val === 'string' && val.trim()) {
          return val.trim();
        }
      }
    }
  }
  return null;
}

async function resolveAudioAssetId(
  explicitAssetId: string | null | undefined,
  payload: Record<string, unknown>,
): Promise<string | null> {
  if (explicitAssetId) {
    return explicitAssetId;
  }
  const audioUrl = extractAudioUrlFromPayload(payload);
  if (!audioUrl) return null;

  const candidates = new Set<string>([audioUrl]);
  const addNormalized = (rawPath: string) => {
    let decoded = rawPath;
    try {
      decoded = decodeURIComponent(rawPath);
    } catch {
      // Keep rawPath
    }
    const clean = decoded.split(/[?#]/u)[0]?.replace(/^\/+/u, '') ?? '';
    if (!clean || clean.includes('..') || clean.includes('\\')) return;
    candidates.add(`/${clean}`);
    if (!clean.startsWith('audio/') && !clean.startsWith('media/')) {
      candidates.add(`/audio/${clean}`);
    }
  };

  if (/^https?:\/\//iu.test(audioUrl)) {
    try {
      const parsed = new URL(audioUrl);
      const streamPath = parsed.searchParams.get('path');
      if (parsed.pathname.includes('/api/v1/media/stream') && streamPath) {
        addNormalized(streamPath);
      } else {
        addNormalized(parsed.pathname);
      }
    } catch {
      // Ignore invalid URL parsing
    }
  } else if (audioUrl.startsWith('/api/v1/media/stream')) {
    try {
      const parsed = new URL(audioUrl, 'http://localhost');
      const streamPath = parsed.searchParams.get('path');
      if (streamPath) addNormalized(streamPath);
    } catch {
      // Ignore invalid query parsing
    }
  } else {
    addNormalized(audioUrl);
  }

  const res = await getAdminPool().query<{ id: string }>(
    `SELECT id FROM assets WHERE storage_path = ANY($1::text[]) LIMIT 1`,
    [[...candidates]],
  );
  return res.rows[0]?.id ?? null;
}

const LESSON_SELECT_SQL = `
  SELECT ll.id,
         ll.slug,
         ll.lesson_type,
         ll.level_code,
         ll.exam_standard_code,
         ll.title,
         ll.summary,
         ll.status,
         ll.display_order,
         ll.audio_asset_id,
         a.storage_path AS audio_storage_path,
         a.upload_status AS audio_upload_status,
         ll.payload,
         ll.created_by,
         ll.updated_by,
         ll.published_at,
         ll.created_at,
         ll.updated_at
    FROM learning_lessons ll
    LEFT JOIN assets a ON a.id = ll.audio_asset_id
`;

export async function listLearningLessons(
  filters: ListLearningLessonsFilter = {},
): Promise<LearningLessonRecord[]> {
  const res = await getAdminPool().query<LessonRow>(
    `${LESSON_SELECT_SQL}
      ORDER BY CASE ll.level_code WHEN 'A1' THEN 1 WHEN 'A2' THEN 2 WHEN 'B1' THEN 3 WHEN 'B2' THEN 4 ELSE 9 END ASC,
               ll.display_order ASC,
               ll.updated_at DESC`,
  );

  const items = res.rows.map(mapLessonRow);
  const typeFilter = filters.type?.trim() ?? 'all';
  const levelFilter = filters.level?.trim() ?? 'all';
  const statusFilter = filters.status?.trim() ?? 'all';
  const qNeedle = filters.q?.trim().toLowerCase() ?? '';

  return items.filter((item) => {
    if (typeFilter && typeFilter !== 'all') {
      if (typeFilter === 'skill') {
        if (item.lessonType !== 'hoeren' && item.lessonType !== 'lesen') return false;
      } else if (typeFilter === 'diktat_all') {
        if (item.lessonType !== 'diktat' && item.lessonType !== 'shadowing') return false;
      } else if (item.lessonType !== typeFilter) {
        return false;
      }
    }
    if (levelFilter && levelFilter !== 'all' && item.levelCode !== levelFilter) return false;
    if (statusFilter && statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (qNeedle) {
      return (
        item.title.toLowerCase().includes(qNeedle) ||
        item.slug.toLowerCase().includes(qNeedle) ||
        item.summary.toLowerCase().includes(qNeedle)
      );
    }
    return true;
  });
}

export async function getLearningLessonById(id: string): Promise<LearningLessonRecord | null> {
  const res = await getAdminPool().query<LessonRow>(
    `${LESSON_SELECT_SQL}
      WHERE ll.id = $1
      LIMIT 1`,
    [id],
  );
  const row = res.rows[0];
  return row ? mapLessonRow(row) : null;
}

export async function createLearningLesson(
  rawInput: unknown,
  actor: AdminUser,
): Promise<LearningLessonRecord> {
  const parsed = CreateLearningLessonSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new LessonServiceError(
      400,
      'VALIDATION_FAILED',
      parsed.error.issues[0]?.message ?? 'Dữ liệu bài học không hợp lệ.',
    );
  }
  const input = parsed.data;
  const validatedPayload = validateLessonPayloadByType(input.lessonType, input.payload);
  const audioAssetId = await resolveAudioAssetId(input.audioAssetId ?? null, validatedPayload);

  try {
    const inserted = await getAdminPool().query<{ id: string }>(
      `INSERT INTO learning_lessons (
         slug, lesson_type, level_code, exam_standard_code, title, summary,
         status, display_order, audio_asset_id, payload, created_by, updated_by
       ) VALUES ($1, $2, $3, $4, $5, $6, 'draft', $7, $8, $9::jsonb, $10, $10)
       RETURNING id`,
      [
        input.slug,
        input.lessonType,
        input.levelCode,
        input.examStandardCode ?? null,
        input.title,
        input.summary ?? '',
        input.displayOrder ?? 10,
        audioAssetId,
        JSON.stringify(validatedPayload),
        actor.email,
      ],
    );

    const created = (await getLearningLessonById(inserted.rows[0]!.id))!;
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_LESSON',
      targetType: 'learning_lessons',
      targetId: created.id,
      metadata: {
        slug: created.slug,
        lessonType: created.lessonType,
        levelCode: created.levelCode,
      },
    });
    return created;
  } catch (err) {
    const pgErr = err as { code?: string };
    if (pgErr.code === '23505') {
      throw new LessonServiceError(
        409,
        'DUPLICATE_LESSON_SLUG',
        `Slug bài học "${input.slug}" đã tồn tại trong hệ thống.`,
      );
    }
    if (pgErr.code === '23503') {
      throw new LessonServiceError(
        400,
        'INVALID_REFERENCE',
        'Trình độ CEFR hoặc tài nguyên Audio tham chiếu không tồn tại.',
      );
    }
    throw err;
  }
}

export async function updateLearningLesson(
  id: string,
  rawInput: unknown,
  actor: AdminUser,
): Promise<LearningLessonRecord> {
  const existing = await getLearningLessonById(id);
  if (!existing) {
    throw new LessonServiceError(404, 'NOT_FOUND', 'Không tìm thấy bài học cần cập nhật.');
  }

  const parsed = UpdateLearningLessonSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new LessonServiceError(
      400,
      'VALIDATION_FAILED',
      parsed.error.issues[0]?.message ?? 'Dữ liệu cập nhật bài học không hợp lệ.',
    );
  }
  const input = parsed.data;

  let nextPayload = existing.payload;
  if (input.payload !== undefined) {
    try {
      nextPayload = validateLessonPayloadByType(existing.lessonType, input.payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Payload bài học không hợp lệ.';
      throw new LessonServiceError(400, 'VALIDATION_FAILED', msg);
    }
  }

  const nextAudioAssetId =
    input.audioAssetId !== undefined
      ? await resolveAudioAssetId(input.audioAssetId, nextPayload)
      : input.payload !== undefined
        ? await resolveAudioAssetId(null, nextPayload) ?? existing.audioAssetId
        : existing.audioAssetId;

  try {
    await getAdminPool().query(
      `UPDATE learning_lessons
          SET slug = COALESCE($2, slug),
              level_code = COALESCE($3, level_code),
              exam_standard_code = CASE WHEN $4::boolean THEN $5 ELSE exam_standard_code END,
              title = COALESCE($6, title),
              summary = COALESCE($7, summary),
              display_order = COALESCE($8, display_order),
              audio_asset_id = $9,
              payload = $10::jsonb,
              updated_by = $11,
              updated_at = now()
        WHERE id = $1`,
      [
        id,
        input.slug ?? null,
        input.levelCode ?? null,
        input.examStandardCode !== undefined,
        input.examStandardCode ?? null,
        input.title ?? null,
        input.summary ?? null,
        input.displayOrder ?? null,
        nextAudioAssetId,
        JSON.stringify(nextPayload),
        actor.email,
      ],
    );

    const updated = (await getLearningLessonById(id))!;
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_LESSON',
      targetType: 'learning_lessons',
      targetId: id,
      metadata: {
        slug: updated.slug,
        lessonType: updated.lessonType,
        levelCode: updated.levelCode,
        status: updated.status,
      },
    });
    return updated;
  } catch (err) {
    const pgErr = err as { code?: string };
    if (pgErr.code === '23505') {
      throw new LessonServiceError(409, 'DUPLICATE_LESSON_SLUG', 'Slug bài học bị trùng với bài khác.');
    }
    throw err;
  }
}

export async function publishLearningLesson(
  id: string,
  actor: AdminUser,
): Promise<LearningLessonRecord> {
  const existing = await getLearningLessonById(id);
  if (!existing) {
    throw new LessonServiceError(404, 'NOT_FOUND', 'Không tìm thấy bài học để xuất bản.');
  }

  try {
    validateLessonPayloadByType(existing.lessonType, existing.payload);
  } catch (err) {
    throw new LessonServiceError(
      422,
      'INVALID_PAYLOAD',
      err instanceof Error ? err.message : 'Nội dung bài học chưa hợp lệ để xuất bản.',
    );
  }

  if (existing.audioUploadStatus === 'missing' || existing.audioUploadStatus === 'failed') {
    throw new LessonServiceError(
      422,
      'MEDIA_ASSET_INVALID',
      `Tài nguyên Audio (${existing.audioStoragePath}) đang ở trạng thái ${existing.audioUploadStatus}. Hãy kiểm tra lại trong Kho R2 (/media).`,
    );
  }
  if (existing.lessonType === 'hoeren' && !extractAudioUrlFromPayload(existing.payload)) {
    throw new LessonServiceError(
      422,
      'AUDIO_REQUIRED',
      'Bài luyện nghe Hören bắt buộc phải gắn đường dẫn Audio (.mp3) trước khi xuất bản.',
    );
  }

  await getAdminPool().query(
    `UPDATE learning_lessons
        SET status = 'published',
            published_at = COALESCE(published_at, now()),
            updated_by = $2,
            updated_at = now()
      WHERE id = $1`,
    [id, actor.email],
  );

  const published = (await getLearningLessonById(id))!;
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'PUBLISH_LESSON',
    targetType: 'learning_lessons',
    targetId: id,
    metadata: {
      slug: published.slug,
      lessonType: published.lessonType,
      levelCode: published.levelCode,
    },
  });
  return published;
}

export async function archiveLearningLesson(
  id: string,
  actor: AdminUser,
): Promise<LearningLessonRecord> {
  const existing = await getLearningLessonById(id);
  if (!existing) {
    throw new LessonServiceError(404, 'NOT_FOUND', 'Không tìm thấy bài học để lưu trữ.');
  }

  await getAdminPool().query(
    `UPDATE learning_lessons
        SET status = 'archived',
            updated_by = $2,
            updated_at = now()
      WHERE id = $1`,
    [id, actor.email],
  );

  const archived = (await getLearningLessonById(id))!;
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ARCHIVE_LESSON',
    targetType: 'learning_lessons',
    targetId: id,
    metadata: {
      slug: archived.slug,
      lessonType: archived.lessonType,
      previousStatus: existing.status,
    },
  });
  return archived;
}

export async function deleteLearningLesson(id: string, actor: AdminUser): Promise<void> {
  const existing = await getLearningLessonById(id);
  if (!existing) {
    throw new LessonServiceError(404, 'NOT_FOUND', 'Không tìm thấy bài học cần xóa.');
  }
  if (existing.status === 'published') {
    throw new LessonServiceError(
      409,
      'LESSON_IS_PUBLISHED',
      'Không thể xóa trực tiếp bài học đang xuất bản. Hãy chuyển về trạng thái Lưu trữ (Archived) trước.',
    );
  }

  await getAdminPool().query(`DELETE FROM learning_lessons WHERE id = $1`, [id]);
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ARCHIVE_LESSON',
    targetType: 'learning_lessons',
    targetId: id,
    metadata: {
      slug: existing.slug,
      deletedDraftOrArchived: true,
    },
  });
}

export async function reorderLearningLessons(
  rawInput: unknown,
  actor: AdminUser,
): Promise<{ updatedCount: number }> {
  const parsed = ReorderLearningLessonsSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new LessonServiceError(
      400,
      'VALIDATION_FAILED',
      parsed.error.issues[0]?.message ?? 'Danh sách thứ tự bài học không hợp lệ.',
    );
  }

  const client = await getAdminPool().connect();
  try {
    await client.query('BEGIN');
    for (const item of parsed.data.items) {
      await client.query(
        `UPDATE learning_lessons
            SET display_order = $2,
                updated_by = $3,
                updated_at = now()
          WHERE id = $1`,
        [item.id, item.displayOrder, actor.email],
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'REORDER_LESSONS',
    targetType: 'learning_lessons',
    targetId: parsed.data.items[0]!.id,
    metadata: {
      itemCount: parsed.data.items.length,
      items: parsed.data.items.slice(0, 20),
    },
  });

  return { updatedCount: parsed.data.items.length };
}

function mapLessonImportDbError(err: unknown): LessonServiceError {
  if (err instanceof LessonServiceError) {
    return err;
  }
  const pgErr = err as { code?: string; constraint?: string; message?: string };
  const code = pgErr?.code ?? '';
  const sanitizedMessage = pgErr?.message ? pgErr.message.slice(0, 200) : 'unknown_error';
  console.error('[lessons-service:importStaticFixturesToLessons]', {
    code: code || null,
    constraint: pgErr?.constraint ?? null,
    message: sanitizedMessage,
  });

  if (code === '23503') {
    return new LessonServiceError(
      400,
      'DB_FOREIGN_KEY_ERROR',
      'Trình độ CEFR trong học liệu mẫu chưa được khởi tạo trong bảng levels.',
    );
  }
  if (code === '23514') {
    return new LessonServiceError(
      400,
      'DB_CHECK_VIOLATION',
      `Học liệu mẫu vi phạm ràng buộc dữ liệu (${pgErr.constraint ?? 'check_constraint'}).`,
    );
  }
  if (code === '42P01') {
    return new LessonServiceError(
      500,
      'DB_SCHEMA_MISSING',
      'Bảng learning_lessons hoặc levels chưa tồn tại trên DB. Vui lòng kiểm tra migration 0039.',
    );
  }
  if (code === '42501') {
    return new LessonServiceError(
      500,
      'DB_PERMISSION_DENIED',
      'Tài khoản DB không đủ quyền ghi vào bảng learning_lessons hoặc admin_audit_logs.',
    );
  }
  if (code === '42P08' || code === '22P02') {
    return new LessonServiceError(
      500,
      'DB_QUERY_TYPE_ERROR',
      'Lỗi kiểu dữ liệu SQL khi nạp học liệu mẫu vào PostgreSQL.',
    );
  }
  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    code === '57P01' ||
    code.startsWith('08')
  ) {
    return new LessonServiceError(
      503,
      'DB_CONNECTION_ERROR',
      'Không thể kết nối tới cơ sở dữ liệu PostgreSQL khi nạp học liệu mẫu.',
    );
  }
  return new LessonServiceError(
    500,
    'LESSON_IMPORT_FAILED',
    'Không thể nạp học liệu mẫu vào cơ sở dữ liệu.',
  );
}

export async function importStaticFixturesToLessons(
  actor: AdminUser,
  initialStatus: 'draft' | 'published' = 'published',
): Promise<{ importedCount: number; skippedCount: number; totalSeeds: number }> {
  const seeds = await collectStaticLessonSeedRecords();
  if (seeds.length === 0) {
    throw new LessonServiceError(
      500,
      'EMPTY_STATIC_SEEDS',
      'Không tìm thấy bộ học liệu mẫu hợp lệ trong gói ứng dụng.',
    );
  }

  const serializedSeeds = seeds.map((seed) => {
    try {
      const validatedPayload = validateLessonPayloadByType(seed.lessonType, seed.payload);
      return {
        slug: seed.slug,
        lessonType: seed.lessonType,
        levelCode: seed.levelCode,
        examStandardCode: seed.examStandardCode ?? '',
        title: seed.title,
        summary: seed.summary ?? '',
        displayOrder: seed.displayOrder,
        payload: validatedPayload,
      };
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Payload học liệu mẫu không hợp lệ.';
      throw new LessonServiceError(
        400,
        'VALIDATION_FAILED',
        `Học liệu mẫu "${seed.slug}" chưa hợp lệ: ${detail}`,
      );
    }
  });

  const client = await getAdminPool().connect();
  let inTransaction = false;
  try {
    await client.query('BEGIN');
    inTransaction = true;

    const inserted = await client.query<{ id: string }>(
      `INSERT INTO learning_lessons (
         slug,
         lesson_type,
         level_code,
         exam_standard_code,
         title,
         summary,
         status,
         display_order,
         payload,
         created_by,
         updated_by,
         published_at
       )
       SELECT
         (item->>'slug')::varchar,
         (item->>'lessonType')::varchar,
         (item->>'levelCode')::varchar,
         NULLIF(item->>'examStandardCode', '')::varchar,
         item->>'title',
         COALESCE(item->>'summary', ''),
         $2::varchar,
         (item->>'displayOrder')::integer,
         item->'payload',
         $3::varchar,
         $3::varchar,
         CASE WHEN $2::varchar = 'published' THEN now() ELSE NULL END
       FROM jsonb_array_elements($1::jsonb) AS item
       ON CONFLICT (slug) DO NOTHING
       RETURNING id`,
      [JSON.stringify(serializedSeeds), initialStatus, actor.email],
    );

    const importedCount = inserted.rows.length;
    const skippedCount = serializedSeeds.length - importedCount;

    if (importedCount > 0) {
      await recordAdminAuditLog(
        {
          actorEmail: actor.email,
          actorRole: actor.role,
          action: 'CREATE_LESSON',
          targetType: 'learning_lessons',
          targetId: 'static-import',
          metadata: {
            importedCount,
            skippedCount,
            totalSeeds: serializedSeeds.length,
            initialStatus,
          },
        },
        client,
      );
    }

    await client.query('COMMIT');
    inTransaction = false;
    return { importedCount, skippedCount, totalSeeds: serializedSeeds.length };
  } catch (err) {
    if (inTransaction) {
      await client.query('ROLLBACK').catch(() => {});
    }
    throw mapLessonImportDbError(err);
  } finally {
    client.release();
  }
}

export async function listLessonAuditLogs(limit = 30): Promise<AdminAuditRecord[]> {
  const res = await getAdminPool().query<{
    id: string;
    actor_email: string;
    actor_role: string;
    action: AdminAuditRecord['action'];
    target_type: string;
    target_id: string;
    metadata: Record<string, unknown>;
    created_at: Date | string;
  }>(
    `SELECT id, actor_email, actor_role, action, target_type, target_id, metadata, created_at
       FROM admin_audit_logs
      WHERE action IN (
        'CREATE_LESSON',
        'UPDATE_LESSON',
        'PUBLISH_LESSON',
        'ARCHIVE_LESSON',
        'REORDER_LESSONS'
      )
      ORDER BY created_at DESC
      LIMIT $1`,
    [limit],
  );
  return res.rows.map((row) => ({
    id: row.id,
    actorEmail: row.actor_email,
    actorRole: row.actor_role,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    metadata: row.metadata ?? {},
    createdAt: new Date(row.created_at).toISOString(),
  }));
}
