import 'server-only';
import { createHash } from 'node:crypto';
import { validateExamFixture, type ParsedExamFixture } from '@shd/contracts';
import type pg from 'pg';
import {
  collectDraftAudioUrls,
  runAiTechnicalCheck,
  type AiCheckReport,
  type DraftCefrLevel,
  type DraftProviderFormat,
  type ExamWorkflowStatus,
} from '../exam-workflow';
import { normalizeAdminRole, type AdminUser } from '../roles';
import { recordAdminAuditLog } from './audit';
import { getAdminPool } from './db';

export interface AdminExamDraftRecord {
  id: string;
  examCode: string;
  slug: string;
  title: string;
  cefrLevel: DraftCefrLevel;
  providerFormat: DraftProviderFormat;
  workflowStatus: ExamWorkflowStatus;
  payload: Record<string, unknown>;
  seoPublicQuestionOrders: number[];
  aiCheckReport: AiCheckReport | Record<string, unknown>;
  reviewNotes: string | null;
  publishedExamId: string | null;
  publishedVersionId: string | null;
  createdBy: string;
  updatedBy: string;
  approvedBy: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContentReviewRecord {
  id: string;
  draftId: string | null;
  versionId: string | null;
  reviewerType: 'ai' | 'teacher';
  reviewerId: string | null;
  reviewerEmail: string | null;
  reviewStatus: 'approved' | 'rejected' | 'needs_revision';
  feedbackNotes: string | null;
  createdAt: string;
}

export class CmsDraftError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'CmsDraftError';
  }
}

interface DraftRow {
  id: string;
  exam_code: string;
  slug: string;
  title: string;
  cefr_level: DraftCefrLevel;
  provider_format: DraftProviderFormat;
  workflow_status: ExamWorkflowStatus;
  payload: Record<string, unknown>;
  seo_public_question_orders: number[];
  ai_check_report: AiCheckReport | Record<string, unknown>;
  review_notes: string | null;
  published_exam_id: string | null;
  published_version_id: string | null;
  created_by: string;
  updated_by: string;
  approved_by: string | null;
  published_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapDraftRow(row: DraftRow): AdminExamDraftRecord {
  return {
    id: row.id,
    examCode: row.exam_code,
    slug: row.slug,
    title: row.title,
    cefrLevel: row.cefr_level,
    providerFormat: row.provider_format,
    workflowStatus: row.workflow_status,
    payload: row.payload ?? {},
    seoPublicQuestionOrders: Array.isArray(row.seo_public_question_orders)
      ? row.seo_public_question_orders.map(Number)
      : [1, 2],
    aiCheckReport: row.ai_check_report ?? {},
    reviewNotes: row.review_notes,
    publishedExamId: row.published_exam_id,
    publishedVersionId: row.published_version_id,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    approvedBy: row.approved_by,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function listAdminExamDrafts(): Promise<AdminExamDraftRecord[]> {
  const res = await getAdminPool().query<DraftRow>(
    `SELECT id, exam_code, slug, title, cefr_level, provider_format, workflow_status,
            payload, seo_public_question_orders, ai_check_report, review_notes,
            published_exam_id, published_version_id, created_by, updated_by, approved_by,
            published_at, created_at, updated_at
       FROM admin_exam_drafts
      ORDER BY updated_at DESC, created_at DESC`,
  );
  return res.rows.map(mapDraftRow);
}

export async function getAdminExamDraftById(id: string): Promise<AdminExamDraftRecord | null> {
  const res = await getAdminPool().query<DraftRow>(
    `SELECT id, exam_code, slug, title, cefr_level, provider_format, workflow_status,
            payload, seo_public_question_orders, ai_check_report, review_notes,
            published_exam_id, published_version_id, created_by, updated_by, approved_by,
            published_at, created_at, updated_at
       FROM admin_exam_drafts
      WHERE id = $1`,
    [id],
  );
  const row = res.rows[0];
  return row ? mapDraftRow(row) : null;
}

export async function createAdminExamDraft(
  input: {
    examCode: string;
    slug: string;
    title: string;
    cefrLevel: DraftCefrLevel;
    providerFormat: DraftProviderFormat;
    seoPublicQuestionOrders: number[];
    payload: Record<string, unknown>;
  },
  actor: AdminUser,
): Promise<AdminExamDraftRecord> {
  try {
    const res = await getAdminPool().query<DraftRow>(
      `INSERT INTO admin_exam_drafts (
         exam_code, slug, title, cefr_level, provider_format, workflow_status,
         payload, seo_public_question_orders, created_by, updated_by
       ) VALUES ($1, $2, $3, $4, $5, 'draft', $6::jsonb, $7::jsonb, $8, $8)
       RETURNING id, exam_code, slug, title, cefr_level, provider_format, workflow_status,
                 payload, seo_public_question_orders, ai_check_report, review_notes,
                 published_exam_id, published_version_id, created_by, updated_by, approved_by,
                 published_at, created_at, updated_at`,
      [
        input.examCode,
        input.slug,
        input.title,
        input.cefrLevel,
        input.providerFormat,
        JSON.stringify(input.payload),
        JSON.stringify(input.seoPublicQuestionOrders),
        actor.email,
      ],
    );
    const created = mapDraftRow(res.rows[0]!);
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_EXAM_DRAFT',
      targetType: 'admin_exam_drafts',
      targetId: created.id,
      metadata: { examCode: created.examCode, slug: created.slug, cefrLevel: created.cefrLevel },
    });
    return created;
  } catch (err) {
    const pgErr = err as { code?: string };
    if (pgErr.code === '23505') {
      throw new CmsDraftError(409, 'DUPLICATE_DRAFT', 'Mã đề (exam_code) hoặc slug đã tồn tại trong danh sách nháp.');
    }
    throw err;
  }
}

export async function updateAdminExamDraft(
  id: string,
  input: Partial<{
    examCode: string;
    slug: string;
    title: string;
    cefrLevel: DraftCefrLevel;
    providerFormat: DraftProviderFormat;
    seoPublicQuestionOrders: number[];
    payload: Record<string, unknown>;
    expectedUpdatedAt?: string;
  }>,
  actor: AdminUser,
): Promise<AdminExamDraftRecord> {
  const existing = await getAdminExamDraftById(id);
  if (!existing) {
    throw new CmsDraftError(404, 'NOT_FOUND', 'Không tìm thấy bản nháp đề thi.');
  }

  let expectedTimestampIso: string | null = null;
  if (input.expectedUpdatedAt) {
    const parsedExpected = Date.parse(input.expectedUpdatedAt);
    if (Number.isNaN(parsedExpected)) {
      throw new CmsDraftError(400, 'VALIDATION_FAILED', 'expectedUpdatedAt không hợp lệ.');
    }
    const existingMs = Date.parse(existing.updatedAt);
    if (Math.abs(existingMs - parsedExpected) > 10) {
      throw new CmsDraftError(
        409,
        'OPTIMISTIC_LOCK_CONFLICT',
        `Xung đột cập nhật đồng thời: bản nháp "${existing.title}" đã được "${existing.updatedBy}" chỉnh sửa lúc ${new Date(existing.updatedAt).toLocaleString('vi-VN')}. Vui lòng tải lại bản mới nhất trước khi lưu.`,
      );
    }
    expectedTimestampIso = new Date(parsedExpected).toISOString();
  }

  const nextExamCode = input.examCode ?? existing.examCode;
  const nextSlug = input.slug ?? existing.slug;
  const nextTitle = input.title ?? existing.title;
  const nextLevel = input.cefrLevel ?? existing.cefrLevel;
  const nextProvider = input.providerFormat ?? existing.providerFormat;
  const nextSeo = input.seoPublicQuestionOrders ?? existing.seoPublicQuestionOrders;
  const nextPayload = input.payload ?? existing.payload;

  try {
    const res = await getAdminPool().query<DraftRow>(
      `UPDATE admin_exam_drafts
          SET exam_code = $2,
              slug = $3,
              title = $4,
              cefr_level = $5,
              provider_format = $6,
              payload = $7::jsonb,
              seo_public_question_orders = $8::jsonb,
              workflow_status = 'draft',
              approved_by = NULL,
              updated_by = $9,
              updated_at = now()
        WHERE id = $1
          AND ($10::timestamptz IS NULL OR date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $10::timestamptz))
        RETURNING id, exam_code, slug, title, cefr_level, provider_format, workflow_status,
                  payload, seo_public_question_orders, ai_check_report, review_notes,
                  published_exam_id, published_version_id, created_by, updated_by, approved_by,
                  published_at, created_at, updated_at`,
      [
        id,
        nextExamCode,
        nextSlug,
        nextTitle,
        nextLevel,
        nextProvider,
        JSON.stringify(nextPayload),
        JSON.stringify(nextSeo),
        actor.email,
        expectedTimestampIso,
      ],
    );
    if (!res.rows[0]) {
      throw new CmsDraftError(
        409,
        'OPTIMISTIC_LOCK_CONFLICT',
        'Bản nháp vừa được cập nhật bởi phiên làm việc khác. Vui lòng tải lại trước khi lưu.',
      );
    }
    const updated = mapDraftRow(res.rows[0]);
    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_EXAM_DRAFT',
      targetType: 'admin_exam_drafts',
      targetId: updated.id,
      metadata: {
        examCode: updated.examCode,
        resetToDraft: true,
        previousWorkflowStatus: existing.workflowStatus,
      },
    });
    return updated;
  } catch (err) {
    if (err instanceof CmsDraftError) throw err;
    const pgErr = err as { code?: string };
    if (pgErr.code === '23505') {
      throw new CmsDraftError(409, 'DUPLICATE_DRAFT', 'Mã đề (exam_code) hoặc slug đã bị trùng với đề khác.');
    }
    throw err;
  }
}

export async function deleteAdminExamDraft(id: string, actor: AdminUser): Promise<void> {
  const existing = await getAdminExamDraftById(id);
  if (!existing) {
    throw new CmsDraftError(404, 'NOT_FOUND', 'Không tìm thấy bản nháp cần xóa.');
  }
  if (existing.workflowStatus === 'published' && normalizeAdminRole(actor.role) !== 'admin') {
    throw new CmsDraftError(403, 'FORBIDDEN', 'Chỉ Quản trị viên mới được xóa bản nháp đã xuất bản.');
  }
  await getAdminPool().query('DELETE FROM admin_exam_drafts WHERE id = $1', [id]);
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DELETE_EXAM_DRAFT',
    targetType: 'admin_exam_drafts',
    targetId: id,
    metadata: { examCode: existing.examCode, previousStatus: existing.workflowStatus },
  });
}

function expandAssetPathCandidates(audioUrl: string): string[] {
  const candidates = new Set<string>([audioUrl]);
  if (/^https?:\/\//iu.test(audioUrl)) {
    try {
      const url = new URL(audioUrl);
      const pathname = decodeURIComponent(url.pathname).replace(/^\/+/u, '');
      if (pathname) {
        candidates.add(`/${pathname}`);
        if (!pathname.startsWith('audio/') && !pathname.startsWith('media/')) {
          candidates.add(`/audio/${pathname}`);
          candidates.add(`/media/${pathname}`);
        }
      }
    } catch {
      // Ignore malformed URL fallback
    }
  }
  return [...candidates];
}

async function resolveAssetStatusMapForDraft(
  payload: Record<string, unknown>,
): Promise<Map<string, string>> {
  const urls = collectDraftAudioUrls(payload);
  const statusMap = new Map<string, string>();
  if (urls.length === 0) return statusMap;

  const candidatePairs = urls.map((url) => ({
    url,
    candidates: expandAssetPathCandidates(url),
  }));
  const allPaths = [...new Set(candidatePairs.flatMap((pair) => pair.candidates))];

  const res = await getAdminPool().query<{ storage_path: string; upload_status: string }>(
    `SELECT storage_path, upload_status
       FROM assets
      WHERE storage_path = ANY($1::text[])`,
    [allPaths],
  );
  const dbMap = new Map(res.rows.map((row) => [row.storage_path, row.upload_status]));
  for (const pair of candidatePairs) {
    for (const candidate of pair.candidates) {
      const matched = dbMap.get(candidate);
      if (matched) {
        statusMap.set(pair.url, matched);
        break;
      }
    }
  }
  return statusMap;
}

async function recordContentReviewEntry(input: {
  draftId: string | null;
  versionId: string | null;
  reviewerType: 'ai' | 'teacher';
  actor?: AdminUser;
  reviewStatus: 'approved' | 'rejected' | 'needs_revision';
  feedbackNotes: string;
}) {
  await getAdminPool().query(
    `SELECT record_draft_content_review($1::uuid, $2::uuid, $3::varchar, $4::varchar, $5::uuid, $6::varchar, $7::text)`,
    [
      input.draftId,
      input.versionId,
      input.reviewerType,
      input.actor?.email ?? null,
      input.actor?.staffId ?? null,
      input.reviewStatus,
      input.feedbackNotes,
    ],
  );
}

export async function listDraftContentReviews(draftId: string): Promise<ContentReviewRecord[]> {
  const res = await getAdminPool().query<{
    id: string;
    draft_id: string | null;
    version_id: string | null;
    reviewer_type: 'ai' | 'teacher';
    reviewer_id: string | null;
    reviewer_email: string | null;
    staff_email: string | null;
    review_status: 'approved' | 'rejected' | 'needs_revision';
    feedback_notes: string | null;
    created_at: Date | string;
  }>(
    `SELECT cr.id,
            cr.draft_id,
            cr.version_id,
            cr.reviewer_type,
            cr.reviewer_id,
            cr.reviewer_email,
            su.email AS staff_email,
            cr.review_status,
            cr.feedback_notes,
            cr.created_at
       FROM content_reviews cr
       LEFT JOIN staff_users su ON su.id = cr.reviewer_id
      WHERE cr.draft_id = $1
         OR cr.version_id IN (SELECT published_version_id FROM admin_exam_drafts WHERE id = $1 AND published_version_id IS NOT NULL)
      ORDER BY cr.created_at DESC
      LIMIT 30`,
    [draftId],
  );
  return res.rows.map((row) => ({
    id: row.id,
    draftId: row.draft_id,
    versionId: row.version_id,
    reviewerType: row.reviewer_type,
    reviewerId: row.reviewer_id,
    reviewerEmail: row.reviewer_email ?? row.staff_email,
    reviewStatus: row.review_status,
    feedbackNotes: row.feedback_notes,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function aiCheckAdminExamDraft(
  id: string,
  actor: AdminUser,
): Promise<{ draft: AdminExamDraftRecord; report: AiCheckReport }> {
  const existing = await getAdminExamDraftById(id);
  if (!existing) {
    throw new CmsDraftError(404, 'NOT_FOUND', 'Không tìm thấy bản nháp để kiểm định.');
  }

  const assetStatusesByPath = await resolveAssetStatusMapForDraft(existing.payload);
  const report = runAiTechnicalCheck(existing.payload, { assetStatusesByPath });
  const nextStatus: ExamWorkflowStatus = report.passed ? 'ai_checked' : 'draft';
  const nextApprovedBy = report.passed ? existing.approvedBy : null;

  const res = await getAdminPool().query<DraftRow>(
    `UPDATE admin_exam_drafts
        SET ai_check_report = $2::jsonb,
            workflow_status = $3::varchar,
            approved_by = $4::varchar,
            updated_by = $5::varchar,
            updated_at = now()
      WHERE id = $1
      RETURNING id, exam_code, slug, title, cefr_level, provider_format, workflow_status,
                payload, seo_public_question_orders, ai_check_report, review_notes,
                published_exam_id, published_version_id, created_by, updated_by, approved_by,
                published_at, created_at, updated_at`,
    [id, JSON.stringify(report), nextStatus, nextApprovedBy, actor.email],
  );

  const updated = mapDraftRow(res.rows[0]!);
  const aiFeedback = report.passed
    ? `AI-Check ĐẠT (${report.summary.totalQuestions} câu hỏi, ${report.warnings.length} cảnh báo).`
    : `AI-Check CHƯA ĐẠT (${report.errors.length} lỗi): ${report.errors.slice(0, 3).join(' | ')}`;

  await recordContentReviewEntry({
    draftId: id,
    versionId: existing.publishedVersionId,
    reviewerType: 'ai',
    reviewStatus: report.passed ? 'approved' : 'needs_revision',
    feedbackNotes: aiFeedback,
  });

  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'AI_CHECK_EXAM_DRAFT',
    targetType: 'admin_exam_drafts',
    targetId: id,
    metadata: {
      passed: report.passed,
      errorCount: report.errors.length,
      warningCount: report.warnings.length,
      workflowStatus: updated.workflowStatus,
    },
  });

  return { draft: updated, report };
}

export async function approveAdminExamDraft(
  id: string,
  reviewNotes: string | undefined,
  actor: AdminUser,
): Promise<AdminExamDraftRecord> {
  const existing = await getAdminExamDraftById(id);
  if (!existing) {
    throw new CmsDraftError(404, 'NOT_FOUND', 'Không tìm thấy bản nháp để phê duyệt.');
  }
  if (existing.workflowStatus !== 'ai_checked') {
    throw new CmsDraftError(
      409,
      'PRECONDITION_FAILED',
      'Bản nháp phải vượt qua bước Kiểm tra kỹ thuật (ai_checked) trước khi Giảng viên duyệt.',
    );
  }

  const cleanNotes = reviewNotes?.trim() || 'Đã rà soát nội dung học thuật và đáp án chuẩn.';
  const res = await getAdminPool().query<DraftRow>(
    `UPDATE admin_exam_drafts
        SET workflow_status = 'teacher_approved',
            approved_by = $2,
            review_notes = COALESCE($3, review_notes),
            updated_by = $2,
            updated_at = now()
      WHERE id = $1
      RETURNING id, exam_code, slug, title, cefr_level, provider_format, workflow_status,
                payload, seo_public_question_orders, ai_check_report, review_notes,
                published_exam_id, published_version_id, created_by, updated_by, approved_by,
                published_at, created_at, updated_at`,
    [id, actor.email, reviewNotes?.trim() || null],
  );

  const updated = mapDraftRow(res.rows[0]!);
  await recordContentReviewEntry({
    draftId: id,
    versionId: existing.publishedVersionId,
    reviewerType: 'teacher',
    actor,
    reviewStatus: 'approved',
    feedbackNotes: cleanNotes,
  });

  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'APPROVE_EXAM_DRAFT',
    targetType: 'admin_exam_drafts',
    targetId: id,
    metadata: { examCode: updated.examCode, approvedBy: actor.email, reviewNotes: cleanNotes },
  });

  return updated;
}

export async function rejectAdminExamDraft(
  id: string,
  reason: string,
  actor: AdminUser,
): Promise<AdminExamDraftRecord> {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new CmsDraftError(400, 'VALIDATION_FAILED', 'Bắt buộc nhập lý do từ chối duyệt bản nháp.');
  }

  const existing = await getAdminExamDraftById(id);
  if (!existing) {
    throw new CmsDraftError(404, 'NOT_FOUND', 'Không tìm thấy bản nháp để từ chối.');
  }
  if (existing.workflowStatus === 'published') {
    throw new CmsDraftError(
      409,
      'PRECONDITION_FAILED',
      'Bản nháp đã ở trạng thái xuất bản. Hãy gỡ xuất bản (Unpublish) hoặc chỉnh sửa phiên bản mới thay vì reject.',
    );
  }

  const res = await getAdminPool().query<DraftRow>(
    `UPDATE admin_exam_drafts
        SET workflow_status = 'draft',
            approved_by = NULL,
            review_notes = $2,
            updated_by = $3,
            updated_at = now()
      WHERE id = $1
      RETURNING id, exam_code, slug, title, cefr_level, provider_format, workflow_status,
                payload, seo_public_question_orders, ai_check_report, review_notes,
                published_exam_id, published_version_id, created_by, updated_by, approved_by,
                published_at, created_at, updated_at`,
    [id, cleanReason, actor.email],
  );

  const updated = mapDraftRow(res.rows[0]!);
  await recordContentReviewEntry({
    draftId: id,
    versionId: existing.publishedVersionId,
    reviewerType: 'teacher',
    actor,
    reviewStatus: 'rejected',
    feedbackNotes: cleanReason,
  });

  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'REJECT_EXAM_DRAFT',
    targetType: 'admin_exam_drafts',
    targetId: id,
    metadata: {
      examCode: updated.examCode,
      previousStatus: existing.workflowStatus,
      reason: cleanReason,
    },
  });

  return updated;
}

function parseFixtureForPublish(rawPayload: Record<string, unknown>): ParsedExamFixture {
  try {
    return validateExamFixture(rawPayload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (!/(?:Lesen|Hoeren) points mismatch/iu.test(msg)) {
      throw new CmsDraftError(422, 'INVALID_PAYLOAD', msg || 'Cấu trúc đề thi không đạt chuẩn để xuất bản.');
    }
    const meta = (rawPayload.examMetadata ?? {}) as Record<string, unknown>;
    const sections = Array.isArray(rawPayload.sections)
      ? (rawPayload.sections as Array<Record<string, unknown>>)
      : [];
    const keys = Array.isArray(rawPayload.serverGradingKeys)
      ? (rawPayload.serverGradingKeys as Array<Record<string, unknown>>)
      : [];
    const keyMap = new Map(keys.map((k) => [String(k.questionId), Number(k.points ?? 0)]));
    let lesenPts = 0;
    let hoerenPts = 0;
    for (const s of sections) {
      const qs = Array.isArray(s.parts)
        ? (s.parts as Array<Record<string, unknown>>).flatMap((p) =>
            Array.isArray(p.questions) ? (p.questions as Array<Record<string, unknown>>) : [],
          )
        : Array.isArray(s.questions)
          ? (s.questions as Array<Record<string, unknown>>)
          : [];
      for (const q of qs) {
        const pts = keyMap.get(String(q.id)) ?? 0;
        if (s.skill === 'Lesen') lesenPts += pts;
        if (s.skill === 'Hoeren') hoerenPts += pts;
      }
    }
    const originalPolicy = (meta.scoringPolicy ?? {}) as Record<string, unknown>;
    const normalized = validateExamFixture({
      ...rawPayload,
      examMetadata: {
        ...meta,
        scoringPolicy: {
          lesenMaxPoints: lesenPts > 0 ? Math.round(lesenPts * 100) / 100 : Number(originalPolicy.lesenMaxPoints ?? 1),
          hoerenMaxPoints: hoerenPts > 0 ? Math.round(hoerenPts * 100) / 100 : Number(originalPolicy.hoerenMaxPoints ?? 1),
          minPassingScorePerSkill: Math.min(
            Number(originalPolicy.minPassingScorePerSkill ?? 0),
            lesenPts > 0 ? lesenPts : Number.POSITIVE_INFINITY,
            hoerenPts > 0 ? hoerenPts : Number.POSITIVE_INFINITY,
          ),
        },
      },
    });
    return {
      ...normalized,
      publicPayload: {
        ...normalized.publicPayload,
        examMetadata: {
          ...normalized.publicPayload.examMetadata,
          scoringPolicy: {
            lesenMaxPoints: Number(originalPolicy.lesenMaxPoints ?? normalized.publicPayload.examMetadata.scoringPolicy.lesenMaxPoints),
            hoerenMaxPoints: Number(originalPolicy.hoerenMaxPoints ?? normalized.publicPayload.examMetadata.scoringPolicy.hoerenMaxPoints),
            minPassingScorePerSkill: Number(originalPolicy.minPassingScorePerSkill ?? normalized.publicPayload.examMetadata.scoringPolicy.minPassingScorePerSkill),
          },
        },
      },
    };
  }
}

async function queryOne<T extends pg.QueryResultRow>(
  client: pg.PoolClient,
  text: string,
  values: unknown[],
): Promise<T> {
  const res = await client.query<T>(text, values);
  if (!res.rows[0]) throw new Error(`Expected one row from query: ${text}`);
  return res.rows[0];
}

function resolveStandardCode(providerFormat: string): string {
  const lower = providerFormat.toLowerCase();
  if (lower.includes('ösd') || lower.includes('osd') || lower.includes('oesd')) return 'oesd';
  if (lower.includes('goethe')) return 'goethe';
  if (lower.includes('telc')) return 'telc';
  return 'shd_demo';
}

export async function publishAdminExamDraft(
  id: string,
  actor: AdminUser,
): Promise<AdminExamDraftRecord> {
  const client = await getAdminPool().connect();
  try {
    await client.query('BEGIN');

    const draftRes = await client.query<DraftRow>(
      `SELECT id, exam_code, slug, title, cefr_level, provider_format, workflow_status,
              payload, seo_public_question_orders, ai_check_report, review_notes,
              published_exam_id, published_version_id, created_by, updated_by, approved_by,
              published_at, created_at, updated_at
         FROM admin_exam_drafts
        WHERE id = $1
        FOR UPDATE`,
      [id],
    );
    const rawDraft = draftRes.rows[0];
    if (!rawDraft) {
      throw new CmsDraftError(404, 'NOT_FOUND', 'Không tìm thấy bản nháp để xuất bản.');
    }
    if (rawDraft.workflow_status !== 'teacher_approved') {
      throw new CmsDraftError(
        409,
        'PRECONDITION_FAILED',
        'Đề thi phải ở trạng thái Giảng viên duyệt (teacher_approved) trước khi xuất bản.',
      );
    }
    if (
      process.env.REQUIRE_EXAM_FOUR_EYES === 'true' &&
      rawDraft.approved_by &&
      rawDraft.approved_by.toLowerCase() === actor.email.toLowerCase()
    ) {
      throw new CmsDraftError(
        403,
        'FOUR_EYES_REQUIRED',
        'Chế độ 4 mắt đang bật: người duyệt học thuật và người xuất bản cuối cùng phải là 2 tài khoản khác nhau.',
      );
    }

    const parsed = parseFixtureForPublish(rawDraft.payload);
    const metadata = parsed.publicPayload.examMetadata;
    const policy = metadata.scoringPolicy;
    const contentHash = createHash('sha256').update(JSON.stringify(rawDraft.payload)).digest('hex');

    const slugMatchRes = await client.query<{ id: string; code: string; slug: string }>(
      `SELECT id, code, slug FROM exams WHERE slug = $1 FOR UPDATE`,
      [rawDraft.slug],
    );
    const codeMatchRes = await client.query<{ id: string; code: string; slug: string }>(
      `SELECT id, code, slug FROM exams WHERE code = $1 FOR UPDATE`,
      [rawDraft.exam_code],
    );
    const slugMatch = slugMatchRes.rows[0] ?? null;
    const codeMatch = codeMatchRes.rows[0] ?? null;

    if (slugMatch && codeMatch && slugMatch.id !== codeMatch.id) {
      throw new CmsDraftError(
        409,
        'SLUG_CONFLICT',
        `Slug '${rawDraft.slug}' và mã đề '${rawDraft.exam_code}' đang trỏ tới 2 đề thi khác nhau trên Neon DB.`,
      );
    }

    const track = await queryOne<{ id: string }>(
      client,
      `INSERT INTO tracks (code, name) VALUES ('german', 'German')
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [],
    );
    const standardCode = resolveStandardCode(rawDraft.provider_format);
    const standard = await queryOne<{ id: string }>(
      client,
      `INSERT INTO exam_standards (track_id, code, name) VALUES ($1, $2, $3)
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [track.id, standardCode, rawDraft.provider_format],
    );
    const rankOrder = { A1: 1, A2: 2, B1: 3, B2: 4 }[rawDraft.cefr_level];
    const level = await queryOne<{ id: string }>(
      client,
      `INSERT INTO levels (code, name, rank_order) VALUES ($1, $2, $3)
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [rawDraft.cefr_level, `CEFR ${rawDraft.cefr_level}`, rankOrder],
    );

    const existingExamId =
      rawDraft.published_exam_id ?? slugMatch?.id ?? codeMatch?.id ?? null;
    const benchmarkConfig = JSON.stringify({
      cefrLevel: rawDraft.cefr_level,
      providerFormat: metadata.providerFormat,
      slug: rawDraft.slug,
      scoringPolicy: { ...policy, passPercentage: metadata.passPercentage },
      source: 'cms_admin',
      draftId: rawDraft.id,
    });

    const exam = existingExamId
      ? await queryOne<{ id: string }>(
          client,
          `UPDATE exams
              SET standard_id = $2,
                  level_id = $3,
                  code = $4,
                  slug = $5,
                  provider_format = $6,
                  title = $7,
                  description = $8,
                  time_limit_seconds = $9,
                  passing_percentage = $10,
                  benchmark_scale_config = $11::jsonb,
                  is_active = true
            WHERE id = $1
            RETURNING id`,
          [
            existingExamId,
            standard.id,
            level.id,
            rawDraft.exam_code,
            rawDraft.slug,
            metadata.providerFormat,
            rawDraft.title,
            metadata.disclaimer,
            metadata.totalDurationMinutes * 60,
            metadata.passPercentage,
            benchmarkConfig,
          ],
        )
      : await queryOne<{ id: string }>(
          client,
          `INSERT INTO exams (
             standard_id, level_id, code, slug, provider_format, title, description,
             time_limit_seconds, passing_percentage, benchmark_scale_config,
             audio_pause_allowed, audio_max_plays, public_explanation_count, is_active
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, false, 2, 2, true)
           RETURNING id`,
          [
            standard.id,
            level.id,
            rawDraft.exam_code,
            rawDraft.slug,
            metadata.providerFormat,
            rawDraft.title,
            metadata.disclaimer,
            metadata.totalDurationMinutes * 60,
            metadata.passPercentage,
            benchmarkConfig,
          ],
        );

    const archivedRes = await client.query<{ id: string; version_number: number }>(
      `UPDATE exam_versions
          SET status = 'archived'
        WHERE exam_id = $1 AND status = 'published'
        RETURNING id, version_number`,
      [exam.id],
    );
    const previousVersionIds = archivedRes.rows.map((r) => r.id);
    const previousVersions = archivedRes.rows.map((r) => r.version_number);
    const maxVersionRow = await queryOne<{ next_ver: number }>(
      client,
      `SELECT COALESCE(MAX(version_number), 0)::int + 1 AS next_ver FROM exam_versions WHERE exam_id = $1`,
      [exam.id],
    );
    const version = await queryOne<{ id: string }>(
      client,
      `INSERT INTO exam_versions (exam_id, version_number, status, content_hash)
       VALUES ($1, $2, 'draft', $3)
       RETURNING id`,
      [exam.id, maxVersionRow.next_ver, contentHash],
    );

    const keyMap = new Map(parsed.serverPayload.keys.map((k) => [k.questionId, k]));
    const skillIds = new Map<string, string>();
    const typeIds = new Map<string, string>();
    const seenPerSkill = new Map<string, number>();

    for (const [sectionIdx, section] of parsed.publicPayload.sections.entries()) {
      const skillCode = section.skill;
      const skillId =
        skillIds.get(skillCode) ??
        (
          await queryOne<{ id: string }>(
            client,
            `INSERT INTO skills (code, name) VALUES ($1, $2)
             ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
            [skillCode, skillCode === 'Hoeren' ? 'Hören' : skillCode],
          )
        ).id;
      skillIds.set(skillCode, skillId);

      const sectionRow = await queryOne<{ id: string }>(
        client,
        `INSERT INTO sections (version_id, skill_id, source_section_id, section_order, title, instructions, time_limit_seconds)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          version.id,
          skillId,
          section.sectionId,
          sectionIdx + 1,
          section.title,
          null,
          section.durationMinutes * 60,
        ],
      );

      let stimulusId: string | null = null;
      const effectiveTableMatrix = section.stimulus?.tableMatrix ?? section.tableMatrix;
      if (section.stimulus || effectiveTableMatrix) {
        let assetId: string | null = null;
        if (section.stimulus?.audioUrl) {
          assetId = (
            await queryOne<{ id: string }>(
              client,
              `INSERT INTO assets (asset_type, storage_path, mime_type)
               VALUES ('audio_mp3', $1, 'audio/mpeg')
               ON CONFLICT (storage_path) DO UPDATE SET mime_type = EXCLUDED.mime_type
               RETURNING id`,
              [section.stimulus.audioUrl],
            )
          ).id;
        }
        const stimulusMeta = {
          ...(section.stimulus?.audioIncludesRepetition !== undefined
            ? { audioIncludesRepetition: section.stimulus.audioIncludesRepetition }
            : {}),
          ...(effectiveTableMatrix !== undefined ? { tableMatrix: effectiveTableMatrix } : {}),
          ...(section.stimulus?.annotations !== undefined
            ? { annotations: section.stimulus.annotations }
            : {}),
        };
        stimulusId = (
          await queryOne<{ id: string }>(
            client,
            `INSERT INTO stimuli (section_id, part_number, stimulus_type, title, content_text, asset_id, dialogue_transcript, metadata)
             VALUES ($1, 1, $2, $3, $4, $5, $6, $7::jsonb)
             RETURNING id`,
            [
              sectionRow.id,
              section.stimulus?.type ?? 'text',
              section.stimulus?.title ?? null,
              section.stimulus?.content ?? null,
              assetId,
              section.stimulus?.dialogueTranscript
                ? JSON.stringify(section.stimulus.dialogueTranscript)
                : null,
              JSON.stringify(stimulusMeta),
            ],
          )
        ).id;
      }

      const sortedQuestions = [...section.questions].sort((a, b) => a.order - b.order);
      for (const question of sortedQuestions) {
        const typeCode = question.questionType ?? 'multiple_choice';
        const typeId =
          typeIds.get(typeCode) ??
          (
            await queryOne<{ id: string }>(
              client,
              `INSERT INTO question_types (code, name) VALUES ($1, $2)
               ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
              [typeCode, typeCode],
            )
          ).id;
        typeIds.set(typeCode, typeId);

        const key = keyMap.get(question.id);
        if (!key) {
          throw new CmsDraftError(422, 'MISSING_KEY', `Thiếu đáp án chấm điểm cho câu ${question.id}.`);
        }

        const qMeta = {
          ...(question.maxLength !== undefined ? { maxLength: question.maxLength } : {}),
          ...(question.displayMode !== undefined ? { displayMode: question.displayMode } : {}),
          ...(question.tableRowLabel !== undefined ? { tableRowLabel: question.tableRowLabel } : {}),
          ...(question.entityColumn !== undefined ? { entityColumn: question.entityColumn } : {}),
          ...(question.exampleAnswer !== undefined ? { exampleAnswer: question.exampleAnswer } : {}),
        };

        const questionRow = await queryOne<{ id: string }>(
          client,
          `INSERT INTO questions (
             version_id, section_id, source_question_id, stimulus_id, type_id,
             question_order, part_number, prompt_text, points, metadata
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
           RETURNING id`,
          [
            version.id,
            sectionRow.id,
            question.id,
            stimulusId,
            typeId,
            question.order,
            question.part,
            question.prompt,
            key.points.toFixed(2),
            JSON.stringify(qMeta),
          ],
        );

        for (const [optIdx, opt] of question.options.entries()) {
          await client.query(
            `INSERT INTO question_options (question_id, option_label, content_text, option_order)
             VALUES ($1, $2, $3, $4)`,
            [questionRow.id, opt.id, opt.text, optIdx + 1],
          );
        }

        await client.query(
          `INSERT INTO answer_keys (
             question_id, correct_option_label, accepted_answers, normalize_rule,
             scoring_notes, citation, trap_explanation_vi, tags
           ) VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, $7, $8::jsonb)`,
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

        const skillQuestionIndex = seenPerSkill.get(skillCode) ?? 0;
        seenPerSkill.set(skillCode, skillQuestionIndex + 1);
        const isPublicPreview = skillQuestionIndex < 2;
        if (isPublicPreview || question.publicExplanation) {
          await client.query(
            `INSERT INTO explanations (question_id, explanation_text, is_public_preview)
             VALUES ($1, $2, $3)`,
            [
              questionRow.id,
              question.publicExplanation?.trim() || key.trapExplanationVi,
              isPublicPreview,
            ],
          );
        }
      }
    }

    await client.query(
      `UPDATE exam_versions SET status = 'published', published_at = now() WHERE id = $1`,
      [version.id],
    );

    const updatedDraftRes = await client.query<DraftRow>(
      `UPDATE admin_exam_drafts
          SET workflow_status = 'published',
              published_exam_id = $2,
              published_version_id = $3,
              published_at = now(),
              updated_by = $4,
              updated_at = now()
        WHERE id = $1
        RETURNING id, exam_code, slug, title, cefr_level, provider_format, workflow_status,
                  payload, seo_public_question_orders, ai_check_report, review_notes,
                  published_exam_id, published_version_id, created_by, updated_by, approved_by,
                  published_at, created_at, updated_at`,
      [id, exam.id, version.id, actor.email],
    );

    await client.query(
      `INSERT INTO admin_audit_logs (actor_email, actor_role, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'PUBLISH_EXAM_DRAFT', 'admin_exam_drafts', $3, $4::jsonb)`,
      [
        actor.email,
        actor.role,
        id,
        JSON.stringify({
          examId: exam.id,
          versionId: version.id,
          newVersionNumber: maxVersionRow.next_ver,
          previousVersionIds,
          previousVersions,
          archivedCount: previousVersionIds.length,
          slug: rawDraft.slug,
        }),
      ],
    );

    await client.query(
      `SELECT record_draft_content_review($1::uuid, $2::uuid, 'teacher', $3::varchar, $4::uuid, 'approved', $5::text)`,
      [
        id,
        version.id,
        rawDraft.approved_by ?? actor.email,
        null,
        rawDraft.review_notes ?? `Xuất bản phiên bản v${maxVersionRow.next_ver} lên hệ thống thi thật.`,
      ],
    );

    await client.query('COMMIT');
    return mapDraftRow(updatedDraftRes.rows[0]!);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
